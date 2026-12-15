import {
  factoryProfileReadTable,
  isCanonicalFactoryProfilesEnabled,
} from '../factory-profiles/factory-profile-mode';
import { env } from '../../config/env';
import { db } from '../../config/database';
import { parameterSourceDb } from '../../config/parameter-source-database';
import type { Knex } from 'knex';
import type { PermissionScopeDetails } from '../auth/permissions';
import { resolveAssignedRegions } from '../auth/regional-access';
import {
  applyAssignedFactoryAccessFilter,
  factoryAccessReadTable,
} from '../../shared/utils/factory-access-query';
import { applyFactoryType88Filter } from '../../shared/utils/factory-type-scope';
import {
  type ConnectionTestAccessContext,
  type HourlyMeasurementCutoff,
  type LatestParameterValueQuery,
  type ListParameterValuesQuery,
  type ParameterValueAccessContext,
  type ParameterValueInterval,
  type ParameterValuesTableDTO,
} from './parameter-values.types';

interface TableSummaryRow {
  schema_name: string;
  table_name: string;
  column_count: number | string;
  row_count: number | string;
}

interface StationAccessRow {
  station_id: string | null;
}

interface RegisteredParameterRow {
  parameters_json: string | null;
  instruments_json?: string | null;
}

interface StationParametersRow extends RegisteredParameterRow {
  stationId: string;
}

interface HomeHourlyTableTypeRow {
  dateType: string | null;
  timeType: string | null;
}

interface RequestedHomeHourlyTableTypeRow extends HomeHourlyTableTypeRow {
  ordinal: number;
}

interface LatestTimestampRow {
  cdate: unknown;
  ctime: unknown;
}

type HomeHourlyTableFormat = 'native' | 'legacy';
type HomeHourlyRows = { rows: Record<string, unknown>[]; tableName: string };
type TimestampPredicateValue = string | number | boolean | null;

const HOME_LOOKUP_BATCH_SIZE = 64;
const HOME_NATIVE_BATCH_SIZE = 8;
const HOME_STATION_ORDINAL = '__poms_home_hour_packet_ordinal';

