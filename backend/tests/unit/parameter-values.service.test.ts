import { beforeEach, describe, expect, it, jest } from '@jest/globals';

jest.mock('../../src/modules/parameter-values/parameter-values.repository', () => ({
  parameterValuesRepository: {
    canAccessStation: jest.fn(),
    earliestMeasurementDate: jest.fn(),
    canAccessStationForConnectionTest: jest.fn(),
    canAccessStationForConnectionReview: jest.fn(),
    connectionTestInterval: jest.fn(),
    latestRow: jest.fn(),
    latestRowsAtOrBeforeHour: jest.fn(),
    latestRowsAtLatestTimestamp: jest.fn(),
    latestRows: jest.fn(),
    listAccessibleStationIds: jest.fn(),
    listAccessibleStationParameters: jest.fn(),
    listRegisteredParameters: jest.fn(),
    listRegisteredParametersForConnectionTest: jest.fn(),
    listRegisteredParametersForConnectionReview: jest.fn(),
    listRows: jest.fn(),
    listTables: jest.fn(),
    tableExists: jest.fn(),
    tableName: jest.fn((stationId: string, interval: string) => `${stationId}_data_${interval}`),
  },
}));

import { parameterValuesRepository } from '../../src/modules/parameter-values/parameter-values.repository';
import { parameterValuesService } from '../../src/modules/parameter-values/parameter-values.service';

const mockedRepository = jest.mocked(parameterValuesRepository);

