import type { Knex } from 'knex';
import { ConflictError } from '../../shared/errors/AppError';
import { approvedParameterLabel } from '../poms-factories/poms-measurement-point-parameters';
import { db } from '../../config/database';
import {
  factoryProfileReadTable,
  isCanonicalFactoryProfilesEnabled,
} from '../factory-profiles/factory-profile-mode';
import type { PermissionScopeDetails } from '../auth/permissions';
import { resolveAssignedRegions } from '../auth/regional-access';
import {
  applyAssignedFactoryAccessFilter,
  factoryAccessReadTable,
} from '../../shared/utils/factory-access-query';
import { applyFactoryType88Filter } from '../../shared/utils/factory-type-scope';
import { toCanonicalStatusDateTime } from './device-connection-status-datetime';
import { deviceConnectionIdentity } from './device-connection-identity';
import {
  additionDeviceKey,
  loadAdditionPoint,
  mergeAddition,
  readAdditionBaseline,
  type AdditionPoint,
} from './add-parameter-device-configs';
import {
  lockAlertActivationPoints,
  syncAlertParameterActivations,
} from '../alert-emails/alert-parameter-activations.repository';
import {
  type DeviceConnectionAccessContext,
  type CreateDeviceConnectionConfigInput,
  type DeviceConnectionConfigDTO,
  type DeviceConnectionProtocol,
  type DeviceMeasurementChannelInput,
  type ListDeviceConnectionConfigsQuery,
  type MeasurementRangeInput,
} from './device-connections.types';

interface DeviceConnectionConfigRow {
  id: number | string;
  request_id: number | string | null;
  source_request_id?: number | string | null;
  source_recorded?: boolean | number;
  add_parameter_base_json?: string | null;
  deleted_at?: Date | string | null;
  station_id: string;
  device_code: string | null;
  protocol: DeviceConnectionProtocol;
  settings_json: string;
  status_management_json: string | null;
  created_by: number | string;
  created_at: Date | string;
  updated_at: Date | string;
}

interface DeviceMeasurementChannelRow {
  address_id: number | string | null;
  data_type: string;
  test_mode: boolean | number | string | null;
  value_range_json: string | null;
  alert_low: number | string | null;
  alert_high: number | string | null;
  value_format: string | null;
  scale_min: number | string | null;
  scale_max: number | string | null;
  gain: number | string | null;
  offset_value: number | string | null;
  oxygen_correction_7_percent: boolean | number | string | null;
  encoding: string | null;
  parameter_status: string | null;
}

