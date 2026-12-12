import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { Knex } from 'knex';
import request from 'supertest';
import { createApp } from '../../src/app';
import { db } from '../../src/config/database';
import { parameterSourceDb } from '../../src/config/parameter-source-database';
import {
  connectionRequestsRepository,
  buildConnectedFactoriesForAccessQueryForTests,
  buildFactoriesForAccessQueryForTests,
} from '../../src/modules/connection-requests/connection-requests.repository';
import { env } from '../../src/config/env';
import {
  connectionRequestsService,
  enableOperatorHomeHourlySnapshots,
  startPublicMapHourlyCache,
  waitForPublicMapHourlyCache,
} from '../../src/modules/connection-requests/connection-requests.service';
import type { FactorySummaryDTO } from '../../src/modules/connection-requests/connection-requests.types';
import { homeHourlySnapshotRepository } from '../../src/modules/parameter-values/home-hourly-snapshot.repository';
import { parameterValuesRepository } from '../../src/modules/parameter-values/parameter-values.repository';
import { parameterValuesService } from '../../src/modules/parameter-values/parameter-values.service';
import { signTestAccessToken } from '../helpers/live-authorization-fixture';

let pointRows: Record<string, unknown>[];
const factory: FactorySummaryDTO = {
  id: 1,
  eligibleFactoryId: 17,
  factoryId: 'factory-1',
  factoryName: 'โรงงานทดสอบ',
  newRegistrationNo: 'REG-1',
  oldRegistrationNo: null,
  industryType: null,
  industryMainOrder: null,
  industrySubOrder: null,
  businessActivity: null,
  eia: null,
  projectName: null,
  address: null,
  latitude: null,
  longitude: null,
  province: null,
  isEligible: true,
  isActive: true,
};

function point(overrides: Record<string, unknown> = {}) {
  return {
    id: 11,
    eligible_factory_id: 17,
    factory_id: 'factory-1',
    source_measurement_point_id: 1,
    source_request_id: 1,
    point_name: 'จุด A',
    point_code: 'S0001',
    system_type: 'CEMS',
    parameters_json: JSON.stringify(['CO (ppm)', 'NOx (ppm)']),
    instruments_json: JSON.stringify({
      parameters: [
        {
          parameter: 'CO (ppm)',
          standardCriteria: {
            enabled: true,
            standardValue: 100,
            rows: [
              { level: 'normal', min: 0, max: 100 },
              { level: 'warning', min: 100, max: 150 },
              { level: 'critical', min: 150, max: null },
            ],
          },
        },
        {
          parameter: 'NOx (ppm)',
          standardCriteria: { enabled: true, standardValue: 200, rows: [] },
        },
      ],
    }),
    management_state_json: null,
    monitoring_point_status: null,
    ...overrides,
  };
}

function latestHourlyFixture(
  stationId: string,
): Awaited<ReturnType<typeof parameterValuesService.latestHourly>> {
  return {
    data: [
      {
        station_id: stationId,
        cdate: '2026-09-23',
        ctime: '09:00:00',
        co_value: 999,
        co_units: 'ppm',
        co_status: 'Normal',
        nox_value: 10,
        nox_units: 'ppm',
        nox_status: 'Normal',
      },
    ],
    meta: {
      stationId,
      interval: '60m',
      schemaName: 'ingest',
      tableName: `${stationId}_data_60m`,
      count: 1,
      registeredParameters: ['CO (ppm)', 'NOx (ppm)'],
      returnedColumns: [],
    },
  };
}

beforeEach(() => {
  pointRows = [point()];
  connectionRequestsService.setClockForTests(() => new Date('2026-09-23T03:30:00Z'));
  jest.spyOn(connectionRequestsRepository, 'listFactoriesForAccess').mockResolvedValue([factory]);
  jest
    .spyOn(connectionRequestsRepository, 'listFactoryMainTypeLabels')
    .mockResolvedValue(new Map());
  jest.spyOn(connectionRequestsRepository, 'listFavoriteFactoryIds').mockResolvedValue([]);
  jest.spyOn(connectionRequestsRepository, 'listRequestsForFactories').mockResolvedValue([]);
  jest
    .spyOn(parameterValuesService, 'latestHourly')
    .mockImplementation(async (stationId) => latestHourlyFixture(stationId));
  jest
    .spyOn(parameterValuesService, 'prepareHomeHourlyReader')
    .mockImplementation(
      async (_stationIds, access, cutoff) => (stationId) =>
        parameterValuesService.latestHourly(stationId, access, cutoff, { homeHour: true }),
    );
  jest.spyOn(db.client, 'runner').mockImplementation((value: unknown) => ({
    run: async () => {
      const query = (value as Knex.QueryBuilder).toSQL();
      if (query.sql.includes('cems_wpms_connected_measurement_points'))
        return query.method === 'first' ? pointRows[0] : pointRows;
      throw new Error(`Unexpected query: ${query.sql}`);
    },
  }));
});

afterEach(() => {
  connectionRequestsService.setClockForTests(() => new Date());
  jest.restoreAllMocks();
});

