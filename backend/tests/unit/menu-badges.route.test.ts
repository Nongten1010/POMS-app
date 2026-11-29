import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { createApp } from '../../src/app';
import { authService } from '../../src/modules/auth/auth.service';
import { db } from '../../src/config/database';
import { UnauthorizedError } from '../../src/shared/errors/AppError';
import { signAccessToken } from '../../src/shared/utils/jwt';
import type { AuthenticatedUser } from '../../src/shared/types/express';
import { chatRepository } from '../../src/modules/chat/chat.repository';
import { getChatAccess } from '../../src/modules/chat/chat.access';
import { createChatSqlFixture, type ChatSqlFixture } from '../helpers/chat-sql-fixture';
import { createKnexSqliteFixture, type KnexSqliteFixture } from '../helpers/knex-sqlite-fixture';

jest.mock('../../src/config/logger', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));

const emptyBadges = {
  factories: false,
  connection: false,
  kwp_forms: false,
  bod_cod_errors: false,
  eligible_factories: false,
  notifications: false,
  chat: false,
};
let chatFixture: ChatSqlFixture | undefined;
let bodCodFixture: KnexSqliteFixture | undefined;
let current: AuthenticatedUser;
let token: string;

beforeEach(() => {
  current = { id: 42, userType: 'officer', roles: ['diw_central'], scopes: {} };
  token = signAccessToken({
    sub: '42',
    userType: 'officer',
    roles: ['admin'],
    scopes: { 'factories:view': 'ALL', 'factories:approve': 'ALL' },
  });
  jest
    .spyOn(authService, 'getAuthorizationContext')
    .mockImplementation(async () => structuredClone(current));
});
afterEach(() => {
  chatFixture?.close();
  chatFixture = undefined;
  bodCodFixture?.close();
  bodCodFixture = undefined;
  jest.restoreAllMocks();
});

async function seedBodCodBadgeReport(
  track: 'CENTRAL' | 'REGIONAL',
  roleLabel: string,
): Promise<KnexSqliteFixture> {
  const province =
    track === 'CENTRAL'
      ? { name_th: 'กรุงเทพมหานคร', region: 'ภาคกลาง' }
      : { name_th: 'ระยอง', region: 'ภาคตะวันออก' };
  bodCodFixture = await createKnexSqliteFixture(
    db,
    {
      bod_cod_deviation_reports: [
        {
          id: 101,
          factory_id: 1,
          factory_registration_no: 'R-101',
          province_name: province.name_th,
          approval_track: track,
          status: 'WAITING_APPROVAL',
          deleted_at: null,
        },
      ],
      bod_cod_approval_steps: [
        {
          id: 201,
          report_id: 101,
          track,
          role_code: 'APPROVER',
          role_label: roleLabel,
          status: 'PENDING',
          is_current: true,
          deleted_at: null,
        },
      ],
      provinces: [province],
    },
    {
      factories: ['id', 'fid', 'code', 'industrial_estate_id'],
      eligible_factories: ['id', 'factory_registration_no_new', 'source_factory_id', 'deleted_at'],
      industrial_estates: ['id'],
    },
  );
  bodCodFixture.execute('CREATE VIEW factory_access_identities AS SELECT * FROM factories');
  bodCodFixture.execute(
    'CREATE VIEW current_eligible_factories AS SELECT * FROM eligible_factories',
  );
  return bodCodFixture;
}