export const deviceConnectionsRepository = {
  async list(
    query: ListDeviceConnectionConfigsQuery,
    access?: DeviceConnectionAccessContext,
  ): Promise<DeviceConnectionConfigDTO[]> {
    return listActiveConfigs(query, 'masked', access);
  },

  async listActiveForIntegration(
    query: ListDeviceConnectionConfigsQuery,
  ): Promise<DeviceConnectionConfigDTO[]> {
    return listIntegrationConfigs(query);
  },

  async findById(
    id: number,
    access?: DeviceConnectionAccessContext,
  ): Promise<DeviceConnectionConfigDTO | null> {
    const row = await buildDeviceConnectionAccessQuery(access).where('id', id).first();
    return row ? hydrate(row) : null;
  },

  async listByRequestId(requestId: number): Promise<DeviceConnectionConfigDTO[]> {
    const rows = await db<DeviceConnectionConfigRow>('device_connection_configs')
      .where('request_id', requestId)
      .whereNull('deleted_at')
      .orderBy('id', 'asc');
    return Promise.all(rows.map((row) => hydrate(row)));
  },

  async getAdditionForm(requestId: number, stationId: string) {
    return db.transaction(async (trx) => {
      const point = await loadAdditionPoint(trx, requestId, stationId);
      const current = await loadAdditionConfigs(trx, point, requestId);
      const configs = await Promise.all(current.map((row) => hydrate(row, trx)));
      // The single-config route accepts request snapshot ids, not live ids.
      const snapshots = await trx<DeviceConnectionConfigRow>('device_connection_configs')
        .where('station_id', point.stationId)
        .where('request_id', requestId)
        .whereNull('deleted_at')
        .orderBy('id', 'desc');
      for (const [index, config] of configs.entries()) {
        if (Number(current[index].source_request_id) !== requestId) continue;
        const snapshot = snapshots.find(
          (row) => integrationDeviceIdentity(row) === integrationDeviceIdentity(current[index]),
        );
        if (snapshot) config.id = Number(snapshot.id);
      }
      return { point, configs };
    });
  },

  async existsByStationIdProtocolAndDeviceCode(
    stationId: string,
    protocol: DeviceConnectionProtocol,
    deviceCode: string | null,
  ): Promise<boolean> {
    const row = await this.findActiveByStationIdProtocolAndDeviceCode(
      stationId,
      protocol,
      deviceCode,
    );
    return Boolean(row);
  },

  async findActiveByStationIdProtocolAndDeviceCode(
    stationId: string,
    protocol: DeviceConnectionProtocol,
    deviceCode: string | null,
  ): Promise<Pick<
    DeviceConnectionConfigDTO,
    'id' | 'requestId' | 'stationId' | 'protocol' | 'deviceCode'
  > | null> {
    const row = await db('device_connection_configs')
      .where('station_id', stationId)
      .where('protocol', protocol)
      .modify((builder) => {
        if (deviceCode) {
          builder.where('device_code', deviceCode);
        } else {
          builder.whereNull('device_code');
        }
      })
      .whereNull('deleted_at')
      .select('id', 'request_id', 'station_id', 'protocol', 'device_code')
      .whereNull('request_id')
      .first();

    return row
      ? {
          id: Number(row.id),
          requestId: row.request_id === null ? null : Number(row.request_id),
          stationId: row.station_id,
          protocol: row.protocol,
          deviceCode: row.device_code ?? null,
        }
      : null;
  },

  async create(
    input: CreateDeviceConnectionConfigInput,
    actorUserId: number,
    requestId: number | null = null,
  ): Promise<DeviceConnectionConfigDTO> {
    const [created] = await this.createMany([input], actorUserId, requestId);
    return created;
  },

  async createMany(
    inputs: CreateDeviceConnectionConfigInput[],
    actorUserId: number,
    requestId: number | null = null,
  ): Promise<DeviceConnectionConfigDTO[]> {
    return db.transaction(async (trx) => {
      if (requestId !== null) await lockWritableRequest(trx, requestId);
      const stationIds = [...new Set(inputs.map((input) => input.stationId))];
      if (requestId === null) await lockAlertActivationPoints(trx, stationIds);
      const saved = await insertConfigs(trx, inputs, actorUserId, requestId);
      if (requestId === null) await syncAlertParameterActivations(trx, stationIds);
      return saved;
    });
  },

  async replaceActive(
    input: CreateDeviceConnectionConfigInput,
    actorUserId: number,
  ): Promise<DeviceConnectionConfigDTO> {
    const [saved] = await this.replaceManyActive([input], actorUserId);
    return saved;
  },

  async replaceManyActive(
    inputs: CreateDeviceConnectionConfigInput[],
    actorUserId: number,
  ): Promise<DeviceConnectionConfigDTO[]> {
    return db.transaction(async (trx) => {
      const stationIds = [...new Set(inputs.map((input) => input.stationId))];
      await lockAlertActivationPoints(trx, stationIds);
      for (const input of inputs) {
        await softDeleteActiveConfigByDeviceKey(trx, input, actorUserId);
      }
      const saved = await insertConfigs(trx, inputs, actorUserId, null);
      await syncAlertParameterActivations(trx, stationIds);
      return saved;
    });
  },

  async replaceManyActiveForStation(
    stationId: string,
    inputs: CreateDeviceConnectionConfigInput[],
    actorUserId: number,
  ): Promise<DeviceConnectionConfigDTO[]> {
    return db.transaction(async (trx) => {
      // Use the same lock order as approval: live point, then device configuration.
      await lockAlertActivationPoints(trx, [stationId]);
      const points = await trx('cems_wpms_connected_measurement_points')
        .where((builder) => builder.where('point_code', stationId).orWhere('point_name', stationId))
        .whereNull('deleted_at')
        .forUpdate()
        .select('parameters_json');
      if (points.length !== 1)
        throw new ConflictError('Active station changed before device configuration was saved');
      const parameters = JSON.parse(points[0].parameters_json) as string[];
      const invalidParameters = inputs
        .flatMap((config) => config.channels.map((channel) => channel.dataType))
        .filter((parameter) => approvedParameterLabel(parameter, parameters) === undefined);
      if (invalidParameters.length > 0)
        throw new ConflictError(
          'Approved station parameters changed before device configuration was saved',
          { invalidParameters, allowedParameters: parameters },
        );
      await softDeleteConfigsByStation(trx, stationId, actorUserId, null);
      const saved = await insertConfigs(trx, inputs, actorUserId, null);
      await syncAlertParameterActivations(trx, [stationId]);
      return saved;
    });
  },

  async replaceManyForRequest(
    inputs: CreateDeviceConnectionConfigInput[],
    actorUserId: number,
    requestId: number,
  ): Promise<DeviceConnectionConfigDTO[]> {
    return db.transaction(async (trx) => {
      await lockWritableRequest(trx, requestId);
      for (const input of inputs) {
        await softDeleteRequestConfigByDeviceKey(trx, input, actorUserId, requestId);
      }
      return insertConfigs(trx, inputs, actorUserId, requestId);
    });
  },

  async replaceManyForRequestAndActiveSettings(
    inputs: CreateDeviceConnectionConfigInput[],
    actorUserId: number,
    requestId: number,
  ): Promise<DeviceConnectionConfigDTO[]> {
    return db.transaction(async (trx) => {
      const request = await lockWritableRequest(trx, requestId);
      const stationIds = [...new Set(inputs.map((input) => input.stationId))];
      await lockAlertActivationPoints(trx, stationIds);
      if (request.request_type === 'ADD_PARAMETER') {
        const saved: DeviceConnectionConfigDTO[] = [];
        for (const stationId of stationIds) {
          saved.push(
            ...(await saveAdditionStation(
              trx,
              requestId,
              stationId,
              inputs.filter((input) => input.stationId === stationId),
              actorUserId,
            )),
          );
        }
        await syncAlertParameterActivations(trx, stationIds);
        return saved;
      }
      // Each submitted station is a complete form snapshot, including omitted devices.
      for (const stationId of stationIds) {
        await softDeleteConfigsByStation(trx, stationId, actorUserId, requestId);
        await softDeleteConfigsByStation(trx, stationId, actorUserId, null);
      }

      const requestSnapshots = await insertConfigs(trx, inputs, actorUserId, requestId);
      await insertConfigs(trx, inputs, actorUserId, null, requestId);
      await syncAlertParameterActivations(trx, stationIds);
      return requestSnapshots;
    });
  },
};