describe('Home dashboard connected point reads', () => {
  let restoreSnapshotMode: () => void;

  beforeEach(() => {
    jest.spyOn(homeHourlySnapshotRepository, 'read').mockResolvedValue({
      hasCompleted: false,
      snapshots: new Map(),
    });
    restoreSnapshotMode = enableOperatorHomeHourlySnapshots();
  });

  afterEach(() => restoreSnapshotMode());

  it('shares overlapping point and snapshot queries while keeping authorization and later reads independent', async () => {
    const generation = '2026-09-23T09:30:00';
    pointRows = [point({ point_generation: generation })];
    jest
      .mocked(connectionRequestsRepository.listFavoriteFactoryIds)
      .mockImplementation(async (actorUserId) => (actorUserId === 42 ? [factory.factoryId] : []));
    const pointQuery = jest.spyOn(db.client, 'runner').mockImplementation(() => ({
      run: async () => {
        await new Promise<void>((resolve) => setImmediate(resolve));
        return pointRows;
      },
    }));
    const snapshotQuery = jest
      .mocked(homeHourlySnapshotRepository.read)
      .mockImplementation(async ([id]) => {
        await new Promise<void>((resolve) => setImmediate(resolve));
        const stationId = id === 11 ? 'S0001' : 'S0002';
        return {
          hasCompleted: true,
          snapshots: new Map([
            [
              id,
              {
                connectedPointId: id,
                stationId,
                pointGeneration: generation,
                cutoff: '2026-09-23T09:00:00',
                refreshedAt: new Date('2026-09-23T03:29:00Z'),
                rows: latestHourlyFixture(stationId).data,
              },
            ],
          ]),
        };
      });
    const stationScope = jest
      .spyOn(parameterValuesRepository, 'listAccessibleStationParametersForHome')
      .mockImplementation(
        async (stations) =>
          new Map(stations.map((station) => [station, ['CO (ppm)', 'NOx (ppm)']])),
      );
    const actors = [42, 43, 44, 45];
    const load = (actorUserId: number) =>
      connectionRequestsService.listOperatorFactoryDashboard(actorUserId, 'ALL');

    const results = await Promise.all(actors.map(load));

    expect(pointQuery).toHaveBeenCalledTimes(1);
    expect(snapshotQuery.mock.calls).toEqual([[[11]]]);
    expect(connectionRequestsRepository.listFactoriesForAccess).toHaveBeenCalledTimes(4);
    expect(stationScope.mock.calls.map(([, access]) => access.actorUserId).sort()).toEqual(actors);
    expect(results.map(({ data }) => data[0].isFavorite)).toEqual([true, false, false, false]);
    for (const { data } of results) {
      expect(data[0].measurementPoints[0]).toMatchObject({
        stationId: 'S0001',
        latestMeasurement: { freshness: 'current' },
      });
    }

    await load(42);
    expect(snapshotQuery.mock.calls).toEqual([[[11]], [[11]]]);
    pointRows = [point({ id: 12, point_code: 'S0002', point_generation: generation })];
    const refreshed = await load(42);
    expect(pointQuery).toHaveBeenCalledTimes(3);
    expect(snapshotQuery.mock.calls).toEqual([[[11]], [[11]], [[12]]]);
    expect(refreshed.data[0].measurementPoints[0].stationId).toBe('S0002');
  });

  it('keeps overlapping point lookups for different authorized factories separate', async () => {
    const secondFactory = {
      ...factory,
      id: 2,
      eligibleFactoryId: 18,
      factoryId: 'factory-2',
      newRegistrationNo: 'REG-2',
    };
    jest
      .mocked(connectionRequestsRepository.listFactoriesForAccess)
      .mockImplementation(async ({ actorUserId }) => [
        actorUserId === 42 ? factory : secondFactory,
      ]);
    const pointQuery = jest.spyOn(db.client, 'runner').mockImplementation((value: unknown) => ({
      run: async () => {
        const { bindings } = (value as Knex.QueryBuilder).toSQL();
        await new Promise<void>((resolve) => setImmediate(resolve));
        return bindings.includes(secondFactory.factoryId)
          ? [
              point({
                id: 12,
                eligible_factory_id: secondFactory.eligibleFactoryId,
                factory_id: secondFactory.factoryId,
                point_code: 'S0002',
              }),
            ]
          : [point()];
      },
    }));

    const results = await Promise.all(
      [42, 43].map((actorUserId) =>
        connectionRequestsService.listOperatorFactoryDashboard(actorUserId, 'OWN_FACTORY'),
      ),
    );

    expect(pointQuery).toHaveBeenCalledTimes(2);
    expect(
      results.map(({ data }) =>
        data.map(({ factoryId, measurementPoints }) => ({
          factoryId,
          stations: measurementPoints.map(({ stationId }) => stationId),
        })),
      ),
    ).toEqual([
      [{ factoryId: 'factory-1', stations: ['S0001'] }],
      [{ factoryId: 'factory-2', stations: ['S0002'] }],
    ]);
  });

  it('retries an overlapping point query after its rejection', async () => {
    const failure = new Error('Temporary connected point read failure');
    const pointLookup = jest
      .spyOn(connectionRequestsRepository, 'listConnectedMeasurementPointsForFactories')
      .mockImplementationOnce(async () => {
        await new Promise<void>((resolve) => setImmediate(resolve));
        throw failure;
      });

    const load = () => connectionRequestsService.listOperatorFactoryDashboard(42, 'ALL');
    const results = await Promise.allSettled([load(), load()]);
    expect(results).toEqual([
      { status: 'rejected', reason: failure },
      { status: 'rejected', reason: failure },
    ]);
    expect(pointLookup).toHaveBeenCalledTimes(1);
    await expect(load()).resolves.toMatchObject({ meta: { total: 1 } });
    expect(pointLookup).toHaveBeenCalledTimes(2);
  });
});

