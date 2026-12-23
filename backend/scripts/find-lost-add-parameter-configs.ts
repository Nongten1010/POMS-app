import { parseArgs } from 'node:util';
import type { Knex } from 'knex';
import { z } from 'zod';
import { approvedParameterLabel } from '../src/modules/poms-factories/poms-measurement-point-parameters';

const usage =
  'tsx scripts/find-lost-add-parameter-configs.ts [--station-id CODE] [--request-id ID | --request-no NUMBER] or --recent 1..50';
const labels = z.array(z.string().trim().min(1).max(255)).max(500);
const filters = z.object({
  'station-id': z.string().trim().min(1).max(64).optional(),
  'request-id': z
    .string()
    .regex(/^[1-9]\d*$/)
    .transform(Number)
    .pipe(z.number().int())
    .optional(),
  'request-no': z.string().trim().min(1).max(128).optional(),
  recent: z
    .string()
    .regex(/^([1-9]|[1-4]\d|50)$/)
    .transform(Number)
    .optional(),
});

interface Target {
  station_id: string;
  request_id: number | string;
  request_no: string;
  created_at: Date | string;
  status: string;
  eligible_factory_id: number | string;
  system_type: string;
  parameters_json: string;
  instruments_json: string | null;
  live_parameters: string;
}

interface Channel {
  config_id: number | string;
  device_code: string | null;
  protocol: string;
  request_id: number | string | null;
  source_request_id: number | string | null;
  source_recorded: number | boolean;
  source_status: string | null;
  retired: Date | string | null;
  channel_id: number | string | null;
  data_type: string | null;
  address_id: number | string | null;
  channel_retired: Date | string | null;
}

async function inspectPoint(db: Knex, point: Target) {
  const requestId = Number(point.request_id);
  const stationId = point.station_id;
  const activeParameters = labels.parse(JSON.parse(point.live_parameters));
  const instruments = JSON.parse(point.instruments_json ?? 'null')?.parameters;
  const requestedParameters = labels.parse(
    Array.isArray(instruments) && instruments.length
      ? instruments.map((item: { parameter: string }) => item.parameter)
      : JSON.parse(point.parameters_json),
  );
  const info = {
    stationId,
    requestId,
    requestNo: point.request_no,
    status: point.status,
    requestedParameters,
    activeParameters,
  };
  // An old code may be reused. A known source must belong to the same factory and system.
  // Never load settings_json, schedule contents or raw credentials, even for a dry run.
  const rows: Channel[] = await db('device_connection_configs as d')
    .leftJoin('device_measurement_channels as c', 'c.config_id', 'd.id')
    .leftJoin(
      'cems_wpms_connection_requests as o',
      'o.id',
      db.raw('COALESCE(d.request_id, d.source_request_id)'),
    )
    .where('d.station_id', stationId)
    .where((query) =>
      query
        .where((direct) => direct.whereNull('d.request_id').whereNull('d.source_request_id'))
        .orWhere((owned) =>
          owned
            .where('o.eligible_factory_id', point.eligible_factory_id)
            .where('o.system_type', point.system_type)
            .whereNull('o.deleted_at'),
        ),
    )
    .orderBy('d.id', 'desc')
    .orderBy('c.id', 'desc')
    .limit(2001)
    .select(
      'd.id as config_id',
      'd.device_code',
      'd.protocol',
      'd.request_id',
      'd.source_request_id',
      'd.source_recorded',
      'd.deleted_at as retired',
      'o.status as source_status',
      'c.id as channel_id',
      'c.data_type',
      'c.address_id',
      'c.deleted_at as channel_retired',
    );
  if (rows.length > 2000) return { ...info, skipped: 'HISTORY_LIMIT' };

  const fromRequest = rows.filter(
    (row) => Number(row.request_id ?? row.source_request_id) === requestId,
  );
  const firstSave = fromRequest.at(-1)?.config_id;
  if (!firstSave) return { ...info, skipped: 'NO_SAVED_CONFIG' };
  const current = rows.filter(
    (row) =>
      row.request_id == null &&
      row.retired == null &&
      row.channel_retired == null &&
      row.source_status !== 'CANCELED',
  );
  const mapped = new Set(
    current.map((row) => approvedParameterLabel(row.data_type ?? '', activeParameters)),
  );
  const originals = activeParameters.filter(
    (parameter) => !approvedParameterLabel(parameter, requestedParameters),
  );
  const missingParameters = originals.filter((parameter) => !mapped.has(parameter));
  // A subsequent direct save can already have restored the original channels.
  // Distinguish that from a remaining gap. Never turn a snapshot-only difference
  // into a repair instruction.
  const requestCurrent = fromRequest.filter((row) => row.request_id == null);
  const savedLabels = new Set(
    requestCurrent.map((row) => approvedParameterLabel(row.data_type ?? '', activeParameters)),
  );
  const describe = (row: Channel) => ({
    configId: Number(row.config_id),
    deviceCode: row.device_code,
    protocol: row.protocol,
    channelId: row.channel_id == null ? null : Number(row.channel_id),
    parameter: row.data_type,
    addressId: row.address_id == null ? null : Number(row.address_id),
  });
  // Earlier versions are evidence, not an instruction to restore them. Some channels may
  // have been removed deliberately before this request. Keep every source explicit.
  const requestCreated = new Date(point.created_at);
  const history = rows
    .filter((row) => {
      const label = approvedParameterLabel(row.data_type ?? '', activeParameters);
      if (!label || !originals.includes(label) || Number(row.config_id) >= Number(firstSave))
        return false;
      if (row.source_status !== null && row.source_status !== 'CONNECTED') return false;
      return row.request_id == null
        ? row.retired != null &&
            new Date(row.retired) >= requestCreated &&
            (row.channel_retired == null || new Date(row.channel_retired) >= requestCreated)
        : row.retired == null && row.channel_retired == null;
    })
    .map((row) => ({
      ...describe(row),
      source: row.request_id != null ? 'snapshot' : 'retired-current',
      sourceRequestId:
        row.request_id == null && row.source_request_id == null
          ? null
          : Number(row.request_id ?? row.source_request_id),
      provenanceKnown: row.request_id != null || Number(row.source_recorded) === 1,
      configDeletedAt: row.retired,
      channelDeletedAt: row.channel_retired,
    }));
  const priorCandidates = history.filter((row) =>
    missingParameters.includes(approvedParameterLabel(row.parameter ?? '', originals) ?? ''),
  );
  const restoredParameters = originals.filter(
    (label) =>
      requestCurrent.length > 0 &&
      !savedLabels.has(label) &&
      mapped.has(label) &&
      history.some(
        (row) =>
          row.source === 'retired-current' &&
          approvedParameterLabel(row.parameter ?? '', originals) === label,
      ),
  );
  return {
    ...info,
    missingParameters,
    restoredParameters,
    requestConfigIds: [...new Set(fromRequest.map((row) => Number(row.config_id)))],
    currentConfigs: current.map(describe),
    priorCandidates,
  };
}

