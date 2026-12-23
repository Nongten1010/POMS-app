import type { Knex } from 'knex';
import {
  lockAlertActivationPoints,
  syncAlertParameterActivations,
} from '../alert-emails/alert-parameter-activations.repository';
import { ConflictError } from '../../shared/errors/AppError';
import { parameterKey } from '../poms-factories/poms-measurement-point-parameters';
import { readAdditionBaseline } from './add-parameter-device-configs';

/** The caller holds the source request lock until cancellation commits. */
export async function retireRequestDeviceConfigs(
  trx: Knex.Transaction,
  requestId: number,
  actorUserId: number,
): Promise<void> {
  const owned = () =>
    trx('device_connection_configs')
      .whereNull('request_id')
      .where('source_request_id', requestId)
      .whereNull('deleted_at');
  // Lock the point before the configs, then re-read ownership. A later direct
  // edit must win even if it commits between the two reads.
  const ownedBeforeLock = await owned().select();
  const additions = ownedBeforeLock.filter((row) => row.add_parameter_base_json);
  const stations = [...new Set<string>(additions.map((row) => row.station_id))];
  const points = stations.length ? await lockAlertActivationPoints(trx, stations) : [];
  const snapshots = await trx('device_connection_configs')
    .where('request_id', requestId)
    .whereNull('deleted_at')
    .forUpdate()
    .select('id');
  // Provenance, rather than station_id, protects settings from another request
  // or independently maintained settings for an already connected station.
  // The request lock prevents a save from creating a new owned row.
  const current = ownedBeforeLock.length ? await owned().forUpdate().select() : [];
  const configIds = [...snapshots, ...current].map((row) => Number(row.id));
  if (configIds.length === 0) return;

  const audit = {
    deleted_at: trx.fn.now(),
    updated_at: trx.fn.now(),
    updated_by: actorUserId,
  };
  const activeChannels = stations.length
    ? await trx('device_measurement_channels')
        .whereIn('config_id', configIds)
        .whereNull('deleted_at')
        .select('config_id', 'data_type')
    : [];
  await trx('device_measurement_channels')
    .whereIn('config_id', configIds)
    .whereNull('deleted_at')
    .update(audit);
  await trx('device_connection_configs')
    .whereIn('id', configIds)
    .whereNull('deleted_at')
    .update(audit);

  // The integration reader honors the newest id, including tombstones. Insert
  // a fresh copy of the exact pre-save version instead of reopening older rows.
  for (const row of current) {
    if (!row.add_parameter_base_json) continue;
    const base = readAdditionBaseline(row.add_parameter_base_json);
    if (base.configId === null) continue;
    if (
      !points.some(
        (point) => Number(point.id) === base.pointId && point.point_code === row.station_id,
      )
    )
      throw new ConflictError('Cannot restore settings for a different connected point');
    const original = await trx('device_connection_configs')
      .where('id', base.configId)
      .where('station_id', row.station_id)
      .whereNull('request_id')
      .whereNotNull('deleted_at')
      .first();
    if (!original || original.device_code !== row.device_code || original.protocol !== row.protocol)
      throw new ConflictError('Previous device configuration is unavailable');
    const [{ id }] = await trx('device_connection_configs')
      .insert({
        station_id: original.station_id,
        device_code: original.device_code,
        protocol: original.protocol,
        // Legacy sources were checked before the first save. This restored copy is
        // explicitly recorded, independent of the newly canceled snapshot.
        source_request_id: original.source_request_id,
        source_recorded: true,
        settings_json: original.settings_json,
        status_management_json: original.status_management_json,
        created_by: actorUserId,
        updated_by: actorUserId,
      })
      .returning('id');
    const stillConfigured = new Set(
      activeChannels
        .filter((channel) => Number(channel.config_id) === Number(row.id))
        .map((channel) => parameterKey(channel.data_type)),
    );
    const channels = await trx('device_measurement_channels')
      .where('config_id', base.configId)
      .whereIn('id', base.channelIds)
      .orderBy('id')
      .select(
        'address_id',
        'data_type',
        'value_range_json',
        'alert_low',
        'alert_high',
        'value_format',
        'scale_min',
        'scale_max',
        'gain',
        'offset_value',
        'oxygen_correction_7_percent',
        'encoding',
        'parameter_status',
      );
    if (channels.length !== base.channelIds.length)
      throw new ConflictError('Previous device channels are unavailable');
    const restored = channels.filter((channel) =>
      stillConfigured.has(parameterKey(channel.data_type)),
    );
    // Same batch size as insertChannels, below SQL Server's 2,100 bindings.
    for (let start = 0; start < restored.length; start += 100) {
      await trx('device_measurement_channels').insert(
        restored.slice(start, start + 100).map((channel) => ({
          ...channel,
          config_id: id,
          test_mode: false,
          created_by: actorUserId,
          updated_by: actorUserId,
        })),
      );
    }
  }
  if (stations.length) await syncAlertParameterActivations(trx, stations);
}