describe('durable Home hourly snapshots', () => {
  const generation = '2026-09-23T09:30:00';

  it('returns the same projection with station scope applied and no source reads after warmup', async () => {
    pointRows = [point({ point_generation: generation })];
    const baseline = await connectionRequestsService.listOperatorFactoryDashboard(42, 'ALL');
    jest.mocked(parameterValuesService.latestHourly).mockClear();
    jest.mocked(parameterValuesService.prepareHomeHourlyReader).mockClear();
    const authorizedStations = jest
      .spyOn(parameterValuesRepository, 'listAccessibleStationParametersForHome')
      .mockResolvedValue(new Map([['S0001', ['CO (ppm)', 'NOx (ppm)']]]));
    const snapshots = jest.spyOn(homeHourlySnapshotRepository, 'read').mockResolvedValue({
      hasCompleted: true,
      snapshots: new Map([[11, {
        connectedPointId: 11,
        stationId: 'S0001',
        pointGeneration: generation,
        cutoff: '2026-09-23T09:00:00',
        refreshedAt: new Date('2026-09-23T03:29:00Z'),
        rows: latestHourlyFixture('S0001').data,
      }]]),
    });
    const disable = enableOperatorHomeHourlySnapshots();
    try {
      const current = await connectionRequestsService.listOperatorFactoryDashboard(42, 'ALL');
      expect(current).toEqual(baseline);
      expect(snapshots).toHaveBeenCalledWith([11]);
      expect(authorizedStations).toHaveBeenCalledWith(
        ['S0001'],
        { actorUserId: 42, scope: 'ALL' },
        expect.any(Number),
      );
      expect(parameterValuesService.latestHourly).not.toHaveBeenCalled();
      expect(parameterValuesService.prepareHomeHourlyReader).not.toHaveBeenCalled();
    } finally {
      disable();
    }
  });

  it('discards a replaced point generation without falling back to the source', async () => {
    pointRows = [point({ point_generation: generation })];
    jest.spyOn(homeHourlySnapshotRepository, 'read').mockResolvedValue({
      hasCompleted: true,
      snapshots: new Map([[11, {
        connectedPointId: 11,
        stationId: 'S0001',
        pointGeneration: '2026-09-23T09:00:00',
        cutoff: '2026-09-23T09:00:00',
        refreshedAt: new Date('2026-09-23T03:29:00Z'),
        rows: latestHourlyFixture('S0001').data,
      }]]),
    });
    const disable = enableOperatorHomeHourlySnapshots();
    try {
      const result = await connectionRequestsService.listOperatorFactoryDashboard(42, 'ALL');
      expect(result.data[0].measurementPoints[0]).toMatchObject({
        data: [],
        latestMeasurement: { date: null, time: null, freshness: 'noData' },
      });
      expect(parameterValuesService.latestHourly).not.toHaveBeenCalled();
      expect(parameterValuesService.prepareHomeHourlyReader).not.toHaveBeenCalled();
    } finally {
      disable();
    }
  });

  it('keeps factory metadata and fails closed when the stored reading scope cannot be checked', async () => {
    pointRows = [point({ point_generation: generation })];
    jest
      .spyOn(parameterValuesRepository, 'listAccessibleStationParametersForHome')
      .mockRejectedValue(new Error('Database unavailable'));
    jest.spyOn(homeHourlySnapshotRepository, 'read').mockResolvedValue({
      hasCompleted: true,
      snapshots: new Map([[11, {
        connectedPointId: 11,
        stationId: 'S0001',
        pointGeneration: generation,
        cutoff: '2026-09-23T09:00:00',
        refreshedAt: new Date('2026-09-23T03:00:00Z'),
        rows: latestHourlyFixture('S0001').data,
      }]]),
    });
    const disable = enableOperatorHomeHourlySnapshots();
    try {
      const result = await connectionRequestsService.listOperatorFactoryDashboard(42, 'ALL');
      expect(result.data[0].measurementPoints[0]).toMatchObject({
        stationId: 'S0001',
        data: [],
        latestMeasurement: { date: null, time: null, freshness: 'noData' },
      });
      expect(parameterValuesRepository.listAccessibleStationParametersForHome).toHaveBeenCalled();
      expect(parameterValuesService.latestHourly).not.toHaveBeenCalled();
      expect(parameterValuesService.prepareHomeHourlyReader).not.toHaveBeenCalled();
    } finally {
      disable();
    }
  });

  it('uses the existing reader while the first complete sweep is running', async () => {
    jest.spyOn(homeHourlySnapshotRepository, 'read').mockResolvedValue({
      hasCompleted: false,
      snapshots: new Map(),
    });
    const disable = enableOperatorHomeHourlySnapshots();
    try {
      const result = await connectionRequestsService.listOperatorFactoryDashboard(42, 'ALL');
      expect(result.data[0].measurementPoints[0].latestMeasurement?.freshness).toBe('current');
      expect(parameterValuesService.prepareHomeHourlyReader).toHaveBeenCalled();
    } finally {
      disable();
    }
  });
});

