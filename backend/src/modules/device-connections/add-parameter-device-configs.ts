import type { Knex } from 'knex';
import { z } from 'zod';
import { BadRequestError, ConflictError } from '../../shared/errors/AppError';
import {
  approvedParameterLabel,
  parameterKey,
} from '../poms-factories/poms-measurement-point-parameters';
import { deviceConnectionIdentity } from './device-connection-identity';
import type {
  CreateDeviceConnectionConfigInput as Config,
  DeviceConnectionConfigDTO,
  DeviceConnectionStatusManagementInput,
} from './device-connections.types';
import { statusManagementSchema } from './device-connections.validator';

const id = z.number().int().positive();
const baselineSchema = z.object({
  pointId: id,
  configId: id.nullable(),
  channelIds: z.array(id),
});

export function readAdditionBaseline(json: string) {
  try {
    return baselineSchema.parse(JSON.parse(json));
  } catch {
    throw new ConflictError('Invalid add-parameter device history');
  }
}

export interface AdditionPoint {
  id: number;
  stationId: string;
  eligibleFactoryId: number;
  systemType: string;
  live: string[];
  parameters: string[];
}

// Bind to the persisted request and stable owner, never to a point name or
// connectedParameters submitted by a client. Writers hold the live-point lock.
export async function loadAdditionPoint(
  trx: Knex.Transaction,
  requestId: number,
  stationId: string,
): Promise<AdditionPoint> {
  const rows = await trx('cems_wpms_connection_requests as r')
    .join('cems_wpms_measurement_points as mp', 'mp.request_id', 'r.id')
    .join('cems_wpms_connected_measurement_points as cp', function () {
      this.on('cp.point_code', 'mp.point_code')
        .andOn('cp.eligible_factory_id', 'r.eligible_factory_id')
        .andOn('cp.system_type', 'r.system_type');
    })
    .where('r.id', requestId)
    .where('r.request_type', 'ADD_PARAMETER')
    .where('r.status', 'WAITING_CONNECTION')
    .where('mp.point_code', stationId)
    .whereNull('r.deleted_at')
    .whereNull('mp.deleted_at')
    .whereNull('cp.deleted_at')
    .select(
      'cp.id',
      'cp.point_code',
      'cp.eligible_factory_id',
      'cp.system_type',
      'cp.parameters_json',
      'mp.parameters_json as requested',
      'mp.instruments_json',
    );
  if (rows.length !== 1)
    throw new ConflictError(
      'Add parameter point must be active and owned by this factory and system',
      {
        reason: 'ADD_PARAMETER_POINT_OWNERSHIP_INVALID',
      },
    );
  const row = rows[0];
  const live = JSON.parse(row.parameters_json) as string[];
  const instruments = row.instruments_json ? JSON.parse(row.instruments_json).parameters : null;
  const requested: string[] = instruments?.length
    ? instruments.map((item: { parameter: string }) => item.parameter)
    : JSON.parse(row.requested);
  const parameters = [...live];
  for (const name of requested) {
    if (!parameters.some((label) => parameterKey(label) === parameterKey(name)))
      parameters.push(name);
  }
  return {
    id: Number(row.id),
    stationId: row.point_code,
    eligibleFactoryId: Number(row.eligible_factory_id),
    systemType: row.system_type,
    live,
    parameters,
  };
}

export function additionDeviceKey(
  config: Pick<Config, 'stationId' | 'deviceCode' | 'protocol'>,
): string {
  return deviceConnectionIdentity({
    ...config,
    deviceCode: config.deviceCode?.trim().toUpperCase() || null,
  });
}

export function mergeSchedules(
  configs: { statusManagement?: DeviceConnectionStatusManagementInput | null }[],
): DeviceConnectionStatusManagementInput | null {
  const unique = new Map<string, DeviceConnectionStatusManagementInput['schedules'][number]>();
  for (const { statusManagement: management } of configs) {
    if (!management) continue;
    const { schedules, ...legacy } = management;
    if (!schedules.length && !legacy.startAt && !legacy.endAt && legacy.status === 'Normal')
      continue;
    for (const entry of schedules.length ? schedules : [legacy]) {
      const key = JSON.stringify([
        entry.startAt,
        entry.endAt,
        entry.status,
        [...entry.selectedParameters].sort(),
      ]);
      unique.set(key, entry);
    }
  }
  const schedules = [...unique.values()];
  return schedules.length ? { ...schedules[0], schedules } : null;
}

