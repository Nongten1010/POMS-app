import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import request from 'supertest';
import { createApp } from '../../src/app';
import { env } from '../../src/config/env';
import { connectionRequestsRepository } from '../../src/modules/connection-requests/connection-requests.repository';
import type { DeviceConfigFormDetailDTO } from '../../src/modules/connection-requests/connection-requests.types';
import type { IntegrationDeviceConfigsResponseDTO } from '../../src/modules/integrations/integration-device-configs.types';
import { createDeviceConfigApiFixture } from '../helpers/device-config-api-fixture';
import { signTestAccessToken } from '../helpers/live-authorization-fixture';

const stationId = 'S2002';
const oldCode = 'S2002/01';
const newCode = 'S2002/02';
const original = ['CO (ppm)', 'NOx (ppm)', 'O2 (%)'];
const added = 'SO2 (ppm)';
const settings = { comPort: 'COM3', slaveId: 7, baudRate: 9600, quantity: 4 };
const oldChannels = original.map((dataType, index) => ({
  dataType,
  addressId: index + 1,
  valueRange: { min: 0, max: 200 },
  alertLow: 0,
  alertHigh: 120,
  scaleMin: -2,
  scaleMax: 180,
  gain: 1.25,
  offset: 0,
  oxygenCorrection7Percent: index === 0,
  encoding: 'UNSIGNED',
  valueFormat: 'CURRENT',
  status: 'Normal',
}));
const schedule = {
  selectedParameters: [original[0]],
  startAt: '2026-12-24 08:00:00',
  endAt: '2026-12-24 09:00:00',
  status: 'Maintenance',
};
const previousConfig = {
  stationId,
  deviceCode: oldCode,
  protocol: 'DCON_ASCII',
  settings,
  channels: oldChannels,
  statusManagement: { schedules: [schedule] },
};
const requests = '/api/v1/cems-wpms-requests';
const endpoint = `${requests}/101/device-configs`;
const previousEndpoint = `${requests}/102/device-configs`;
const currentEndpoint = `/api/v1/connected-measurement-points/${stationId}/device-configs`;
const fixtureKey = 'add-parameter-device-fixture';

function delta(deviceCode: string) {
  return {
    stationId,
    deviceCode,
    protocol: 'DCON_ASCII',
    settings: deviceCode === oldCode ? {} : { comPort: 'COM9', slaveId: 8 },
    channels: [{ dataType: added, addressId: 4, status: 'Normal' }],
    statusManagement: { schedules: [] },
  };
}

function instruments(names: string[]): string {
  return JSON.stringify({ parameters: names.map((parameter) => ({ parameter })) });
}

