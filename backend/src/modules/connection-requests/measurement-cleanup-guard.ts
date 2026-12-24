import { createHash } from 'node:crypto';
import type { Knex } from 'knex';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { cleanupSqlIdentifier } from './connection-measurement-cleanup-schema';

interface SourceColumn {
  name: string;
  is_nullable: boolean | number;
}

/** Serialize overlapping requests before reading receipts, including retries with a new request ID. */
export async function lockCleanupStations(
  trx: Knex.Transaction,
  stationIds: string[],
): Promise<string> {
  const sourceKey = createHash('sha256')
    .update(JSON.stringify([env.DB_HOST.toLowerCase(), env.DB_PORT, env.DB_NAME.toLowerCase()]))
    .digest('hex');
  const resource = `poms-measurement-cleanup:${sourceKey}`;
  const lock = async (name: string, mode: 'Shared' | 'Exclusive') => {
    await trx.raw(
      `DECLARE @result int;
       EXEC @result = sys.sp_getapplock @Resource = ?,
         @LockMode = ?, @LockOwner = 'Transaction', @LockTimeout = 15000;
       IF @result < 0 THROW 51000, 'Measurement cleanup lock unavailable', 1;`,
      [name, mode],
    );
  };
  // Older workers take the original resource exclusively. Keep compatibility during rollout.
  await lock(resource, 'Shared');
  const keys = new Set(
    stationIds.map((id) => createHash('sha256').update(id.trim().toUpperCase()).digest('hex')),
  );
  // Always acquire all station locks in the same order before locking any table.
  for (const key of [...keys].sort()) await lock(`${resource}:${key}`, 'Exclusive');
  return sourceKey;
}

export class CleanupCheckError extends Error {
  constructor(
    readonly reason:
      | 'station_unavailable'
      | 'station_mismatch'
      | 'unit_ambiguous'
      | 'metadata_unavailable',
    readonly tableName?: string,
  ) {
    super(reason);
  }
}

// Only log known reasons and the affected table. Driver errors may contain SQL and values.
export function logCleanupFailure(requestId: number, requestType: string, error: unknown): void {
  const { number, code } = (error ?? {}) as { number?: number; code?: string };
  const timedOut = code === 'ETIMEOUT' || number === 1222;
  const reason =
    error instanceof CleanupCheckError
      ? error.reason
      : number === 51000
        ? 'lock_unavailable'
        : timedOut
          ? 'timeout'
          : 'cleanup_failed';
  logger.error('[measurement-cleanup] Cleanup could not be confirmed', {
    requestId,
    requestType,
    reason,
    ...(error instanceof CleanupCheckError && error.tableName
      ? { tableName: error.tableName }
      : {}),
  });
}

/** Every existing table must pass before the caller mutates any point in the transaction. */
export async function lockStationTable(
  trx: Knex.Transaction,
  schema: string,
  tableName: string,
  stationId: string,
  stationCheck: 'match' | 'nonempty' = 'match',
) {
  const columns: SourceColumn[] = await trx.raw(
    `SELECT c.name, c.is_nullable FROM sys.tables AS t
     INNER JOIN sys.schemas AS s ON s.schema_id = t.schema_id
     LEFT JOIN sys.columns AS c ON c.object_id = t.object_id
     WHERE s.name = ? AND t.name = ?`,
    [schema, tableName],
  );
  if (!columns.length) return undefined;
  const stationColumns = columns.filter((column) => column.name?.toLowerCase() === 'station_id');
  if (stationColumns.length !== 1 || !stationId.trim() || stationId.length > 64)
    throw new CleanupCheckError('station_unavailable', tableName);

  const qualified = `${cleanupSqlIdentifier(schema)}.${cleanupSqlIdentifier(tableName)}`;
  const station = cleanupSqlIdentifier(stationColumns[0].name);
  // Only full-table cleanup of a new point can accept another nonempty station code.
  const invalidStation =
    stationCheck === 'nonempty'
      ? `NULLIF(LTRIM(RTRIM(${station})), N'') IS NULL`
      : `${station} IS NULL OR UPPER(LTRIM(RTRIM(${station}))) COLLATE Latin1_General_100_BIN2 <> UPPER(@stationId)`;
  const sql = `SELECT COUNT_BIG(*) AS row_count,
        COUNT_BIG(CASE WHEN ${invalidStation} THEN 1 END) AS mismatched_count
     FROM ${qualified} WITH (TABLOCKX, HOLDLOCK)`;
  // Bind the statement itself because quoted point codes can contain '?'.
  const [result] =
    stationCheck === 'nonempty'
      ? await trx.raw('EXEC sys.sp_executesql ?', [sql])
      : await trx.raw("EXEC sys.sp_executesql ?, N'@stationId nvarchar(64)', ?", [
          sql,
          stationId.trim(),
        ]);
  const rowCount = Number(result?.row_count);
  if (result?.row_count == null || !Number.isSafeInteger(rowCount) || rowCount < 0)
    throw new CleanupCheckError('metadata_unavailable', tableName);
  if (result.mismatched_count == null || Number(result.mismatched_count) !== 0)
    throw new CleanupCheckError('station_mismatch', tableName);
  return { qualified, columns, rowCount };
}