type SensitiveSettingsMode = 'masked' | 'plaintext';

async function lockWritableRequest(trx: Knex.Transaction, requestId: number) {
  const request = await trx('cems_wpms_connection_requests')
    .where('id', requestId)
    .whereNull('deleted_at')
    .forUpdate()
    .first();
  // Recheck after the same lock used by cancellation, before replacing any rows.
  // A save that passed service validation before cancellation must not revive it.
  if (!request || request.status !== 'WAITING_CONNECTION') {
    throw new ConflictError('Connection request is no longer waiting for device configuration', {
      requestId,
      currentStatus: request?.status ?? null,
    });
  }
  return request;
}

async function loadAdditionConfigs(
  trx: Knex.Transaction,
  point: AdditionPoint,
  requestId: number,
  forUpdate = false,
): Promise<DeviceConnectionConfigRow[]> {
  const rows: DeviceConnectionConfigRow[] = await trx<DeviceConnectionConfigRow>(
    'device_connection_configs',
  )
    .where('station_id', point.stationId)
    .whereNull('request_id')
    .whereNull('deleted_at')
    .orderBy('id')
    .modify((query) => {
      if (forUpdate) query.forUpdate();
    });
  const others = [
    ...new Set(
      rows.map((row) => Number(row.source_request_id)).filter((id) => id > 0 && id !== requestId),
    ),
  ];
  if (others.length) {
    const sources = await trx('cems_wpms_connection_requests')
      .whereIn('id', others)
      .whereNull('deleted_at')
      .where('status', 'CONNECTED')
      .where('eligible_factory_id', point.eligibleFactoryId)
      .where('system_type', point.systemType)
      .select('id');
    if (sources.length !== others.length)
      throw new ConflictError('Another request already owns the active device configuration');
  }
  // Never promote a legacy row the Worker already excludes because of a
  // canceled or unverified snapshot. Check before recording a new source.
  const legacy = rows.filter(
    (row) => row.source_request_id == null && !toBoolean(row.source_recorded),
  );
  if (legacy.length) {
    const invalid = await trx('device_connection_configs as d')
      .leftJoin('cems_wpms_connection_requests as r', 'r.id', 'd.request_id')
      .where('d.station_id', point.stationId)
      .whereNotNull('d.request_id')
      .where((q) =>
        q
          .whereNull('r.id')
          .orWhereNotNull('r.deleted_at')
          .orWhere('r.status', 'CANCELED')
          .orWhere('r.eligible_factory_id', '<>', point.eligibleFactoryId)
          .orWhere('r.system_type', '<>', point.systemType),
      )
      .select('d.station_id', 'd.device_code', 'd.protocol');
    const excluded = new Set(invalid.map(integrationDeviceIdentity));
    if (legacy.some((row) => excluded.has(integrationDeviceIdentity(row))))
      throw new ConflictError('Legacy device configuration needs source verification');
  }
  return rows;
}