describe('home dashboard visibility projection', () => {
  it.each([
    { batchUnavailable: false, mode: 'using batched reads with a warm public map' },
    { batchUnavailable: true, mode: 'when batch setup fails' },
  ])('returns the assigned-region readings $mode', async ({ batchUnavailable }) => {
    const region = 'ภาคตะวันออก';
    const stations = ['S0001', 'S0002'];
    pointRows = [
      point(),
      point({ id: 12, point_code: 'S0002' }),
      point({ id: 13, point_code: 'S0003', monitoring_point_status: 'ได้รับการยกเว้นทั้งหมด' }),
    ];
    const stopPublicMap = batchUnavailable ? undefined : startPublicMapHourlyCache();
    try {
      if (stopPublicMap) {
        expect(await waitForPublicMapHourlyCache()).toBe(true);
        const publicMap = await request(createApp()).get('/api/v1/public/factory-map-points');
        expect(publicMap.status).toBe(200);
        expect(publicMap.body.data[0].measurementPoints[0].latestMeasurement.values).toMatchObject({
          'CO (ppm)': { value: 999 },
        });
      }
      jest.mocked(parameterValuesService.latestHourly).mockRestore();
      jest.mocked(parameterValuesService.prepareHomeHourlyReader).mockRestore();

      const stationAccessQueries: (readonly Knex.Value[])[] = [];
      jest.spyOn(db.client, 'runner').mockImplementation((value: unknown) => ({
        run: async () => {
          const { sql, bindings } = (value as Knex.QueryBuilder).toSQL();
          if (sql.includes('[p].[parameters_json]')) {
            stationAccessQueries.push(bindings);
            if (batchUnavailable && sql.includes('[requested]')) {
              throw new Error('Station permission batch is unavailable');
            }
            if (!sql.includes('[pr].[region]') || !bindings.includes(region)) return [];
            return pointRows
              .filter((row) => bindings.some((binding) => binding === row.point_code))
              .map((row) => ({ ...row, stationId: row.point_code }));
          }
          if (sql.includes('cems_wpms_connected_measurement_points')) return pointRows;
          throw new Error('Unexpected POMS DB query');
        },
      }));

      jest.spyOn(parameterSourceDb.client, 'runner').mockImplementation((value: unknown) => ({
        run: async () => {
          const { sql } = (value as Knex.QueryBuilder).toSQL();
          if (sql.includes('requested.ordinal')) {
            return stations.map((_, ordinal) => ({ ordinal, dateType: 'date', timeType: 'time' }));
          }
          if (sql.includes('TYPE_NAME(')) return { dateType: 'date', timeType: 'time' };
          return stations
            .filter((stationId) => sql.includes(`[${stationId}_data_60m]`))
            .map((stationId) => ({
              ...latestHourlyFixture(stationId).data[0],
              co_value: stationId === 'S0001' ? 21 : 48,
              __poms_home_hour_packet_ordinal: stations.indexOf(stationId),
            }));
        },
      }));

      const token = signTestAccessToken({
        sub: '42',
        userType: 'officer',
        roles: ['diw_officer'],
        scopes: { 'dashboard:view': 'IN_REGION' },
        regionalAccess: { regions: [region] },
      });
      const response = await request(createApp())
        .get('/api/v1/operator-factory-dashboard')
        .set('Authorization', `Bearer ${token}`);

      expect(response.status).toBe(200);
      expect(response.body.meta).toEqual({ total: 1 });
      expect(response.body.data[0].measurementPoints).toMatchObject([
        {
          stationId: 'S0001',
          latestMeasurement: { freshness: 'current', values: { 'CO (ppm)': { value: 21 } } },
        },
        {
          stationId: 'S0002',
          latestMeasurement: { freshness: 'current', values: { 'CO (ppm)': { value: 48 } } },
        },
      ]);
      const batch = expect.arrayContaining([...stations, region]);
      expect(stationAccessQueries).toEqual(
        batchUnavailable
          ? [batch, ...stations.map((stationId) => expect.arrayContaining([stationId, region]))]
          : [batch],
      );
      expect(stationAccessQueries.flat()).not.toContain('S0003');
    } finally {
      stopPublicMap?.();
    }
  });

  it('serves four warm public map calls with the same results as the live reader', async () => {
    pointRows = [point(), point({ id: 12, point_code: 'P0002', system_type: 'WPMS' })];
    const queries = [{}, { systemType: 'CEMS' }, { systemType: 'WPMS' }, {}] as const;
    const prepare = jest.mocked(parameterValuesService.prepareHomeHourlyReader);
    const read = jest.mocked(parameterValuesService.latestHourly);
    read.mockImplementation(async (stationId) => {
      const result = latestHourlyFixture(stationId);
      return stationId === 'P0002' ? { data: [], meta: { ...result.meta, count: 0 } } : result;
    });
    const live = await Promise.all(
      queries.map((query) => connectionRequestsService.listPublicFactoryMapPoints(query)),
    );
    expect(
      live[0].data[0].measurementPoints.map((item) => item.latestMeasurement?.freshness),
    ).toEqual(['current', 'noData']);

    prepare.mockClear();
    read.mockClear();
    const stop = startPublicMapHourlyCache();
    try {
      expect(await waitForPublicMapHourlyCache()).toBe(true);
      const warm = await Promise.all(
        queries.map((query) => connectionRequestsService.listPublicFactoryMapPoints(query)),
      );

      expect(warm).toEqual(live);
      expect(prepare).toHaveBeenCalledTimes(1);
      expect(prepare).toHaveBeenCalledWith(
        ['S0001', 'P0002'],
        { actorUserId: 0, scope: 'ALL' },
        { date: '2026-09-23', hour: 9 },
        { maxConcurrency: expect.any(Number) },
      );
      expect(read.mock.calls.map(([stationId]) => stationId)).toEqual(['S0001', 'P0002']);
    } finally {
      stop();
    }
  });

  it.each([
    { id: 12 },
    {
      management_state_json: JSON.stringify({
        factory: { visibility: 'VISIBLE', connectionStatus: 'CONNECTED' },
        measurementPoints: { '11': { parameters: { 'NOx (ppm)': 'HIDDEN' } } },
      }),
    },
  ])(
    'reads the current point when its identity or visible parameter list changes',
    async (change) => {
      const prepare = jest.mocked(parameterValuesService.prepareHomeHourlyReader);
      const read = jest.mocked(parameterValuesService.latestHourly);
      const stop = startPublicMapHourlyCache();
      try {
        expect(await waitForPublicMapHourlyCache()).toBe(true);
        prepare.mockClear();
        read.mockClear();
        pointRows = [point(change)];
        const fresh = latestHourlyFixture('S0001');
        read.mockResolvedValue({
          ...fresh,
          data: fresh.data.map((row) => ({ ...row, co_value: 50 })),
        });

        const result = await connectionRequestsService.listPublicFactoryMapPoints();
        const measurement = result.data[0].measurementPoints[0];
        expect(measurement.latestMeasurement?.values['CO (ppm)']).toMatchObject({ value: 50 });
        if (change.management_state_json) {
          expect(measurement.latestMeasurement?.values).not.toHaveProperty('NOx (ppm)');
        }
        expect(prepare).toHaveBeenCalledTimes(1);
        expect(read).toHaveBeenCalledTimes(1);
      } finally {
        stop();
      }
    },
  );

  it('applies factory visibility changes before serving prepared measurements', async () => {
    const prepare = jest.mocked(parameterValuesService.prepareHomeHourlyReader);
    const read = jest.mocked(parameterValuesService.latestHourly);
    const stop = startPublicMapHourlyCache();
    try {
      expect(await waitForPublicMapHourlyCache()).toBe(true);
      prepare.mockClear();
      read.mockClear();
      pointRows = [
        point({
          management_state_json: JSON.stringify({
            factory: { visibility: 'HIDDEN', connectionStatus: 'CONNECTED' },
          }),
        }),
      ];

      await expect(connectionRequestsService.listPublicFactoryMapPoints()).resolves.toEqual({
        data: [],
        meta: { total: 0 },
      });
      expect(prepare).not.toHaveBeenCalled();
      expect(read).not.toHaveBeenCalled();
    } finally {
      stop();
    }
  });

  it('derives freshness from the measurement timestamp after the Bangkok hour changes', async () => {
    let now = new Date('2026-09-23T03:59:20Z');
    connectionRequestsService.setClockForTests(() => now);
    const prepare = jest.mocked(parameterValuesService.prepareHomeHourlyReader);
    const stop = startPublicMapHourlyCache();
    try {
      expect(await waitForPublicMapHourlyCache()).toBe(true);
      const before = await connectionRequestsService.listPublicFactoryMapPoints();
      expect(before.data[0].hasLatestHourlyMeasurement).toBe(true);

      now = new Date('2026-09-23T04:00:00Z');
      const after = await connectionRequestsService.listPublicFactoryMapPoints();
      expect(after.data[0].hasLatestHourlyMeasurement).toBe(false);
      expect(after.data[0].measurementPoints[0].latestMeasurement).toMatchObject({
        date: '2026-09-23',
        time: '09:00:00',
        freshness: 'stale',
        values: before.data[0].measurementPoints[0].latestMeasurement?.values,
      });
      expect(prepare).toHaveBeenCalledTimes(1);
    } finally {
      stop();
    }
  });

  it('prepares one batch for the visible valid stations on the public map', async () => {
    pointRows = [
      point(),
      point({ id: 12 }),
      point({ id: 13, point_code: 'P0002', system_type: 'WPMS' }),
      point({ id: 14, point_code: 'invalid station' }),
      point({ id: 15, point_code: 'S0003', monitoring_point_status: 'ได้รับการยกเว้นทั้งหมด' }),
    ];
    const prepare = jest.mocked(parameterValuesService.prepareHomeHourlyReader);
    const readStation = jest.fn(async (stationId: string) => latestHourlyFixture(stationId));
    prepare.mockResolvedValueOnce(readStation);

    const result = await connectionRequestsService.listPublicFactoryMapPoints();

    expect(prepare.mock.calls).toEqual([
      [['S0001', 'P0002'], { actorUserId: 0, scope: 'ALL' }, { date: '2026-09-23', hour: 9 }],
    ]);
    expect(readStation.mock.calls.flat()).toEqual(['S0001', 'S0001', 'P0002']);
    expect(parameterValuesService.latestHourly).not.toHaveBeenCalled();
    expect(result.data[0].measurementPoints).toEqual(
      expect.arrayContaining([expect.objectContaining({ stationId: 'invalid station', data: [] })]),
    );
  });

  it('keeps individual reads for a public map with unavailable preparation', async () => {
    const prepare = jest.mocked(parameterValuesService.prepareHomeHourlyReader);

    prepare.mockRejectedValueOnce(new Error('Batch unavailable'));
    const result = await connectionRequestsService.listPublicFactoryMapPoints();

    expect(parameterValuesService.latestHourly).toHaveBeenLastCalledWith(
      'S0001',
      { actorUserId: 0, scope: 'ALL' },
      { date: '2026-09-23', hour: 9 },
      { homeHour: true },
    );
    expect(result.data[0].measurementPoints[0].latestMeasurement?.freshness).toBe('current');
  });

  it.each(['ได้รับการยกเว้นทั้งหมด', 'อยู่ระหว่างขยายเวลา'])(
    'rejects direct station visibility for excluded status %s',
    async (status) => {
      pointRows = [point({ monitoring_point_status: status })];
      const visibility =
        await connectionRequestsRepository.getHomeMeasurementPointVisibility('S0001');
      expect(visibility).toMatchObject({ pointVisible: false, parameters: [] });
    },
  );

  it.each([
    ['dashboard', 'CEMS'],
    ['map', 'CEMS'],
    ['dashboard', 'WPMS'],
    ['map', 'WPMS'],
  ])('keeps next-hour receipts current and on time in %s for %s', async (surface, systemType) => {
    connectionRequestsService.setClockForTests(() => new Date('2026-11-06T03:05:00Z'));
    const stationId = systemType === 'CEMS' ? 'S1105' : 'P0001';
    const label = systemType === 'CEMS' ? 'CO (ppm)' : 'BOD (mg/l)';
    pointRows = [
      point({
        point_code: stationId,
        system_type: systemType,
        parameters_json: JSON.stringify([label]),
        instruments_json: null,
      }),
    ];
    jest.mocked(parameterValuesService.latestHourly).mockResolvedValue({
      data: [
        {
          station_id: stationId,
          cdate: '2026-11-06',
          ctime: '09:00:00',
          udate: '2026-11-06',
          utime: '10:01:23',
          ...(systemType === 'CEMS'
            ? { co_value: 50, co_units: 'ppm', co_status: 'Normal' }
            : { bod_value: 50, bod_units: 'mg/l', bod_status: 'Normal' }),
        },
      ],
      meta: {
        stationId,
        interval: '60m',
        schemaName: 'ingest',
        tableName: `${stationId}_data_60m`,
        count: 1,
        registeredParameters: [label],
        returnedColumns: [],
      },
    });
    const result =
      surface === 'dashboard'
        ? await connectionRequestsService.listOperatorFactoryDashboard(42, 'ALL')
        : await connectionRequestsService.listPublicFactoryMapPoints();
    expect(result.data[0].measurementPoints[0].latestMeasurement).toMatchObject({
      date: '2026-11-06',
      time: '09:00:00',
      freshness: 'current',
      values: { [label]: { value: 50, status: 'normal' } },
    });
    expect(result.data[0].hasLatestHourlyMeasurement).toBe(true);
  });

  it.each([
    ['09:59:59.999', 'normal'],
    ['10:00:00', 'lateData'],
  ])(
    'keeps freshness stale independently of the 08:00 receipt sent at %s',
    async (utime, status) => {
      jest.mocked(parameterValuesService.latestHourly).mockResolvedValue({
        data: [
          {
            station_id: 'S0001',
            cdate: '2026-09-23',
            ctime: '08:00:00',
            udate: '2026-09-23',
            utime,
            co_value: 50,
            co_units: 'ppm',
            co_status: 'Normal',
          },
        ],
        meta: {
          stationId: 'S0001',
          interval: '60m',
          schemaName: 'ingest',
          tableName: 'S0001_data_60m',
          count: 1,
          registeredParameters: ['CO (ppm)'],
          returnedColumns: [],
        },
      });
      const result = await connectionRequestsService.listPublicFactoryMapPoints();
      expect(result.data[0].measurementPoints[0].latestMeasurement).toMatchObject({
        time: '08:00:00',
        freshness: 'stale',
        values: { 'CO (ppm)': { value: 50, status } },
      });
    },
  );

  it.each(['dashboard', 'map'] as const)(
    'preserves the real timestamp and pollution status of stale data in %s',
    async (surface) => {
      const read = jest.mocked(parameterValuesService.latestHourly);
      read.mockResolvedValue({
        data: [
          {
            station_id: 'S0001',
            cdate: '2026-09-22',
            ctime: '23:20:00',
            co_value: 150,
            co_units: 'ppm',
            co_status: 'Normal',
            nox_value: 10,
            nox_units: 'ppm',
            nox_status: 'Normal',
          },
        ],
        meta: {
          stationId: 'S0001',
          interval: '60m',
          schemaName: 'ingest',
          tableName: 'S0001_data_60m',
          count: 1,
          registeredParameters: ['CO (ppm)', 'NOx (ppm)'],
          returnedColumns: [],
        },
      });
      const result =
        surface === 'dashboard'
          ? await connectionRequestsService.listOperatorFactoryDashboard(42, 'ALL')
          : await connectionRequestsService.listPublicFactoryMapPoints();
      const factoryRow = result.data[0];
      const measurement = factoryRow.measurementPoints[0];
      expect(measurement.data).toHaveLength(1);
      expect(measurement.latestMeasurement).toMatchObject({
        date: '2026-09-22',
        time: '23:20:00',
        freshness: 'stale',
        values: { 'CO (ppm)': { value: 150, status: 'exceeded' } },
      });
      expect(factoryRow.hasLatestHourlyMeasurement).toBe(false);
    },
  );

  it('reports current freshness only for the latest completed Bangkok hour', async () => {
    const result = await connectionRequestsService.listPublicFactoryMapPoints();
    expect(result.data[0].measurementPoints[0].latestMeasurement).toMatchObject({
      date: '2026-09-23',
      time: '09:00:00',
      freshness: 'current',
    });
    expect(result.data[0].hasLatestHourlyMeasurement).toBe(true);
  });

  it('does not fabricate a measurement timestamp when there are no hourly rows', async () => {
    jest.mocked(parameterValuesService.latestHourly).mockResolvedValue({
      data: [],
      meta: {
        stationId: 'S0001',
        interval: '60m',
        schemaName: 'ingest',
        tableName: 'S0001_data_60m',
        count: 0,
        registeredParameters: ['CO (ppm)', 'NOx (ppm)'],
        returnedColumns: [],
      },
    });
    const result = await connectionRequestsService.listPublicFactoryMapPoints();
    expect(result.data[0].measurementPoints[0].latestMeasurement).toMatchObject({
      date: null,
      time: null,
      freshness: 'noData',
      values: { 'CO (ppm)': { value: null, status: 'noData' } },
    });
    expect(result.data[0].hasLatestHourlyMeasurement).toBe(false);
  });

  it.each(['dashboard', 'map'] as const)(
    'does not allow visible children to override a hidden factory in %s',
    async (surface) => {
      pointRows = [
        point({
          management_state_json: JSON.stringify({
            factory: { visibility: 'HIDDEN', connectionStatus: 'CONNECTED' },
            measurementPoints: {
              '11': {
                visibility: 'VISIBLE',
                connectionStatus: 'CONNECTED',
                parameters: { 'CO (ppm)': 'VISIBLE', 'NOx (ppm)': 'VISIBLE' },
              },
            },
          }),
        }),
      ];
      const result =
        surface === 'dashboard'
          ? await connectionRequestsService.listOperatorFactoryDashboard(42, 'ALL')
          : await connectionRequestsService.listPublicFactoryMapPoints();
      expect(result.data).toEqual([]);
      expect(parameterValuesService.latestHourly).not.toHaveBeenCalled();
    },
  );

  it.each(['CEMS', 'WPMS'] as const)(
    'filters exempt, extended and hidden %s points before counts and hourly availability',
    async (systemType) => {
      pointRows = [
        point({ system_type: systemType }),
        point({
          id: 12,
          point_code: 'S0002',
          system_type: systemType,
          monitoring_point_status: 'ได้รับการยกเว้นทั้งหมด',
        }),
        point({ id: 13, point_code: 'S0003', system_type: systemType }),
        point({
          id: 14,
          point_code: 'S0004',
          system_type: systemType,
          monitoring_point_status: 'อยู่ระหว่างขยายเวลา',
        }),
        point({
          id: 15,
          point_code: 'S0005',
          system_type: systemType,
          monitoring_point_status: 'อยู่ระหว่างขยายเวลา',
          parameters_json: '[]',
        }),
      ];
      const state = JSON.stringify({
        factory: { visibility: 'VISIBLE', connectionStatus: 'CONNECTED' },
        measurementPoints: {
          '13': {
            visibility: 'HIDDEN',
            connectionStatus: 'CONNECTED',
            parameters: { 'CO (ppm)': 'VISIBLE' },
          },
        },
      });
      pointRows.forEach((row) => {
        row.management_state_json = state;
      });
      const result = await connectionRequestsService.listOperatorFactoryDashboard(42, 'ALL');
      expect(result.data[0].measurementPoints.map((p) => p.stationId)).toEqual(['S0001']);
      expect(
        result.data[0].monitoringPointCountBySystem.find((p) => p.systemType === systemType)?.count,
      ).toBe(1);
      expect(result.data[0].hasLatestHourlyMeasurement).toBe(true);
      expect(parameterValuesService.latestHourly).toHaveBeenCalledTimes(1);
    },
  );

  it('omits hidden parameter values and standards without restoring raw-column fallback labels', async () => {
    pointRows = [
      point({
        management_state_json: JSON.stringify({
          factory: { visibility: 'VISIBLE', connectionStatus: 'CONNECTED' },
          measurementPoints: {
            '11': {
              visibility: 'VISIBLE',
              connectionStatus: 'CONNECTED',
              parameters: { 'CO (ppm)': 'HIDDEN', 'NOx (ppm)': 'VISIBLE' },
            },
          },
        }),
      }),
    ];
    const result = await connectionRequestsService.listPublicFactoryMapPoints();
    const measurementPoint = result.data[0].measurementPoints[0];
    expect(measurementPoint.parameters).toEqual(['NOx (ppm)']);
    expect(measurementPoint.parameterStandards.map((p) => p.parameter)).toEqual(['NOx (ppm)']);
    expect(measurementPoint.data[0]).toMatchObject({ 'NOx (ppm)': 10 });
    expect(measurementPoint.data[0]).not.toHaveProperty('CO (ppm)');
  });

  it('preserves the connection overview list even when home hides a point', async () => {
    pointRows = [
      point({
        monitoring_point_status: 'ได้รับการยกเว้นทั้งหมด',
        management_state_json: JSON.stringify({
          factory: { visibility: 'HIDDEN', connectionStatus: 'CONNECTED' },
        }),
      }),
    ];
    const result = await connectionRequestsService.listOperatorFactoryOverview(42);
    expect(result.data).toHaveLength(1);
    expect(result.data[0].measurementPoints).toHaveLength(1);
    expect(result.data[0].measurementPoints[0].parameters).toEqual(['CO (ppm)', 'NOx (ppm)']);
  });

  it('uses the same parent-first visibility for direct home station requests', async () => {
    pointRows = [
      point({
        management_state_json: JSON.stringify({
          factory: { visibility: 'HIDDEN', connectionStatus: 'CONNECTED' },
          measurementPoints: {
            '11': { visibility: 'VISIBLE', parameters: { 'CO (ppm)': 'VISIBLE' } },
          },
        }),
      }),
    ];
    expect(
      await connectionRequestsRepository.getHomeMeasurementPointVisibility('S0001'),
    ).toMatchObject({
      factoryVisible: false,
      pointVisible: false,
      parameters: [],
      fullyExempt: false,
    });
  });

  it('respects an inactive factory in direct home station requests', async () => {
    pointRows = [point({ factory_is_active: 0 })];
    expect(
      await connectionRequestsRepository.getHomeMeasurementPointVisibility('S0001'),
    ).toMatchObject({
      factoryVisible: false,
      pointVisible: false,
      parameters: [],
    });
  });

  it('removes a point when every registered parameter is hidden', async () => {
    pointRows = [
      point({
        management_state_json: JSON.stringify({
          factory: { visibility: 'VISIBLE', connectionStatus: 'CONNECTED' },
          measurementPoints: {
            '11': {
              visibility: 'VISIBLE',
              connectionStatus: 'CONNECTED',
              parameters: { 'CO (ppm)': 'HIDDEN', 'NOx (ppm)': 'HIDDEN' },
            },
          },
        }),
      }),
    ];
    const result = await connectionRequestsService.listOperatorFactoryDashboard(42, 'ALL');
    expect(result.data).toEqual([]);
    expect(parameterValuesService.latestHourly).not.toHaveBeenCalled();
  });

  it.each([
    ['dashboard', 'ได้รับการยกเว้นทั้งหมด'],
    ['map', 'ได้รับการยกเว้นทั้งหมด'],
    ['dashboard', 'อยู่ระหว่างขยายเวลา'],
    ['map', 'อยู่ระหว่างขยายเวลา'],
  ] as const)('removes factories with only excluded points on %s: %s', async (surface, status) => {
    pointRows = [point({ monitoring_point_status: status })];
    const result =
      surface === 'dashboard'
        ? await connectionRequestsService.listOperatorFactoryDashboard(42, 'ALL')
        : await connectionRequestsService.listPublicFactoryMapPoints();
    expect(result).toEqual({ data: [], meta: { total: 0 } });
    expect(parameterValuesService.latestHourly).not.toHaveBeenCalled();
  });

  it('does not relabel a hidden unit as the remaining visible unit of the same parameter', async () => {
    pointRows = [
      point({
        parameters_json: JSON.stringify(['CO2 (%)', 'CO2 (ppm)']),
        instruments_json: null,
        management_state_json: JSON.stringify({
          factory: { visibility: 'VISIBLE' },
          measurementPoints: {
            '11': { visibility: 'VISIBLE', parameters: { 'CO2 (%)': 'HIDDEN' } },
          },
        }),
      }),
    ];
    jest.mocked(parameterValuesService.latestHourly).mockResolvedValue({
      data: [
        {
          station_id: 'S0001',
          cdate: '2026-09-23',
          ctime: '09:00:00',
          co2_value: 5,
          co2_units: '%',
        },
      ],
      meta: {
        stationId: 'S0001',
        interval: '60m',
        schemaName: 'ingest',
        tableName: 'S0001_data_60m',
        count: 1,
        registeredParameters: ['CO2 (%)', 'CO2 (ppm)'],
        returnedColumns: [],
      },
    });
    const result = await connectionRequestsService.listPublicFactoryMapPoints();
    expect(result.data[0].measurementPoints[0].data[0]).toMatchObject({ 'CO2 (ppm)': null });
    expect(result.data[0].measurementPoints[0].data[0]).not.toHaveProperty('CO2 (%)');
  });

  it('returns every visible popup parameter with the same completed-hour status rules', async () => {
    const result = await connectionRequestsService.listPublicFactoryMapPoints();
    expect(result.data[0].measurementPoints[0].latestMeasurement).toMatchObject({
      date: '2026-09-23',
      time: '09:00:00',
      values: {
        'CO (ppm)': { value: 999, status: 'exceeded' },
        'NOx (ppm)': { value: 10, status: 'normal' },
      },
    });
  });

  it.each(['dashboard', 'map'] as const)(
    'uses only DIW criteria for the latest hourly values in %s',
    async (surface) => {
      const eiaCriteria = {
        enabled: true,
        standardValue: 5,
        rows: [
          { level: 'normal', min: 0, max: 4.99 },
          { level: 'warning', min: 5, max: 7.99 },
          { level: 'critical', min: 8, max: null },
        ],
      };
      for (const standardCriteria of [null, { enabled: true, standardValue: 200, rows: [] }]) {
        pointRows = [
          point({
            instruments_json: JSON.stringify({
              parameters: [
                {
                  parameter: 'CO (ppm)',
                  standardCriteria: {
                    enabled: true,
                    standardValue: 100,
                    rows: [
                      { level: 'normal', min: 0, max: 100 },
                      { level: 'warning', min: 100, max: 150 },
                      { level: 'critical', min: 150, max: null },
                    ],
                  },
                },
                { parameter: 'NOx (ppm)', standardCriteria, eiaCriteria },
              ],
            }),
          }),
        ];

        const result =
          surface === 'dashboard'
            ? await connectionRequestsService.listOperatorFactoryDashboard(42, 'ALL')
            : await connectionRequestsService.listPublicFactoryMapPoints();
        const measuredPoint = result.data[0].measurementPoints[0];
        expect(measuredPoint.latestMeasurement?.values).toMatchObject({
          'CO (ppm)': { value: 999, status: 'exceeded' },
          'NOx (ppm)': { value: 10, status: 'normal' },
        });
        expect(measuredPoint.parameterStandards[1]).toEqual({
          parameter: 'NOx (ppm)',
          standardCriteria,
          eiaCriteria,
        });
        expect(measuredPoint.data[0]).toMatchObject({ 'CO (ppm)': 999, 'NOx (ppm)': 10 });
      }
    },
  );

  it('returns stale values from the latest available hour without filling absent parameters', async () => {
    jest.mocked(parameterValuesService.latestHourly).mockResolvedValue({
      data: [
        {
          station_id: 'S0001',
          cdate: '2026-09-23',
          ctime: '08:00:00',
          co_value: 5,
          co_units: 'ppm',
        },
      ],
      meta: {
        stationId: 'S0001',
        interval: '60m',
        schemaName: 'ingest',
        tableName: 'S0001_data_60m',
        count: 1,
        registeredParameters: ['CO (ppm)', 'NOx (ppm)'],
        returnedColumns: [],
      },
    });
    const result = await connectionRequestsService.listPublicFactoryMapPoints();
    expect(result.data[0].measurementPoints[0].data).toHaveLength(1);
    expect(result.data[0].measurementPoints[0].latestMeasurement).toEqual({
      date: '2026-09-23',
      time: '08:00:00',
      freshness: 'stale',
      values: {
        'CO (ppm)': { value: 5, displayValue: '5.00', status: 'normal' },
        'NOx (ppm)': { value: null, displayValue: '-', status: 'noData' },
      },
    });
    expect(result.data[0].hasLatestHourlyMeasurement).toBe(false);
  });

  it('returns noData for a missing popup parameter while retaining the measured parameter', async () => {
    jest.mocked(parameterValuesService.latestHourly).mockResolvedValue({
      data: [
        {
          station_id: 'S0001',
          cdate: '2026-09-23',
          ctime: '09:00:00',
          co_value: 5,
          co_units: 'ppm',
        },
      ],
      meta: {
        stationId: 'S0001',
        interval: '60m',
        schemaName: 'ingest',
        tableName: 'S0001_data_60m',
        count: 1,
        registeredParameters: ['CO (ppm)', 'NOx (ppm)'],
        returnedColumns: [],
      },
    });
    const result = await connectionRequestsService.listPublicFactoryMapPoints();
    expect(result.data[0].measurementPoints[0].latestMeasurement?.values).toMatchObject({
      'CO (ppm)': { value: 5, status: 'normal' },
      'NOx (ppm)': { value: null, status: 'noData' },
    });
  });

  it('combines parameters recorded at different times within the same completed hour', async () => {
    jest.mocked(parameterValuesService.latestHourly).mockResolvedValue({
      data: [
        {
          station_id: 'S0001',
          cdate: '2026-09-23',
          ctime: '09:30:00',
          nox_value: 10,
          nox_units: 'ppm',
        },
        {
          station_id: 'S0001',
          cdate: '2026-09-23',
          ctime: '09:00:00',
          co_value: 5,
          co_units: 'ppm',
        },
      ],
      meta: {
        stationId: 'S0001',
        interval: '60m',
        schemaName: 'ingest',
        tableName: 'S0001_data_60m',
        count: 2,
        registeredParameters: ['CO (ppm)', 'NOx (ppm)'],
        returnedColumns: [],
      },
    });
    const result = await connectionRequestsService.listPublicFactoryMapPoints();
    expect(parameterValuesService.latestHourly).toHaveBeenCalledWith(
      'S0001',
      { actorUserId: 0, scope: 'ALL' },
      { date: '2026-09-23', hour: 9 },
      { homeHour: true },
    );
    expect(result.data[0].measurementPoints[0].latestMeasurement?.values).toMatchObject({
      'CO (ppm)': { value: 5, status: 'normal' },
      'NOx (ppm)': { value: 10, status: 'normal' },
    });
  });

  it('keeps an explicit latest NoData status instead of falling back to an older value in the hour', async () => {
    jest.mocked(parameterValuesService.latestHourly).mockResolvedValue({
      data: [
        {
          station_id: 'S0001',
          cdate: '2026-09-23',
          ctime: '09:30:00',
          co_status: 0,
          co_units: 'ppm',
        },
        {
          station_id: 'S0001',
          cdate: '2026-09-23',
          ctime: '09:00:00',
          co_value: 50,
          co_status: 1,
          co_units: 'ppm',
        },
      ],
      meta: {
        stationId: 'S0001',
        interval: '60m',
        schemaName: 'ingest',
        tableName: 'S0001_data_60m',
        count: 2,
        registeredParameters: ['CO (ppm)', 'NOx (ppm)'],
        returnedColumns: [],
      },
    });
    const result = await connectionRequestsService.listPublicFactoryMapPoints();
    expect(result.data[0].measurementPoints[0].latestMeasurement?.values['CO (ppm)']).toMatchObject(
      {
        value: null,
        status: 'noData',
      },
    );
  });

  it('does not treat a missing estate lookup code as an outside-estate factory', async () => {
    jest.mocked(connectionRequestsRepository.listFactoriesForAccess).mockResolvedValue([
      {
        ...factory,
        industrialEstateName: ' นิคมใหม่ ',
        industrialEstateCode: null,
        industrialAreaType: 'OUTSIDE_INDUSTRIAL_ESTATE',
        industrialAreaTypeLabel: 'นอกนิคมอุตสาหกรรม',
      },
    ]);
    const result = await connectionRequestsService.listPublicFactoryMapPoints();
    expect(result.data[0]).toMatchObject({
      industrialEstateName: 'นิคมใหม่',
      industrialEstateCode: null,
      industrialAreaType: 'INDUSTRIAL_ESTATE',
      industrialAreaTypeLabel: 'ในนิคมอุตสาหกรรม',
    });
  });

  it('joins the selected eligible estate in legacy home reads without changing other menus', () => {
    const previousMode = env.FACTORY_PROFILE_MODE;
    try {
      env.FACTORY_PROFILE_MODE = 'legacy';
      const homeSql = buildConnectedFactoriesForAccessQueryForTests({
        actorUserId: 42,
        scope: 'ALL',
        homeDashboard: true,
      }).toSQL().sql;
      const menuSql = buildConnectedFactoriesForAccessQueryForTests({
        actorUserId: 42,
        scope: 'ALL',
      }).toSQL().sql;
      expect(homeSql).toContain(
        'LTRIM(RTRIM(ie.name_th)) = LTRIM(RTRIM(ef.industrial_estate_name))',
      );
      expect(homeSql).not.toContain('ie.id = f.industrial_estate_id');
      expect(menuSql).toContain('ie.id = f.industrial_estate_id');
    } finally {
      env.FACTORY_PROFILE_MODE = previousMode;
    }
  });

  it.each(['legacy', 'canonical'] as const)(
    'keeps home factories restricted to the assigned estate in %s mode',
    (mode) => {
      const previousMode = env.FACTORY_PROFILE_MODE;
      try {
        env.FACTORY_PROFILE_MODE = mode;
        for (const builder of [
          buildConnectedFactoriesForAccessQueryForTests,
          buildFactoriesForAccessQueryForTests,
        ]) {
          const query = builder({
            actorUserId: 42,
            homeDashboard: true,
            scope: { scope: 'IN_ESTATE', estate: 'IE-CURRENT', province: null, region: null },
          }).toSQL();
          // Execute the real permission query builder: the normalized estate lookup
          // must still feed an estate restriction with bound values, not all factories.
          expect(query.sql).toContain('[ie].[code] = ?');
          expect(query.sql).toContain('CAST(ie.id as varchar(32)) = ?');
          expect(query.bindings.filter((value) => value === 'IE-CURRENT')).toHaveLength(2);
          expect(query.sql).not.toContain('IE-CURRENT');
        }
      } finally {
        env.FACTORY_PROFILE_MODE = previousMode;
      }
    },
  );

  it('fails closed when a home estate-scoped actor has no assigned estate', () => {
    for (const builder of [
      buildConnectedFactoriesForAccessQueryForTests,
      buildFactoriesForAccessQueryForTests,
    ]) {
      const query = builder({
        actorUserId: 42,
        homeDashboard: true,
        scope: { scope: 'IN_ESTATE', estate: null, province: null, region: null },
      }).toSQL();
      expect(query.sql).toContain('1 = 0');
    }
  });
});

it('projects dedicated HCl hourly columns into dashboard data and latest values', async () => {
  pointRows = [point({ parameters_json: JSON.stringify(['HCl (ppm)']), instruments_json: null })];
  jest.spyOn(parameterValuesService, 'latestHourly').mockResolvedValue({
    data: [
      {
        station_id: 'S0001',
        cdate: '2026-09-23',
        ctime: '09:00:00',
        hcl_value: null,
        hcl_status: null,
        hcl_units: null,
        hcl_ppm_value: '0.13593',
        hcl_ppm_units: null,
        hcl_ppm_status: '1',
      },
    ],
    meta: {
      stationId: 'S0001',
      interval: '60m',
      schemaName: 'ingest',
      tableName: 'S0001_data_60m',
      count: 1,
      registeredParameters: ['HCl (ppm)'],
      returnedColumns: [],
    },
  });
  const result = await connectionRequestsService.listOperatorFactoryDashboard(42, 'ALL');
  const measured = result.data[0].measurementPoints[0];
  expect(measured.data[0]['HCl (ppm)']).toBe('0.13593');
  expect(measured.latestMeasurement?.values['HCl (ppm)']).toMatchObject({ value: 0.13593 });
});