describe('parameterValuesService', () => {
  const operatorAccess = { actorUserId: 42, scope: 'OWN_FACTORY' };

  beforeEach(() => {
    jest.clearAllMocks();
    mockedRepository.canAccessStation.mockResolvedValue(true);
    mockedRepository.earliestMeasurementDate.mockResolvedValue(null);
    mockedRepository.canAccessStationForConnectionTest.mockResolvedValue(true);
    mockedRepository.connectionTestInterval.mockResolvedValue('1m');
    mockedRepository.listAccessibleStationIds.mockResolvedValue(['S0001']);
    mockedRepository.listAccessibleStationParameters.mockResolvedValue(['CO2']);
    mockedRepository.listRegisteredParameters.mockResolvedValue(['CO2']);
    mockedRepository.listRegisteredParametersForConnectionTest.mockResolvedValue(['CO2']);
  });

  it('lists only registered parameter columns from the interval table with source metadata', async () => {
    mockedRepository.listRegisteredParameters.mockResolvedValue(['NOx', 'O2']);
    mockedRepository.tableExists.mockResolvedValue(true);
    mockedRepository.listRows.mockResolvedValue({
      tableName: 'S0001_data_real',
      rows: [
        {
          station_id: 'S0001',
          nox_value: '12.3',
          nox_units: 'ppm',
          nox_status: 'Normal',
          o2_value: '7.1',
          o2_units: '%',
          co2_value: '400',
          cdate: '2026-06-04',
          ctime: '10:00:00',
        },
      ],
    });

    const result = await parameterValuesService.list(
      {
        stationId: 'S0001',
        interval: 'real',
        startDate: '2026-06-04',
        endDate: '2026-06-04',
      },
      operatorAccess,
    );

    expect(mockedRepository.tableExists).toHaveBeenCalledWith('S0001_data_real');
    expect(mockedRepository.canAccessStation).toHaveBeenCalledWith('S0001', operatorAccess);
    expect(result).toMatchObject({
      data: [
        {
          station_id: 'S0001',
          nox_value: '12.3',
          nox_units: 'ppm',
          nox_status: 'Normal',
          o2_value: '7.1',
          o2_units: '%',
          cdate: '2026-06-04',
          ctime: '10:00:00',
        },
      ],
      meta: {
        stationId: 'S0001',
        interval: 'real',
        schemaName: 'ingest',
        tableName: 'S0001_data_real',
        startDate: '2026-06-04',
        endDate: '2026-06-04',
        count: 1,
        registeredParameters: ['NOx', 'O2'],
        returnedColumns: [
          'station_id',
          'nox_value',
          'nox_units',
          'nox_status',
          'o2_value',
          'o2_units',
          'cdate',
          'ctime',
        ],
      },
    });
    expect(result.data[0]).not.toHaveProperty('co2_value');
  });

  it('throws not found when the station interval table does not exist', async () => {
    mockedRepository.tableExists.mockResolvedValue(false);

    await expect(
      parameterValuesService.list(
        {
          stationId: 'S9999',
          interval: 'real',
          startDate: '2026-06-04',
          endDate: '2026-06-04',
        },
        operatorAccess,
      ),
    ).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });

    expect(mockedRepository.listRows).not.toHaveBeenCalled();
  });

  it('throws forbidden when the station is not accessible to the operator', async () => {
    mockedRepository.tableExists.mockResolvedValue(true);
    mockedRepository.canAccessStation.mockResolvedValue(false);

    await expect(
      parameterValuesService.list(
        {
          stationId: 'S0002',
          interval: 'real',
          startDate: '2026-06-04',
          endDate: '2026-06-04',
        },
        operatorAccess,
      ),
    ).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });

    expect(mockedRepository.listRows).not.toHaveBeenCalled();
  });

  it('returns the latest row with source metadata', async () => {
    mockedRepository.tableExists.mockResolvedValue(true);
    mockedRepository.latestRow.mockResolvedValue({
      tableName: 'S0001_data_real',
      row: {
        station_id: 'S0001',
        co2_value: '435',
        cdate: '2026-06-04',
        ctime: '09:04:00',
      },
    });

    const result = await parameterValuesService.latest(
      {
        stationId: 'S0001',
        interval: 'real',
      },
      operatorAccess,
    );

    expect(result).toMatchObject({
      data: {
        station_id: 'S0001',
        co2_value: '435',
      },
      meta: {
        stationId: 'S0001',
        interval: 'real',
        schemaName: 'ingest',
        tableName: 'S0001_data_real',
        count: 1,
        registeredParameters: ['CO2'],
        returnedColumns: ['station_id', 'co2_value', 'cdate', 'ctime'],
      },
    });
  });

  it('returns the latest hourly rows from the 60m table timestamp group', async () => {
    mockedRepository.listAccessibleStationParameters.mockResolvedValue([
      'CO',
      'NOx',
      'Temp',
      'O2',
      'Flow',
    ]);
    mockedRepository.tableExists.mockResolvedValue(true);
    mockedRepository.latestRowsAtLatestTimestamp.mockResolvedValue({
      tableName: 'S0001_data_60m',
      rows: [
        {
          station_id: 'NB-C21',
          co_value: 0.05,
          nox_value: 10.54,
          temp_value: 93.35,
          o2_value: 12.58,
          flow_value: 1981710,
          bod_value: 5,
          cdate: '2026-02-25',
          ctime: '22.00-22.59 น.',
        },
        {
          station_id: 'NB-C22',
          co_value: 0,
          nox_value: 12.37,
          temp_value: 93.11,
          o2_value: 12.52,
          flow_value: 1906655.5,
          cdate: '2026-02-25',
          ctime: '22.00-22.59 น.',
        },
      ],
    });

    const result = await parameterValuesService.latestHourly('S0001', operatorAccess);

    expect(mockedRepository.listAccessibleStationParameters).toHaveBeenCalledTimes(1);
    expect(mockedRepository.listAccessibleStationParameters).toHaveBeenCalledWith(
      'S0001',
      operatorAccess,
    );
    expect(mockedRepository.canAccessStation).not.toHaveBeenCalled();
    expect(mockedRepository.listRegisteredParameters).not.toHaveBeenCalled();
    expect(mockedRepository.tableExists).toHaveBeenCalledWith('S0001_data_60m');
    expect(mockedRepository.latestRowsAtLatestTimestamp).toHaveBeenCalledWith({
      stationId: 'S0001',
      interval: '60m',
    });
    expect(result).toMatchObject({
      data: [
        {
          station_id: 'NB-C21',
          co_value: 0.05,
          nox_value: 10.54,
          temp_value: 93.35,
          o2_value: 12.58,
          flow_value: 1981710,
          cdate: '2026-02-25',
          ctime: '22.00-22.59 น.',
        },
        {
          station_id: 'NB-C22',
          co_value: 0,
          nox_value: 12.37,
          temp_value: 93.11,
          o2_value: 12.52,
          flow_value: 1906655.5,
          cdate: '2026-02-25',
          ctime: '22.00-22.59 น.',
        },
      ],
      meta: {
        stationId: 'S0001',
        interval: '60m',
        schemaName: 'ingest',
        tableName: 'S0001_data_60m',
        count: 2,
        registeredParameters: ['CO', 'NOx', 'Temp', 'O2', 'Flow'],
      },
    });
    expect(result.meta.returnedColumns).toEqual([
      'station_id',
      'co_value',
      'nox_value',
      'temp_value',
      'o2_value',
      'flow_value',
      'cdate',
      'ctime',
    ]);
    expect(result.data[0]).not.toHaveProperty('bod_value');
  });

  it('returns the latest hourly rows at or before a completed-hour cutoff', async () => {
    mockedRepository.listAccessibleStationParameters.mockResolvedValue(['CO']);
    mockedRepository.tableExists.mockResolvedValue(true);
    mockedRepository.latestRowsAtOrBeforeHour.mockResolvedValue({
      tableName: 'S0001_data_60m',
      rows: [{ station_id: 'S0001', co_value: 1, cdate: '2026-08-08', ctime: '20:00:00' }],
    });

    const cutoff = { date: '2026-08-08', hour: 20 };
    const result = await parameterValuesService.latestHourly('S0001', operatorAccess, cutoff);

    expect(mockedRepository.latestRowsAtOrBeforeHour).toHaveBeenCalledWith(
      { stationId: 'S0001', interval: '60m' },
      cutoff,
    );
    expect(mockedRepository.latestRowsAtLatestTimestamp).not.toHaveBeenCalled();
    expect(result.data[0]).toMatchObject({ cdate: '2026-08-08', ctime: '20:00:00' });
  });

  it('denies an inaccessible station before checking its hourly measurement table', async () => {
    mockedRepository.listAccessibleStationParameters.mockResolvedValue(null);

    await expect(
      parameterValuesService.latestHourly('S0002', operatorAccess),
    ).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });

    expect(mockedRepository.tableExists).not.toHaveBeenCalled();
    expect(mockedRepository.latestRowsAtLatestTimestamp).not.toHaveBeenCalled();
  });

  it('returns only base hourly columns for an accessible station with no registered parameters', async () => {
    mockedRepository.listAccessibleStationParameters.mockResolvedValue([]);
    mockedRepository.tableExists.mockResolvedValue(true);
    const baseRow = { station_id: 'S0001', cdate: '2026-08-08', ctime: '20:00:00' };
    mockedRepository.latestRowsAtLatestTimestamp.mockResolvedValue({
      tableName: 'S0001_data_60m',
      rows: [{ ...baseRow, co_value: 1 }],
    });

    const result = await parameterValuesService.latestHourly('S0001', operatorAccess);

    expect(result.data).toEqual([baseRow]);
    expect(result.meta.registeredParameters).toEqual([]);
  });

  it('returns measured connection test values from the latest ten one-minute station rows', async () => {
    mockedRepository.listRegisteredParametersForConnectionTest.mockResolvedValue([
      'CO2 (%)',
      'CO2 (ppm)',
      'NOx (ppm)',
    ]);
    mockedRepository.tableExists.mockResolvedValue(true);
    mockedRepository.latestRows.mockResolvedValue({
      tableName: 'S0001_data_1m',
      rows: [
        {
          station_id: 'S0001',
          co2_value: '123.4',
          co2_units: 'ppm',
          co2_status: 'Normal',
          nox_value: '8.5',
          nox_units: 'ppm',
          nox_status: 'Maintenance',
          flow_value: '777',
          cdate: '2026-06-07',
          ctime: '10:15:00',
        },
        {
          station_id: 'S0001',
          co2_value: '122.4',
          co2_units: 'ppm',
          co2_status: 'Normal',
          nox_value: '8.1',
          nox_units: 'ppm',
          nox_status: 'Normal',
          cdate: '2026-06-07',
          ctime: '10:14:00',
        },
      ],
    });

    const result = await parameterValuesService.connectionTest(
      { stationId: 'S0001' },
      operatorAccess,
    );

    expect(mockedRepository.canAccessStationForConnectionTest).toHaveBeenCalledWith(
      'S0001',
      operatorAccess,
    );
    expect(mockedRepository.tableExists).toHaveBeenCalledWith('S0001_data_1m');
    expect(mockedRepository.latestRows).toHaveBeenCalledWith(
      {
        stationId: 'S0001',
        interval: '1m',
      },
      10,
    );
    expect(result).toMatchObject({
      data: [
        {
          timestamp: '2026-06-07 10:15:00',
          values: {
            'CO2 (%)': null,
            'CO2 (ppm)': '123.4',
            'NOx (ppm)': '8.5',
          },
          statuses: {
            'CO2 (%)': null,
            'CO2 (ppm)': 'Normal',
            'NOx (ppm)': 'Maintenance',
          },
        },
        {
          timestamp: '2026-06-07 10:14:00',
          values: {
            'CO2 (%)': null,
            'CO2 (ppm)': '122.4',
            'NOx (ppm)': '8.1',
          },
          statuses: {
            'CO2 (%)': null,
            'CO2 (ppm)': 'Normal',
            'NOx (ppm)': 'Normal',
          },
        },
      ],
      meta: {
        stationId: 'S0001',
        interval: '1m',
        schemaName: 'ingest',
        tableName: 'S0001_data_1m',
        count: 2,
        registeredParameters: ['CO2 (%)', 'CO2 (ppm)', 'NOx (ppm)'],
      },
    });
    expect(result.data[0]?.values).not.toHaveProperty('Flow');
    expect(result.data[0]).not.toHaveProperty('results');
    expect(result.data[0]).not.toHaveProperty('stationId');
    expect(result.meta).not.toHaveProperty('returnedColumns');
  });

  it.each(['real', '1m'] as const)(
    'returns all ten available %s rows with their source timestamps',
    async (interval) => {
      mockedRepository.connectionTestInterval.mockResolvedValue(interval);
      mockedRepository.tableExists.mockResolvedValue(true);
      mockedRepository.latestRows.mockResolvedValue({
        tableName: `S0001_data_${interval}`,
        rows: Array.from({ length: 10 }, (_, index) => ({
          cdate: '2026-06-07',
          ctime: `10:${String(15 - index).padStart(2, '0')}:00`,
          co2_value: 100 + index,
          co2_status: 'Normal',
        })),
      });

      const result = await parameterValuesService.connectionTest(
        { stationId: 'S0001' },
        operatorAccess,
      );

      expect(mockedRepository.connectionTestInterval).toHaveBeenCalledWith('S0001', operatorAccess);
      expect(mockedRepository.tableExists).toHaveBeenCalledWith(`S0001_data_${interval}`);
      expect(mockedRepository.latestRows).toHaveBeenCalledWith(
        { stationId: 'S0001', interval },
        10,
      );
      expect(result.data).toHaveLength(10);
      expect(result.meta).toMatchObject({
        interval,
        tableName: `S0001_data_${interval}`,
        count: 10,
      });
      expect(result.data[0]?.timestamp).toBe('2026-06-07 10:15:00');
      expect(result.data[9]?.timestamp).toBe('2026-06-07 10:06:00');
    },
  );

  it.each(['real', '1m'] as const)(
    'returns not found when the %s source is missing without falling back to another table',
    async (interval) => {
      mockedRepository.connectionTestInterval.mockResolvedValue(interval);
      mockedRepository.tableExists.mockResolvedValue(false);

      await expect(
        parameterValuesService.connectionTest({ stationId: 'S0001' }, operatorAccess),
      ).rejects.toMatchObject({ statusCode: 404 });

      expect(mockedRepository.tableExists).toHaveBeenCalledTimes(1);
      expect(mockedRepository.tableExists).toHaveBeenCalledWith(`S0001_data_${interval}`);
      expect(mockedRepository.latestRows).not.toHaveBeenCalled();
    },
  );

  it('returns measured values alongside both Ok and operational status codes', async () => {
    mockedRepository.listRegisteredParametersForConnectionTest.mockResolvedValue([
      'CO (ppm)',
      'NOx (ppm)',
    ]);
    mockedRepository.tableExists.mockResolvedValue(true);
    mockedRepository.latestRows.mockResolvedValue({
      tableName: 'S0001_data_1m',
      rows: [
        {
          station_id: 'S0001',
          co_value: '12.5',
          co_status: 1,
          nox_value: '88.2',
          nox_status: 6,
          cdate: '2026-08-08',
          ctime: '10:15:00',
        },
      ],
    });

    const result = await parameterValuesService.connectionTest(
      { stationId: 'S0001' },
      operatorAccess,
    );

    expect(result.data[0]).toEqual({
      timestamp: '2026-08-08 10:15:00',
      values: {
        'CO (ppm)': '12.5',
        'NOx (ppm)': '88.2',
      },
      statuses: {
        'CO (ppm)': 'Ok',
        'NOx (ppm)': 'Shut Down',
      },
    });
  });

  it('decodes non-Ok status labels without replacing their measured values', async () => {
    mockedRepository.listRegisteredParametersForConnectionTest.mockResolvedValue([
      'SO2 (ppm)',
      'NO2 (ppm)',
      'O2 (%)',
      'Temp. (°C)',
      'Flow (m3/hr)',
      'BOD (mg/l)',
      'COD (mg/l)',
      'TSS (mg/l)',
    ]);
    mockedRepository.tableExists.mockResolvedValue(true);
    mockedRepository.latestRows.mockResolvedValue({
      tableName: 'S0001_data_1m',
      rows: [
        {
          so2_value: 10,
          so2_status: 0,
          no2_value: 20,
          no2_status: 2,
          o2_value: 30,
          o2_status: 3,
          temp_value: 40,
          temp_status: 4,
          flow_value: 50,
          flow_status: 5,
          bod_value: 60,
          bod_status: '7',
          cod_value: 70,
          cod_status: 8,
          tss_value: 80,
          tss_status: 9,
          cdate: '2026-08-08',
          ctime: '11:15:00',
        },
      ],
    });

    const result = await parameterValuesService.connectionTest(
      { stationId: 'S0001' },
      operatorAccess,
    );

    expect(result.data[0]?.values).toEqual({
      'SO2 (ppm)': 10,
      'NO2 (ppm)': 20,
      'O2 (%)': 30,
      'Temp. (°C)': 40,
      'Flow (m3/hr)': 50,
      'BOD (mg/l)': 60,
      'COD (mg/l)': 70,
      'TSS (mg/l)': 80,
    });
    expect(result.data[0]?.statuses).toEqual({
      'SO2 (ppm)': 'NoData',
      'NO2 (ppm)': 'Calibration',
      'O2 (%)': 'Defective',
      'Temp. (°C)': 'Maintenance',
      'Flow (m3/hr)': 'Start up',
      'BOD (mg/l)': 'Turnaround',
      'COD (mg/l)': 'Etc.',
      'TSS (mg/l)': 'No Discharge',
    });
  });

  it('allows connection test when the station is accessible through a waiting connection request', async () => {
    mockedRepository.canAccessStationForConnectionTest.mockResolvedValue(true);
    mockedRepository.listRegisteredParametersForConnectionTest.mockResolvedValue(['NOx (ppm)']);
    mockedRepository.tableExists.mockResolvedValue(true);
    mockedRepository.latestRows.mockResolvedValue({
      tableName: 'S0001_data_1m',
      rows: [
        {
          station_id: 'S0001',
          nox_value: '8.5',
          nox_units: 'ppm',
          nox_status: 'Normal',
          cdate: '2026-06-07',
          ctime: '10:15:00',
        },
      ],
    });

    const result = await parameterValuesService.connectionTest(
      { stationId: 'S0001' },
      operatorAccess,
    );

    expect(mockedRepository.canAccessStation).not.toHaveBeenCalled();
    expect(mockedRepository.canAccessStationForConnectionTest).toHaveBeenCalledWith(
      'S0001',
      operatorAccess,
    );
    expect(mockedRepository.listRegisteredParametersForConnectionTest).toHaveBeenCalledWith(
      'S0001',
      operatorAccess,
    );
    expect(result.data[0]?.values).toEqual({ 'NOx (ppm)': '8.5' });
  });

  it('returns empty connection test data when no one-minute row exists', async () => {
    mockedRepository.tableExists.mockResolvedValue(true);
    mockedRepository.latestRows.mockResolvedValue({
      tableName: 'S0001_data_1m',
      rows: [],
    });

    await expect(
      parameterValuesService.connectionTest({ stationId: 'S0001' }, operatorAccess),
    ).resolves.toMatchObject({
      data: [],
      meta: {
        stationId: 'S0001',
        interval: '1m',
        tableName: 'S0001_data_1m',
        count: 0,
        registeredParameters: ['CO2'],
      },
    });
  });

  it('uses the same approval scope for station access and registered parameters', async () => {
    const access = {
      actorUserId: 42,
      permission: 'cems_wpms_requests:approve' as const,
      scope: { scope: 'IN_PROVINCE' as const, province: 'ฉะเชิงเทรา' },
      regionalAccess: null,
    };
    mockedRepository.canAccessStationForConnectionReview.mockResolvedValueOnce(true);
    mockedRepository.listRegisteredParametersForConnectionReview.mockResolvedValueOnce([
      'NOx (ppm)',
    ]);
    mockedRepository.tableExists.mockResolvedValueOnce(true);
    mockedRepository.latestRows.mockResolvedValueOnce({
      tableName: 'S2007_data_1m',
      rows: [
        {
          cdate: '2026-10-20',
          ctime: '08:30:00',
          nox_value: '8.5',
          nox_units: 'ppm',
          nox_status: 'Normal',
          co_value: '9.1',
          co_units: 'ppm',
          co_status: 'Normal',
        },
      ],
    });

    const result = await parameterValuesService.connectionTest({ stationId: 'S2007' }, access);

    expect(mockedRepository.canAccessStationForConnectionReview).toHaveBeenCalledWith(
      'S2007',
      access,
    );
    expect(mockedRepository.connectionTestInterval).toHaveBeenCalledWith('S2007', access);
    expect(mockedRepository.listRegisteredParametersForConnectionReview).toHaveBeenCalledWith(
      'S2007',
      access,
    );
    expect(mockedRepository.canAccessStationForConnectionTest).not.toHaveBeenCalled();
    expect(mockedRepository.listRegisteredParametersForConnectionTest).not.toHaveBeenCalled();
    expect(mockedRepository.latestRows).toHaveBeenCalledWith(
      { stationId: 'S2007', interval: '1m' },
      10,
    );
    expect(result).toMatchObject({
      data: [
        {
          timestamp: '2026-10-20 08:30:00',
          values: { 'NOx (ppm)': '8.5' },
          statuses: { 'NOx (ppm)': 'Normal' },
        },
      ],
      meta: { stationId: 'S2007', interval: '1m', count: 1, registeredParameters: ['NOx (ppm)'] },
    });
    expect(result.data[0]?.values).not.toHaveProperty('CO (ppm)');
  });

  it('rejects an approval station outside scope without falling back to the legacy view path', async () => {
    mockedRepository.canAccessStationForConnectionReview.mockResolvedValueOnce(false);

    await expect(
      parameterValuesService.connectionTest(
        { stationId: 'S2007' },
        {
          actorUserId: 42,
          permission: 'cems_wpms_requests:approve',
          scope: { scope: 'IN_PROVINCE', province: 'ฉะเชิงเทรา' },
        },
      ),
    ).rejects.toMatchObject({ statusCode: 403 });

    expect(mockedRepository.canAccessStationForConnectionTest).not.toHaveBeenCalled();
    expect(mockedRepository.connectionTestInterval).not.toHaveBeenCalled();
    expect(mockedRepository.tableExists).not.toHaveBeenCalled();
    expect(mockedRepository.latestRows).not.toHaveBeenCalled();
    expect(mockedRepository.listRegisteredParametersForConnectionReview).not.toHaveBeenCalled();
  });

  it('rejects an operator station outside the existing factory access', async () => {
    mockedRepository.canAccessStationForConnectionTest.mockResolvedValueOnce(false);

    await expect(
      parameterValuesService.connectionTest({ stationId: 'S2007' }, operatorAccess),
    ).rejects.toMatchObject({ statusCode: 403 });

    expect(mockedRepository.canAccessStationForConnectionReview).not.toHaveBeenCalled();
    expect(mockedRepository.connectionTestInterval).not.toHaveBeenCalled();
    expect(mockedRepository.tableExists).not.toHaveBeenCalled();
    expect(mockedRepository.latestRows).not.toHaveBeenCalled();
  });

  it('returns only base columns when the station has no registered parameters', async () => {
    mockedRepository.listRegisteredParameters.mockResolvedValue([]);
    mockedRepository.tableExists.mockResolvedValue(true);
    mockedRepository.listRows.mockResolvedValue({
      tableName: 'S0001_data_real',
      rows: [
        {
          station_id: 'S0001',
          co2_value: '12.3',
          cdate: '2026-06-04',
          ctime: '10:00:00',
        },
      ],
    });

    const result = await parameterValuesService.list(
      {
        stationId: 'S0001',
        interval: 'real',
        startDate: '2026-06-04',
        endDate: '2026-06-04',
      },
      operatorAccess,
    );

    expect(result).toMatchObject({
      data: [
        {
          station_id: 'S0001',
          cdate: '2026-06-04',
          ctime: '10:00:00',
        },
      ],
      meta: {
        registeredParameters: [],
        returnedColumns: ['station_id', 'cdate', 'ctime'],
      },
    });
    expect(result.data[0]).not.toHaveProperty('co2_value');
  });

  it('lists available parameter tables', async () => {
    mockedRepository.listTables.mockResolvedValue([
      {
        schemaName: 'ingest',
        tableName: 'S0001_data_real',
        columnCount: 392,
        rowCount: 1,
      },
    ]);

    await expect(parameterValuesService.listTables(operatorAccess)).resolves.toEqual([
      {
        schemaName: 'ingest',
        tableName: 'S0001_data_real',
        columnCount: 392,
        rowCount: 1,
      },
    ]);
  });

  it('filters available parameter tables by accessible station ids', async () => {
    mockedRepository.listAccessibleStationIds.mockResolvedValue(['S0001']);
    mockedRepository.listTables.mockResolvedValue([
      {
        schemaName: 'ingest',
        tableName: 'S0001_data_real',
        columnCount: 392,
        rowCount: 1,
      },
      {
        schemaName: 'ingest',
        tableName: 'S0002_data_real',
        columnCount: 392,
        rowCount: 1,
      },
    ]);

    await expect(parameterValuesService.listTables(operatorAccess)).resolves.toEqual([
      {
        schemaName: 'ingest',
        tableName: 'S0001_data_real',
        columnCount: 392,
        rowCount: 1,
      },
    ]);
  });

  it.each(['DegC', 'C°', '°C', null])(
    'keeps hourly Celsius values with source unit %s',
    async (unit) => {
      mockedRepository.listRegisteredParameters.mockResolvedValue(['Temp. (C°)']);
      mockedRepository.tableExists.mockResolvedValue(true);
      mockHomeRows({
        tableName: 'S0844_data_60m',
        rows: [
          {
            cdate: '2026-11-11',
            ctime: '08:00:00',
            temp_value: '151.04167',
            temp_units: unit,
            temp_status: '1',
          },
        ],
      });
      const result = await parameterValuesService.measurementStatistics(
        { stationId: 'S0844', date: '2026-11-11' },
        operatorAccess,
      );
      const hour = result.data.measurementPoints[0]?.rows.find((row) => row.chartTime === '08:00');
      expect(hour?.values['Temp. (C°)']).toMatchObject({
        value: 151.04167,
        displayValue: '151.04',
      });
    },
  );

  it('builds daily measurement statistics for chart and table display', async () => {
    mockedRepository.listRegisteredParameters.mockResolvedValue(['CO (ppm)', 'NOx (ppm)']);
    mockedRepository.tableExists.mockResolvedValue(true);
    mockHomeRows({
      tableName: 'S0001_data_60m',
      rows: [
        {
          station_id: 'S0001',
          co_value: 0.08,
          co_units: 'ppm',
          co_status: 'Normal',
          nox_value: 192,
          nox_units: 'ppm',
          cdate: '2026-06-09',
          ctime: '01:00:00',
        },
        {
          station_id: 'S0001',
          co_value: null,
          nox_value: null,
          cdate: '2026-06-09',
          ctime: '02:00:00',
        },
        {
          station_id: 'S0001',
          co_value: 191,
          co_units: 'ppm',
          nox_value: 150,
          nox_units: 'ppm',
          cdate: '2026-06-09',
          ctime: '00:00:00',
        },
      ],
    });

    const result = await parameterValuesService.measurementStatistics(
      { stationId: 'S0001', date: '2026-06-09' },
      operatorAccess,
    );

    expect(mockedRepository.tableExists).toHaveBeenCalledWith('S0001_data_60m');
    expect(mockedRepository.listRows).toHaveBeenCalledWith({
      stationId: 'S0001',
      interval: '60m',
      startDate: '2026-01-01',
      endDate: '2026-06-09',
    });
    expect(result.data).toMatchObject({
      metadata: {
        date: '2026-06-09',
      },
      thresholds: [
        {
          parameterCode: 'CO',
          parameterLabel: 'CO (ppm)',
          unit: 'ppm',
          normalMax: 180,
          warningMax: 190,
        },
        {
          parameterCode: 'NOX',
          parameterLabel: 'NOx (ppm)',
          unit: 'ppm',
          normalMax: 180,
          warningMax: 190,
        },
      ],
      measurementPoints: [
        {
          pointCode: 'S0001',
          stationId: 'S0001',
          date: '2026-06-09',
          rows: expect.arrayContaining([
            expect.objectContaining({
              time: '00.00-00.59 น.',
              chartTime: '00:00',
              values: {
                'CO (ppm)': { value: 191, displayValue: '191.00', status: 'exceeded' },
                'NOx (ppm)': { value: 150, displayValue: '150.00', status: 'normal' },
              },
            }),
            expect.objectContaining({
              time: '02.00-02.59 น.',
              chartTime: '02:00',
              dataCompletenessPercent: 0,
              values: {
                'CO (ppm)': { value: null, displayValue: '-', status: 'insufficient' },
                'NOx (ppm)': { value: null, displayValue: '-', status: 'insufficient' },
              },
            }),
          ]),
        },
      ],
    });
    expect(result.data.measurementPoints[0]?.rows).toHaveLength(24);
    expect(result.meta).toMatchObject({
      stationId: 'S0001',
      interval: '60m',
      tableName: 'S0001_data_60m',
      count: 3,
      registeredParameters: ['CO (ppm)', 'NOx (ppm)'],
    });
  });

  it('uses POMS client status labels instead of numeric values in measurement statistics', async () => {
    mockedRepository.listRegisteredParameters.mockResolvedValue(['CO (ppm)', 'NOx (ppm)']);
    mockedRepository.tableExists.mockResolvedValue(true);
    mockHomeRows({
      tableName: 'S0001_data_60m',
      rows: [
        {
          station_id: 'S0001',
          co_value: 191,
          co_units: 'ppm',
          co_status: 6,
          nox_value: 150,
          nox_units: 'ppm',
          nox_status: 9,
          cdate: '2026-08-08',
          ctime: '03:00:00',
        },
      ],
    });

    const result = await parameterValuesService.measurementStatistics(
      { stationId: 'S0001', date: '2026-08-08' },
      operatorAccess,
    );
    const hour = result.data.measurementPoints[0]?.rows.find((row) => row.chartTime === '03:00');

    expect(hour?.values).toEqual({
      'CO (ppm)': { value: null, displayValue: 'Shut Down', status: 'invalid' },
      'NOx (ppm)': { value: null, displayValue: 'No Discharge', status: 'invalid' },
    });
  });

  it('returns one canonical Flow Rate label for equivalent registered Flow labels', async () => {
    mockedRepository.listRegisteredParameters.mockResolvedValue([
      'Flow (m3/hr)',
      'Flow Rate (m3/hr)',
      'Flow Rate (m³/hr)',
    ]);
    mockedRepository.tableExists.mockResolvedValue(true);
    mockHomeRows({
      tableName: 'SI107_data_60m',
      rows: [
        {
          station_id: 'SI107',
          flow_value: 80778.038394,
          flow_units: 'm3/hr',
          cdate: '2026-08-06',
          ctime: '00:00:00',
        },
      ],
    });

    const result = await parameterValuesService.measurementStatistics(
      { stationId: 'SI107', date: '2026-08-06' },
      operatorAccess,
    );

    const values = result.data.measurementPoints[0]?.rows[0]?.values;
    expect(values).toEqual({
      'Flow Rate (m3/hr)': {
        value: 80778.038394,
        displayValue: '80,778.04',
        status: 'exceeded',
      },
    });
    expect(result.data.thresholds).toHaveLength(1);
    expect(result.data.thresholds[0]).toMatchObject({
      parameterCode: 'FLOWRATE',
      parameterLabel: 'Flow Rate (m3/hr)',
      unit: 'm3/hr',
    });
    expect(result.meta.registeredParameters).toEqual(['Flow Rate (m3/hr)']);
  });

  it('keeps Flow labels with a distinct unit separate from Flow Rate', async () => {
    mockedRepository.listRegisteredParameters.mockResolvedValue(['Flow (l/s)']);
    mockedRepository.tableExists.mockResolvedValue(true);
    mockHomeRows({
      tableName: 'SI107_data_60m',
      rows: [
        {
          station_id: 'SI107',
          flow_value: 90,
          flow_units: 'l/s',
          cdate: '2026-08-06',
          ctime: '00:00:00',
        },
      ],
    });

    const result = await parameterValuesService.measurementStatistics(
      { stationId: 'SI107', date: '2026-08-06' },
      operatorAccess,
    );

    const values = result.data.measurementPoints[0]?.rows[0]?.values;
    expect(values).toEqual({
      'Flow (l/s)': {
        value: 90,
        displayValue: '90.00',
        status: 'normal',
      },
    });
    expect(result.meta.registeredParameters).toEqual(['Flow (l/s)']);
  });

  it('uses form criteria for measurement thresholds without copying them across units', async () => {
    mockedRepository.listRegisteredParameters.mockResolvedValue([
      'CO2 (%)',
      'CO2 (ppm)',
      'SO2 (ppm)',
    ]);
    mockedRepository.tableExists.mockResolvedValue(true);
    mockHomeRows({
      tableName: 'S0001_data_60m',
      rows: [
        {
          station_id: 'S0001',
          co2_value: 185,
          co2_units: 'ppm',
          so2_value: 55,
          so2_units: 'ppm',
          cdate: '2026-06-09',
          ctime: '00:00:00',
        },
      ],
    });

    const result = await parameterValuesService.measurementStatistics(
      { stationId: 'S0001', date: '2026-06-09' },
      operatorAccess,
      {
        parameterEvaluations: [
          {
            parameter: 'CO2 (%)',
            channelStatus: 'Normal',
            standardCriteria: {
              enabled: false,
              standardValue: '120',
              rows: [
                { level: 'normal', min: 0, max: 180 },
                { level: 'warning', min: 181, max: 190 },
                { level: 'critical', min: 191, max: null },
              ],
            },
          },
          {
            parameter: 'CO2 (ppm)',
            channelStatus: 'Normal',
            standardCriteria: {
              enabled: true,
              standardValue: null,
              rows: [],
            },
            eiaCriteria: {
              enabled: true,
              standardValue: null,
              rows: [],
            },
          },
          {
            parameter: 'SO2 (ppm)',
            channelStatus: 'Normal',
            standardCriteria: {
              enabled: true,
              standardValue: null,
              rows: [],
            },
            eiaCriteria: {
              enabled: false,
              standardValue: '50',
              rows: [
                { level: 'normal', min: 0, max: 50 },
                { level: 'warning', min: 51, max: 60 },
                { level: 'critical', min: 61, max: null },
              ],
            },
          },
        ],
      },
    );

    expect(result.data.thresholds).toEqual([
      {
        parameterCode: 'CO2',
        parameterLabel: 'CO2 (%)',
        unit: '%',
        normalMax: 180,
        warningMax: 190,
      },
      {
        parameterCode: 'CO2',
        parameterLabel: 'CO2 (ppm)',
        unit: 'ppm',
        normalMax: null,
        warningMax: null,
      },
      {
        parameterCode: 'SO2',
        parameterLabel: 'SO2 (ppm)',
        unit: 'ppm',
        normalMax: 50,
        warningMax: 60,
      },
    ]);
    expect(result.data.measurementPoints[0].rows[0].values['SO2 (ppm)']).toEqual({
      value: 55,
      displayValue: '55.00',
      status: 'warning',
    });
  });

  it('keys measurement statistic values by parameter label with units', async () => {
    mockedRepository.listRegisteredParameters.mockResolvedValue(['CO2 (%)', 'CO2 (ppm)']);
    mockedRepository.tableExists.mockResolvedValue(true);
    mockHomeRows({
      tableName: 'S0001_data_60m',
      rows: [
        {
          station_id: 'S0001',
          co2_value: 12.5,
          co2_units: '%',
          cdate: '2026-06-09',
          ctime: '00:00:00',
        },
      ],
    });

    const result = await parameterValuesService.measurementStatistics(
      { stationId: 'S0001', date: '2026-06-09' },
      operatorAccess,
      {
        parameterEvaluations: [
          { parameter: 'CO2 (%)', channelStatus: 'ปกติ', standardCriteria: null },
          { parameter: 'CO2 (ppm)', channelStatus: 'ปกติ', standardCriteria: null },
        ],
      },
    );

    const values = result.data.measurementPoints[0]?.rows[0]?.values;
    expect(values).toEqual({
      'CO2 (%)': { value: 12.5, displayValue: '12.50', status: 'normal' },
      'CO2 (ppm)': { value: null, displayValue: '-', status: 'insufficient' },
    });
    expect(values).not.toHaveProperty('CO2');
  });

  it('builds a month calendar with annual summary counts from hourly rows', async () => {
    mockedRepository.listRegisteredParameters.mockResolvedValue(['CO (ppm)', 'NOx (ppm)']);
    mockedRepository.tableExists.mockResolvedValue(true);
    mockHomeRows({
      tableName: 'S0001_data_60m',
      rows: [
        ...Array.from({ length: 20 }, (_, hour) => ({
          station_id: 'S0001',
          co_value: hour === 0 ? 191 : 100,
          co_status: 'Normal',
          nox_value: 100,
          nox_status: 'Normal',
          cdate: '2026-06-09',
          ctime: `${String(hour).padStart(2, '0')}:00:00`,
        })),
        ...Array.from({ length: 10 }, (_, hour) => ({
          station_id: 'S0001',
          co_value: 100,
          co_status: 'Normal',
          nox_value: 100,
          nox_status: 'Normal',
          cdate: '2026-06-10',
          ctime: `${String(hour).padStart(2, '0')}:00:00`,
        })),
      ],
    });

    const result = await parameterValuesService.calendarStatus(
      { stationId: 'S0001', month: '2026-06', endDate: '2026-06-10' },
      operatorAccess,
    );

    expect(mockedRepository.listRows).toHaveBeenCalledWith({
      stationId: 'S0001',
      interval: '60m',
      startDate: '2026-01-01',
      endDate: '2026-06-30',
    });
    expect(result.data.calendar.days.at(-1)?.date).toBe('2026-06-30');
    expect({ ...result.data.calendar, days: result.data.calendar.days.slice(0, 2) }).toMatchObject({
      year: 2026,
      month: 6,
      days: [
        {
          date: '2026-06-09',
          dataCompletenessPercent: 83.33,
          dataCompletenessStatus: 'highData',
          pollutionStatus: 'exceeded',
          display: {
            backgroundStatus: 'highData',
            borderStatus: 'exceeded',
          },
        },
        {
          date: '2026-06-10',
          dataCompletenessPercent: 41.67,
          dataCompletenessStatus: 'lowData',
          pollutionStatus: 'normal',
          display: {
            backgroundStatus: 'lowData',
            borderStatus: 'normal',
          },
        },
      ],
    });
    expect(result.data.monthlySummary).toMatchObject([
      {
        parameterCode: 'CO',
        parameterName: 'CO',
        unit: 'ppm',
        exceededDays: 1,
        lowDataDays: 1,
        todayDataCompletenessPercent: 41.67,
      },
      {
        parameterCode: 'NOX',
        parameterName: 'NOx',
        unit: 'ppm',
        exceededDays: 0,
        lowDataDays: 1,
        todayDataCompletenessPercent: 41.67,
      },
    ]);
  });

  it('calculates current Bangkok day completeness only through completed hourly buckets', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-08-10T03:25:00.000Z'));

    try {
      mockedRepository.listRegisteredParameters.mockResolvedValue(['CO (ppm)']);
      mockedRepository.tableExists.mockResolvedValue(true);
      mockHomeRows({
        tableName: 'S1125_data_60m',
        rows: [
          ...Array.from({ length: 11 }, (_, hour) => ({
            station_id: 'S1125',
            co_value: 100,
            co_status: 'Normal',
            cdate: '2026-08-09',
            ctime: `${String(hour).padStart(2, '0')}:00:00`,
          })),
          ...Array.from({ length: 11 }, (_, hour) => ({
            station_id: 'S1125',
            co_value: 100,
            co_status: 'Normal',
            cdate: '2026-08-10',
            ctime: `${String(hour).padStart(2, '0')}:00:00`,
          })),
          {
            station_id: 'S1125',
            co_value: 100,
            co_status: 'Normal',
            cdate: '2026-08-10',
            ctime: '23:00:00',
          },
        ],
      });
      const options = { parameterEvaluations: [{ parameter: 'CO (ppm)' }] };

      const calendar = await parameterValuesService.calendarStatus(
        { stationId: 'S1125', month: '2026-08', endDate: '2026-08-10' },
        operatorAccess,
        options,
      );

      expect(calendar.data.calendar.days).toMatchObject([
        {
          date: '2026-08-09',
          dataCompletenessPercent: 45.83,
          dataCompletenessStatus: 'lowData',
        },
        {
          date: '2026-08-10',
          dataCompletenessPercent: 100,
          dataCompletenessStatus: 'highData',
        },
      ]);
      expect(calendar.data.monthlySummary[0]).toMatchObject({
        lowDataDays: 1,
        todayDataCompletenessPercent: 100,
      });

      const details = await parameterValuesService.calendarStatusDetails(
        {
          stationId: 'S1125',
          year: '2026',
          endDate: '2026-08-10',
          summaryType: 'lowData',
          parameterCode: 'CO',
          unit: 'ppm',
        },
        operatorAccess,
        options,
      );

      expect(details.data.rows).toEqual([{ date: '2026-08-09', dataCompletenessPercent: 45.83 }]);
    } finally {
      jest.useRealTimers();
    }
  });

  it('excludes future-hour rows from explicit current-day completeness', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-08-10T03:25:00.000Z'));

    try {
      mockedRepository.listRegisteredParameters.mockResolvedValue(['CO (ppm)']);
      mockedRepository.tableExists.mockResolvedValue(true);
      mockHomeRows({
        tableName: 'S1125_data_60m',
        rows: [
          ...Array.from({ length: 11 }, (_, hour) => ({
            station_id: 'S1125',
            co_value: 100,
            co_status: 'Normal',
            co_data_completeness_percent: 100,
            cdate: '2026-08-10',
            ctime: `${String(hour).padStart(2, '0')}:00:00`,
          })),
          {
            station_id: 'S1125',
            co_value: 100,
            co_status: 'Normal',
            co_data_completeness_percent: 0,
            cdate: '2026-08-10',
            ctime: '23:00:00',
          },
        ],
      });

      const result = await parameterValuesService.calendarStatus(
        { stationId: 'S1125', month: '2026-08', endDate: '2026-08-10' },
        operatorAccess,
        { parameterEvaluations: [{ parameter: 'CO (ppm)' }] },
      );

      expect(result.data.calendar.days[0]).toMatchObject({
        date: '2026-08-10',
        dataCompletenessPercent: 100,
        dataCompletenessStatus: 'highData',
      });
    } finally {
      jest.useRealTimers();
    }
  });

  it('counts summary days across the requested year while keeping calendar days month-scoped', async () => {
    mockedRepository.listRegisteredParameters.mockResolvedValue(['CO (ppm)']);
    mockedRepository.tableExists.mockResolvedValue(true);
    mockHomeRows({
      tableName: 'S1125_data_60m',
      rows: [
        ...Array.from({ length: 20 }, (_, hour) => ({
          station_id: 'S1125',
          co_value: hour === 0 ? 191 : 100,
          co_status: 'Normal',
          cdate: '2024-08-09',
          ctime: `${String(hour).padStart(2, '0')}:00:00`,
        })),
        ...Array.from({ length: 10 }, (_, hour) => ({
          station_id: 'S1125',
          co_value: 100,
          co_status: 'Normal',
          cdate: '2024-08-10',
          ctime: `${String(hour).padStart(2, '0')}:00:00`,
        })),
        ...Array.from({ length: 20 }, (_, hour) => ({
          station_id: 'S1125',
          co_value: hour === 0 ? 191 : 100,
          co_status: 'Normal',
          cdate: '2025-01-09',
          ctime: `${String(hour).padStart(2, '0')}:00:00`,
        })),
        ...Array.from({ length: 10 }, (_, hour) => ({
          station_id: 'S1125',
          co_value: 100,
          co_status: 'Normal',
          cdate: '2025-01-10',
          ctime: `${String(hour).padStart(2, '0')}:00:00`,
        })),
        ...Array.from({ length: 20 }, (_, hour) => ({
          station_id: 'S1125',
          co_value: hour === 0 ? 191 : 100,
          co_status: 'Normal',
          cdate: '2025-08-09',
          ctime: `${String(hour).padStart(2, '0')}:00:00`,
        })),
        ...Array.from({ length: 10 }, (_, hour) => ({
          station_id: 'S1125',
          co_value: 100,
          co_status: 'Normal',
          cdate: '2025-08-10',
          ctime: `${String(hour).padStart(2, '0')}:00:00`,
        })),
        ...Array.from({ length: 20 }, (_, hour) => ({
          station_id: 'S1125',
          co_value: 100,
          co_status: 'Normal',
          cdate: '2025-12-11',
          ctime: `${String(hour).padStart(2, '0')}:00:00`,
        })),
        ...Array.from({ length: 20 }, (_, hour) => ({
          station_id: 'S1125',
          co_value: hour === 0 ? 191 : 100,
          co_status: 'Normal',
          cdate: '2026-08-11',
          ctime: `${String(hour).padStart(2, '0')}:00:00`,
        })),
      ],
    });

    const result = await parameterValuesService.calendarStatus(
      { stationId: 'S1125', month: '2025-08', endDate: '2025-08-10' },
      operatorAccess,
    );

    expect(mockedRepository.listRows).toHaveBeenCalledWith({
      stationId: 'S1125',
      interval: '60m',
      startDate: '2025-01-01',
      endDate: '2025-08-31',
    });
    expect(result.data.calendar.days).toHaveLength(31);
    expect(result.data.calendar.days.slice(8, 10).map((day) => day.date)).toEqual([
      '2025-08-09',
      '2025-08-10',
    ]);
    expect(result.data.monthlySummary).toMatchObject([
      {
        parameterCode: 'CO',
        parameterName: 'CO',
        unit: 'ppm',
        exceededDays: 2,
        lowDataDays: 1,
        todayDataCompletenessPercent: 41.67,
      },
    ]);
  });

  it('returns one annual row per affected day using only the first daily exceedance', async () => {
    mockedRepository.listRegisteredParameters.mockResolvedValue(['CO (ppm)']);
    mockedRepository.tableExists.mockResolvedValue(true);
    mockHomeRows({
      tableName: 'S1125_data_60m',
      rows: [
        ...Array.from({ length: 20 }, (_, hour) => ({
          station_id: 'S1125',
          co_value: hour === 5 ? 125 : 60,
          co_status: 'Normal',
          co_units: 'ppm',
          cdate: '2025-01-09',
          ctime: hour === 5 ? '05:30:00' : `${String(hour).padStart(2, '0')}:00:00`,
        })),
        {
          station_id: 'S1125',
          co_value: 130,
          co_status: 'Normal',
          co_units: 'ppm',
          cdate: '2025-01-09',
          ctime: '01:45:00',
        },
        {
          station_id: 'S1125',
          co_value: 110,
          co_status: 'Normal',
          co_units: 'ppm',
          cdate: '2025-01-09',
          ctime: '01:15:00',
        },
        {
          station_id: 'S1125',
          co_value: 140,
          co_status: 'Maintenance',
          co_units: 'ppm',
          cdate: '2025-01-09',
          ctime: '00:30:00',
        },
        ...Array.from({ length: 20 }, (_, hour) => ({
          station_id: 'S1125',
          co_value: hour === 2 ? 115 : 60,
          co_status: 'Normal',
          co_units: 'ppm',
          cdate: '2025-08-09',
          ctime: `${String(hour).padStart(2, '0')}:00:00`,
        })),
        ...Array.from({ length: 10 }, (_, hour) => ({
          station_id: 'S1125',
          co_value: 60,
          co_status: 'Normal',
          co_units: 'ppm',
          cdate: '2025-12-10',
          ctime: `${String(hour).padStart(2, '0')}:00:00`,
        })),
        {
          station_id: 'S1125',
          co_value: 150,
          co_status: 'Normal',
          co_units: 'ppm',
          cdate: '2024-08-09',
          ctime: '01:00:00',
        },
        {
          station_id: 'S1125',
          co_value: 60,
          co_status: 'Normal',
          co_units: 'ppm',
          cdate: '2026-01-01',
          ctime: '00:00:00',
        },
      ],
    });
    const options = {
      parameterEvaluations: [
        {
          parameter: 'CO (ppm)',
          standardCriteria: {
            enabled: true,
            standardValue: 100,
            rows: [
              { level: 'normal', min: 0, max: 79.99 },
              { level: 'warning', min: 80, max: 99.99 },
              { level: 'critical', min: 100, max: null },
            ],
          },
        },
      ],
    };

    const exceeded = await parameterValuesService.calendarStatusDetails(
      {
        stationId: 'S1125',
        year: '2025',
        endDate: '2025-12-10',
        summaryType: 'exceeded',
        parameterCode: 'CO',
        unit: 'ppm',
      },
      operatorAccess,
      options,
    );

    expect(mockedRepository.listRows).toHaveBeenCalledWith({
      stationId: 'S1125',
      interval: '60m',
      startDate: '2025-01-01',
      endDate: '2025-12-10',
    });
    expect(exceeded.data).toMatchObject({
      metadata: {
        year: 2025,
        summaryType: 'exceeded',
      },
      parameter: {
        parameterCode: 'CO',
        parameterName: 'CO',
        parameterLabel: 'CO (ppm)',
        unit: 'ppm',
        exceededStandard: {
          value: 100,
          displayValue: '100.00',
          operator: '>=',
        },
      },
      summary: {
        affectedDays: 2,
      },
      rows: [
        {
          date: '2025-01-09',
          time: '01:15:00',
          displayTime: '01.00-01.59 น.',
          value: 110,
          displayValue: '110.00',
          standardValue: 100,
          displayStandardValue: '100.00',
          exceededBy: 10,
          displayExceededBy: '10.00',
        },
        {
          date: '2025-08-09',
          time: '02:00:00',
          displayTime: '02.00-02.59 น.',
          value: 115,
        },
      ],
    });
    expect(exceeded.data.rows).toHaveLength(2);

    const lowData = await parameterValuesService.calendarStatusDetails(
      {
        stationId: 'S1125',
        year: '2025',
        endDate: '2025-12-10',
        summaryType: 'lowData',
        parameterCode: 'CO',
        unit: 'ppm',
      },
      operatorAccess,
      options,
    );

    expect(lowData.data).toMatchObject({
      metadata: {
        year: 2025,
        summaryType: 'lowData',
      },
      summary: {
        affectedDays: 123,
      },
    });
    expect(lowData.data.rows.slice(-1)).toEqual([
      {
        date: '2025-12-10',
        dataCompletenessPercent: 41.67,
      },
    ]);
    expect(lowData.data.rows[0]).not.toHaveProperty('time');
    expect(lowData.meta).toMatchObject({ year: '2025' });
  });

  it('returns at most one low-data row per calendar day across a non-leap year', async () => {
    mockedRepository.listRegisteredParameters.mockResolvedValue(['CO (ppm)']);
    mockedRepository.tableExists.mockResolvedValue(true);
    mockHomeRows({
      tableName: 'S1125_data_60m',
      rows: Array.from({ length: 365 }, (_, offset) => ({
        station_id: 'S1125',
        co_value: 60,
        co_status: 'Normal',
        co_units: 'ppm',
        cdate: new Date(Date.UTC(2025, 0, offset + 1)).toISOString().slice(0, 10),
        ctime: '00:00:00',
      })),
    });

    const result = await parameterValuesService.calendarStatusDetails(
      {
        stationId: 'S1125',
        year: '2025',
        summaryType: 'lowData',
        parameterCode: 'CO',
        unit: 'ppm',
      },
      operatorAccess,
    );

    expect(result.data.rows).toHaveLength(365);
    expect(result.data.rows[0]).toEqual({
      date: '2025-01-01',
      dataCompletenessPercent: 4.17,
    });
    expect(result.data.rows.at(-1)).toEqual({
      date: '2025-12-31',
      dataCompletenessPercent: 4.17,
    });
  });

  it('rejects an unknown calendar summary drill-down parameter', async () => {
    mockedRepository.listRegisteredParameters.mockResolvedValue(['CO (ppm)']);
    mockedRepository.tableExists.mockResolvedValue(true);
    mockHomeRows({
      tableName: 'S1125_data_60m',
      rows: [],
    });

    await expect(
      parameterValuesService.calendarStatusDetails(
        {
          stationId: 'S1125',
          year: '2025',
          summaryType: 'exceeded',
          parameterCode: 'SO2',
          unit: 'ppm',
        },
        operatorAccess,
      ),
    ).rejects.toMatchObject({
      statusCode: 404,
      code: 'NOT_FOUND',
    });
  });

  it('requires a unit when a calendar summary parameter code has multiple units', async () => {
    mockedRepository.listRegisteredParameters.mockResolvedValue(['CO2 (%)', 'CO2 (ppm)']);
    mockedRepository.tableExists.mockResolvedValue(true);
    mockHomeRows({
      tableName: 'S1125_data_60m',
      rows: [],
    });

    await expect(
      parameterValuesService.calendarStatusDetails(
        {
          stationId: 'S1125',
          year: '2025',
          summaryType: 'exceeded',
          parameterCode: 'CO2',
        },
        operatorAccess,
      ),
    ).rejects.toMatchObject({
      statusCode: 400,
      code: 'BAD_REQUEST',
    });
  });

  it('does not include another parameter low-data day in a complete parameter drill-down', async () => {
    mockedRepository.listRegisteredParameters.mockResolvedValue(['CO (ppm)', 'NOx (ppm)']);
    mockedRepository.tableExists.mockResolvedValue(true);
    mockHomeRows({
      tableName: 'S1125_data_60m',
      rows: Array.from({ length: 24 }, (_, hour) => ({
        station_id: 'S1125',
        co_value: 60,
        co_status: 'Normal',
        co_units: 'ppm',
        nox_value: hour < 10 ? 40 : null,
        nox_status: 'Normal',
        nox_units: 'ppm',
        cdate: '2025-08-10',
        ctime: `${String(hour).padStart(2, '0')}:00:00`,
      })),
    });

    const result = await parameterValuesService.calendarStatusDetails(
      {
        stationId: 'S1125',
        year: '2025',
        endDate: '2025-08-10',
        summaryType: 'lowData',
        parameterCode: 'CO',
        unit: 'ppm',
      },
      operatorAccess,
      {
        parameterEvaluations: [{ parameter: 'CO (ppm)' }, { parameter: 'NOx (ppm)' }],
      },
    );

    expect(result.data.summary).toEqual({ affectedDays: 0 });
    expect(result.data.rows).toEqual([]);
  });

  it('can evaluate connected-point calendar status from per-parameter completeness and criteria min thresholds', async () => {
    mockedRepository.listRegisteredParameters.mockResolvedValue(['CO (ppm)', 'NOx (ppm)']);
    mockedRepository.tableExists.mockResolvedValue(true);
    mockHomeRows({
      tableName: 'S0001_data_60m',
      rows: [
        ...Array.from({ length: 24 }, (_, hour) => ({
          station_id: 'S0001',
          co_value: hour === 0 ? 690 : 60,
          co_status: 'Normal',
          nox_value: 40,
          nox_status: 'Normal',
          cdate: '2026-06-09',
          ctime: `${String(hour).padStart(2, '0')}:00:00`,
        })),
        ...Array.from({ length: 24 }, (_, hour) => ({
          station_id: 'S0001',
          co_value: hour === 0 ? 552 : 60,
          co_status: 'Normal',
          nox_value: 40,
          nox_status: 'Normal',
          cdate: '2026-06-10',
          ctime: `${String(hour).padStart(2, '0')}:00:00`,
        })),
        ...Array.from({ length: 24 }, (_, hour) => ({
          station_id: 'S0001',
          co_value: 60,
          co_status: 'Normal',
          nox_value: hour < 18 ? 40 : null,
          nox_status: 'Normal',
          cdate: '2026-06-11',
          ctime: `${String(hour).padStart(2, '0')}:00:00`,
        })),
      ],
    });

    const result = await parameterValuesService.calendarStatus(
      { stationId: 'S0001', month: '2026-06', endDate: '2026-06-11' },
      operatorAccess,
      {
        parameterEvaluations: [
          {
            parameter: 'CO (ppm)',
            channelStatus: 'Normal',
            standardCriteria: {
              enabled: false,
              standardValue: null,
              rows: [
                { level: 'normal', min: 0, max: null },
                { level: 'warning', min: 552, max: null },
                { level: 'critical', min: 690, max: null },
              ],
            },
          },
          {
            parameter: 'NOx (ppm)',
            channelStatus: 'Normal',
            standardCriteria: {
              enabled: false,
              standardValue: null,
              rows: [
                { level: 'normal', min: 0, max: null },
                { level: 'warning', min: 100, max: null },
                { level: 'critical', min: 200, max: null },
              ],
            },
          },
        ],
      },
    );

    expect(result.data.calendar.days.at(-1)?.date).toBe('2026-06-30');
    expect(result.data.calendar.days.slice(0, 3)).toMatchObject([
      {
        date: '2026-06-09',
        dataCompletenessPercent: 100,
        dataCompletenessStatus: 'highData',
        pollutionStatus: 'exceeded',
        display: {
          backgroundStatus: 'highData',
          borderStatus: 'exceeded',
        },
      },
      {
        date: '2026-06-10',
        dataCompletenessPercent: 100,
        dataCompletenessStatus: 'highData',
        pollutionStatus: 'warning',
        display: {
          backgroundStatus: 'highData',
          borderStatus: 'warning',
        },
      },
      {
        date: '2026-06-11',
        dataCompletenessPercent: 87.5,
        dataCompletenessStatus: 'highData',
        pollutionStatus: 'normal',
        display: {
          backgroundStatus: 'highData',
          borderStatus: 'normal',
        },
      },
    ]);
  });

  it('keeps low-data completeness independent from Normal-source exceeded status', async () => {
    mockedRepository.listRegisteredParameters.mockResolvedValue(['CO (ppm)']);
    mockedRepository.tableExists.mockResolvedValue(true);
    const submittedHours = [12, ...Array.from({ length: 10 }, (_, index) => index + 14)];
    mockHomeRows({
      tableName: 'S0001_data_60m',
      rows: submittedHours.map((hour, index) => ({
        station_id: 'S0001',
        co_value: index === 0 ? 2078.41 : 100,
        co_status: 'Normal',
        co_units: 'ppm',
        cdate: '2026-08-05',
        ctime: `${String(hour).padStart(2, '0')}:00:00`,
      })),
    });
    const options = {
      parameterEvaluations: [
        {
          parameter: 'CO (ppm)',
          channelStatus: 'Normal',
          standardCriteria: {
            enabled: false,
            standardValue: null,
            rows: [
              { level: 'normal', min: 0, max: 180 },
              { level: 'warning', min: 181, max: 190 },
              { level: 'critical', min: 191, max: null },
            ],
          },
        },
      ],
    };

    const calendar = await parameterValuesService.calendarStatus(
      { stationId: 'S0001', month: '2026-08', endDate: '2026-08-05' },
      operatorAccess,
      options,
    );

    expect(calendar.data.metadata.valueDefinitions).toMatchObject({
      summaryPeriod:
        'calendar.days แสดงเดือนที่ขอถึง calendarEndDate ซึ่งเป็นวันนี้หรือวันสิ้นเดือนที่ถึงก่อน ไม่ตัดตามวันที่เลือก; exceededDays นับวันไม่ซ้ำตั้งแต่ 1 มกราคมถึง endDate ส่วน lowDataDays นับช่วงต่ำกว่า 80% ต่อเนื่องย้อนจาก endDate จนถึงวันเริ่มใช้งาน รวมข้ามปี; lowDataDays นับเฉพาะวันที่จบแล้วตาม Asia/Bangkok เมื่อ endDate เป็นวันนี้เริ่มย้อนจากเมื่อวาน โดยไม่นำเปอร์เซ็นต์วันนี้มาตัดช่วงต่อเนื่อง; วันที่ไม่เหลือชั่วโมงที่ต้องส่งหลังหัก Shut Down ไม่เป็น lowData และหยุดช่วงต่อเนื่อง',
      dataCompletenessStatus: {
        lowData: 'ส่งข้อมูลน้อยกว่า 80% ใช้พื้นหลังสีเทาโดยไม่บังคับสถานะเส้นขอบ',
        highData: 'ส่งข้อมูลมากกว่าหรือเท่ากับ 80% ใช้พื้นหลังสีฟ้า',
      },
      pollutionStatus: {
        normal:
          'ข้อมูลที่ source status เป็น Normal, Ok หรือ code 1 อยู่ในเกณฑ์ปกติ ใช้เส้นขอบสีเขียว',
        warning:
          'ข้อมูลที่ source status เป็น Normal, Ok หรือ code 1 อยู่ในเกณฑ์เฝ้าระวัง ใช้เส้นขอบสีส้ม',
        exceeded: 'ข้อมูลที่ source status เป็น Normal, Ok หรือ code 1 เกินมาตรฐาน ใช้เส้นขอบสีแดง',
        insufficient:
          'ไม่มีค่าจาก source status Normal, Ok หรือ code 1 ที่ใช้ประเมินได้ หรือมีเฉพาะค่าราย row ที่ความครบถ้วนต่ำกว่า 80%',
      },
    });
    expect(calendar.data.calendar.days.at(-1)?.date).toBe('2026-08-31');
    expect(calendar.data.calendar.days.slice(0, 1)).toMatchObject([
      {
        date: '2026-08-05',
        dataCompletenessPercent: 45.83,
        dataCompletenessStatus: 'lowData',
        pollutionStatus: 'exceeded',
        display: {
          backgroundStatus: 'lowData',
          borderStatus: 'exceeded',
        },
      },
    ]);
    expect(calendar.data.monthlySummary).toMatchObject([
      {
        parameterCode: 'CO',
        parameterName: 'CO',
        unit: 'ppm',
        exceededDays: 1,
        lowDataDays: 1,
        todayDataCompletenessPercent: 45.83,
      },
    ]);

    const details = await parameterValuesService.calendarStatusDetails(
      {
        stationId: 'S0001',
        year: '2026',
        endDate: '2026-08-05',
        summaryType: 'exceeded',
        parameterCode: 'CO',
        unit: 'ppm',
      },
      operatorAccess,
      options,
    );

    expect(details.data.metadata.valueDefinitions).toMatchObject({
      summaryType: {
        exceeded:
          'คืนหนึ่งแถวต่อวันที่เกินมาตรฐาน โดยเลือกข้อมูล source status Normal, Ok หรือ code 1 รายการแรกที่เกินตามเวลา รวมวันที่มีความครบถ้วนรายวันต่ำกว่า 80%',
        lowData:
          'คืนหนึ่งแถวต่อวันในช่วงข้อมูลต่ำกว่า 80% ต่อเนื่องล่าสุดของพารามิเตอร์ เฉพาะวันที่จบแล้วตาม Asia/Bangkok ย้อนจาก endDate หรือเมื่อวานเมื่อ endDate เป็นวันนี้ โดยไม่คืนเวลา; ทุกวันนับเฉพาะส่งตรงเวลาและหารด้วย 24 ชั่วโมง ไม่นำเปอร์เซ็นต์วันนี้มาตัดช่วงต่อเนื่อง',
      },
      rows: 'เรียงวันที่จากเก่าไปใหม่ หนึ่งแถวต่อวัน; exceeded จำกัดปีที่ขอถึง endDate ส่วน lowData ต่อเนื่องข้ามปีได้',
      displayTime: 'ช่วงชั่วโมงของค่าที่เกินมาตรฐานรายการแรก เช่น 01.00-01.59 น.',
      value: 'ค่าตรวจวัด source status Normal, Ok หรือ code 1 รายการแรกของวันที่เกินมาตรฐาน',
      dataCompletenessPercent: 'ร้อยละความครบถ้วนรายวันที่ใช้ตัดสิน lowData',
    });
    expect(details.data.summary).toEqual({ affectedDays: 1 });
    expect(details.data.rows).toEqual([
      {
        date: '2026-08-05',
        time: '12:00:00',
        displayTime: '12.00-12.59 น.',
        value: 2078.41,
        displayValue: '2,078.41',
        standardValue: 191,
        displayStandardValue: '191.00',
        exceededBy: 1887.41,
        displayExceededBy: '1,887.41',
      },
    ]);

    const lowDataDetails = await parameterValuesService.calendarStatusDetails(
      {
        stationId: 'S0001',
        year: '2026',
        endDate: '2026-08-05',
        summaryType: 'lowData',
        parameterCode: 'CO',
        unit: 'ppm',
      },
      operatorAccess,
      options,
    );

    expect(lowDataDetails.data.summary).toEqual({ affectedDays: 1 });
    expect(lowDataDetails.data.rows).toEqual([
      {
        date: '2026-08-05',
        dataCompletenessPercent: 45.83,
      },
    ]);
  });

  it('does not evaluate rows whose explicit parameter completeness is below 80%', async () => {
    mockedRepository.listRegisteredParameters.mockResolvedValue(['CO (ppm)']);
    mockedRepository.tableExists.mockResolvedValue(true);
    mockHomeRows({
      tableName: 'S0001_data_60m',
      rows: Array.from({ length: 20 }, (_, hour) => ({
        station_id: 'S0001',
        co_value: hour === 0 ? 2078.41 : 100,
        co_status: 'Normal',
        co_units: 'ppm',
        co_data_completeness_percent: 50,
        cdate: '2026-08-05',
        ctime: `${String(hour).padStart(2, '0')}:00:00`,
      })),
    });
    const options = {
      parameterEvaluations: [
        {
          parameter: 'CO (ppm)',
          channelStatus: 'Normal',
          standardCriteria: {
            enabled: false,
            standardValue: null,
            rows: [
              { level: 'normal', min: 0, max: 180 },
              { level: 'warning', min: 181, max: 190 },
              { level: 'critical', min: 191, max: null },
            ],
          },
        },
      ],
    };

    const calendar = await parameterValuesService.calendarStatus(
      { stationId: 'S0001', month: '2026-08', endDate: '2026-08-05' },
      operatorAccess,
      options,
    );

    expect(calendar.data.calendar.days.at(-1)?.date).toBe('2026-08-31');
    expect(calendar.data.calendar.days.slice(0, 1)).toMatchObject([
      {
        date: '2026-08-05',
        dataCompletenessPercent: 83.33,
        dataCompletenessStatus: 'highData',
        pollutionStatus: 'insufficient',
        display: {
          backgroundStatus: 'highData',
          borderStatus: 'insufficient',
        },
      },
    ]);
    expect(calendar.data.monthlySummary).toMatchObject([
      {
        parameterCode: 'CO',
        parameterName: 'CO',
        unit: 'ppm',
        exceededDays: 0,
        lowDataDays: 0,
        todayDataCompletenessPercent: 83.33,
      },
    ]);

    const details = await parameterValuesService.calendarStatusDetails(
      {
        stationId: 'S0001',
        year: '2026',
        endDate: '2026-08-05',
        summaryType: 'exceeded',
        parameterCode: 'CO',
        unit: 'ppm',
      },
      operatorAccess,
      options,
    );

    expect(details.data.summary).toEqual({ affectedDays: 0 });
    expect(details.data.rows).toEqual([]);
  });

  it('uses only Normal, Ok, and code 1 source statuses for calendar pollution and annual exceeded-day counts', async () => {
    mockedRepository.listRegisteredParameters.mockResolvedValue(['CO (ppm)']);
    mockedRepository.tableExists.mockResolvedValue(true);
    mockHomeRows({
      tableName: 'S1125_data_60m',
      rows: [
        ...Array.from({ length: 24 }, (_, hour) => ({
          station_id: 'S1125',
          co_value: hour === 0 ? 210 : 60,
          co_status: hour === 0 ? 'Calibration' : 'Normal',
          co_units: 'ppm',
          cdate: '2026-01-09',
          ctime: `${String(hour).padStart(2, '0')}:00:00`,
        })),
        ...Array.from({ length: 24 }, (_, hour) => ({
          station_id: 'S1125',
          co_value: hour === 0 ? 220 : 60,
          co_status: hour === 0 ? 'Maintenance' : 'Normal',
          co_units: 'ppm',
          cdate: '2026-08-09',
          ctime: `${String(hour).padStart(2, '0')}:00:00`,
        })),
        ...Array.from({ length: 24 }, (_, hour) => ({
          station_id: 'S1125',
          co_value: hour === 0 ? 230 : 60,
          co_status: 'Normal',
          co_units: 'ppm',
          cdate: '2026-08-10',
          ctime: `${String(hour).padStart(2, '0')}:00:00`,
        })),
        ...Array.from({ length: 24 }, (_, hour) => ({
          station_id: 'S1125',
          co_value: hour === 0 ? 240 : 60,
          co_status: 'Ok',
          co_units: 'ppm',
          cdate: '2026-08-11',
          ctime: `${String(hour).padStart(2, '0')}:00:00`,
        })),
        ...Array.from({ length: 24 }, (_, hour) => ({
          station_id: 'S1125',
          co_value: hour === 0 ? 250 : 60,
          co_status: 1,
          co_units: 'ppm',
          cdate: '2026-08-12',
          ctime: `${String(hour).padStart(2, '0')}:00:00`,
        })),
      ],
    });

    const result = await parameterValuesService.calendarStatus(
      { stationId: 'S1125', month: '2026-08', endDate: '2026-08-12' },
      operatorAccess,
      {
        parameterEvaluations: [
          {
            parameter: 'CO (ppm)',
            channelStatus: 'Normal',
            standardCriteria: {
              enabled: false,
              standardValue: null,
              rows: [
                { level: 'normal', min: 0, max: null },
                { level: 'warning', min: 180, max: null },
                { level: 'critical', min: 200, max: null },
              ],
            },
          },
        ],
      },
    );

    expect(result.data.calendar.days.at(-1)?.date).toBe('2026-08-31');
    expect(
      result.data.calendar.days.filter(
        (day) => day.date >= '2026-08-09' && day.date <= '2026-08-12',
      ),
    ).toMatchObject([
      {
        date: '2026-08-09',
        pollutionStatus: 'normal',
        display: { borderStatus: 'normal' },
      },
      {
        date: '2026-08-10',
        pollutionStatus: 'exceeded',
        display: { borderStatus: 'exceeded' },
      },
      {
        date: '2026-08-11',
        pollutionStatus: 'exceeded',
        display: { borderStatus: 'exceeded' },
      },
      {
        date: '2026-08-12',
        pollutionStatus: 'exceeded',
        display: { borderStatus: 'exceeded' },
      },
    ]);
    expect(result.data.monthlySummary).toMatchObject([
      {
        parameterCode: 'CO',
        parameterName: 'CO',
        unit: 'ppm',
        exceededDays: 3,
        lowDataDays: 0,
        todayDataCompletenessPercent: 100,
      },
    ]);
  });

  it('does not treat pass-like or unknown source statuses as Normal for calendar exceedances', async () => {
    mockedRepository.listRegisteredParameters.mockResolvedValue(['CO (ppm)']);
    mockedRepository.tableExists.mockResolvedValue(true);
    mockHomeRows({
      tableName: 'S1125_data_60m',
      rows: [
        ...Array.from({ length: 24 }, (_, hour) => ({
          station_id: 'S1125',
          co_value: hour === 0 ? 230 : 60,
          co_status: hour === 0 ? 'pass' : 'Maintenance',
          co_units: 'ppm',
          cdate: '2026-08-09',
          ctime: `${String(hour).padStart(2, '0')}:00:00`,
        })),
        ...Array.from({ length: 24 }, (_, hour) => ({
          station_id: 'S1125',
          co_value: hour === 0 ? 240 : 60,
          co_status: hour === 0 ? 'UNKNOWN_OK' : 'Defective',
          co_units: 'ppm',
          cdate: '2026-08-10',
          ctime: `${String(hour).padStart(2, '0')}:00:00`,
        })),
      ],
    });

    const result = await parameterValuesService.calendarStatus(
      { stationId: 'S1125', month: '2026-08', endDate: '2026-08-10' },
      operatorAccess,
      {
        parameterEvaluations: [
          {
            parameter: 'CO (ppm)',
            channelStatus: 'Normal',
            standardCriteria: {
              enabled: false,
              standardValue: null,
              rows: [
                { level: 'normal', min: 0, max: null },
                { level: 'warning', min: 180, max: null },
                { level: 'critical', min: 200, max: null },
              ],
            },
          },
        ],
      },
    );

    expect(result.data.calendar.days.at(-1)?.date).toBe('2026-08-31');
    expect(result.data.calendar.days.slice(0, 2)).toMatchObject([
      {
        date: '2026-08-09',
        pollutionStatus: 'insufficient',
        display: { borderStatus: 'insufficient' },
      },
      {
        date: '2026-08-10',
        pollutionStatus: 'insufficient',
        display: { borderStatus: 'insufficient' },
      },
    ]);
    expect(result.data.monthlySummary).toMatchObject([
      {
        parameterCode: 'CO',
        parameterName: 'CO',
        unit: 'ppm',
        exceededDays: 0,
        lowDataDays: 2,
        todayDataCompletenessPercent: 0,
      },
    ]);
  });

  it('does not mark calendar pollution status insufficient for localized normal channel statuses', async () => {
    mockedRepository.listRegisteredParameters.mockResolvedValue(['CO (ppm)']);
    mockedRepository.tableExists.mockResolvedValue(true);
    mockHomeRows({
      tableName: 'S0001_data_60m',
      rows: Array.from({ length: 24 }, (_, hour) => ({
        station_id: 'S0001',
        co_value: hour === 0 ? 110 : 60,
        co_status: 'Normal',
        co_units: 'ppm',
        cdate: '2026-06-09',
        ctime: `${String(hour).padStart(2, '0')}:00:00`,
      })),
    });

    const result = await parameterValuesService.calendarStatus(
      { stationId: 'S0001', month: '2026-06', endDate: '2026-06-09' },
      operatorAccess,
      {
        parameterEvaluations: [
          {
            parameter: 'CO (ppm)',
            channelStatus: 'ปกติ',
            standardCriteria: {
              enabled: false,
              standardValue: null,
              rows: [
                { level: 'normal', min: 0, max: null },
                { level: 'warning', min: 80, max: null },
                { level: 'critical', min: 100, max: null },
              ],
            },
          },
        ],
      },
    );

    expect(result.data.calendar.days[0]).toMatchObject({
      dataCompletenessPercent: 100,
      dataCompletenessStatus: 'highData',
      pollutionStatus: 'exceeded',
      display: {
        backgroundStatus: 'highData',
        borderStatus: 'exceeded',
      },
    });
  });

  it('keeps high-data calendar pollution based on criteria when a device channel is non-normal', async () => {
    mockedRepository.listRegisteredParameters.mockResolvedValue(['CO (ppm)', 'NOx (ppm)']);
    mockedRepository.tableExists.mockResolvedValue(true);
    mockHomeRows({
      tableName: 'S0001_data_60m',
      rows: Array.from({ length: 24 }, (_, hour) => ({
        station_id: 'S0001',
        co_value: 50,
        co_status: 'Normal',
        nox_value: 40,
        nox_status: 'Normal',
        cdate: '2026-06-09',
        ctime: `${String(hour).padStart(2, '0')}:00:00`,
      })),
    });

    const result = await parameterValuesService.calendarStatus(
      { stationId: 'S0001', month: '2026-06', endDate: '2026-06-09' },
      operatorAccess,
      {
        parameterEvaluations: [
          {
            parameter: 'CO (ppm)',
            channelStatus: 'Maintenance',
            standardCriteria: {
              enabled: false,
              standardValue: null,
              rows: [
                { level: 'normal', min: 0, max: null },
                { level: 'warning', min: 80, max: null },
                { level: 'critical', min: 100, max: null },
              ],
            },
          },
          {
            parameter: 'NOx (ppm)',
            channelStatus: 'Normal',
            standardCriteria: null,
          },
        ],
      },
    );

    expect(result.data.calendar.days[0]).toMatchObject({
      dataCompletenessStatus: 'highData',
      pollutionStatus: 'normal',
    });
  });
});

function mockHomeRows(result: { tableName: string; rows: Record<string, unknown>[] }): void {
  mockedRepository.listRows.mockResolvedValue({
    ...result,
    rows: result.rows.map((row) => ({ udate: row.cdate, utime: row.ctime, ...row })),
  });
}