async function saveAdditionStation(
  trx: Knex.Transaction,
  requestId: number,
  stationId: string,
  inputs: CreateDeviceConnectionConfigInput[],
  actorUserId: number,
): Promise<DeviceConnectionConfigDTO[]> {
  const point = await loadAdditionPoint(trx, requestId, stationId);
  const rows = await loadAdditionConfigs(trx, point, requestId, true);
  const current: DeviceConnectionConfigDTO[] = [];
  const baselines = new Map<string, string>();
  const newDevices = new Set<string>();
  for (const row of rows) {
    // Keep credentials inside this transaction. Both form and save responses are masked.
    const config = await hydrate(row, trx, 'plaintext');
    const key = additionDeviceKey(config);
    current.push(config);
    if (Number(row.source_request_id) === requestId) {
      // Never take a second baseline from the already merged 3+1 configuration.
      if (!row.add_parameter_base_json)
        throw new ConflictError('Prior add-parameter settings need history review before saving');
      const base = readAdditionBaseline(row.add_parameter_base_json);
      if (base.pointId !== point.id) throw new ConflictError('Connected point has changed');
      if (base.configId === null) newDevices.add(key);
      baselines.set(key, row.add_parameter_base_json);
    } else {
      const channels = await trx('device_measurement_channels')
        .where('config_id', row.id)
        .whereNull('deleted_at')
        .forUpdate()
        .select('id');
      baselines.set(
        key,
        JSON.stringify({
          pointId: point.id,
          configId: Number(row.id),
          channelIds: channels.map((c) => Number(c.id)),
        }),
      );
    }
  }
  const merged = mergeAddition(point, current, inputs, newDevices);
  for (const config of merged) {
    const key = additionDeviceKey(config);
    if (!baselines.has(key))
      baselines.set(key, JSON.stringify({ pointId: point.id, configId: null, channelIds: [] }));
  }
  await softDeleteConfigsByStation(trx, point.stationId, actorUserId, requestId);
  await softDeleteConfigsByStation(trx, point.stationId, actorUserId, null);
  const saved = await insertConfigs(trx, merged, actorUserId, requestId);
  await insertConfigs(trx, merged, actorUserId, null, requestId, baselines);
  return saved;
}

async function listIntegrationConfigs(
  query: ListDeviceConnectionConfigsQuery,
): Promise<DeviceConnectionConfigDTO[]> {
  const current: DeviceConnectionConfigRow[] = await db('device_connection_configs')
    .whereNull('request_id')
    .modify((builder) => {
      if (query.stationId) builder.where('station_id', query.stationId);
    })
    .orderBy('id', 'desc');
  if (current.length === 0 && !query.stationId) return [];

  const snapshots: DeviceConnectionConfigRow[] = await db('device_connection_configs')
    .whereIn(
      'station_id',
      query.stationId ? [query.stationId] : [...new Set(current.map((row) => row.station_id))],
    )
    .whereNotNull('request_id')
    .orderBy('id', 'desc');
  const requestIds = [
    ...new Set(
      [...snapshots.map((row) => row.request_id), ...current.map((row) => row.source_request_id)]
        .filter((id): id is number | string => id != null)
        .map(Number),
    ),
  ];
  const requests: { id: number | string; status: string; deleted_at: Date | string | null }[] =
    requestIds.length === 0
      ? []
      : await db('cems_wpms_connection_requests')
          .whereIn('id', requestIds)
          .select('id', 'status', 'deleted_at');
  const allowedRequests = new Set(
    requests
      .filter((row) => row.status !== 'CANCELED' && row.deleted_at === null)
      .map((row) => Number(row.id)),
  );
  const snapshotsByDevice = new Map<string, DeviceConnectionConfigRow[]>();
  for (const row of snapshots) {
    const key = integrationDeviceIdentity(row);
    const group = snapshotsByDevice.get(key) ?? [];
    group.push(row);
    snapshotsByDevice.set(key, group);
  }

  const selected = new Map<string, DeviceConnectionConfigRow>();
  const seen = new Set<string>();
  for (const row of current) {
    const key = integrationDeviceIdentity(row);
    if (seen.has(key)) continue;
    seen.add(key);
    // A later explicit removal wins over older copies and request snapshots.
    if (row.deleted_at != null) continue;
    const history = snapshotsByDevice.get(key) ?? [];
    const allowed =
      row.source_request_id != null
        ? allowedRequests.has(Number(row.source_request_id))
        : toBoolean(row.source_recorded) ||
          history.every((snapshot) => allowedRequests.has(Number(snapshot.request_id)));
    const candidate = allowed
      ? row
      : history.find(
          (snapshot) =>
            snapshot.deleted_at === null && allowedRequests.has(Number(snapshot.request_id)),
        );
    if (candidate && (!query.protocol || candidate.protocol === query.protocol)) {
      selected.set(key, candidate);
    }
  }
  for (const [key, history] of snapshotsByDevice) {
    if (seen.has(key)) continue;
    const candidate = history.find(
      (snapshot) =>
        snapshot.deleted_at === null && allowedRequests.has(Number(snapshot.request_id)),
    );
    if (candidate && (!query.protocol || candidate.protocol === query.protocol)) {
      selected.set(key, candidate);
    }
  }
  return Promise.all([...selected.values()].map((row) => hydrate(row, undefined, 'plaintext')));
}

