import { describe, expect, it, jest } from '@jest/globals';
import knex, { type Knex } from 'knex';
import { up } from '../../src/db/migrations/0164_create_home_hourly_snapshot';
import {
  createHomeHourlySnapshotRepository,
  type HomeHourlySnapshotLease,
  type HomeHourlySnapshotWrite,
} from '../../src/modules/parameter-values/home-hourly-snapshot.repository';

interface SqlStatement {
  sql: string;
  bindings: unknown[];
}

const lease: HomeHourlySnapshotLease = {
  token: 'test-owner',
  cursor: 30,
  hasCompleted: false,
  sweepHadErrors: false,
};
const reading: HomeHourlySnapshotWrite = {
  connectedPointId: 31,
  stationId: 'P1000',
  pointGeneration: '2026-12-12T03:00:00',
  cutoff: '2026-12-12T10:00:00',
  rows: [],
};

function captureKnex(responses: unknown[] = []) {
  const statements: SqlStatement[] = [];
  const database = knex({ client: 'mssql' });
  const runner = jest.spyOn(database.client, 'runner').mockImplementation(
    (builder: unknown) =>
      ({
        run: async () => {
          const compiled = (builder as Knex.QueryBuilder).toSQL();
          statements.push(...(Array.isArray(compiled) ? compiled : [compiled]));
          return responses.shift();
        },
      }) as ReturnType<Knex.Client['runner']>,
  );
  const context = (database as Knex & { context: { transaction: typeof database.transaction } })
    .context;
  const transaction = jest
    .spyOn(context, 'transaction')
    .mockImplementation((async (callback: (trx: Knex.Transaction) => Promise<unknown>) =>
      callback(database as Knex.Transaction)) as typeof database.transaction);

  return {
    database,
    statements,
    transaction,
    async close() {
      transaction.mockRestore();
      runner.mockRestore();
      await database.destroy();
    },
  };
}

describe('home hourly snapshot storage', () => {
  it('creates only the new tables with a point key and one worker state row', async () => {
    const fixture = captureKnex();
    try {
      await up(fixture.database);
      const [snapshots, state, seed] = fixture.statements;
      expect(snapshots.sql).toContain('CREATE TABLE [home_hourly_snapshots]');
      expect(snapshots.sql).toContain('PRIMARY KEY ([connected_point_id])');
      expect(snapshots.sql).toContain('[rows_json] NVARCHAR(MAX) NOT NULL');
      expect(state.sql).toContain('CREATE TABLE [home_hourly_snapshot_state]');
      expect(seed).toMatchObject({
        sql: 'insert into [home_hourly_snapshot_state] ([id]) values (?)',
        bindings: [1],
      });
      expect(fixture.statements).toHaveLength(3);
    } finally {
      await fixture.close();
    }
  });

  it('restricts lease claims by expiry and restores the cursor and readiness', async () => {
    const fixture = captureKnex([
      [{ scan_after_id: '42', ready_at: new Date(0), sweep_had_errors: true }],
      [],
    ]);
    try {
      const repository = createHomeHourlySnapshotRepository(fixture.database);
      await expect(repository.acquire(30_000)).resolves.toMatchObject({
        cursor: 42,
        hasCompleted: true,
        sweepHadErrors: true,
      });
      await expect(repository.acquire(30_000)).resolves.toBe(null);
      expect(fixture.statements[0].sql).toContain('lease_expires_at <= SYSUTCDATETIME()');
      expect(fixture.statements[0].bindings).toContain(30_000);
    } finally {
      await fixture.close();
    }
  });

  it('rejects an expired or superseded writer before replacing rows', async () => {
    const fixture = captureKnex([0]);
    try {
      const repository = createHomeHourlySnapshotRepository(fixture.database);
      await expect(repository.commit(lease, [reading], 31, false)).resolves.toBe(false);
      expect(fixture.transaction).toHaveBeenCalledTimes(1);
      expect(fixture.statements).toHaveLength(1);
      expect(fixture.statements[0].sql).toContain('[lease_token] = ?');
      expect(fixture.statements[0].sql).toContain('lease_expires_at > SYSUTCDATETIME()');
      expect(fixture.statements[0].bindings).toContain(lease.token);
    } finally {
      await fixture.close();
    }
  });

  it('publishes readiness only after a complete error-free scan and persists a known empty result', async () => {
    const fixture = captureKnex([1, 1, [], 1]);
    try {
      const repository = createHomeHourlySnapshotRepository(fixture.database);
      await expect(
        repository.commit({ ...lease, sweepHadErrors: true }, [], 31, true),
      ).resolves.toBe(true);
      expect(fixture.statements[0].sql).not.toContain('[ready_at]');
      await expect(repository.commit(lease, [reading], 31, true)).resolves.toBe(true);
      const [, state, remove, replace] = fixture.statements;
      expect(state.sql).toContain('[ready_at] = COALESCE(ready_at, SYSUTCDATETIME())');
      expect(remove.sql).toContain('delete from [home_hourly_snapshots]');
      expect(replace.sql).toContain('insert into [home_hourly_snapshots]');
      expect(replace.bindings).toContain('[]');
      expect(fixture.transaction).toHaveBeenCalledTimes(2);
    } finally {
      await fixture.close();
    }
  });

  it('loads only requested ids with bounded SQL parameters and preserves the stored source rows', async () => {
    const fixture = captureKnex([
      [
        {
          connected_point_id: '31',
          station_id: 'P1000',
          point_generation: reading.pointGeneration,
          cutoff: reading.cutoff,
          rows_json: '[{"ctime":"10:00:00","co_value":2.3},{"ctime":"10:25:00","co_value":2.1}]',
          refreshed_at: new Date(1000),
          ready_at: new Date(0),
        },
      ],
    ]);
    try {
      const repository = createHomeHourlySnapshotRepository(fixture.database);
      const ids = Array.from({ length: 4000 }, (_, index) => index + 1);
      const result = await repository.read([...ids, 31]);
      expect(result.hasCompleted).toBe(true);
      expect(result.snapshots.get(31)).toMatchObject({
        ...reading,
        rows: [
          { ctime: '10:00:00', co_value: 2.3 },
          { ctime: '10:25:00', co_value: 2.1 },
        ],
      });
      expect(fixture.statements).toHaveLength(1);
      expect(fixture.statements[0].sql).toContain("OPENJSON(?) WITH (id BIGINT '$')");
      expect(fixture.statements[0].bindings).toEqual([JSON.stringify(ids), 1]);
    } finally {
      await fixture.close();
    }
  });
});
