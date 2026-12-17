import { afterEach, describe, expect, it, jest } from '@jest/globals';
import type { Knex } from 'knex';
import { db } from '../../src/config/database';
import { factorySourceDb } from '../../src/config/factory-source-database';
import { bodCodDeviationReportsRepository as bod } from '../../src/modules/bod-cod-deviations/bod-cod-deviation-reports.repository';
import { connectionRequestsRepository as connections } from '../../src/modules/connection-requests/connection-requests.repository';
import { eligibleFactoriesRepository as eligible } from '../../src/modules/eligible-factories/eligible-factories.repository';
import { eligibleFactoryCandidatesRepository as candidates } from '../../src/modules/eligible-factories/eligible-factory-candidates.repository';
import { normalizeFactoryAreaNamesForRead } from '../../src/modules/eligible-factories/factory-area-names';
import { kwpFormReportsRepository as kwp } from '../../src/modules/kwp-form-reports/kwp-form-reports.repository';
import { usersRepository as users } from '../../src/modules/users/users.repository';

const all = { actorUserId: 7, scope: 'ALL' };
const own = { actorUserId: 7, scope: 'OWN_FACTORY' };
const ids = Array.from({ length: 2101 }, (_, i) => i + 1);
const batches = [500, 500, 500, 500, 101];
const now = new Date('2026-12-01T00:00:00Z');

// Compile with the API's real MSSQL dialect. Only replace the database response.
function intercept(database: Knex, reply: (query: Knex.Sql) => unknown) {
  const queries: Knex.Sql[] = [];
  jest.spyOn(database.client, 'runner').mockImplementation((builder: unknown) => ({
    run: async () => {
      const query = (builder as Knex.QueryBuilder).toSQL();
      queries.push(query);
      if (query.bindings.length > 2098)
        throw new Error('SQL Server: too many parameters (' + query.bindings.length + ')');
      return reply(query);
    },
  }));
  return queries;
}

afterEach(() => {
  jest.restoreAllMocks();
});