function integrationDeviceIdentity(row: DeviceConnectionConfigRow): string {
  return deviceConnectionIdentity({
    stationId: row.station_id.trim().toUpperCase(),
    deviceCode: row.device_code?.trim().toUpperCase() || null,
    protocol: row.protocol,
  });
}

async function listActiveConfigs(
  query: ListDeviceConnectionConfigsQuery,
  sensitiveSettingsMode: SensitiveSettingsMode,
  access?: DeviceConnectionAccessContext,
): Promise<DeviceConnectionConfigDTO[]> {
  const rows = await buildDeviceConnectionAccessQuery(access)
    .whereNull('request_id')
    .modify((builder) => {
      if (query.stationId) builder.where('station_id', query.stationId);
      if (query.protocol) builder.where('protocol', query.protocol);
    })
    .orderBy('updated_at', 'desc')
    .orderBy('id', 'desc');

  return Promise.all(
    rows.map((row: DeviceConnectionConfigRow) => hydrate(row, undefined, sensitiveSettingsMode)),
  );
}

function buildDeviceConnectionAccessQuery(access?: DeviceConnectionAccessContext) {
  const query = db<DeviceConnectionConfigRow>('device_connection_configs').whereNull('deleted_at');
  const scopeValue = getAccessScopeValue(access?.scope);
  if (!access || scopeValue === 'ALL') return query;

  return query.whereExists(function deviceConnectionAccessExists() {
    this.select(db.raw('1'))
      .from(factoryProfileReadTable('cems_wpms_connected_measurement_points', 'cp'))
      .leftJoin(
        factoryProfileReadTable('eligible_factories', 'ef'),
        function joinEligibleFactory() {
          this.on('ef.id', '=', 'cp.eligible_factory_id').andOnNull('ef.deleted_at');
        },
      )
      .leftJoin(factoryAccessReadTable('f'), function joinFactory() {
        this.on('f.fid', '=', 'cp.factory_id')
          .orOn('f.code', '=', 'cp.factory_id')
          .andOnNull('f.deleted_at');
      })
      .leftJoin('provinces as pr', function joinProvince() {
        if (isCanonicalFactoryProfilesEnabled()) this.on('pr.name_th', '=', 'ef.province_name');
        else this.on('pr.id', '=', 'f.province_id');
      })
      .leftJoin('industrial_estates as ie', function joinEstate() {
        if (isCanonicalFactoryProfilesEnabled()) {
          this.on('ie.name_th', '=', 'ef.industrial_estate_name').andOnNull('ie.deleted_at');
        } else {
          this.on('ie.id', '=', 'f.industrial_estate_id').andOnNull('ie.deleted_at');
        }
      })
      .leftJoin('cems_wpms_request_factory_snapshots as fs', function joinSnapshot() {
        this.on('fs.request_id', '=', 'cp.source_request_id').andOnNull('fs.deleted_at');
      })
      .whereRaw('cp.point_code = device_connection_configs.station_id')
      .whereNull('cp.deleted_at');

    applyDeviceConnectionLocationFilter(this, access);
  });
}