export const parameterValuesRepository = {
  tableName(stationId: string, interval: ParameterValueInterval): string {
    return `${stationId}_data_${interval}`;
  },

  async tableExists(tableName: string): Promise<boolean> {
    const row = await parameterTablesQuery().where('t.name', tableName).first('t.object_id');
    return Boolean(row);
  },

  async homeHourlyTableFormat(tableName: string): Promise<HomeHourlyTableFormat | null> {
    const row = await homeHourlyTableTypesQuery()
      .where('t.name', tableName)
      .first<HomeHourlyTableTypeRow>(...homeHourlyTypeColumns());
    return row ? homeHourlyTableFormat(row) : null;
  },

  async homeHourlyTableFormats(
    tableNames: string[],
    maxConcurrency?: number,
  ): Promise<Map<string, HomeHourlyTableFormat>> {
    const groups = await readHomeBatches(
      distinctBatches(tableNames, HOME_LOOKUP_BATCH_SIZE),
      async (batch) => {
        const requested = batch.map((_, ordinal) => `(${ordinal}, ?)`).join(', ');
        // Resolve each object by its qualified name before reading its two column types.
        const rows = await parameterSourceDb.raw<RequestedHomeHourlyTableTypeRow[]>(
          `SELECT requested.ordinal,
                  TYPE_NAME(MAX(CASE WHEN c.name = 'cdate' THEN c.system_type_id END)) AS dateType,
                  TYPE_NAME(MAX(CASE WHEN c.name = 'ctime' THEN c.system_type_id END)) AS timeType
           FROM (VALUES ${requested}) AS requested(ordinal, tableName)
           CROSS APPLY (
             VALUES (OBJECT_ID(QUOTENAME(?) + '.' + QUOTENAME(requested.tableName), 'U'))
           ) AS sourceTable(objectId)
           LEFT JOIN sys.columns AS c
             ON c.object_id = sourceTable.objectId AND c.name IN ('cdate', 'ctime')
           WHERE sourceTable.objectId IS NOT NULL
           GROUP BY requested.ordinal`,
          [...batch, env.PARAMETER_DB_SCHEMA],
        );
        return rows.map((row) => [batch[row.ordinal], homeHourlyTableFormat(row)] as const);
      },
      maxConcurrency,
    );
    return new Map(groups.flat());
  },

  async listTables(): Promise<ParameterValuesTableDTO[]> {
    const rows = await parameterSourceDb<TableSummaryRow>('sys.tables as t')
      .with('column_counts', (builder) => {
        builder
          .select('object_id')
          .count<{ column_count: number }[]>({ column_count: '*' })
          .from('sys.columns')
          .groupBy('object_id');
      })
      .with('row_counts', (builder) => {
        builder
          .select('object_id')
          .sum<{ row_count: number }[]>({ row_count: 'rows' })
          .from('sys.partitions')
          .whereIn('index_id', [0, 1])
          .groupBy('object_id');
      })
      .join('sys.schemas as s', 't.schema_id', 's.schema_id')
      .join('column_counts as cc', 't.object_id', 'cc.object_id')
      .leftJoin('row_counts as rc', 't.object_id', 'rc.object_id')
      .where('s.name', env.PARAMETER_DB_SCHEMA)
      .select({
        schema_name: 's.name',
        table_name: 't.name',
        column_count: 'cc.column_count',
        row_count: parameterSourceDb.raw('COALESCE(rc.row_count, 0)'),
      })
      .orderBy('t.name', 'asc');

    return rows.map((row) => ({
      schemaName: row.schema_name,
      tableName: row.table_name,
      columnCount: Number(row.column_count),
      rowCount: Number(row.row_count),
    }));
  },

  async listAccessibleStationIds(access: ParameterValueAccessContext): Promise<string[]> {
    const rows = await buildStationAccessQuery(access)
      .whereNotNull('p.point_code')
      .distinct<StationAccessRow[]>({ station_id: 'p.point_code' })
      .orderBy('p.point_code', 'asc');

    return rows
      .map((row) => row.station_id)
      .filter((stationId): stationId is string => Boolean(stationId));
  },

  async canAccessStation(stationId: string, access: ParameterValueAccessContext): Promise<boolean> {
    const row = await buildStationAccessQuery(access)
      .where((builder) => {
        builder.where('p.point_code', stationId).orWhere('p.point_name', stationId);
      })
      .select('p.id')
      .first();

    return Boolean(row);
  },

  async stationExists(stationId: string): Promise<boolean> {
    const row = await db(factoryProfileReadTable('cems_wpms_connected_measurement_points', 'p'))
      .whereNull('p.deleted_at')
      .where((builder) => {
        builder.where('p.point_code', stationId).orWhere('p.point_name', stationId);
      })
      .select('p.id')
      .first();

    return Boolean(row);
  },

  async canAccessStationForConnectionTest(
    stationId: string,
    access: ParameterValueAccessContext,
  ): Promise<boolean> {
    const connected = await this.canAccessStation(stationId, access);
    if (connected) return true;

    const row = await buildWaitingConnectionStationAccessQuery(access)
      .where((builder) => {
        builder.where('p.point_code', stationId).orWhere('p.point_name', stationId);
      })
      .select('p.id')
      .first();

    return Boolean(row);
  },

  async canAccessStationForConnectionReview(
    stationId: string,
    access: ParameterValueAccessContext,
  ): Promise<boolean> {
    if (!hasConnectionReviewScope(access)) return false;
    const connected = await matchConnectionReviewStation(
      buildConnectedStationReviewAccessQuery(access),
      stationId,
    )
      .select('p.id')
      .first();
    if (connected) return true;

    const row = await matchConnectionReviewStation(
      buildConnectionReviewStationAccessQuery(access),
      stationId,
    )
      .select('p.id')
      .first();

    return Boolean(row);
  },

  async connectionTestInterval(
    stationId: string,
    access: ConnectionTestAccessContext,
  ): Promise<'real' | '1m'> {
    const review = access.permission === 'cems_wpms_requests:approve';
    if (review && !hasConnectionReviewScope(access)) return '1m';

    const sources = [
      {
        query: review
          ? buildConnectedStationReviewAccessQuery(access)
          : buildStationAccessQuery(access),
        requestSnapshot: false,
      },
      {
        query: review
          ? buildConnectionReviewStationAccessQuery(access)
          : buildWaitingConnectionStationAccessQuery(access),
        requestSnapshot: true,
      },
    ];

    for (const { query, requestSnapshot } of sources) {
      if (review) {
        matchConnectionReviewStation(query, stationId);
      } else {
        query.where((builder) => {
          builder.where('p.point_code', stationId).orWhere('p.point_name', stationId);
        });
      }
      const config = await query
        .join('device_connection_configs as dc', function joinStationConfig() {
          // Display names may match another station code; use them only for legacy points.
          this.on(function stationAlias() {
            this.on('dc.station_id', '=', 'p.point_code').orOn(function legacyStationName() {
              this.onNull('p.point_code').andOn('dc.station_id', '=', 'p.point_name');
            });
          });
          if (requestSnapshot) this.andOn('dc.request_id', '=', 'p.request_id');
          else this.andOnNull('dc.request_id');
        })
        .whereNull('dc.deleted_at')
        .whereIn('dc.protocol', ['MODBUS_RTU', 'MODBUS_TCP', 'DCON_ASCII'])
        .select('dc.protocol')
        .first();
      if (config) return 'real';
    }

    return '1m';
  },

  async listRegisteredParameters(
    stationId: string,
    access: ParameterValueAccessContext,
  ): Promise<string[]> {
    return (await this.listAccessibleStationParameters(stationId, access)) ?? [];
  },

  async listAccessibleStationParameters(
    stationId: string,
    access: ParameterValueAccessContext,
  ): Promise<string[] | null> {
    const rows = await buildStationAccessQuery(access)
      .where((builder) => {
        builder.where('p.point_code', stationId).orWhere('p.point_name', stationId);
      })
      .select<RegisteredParameterRow[]>('p.parameters_json', 'p.instruments_json');

    return rows.length === 0
      ? null
      : uniqueRegisteredParameters(rows.flatMap(parseRegisteredParametersFromRow));
  },

  async listAccessibleStationParametersForHome(
    stationIds: string[],
    access: ParameterValueAccessContext,
    maxConcurrency?: number,
  ): Promise<Map<string, string[]>> {
    const groups = await readHomeBatches(
      distinctBatches(stationIds, HOME_LOOKUP_BATCH_SIZE),
      (batch) =>
        stationParametersByRequestedId(access, 'p.point_code')
          .with(
            'requested',
            db.raw(
              `SELECT stationId FROM (VALUES ${batch.map(() => '(?)').join(', ')}) AS ids(stationId)`,
              batch,
            ),
          )
          .unionAll([
            stationParametersByRequestedId(access, 'p.point_name').where((builder) => {
              builder
                .whereNull('p.point_code')
                .orWhere('p.point_code', '<>', db.ref('requested.stationId'));
            }),
          ]),
      maxConcurrency,
    );
    const byStation = new Map<string, string[]>();
    for (const { stationId, ...row } of groups.flat()) {
      const parameters = byStation.get(stationId) ?? [];
      parameters.push(...parseRegisteredParametersFromRow(row));
      byStation.set(stationId, parameters);
    }
    for (const [stationId, parameters] of byStation) {
      byStation.set(stationId, uniqueRegisteredParameters(parameters));
    }
    return byStation;
  },

  async listRegisteredParametersForConnectionTest(
    stationId: string,
    access: ParameterValueAccessContext,
  ): Promise<string[]> {
    const connectedRows = await buildStationAccessQuery(access)
      .where((builder) => {
        builder.where('p.point_code', stationId).orWhere('p.point_name', stationId);
      })
      .select<RegisteredParameterRow[]>('p.parameters_json', 'p.instruments_json');

    const waitingRows = await buildWaitingConnectionStationAccessQuery(access)
      .where((builder) => {
        builder.where('p.point_code', stationId).orWhere('p.point_name', stationId);
      })
      .select<RegisteredParameterRow[]>('p.parameters_json', 'p.instruments_json');

    return uniqueRegisteredParameters(
      [...connectedRows, ...waitingRows].flatMap((row) => parseRegisteredParametersFromRow(row)),
    );
  },

  async listRegisteredParametersForConnectionReview(
    stationId: string,
    access: ParameterValueAccessContext,
  ): Promise<string[]> {
    if (!hasConnectionReviewScope(access)) return [];

    const connectedRows = await matchConnectionReviewStation(
      buildConnectedStationReviewAccessQuery(access),
      stationId,
    ).select<RegisteredParameterRow[]>('p.parameters_json', 'p.instruments_json');
    const reviewRows = await matchConnectionReviewStation(
      buildConnectionReviewStationAccessQuery(access),
      stationId,
    ).select<RegisteredParameterRow[]>('p.parameters_json', 'p.instruments_json');

    return uniqueRegisteredParameters(
      [...connectedRows, ...reviewRows].flatMap((row) => parseRegisteredParametersFromRow(row)),
    );
  },

  async earliestMeasurementDate(stationId: string): Promise<string | null> {
    const row = await parameterSourceDb
      .withSchema(env.PARAMETER_DB_SCHEMA)
      .from(this.tableName(stationId, '60m'))
      .min({ cdate: 'cdate' })
      .first();
    const value = row ? serializeRow(row).cdate : null;
    return typeof value === 'string' ? value.slice(0, 10) : null;
  },

  async listMinuteRows(query: {
    stationId: string;
    date: string;
    hour: string;
  }): Promise<Record<string, unknown>[]> {
    const rows: Record<string, unknown>[] = await parameterSourceDb
      .withSchema(env.PARAMETER_DB_SCHEMA)
      .from<Record<string, unknown>>(this.tableName(query.stationId, '1m'))
      .select('*')
      // Preserve TIME(7) fractions before the SQL Server driver converts time to Date.
      .select(parameterSourceDb.raw('CAST(?? AS varchar(16)) AS ??', ['ctime', '__minute_ctime']))
      .where('cdate', query.date)
      .where('ctime', '>=', `${query.hour}:00:00`)
      .modify((builder) => {
        if (query.hour !== '23')
          builder.where('ctime', '<', `${String(Number(query.hour) + 1).padStart(2, '0')}:00:00`);
      })
      .orderBy('ctime', 'asc');
    return rows.map((row) => {
      const { __minute_ctime: measuredTime, ...stored } = row;
      return serializeRow({ ...stored, ctime: measuredTime });
    });
  },

  async listRows(
    query: ListParameterValuesQuery,
  ): Promise<{ rows: Record<string, unknown>[]; tableName: string }> {
    const tableName = this.tableName(query.stationId, query.interval);
    const rows = await parameterSourceDb
      .withSchema(env.PARAMETER_DB_SCHEMA)
      .from<Record<string, unknown>>(tableName)
      .select('*')
      .where('cdate', '>=', query.startDate)
      .where('cdate', '<=', query.endDate)
      .orderBy('cdate', 'desc')
      .orderBy('ctime', 'desc');

    return {
      tableName,
      rows: rows.map(serializeRow),
    };
  },

  async latestRowsForNativeHomeHour(
    query: LatestParameterValueQuery,
    cutoff: HourlyMeasurementCutoff,
  ): Promise<HomeHourlyRows> {
    const tableName = this.tableName(query.stationId, query.interval);
    const { sql, bindings } = nativeHomeHourStatement(tableName, cutoff);
    const rows = await parameterSourceDb.raw<Record<string, unknown>[]>(sql, bindings);

    return { tableName, rows: rows.map(serializeRow) };
  },

  async latestRowsForNativeHomeHours(
    stationIds: string[],
    cutoff: HourlyMeasurementCutoff,
    maxConcurrency?: number,
  ): Promise<Map<string, HomeHourlyRows>> {
    const groups = await readHomeBatches(
      distinctBatches(stationIds, HOME_NATIVE_BATCH_SIZE),
      async (batch) => {
        const results: [string, HomeHourlyRows][] = batch.map((stationId) => [
          stationId,
          { rows: [], tableName: this.tableName(stationId, '60m') },
        ]);
        const statements = results.map(([, result], ordinal) =>
          nativeHomeHourStatement(result.tableName, cutoff, ordinal),
        );
        try {
          // Independent SELECTs preserve heterogeneous station columns and their SQL types.
          const rows = await parameterSourceDb.raw<Record<string, unknown>[]>(
            statements.map(({ sql }) => sql).join(';\n'),
            statements.flatMap(({ bindings }) => bindings),
          );
          for (const { [HOME_STATION_ORDINAL]: ordinal, ...row } of rows) {
            const entry = typeof ordinal === 'number' ? results[ordinal] : undefined;
            if (!entry) throw new Error('Missing station ordinal in hourly batch result');
            entry[1].rows.push(serializeRow(row));
          }
          return results;
        } catch {
          // An absent entry tells the service to retry only this batch's stations individually.
          return [];
        }
      },
      maxConcurrency,
    );
    return new Map(groups.flat());
  },

  async latestRow(
    query: LatestParameterValueQuery,
  ): Promise<{ row: Record<string, unknown> | null; tableName: string }> {
    const tableName = this.tableName(query.stationId, query.interval);
    const row = await parameterSourceDb
      .withSchema(env.PARAMETER_DB_SCHEMA)
      .from<Record<string, unknown>>(tableName)
      .select('*')
      .orderBy('cdate', 'desc')
      .orderBy('ctime', 'desc')
      .first();

    return {
      tableName,
      row: row ? serializeRow(row) : null,
    };
  },

  async latestRows(
    query: LatestParameterValueQuery,
    limit: number,
  ): Promise<{ rows: Record<string, unknown>[]; tableName: string }> {
    const tableName = this.tableName(query.stationId, query.interval);
    const rows = await parameterSourceDb
      .withSchema(env.PARAMETER_DB_SCHEMA)
      .from<Record<string, unknown>>(tableName)
      .select('*')
      .orderBy('cdate', 'desc')
      .orderBy('ctime', 'desc')
      .limit(limit);

    return {
      tableName,
      rows: rows.map(serializeRow),
    };
  },

  async latestRowsAtLatestTimestamp(
    query: LatestParameterValueQuery,
  ): Promise<{ rows: Record<string, unknown>[]; tableName: string }> {
    const tableName = this.tableName(query.stationId, query.interval);
    const latestTimestamp = await parameterSourceDb
      .withSchema(env.PARAMETER_DB_SCHEMA)
      .from<LatestTimestampRow>(tableName)
      .select('cdate', 'ctime')
      .orderBy('cdate', 'desc')
      .orderBy('ctime', 'desc')
      .first();

    if (!latestTimestamp) return { tableName, rows: [] };

    const timestampPredicate = serializeLatestTimestamp(latestTimestamp);
    const rows = await parameterSourceDb
      .withSchema(env.PARAMETER_DB_SCHEMA)
      .from<Record<string, unknown>>(tableName)
      .select('*')
      .where('cdate', timestampPredicate.cdate)
      .where('ctime', timestampPredicate.ctime)
      .orderBy('station_id', 'asc');

    return {
      tableName,
      rows: rows.map(serializeRow),
    };
  },

  async latestRowsAtOrBeforeHour(
    query: LatestParameterValueQuery,
    cutoff: HourlyMeasurementCutoff,
  ): Promise<{ rows: Record<string, unknown>[]; tableName: string }> {
    const tableName = this.tableName(query.stationId, query.interval);
    const endOfHour = `${String(cutoff.hour).padStart(2, '0')}:59:59.9999999`;
    const latestTimestamp = await parameterSourceDb
      .withSchema(env.PARAMETER_DB_SCHEMA)
      .from<LatestTimestampRow>(tableName)
      .select('cdate', 'ctime')
      .where((builder) => {
        builder.where('cdate', '<', cutoff.date).orWhere((sameDate) => {
          sameDate.where('cdate', cutoff.date).andWhere('ctime', '<=', endOfHour);
        });
      })
      .orderBy('cdate', 'desc')
      .orderBy('ctime', 'desc')
      .first();

    if (!latestTimestamp) return { tableName, rows: [] };

    const timestampPredicate = serializeLatestTimestamp(latestTimestamp);
    const rows = await parameterSourceDb
      .withSchema(env.PARAMETER_DB_SCHEMA)
      .from<Record<string, unknown>>(tableName)
      .select('*')
      .where('cdate', timestampPredicate.cdate)
      .where('ctime', timestampPredicate.ctime)
      .orderBy('station_id', 'asc');

    return {
      tableName,
      rows: rows.map(serializeRow),
    };
  },
};