describe('ADD_PARAMETER device settings for three live channels and one addition', () => {
  let fixture: Awaited<ReturnType<typeof createDeviceConfigApiFixture>>;
  let app: ReturnType<typeof createApp>;
  let token: string;
  const previousKey = process.env.DEVICE_CONFIG_API_KEYS;
  const previousAccess = env.ELIGIBLE_OPERATOR_ACCESS_ENABLED;

  beforeEach(async () => {
    fixture = await createDeviceConfigApiFixture();
    env.ELIGIBLE_OPERATOR_ACCESS_ENABLED = false;
    fixture.execute('CREATE TABLE factories (id, fid, code, juristic_id, deleted_at)');
    fixture.execute(
      'CREATE TABLE eligible_factories (id, source_factory_id, factory_registration_no_new, factory_registration_no_old, deleted_at)',
    );
    fixture.execute('CREATE TABLE user_juristics (juristic_id, user_id, revoked_at)');
    fixture.execute('CREATE TABLE user_factory_access (factory_id, user_id, revoked_at)');
    fixture.execute("INSERT INTO factories (id, fid) VALUES (1, 'fixture-factory')");
    fixture.execute('INSERT INTO user_factory_access (factory_id, user_id) VALUES (1, 42)');
    fixture.execute(
      "UPDATE cems_wpms_connection_requests SET request_type='ADD_PARAMETER' WHERE id=101",
    );
    fixture.execute(
      "UPDATE cems_wpms_connection_requests SET status='WAITING_CONNECTION' WHERE id=102",
    );
    fixture.execute(
      'UPDATE cems_wpms_measurement_points SET point_code=?, parameters_json=?, instruments_json=?, details_json=? WHERE request_id=101',
      [
        stationId,
        JSON.stringify([added]),
        instruments([added]),
        JSON.stringify({ requestedParameters: [added], connectedParameters: original }),
      ],
    );
    fixture.execute(
      'UPDATE cems_wpms_measurement_points SET parameters_json=?, instruments_json=? WHERE request_id=102',
      [JSON.stringify(original), instruments(original)],
    );
    fixture.execute(
      'UPDATE cems_wpms_connected_measurement_points SET parameters_json=?, instruments_json=? WHERE id=301',
      [JSON.stringify(original), instruments(original)],
    );
    token = signTestAccessToken({
      sub: '42',
      userType: 'operator',
      roles: ['factory_operator'],
      scopes: {
        'cems_wpms_requests:view': 'OWN_FACTORY',
        'cems_wpms_requests:edit': 'OWN_FACTORY',
      },
    });
    process.env.DEVICE_CONFIG_API_KEYS = fixtureKey;
    app = createApp();
    // Seed through a different request so the old snapshot and live copy both exist.
    await save(previousConfig, previousEndpoint);
    fixture.execute("UPDATE cems_wpms_connection_requests SET status='CONNECTED' WHERE id=102");
  });

  afterEach(() => {
    fixture?.close();
    jest.restoreAllMocks();
    env.ELIGIBLE_OPERATOR_ACCESS_ENABLED = previousAccess;
    if (previousKey === undefined) delete process.env.DEVICE_CONFIG_API_KEYS;
    else process.env.DEVICE_CONFIG_API_KEYS = previousKey;
  });

  async function save(body: object, url = endpoint) {
    const response = await request(app).post(url).auth(token, { type: 'bearer' }).send(body);
    expect({ status: response.status, error: response.body.error }).toEqual({ status: 201 });
  }

  async function form(url = endpoint): Promise<DeviceConfigFormDetailDTO> {
    const response = await request(app)
      .get(url)
      .auth(token, { type: 'bearer' })
      .query({ stationId });
    expect(response.status).toBe(200);
    return response.body.data;
  }

  async function worker(): Promise<IntegrationDeviceConfigsResponseDTO> {
    const response = await request(app)
      .get(`/api/v1/integrations/device-configs/${stationId}`)
      .set('X-API-Key', fixtureKey);
    expect(response.status).toBe(200);
    return response.body.data;
  }

  async function cancel() {
    const response = await request(app)
      .post(`${requests}/101/cancel`)
      .auth(token, { type: 'bearer' })
      .send({});
    expect(response.status).toBe(200);
    expect(response.body.data.status).toBe('CANCELED');
  }

  it('prefills the original values and adds one blank mapping without saving it', async () => {
    const before = await worker();
    const loaded = await form();
    expect(loaded.parameterOptions).toHaveLength(4);
    expect(loaded.parameterOptions).toEqual(expect.arrayContaining([...original, added]));
    expect(loaded.parameterMappings).toHaveLength(4);
    expect(loaded.parameterMappings).toEqual(
      expect.arrayContaining([
        ...original.map((parameter, index) =>
          expect.objectContaining({ parameter, addressId: String(index + 1), deviceCode: oldCode }),
        ),
        expect.objectContaining({ parameter: added, addressId: '' }),
      ]),
    );
    expect(loaded.rawConfigs.channels).toHaveLength(3);
    expect(loaded.statusManagement.schedules).toEqual([schedule]);
    expect(await worker()).toEqual(before);
  });

  it('preserves POMS Box addresses 1–3 when only Flow Rate at address 4 is submitted', async () => {
    const parameters = ['NOx (ppm)', 'O2 (%)', 'Temp. (C°)'];
    const flow = 'Flow Rate (m3/hr)';
    fixture.execute(
      'UPDATE cems_wpms_connected_measurement_points SET parameters_json=?, instruments_json=? WHERE id=301',
      [JSON.stringify(parameters), instruments(parameters)],
    );
    fixture.execute(
      'UPDATE cems_wpms_measurement_points SET parameters_json=?, instruments_json=? WHERE request_id=101',
      [JSON.stringify([flow]), instruments([flow])],
    );
    const box = { stationId, deviceCode: oldCode, protocol: 'POMS_BOX', settings: {} };
    await save(
      {
        ...box,
        channels: parameters.map((dataType, i) => ({
          dataType,
          addressId: i + 1,
          status: 'Normal',
        })),
      },
      currentEndpoint,
    );
    const before = await worker();
    expect(before.parameterConfigs.map(({ addressId }) => addressId)).toEqual([1, 2, 3]);
    const payload = { ...box, channels: [{ dataType: flow, addressId: 4, status: 'Normal' }] };
    await save(payload);
    await save(payload);
    const expected = [
      ...before.parameterConfigs,
      expect.objectContaining({ parameter: flow, addressId: 4 }),
    ];
    expect((await worker()).parameterConfigs).toEqual(expected);
    expect((await form()).rawConfigs.channels.map(({ addressId }) => addressId)).toEqual([
      1, 2, 3, 4,
    ]);
    await cancel();
    expect(await worker()).toEqual(before);
  });

  it('rolls back the cancellation if the original device history is incomplete', async () => {
    await save(delta(oldCode));
    const saved = await worker();
    fixture.execute(
      `UPDATE device_connection_configs SET add_parameter_base_json=?
      WHERE request_id IS NULL AND source_request_id=101 AND deleted_at IS NULL`,
      [JSON.stringify({ pointId: 301, configId: 999999, channelIds: [1, 2, 3] })],
    );
    const response = await request(app)
      .post(`${requests}/101/cancel`)
      .auth(token, { type: 'bearer' })
      .send({});
    expect(response.status).toBe(409);
    expect(await worker()).toEqual(saved);
    expect((await form()).parameterMappings).toHaveLength(4);
  });

  it.each([oldCode, newCode])(
    'keeps existing settings when saving only the new channel on %s, resubmitting and canceling',
    async (deviceCode) => {
      const before = await worker();
      const snapshot = await form(previousEndpoint);
      expect(before.parameterConfigs[0].oxygenCorrection7Percent).toBe(true);
      await save(deviceCode === oldCode ? delta(deviceCode) : { configs: [delta(deviceCode)] });
      const after = await worker();
      expect(after.deviceConfigs).toHaveLength(deviceCode === oldCode ? 1 : 2);
      expect(after.deviceConfigs).toContainEqual(
        expect.objectContaining({ deviceCode: oldCode, ...settings }),
      );
      expect(after.parameterConfigs).toHaveLength(4);
      expect(after.parameterConfigs).toEqual(
        expect.arrayContaining([
          ...before.parameterConfigs,
          expect.objectContaining({ parameter: added, deviceCode, addressId: 4 }),
        ]),
      );
      expect(after.statusSchedules).toEqual(before.statusSchedules);
      const reloaded = await form();
      expect(reloaded.parameterMappings).toHaveLength(4);
      expect(reloaded.rawConfigs.channels).toHaveLength(4);
      expect(reloaded.statusManagement.schedules).toEqual([schedule]);
      await save({ config: reloaded.rawConfigs });
      expect((await form()).rawConfigs).toEqual(reloaded.rawConfigs);
      expect(await worker()).toEqual(after);
      await cancel();
      expect(await worker()).toEqual(before);
      expect((await form(currentEndpoint)).rawConfigs).toEqual(snapshot.rawConfigs);
      expect(await form(previousEndpoint)).toEqual(snapshot);
    },
  );

  it('uses the latest direct settings, even when the original request snapshot is older', async () => {
    const channels = oldChannels.map((channel) => ({
      ...channel,
      addressId: channel.addressId + 10,
    }));
    await save({ ...previousConfig, channels }, currentEndpoint);
    const before = await worker();
    expect(before.parameterConfigs.map((row) => row.addressId)).toEqual([11, 12, 13]);
    expect((await form()).rawConfigs.channels.map((row) => row.addressId)).toEqual([11, 12, 13]);
    await save(delta(oldCode));
    expect((await worker()).parameterConfigs).toEqual(
      expect.arrayContaining(before.parameterConfigs),
    );
    await cancel();
    expect(await worker()).toEqual(before);
    expect((await form(previousEndpoint)).rawConfigs.channels.map((row) => row.addressId)).toEqual([
      1, 2, 3,
    ]);
  });

  it('returns a request config ID that still resolves to the merged channels after confirmation', async () => {
    await save(delta(oldCode));
    const saved = await form();
    const single = `${endpoint}/${saved.connectionForms[0].configId}`;
    expect(saved.parameterMappings).toHaveLength(4);
    expect((await form(single)).parameterMappings).toEqual(saved.parameterMappings);
    fixture.execute(
      "UPDATE cems_wpms_connection_requests SET status='CONNECTION_CONFIRMED' WHERE id=101",
    );
    expect((await form(single)).parameterMappings).toEqual(saved.parameterMappings);
    expect((await form()).rawConfigs).toEqual(saved.rawConfigs);
  });

  it('keeps one unnamed legacy device across a generated-code round trip and cancellation', async () => {
    // An installation predating snapshots has neither a device code nor a known source.
    fixture.execute("UPDATE device_connection_configs SET station_id='S9999' WHERE request_id=102");
    fixture.execute(`
      UPDATE device_connection_configs SET device_code=NULL, source_recorded=0, source_request_id=NULL
      WHERE request_id IS NULL
    `);
    const before = await worker();
    expect(before.parameterConfigs).toHaveLength(3);
    const { rawConfigs } = await form();
    expect(rawConfigs.device).toHaveLength(1);
    expect(rawConfigs.device[0].deviceCode).toBe(oldCode);
    await save({
      config: {
        ...rawConfigs,
        channels: [...rawConfigs.channels, { deviceCode: oldCode, dataType: added, addressId: 4 }],
      },
    });
    const saved = await worker();
    expect(saved.deviceConfigs).toEqual(before.deviceConfigs);
    expect(saved.parameterConfigs).toHaveLength(4);
    expect(saved.parameterConfigs).toEqual(expect.arrayContaining(before.parameterConfigs));
    expect((await form()).connectionForms).toHaveLength(1);
    await cancel();
    expect(await worker()).toEqual(before);
  });

  it('moves the newly requested channel to a different device on retry without duplicating it', async () => {
    const before = await worker();
    await save(delta(oldCode));
    await save(delta(newCode));
    const moved = await worker();
    expect(moved.parameterConfigs).toHaveLength(4);
    expect(moved.parameterConfigs).toEqual(
      expect.arrayContaining([
        ...before.parameterConfigs,
        expect.objectContaining({ parameter: added, addressId: 4, deviceCode: newCode }),
      ]),
    );
    expect((await form()).parameterMappings).toHaveLength(4);
    await cancel();
    expect(await worker()).toEqual(before);
  });

  it('protects the old channels from blank rows and rejects unrelated parameters atomically', async () => {
    const before = await worker();
    const input = delta(oldCode);
    await save({
      ...input,
      channels: [...original.map((dataType) => ({ dataType, addressId: null })), ...input.channels],
    });
    const saved = await worker();
    expect(saved.parameterConfigs).toHaveLength(4);
    expect(saved.parameterConfigs).toEqual(expect.arrayContaining(before.parameterConfigs));
    const rejected = await request(app)
      .post(endpoint)
      .auth(token, { type: 'bearer' })
      .send({ ...input, channels: [{ dataType: 'CO (%)', addressId: 5 }] });
    expect(rejected.status).toBe(400);
    expect(await worker()).toEqual(saved);
    await cancel();
    expect(await worker()).toEqual(before);
  });

  it('does not turn an empty schedule in a resubmitted form into a Normal override', async () => {
    await save({ ...previousConfig, statusManagement: { schedules: [] } }, currentEndpoint);
    const before = await worker();
    expect(before.statusSchedules).toEqual([]);
    const { rawConfigs } = await form();
    expect(rawConfigs.statusManagement.schedules).toEqual([]);
    await save({
      config: {
        ...rawConfigs,
        channels: [...rawConfigs.channels, { deviceCode: oldCode, dataType: added, addressId: 4 }],
      },
    });
    const reloaded = await form();
    expect(reloaded.rawConfigs.channels).toHaveLength(4);
    await save({ config: reloaded.rawConfigs });
    expect((await worker()).statusSchedules).toEqual([]);
    await cancel();
    expect(await worker()).toEqual(before);
  });

  it('blocks reading and saving when the live point no longer belongs to the same factory', async () => {
    const before = await worker();
    fixture.execute(
      'UPDATE cems_wpms_connected_measurement_points SET eligible_factory_id=99 WHERE id=301',
    );
    const read = await request(app)
      .get(endpoint)
      .auth(token, { type: 'bearer' })
      .query({ stationId });
    const write = await request(app)
      .post(endpoint)
      .auth(token, { type: 'bearer' })
      .send(delta(oldCode));
    for (const response of [read, write]) {
      expect(response.status).toBe(409);
      expect(response.body.error.details.reason).toBe('ADD_PARAMETER_POINT_OWNERSHIP_INVALID');
    }
    expect(await worker()).toEqual(before);
  });

  it('does not overwrite another pending request or restore its stale baseline', async () => {
    fixture.execute(`
      INSERT INTO cems_wpms_connection_requests
        (id, request_type, request_no, factory_id, eligible_factory_id, system_type, status, created_by, created_at, updated_at)
      SELECT 103, request_type, 'CEMS-103/2569', factory_id, eligible_factory_id, system_type, status, created_by, created_at, updated_at
      FROM cems_wpms_connection_requests WHERE id=101
    `);
    fixture.execute(`
      INSERT INTO cems_wpms_measurement_points (id, request_id, point_code, point_type, point_name, parameters_json)
      SELECT 203, 103, point_code, point_type, point_name, parameters_json
      FROM cems_wpms_measurement_points WHERE request_id=101
    `);
    const before = await worker();
    await save(delta(oldCode));
    const saved = await worker();
    const other = await request(app)
      .post(`${requests}/103/device-configs`)
      .auth(token, { type: 'bearer' })
      .send(delta(newCode));
    expect(other.status).toBe(409);
    expect(await worker()).toEqual(saved);
    await cancel();
    expect(await worker()).toEqual(before);
  });

  it('restores the original device when an unanswered addition times out', async () => {
    const before = await worker();
    await save(delta(oldCode));
    fixture.execute('UPDATE cems_wpms_connection_requests SET connection_due_at=? WHERE id=101', [
      '2026-12-24T00:00:00.000Z',
    ]);
    await expect(
      connectionRequestsRepository.autoCancelExpiredWaitingConnectionRequests(
        '2026-12-25T00:00:00.000Z',
      ),
    ).resolves.toBe(1);
    expect(await worker()).toEqual(before);
  });

  it('does not undo an independent current edit made after the addition', async () => {
    await save(delta(oldCode));
    await save({ ...previousConfig, settings: { ...settings, comPort: 'COM7' } }, currentEndpoint);
    const updated = await worker();
    expect(updated.deviceConfigs[0].comPort).toBe('COM7');
    await cancel();
    expect(await worker()).toEqual(updated);
  });
});
