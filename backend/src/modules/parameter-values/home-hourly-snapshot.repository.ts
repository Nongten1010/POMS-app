import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { db } from '../../config/database';
import { factoryProfileReadTable } from '../factory-profiles/factory-profile-mode';

const SNAPSHOTS = 'home_hourly_snapshots';
const STATE = 'home_hourly_snapshot_state';
const STATE_ID = 1;
const WRITE_BATCH_SIZE = 250;

type MeasurementRow = Record<string, unknown>;

export interface HomeHourlySnapshotPoint {
  connectedPointId: number;
  stationId: string | null;
  pointGeneration: string;
}

export interface HomeHourlySnapshotWrite extends HomeHourlySnapshotPoint {
  stationId: string;
  cutoff: string;
  rows: MeasurementRow[];
}

export interface HomeHourlySnapshotRecord extends HomeHourlySnapshotWrite {
  refreshedAt: Date;
}

export interface HomeHourlySnapshotLease {
  token: string;
  cursor: number;
  hasCompleted: boolean;
  sweepHadErrors: boolean;
}

interface SnapshotPointRow {
  id: number | string;
  station_id: string | null;
  point_generation: string;
}

interface SnapshotStateRow {
  scan_after_id: number | string;
  sweep_had_errors: boolean;
  ready_at: Date | null;
}

interface SnapshotReadRow {
  connected_point_id: number | string | null;
  station_id: string | null;
  point_generation: string | null;
  cutoff: string | null;
  rows_json: string | null;
  refreshed_at: Date | null;
  ready_at: Date | null;
}

function parseRows(json: string): MeasurementRow[] {
  const rows: unknown = JSON.parse(json);
  if (
    !Array.isArray(rows) ||
    rows.some((row) => row === null || typeof row !== 'object' || Array.isArray(row))
  ) {
    throw new Error('Invalid stored home hourly snapshot');
  }
  return rows as MeasurementRow[];
}

export function createHomeHourlySnapshotRepository(database: Knex = db) {
  return {
    async acquire(leaseMs: number): Promise<HomeHourlySnapshotLease | null> {
      const token = randomUUID();
      const rows: SnapshotStateRow[] = await database(STATE)
        .where('id', STATE_ID)
        .andWhere((expiry) => {
          expiry.whereNull('lease_expires_at').orWhereRaw('lease_expires_at <= SYSUTCDATETIME()');
        })
        .update({
          lease_token: token,
          lease_expires_at: database.raw('DATEADD(millisecond, ?, SYSUTCDATETIME())', [leaseMs]),
        })
        .returning(['scan_after_id', 'sweep_had_errors', 'ready_at']);
      const [state] = rows;
      return state
        ? {
            token,
            cursor: Number(state.scan_after_id),
            hasCompleted: state.ready_at !== null,
            sweepHadErrors: Boolean(state.sweep_had_errors),
          }
        : null;
    },

    async release(lease: HomeHourlySnapshotLease): Promise<void> {
      await database(STATE)
        .where({ id: STATE_ID, lease_token: lease.token })
        .update({ lease_token: null, lease_expires_at: null });
    },

    async listPoints(afterId: number, limit: number): Promise<HomeHourlySnapshotPoint[]> {
      const rows = await database<SnapshotPointRow>(
        factoryProfileReadTable('cems_wpms_connected_measurement_points'),
      )
        .whereNull('deleted_at')
        .where('id', '>', afterId)
        .orderBy('id', 'asc')
        .limit(limit)
        .select<SnapshotPointRow[]>(
          'id',
          database.raw('COALESCE(??, ??) AS ??', ['point_code', 'point_name', 'station_id']),
          database.raw('CONVERT(varchar(33), ??, 126) AS ??', ['updated_at', 'point_generation']),
        );

      return rows.map((row) => ({
        connectedPointId: Number(row.id),
        stationId: row.station_id,
        pointGeneration: row.point_generation,
      }));
    },

    async commit(
      lease: HomeHourlySnapshotLease,
      writes: readonly HomeHourlySnapshotWrite[],
      nextCursor: number,
      completed: boolean,
      hadErrors = false,
    ): Promise<boolean> {
      const sweepHadErrors = lease.sweepHadErrors || hadErrors;
      return database.transaction(async (trx) => {
        // The singleton row stays locked through the replacement. An expired lease cannot
        // publish, and another worker cannot acquire until the rows and cursor commit together.
        const changed = await trx(STATE)
          .where({ id: STATE_ID, lease_token: lease.token })
          .whereRaw('lease_expires_at > SYSUTCDATETIME()')
          .update({
            scan_after_id: completed ? 0 : nextCursor,
            sweep_had_errors: !completed && sweepHadErrors,
            lease_token: null,
            lease_expires_at: null,
            ...(completed && !sweepHadErrors
              ? { ready_at: trx.raw('COALESCE(ready_at, SYSUTCDATETIME())') }
              : {}),
          });
        if (changed !== 1) return false;

        for (let offset = 0; offset < writes.length; offset += WRITE_BATCH_SIZE) {
          const batch = writes.slice(offset, offset + WRITE_BATCH_SIZE);
          await trx(SNAPSHOTS)
            .whereIn(
              'connected_point_id',
              batch.map((point) => point.connectedPointId),
            )
            .delete();
          await trx(SNAPSHOTS).insert(
            batch.map((point) => ({
              connected_point_id: point.connectedPointId,
              station_id: point.stationId,
              point_generation: point.pointGeneration,
              cutoff: point.cutoff,
              rows_json: JSON.stringify(point.rows),
              refreshed_at: trx.raw('SYSUTCDATETIME()'),
            })),
          );
        }
        return true;
      });
    },

    async read(connectedPointIds: readonly number[]): Promise<{
      hasCompleted: boolean;
      snapshots: ReadonlyMap<number, HomeHourlySnapshotRecord>;
    }> {
      const ids = [...new Set(connectedPointIds)];
      // One JSON parameter keeps the statement below SQL Server's binding ceiling
      // even when the caller sees thousands of connected points.
      const requestedIds = database
        .select('id')
        .from(database.raw("OPENJSON(?) WITH (id BIGINT '$')", [JSON.stringify(ids)]));
      const snapshotRows = database(SNAPSHOTS)
        .select(
          'connected_point_id',
          'station_id',
          'point_generation',
          'cutoff',
          'rows_json',
          'refreshed_at',
        )
        .whereIn('connected_point_id', requestedIds)
        .as('s');
      const rows: SnapshotReadRow[] = await database({ state: STATE })
        .leftJoin(snapshotRows, (join) => join.onNotNull('state.ready_at'))
        .where('state.id', STATE_ID)
        .select('state.ready_at', 's.*');
      const snapshots = new Map<number, HomeHourlySnapshotRecord>();
      const hasCompleted = rows.some((row) => row.ready_at !== null);
      for (const row of rows) {
        if (
          row.connected_point_id === null ||
          row.station_id === null ||
          row.point_generation === null ||
          row.cutoff === null ||
          row.rows_json === null ||
          row.refreshed_at === null
        ) {
          continue;
        }
        const connectedPointId = Number(row.connected_point_id);
        snapshots.set(connectedPointId, {
          connectedPointId,
          stationId: row.station_id,
          pointGeneration: row.point_generation,
          cutoff: row.cutoff,
          rows: parseRows(row.rows_json),
          refreshedAt: row.refreshed_at,
        });
      }
      return { hasCompleted, snapshots };
    },
  };
}

export type HomeHourlySnapshotRepository = ReturnType<typeof createHomeHourlySnapshotRepository>;

export const homeHourlySnapshotRepository = createHomeHourlySnapshotRepository();