function distinctBatches(values: string[], size: number): string[][] {
  const batchValues = [...new Set(values)];
  const batches: string[][] = [];
  for (let offset = 0; offset < batchValues.length; offset += size) {
    batches.push(batchValues.slice(offset, offset + size));
  }
  return batches;
}

async function readHomeBatches<T>(
  batches: string[][],
  readBatch: (batch: string[]) => PromiseLike<T>,
  maxConcurrency?: number,
): Promise<T[]> {
  if (maxConcurrency === undefined) return Promise.all(batches.map(readBatch));
  if (!Number.isSafeInteger(maxConcurrency) || maxConcurrency < 1) {
    throw new RangeError('Hourly batch concurrency must be a positive integer');
  }

  const results: T[] = [];
  for (let offset = 0; offset < batches.length; offset += maxConcurrency) {
    // Wait for every active query before reporting a failure to the refresh worker.
    const settled = await Promise.allSettled(
      batches.slice(offset, offset + maxConcurrency).map(async (batch) => readBatch(batch)),
    );
    for (const result of settled) {
      if (result.status === 'rejected') throw result.reason;
      results.push(result.value);
    }
  }
  return results;
}

function parameterTablesQuery() {
  return parameterSourceDb('sys.tables as t')
    .join('sys.schemas as s', 't.schema_id', 's.schema_id')
    .where('s.name', env.PARAMETER_DB_SCHEMA);
}