function applyDeviceConnectionLocationFilter(
  builder: Knex.QueryBuilder,
  access: DeviceConnectionAccessContext,
): void {
  const scope = toScopeDetails(access.scope);
  switch (scope.scope) {
    case 'IN_REGION': {
      const regions = resolveAssignedRegions(scope.region, access.regionalAccess);
      if (regions.length === 0) {
        builder.whereRaw('1 = 0');
        return;
      }
      builder.where((regionBuilder) => {
        regionBuilder.whereIn('pr.region', regions);
        if (!isCanonicalFactoryProfilesEnabled())
          regionBuilder.orWhereIn('fs.region_name', regions);
      });
      return;
    }
    case 'IN_PROVINCE': {
      const province = normalizeLocationValue(scope.province);
      if (!province) {
        builder.whereRaw('1 = 0');
        return;
      }
      builder.where((provinceBuilder) => {
        provinceBuilder.where('pr.name_th', province);
        if (!isCanonicalFactoryProfilesEnabled())
          provinceBuilder.orWhere('fs.province_name', province);
      });
      return;
    }
    case 'IN_ESTATE': {
      const estate = getScopeEstateCode(scope);
      if (!estate) {
        builder.whereRaw('1 = 0');
        return;
      }
      builder.where((estateBuilder) => {
        estateBuilder.where('ie.code', estate);
        if (!isCanonicalFactoryProfilesEnabled())
          estateBuilder.orWhere('fs.industrial_estate_code', estate);
      });
      return;
    }
    case 'OWN_FACTORY':
      builder.where((ownBuilder) => {
        ownBuilder.whereExists(function assignedFactory() {
          this.select(db.raw('1'))
            .from(factoryAccessReadTable('f'))
            .whereRaw('f.fid = cp.factory_id OR f.code = cp.factory_id');
          applyAssignedFactoryAccessFilter(this, access.actorUserId);
        });
      });
      return;
    case 'FACTORY_TYPE_88':
      applyFactoryType88Filter(
        builder,
        isCanonicalFactoryProfilesEnabled()
          ? ['ef.factory_type_sequence']
          : ['ef.factory_type_sequence', 'fs.factory_main_type_code'],
      );
      return;
    default:
      builder.whereRaw('1 = 0');
  }
}

function getAccessScopeValue(
  scope: DeviceConnectionAccessContext['scope'] | undefined,
): string | null | undefined {
  return scope && typeof scope === 'object' ? scope.scope : scope;
}

function toScopeDetails(scope: DeviceConnectionAccessContext['scope']): PermissionScopeDetails {
  return scope && typeof scope === 'object'
    ? scope
    : { scope: (scope ?? null) as PermissionScopeDetails['scope'] };
}

function normalizeLocationValue(value: string | null | undefined): string | null {
  if (value == null) return null;
  const trimmed = value.trim();
  return trimmed && trimmed.toLowerCase() !== 'all' ? trimmed : null;
}

function getScopeEstateCode(scope: PermissionScopeDetails): string | null {
  return normalizeLocationValue(scope.estateCode ?? scope.estate ?? null);
}

export function buildDeviceConnectionAccessQueryForTests(access: DeviceConnectionAccessContext) {
  return buildDeviceConnectionAccessQuery(access);
}

async function insertConfigs(
  trx: Knex.Transaction,
  inputs: CreateDeviceConnectionConfigInput[],
  actorUserId: number,
  requestId: number | null,
  sourceRequestId: number | null = requestId,
  baselines?: Map<string, string>,
): Promise<DeviceConnectionConfigDTO[]> {
  const createdConfigs: DeviceConnectionConfigDTO[] = [];

  for (const input of inputs) {
    const [{ id }] = await trx('device_connection_configs')
      .insert({
        request_id: requestId,
        source_request_id: sourceRequestId,
        source_recorded: true,
        ...(baselines ? { add_parameter_base_json: baselines.get(additionDeviceKey(input)) } : {}),
        station_id: input.stationId,
        device_code: input.deviceCode ?? null,
        protocol: input.protocol,
        settings_json: JSON.stringify(input.settings),
        status_management_json: input.statusManagement
          ? JSON.stringify(input.statusManagement)
          : null,
        created_by: actorUserId,
        updated_by: actorUserId,
      })
      .returning('id');

    const configId = Number(id);
    await insertChannels(trx, configId, input.channels, actorUserId);

    const created = await findByIdInTransaction(trx, configId);
    if (!created) throw new Error('Created device connection config could not be loaded');
    createdConfigs.push(created);
  }

  return createdConfigs;
}

