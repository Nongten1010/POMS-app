import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { createApp } from '../../src/app';
import { createDeviceConfigApiFixture } from '../helpers/device-config-api-fixture';
import { signTestAccessToken } from '../helpers/live-authorization-fixture';

const requestConfigPath = '/api/v1/cems-wpms-requests/101/device-configs';
const requestStationId = 'S2001';
const workerApiKey = 'fixture-worker-key';

describe('per-parameter 7% oxygen correction', () => {
  let fixture: Awaited<ReturnType<typeof createDeviceConfigApiFixture>>;
  let app: ReturnType<typeof createApp>;
  let token: string;
  const originalWorkerApiKeys = process.env.DEVICE_CONFIG_API_KEYS;

  beforeEach(async () => {
    fixture = await createDeviceConfigApiFixture();
    process.env.DEVICE_CONFIG_API_KEYS = workerApiKey;
    app = createApp();
    token = signTestAccessToken({
      sub: '42',
      userType: 'officer',
      roles: ['monitoring_kpm'],
      scopes: { 'cems_wpms_requests:view': 'ALL', 'cems_wpms_requests:edit': 'ALL' },
    });
  });

  afterEach(() => {
    fixture?.close();
    if (originalWorkerApiKeys === undefined) delete process.env.DEVICE_CONFIG_API_KEYS;
    else process.env.DEVICE_CONFIG_API_KEYS = originalWorkerApiKeys;
    jest.restoreAllMocks();
  });

  it('roundtrips independent CEMS parameter choices through the request device form', async () => {
    const channels = [
      { dataType: 'CO (ppm)', oxygenCorrection7Percent: true },
      { dataType: 'CO2 (ppm)', oxygenCorrection7Percent: false },
    ];
    const saved = await request(app)
      .post(requestConfigPath)
      .auth(token, { type: 'bearer' })
      .send({ stationId: requestStationId, protocol: 'MODBUS_TCP', channels });
    expect(saved.status).toBe(201);
    expect(saved.body.data.channels).toMatchObject(channels);

    const loaded = await request(app)
      .get(requestConfigPath)
      .query({ stationId: requestStationId })
      .auth(token, { type: 'bearer' });
    expect(loaded.status).toBe(200);
    expect(loaded.body.data.rawConfigs.channels).toMatchObject(channels);
    expect(loaded.body.data.parameterMappings).toMatchObject([
      { parameter: 'CO (ppm)', oxygenCorrection7Percent: true },
      { parameter: 'CO2 (ppm)', oxygenCorrection7Percent: false },
    ]);
  });

  it.each(['P2002', 'WEMS-2002/2569'])(
    'returns saved and omitted choices to the Worker for WPMS station %s',
    async (stationId) => {
      const parameters = JSON.stringify(['COD (mg/l)', 'BOD (mg/l)']);
      fixture.execute('UPDATE cems_wpms_connection_requests SET system_type = ? WHERE id = 102', [
        'WPMS',
      ]);
      fixture.execute(
        'UPDATE cems_wpms_measurement_points SET point_code = ?, point_type = ?, parameters_json = ? WHERE id = 202',
        [stationId, 'WASTEWATER', parameters],
      );
      fixture.execute(
        'UPDATE cems_wpms_connected_measurement_points SET point_code = ?, point_type = ?, system_type = ?, parameters_json = ? WHERE id = 301',
        [stationId, 'WASTEWATER', 'WPMS', parameters],
      );
      const firstDevice = { deviceCode: `${stationId}/01`, protocol: 'MODBUS_TCP' };
      const secondDevice = { deviceCode: `${stationId}/02`, protocol: 'DCON_ASCII' };
      const channels = [
        {
          deviceCode: firstDevice.deviceCode,
          dataType: 'COD (mg/l)',
          oxygenCorrection7Percent: true,
        },
        { deviceCode: secondDevice.deviceCode, dataType: 'BOD (mg/l)' },
      ];
      const configPath = `/api/v1/connected-measurement-points/${stationId}/device-configs`;
      const saved = await request(app)
        .post(configPath)
        .auth(token, { type: 'bearer' })
        .send({ config: { stationId, device: [firstDevice, secondDevice], channels } });
      expect(saved.status).toBe(201);

      const expected = [
        {
          deviceCode: firstDevice.deviceCode,
          parameter: 'COD (mg/l)',
          oxygenCorrection7Percent: true,
        },
        {
          deviceCode: secondDevice.deviceCode,
          parameter: 'BOD (mg/l)',
          oxygenCorrection7Percent: false,
        },
      ];
      const expectedMappings = expect.arrayContaining(
        expected.map((row) => expect.objectContaining(row)),
      );
      const loaded = await request(app).get(configPath).auth(token, { type: 'bearer' });
      expect(loaded.status).toBe(200);
      expect(loaded.body.data.parameterMappings).toHaveLength(2);
      expect(loaded.body.data.parameterMappings).toEqual(expectedMappings);

      for (const pathStationId of new Set([stationId, encodeURIComponent(stationId)])) {
        const response = await request(app)
          .get(`/api/v1/integrations/device-configs/${pathStationId}`)
          .set('X-API-Key', workerApiKey);
        expect(response.status).toBe(200);
        expect(response.body.data.parameterConfigs).toHaveLength(2);
        expect(response.body.data.parameterConfigs).toEqual(expectedMappings);
      }
    },
  );

  it('defaults a previously enabled choice to false when a batch replacement omits it', async () => {
    const post = (configs: unknown[]) =>
      request(app).post(requestConfigPath).auth(token, { type: 'bearer' }).send({ configs });
    const config = {
      stationId: requestStationId,
      protocol: 'MODBUS_RTU',
      deviceCode: 'S2001/01',
    };
    const otherDevice = {
      ...config,
      deviceCode: 'S2001/02',
      channels: [{ dataType: 'CO (ppm)', oxygenCorrection7Percent: true }],
    };
    const enabled = await post([
      { ...config, channels: [{ dataType: 'CO (ppm)', oxygenCorrection7Percent: true }] },
      otherDevice,
    ]);
    expect(enabled.status).toBe(201);

    const replaced = await post([{ ...config, channels: [{ dataType: 'CO (ppm)' }] }, otherDevice]);
    expect(replaced.status).toBe(201);
    const channels = replaced.body.data.channels;
    expect(channels).toHaveLength(2);
    expect(channels).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ deviceCode: 'S2001/01', oxygenCorrection7Percent: false }),
        expect.objectContaining({ deviceCode: 'S2001/02', oxygenCorrection7Percent: true }),
      ]),
    );
  });

  it('rejects non-booleans without replacing the saved config', async () => {
    const post = (oxygenCorrection7Percent: unknown) =>
      request(app)
        .post(requestConfigPath)
        .auth(token, { type: 'bearer' })
        .send({
          stationId: requestStationId,
          protocol: 'MODBUS_TCP',
          channels: [{ dataType: 'CO (ppm)', oxygenCorrection7Percent }],
        });
    const saved = await post(true);
    expect(saved.status).toBe(201);
    for (const value of [null, 'true', 1]) {
      const invalid = await post(value);
      expect(invalid.status).toBe(400);
      expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
    }
    const loaded = await request(app)
      .get(requestConfigPath)
      .query({ stationId: requestStationId })
      .auth(token, { type: 'bearer' });
    expect(loaded.status).toBe(200);
    expect(loaded.body.data.rawConfigs.channels).toMatchObject([
      { dataType: 'CO (ppm)', oxygenCorrection7Percent: true },
    ]);
  });

  it('returns false for a legacy stored channel with no oxygen correction value', async () => {
    fixture.execute(
      'INSERT INTO device_connection_configs (id, request_id, station_id, protocol, settings_json, created_by) VALUES (?, ?, ?, ?, ?, ?)',
      [501, 101, requestStationId, 'MODBUS_TCP', '{}', 42],
    );
    fixture.execute(
      'INSERT INTO device_measurement_channels (config_id, data_type) VALUES (?, ?)',
      [501, 'CO (ppm)'],
    );
    const loaded = await request(app)
      .get(requestConfigPath)
      .query({ stationId: requestStationId })
      .auth(token, { type: 'bearer' });
    expect(loaded.status).toBe(200);
    expect(loaded.body.data.rawConfigs.channels).toMatchObject([
      { dataType: 'CO (ppm)', oxygenCorrection7Percent: false },
    ]);
  });

  it('roundtrips a large channel config through the shared device-connections API', async () => {
    const channels = Array.from({ length: 125 }, (_, index) => ({
      dataType: `Fixture parameter ${index + 1} (ppm)`,
      oxygenCorrection7Percent: index % 2 === 0,
    }));
    const saved = await request(app)
      .post('/api/v1/device-connections')
      .auth(token, { type: 'bearer' })
      .send({ stationId: 'S2002', protocol: 'MODBUS_TCP', channels });
    expect(saved.status).toBe(201);
    const loaded = await request(app).get(saved.headers.location).auth(token, { type: 'bearer' });
    expect(loaded.status).toBe(200);
    expect(loaded.body.data.channels).toMatchObject(channels);
  });
});