function homeHourlyTableTypesQuery() {
  return parameterTablesQuery()
    .leftJoin('sys.columns as d', function joinDateColumn() {
      this.on('d.object_id', 't.object_id').andOnVal('d.name', 'cdate');
    })
    .leftJoin('sys.columns as c', function joinTimeColumn() {
      this.on('c.object_id', 't.object_id').andOnVal('c.name', 'ctime');
    });
}

function homeHourlyTypeColumns() {
  return [
    parameterSourceDb.raw('TYPE_NAME(d.system_type_id) AS dateType'),
    parameterSourceDb.raw('TYPE_NAME(c.system_type_id) AS timeType'),
  ];
}

function homeHourlyTableFormat(row: HomeHourlyTableTypeRow): HomeHourlyTableFormat {
  return row.dateType === 'date' && row.timeType === 'time' ? 'native' : 'legacy';
}

function stationParametersByRequestedId(
  access: ParameterValueAccessContext,
  pointColumn: 'p.point_code' | 'p.point_name',
) {
  return buildStationAccessQuery(access)
    .join('requested', pointColumn, 'requested.stationId')
    .select<
      StationParametersRow[]
    >('requested.stationId', 'p.parameters_json', 'p.instruments_json');
}

function nativeHomeHourStatement(
  tableName: string,
  cutoff: HourlyMeasurementCutoff,
  ordinal?: number,
) {
  const bindings: (string | number)[] = [env.PARAMETER_DB_SCHEMA, tableName, cutoff.date];
  const hasNextHour = cutoff.hour < 23;
  if (hasNextHour) bindings.push(`${String(cutoff.hour + 1).padStart(2, '0')}:00:00`);
  if (ordinal !== undefined) bindings.unshift(ordinal);

  // WITH TIES retains all parameter rows in the selected hour. The outer sort
  // preserves the original time ordering even when serialization truncates fractions.
  return {
    sql: `SELECT ${ordinal === undefined ? '' : `CAST(? AS int) AS [${HOME_STATION_ORDINAL}], `}latest.*
          FROM (
            SELECT TOP (1) WITH TIES *
            FROM ??.??
            WHERE cdate = ? AND ctime IS NOT NULL ${hasNextHour ? 'AND ctime < ?' : ''}
            ORDER BY DATEPART(hour, ctime) DESC
          ) AS latest
          ORDER BY latest.ctime DESC`,
    bindings,
  };
}