async function softDeleteRequestConfigByDeviceKey(
  trx: Knex.Transaction,
  input: CreateDeviceConnectionConfigInput,
  actorUserId: number,
  requestId: number,
): Promise<void> {
  const rows = await trx<DeviceConnectionConfigRow>('device_connection_configs')
    .where('request_id', requestId)
    .where('station_id', input.stationId)
    .modify((builder) => {
      if (input.deviceCode) {
        // A named device keeps its identity when its connection protocol changes.
        builder.where('device_code', input.deviceCode);
      } else {
        builder.whereNull('device_code').where('protocol', input.protocol);
      }
    })
    .whereNull('deleted_at')
    .select('id');

  const configIds = rows.map((row: Pick<DeviceConnectionConfigRow, 'id'>) => Number(row.id));
  if (configIds.length === 0) return;

  const auditUpdate = {
    deleted_at: trx.fn.now(),
    updated_at: trx.fn.now(),
    updated_by: actorUserId,
  };

  await trx('device_measurement_channels')
    .whereIn('config_id', configIds)
    .whereNull('deleted_at')
    .update(auditUpdate);
  await trx('device_connection_configs')
    .whereIn('id', configIds)
    .whereNull('deleted_at')
    .update(auditUpdate);
}

async function softDeleteActiveConfigByDeviceKey(
  trx: Knex.Transaction,
  input: CreateDeviceConnectionConfigInput,
  actorUserId: number,
): Promise<void> {
  const rows = await trx<DeviceConnectionConfigRow>('device_connection_configs')
    .whereNull('request_id')
    .where('station_id', input.stationId)
    .modify((builder) => {
      if (input.deviceCode) {
        builder.where('device_code', input.deviceCode);
      } else {
        // Legacy unnamed configs still use the protocol to distinguish devices.
        builder.whereNull('device_code').where('protocol', input.protocol);
      }
    })
    .whereNull('deleted_at')
    .select('id');

  const configIds = rows.map((row: Pick<DeviceConnectionConfigRow, 'id'>) => Number(row.id));
  if (configIds.length === 0) return;

  const auditUpdate = {
    deleted_at: trx.fn.now(),
    updated_at: trx.fn.now(),
    updated_by: actorUserId,
  };

  await trx('device_measurement_channels')
    .whereIn('config_id', configIds)
    .whereNull('deleted_at')
    .update(auditUpdate);
  await trx('device_connection_configs')
    .whereIn('id', configIds)
    .whereNull('deleted_at')
    .update(auditUpdate);
}

async function softDeleteConfigsByStation(
  trx: Knex.Transaction,
  stationId: string,
  actorUserId: number,
  requestId: number | null,
): Promise<void> {
  const rows = await trx<DeviceConnectionConfigRow>('device_connection_configs')
    .where('request_id', requestId)
    .where('station_id', stationId)
    .whereNull('deleted_at')
    .select('id');

  const configIds = rows.map((row: Pick<DeviceConnectionConfigRow, 'id'>) => Number(row.id));
  if (configIds.length === 0) return;

  const auditUpdate = {
    deleted_at: trx.fn.now(),
    updated_at: trx.fn.now(),
    updated_by: actorUserId,
  };

  await trx('device_measurement_channels')
    .whereIn('config_id', configIds)
    .whereNull('deleted_at')
    .update(auditUpdate);
  await trx('device_connection_configs')
    .whereIn('id', configIds)
    .whereNull('deleted_at')
    .update(auditUpdate);
}

async function findByIdInTransaction(
  trx: Knex.Transaction,
  id: number,
): Promise<DeviceConnectionConfigDTO | null> {
  const row = await trx<DeviceConnectionConfigRow>('device_connection_configs')
    .where('id', id)
    .whereNull('deleted_at')
    .first();
  return row ? hydrate(row, trx) : null;
}

async function hydrate(
  row: DeviceConnectionConfigRow,
  trx?: Knex.Transaction,
  sensitiveSettingsMode: SensitiveSettingsMode = 'masked',
): Promise<DeviceConnectionConfigDTO> {
  const executor = trx ?? db;
  const configId = Number(row.id);
  const settings = parseJsonObject(row.settings_json);
  const channels = await executor<DeviceMeasurementChannelRow>('device_measurement_channels')
    .where('config_id', configId)
    .whereNull('deleted_at')
    .orderBy('id', 'asc');

  return {
    id: configId,
    requestId: row.request_id === null ? null : Number(row.request_id),
    stationId: row.station_id,
    deviceCode: row.device_code ?? null,
    protocol: row.protocol,
    settings: sensitiveSettingsMode === 'plaintext' ? settings : maskSensitiveSettings(settings),
    channels: channels.map(toChannelDTO),
    statusManagement: parseStatusManagement(row.status_management_json),
    createdBy: Number(row.created_by),
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  };
}

