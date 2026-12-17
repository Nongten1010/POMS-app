import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import express from 'express';
import type { Knex } from 'knex';
import request from 'supertest';
import { db } from '../../src/config/database';
import { connectionRequestsRoutes } from '../../src/modules/connection-requests/connection-requests.routes';
import { errorHandler } from '../../src/shared/middlewares/errorHandler';
import { createConnectionRequestApprovalApiFixture } from '../helpers/connection-request-approval-api-fixture';
import { signTestAccessToken } from '../helpers/live-authorization-fixture';

const app = express();
app.use('/api/v1/cems-wpms-requests', connectionRequestsRoutes);
app.use(errorHandler);

describe('GET /cems-wpms-requests/table-rows', () => {
  let fixture: Awaited<ReturnType<typeof createConnectionRequestApprovalApiFixture>>;
  let queries: Knex.Sql[];

  beforeEach(async () => {
    fixture = await createConnectionRequestApprovalApiFixture();
    queries = [];
    const runner = jest.mocked(db.client.runner);
    const run = runner.getMockImplementation();
    if (!run) throw new Error('Missing SQL fixture runner');
    runner.mockImplementation((builder: unknown) => {
      const query = (builder as Knex.QueryBuilder).toSQL();
      queries.push(query);
      // SQLite accepts larger statements than the SQL Server used by the API.
      if (query.bindings.length > 2100) throw new Error('MSSQL parameter limit exceeded');
      return run(builder);
    });
  });

  afterEach(() => {
    fixture?.close();
    jest.restoreAllMocks();
  });

  function listRows() {
    const token = signTestAccessToken({
      sub: '7',
      userType: 'officer',
      roles: ['officer'],
      scopes: { 'cems_wpms_requests:view': 'ALL' },
    });
    return request(app)
      .get('/api/v1/cems-wpms-requests/table-rows')
      .set('Authorization', `Bearer ${token}`);
  }

  it.each([500, 501, 701, 2101])(
    'keeps all %i requests in order with bounded lookups',
    async (count) => {
      // Keep the fixture's request 101 last. Each extra request has three distinct lookup keys.
      fixture.execute(`UPDATE cems_wpms_connection_requests SET created_at = '2020-01-01'`);
      fixture.execute(
        `WITH RECURSIVE ids(id) AS (
        SELECT 1001 UNION ALL SELECT id + 1 FROM ids WHERE id < ?
      )
      INSERT INTO cems_wpms_connection_requests
        (id, factory_id, factory_registration_no, eligible_factory_id, factory_name, status, system_type)
      SELECT id, 'FID-' || id, 'REG-' || id, id, 'snapshot', 'CONNECTED', 'CEMS' FROM ids`,
        [1000 + count - 1],
      );
      fixture.execute(`INSERT INTO cems_wpms_connected_measurement_points
      (id, factory_id, eligible_factory_id, factory_name, updated_at) VALUES
      (1, 'FID-1001', 17, 'older', '2026-01-01'),
      (2, 'legacy', 17, 'current', '2026-02-01'),
      (3, 'other', 1001, 'by eligible id', '2026-01-01')`);
      fixture.execute(`INSERT INTO factories (id, fid, code, name)
      VALUES (1, 'FID-1002', 'REG-1002', 'master')`);

      const response = await listRows();
      expect(response.status).toBe(200);
      expect(response.body.meta.total).toBe(count);
      expect(response.body.data.map((row: { id: number }) => row.id)).toEqual([
        ...Array.from({ length: count - 1 }, (_, index) => 1000 + count - 1 - index),
        101,
      ]);
      expect(response.body.data.at(-3).factoryName).toBe('master');
      expect(response.body.data.at(-2).factoryName).toBe('by eligible id');
      expect(response.body.data.at(-1)).toMatchObject({
        factoryName: 'current',
        monitoringPointName: 'ปล่องทดสอบ 1',
      });

      const batches = Array.from({ length: Math.ceil(count / 500) }, (_, i) =>
        Math.min(500, count - 500 * i),
      );
      const sizes = (source: string) =>
        queries.filter((q) => q.sql.includes(source)).map((q) => q.bindings.length);
      expect(sizes('from [cems_wpms_measurement_points]')).toEqual(batches);
      expect(sizes('from [cems_wpms_request_status_history]')).toEqual(batches);
      expect(sizes('from [cems_wpms_request_factory_snapshots]')).toEqual(batches);
      expect(sizes('as [f]')).toEqual(batches.map((n) => n * 2));
      expect(sizes('as [cp_name]')).toEqual(batches.map((n) => n * 3));
    },
  );

  it('skips all dependent reads when no request matches', async () => {
    const response = await listRows().query({ factoryId: 'no-match' });
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ success: true, data: [], meta: { total: 0 } });
    expect(queries).toHaveLength(2);
  });
});