function parseRegisteredParametersFromRow(row: RegisteredParameterRow): string[] {
  const instrumentParameters = parseInstrumentParameters(row.instruments_json);
  if (instrumentParameters.length > 0) return instrumentParameters;
  return parseRegisteredParameters(row.parameters_json);
}

function parseInstrumentParameters(value: string | null | undefined): string[] {
  if (!value) return [];

  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return [];
    const parameters = (parsed as Record<string, unknown>).parameters;
    if (!Array.isArray(parameters)) return [];

    return parseParameterList(parameters);
  } catch {
    return [];
  }
}

function parseRegisteredParameters(value: string | null): string[] {
  if (!value) return [];

  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parseParameterList(parsed);
  } catch {
    return [];
  }
}

function parseParameterList(parameters: unknown[]): string[] {
  return parameters.flatMap((item) => {
    if (typeof item === 'string') return [item];
    if (!item || typeof item !== 'object') return [];

    const parameter = item as Record<string, unknown>;
    return [parameter.parameter, parameter.code, parameter.name].filter(
      (value): value is string => typeof value === 'string',
    );
  });
}

function uniqueRegisteredParameters(parameters: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const parameter of parameters) {
    const value = parameter.trim();
    const key = value.toLowerCase();
    if (!value || seen.has(key)) continue;
    seen.add(key);
    result.push(value);
  }

  return result;
}