describe('GET /api/v1/me/menu-badges', () => {
  it('returns exactly seven boolean keys for the current account without menu access', async () => {
    const response = await request(createApp())
      .get('/api/v1/me/menu-badges')
      .auth(token, { type: 'bearer' });
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ success: true, data: emptyBadges });
    expect(response.headers['cache-control']).toBe('private, no-store');
    expect(authService.getAuthorizationContext).toHaveBeenCalledWith(42, { userType: 'officer' });
  });

  it('reflects the latest Chat sender, ignores closed tickets and reloads Chat permissions', async () => {
    chatFixture = await createChatSqlFixture(db);
    const operator = getChatAccess({
      id: 101,
      userType: 'operator',
      roles: ['factory_operator'],
      scopes: { 'chat:view': 'OWN_FACTORY', 'chat:ask': 'OWN_FACTORY' },
    });
    current = {
      id: 201,
      userType: 'officer',
      roles: ['diw_central'],
      scopes: { 'chat:view': 'ALL', 'chat:answer': 'ALL' },
    };
    const officer = getChatAccess(current);
    const { ticket } = await chatRepository.createTicket(
      operator,
      { eligibleFactoryId: 10, measurementPoint: null, topicCode: 'other', message: 'คำถาม' },
      'badge-http-question',
    );
    const app = createApp();
    const read = () => request(app).get('/api/v1/me/menu-badges').auth(token, { type: 'bearer' });
    expect((await read()).body).toEqual({
      success: true,
      data: { ...emptyBadges, chat: true },
    });
    await chatRepository.sendMessage(officer, ticket.id, 'คำตอบ', 'badge-http-answer');
    expect((await read()).body.data.chat).toBe(false);
    current = {
      id: 101,
      userType: 'operator',
      roles: ['factory_operator'],
      scopes: { 'chat:view': 'OWN_FACTORY' },
    };
    expect((await read()).body.data.chat).toBe(true);
    current.scopes = {};
    expect((await read()).body.data.chat).toBe(false);
    current.scopes = { 'chat:view': 'OWN_FACTORY' };
    await chatRepository.closeTicket(officer, ticket.id);
    expect((await read()).body.data.chat).toBe(false);
  });

  it('shows a pending regional BOD/COD report only to the regional approval queue', async () => {
    await seedBodCodBadgeReport('REGIONAL', 'ผอ.ศูนย์ (อนุมัติ)');
    current = {
      id: 42,
      userType: 'officer',
      roles: ['kpm_director'],
      scopes: { 'bod_cod_errors:view': 'ALL', 'bod_cod_errors:approve': 'ALL' },
    };
    const app = createApp();
    const read = () => request(app).get('/api/v1/me/menu-badges').auth(token, { type: 'bearer' });
    expect((await read()).body).toEqual({ success: true, data: emptyBadges });

    current.roles = ['center_director'];
    expect((await read()).body).toEqual({
      success: true,
      data: { ...emptyBadges, bod_cod_errors: true },
    });
  });

  it.each(['view', 'approve'] as const)(
    'limits the central BOD/COD approval queue to its %s scope',
    async (permission) => {
      await seedBodCodBadgeReport('CENTRAL', 'ผอ.กฝม. (อนุมัติ)');
      const scopeKey = `bod_cod_errors:${permission}`;
      current = {
        id: 42,
        userType: 'officer',
        roles: ['kpm_director'],
        scopes: {
          'bod_cod_errors:view': 'ALL',
          'bod_cod_errors:approve': 'ALL',
          [scopeKey]: 'IN_PROVINCE',
        },
        scopeDetails: { [scopeKey]: { scope: 'IN_PROVINCE', province: 'ระยอง' } },
      };
      const app = createApp();
      const read = () => request(app).get('/api/v1/me/menu-badges').auth(token, { type: 'bearer' });
      expect((await read()).body).toEqual({ success: true, data: emptyBadges });

      current.scopeDetails = { [scopeKey]: { scope: 'IN_PROVINCE', province: 'กรุงเทพมหานคร' } };
      expect((await read()).body).toEqual({
        success: true,
        data: { ...emptyBadges, bod_cod_errors: true },
      });
    },
  );

  it('excludes legacy or inactive approver steps from the central BOD/COD approval queue', async () => {
    const fixture = await seedBodCodBadgeReport('CENTRAL', 'ผอ.กวภ. (อนุมัติ)');
    current.roles = ['kpm_director'];
    current.scopes = { 'bod_cod_errors:view': 'ALL', 'bod_cod_errors:approve': 'ALL' };
    const app = createApp();
    const read = () => request(app).get('/api/v1/me/menu-badges').auth(token, { type: 'bearer' });
    expect((await read()).body).toEqual({ success: true, data: emptyBadges });

    fixture.execute(
      'UPDATE bod_cod_approval_steps SET role_label = ?, is_current = ? WHERE id = ?',
      ['ผอ.กฝม. (อนุมัติ)', false, 201],
    );
    expect((await read()).body).toEqual({ success: true, data: emptyBadges });
    fixture.execute('UPDATE bod_cod_approval_steps SET is_current = ? WHERE id = ?', [true, 201]);
    expect((await read()).body).toEqual({
      success: true,
      data: { ...emptyBadges, bod_cod_errors: true },
    });
  });

  it.each([undefined, 'invalid.signature.token'])(
    'requires valid authentication (%s)',
    async (value) => {
      const pending = request(createApp()).get('/api/v1/me/menu-badges');
      if (value) pending.auth(value, { type: 'bearer' });
      const response = await pending;
      expect(response.status).toBe(401);
      expect(response.body).toMatchObject({ success: false, error: { code: 'UNAUTHORIZED' } });
      expect(authService.getAuthorizationContext).not.toHaveBeenCalled();
    },
  );

  it('rejects a suspended account with an existing token', async () => {
    jest
      .mocked(authService.getAuthorizationContext)
      .mockRejectedValue(new UnauthorizedError('Account unavailable'));
    const response = await request(createApp())
      .get('/api/v1/me/menu-badges')
      .auth(token, { type: 'bearer' });
    expect(response.status).toBe(401);
  });

  it('ignores supplied user, role, scope and pagination instead of trusting them', async () => {
    const response = await request(createApp())
      .get('/api/v1/me/menu-badges?userId=999&roleCode=admin&scope=ALL&page=2')
      .auth(token, { type: 'bearer' });
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ success: true, data: emptyBadges });
  });

  it('returns a generic error when badge queries fail instead of reporting no work', async () => {
    current.scopes = { 'factories:view': 'ALL', 'factories:approve': 'ALL' };
    jest.spyOn(db.client, 'runner').mockImplementation(() => ({
      run: async () => {
        throw new Error('private SQL connection details');
      },
    }));
    const response = await request(createApp())
      .get('/api/v1/me/menu-badges')
      .auth(token, { type: 'bearer' });
    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred' },
    });
    expect(JSON.stringify(response.body)).not.toContain('SQL');
  });

  it('reloads permissions and checks current data on each call using the same token', async () => {
    jest.spyOn(db.client, 'runner').mockImplementation(() => ({ run: async () => ({ id: 1 }) }));
    const app = createApp();
    const before = await request(app).get('/api/v1/me/menu-badges').auth(token, { type: 'bearer' });
    expect(before.body.data.notifications).toBe(false);
    current.scopes = { 'notifications:view': 'ALL' };
    const granted = await request(app)
      .get('/api/v1/me/menu-badges')
      .auth(token, { type: 'bearer' });
    expect(granted.body.data.notifications).toBe(true);
    current.scopes = {};
    const revoked = await request(app)
      .get('/api/v1/me/menu-badges')
      .auth(token, { type: 'bearer' });
    expect(revoked.body.data.notifications).toBe(false);
  });
});