function parseFilters(args: string[]) {
  const { values } = parseArgs({
    args,
    options: {
      'station-id': { type: 'string' },
      'request-id': { type: 'string' },
      'request-no': { type: 'string' },
      recent: { type: 'string' },
    },
  });
  const options = filters.parse(values);
  const scoped = options['station-id'] || options['request-id'] || options['request-no'];
  if (
    Boolean(options.recent) === Boolean(scoped) ||
    (options['request-id'] && options['request-no'])
  )
    throw new Error(usage);
  return options;
}

export async function findLostAddParameterConfigs(db: Knex, args: string[]) {
  const options = parseFilters(args);
  return findCandidates(db, options);
}

async function findCandidates(db: Knex, options: z.infer<typeof filters>) {
  const limit = options.recent ?? 50;
  const targets: Target[] = await db('cems_wpms_connection_requests as r')
    .join('cems_wpms_measurement_points as p', 'p.request_id', 'r.id')
    .join('cems_wpms_connected_measurement_points as live', function () {
      this.on('live.point_code', 'p.point_code')
        .andOn('live.eligible_factory_id', 'r.eligible_factory_id')
        .andOn('live.system_type', 'r.system_type');
    })
    .where('r.request_type', 'ADD_PARAMETER')
    .whereNull('r.deleted_at')
    .whereNull('p.deleted_at')
    .whereNull('live.deleted_at')
    .modify((query) => {
      if (options['station-id']) query.where('live.point_code', options['station-id']);
      if (options['request-id']) query.where('r.id', options['request-id']);
      if (options['request-no']) query.where('r.request_no', options['request-no']);
    })
    .orderBy('r.id', 'desc')
    .orderBy('p.id', 'desc')
    .limit(limit + 1)
    .select(
      'r.id as request_id',
      'r.request_no',
      'r.created_at',
      'r.status',
      'r.eligible_factory_id',
      'r.system_type',
      'live.point_code as station_id',
      'live.parameters_json as live_parameters',
      'p.parameters_json',
      'p.instruments_json',
    );
  const points = [];
  for (const target of targets.slice(0, limit)) points.push(await inspectPoint(db, target));
  return {
    mode: 'read-only',
    note: 'Review sources and timestamps before recovery. Prior versions may include intentional removals.',
    truncated: targets.length > limit,
    checked: points.length,
    withCandidates: points.filter(
      (point) => 'priorCandidates' in point && point.priorCandidates.length,
    ).length,
    withRestoredMappings: points.filter(
      (point) => 'restoredParameters' in point && point.restoredParameters.length,
    ).length,
    points,
  };
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === '--help') return console.log(usage);
  const options = parseFilters(args);
  const { db } = await import('../src/config/database');
  try {
    console.log(JSON.stringify(await findCandidates(db, options), null, 2));
  } finally {
    await db.destroy();
  }
}

if (require.main === module) {
  void main().catch(() => {
    console.error(`Read-only check failed. Verify scope and database access. Usage: ${usage}`);
    process.exitCode = 1;
  });
}