function buildStationAccessQuery(access: ParameterValueAccessContext): Knex.QueryBuilder {
  const query = db(
    factoryProfileReadTable('cems_wpms_connected_measurement_points', 'p'),
  ).whereNull('p.deleted_at');

  const scopeValue = getAccessScopeValue(access.scope);
  if (scopeValue === 'ALL') return query;

  const scopedQuery = joinStationLocation(query);
  applyStationAccessFilter(scopedQuery, access, 'p');
  return scopedQuery;
}

function joinStationLocation(query: Knex.QueryBuilder) {
  return query
    .leftJoin(factoryProfileReadTable('eligible_factories', 'ef'), function joinEligibleFactory() {
      this.on('ef.id', '=', 'p.eligible_factory_id').andOnNull('ef.deleted_at');
    })
    .leftJoin(factoryAccessReadTable('f'), function joinFactory() {
      this.on(function joinFactoryKeys() {
        this.on('f.fid', '=', 'p.factory_id')
          .orOn('f.code', '=', 'p.factory_id')
          .orOn('f.fid', '=', 'ef.source_factory_id')
          .orOn('f.code', '=', 'ef.factory_registration_no_new')
          .orOn('f.fid', '=', 'ef.factory_registration_no_new')
          .orOn('f.code', '=', 'ef.source_factory_id');
      }).andOnNull('f.deleted_at');
    })
    .leftJoin('provinces as pr', function joinProvince() {
      if (isCanonicalFactoryProfilesEnabled()) {
        this.on('pr.name_th', '=', 'ef.province_name').orOn(function masterFallback() {
          this.onNull('ef.id').andOn('pr.id', '=', 'f.province_id');
        });
      } else {
        this.on('pr.id', '=', 'f.province_id').orOn('pr.name_th', '=', 'ef.province_name');
      }
    })
    .leftJoin('industrial_estates as ie', function joinEstate() {
      if (isCanonicalFactoryProfilesEnabled()) {
        this.on(function currentEstate() {
          this.on('ie.name_th', '=', 'ef.industrial_estate_name').orOn(function masterFallback() {
            this.onNull('ef.id').andOn('ie.id', '=', 'f.industrial_estate_id');
          });
        }).andOnNull('ie.deleted_at');
      } else {
        this.on('ie.id', '=', 'f.industrial_estate_id').andOnNull('ie.deleted_at');
      }
    });
}

