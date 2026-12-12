import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

jest.mock('../../src/modules/parameter-values/parameter-values.repository', () => ({
  parameterValuesRepository: {
    canAccessStation: jest.fn(),
    earliestMeasurementDate: jest.fn(),
    homeHourlyTableFormat: jest.fn(),
    homeHourlyTableFormats: jest.fn(),
    latestRowsForNativeHomeHour: jest.fn(),
    latestRowsForNativeHomeHours: jest.fn(),
    listAccessibleStationParameters: jest.fn(),
    listAccessibleStationParametersForHome: jest.fn(),
    listRegisteredParameters: jest.fn(),
    listRows: jest.fn(),
    latestRowsAtOrBeforeHour: jest.fn(),
    tableExists: jest.fn(),
    tableName: jest.fn((stationId: string, interval: string) => `${stationId}_data_${interval}`),
  },
}));

import { parameterValuesRepository } from '../../src/modules/parameter-values/parameter-values.repository';
import {
  evaluateHomeMeasurementRow,
  evaluateHomeMeasurementRows,
  homeMeasurementReceiptStatus,
  parameterValuesService,
} from '../../src/modules/parameter-values/parameter-values.service';

const repository = jest.mocked(parameterValuesRepository);
const access = { actorUserId: 42, scope: 'OWN_FACTORY' };
const criteria = {
  rows: [
    { level: 'normal', min: 0, max: 79.99 },
    { level: 'warning', min: 80, max: 99.99 },
    { level: 'critical', min: 100, max: null },
  ],
};
const options = {
  parameterEvaluations: [{ parameter: 'CO (ppm)', standardCriteria: criteria }],
};

function hourRow(hour: number, value = 50): Record<string, unknown> {
  return {
    station_id: 'S1125',
    cdate: '2026-09-23',
    ctime: `${String(hour).padStart(2, '0')}:00:00`,
    udate: '2026-09-23',
    utime: `${String(hour).padStart(2, '0')}:59:00`,
    co_value: value,
    co_status: 'Normal',
  };
}