describe('large factory source filters', () => {
  it.each([150, 120])(
    'keeps exclusions and ownership in count, page and detail at compatibility %i',
    async (level) => {
      const excluded = ids.map((id) => 'ทะเบียน<&>-' + id);
      jest.spyOn(eligible, 'listActiveRegistrationNumbers').mockResolvedValue(excluded);
      intercept(db, () => ids.map((id) => ({ fid: 'assigned-' + id, code: null })));
      const source = intercept(factorySourceDb, ({ sql }) => {
        if (sql.includes('INFORMATION_SCHEMA')) {
          return ['FFLAG', 'FID', 'FACREG', 'DISPFACREG'].map((COLUMN_NAME) => ({
            COLUMN_NAME,
            compatibility_level: level,
          }));
        }
        if (sql.includes('as [total]')) return [{ total: 41 }];
        return sql.includes('top (') ? undefined : [];
      });
      const result = await candidates.list({ page: 2, perPage: 20 }, own);
      expect(result.meta).toMatchObject({ total: 41, page: 2, totalPages: 3 });
      expect(await candidates.findByRegistrationNo('missing', own)).toBeNull();
      const filters = source.filter((q) => !q.sql.includes('INFORMATION_SCHEMA'));
      expect(filters).toHaveLength(3);
      for (const [index, q] of filters.entries()) {
        expect(q.bindings.length).toBeLessThan(20);
        expect(q.sql).toContain(level >= 130 ? 'OPENJSON' : '.nodes(');
        expect(q.sql).not.toContain('assigned-');
        expect(q.bindings.some((v) => String(v).includes('assigned-2101'))).toBe(true);
        expect(
          q.bindings.some((v) =>
            String(v).includes(level >= 130 ? 'ทะเบียน<&>-2101' : 'ทะเบียน&lt;&amp;&gt;-2101'),
          ),
        ).toBe(index < 2);
        for (const key of ['FID', 'FACREG', 'DISPFACREG'])
          expect(q.sql).toContain('[' + key + '] in (');
        if (index < 2) expect(q.sql).toContain('[DISPFACREG] not in (');
      }
    },
  );

  it('limits the production-sized exclusion and assignment filters before pagination', async () => {
    jest
      .spyOn(eligible, 'listActiveRegistrationNumbers')
      .mockResolvedValue(ids.slice(0, 1892).map((id) => 'R' + id));
    intercept(db, () => ids.slice(0, 160).map((id) => ({ fid: 'F' + id, code: null })));
    const queries = intercept(factorySourceDb, ({ sql }) => {
      if (sql.includes('INFORMATION_SCHEMA'))
        return ['FFLAG', 'FID', 'FACREG', 'DISPFACREG'].map((COLUMN_NAME) => ({
          COLUMN_NAME,
          compatibility_level: 150,
        }));
      return sql.includes('count(') ? [{ total: 0 }] : [];
    });
    await candidates.list({ page: 2, perPage: 20 }, own);
    expect(queries.slice(1).map((q) => q.bindings.length)).toEqual([5, 7]);
  });

  it('bounds combined area filters even when the province is unknown', async () => {
    const source = intercept(factorySourceDb, ({ bindings }) =>
      bindings.includes('พื้นที่2101')
        ? [{ PROV: 21, AMP: 6, TUMBOL: 5, AMPNAME: 'พื้นที่2101', TUMNAME: 'ทดสอบ' }]
        : [],
    );
    const result = await normalizeFactoryAreaNamesForRead(
      ids.map((id) => ({
        provinceName: null,
        districtName: 'พื้นที่' + id,
        subdistrictName: 'ทดสอบ',
      })),
    );
    expect(source.map((q) => q.bindings.length)).toEqual([500, 500, 500, 500, 102]);
    expect(result.at(-1)?.provinceName).toBe('ระยอง');
    expect(result[0].provinceName).toBeNull();
  });

  it('keeps unassigned operators out without querying Fac60k', async () => {
    intercept(db, () => []);
    const source = intercept(factorySourceDb, () => []);
    expect((await candidates.list({}, own)).data).toEqual([]);
    expect(await candidates.findByRegistrationNo('missing', own)).toBeNull();
    expect(source).toHaveLength(0);
  });
});