function buildWaitingConnectionStationAccessQuery(access: ParameterValueAccessContext) {
  const query = db('cems_wpms_measurement_points as p')
    .join('cems_wpms_connection_requests as r', 'r.id', 'p.request_id')
    .whereNull('p.deleted_at')
    .whereNull('r.deleted_at')
    .where('r.status', 'WAITING_CONNECTION');

  const scopeValue = getAccessScopeValue(access.scope);
  if (scopeValue === 'ALL') return query;

  const scopedQuery = query
    .leftJoin(factoryAccessReadTable('f'), function joinFactory() {
      this.on('f.fid', '=', 'r.factory_id').andOnNull('f.deleted_at');
    })
    .leftJoin('provinces as pr', 'pr.id', 'f.province_id')
    .leftJoin('industrial_estates as ie', function joinEstate() {
      this.on('ie.id', '=', 'f.industrial_estate_id').andOnNull('ie.deleted_at');
    })
    .leftJoin('cems_wpms_request_factory_snapshots as fs', function joinFactorySnapshot() {
      this.on('fs.request_id', '=', 'r.id').andOnNull('fs.deleted_at');
    });

  applyStationAccessFilter(scopedQuery, access, 'r');
  return scopedQuery;
}

function hasConnectionReviewScope(access: ParameterValueAccessContext): boolean {
  return ['ALL', 'IN_REGION', 'IN_PROVINCE', 'IN_ESTATE', 'FACTORY_TYPE_88'].includes(
    getAccessScopeValue(access.scope) ?? '',
  );
}

function matchConnectionReviewStation(query: Knex.QueryBuilder, stationId: string) {
  return query.where((builder) => {
    builder.where('p.point_code', stationId).orWhere((legacy) => {
      legacy.whereNull('p.point_code').where('p.point_name', stationId);
    });
  });
}

function buildConnectedStationReviewAccessQuery(access: ParameterValueAccessContext) {
  const scope = toScopeDetails(access.scope);
  if (scope.scope !== 'IN_PROVINCE' && scope.scope !== 'IN_ESTATE') {
    // Live profiles retain region names; do not infer codes from historical requests.
    return buildStationAccessQuery(access);
  }

  const query = joinStationLocation(
    db(factoryProfileReadTable('cems_wpms_connected_measurement_points', 'p')).whereNull(
      'p.deleted_at',
    ),
  );
  if (scope.scope === 'IN_PROVINCE') {
    const province = normalizeLocationValue(scope.province);
    if (!province) return query.whereRaw('1 = 0');
    return query.where((builder) => {
      builder
        .where('pr.name_th', province)
        .orWhereRaw('CAST(pr.id AS varchar(32)) = ?', [province]);
    });
  }

  const estate = connectionReviewEstateCode(scope);
  if (!estate) return query.whereRaw('1 = 0');
  return query.where((builder) => {
    builder.where('ie.code', estate).orWhere('ie.name_th', estate);
  });
}

// Approval follows the request snapshot, just like connection-request approval.
// Keep this separate from the helper used to authorize device-setting writes.
function buildConnectionReviewStationAccessQuery(access: ParameterValueAccessContext) {
  const query = db('cems_wpms_measurement_points as p')
    .join('cems_wpms_connection_requests as r', 'r.id', 'p.request_id')
    .whereNull('p.deleted_at')
    .whereNull('r.deleted_at')
    .whereIn('r.status', ['WAITING_CONNECTION', 'CONNECTION_CONFIRMED']);
  const scope = toScopeDetails(access.scope);
  if (scope.scope === 'ALL') return query;

  query.join('cems_wpms_request_factory_snapshots as fs', function joinFactorySnapshot() {
    this.on('fs.request_id', '=', 'r.id').andOnNull('fs.deleted_at');
  });
  switch (scope.scope) {
    case 'IN_REGION': {
      const regions = resolveAssignedRegions(scope.region, access.regionalAccess);
      if (regions.length === 0) return query.whereRaw('1 = 0');
      return query.where((builder) => {
        builder.whereIn('fs.region_name', regions).orWhereIn('fs.region_code', regions);
      });
    }
    case 'IN_PROVINCE': {
      const province = normalizeLocationValue(scope.province);
      if (!province) return query.whereRaw('1 = 0');
      return query.where((builder) => {
        builder.where('fs.province_name', province).orWhere('fs.province_code', province);
      });
    }
    case 'IN_ESTATE': {
      const estate = connectionReviewEstateCode(scope);
      return estate ? query.where('fs.industrial_estate_code', estate) : query.whereRaw('1 = 0');
    }
    case 'FACTORY_TYPE_88':
      applyFactoryType88Filter(query, 'fs.factory_main_type_code');
      return query;
    default:
      return query.whereRaw('1 = 0');
  }
}

