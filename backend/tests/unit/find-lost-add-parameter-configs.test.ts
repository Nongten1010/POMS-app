import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { findLostAddParameterConfigs } from '../../scripts/find-lost-add-parameter-configs';
import { db } from '../../src/config/database';
import { createDeviceConfigApiFixture } from '../helpers/device-config-api-fixture';

const old = ['CO (ppm)', 'O2 (%)', 'NOx (ppm)'];
const added = 'SO2 (ppm)';
const retired = '2026-10-29T00:00:00.000Z';

describe('read-only ADD_PARAMETER history check', () => {
  let fixture: Awaited<ReturnType<typeof createDeviceConfigApiFixture>>;
  beforeEach(async () => {
    fixture = await createDeviceConfigApiFixture();
    fixture.execute(
      "UPDATE cems_wpms_connection_requests SET request_type='ADD_PARAMETER' WHERE id=101",
    );
    fixture.execute(
      "UPDATE cems_wpms_measurement_points SET point_code='S2002', instruments_json=? WHERE request_id=101",
      [JSON.stringify({ parameters: [{ parameter: added }] })],
    );
    fixture.execute('UPDATE cems_wpms_connected_measurement_points SET parameters_json=?', [
      JSON.stringify(old),
    ]);
    for (const [id, snapshot, source, deletedAt, parameters] of [
      [1, 102, 102, null, old],
      [2, null, 102, retired, [...old, 'CO (%)']],
      [3, 101, 101, null, [added]],
      [4, null, 101, null, [added]],
    ] as const) {
      fixture.execute(
        "INSERT INTO device_connection_configs(id,station_id,device_code,protocol,request_id,source_request_id,source_recorded,deleted_at,settings_json) VALUES (?,'S2002','S2002/01','MSSQL',?,?,1,?,?)",
        [id, snapshot, source, deletedAt, JSON.stringify({ dbPass: 'must-not-print' })],
      );
      parameters.forEach((label, index) =>
        fixture.execute(
          'INSERT INTO device_measurement_channels(config_id,data_type,address_id,deleted_at) VALUES (?,?,?,?)',
          [id, label, index + 1, deletedAt],
        ),
      );
    }
  });
  afterEach(() => fixture.close());

  it('finds 3 lost mappings from historical current and snapshots, without returning settings or changing data', async () => {
    const before = await db('device_connection_configs').select('*');
    const report = await findLostAddParameterConfigs(db, [
      '--station-id',
      'S2002',
      '--request-id',
      '101',
    ]);
    expect(report).toMatchObject({
      mode: 'read-only',
      checked: 1,
      withCandidates: 1,
      points: [
        {
          stationId: 'S2002',
          requestId: 101,
          missingParameters: old,
          requestedParameters: [added],
          currentConfigs: [{ configId: 4, parameter: added }],
        },
      ],
    });
    if ('skipped' in report.points[0]) throw new Error('Expected a candidate report');
    const prior = report.points[0].priorCandidates;
    expect(prior).toHaveLength(6);
    expect(prior).toContainEqual(
      expect.objectContaining({
        configId: 2,
        source: 'retired-current',
        parameter: old[0],
        addressId: 1,
      }),
    );
    expect(prior).toContainEqual(
      expect.objectContaining({ configId: 1, source: 'snapshot', parameter: old[1], addressId: 2 }),
    );
    expect(JSON.stringify(report)).not.toMatch(/must-not-print|dbPass|settings_json|CO \(%\)/);
    expect(await db('device_connection_configs').select('*')).toEqual(before);
  });

  it('finds canceled requests even if every active configuration was retired', async () => {
    fixture.execute("UPDATE cems_wpms_connection_requests SET status='CANCELED' WHERE id=101");
    fixture.execute(
      'UPDATE device_connection_configs SET deleted_at=? WHERE source_request_id=101',
      [retired],
    );
    const report = await findLostAddParameterConfigs(db, ['--request-no', 'CEMS-101/2569']);
    expect(report.points[0]).toMatchObject({
      status: 'CANCELED',
      missingParameters: old,
      currentConfigs: [],
    });
    expect(report.withCandidates).toBe(1);
  });

  it('distinguishes three channels already restored by a later direct save from missing values', async () => {
    fixture.execute('UPDATE device_connection_configs SET deleted_at=? WHERE id=4', [retired]);
    fixture.execute(
      "INSERT INTO device_connection_configs(id,station_id,device_code,protocol,source_recorded) VALUES (5,'S2002','S2002/01','MSSQL',1)",
    );
    for (const [index, name] of [...old, added].entries()) {
      fixture.execute(
        'INSERT INTO device_measurement_channels(config_id,data_type,address_id) VALUES (5,?,?)',
        [name, index + 1],
      );
    }
    const report = await findLostAddParameterConfigs(db, ['--recent', '10']);
    expect(report).toMatchObject({
      withCandidates: 0,
      withRestoredMappings: 1,
      points: [{ missingParameters: [], restoredParameters: old, priorCandidates: [] }],
    });
  });

  it('ignores explicitly retired channels from before the request, and reports a complete station after recovery', async () => {
    fixture.execute(
      "UPDATE device_measurement_channels SET deleted_at='2026-09-01' WHERE config_id=2",
    );
    const result = await findLostAddParameterConfigs(db, ['--request-id', '101']);
    expect(result.points[0]).toMatchObject({
      priorCandidates: old.map(() => ({ source: 'snapshot' })),
    });
    fixture.execute('UPDATE device_connection_configs SET deleted_at=NULL WHERE id=2');
    fixture.execute('UPDATE device_measurement_channels SET deleted_at=NULL WHERE config_id=2');
    const repaired = await findLostAddParameterConfigs(db, ['--request-id', '101']);
    expect(repaired.points[0]).toMatchObject({ missingParameters: [], priorCandidates: [] });
  });

  it('excludes previous factory ownership and parameters still mapped', async () => {
    fixture.execute(
      "INSERT INTO device_measurement_channels(config_id,data_type,address_id) VALUES (4,'o2 (%)',2)",
    );
    const report = await findLostAddParameterConfigs(db, ['--recent', '1']);
    expect(report.points[0]).toMatchObject({ missingParameters: [old[0], old[2]] });
    fixture.execute('UPDATE cems_wpms_connection_requests SET eligible_factory_id=20 WHERE id=102');
    expect((await findLostAddParameterConfigs(db, ['--station-id', 'S2002'])).withCandidates).toBe(
      0,
    );
    fixture.execute('UPDATE cems_wpms_connection_requests SET eligible_factory_id=20 WHERE id=101');
    expect((await findLostAddParameterConfigs(db, ['--station-id', 'S2002'])).checked).toBe(0);
  });

  it('refuses unbounded scans, apply mode and invalid IDs', async () => {
    for (const args of [
      [],
      ['--recent', '51'],
      ['--request-id', '0'],
      ['--station-id', 'S2002', '--apply'],
    ]) {
      await expect(findLostAddParameterConfigs(db, args)).rejects.toThrow();
    }
  });
});