describe('bounded list lookups', () => {
  it('matches current BOD/COD reports by ID or code across point batches, newest first', async () => {
    const queries = intercept(db, ({ sql, bindings }) => {
      if (!sql.includes('from [bod_cod_deviation_reports]')) {
        return ids.map((id) => ({
          factory_id: 'F' + id,
          connected_point_id: id,
          point_code: 'P' + id,
          parameters_json: '[]',
        }));
      }
      // An older record matches the first batch by ID and the last by its legacy code.
      const older = {
        connected_measurement_point_id: 1,
        point_code: 'P2101',
        report_round: 1,
        report_id: 9,
        created_at: new Date(0),
        status: 'SUBMITTED',
      };
      if (bindings.includes('P2101'))
        return [
          { ...older, connected_measurement_point_id: null, report_id: 8, created_at: now },
          older,
        ];
      return bindings.includes(1) ? [older] : [];
    });
    const result = await bod.listFactories(all);
    expect(queries.slice(1).map((q) => q.bindings.length)).toEqual(batches.map((n) => 2 * n + 1));
    expect(result.total).toBe(ids.length);
    expect(result.rows[0].latestReportId).toBe(9);
    expect(result.rows.at(-1)?.latestReportId).toBe(8);
  });

  it.each(['BOD', 'KWP'])(
    'joins %s history to the correct record through the last batch',
    async (type) => {
      const queries = intercept(db, ({ sql, bindings }) => {
        if (sql.includes('as [total]')) return { total: ids.length };
        if (
          sql.includes('from [bod_cod_approval_events]') ||
          sql.includes('from [kwp_form_status_history]')
        ) {
          return bindings.map((id) => ({
            id,
            report_id: id,
            submission_id: id,
            action: 'REJECT',
            status: 'SUBMITTED',
            created_at: now,
            changed_at: now,
          }));
        }
        return ids.map((id) => ({
          id,
          status: 'SUBMITTED',
          created_at: now,
          updated_at: now,
          submitted_at: now,
        }));
      });
      const result =
        type === 'BOD' ? await bod.listReports({}, all) : await kwp.listRequests({}, all);
      expect(queries.slice(2).map((q) => q.bindings.length)).toEqual(batches);
      expect(result.rows.map((r) => r.statusHistory.at(-1)?.id)).toEqual(ids);
      expect(result.rows.at(-1)?.statusHistory).toHaveLength(type === 'BOD' ? 2 : 1);
    },
  );

  it('hydrates each distinct eligible form once, preserving factory order', async () => {
    const queries = intercept(db, ({ sql, bindings }) => {
      if (sql.includes('as [total]')) return { total: ids.length + 1 };
      if (sql.includes('from [factory_monitoring_points]'))
        return bindings.map((id) => ({ id, form_id: id }));
      if (sql.includes('from [factory_monitoring_point_attachments]')) return [];
      return [...ids, 1].map((id) => ({
        id,
        monitoring_point_form_id: id,
        source_factory_id: null,
        factory_registration_no_new: '',
        created_at: now,
        updated_at: now,
        selected_at: now,
      }));
    });
    const result = await eligible.list({}, all);
    expect(
      queries
        .filter((q) => q.sql.includes('from [factory_monitoring_points]'))
        .map((q) => q.bindings.length),
    ).toEqual(batches);
    expect(result.rows.map((r) => r.measurementPoints?.[0].id)).toEqual([...ids, 1]);
  });

  it('preserves global request order and ignores duplicate factory keys', async () => {
    const queries = intercept(db, ({ sql, bindings }) => {
      if (!sql.includes('from [cems_wpms_connection_requests]')) return [];
      return bindings
        .map((key) => ({
          id: Number(String(key).slice(1)),
          factory_id: key,
          created_at: now,
          updated_at: key === 'F1' ? new Date(now.getTime() + 1) : now,
          confirmed_at: null,
          verified_at: null,
          connection_due_at: null,
        }))
        .reverse();
    });
    const result = await connections.listRequestsForFactories([...ids, 1].map((id) => 'F' + id));
    expect(
      queries
        .filter((q) => q.sql.includes('from [cems_wpms_connection_requests]'))
        .map((q) => q.bindings.length),
    ).toEqual(batches);
    expect(result.map((r) => r.id)).toEqual([1, ...ids.slice(1).reverse()]);
  });

  it('retains pending requests through the last factory master batch', async () => {
    const queries = intercept(db, ({ bindings }) =>
      bindings.slice(0, -2).map((id) => ({ id, factory_master_id: id, submitted_at: now })),
    );
    const result = await connections.listOpenEligibleFactoryAddRequestsForFactoryMasterIds([
      ...ids,
      1,
    ]);
    expect(queries.map((q) => q.bindings.length)).toEqual(batches.map((n) => n + 2));
    expect([...result.keys()]).toEqual(ids);
  });

  it('groups roles per user and maintains descending ID order without pagination', async () => {
    const descending = ids.slice().reverse();
    const queries = intercept(db, ({ sql, bindings }) => {
      if (sql.includes('as [total]')) return { total: ids.length };
      if (sql.includes('select distinct')) return descending.map((id) => ({ id }));
      return bindings
        .filter((v) => typeof v === 'number')
        .flatMap((id) =>
          ['a', 'b'].map((role_code) => ({
            id,
            role_code,
            role_name_th: role_code,
            role_name_en: role_code,
          })),
        );
    });
    const result = await users.list({});
    expect(
      queries.slice(2).map((q) => q.bindings.filter((v) => typeof v === 'number').length),
    ).toEqual(batches);
    expect(result.rows.map((r) => r.id)).toEqual(descending);
    expect(result.rows.at(-1)?.roleCodes).toEqual(['a', 'b']);
  });
});