// An addition changes only requested channels. A full form may contain blank or
// stale fields for the original channels. Their stored values are authoritative.
export function mergeAddition(
  point: AdditionPoint,
  current: DeviceConnectionConfigDTO[],
  inputs: Config[],
  newDeviceKeys: Set<string>,
): Config[] {
  const devices = new Map<string, Config>();
  for (const config of current) {
    const key = additionDeviceKey(config);
    if (devices.has(key)) throw new ConflictError('Ambiguous existing device identity');
    devices.set(key, { ...config, channels: [...config.channels] });
  }
  const schedules = mergeSchedules([...current, ...inputs]);
  if (schedules && !statusManagementSchema.safeParse(schedules).success)
    throw new BadRequestError('Device status schedules conflict with the existing configuration');

  const submitted = new Set<string>();
  const targets = new Map<string, string>();
  // A legacy unnamed device is shown by the form as station/01, station/02, ...
  // Prefer an actual named device whenever it already owns that code.
  for (const submittedConfig of inputs) {
    const alias = current.find(
      (config, index) =>
        !config.deviceCode &&
        config.protocol === submittedConfig.protocol &&
        submittedConfig.deviceCode === `${point.stationId}/${String(index + 1).padStart(2, '0')}`,
    );
    const input =
      alias && !devices.has(additionDeviceKey(submittedConfig))
        ? { ...submittedConfig, deviceCode: null }
        : submittedConfig;
    const key = additionDeviceKey(input);
    if (submitted.has(key)) throw new BadRequestError('Duplicate device in add-parameter form');
    submitted.add(key);
    const previous = devices.get(key);
    const protectedDevice = previous && !newDeviceKeys.has(key);
    if (protectedDevice && previous.protocol !== input.protocol)
      throw new ConflictError('Cannot change an existing device protocol when adding parameters');
    const merged = {
      ...(protectedDevice ? previous : input),
      channels: [...(previous?.channels ?? [])],
    };
    if (merged.settings.dbPass === '********') {
      const stored = previous?.settings.dbPass;
      if (!stored || stored === '********' || previous?.protocol !== input.protocol)
        throw new BadRequestError('Database password must be entered again');
      merged.settings = { ...merged.settings, dbPass: stored };
    }
    for (const schedule of input.statusManagement?.schedules ?? []) {
      for (const name of schedule.selectedParameters) {
        if (name !== 'ทั้งหมด' && !approvedParameterLabel(name, point.parameters))
          throw new BadRequestError(
            'Status schedule parameters must match the selected measurement point',
          );
      }
    }
    for (const channel of input.channels) {
      const label = approvedParameterLabel(channel.dataType, point.parameters);
      if (!label)
        throw new BadRequestError('Device channel is outside this add-parameter request', {
          stationId: point.stationId,
          invalidParameters: [channel.dataType],
          allowedParameters: point.parameters,
        });
      if (point.live.includes(label)) continue;
      if (targets.has(label)) throw new BadRequestError('Duplicate added parameter in device form');
      targets.set(label, key);
      const index = merged.channels.findIndex(
        (entry) => approvedParameterLabel(entry.dataType, point.parameters) === label,
      );
      const next = { ...channel, dataType: label };
      if (index < 0) merged.channels.push(next);
      else merged.channels[index] = next;
    }
    devices.set(key, merged);
  }
  return [...devices.entries()].map(([key, config]) => ({
    ...config,
    // A retry may move a newly added mapping to another device.
    channels: config.channels.filter((channel) => {
      const label = approvedParameterLabel(channel.dataType, point.parameters);
      return !label || !targets.has(label) || targets.get(label) === key;
    }),
    statusManagement: schedules,
  }));
}