async function insertChannels(
  trx: Knex.Transaction,
  configId: number,
  channels: DeviceMeasurementChannelInput[],
  actorUserId: number,
): Promise<void> {
  const rows = channels.map((channel) => ({
    config_id: configId,
    address_id: channel.addressId,
    data_type: toStoredChannelDataType(channel),
    test_mode: false,
    value_range_json: channel.valueRange ? JSON.stringify(channel.valueRange) : null,
    alert_low: channel.alertLow ?? null,
    alert_high: channel.alertHigh ?? null,
    value_format: channel.valueFormat ?? null,
    scale_min: channel.scaleMin ?? null,
    scale_max: channel.scaleMax ?? null,
    gain: channel.gain ?? null,
    offset_value: channel.offset,
    oxygen_correction_7_percent: channel.oxygenCorrection7Percent ?? false,
    encoding: channel.encoding ?? null,
    parameter_status: channel.status ?? null,
    created_by: actorUserId,
    updated_by: actorUserId,
  }));

  // Keep multi-row inserts below SQL Server's 2,100-parameter limit.
  const batchSize = 100;
  for (let start = 0; start < rows.length; start += batchSize) {
    await trx('device_measurement_channels').insert(rows.slice(start, start + batchSize));
  }
}

function toChannelDTO(row: DeviceMeasurementChannelRow): DeviceMeasurementChannelInput {
  return {
    addressId: toNullableNumber(row.address_id),
    dataType: row.data_type,
    // Retain the compatibility field without reactivating historical test mode.
    testMode: false,
    valueRange: row.value_range_json ? parseMeasurementRange(row.value_range_json) : null,
    alertLow: toNullableNumber(row.alert_low),
    alertHigh: toNullableNumber(row.alert_high),
    valueFormat: row.value_format ?? null,
    scaleMin: toNullableNumber(row.scale_min),
    scaleMax: toNullableNumber(row.scale_max),
    gain: toNullableNumber(row.gain),
    offset: toNullableNumber(row.offset_value),
    oxygenCorrection7Percent: toBoolean(row.oxygen_correction_7_percent),
    encoding: row.encoding ?? null,
    status: row.parameter_status ?? null,
  };
}

function toStoredChannelDataType(channel: DeviceMeasurementChannelInput): string {
  const unit = channel.unit?.trim() ?? '';
  if (!unit || /\([^)]*\)\s*$/.test(channel.dataType)) return channel.dataType;
  return `${channel.dataType} (${unit})`;
}

function parseJsonObject(value: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(value);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    return {};
  }
  return {};
}

function parseMeasurementRange(value: string): MeasurementRangeInput | null {
  const parsed = parseJsonObject(value);
  const hasMin = Object.prototype.hasOwnProperty.call(parsed, 'min');
  const hasMax = Object.prototype.hasOwnProperty.call(parsed, 'max');
  if (!hasMin && !hasMax) return null;
  return {
    min: toNullableNumber(parsed.min),
    max: toNullableNumber(parsed.max),
  };
}

function parseStatusManagement(
  value: string | null,
): DeviceConnectionConfigDTO['statusManagement'] {
  if (!value) return null;
  const parsed = parseJsonObject(value);
  if (!Array.isArray(parsed.selectedParameters) || typeof parsed.status !== 'string') {
    return null;
  }
  return {
    selectedParameters: parsed.selectedParameters.filter((item): item is string => {
      return typeof item === 'string';
    }),
    startAt: toCanonicalStatusDateTime(parsed.startAt),
    endAt: toCanonicalStatusDateTime(parsed.endAt),
    status: parsed.status,
    schedules: Array.isArray(parsed.schedules)
      ? parsed.schedules
          .filter((item): item is Record<string, unknown> => {
            return item !== null && typeof item === 'object' && !Array.isArray(item);
          })
          .map((schedule) => ({
            selectedParameters: Array.isArray(schedule.selectedParameters)
              ? schedule.selectedParameters.filter(
                  (item): item is string => typeof item === 'string',
                )
              : [],
            startAt: toCanonicalStatusDateTime(schedule.startAt),
            endAt: toCanonicalStatusDateTime(schedule.endAt),
            status: typeof schedule.status === 'string' ? schedule.status : 'Normal',
          }))
      : [],
  };
}

function maskSensitiveSettings(settings: Record<string, unknown>): Record<string, unknown> {
  if (!Object.prototype.hasOwnProperty.call(settings, 'dbPass') || settings.dbPass == null) {
    return settings;
  }
  return { ...settings, dbPass: '********' };
}

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function toNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined || (typeof value === 'string' && value.trim() === '')) {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function toBoolean(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    return normalized === '1' || normalized === 'true';
  }
  return false;
}