function connectionReviewEstateCode(scope: PermissionScopeDetails): string | null {
  // Match the legacy qualifiers accepted by the approval flow.
  for (const key of [
    'estateCode',
    'industrialEstateCode',
    'estate',
    'estateId',
    'industrialEstateId',
  ]) {
    const value = Reflect.get(scope, key);
    if (typeof value === 'string') return normalizeLocationValue(value);
    if (
      (key === 'estateId' || key === 'industrialEstateId') &&
      typeof value === 'number' &&
      Number.isFinite(value)
    ) {
      return String(value);
    }
  }
  return null;
}

export function buildStationAccessQueryForTests(access: ParameterValueAccessContext) {
  return buildStationAccessQuery(access);
}

export function buildWaitingConnectionStationAccessQueryForTests(
  access: ParameterValueAccessContext,
) {
  return buildWaitingConnectionStationAccessQuery(access);
}

export function buildConnectionReviewStationAccessQueryForTests(
  access: ParameterValueAccessContext,
) {
  return buildConnectionReviewStationAccessQuery(access);
}

export function parseRegisteredParametersFromRowForTests(row: RegisteredParameterRow): string[] {
  return uniqueRegisteredParameters(parseRegisteredParametersFromRow(row));
}

function serializeRow(row: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(row).map(([key, value]) => [key, serializeValue(key, value)]),
  );
}

function getAccessScopeValue(
  scope: ParameterValueAccessContext['scope'],
): string | null | undefined {
  return scope && typeof scope === 'object' ? scope.scope : scope;
}

function toScopeDetails(scope: ParameterValueAccessContext['scope']): PermissionScopeDetails {
  return scope && typeof scope === 'object'
    ? scope
    : { scope: (scope ?? null) as PermissionScopeDetails['scope'] };
}

function applyStationAccessFilter(
  query: Knex.QueryBuilder,
  access: ParameterValueAccessContext,
  ownerAlias: 'p' | 'r',
): void {
  const scope = toScopeDetails(access.scope);

  switch (scope.scope) {
    case 'IN_REGION': {
      const regions = resolveAssignedRegions(scope.region, access.regionalAccess);
      if (regions.length === 0) query.whereRaw('1 = 0');
      else query.whereIn('pr.region', regions);
      return;
    }
    case 'IN_PROVINCE': {
      const province = normalizeLocationValue(scope.province);
      if (!province) query.whereRaw('1 = 0');
      else query.where('pr.name_th', province);
      return;
    }
    case 'IN_ESTATE': {
      const estate = normalizeLocationValue(scope.estateCode ?? scope.estate);
      if (!estate) {
        query.whereRaw('1 = 0');
      } else {
        query.where((builder) => {
          builder.where('ie.code', estate).orWhere('ie.name_th', estate);
        });
      }
      return;
    }
    case 'OWN_FACTORY':
      query.where((builder) => {
        builder.where(`${ownerAlias}.created_by`, access.actorUserId).orWhere((factoryBuilder) => {
          applyAssignedFactoryAccessFilter(factoryBuilder, access.actorUserId);
        });
      });
      return;
    case 'FACTORY_TYPE_88':
      applyFactoryType88Filter(
        query,
        ownerAlias === 'p' ? ['ef.factory_type_sequence'] : ['fs.factory_main_type_code'],
      );
      return;
    default:
      query.whereRaw('1 = 0');
  }
}

function normalizeLocationValue(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim();
  return trimmed && trimmed.toLowerCase() !== 'all' ? trimmed : null;
}

function serializeValue(key: string, value: unknown): unknown {
  if (!(value instanceof Date)) return value;

  if (key === 'cdate' || key === 'udate') {
    return value.toISOString().slice(0, 10);
  }

  if (key === 'ctime' || key === 'utime') {
    return value.toISOString().slice(11, 19);
  }

  return value.toISOString();
}

function serializeLatestTimestamp(row: LatestTimestampRow): {
  cdate: TimestampPredicateValue;
  ctime: TimestampPredicateValue;
} {
  return {
    cdate: serializeTimestampPredicateValue('cdate', row.cdate),
    ctime: serializeTimestampPredicateValue('ctime', row.ctime),
  };
}

function serializeTimestampPredicateValue(
  key: 'cdate' | 'ctime',
  value: unknown,
): TimestampPredicateValue {
  const serialized = serializeValue(key, value);
  if (serialized === null || serialized === undefined) return null;
  if (
    typeof serialized === 'string' ||
    typeof serialized === 'number' ||
    typeof serialized === 'boolean'
  ) {
    return serialized;
  }

  return String(serialized);
}