describe('home handoff measurement calculations', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-09-23T03:30:00.000Z'));
    repository.canAccessStation.mockResolvedValue(true);
    repository.tableExists.mockResolvedValue(true);
    repository.homeHourlyTableFormat.mockResolvedValue('legacy');
    repository.earliestMeasurementDate.mockResolvedValue(null);
    repository.listAccessibleStationParameters.mockResolvedValue(['CO (ppm)']);
    repository.listRegisteredParameters.mockResolvedValue(['CO (ppm)']);
    repository.latestRowsAtOrBeforeHour.mockResolvedValue({
      tableName: 'S1125_data_60m',
      rows: [],
    });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('reads dedicated HCl hourly columns in popup, statistics and calendar', async () => {
    repository.listRegisteredParameters.mockResolvedValue(['HCl (ppm)']);
    const row = {
      ...hourRow(9),
      hcl_value: null,
      hcl_status: null,
      hcl_units: null,
      hcl_ppm_value: '0.13593',
      hcl_ppm_status: '1',
      hcl_ppm_units: null,
    };
    repository.listRows.mockResolvedValue({ tableName: 'S1125_data_60m', rows: [row] });
    const evaluation = {
      parameterEvaluations: [{ parameter: 'HCl (ppm)', standardCriteria: criteria }],
    };
    expect(evaluateHomeMeasurementRow(row, ['HCl (ppm)'], evaluation)['HCl (ppm)']).toMatchObject({
      value: 0.13593,
      status: 'normal',
    });
    const statistics = await parameterValuesService.measurementStatistics(
      { stationId: 'S1125', date: '2026-09-23' },
      access,
      evaluation,
    );
    expect(statistics.data.measurementPoints[0].rows[9]).toMatchObject({
      dataCompletenessPercent: 100,
      values: { 'HCl (ppm)': { value: 0.13593, status: 'normal' } },
    });
    const calendar = await parameterValuesService.calendarStatus(
      { stationId: 'S1125', month: '2026-09', endDate: '2026-09-23' },
      access,
      evaluation,
    );
    expect(calendar.data.monthlySummary[0].todayDataCompletenessPercent).toBe(10);
  });

  it('keeps value and status in the dedicated family and rejects conflicting units', () => {
    const evaluation = {
      parameterEvaluations: [{ parameter: 'HCl (ppm)', standardCriteria: criteria }],
    };
    const row = {
      hcl_value: 999,
      hcl_units: 'ppm',
      hcl_status: 'Defective',
      hcl_ppm_value: '5.37367',
      hcl_ppm_units: null,
      hcl_ppm_status: '1',
    };
    expect(evaluateHomeMeasurementRow(row, ['HCl (ppm)'], evaluation)['HCl (ppm)']).toMatchObject({
      value: 5.37367,
      status: 'normal',
    });
    expect(
      evaluateHomeMeasurementRow(
        { ...row, hcl_value: null, hcl_status: null, hcl_ppm_units: 'mg/m3' },
        ['HCl (ppm)'],
        evaluation,
      )['HCl (ppm)'].value,
    ).toBeNull();
  });

  it.each([
    ['2026-11-06', '09:00:00', '2026-11-06', '10:01:23', 'onTime'],
    ['2026-11-06', '09:32:15', '2026-11-06', '10:59:59.999', 'onTime'],
    ['2026-11-06', '09:00:00', '2026-11-06', '11:00:00', 'late'],
    ['2026-11-06', '08:00:00', '2026-11-06', '09:59:59.999', 'onTime'],
    ['2026-11-06', '08:00:00', '2026-11-06', '10:00:00', 'late'],
    ['2026-11-06', '23:00:00', '2026-11-07', '00:59:59.999', 'onTime'],
    ['2026-11-06', '23:00:00', '2026-11-07', '01:00:00', 'late'],
    ['2026-11-30', '23:00:00', '2026-12-01', '00:59:59.999', 'onTime'],
    ['2026-12-31', '23:00:00', '2027-01-01', '00:59:59.999', 'onTime'],
    ['2026-12-31', '23:00:00', '2027-01-01', '01:00:00', 'late'],
  ])(
    'allows the next reporting hour for %s %s sent at %s %s',
    (cdate, ctime, udate, utime, expected) => {
      expect(homeMeasurementReceiptStatus({ cdate, ctime, udate, utime })).toBe(expected);
    },
  );

  it.each([
    { udate: null },
    { utime: null },
    { utime: '24:00:00' },
    { utime: '10:60:00' },
    { utime: '10:00:60' },
    { udate: '2026-02-30' },
    { cdate: '2026-02-30' },
  ])('does not infer an on-time receipt from invalid source timestamps %j', (overrides) => {
    expect(homeMeasurementReceiptStatus({ ...hourRow(9), ...overrides })).toBe('unknown');
  });

  it('counts the ten S1105 reporting hours as on time at 10:05 without displaying hour 10', async () => {
    jest.setSystemTime(new Date('2026-11-06T03:05:00Z'));
    const sentTimes = [
      '01:01:46',
      '02:01:31',
      '03:01:11',
      '04:01:19',
      '05:01:28',
      '06:01:49',
      '07:03:15',
      '08:01:29',
      '09:01:20',
      '10:01:23',
    ];
    repository.listRows.mockResolvedValue({
      tableName: 'S1105_data_60m',
      rows: sentTimes.map((utime, hour) => ({
        ...hourRow(hour),
        station_id: 'S1105',
        cdate: '2026-11-06',
        udate: '2026-11-06',
        utime,
      })),
    });
    const statistics = await parameterValuesService.measurementStatistics(
      { stationId: 'S1105', date: '2026-11-06' },
      access,
      options,
    );
    const calendar = await parameterValuesService.calendarStatus(
      { stationId: 'S1105', month: '2026-11', endDate: '2026-11-06' },
      access,
      options,
    );
    expect(statistics.data.summary).toMatchObject({
      todayDataCompletenessPercent: 100,
      lateDataPercent: 0,
    });
    expect(calendar.data.summary).toEqual(statistics.data.summary);
    const rows = statistics.data.measurementPoints[0].rows;
    expect(rows.slice(0, 10).map((row) => row.values['CO (ppm)'].status)).toEqual(
      Array(10).fill('normal'),
    );
    expect(rows[10].values['CO (ppm)']).toEqual({
      value: null,
      displayValue: '-',
      status: 'noData',
    });
  });

  it.each([6, '6', 'Shut Down'])(
    'returns lateData for late shutdown status %s while preserving its display label',
    async (status) => {
      const row = { ...hourRow(3, 0), co_status: status, utime: '05:00:00' };
      repository.listRows.mockResolvedValue({ tableName: 'S1125_data_60m', rows: [row] });
      const result = await parameterValuesService.measurementStatistics(
        { stationId: 'S1125', date: '2026-09-23' },
        access,
        options,
      );
      const expected = { value: null, displayValue: 'Shut Down', status: 'lateData' };
      expect(result.data.measurementPoints[0].rows[3].values['CO (ppm)']).toEqual(expected);
      expect(evaluateHomeMeasurementRow(row, ['CO (ppm)'], options)['CO (ppm)']).toEqual(expected);
      expect(result.data.summary).toMatchObject({
        todayDataCompletenessPercent: 0,
        lateDataPercent: 0,
      });
    },
  );

  it.each([
    [6, '03:59:59', 'Shut Down', 'invalid'],
    [6, '04:59:59.999', 'Shut Down', 'invalid'],
    [6, null, 'Shut Down', 'invalid'],
    [0, '04:00:00', 'NoData', 'noData'],
    [2, '05:00:00', 'Calibration', 'lateData'],
  ])(
    'keeps receipt and operational status controls for code %s sent at %s',
    (code, sentTime, label, status) => {
      const row = { ...hourRow(3, 0), co_status: code, utime: sentTime };
      expect(evaluateHomeMeasurementRow(row, ['CO (ppm)'], options)['CO (ppm)']).toEqual({
        value: null,
        displayValue: label,
        status,
      });
    },
  );

  it('counts the ten completed hours at 10:30 as 100 percent', async () => {
    repository.listRows.mockResolvedValue({
      tableName: 'S1125_data_60m',
      rows: Array.from({ length: 10 }, (_, hour) => hourRow(hour)),
    });

    const result = await parameterValuesService.calendarStatus(
      { stationId: 'S1125', month: '2026-09' },
      access,
      options,
    );

    expect(result.data.calendar.days[0].dataCompletenessPercent).toBe(100);
  });

  it('excludes the unfinished hour from calendar and statistic table values', async () => {
    repository.listRows.mockResolvedValue({
      tableName: 'S1125_data_60m',
      rows: [...Array.from({ length: 10 }, (_, hour) => hourRow(hour)), hourRow(10, 150)],
    });

    const calendar = await parameterValuesService.calendarStatus(
      { stationId: 'S1125', month: '2026-09' },
      access,
      options,
    );
    const statistics = await parameterValuesService.measurementStatistics(
      { stationId: 'S1125', date: '2026-09-23' },
      access,
      options,
    );

    expect(calendar.data.calendar.days[0].pollutionStatus).toBe('normal');
    expect(calendar.data.monthlySummary[0].exceededDays).toBe(0);
    expect(statistics.data.measurementPoints[0].rows[10].values['CO (ppm)']).toMatchObject({
      value: null,
      displayValue: '-',
      status: 'noData',
    });
  });

  it('marks only normal late measurements as lateData and keeps warning/exceeded precedence', async () => {
    repository.listRows.mockResolvedValue({
      tableName: 'S1125_data_60m',
      rows: [
        { ...hourRow(6), udate: '2026-09-23', utime: '06:59:59.999' },
        { ...hourRow(7), udate: '2026-09-23', utime: '09:00:00' },
        { ...hourRow(8, 90), udate: '2026-09-23', utime: '10:00:00' },
        { ...hourRow(9, 150), udate: '2026-09-23', utime: '11:00:00' },
      ],
    });

    const result = await parameterValuesService.measurementStatistics(
      { stationId: 'S1125', date: '2026-09-23' },
      access,
      options,
    );
    const rows = result.data.measurementPoints[0].rows;

    expect(rows.slice(6, 10).map((row) => row.values['CO (ppm)'].status)).toEqual([
      'normal',
      'lateData',
      'warning',
      'exceeded',
    ]);
    expect(rows[7].values['CO (ppm)'].value).toBe(50);
  });

  it('uses visible parameter-hours and does not let source percentages or duplicate rows override receipt counts', async () => {
    repository.listRegisteredParameters.mockResolvedValue(['CO (ppm)', 'NOx (ppm)']);
    const rows = Array.from({ length: 10 }, (_, hour) => ({
      ...hourRow(hour),
      nox_value: hour === 0 ? null : 40,
      nox_status: 'Normal',
      data_completeness_percent: 7,
    }));
    repository.listRows.mockResolvedValue({
      tableName: 'S1125_data_60m',
      rows: [
        ...rows,
        { ...hourRow(0), co_value: null, nox_value: 40, nox_status: 'Normal', utime: '02:00:00' },
        { ...hourRow(1), utime: '03:00:00' },
      ],
    });
    const calendar = await parameterValuesService.calendarStatus(
      { stationId: 'S1125', month: '2026-09' },
      access,
      {
        ...options,
        parameterEvaluations: [...options.parameterEvaluations, { parameter: 'NOx (ppm)' }],
      },
    );
    const statistics = await parameterValuesService.measurementStatistics(
      { stationId: 'S1125', date: '2026-09-23' },
      access,
      options,
    );
    expect(calendar.data.summary).toMatchObject({
      todayDataCompletenessPercent: 95,
      lateDataPercent: 5,
      lowDataDays: 0,
    });
    expect(statistics.data.summary).toEqual(calendar.data.summary);
    expect(calendar.data.monthlySummary).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          parameterCode: 'CO',
          todayDataCompletenessPercent: 100,
          lateDataPercent: 0,
        }),
        expect.objectContaining({
          parameterCode: 'NOX',
          todayDataCompletenessPercent: 90,
          lateDataPercent: 10,
        }),
      ]),
    );
    expect(statistics.data.measurementPoints[0].rows[0].dataCompletenessPercent).toBe(50);
  });

  it.each([
    ['2026-09-22', '2026-09-22', '23:59:59.999', 'normal', 100, 0],
    ['2026-09-22', '2026-09-23', '00:00:00', 'normal', 100, 0],
    ['2026-09-22', '2026-09-23', '00:59:59.999', 'normal', 100, 0],
    ['2026-09-22', '2026-09-23', '01:00:00', 'lateData', 95.83, 4.17],
    ['2026-09-22', '2026-09-23', '23:00:00', 'lateData', 95.83, 4.17],
    ['2026-12-31', '2027-01-01', '00:00:00', 'normal', 100, 0],
    ['2026-12-31', '2027-01-01', '01:00:00', 'lateData', 95.83, 4.17],
  ])(
    'compares corrected local timestamps directly for %s 23:00 sent at %s %s',
    async (measuredDate, sentDate, sentTime, expectedStatus, completenessPercent, latePercent) => {
      jest.setSystemTime(new Date('2027-01-01T17:30:00.000Z'));
      const rows = Array.from({ length: 24 }, (_, hour) => ({
        ...hourRow(hour),
        cdate: measuredDate,
        udate: hour === 23 ? sentDate : measuredDate,
        utime: hour === 23 ? sentTime : `${String(hour).padStart(2, '0')}:59:59`,
      }));
      repository.listRows.mockResolvedValue({ tableName: 'S1125_data_60m', rows });

      const statistics = await parameterValuesService.measurementStatistics(
        { stationId: 'S1125', date: measuredDate },
        access,
        options,
      );
      const calendar = await parameterValuesService.calendarStatus(
        { stationId: 'S1125', month: measuredDate.slice(0, 7), endDate: measuredDate },
        access,
        options,
      );

      expect(statistics.data.summary).toMatchObject({
        todayDataCompletenessPercent: completenessPercent,
        lateDataPercent: latePercent,
      });
      expect(calendar.data.summary).toEqual(statistics.data.summary);
      expect(statistics.data.measurementPoints[0].rows[23].values['CO (ppm)']).toMatchObject({
        value: 50,
        status: expectedStatus,
      });
      expect(evaluateHomeMeasurementRow(rows[23], ['CO (ppm)'], options)['CO (ppm)']).toEqual(
        statistics.data.measurementPoints[0].rows[23].values['CO (ppm)'],
      );
    },
  );

  it('removes hidden parameters before values, metadata, percentages and pollution are built', async () => {
    repository.listRegisteredParameters.mockResolvedValue(['CO (ppm)', 'NOx (ppm)']);
    repository.listRows.mockResolvedValue({
      tableName: 'S1125_data_60m',
      rows: Array.from({ length: 10 }, (_, hour) => ({
        ...hourRow(hour),
        nox_value: 999,
        nox_status: 'Normal',
      })),
    });
    const visibleOptions = { ...options, allowedParameterLabels: ['CO (ppm)'] };
    const calendar = await parameterValuesService.calendarStatus(
      { stationId: 'S1125', month: '2026-09' },
      access,
      visibleOptions,
    );
    const statistics = await parameterValuesService.measurementStatistics(
      { stationId: 'S1125', date: '2026-09-23' },
      access,
      visibleOptions,
    );
    expect(calendar.data.summary).toMatchObject({
      exceededDays: 0,
      todayDataCompletenessPercent: 100,
    });
    expect(calendar.meta.registeredParameters).toEqual(['CO (ppm)']);
    expect(statistics.data.measurementPoints[0].rows[0].values).toEqual({
      'CO (ppm)': { value: 50, displayValue: '50.00', status: 'normal' },
    });
    await expect(
      parameterValuesService.calendarStatusDetails(
        { stationId: 'S1125', year: '2026', summaryType: 'exceeded', parameterCode: 'NOX' },
        access,
        visibleOptions,
      ),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it('excludes a late normal receipt from both calendar completeness and delivery', async () => {
    const rows = Array.from({ length: 10 }, (_, hour) => hourRow(hour)).filter(
      (_, hour) => hour !== 8,
    );
    repository.listRows.mockResolvedValue({ tableName: 'S1125_data_60m', rows });
    const before = await parameterValuesService.calendarStatus(
      { stationId: 'S1125', month: '2026-09' },
      access,
      options,
    );
    repository.listRows.mockResolvedValue({
      tableName: 'S1125_data_60m',
      rows: [...rows, { ...hourRow(8), utime: '10:05:00' }],
    });
    const after = await parameterValuesService.calendarStatus(
      { stationId: 'S1125', month: '2026-09' },
      access,
      options,
    );
    expect(before.data.summary.todayDataCompletenessPercent).toBe(90);
    expect(after.data.summary).toMatchObject({
      todayDataCompletenessPercent: 90,
      lateDataPercent: 10,
    });
    expect(after.data.calendar.days[0].pollutionStatus).toBe('lateData');
    expect(after.data.calendar.days[0].dataCompletenessPercent).toBe(90);
  });

  it('uses null instead of a missing-data result before the first hour ends and includes 00:00 once completed', async () => {
    jest.setSystemTime(new Date('2026-09-22T17:01:00.000Z'));
    repository.listRows.mockResolvedValue({ tableName: 'S1125_data_60m', rows: [hourRow(0)] });
    const midnight = await parameterValuesService.calendarStatus(
      { stationId: 'S1125', month: '2026-09' },
      access,
      options,
    );
    expect(midnight.data.summary).toEqual({
      exceededDays: 0,
      lowDataDays: 0,
      todayDataCompletenessPercent: null,
      lateDataPercent: null,
    });
    expect(midnight.data.calendar.days[0]).toMatchObject({
      dataCompletenessPercent: null,
      lateDataPercent: null,
      dataCompletenessStatus: null,
      pollutionStatus: 'insufficient',
      display: { backgroundStatus: null },
    });
    const midnightStatistics = await parameterValuesService.measurementStatistics(
      { stationId: 'S1125', date: '2026-09-23' },
      access,
      options,
    );
    expect(midnightStatistics.data.summary.todayDataCompletenessPercent).toBeNull();
    expect(midnightStatistics.data.measurementPoints[0].rows[0].values['CO (ppm)']).toEqual({
      value: null,
      displayValue: '-',
      status: 'noData',
    });
    jest.setSystemTime(new Date('2026-09-22T18:00:00.000Z'));
    const one = await parameterValuesService.calendarStatus(
      { stationId: 'S1125', month: '2026-09' },
      access,
      options,
    );
    expect(one.data.summary.todayDataCompletenessPercent).toBe(100);
  });

  it('counts a contiguous cross-year low-data streak including missing days but exceeded days only from January 1', async () => {
    const dated = (date: string, hour: number, value = 50) => ({
      ...hourRow(hour, value),
      cdate: date,
      udate: date,
    });
    repository.listRows.mockResolvedValue({
      tableName: 'S1125_data_60m',
      rows: [
        ...Array.from({ length: 24 }, (_, hour) => dated('2025-12-28', hour)),
        dated('2025-12-29', 0),
        dated('2025-12-31', 0, 150),
        dated('2026-01-01', 0, 150),
        dated('2026-01-01', 1, 150),
        dated('2026-01-02', 0),
      ],
    });
    const historyOptions = { ...options, expectedStartDate: '2025-12-28' };
    const calendar = await parameterValuesService.calendarStatus(
      { stationId: 'S1125', month: '2026-01', endDate: '2026-01-02' },
      access,
      historyOptions,
    );
    const details = await parameterValuesService.calendarStatusDetails(
      {
        stationId: 'S1125',
        year: '2026',
        endDate: '2026-01-02',
        summaryType: 'lowData',
        parameterCode: 'CO',
      },
      access,
      historyOptions,
    );
    const statistics = await parameterValuesService.measurementStatistics(
      { stationId: 'S1125', date: '2026-01-02' },
      access,
      historyOptions,
    );
    expect(repository.listRows).toHaveBeenCalledWith({
      stationId: 'S1125',
      interval: '60m',
      startDate: '2025-12-28',
      endDate: '2026-01-02',
    });
    expect(calendar.data.summary).toMatchObject({
      exceededDays: 1,
      lowDataDays: 5,
      todayDataCompletenessPercent: 4.17,
    });
    expect(statistics.data.summary).toEqual(calendar.data.summary);
    expect(calendar.data.calendar.days.map((day) => day.date)).toEqual(
      Array.from({ length: 31 }, (_, i) => `2026-01-${String(i + 1).padStart(2, '0')}`),
    );
    expect(details.data.rows.map((day) => day.date)).toEqual([
      '2025-12-29',
      '2025-12-30',
      '2025-12-31',
      '2026-01-01',
      '2026-01-02',
    ]);
    expect(details.data.rows[1]).toEqual({ date: '2025-12-30', dataCompletenessPercent: 0 });
    expect(details.data.summary.affectedDays).toBe(calendar.data.monthlySummary[0].lowDataDays);
    expect(details.meta.endDate).toBe(calendar.meta.endDate);
  });

  it('preserves history when a newer verified request supplies a later connected date', async () => {
    repository.earliestMeasurementDate.mockResolvedValue('2026-01-01');
    repository.listRows.mockResolvedValue({
      tableName: 'S1125_data_60m',
      rows: [
        { ...hourRow(0, 150), cdate: '2026-01-01', udate: '2026-01-01' },
        ...Array.from({ length: 10 }, (_, hour) => hourRow(hour)),
      ],
    });
    const result = await parameterValuesService.calendarStatus(
      { stationId: 'S1125', month: '2026-09' },
      access,
      { ...options, expectedStartDate: '2026-09-23' },
    );
    expect(result.data.summary).toMatchObject({ exceededDays: 1, lowDataDays: 265 });
  });

  it('keeps popup and table source-quality status identical and reports a truly absent popup parameter as noData', async () => {
    const row = { ...hourRow(9), co_data_completeness_percent: 50 };
    repository.listRows.mockResolvedValue({ tableName: 'S1125_data_60m', rows: [row] });
    const statistics = await parameterValuesService.measurementStatistics(
      { stationId: 'S1125', date: '2026-09-23' },
      access,
      options,
    );
    expect(evaluateHomeMeasurementRow(row, ['CO (ppm)'], options)['CO (ppm)']).toEqual(
      statistics.data.measurementPoints[0].rows[9].values['CO (ppm)'],
    );
    expect(evaluateHomeMeasurementRow(row, ['NOx (ppm)'], options)['NOx (ppm)']).toEqual({
      value: null,
      displayValue: '-',
      status: 'noData',
    });
  });

  it('loads every row of the exact completed hour for home popup without changing the normal latestHourly route', async () => {
    repository.listRows.mockResolvedValue({
      tableName: 'S1125_data_60m',
      rows: [
        hourRow(8),
        { ...hourRow(9), ctime: '09:20:00' },
        { ...hourRow(9), ctime: '09:05:00' },
        hourRow(10),
      ],
    });
    const result = await parameterValuesService.latestHourly(
      'S1125',
      access,
      { date: '2026-09-23', hour: 9 },
      { homeHour: true },
    );
    expect(result.data.map((row) => row.ctime)).toEqual(['09:20:00', '09:05:00']);
  });

  it('uses the completed-hour query for native date and time columns', async () => {
    repository.homeHourlyTableFormat.mockResolvedValue('native');
    repository.latestRowsForNativeHomeHour.mockResolvedValue({
      tableName: 'S1125_data_60m',
      rows: [
        { ...hourRow(9, 40), ctime: '09:05:00', co_units: '%' },
        { ...hourRow(9, 50), ctime: '09:20:00', utime: '09:40:00', co_units: 'ppm' },
        { ...hourRow(9, 60), ctime: '09:20:00', utime: '09:50:00', co_units: 'ppm' },
      ],
    });
    const cutoff = { date: '2026-09-23', hour: 9 };

    const result = await parameterValuesService.latestHourly('S1125', access, cutoff, {
      homeHour: true,
    });

    expect(repository.homeHourlyTableFormat).toHaveBeenCalledWith('S1125_data_60m');
    expect(repository.latestRowsForNativeHomeHour).toHaveBeenCalledWith(
      { stationId: 'S1125', interval: '60m' },
      cutoff,
    );
    expect(repository.listRows).not.toHaveBeenCalled();
    expect(repository.latestRowsAtOrBeforeHour).not.toHaveBeenCalled();
    expect(repository.tableExists).not.toHaveBeenCalled();
    expect(result.data.map((row) => row.co_value)).toEqual([60, 50, 40]);
  });

  it('loads native stations together while keeping legacy reads and access checks intact', async () => {
    const cutoff = { date: '2026-09-23', hour: 9 };
    const stationIds = ['S1125', 'S1126', 'P0389', 'S0001', 'S2002'];
    repository.listAccessibleStationParametersForHome.mockResolvedValue(
      new Map([
        ['S1125', ['CO (ppm)']],
        ['S1126', ['CO (ppm)']],
        ['P0389', []],
        ['S0001', ['CO (ppm)']],
      ]),
    );
    repository.homeHourlyTableFormats.mockResolvedValue(
      new Map([
        ['S1125_data_60m', 'native'],
        ['S1126_data_60m', 'native'],
        ['P0389_data_60m', 'legacy'],
      ]),
    );
    repository.latestRowsForNativeHomeHours.mockResolvedValue(
      new Map([
        [
          'S1125',
          {
            tableName: 'S1125_data_60m',
            rows: [
              { ...hourRow(9, 60), ctime: '09:20:00', utime: '09:50:00' },
              { ...hourRow(9, 50), ctime: '09:20:00', utime: '09:40:00' },
              { ...hourRow(9, 40), ctime: '09:05:00' },
            ],
          },
        ],
        [
          'S1126',
          {
            tableName: 'S1126_data_60m',
            rows: [{ ...hourRow(9, 70), station_id: 'S1126' }],
          },
        ],
      ]),
    );
    repository.listRows.mockResolvedValue({
      tableName: 'P0389_data_60m',
      rows: [{ ...hourRow(8), station_id: 'P0389', ctime: '08.20', bod_value: 10 }],
    });

    const read = await parameterValuesService.prepareHomeHourlyReader(stationIds, access, cutoff);
    const [first, duplicate, second, legacy] = await Promise.all([
      read('S1125'),
      read('S1125'),
      read('S1126'),
      read('P0389'),
    ]);

    expect(first.data.map((row) => row.co_value)).toEqual([60, 50, 40]);
    expect(duplicate).toEqual(first);
    expect(second.data).toMatchObject([{ station_id: 'S1126', co_value: 70 }]);
    expect(legacy.data).toMatchObject([{ station_id: 'P0389', ctime: '08.20' }]);
    expect(legacy.data[0]).not.toHaveProperty('bod_value');
    await expect(read('S0001')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(read('S2002')).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(repository.listAccessibleStationParametersForHome.mock.calls).toEqual([
      [stationIds, access],
    ]);
    expect(repository.homeHourlyTableFormats.mock.calls).toEqual([
      [['S1125_data_60m', 'S1126_data_60m', 'P0389_data_60m', 'S0001_data_60m']],
    ]);
    expect(repository.latestRowsForNativeHomeHours.mock.calls).toEqual([
      [['S1125', 'S1126'], cutoff],
    ]);
    expect(repository.listRows.mock.calls).toEqual([
      [{ stationId: 'P0389', interval: '60m', startDate: cutoff.date, endDate: cutoff.date }],
    ]);
    expect(repository.latestRowsForNativeHomeHour).not.toHaveBeenCalled();
    expect(repository.latestRowsAtOrBeforeHour).not.toHaveBeenCalled();
  });

  it('skips redundant reads after an empty packet and retries each failed station independently', async () => {
    const cutoff = { date: '2026-09-23', hour: 9 };
    const stationIds = ['S1125', 'S1126', 'S1127'];
    repository.listAccessibleStationParametersForHome.mockResolvedValue(
      new Map(stationIds.map((stationId) => [stationId, ['CO (ppm)']])),
    );
    repository.homeHourlyTableFormats.mockResolvedValue(
      new Map(stationIds.map((stationId) => [`${stationId}_data_60m`, 'native'])),
    );
    repository.latestRowsForNativeHomeHours.mockResolvedValue(
      new Map([['S1125', { tableName: 'S1125_data_60m', rows: [] }]]),
    );
    repository.latestRowsForNativeHomeHour.mockImplementation(async ({ stationId }) => {
      if (stationId === 'S1127') throw new Error('Source table removed');
      return {
        tableName: `${stationId}_data_60m`,
        rows: [{ ...hourRow(9), station_id: stationId }],
      };
    });
    const older = { ...hourRow(23), cdate: '2026-09-22', ctime: '23:40:00' };
    repository.latestRowsAtOrBeforeHour.mockResolvedValue({
      tableName: 'S1125_data_60m',
      rows: [older],
    });
    repository.listRows.mockResolvedValue({
      tableName: 'S1125_data_60m',
      rows: [older, { ...older, ctime: '23:05:00' }, { ...older, ctime: '22:00:00' }],
    });

    const read = await parameterValuesService.prepareHomeHourlyReader(stationIds, access, cutoff);
    const [history, retried] = await Promise.all([read('S1125'), read('S1126')]);
    await expect(read('S1127')).rejects.toThrow('Source table removed');

    expect(history.data.map((row) => row.ctime)).toEqual(['23:40:00', '23:05:00']);
    expect(retried.data).toMatchObject([{ station_id: 'S1126', ctime: '09:00:00' }]);
    expect(repository.latestRowsForNativeHomeHour.mock.calls).toEqual([
      [{ stationId: 'S1126', interval: '60m' }, cutoff],
      [{ stationId: 'S1127', interval: '60m' }, cutoff],
    ]);
    expect(repository.latestRowsAtOrBeforeHour.mock.calls).toEqual([
      [{ stationId: 'S1125', interval: '60m' }, cutoff],
    ]);
    expect(repository.listRows.mock.calls).toEqual([
      [{ stationId: 'S1125', interval: '60m', startDate: '2026-09-22', endDate: '2026-09-22' }],
    ]);
  });

  it('prepares unfiltered snapshot rows separately from missing tables and read failures', async () => {
    const cutoff = { date: '2026-09-23', hour: 9 };
    const stationIds = ['S1125', 'S1126', 'S1127'];
    const first = { ...hourRow(9), ctime: '09:20:00', co_units: 'ppm', nox_value: 12 };
    const second = { ...hourRow(9), ctime: '09:05:00', co_units: 'ppm', nox_value: 10 };
    repository.homeHourlyTableFormats.mockResolvedValue(
      new Map([
        ['S1125_data_60m', 'native'],
        ['S1126_data_60m', 'native'],
      ]),
    );
    repository.latestRowsForNativeHomeHours.mockResolvedValue(
      new Map([['S1125', { tableName: 'S1125_data_60m', rows: [second, first] }]]),
    );
    repository.latestRowsForNativeHomeHour.mockRejectedValueOnce(new Error('Source unavailable'));

    const read = await parameterValuesService.prepareRawHomeHourlyReader(stationIds, cutoff, {
      maxConcurrency: 2,
    });
    await expect(read('S1125')).resolves.toEqual({
      tableName: 'S1125_data_60m',
      rows: [first, second],
    });
    await expect(read('S1127')).resolves.toBeUndefined();
    await expect(read('S1126')).rejects.toThrow('Source unavailable');
    expect(repository.listAccessibleStationParametersForHome).not.toHaveBeenCalled();
  });

  it('applies the actor station and parameter access to supplied snapshot rows without a source read', async () => {
    const stationIds = ['S1125', 'S1126', 'S1127'];
    repository.listAccessibleStationParametersForHome.mockResolvedValue(
      new Map([
        ['S1125', ['CO (ppm)']],
        ['S1127', ['CO (ppm)']],
      ]),
    );
    const rows = [{ ...hourRow(9), co_units: 'ppm', nox_value: 12, nox_units: 'ppm' }];
    const filteredRows = await parameterValuesService.prepareStoredHomeHourlyReader(
      stationIds,
      access,
      { maxConcurrency: 2 },
    );

    expect(filteredRows('S1125', rows)).toMatchObject([
      { cdate: '2026-09-23', ctime: '09:00:00', co_value: 50, co_status: 'Normal' },
    ]);
    expect(filteredRows('S1125', rows)[0]).not.toHaveProperty('nox_value');
    expect(filteredRows('S1126', rows)).toEqual([]);
    expect(filteredRows('S1127', undefined)).toEqual([]);
    expect(repository.listAccessibleStationParametersForHome).toHaveBeenCalledWith(
      stationIds,
      access,
      2,
    );
    expect(repository.homeHourlyTableFormats).not.toHaveBeenCalled();
    expect(repository.latestRowsForNativeHomeHours).not.toHaveBeenCalled();
    expect(repository.latestRowsForNativeHomeHour).not.toHaveBeenCalled();
    expect(repository.latestRowsAtOrBeforeHour).not.toHaveBeenCalled();
    expect(repository.listRows).not.toHaveBeenCalled();
  });

  it('reads only the older day when the native completed-hour query is empty', async () => {
    const older = { ...hourRow(23), cdate: '2026-09-22', ctime: '23:40:00' };
    repository.homeHourlyTableFormat.mockResolvedValue('native');
    repository.latestRowsForNativeHomeHour.mockResolvedValue({
      tableName: 'S1125_data_60m',
      rows: [],
    });
    repository.latestRowsAtOrBeforeHour.mockResolvedValue({
      tableName: 'S1125_data_60m',
      rows: [older],
    });
    repository.listRows.mockResolvedValue({
      tableName: 'S1125_data_60m',
      rows: [older, { ...older, ctime: '23:05:00' }, { ...older, ctime: '22:00:00' }],
    });
    const cutoff = { date: '2026-09-23', hour: 9 };

    const result = await parameterValuesService.latestHourly('S1125', access, cutoff, {
      homeHour: true,
    });

    expect(repository.latestRowsAtOrBeforeHour).toHaveBeenCalledWith(
      { stationId: 'S1125', interval: '60m' },
      cutoff,
    );
    expect(repository.listRows).toHaveBeenCalledTimes(1);
    expect(repository.listRows).toHaveBeenCalledWith({
      stationId: 'S1125',
      interval: '60m',
      startDate: '2026-09-22',
      endDate: '2026-09-22',
    });
    expect(result.data.map((row) => row.ctime)).toEqual(['23:40:00', '23:05:00']);
  });

  it('returns not found for a missing home hourly table without attempting to read rows', async () => {
    repository.homeHourlyTableFormat.mockResolvedValue(null);
    const cutoff = { date: '2026-09-23', hour: 9 };

    await expect(
      parameterValuesService.latestHourly('S1125', access, cutoff, { homeHour: true }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });

    expect(repository.latestRowsForNativeHomeHour).not.toHaveBeenCalled();
    expect(repository.latestRowsAtOrBeforeHour).not.toHaveBeenCalled();
    expect(repository.listRows).not.toHaveBeenCalled();
  });

  it('falls back across dates to all rows in the latest available completed hour', async () => {
    const older = { ...hourRow(23), cdate: '2026-09-22', ctime: '23:40:00' };
    repository.listRows
      .mockResolvedValueOnce({ tableName: 'S1125_data_60m', rows: [hourRow(10)] })
      .mockResolvedValueOnce({
        tableName: 'S1125_data_60m',
        rows: [
          { ...older, ctime: '22:00:00' },
          { ...older, ctime: '23:05:00', co_units: '%' },
          older,
        ],
      });
    repository.latestRowsAtOrBeforeHour.mockResolvedValue({
      tableName: 'S1125_data_60m',
      rows: [older],
    });
    const result = await parameterValuesService.latestHourly(
      'S1125',
      access,
      { date: '2026-09-23', hour: 9 },
      { homeHour: true },
    );
    expect(result.data.map((row) => row.ctime)).toEqual(['23:40:00', '23:05:00']);
    expect(repository.latestRowsAtOrBeforeHour).toHaveBeenCalledWith(
      { stationId: 'S1125', interval: '60m' },
      { date: '2026-09-23', hour: 9 },
    );
  });

  it('keeps explicit source noData instead of falling back to an older normal hour', async () => {
    const row = { ...hourRow(9), co_value: null, co_status: 0 };
    repository.listRows.mockResolvedValue({ tableName: 'S1125_data_60m', rows: [row] });
    const result = await parameterValuesService.latestHourly(
      'S1125',
      access,
      { date: '2026-09-23', hour: 9 },
      { homeHour: true },
    );
    expect(result.data).toHaveLength(1);
    expect(result.data[0].co_status).toBe(0);
    expect(repository.latestRowsAtOrBeforeHour).not.toHaveBeenCalled();
  });

  it('uses an earlier completed hour on the same day and excludes unfinished hours', async () => {
    repository.listRows.mockResolvedValue({
      tableName: 'S1125_data_60m',
      rows: [hourRow(7), hourRow(10), { ...hourRow(8), ctime: '08:35:00' }],
    });
    const result = await parameterValuesService.latestHourly(
      'S1125',
      access,
      { date: '2026-09-23', hour: 9 },
      { homeHour: true },
    );
    expect(result.data.map((row) => row.ctime)).toEqual(['08:35:00']);
    expect(repository.latestRowsAtOrBeforeHour).not.toHaveBeenCalled();
  });

  it('returns an empty hourly snapshot when no completed history exists', async () => {
    repository.listRows.mockResolvedValue({ tableName: 'S1125_data_60m', rows: [hourRow(10)] });
    const result = await parameterValuesService.latestHourly(
      'S1125',
      access,
      { date: '2026-09-23', hour: 9 },
      { homeHour: true },
    );
    expect(result.data).toEqual([]);
  });

  it('keeps 191 of 240 parameter-hours below the 80 percent threshold before display rounding', async () => {
    const parameters = Array.from({ length: 10 }, (_, index) => `P${index} (ppm)`);
    repository.listRegisteredParameters.mockResolvedValue(parameters);
    repository.listRows.mockResolvedValue({
      tableName: 'S1125_data_60m',
      rows: [
        ...Array.from({ length: 19 }, (_, hour) => ({
          ...hourRow(hour),
          cdate: '2026-09-22',
          udate: '2026-09-22',
          ...Object.fromEntries(
            parameters.flatMap((_, index) => [
              [`p${index}_value`, 1],
              [`p${index}_status`, 'Normal'],
            ]),
          ),
        })),
        {
          ...hourRow(19),
          cdate: '2026-09-22',
          udate: '2026-09-22',
          p0_value: 1,
          p0_status: 'Normal',
        },
      ],
    });
    const calendar = await parameterValuesService.calendarStatus(
      { stationId: 'S1125', month: '2026-09', endDate: '2026-09-22' },
      access,
    );
    expect(calendar.data.calendar.days[0]).toMatchObject({
      dataCompletenessPercent: 79.58,
      dataCompletenessStatus: 'lowData',
    });
    expect(calendar.data.summary.lowDataDays).toBe(1);
  });

  it('does not merge source noData with an older value from the same hour', async () => {
    const rows = [
      { ...hourRow(9), ctime: '09:00:00' },
      { ...hourRow(9), ctime: '09:30:00', co_value: null, co_status: 0 },
    ];
    repository.listRows.mockResolvedValue({ tableName: 'S1125_data_60m', rows });
    const statistics = await parameterValuesService.measurementStatistics(
      { stationId: 'S1125', date: '2026-09-23' },
      access,
      options,
    );
    const popup = evaluateHomeMeasurementRows(rows, ['CO (ppm)'], options);
    expect(popup['CO (ppm)']).toEqual(
      statistics.data.measurementPoints[0].rows[9].values['CO (ppm)'],
    );
    expect(popup['CO (ppm)']).toMatchObject({ status: 'noData', value: null });
  });

  it('preserves global source quality only on the home hourly read so popup and table agree', async () => {
    const source = {
      tableName: 'S1125_data_60m',
      rows: [{ ...hourRow(9), data_completeness_percent: 50 }],
    };
    repository.listRows.mockResolvedValue(source);
    repository.latestRowsAtOrBeforeHour.mockResolvedValue(source);
    const cutoff = { date: '2026-09-23', hour: 9 };
    const home = await parameterValuesService.latestHourly('S1125', access, cutoff, {
      homeHour: true,
    });
    const standard = await parameterValuesService.latestHourly('S1125', access, cutoff);
    const statistics = await parameterValuesService.measurementStatistics(
      { stationId: 'S1125', date: '2026-09-23' },
      access,
      options,
    );
    expect(repository.listAccessibleStationParameters).toHaveBeenCalledTimes(2);
    expect(repository.listRegisteredParameters).toHaveBeenCalledTimes(1);
    expect(home.data[0].data_completeness_percent).toBe(50);
    expect(standard.data[0]).not.toHaveProperty('data_completeness_percent');
    expect(evaluateHomeMeasurementRows(home.data, ['CO (ppm)'], options)['CO (ppm)']).toEqual(
      statistics.data.measurementPoints[0].rows[9].values['CO (ppm)'],
    );
    expect(statistics.data.measurementPoints[0].rows[9].values['CO (ppm)'].status).toBe(
      'insufficient',
    );
  });

  it('keeps same-name parameters with different units separate while counting the union of exceeded days', async () => {
    repository.listRegisteredParameters.mockResolvedValue(['CO (ppm)', 'CO (%)']);
    repository.listRows.mockResolvedValue({
      tableName: 'S1125_data_60m',
      rows: Array.from({ length: 10 }, (_, hour) => [
        { ...hourRow(hour, 150), co_units: 'ppm' },
        { ...hourRow(hour, 5), co_units: '%' },
      ]).flat(),
    });
    const twoUnits = {
      parameterEvaluations: [
        ...options.parameterEvaluations,
        { parameter: 'CO (%)', standardCriteria: criteria },
      ],
    };
    const calendar = await parameterValuesService.calendarStatus(
      { stationId: 'S1125', month: '2026-09' },
      access,
      twoUnits,
    );
    const detail = await parameterValuesService.calendarStatusDetails(
      { stationId: 'S1125', year: '2026', summaryType: 'exceeded', parameterCode: 'CO', unit: '%' },
      access,
      twoUnits,
    );
    expect(calendar.data.summary).toMatchObject({
      exceededDays: 1,
      todayDataCompletenessPercent: 100,
    });
    expect(
      calendar.data.monthlySummary.map((item) => [item.parameterLabel, item.exceededDays]),
    ).toEqual([
      ['CO (ppm)', 1],
      ['CO (%)', 0],
    ]);
    expect(detail.data.summary.affectedDays).toBe(0);
  });

  it('does not classify absent or invalid receipt timestamps as on-time', async () => {
    repository.listRows.mockResolvedValue({
      tableName: 'S1125_data_60m',
      rows: [
        { ...hourRow(0), udate: null },
        { ...hourRow(1), utime: '01:99:00' },
      ],
    });
    const calendar = await parameterValuesService.calendarStatus(
      { stationId: 'S1125', month: '2026-09' },
      access,
      options,
    );
    expect(calendar.data.summary).toMatchObject({
      todayDataCompletenessPercent: 0,
      lateDataPercent: 0,
    });
  });

  it('does not reuse current-period totals or streaks when the requested calendar period is still in the future', async () => {
    repository.listRows.mockResolvedValue({ tableName: 'S1125_data_60m', rows: [hourRow(0, 150)] });
    const calendar = await parameterValuesService.calendarStatus(
      { stationId: 'S1125', month: '2026-10' },
      access,
      options,
    );
    const details = await parameterValuesService.calendarStatusDetails(
      { stationId: 'S1125', year: '2027', summaryType: 'lowData', parameterCode: 'CO' },
      access,
      options,
    );
    expect(calendar.data.calendar.days).toEqual([]);
    expect(calendar.data.summary).toEqual({
      exceededDays: 0,
      lowDataDays: 0,
      todayDataCompletenessPercent: null,
      lateDataPercent: null,
    });
    expect(details.data.rows).toEqual([]);
  });
});
