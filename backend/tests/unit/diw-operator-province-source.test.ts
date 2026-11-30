import { describe, expect, it, jest, beforeEach } from '@jest/globals';

jest.mock('../../src/shared/services/factory-source-provinces', () => ({
  resolveFactorySourceProvinces: jest.fn(async () => {
    throw new Error('Login must not query Fac60k for factory provinces');
  }),
}));
jest.mock('../../src/config/logger', () => ({
  logger: { info: jest.fn(), warn: jest.fn() },
}));

import { DiwUserLoginIdentityProvider } from '../../src/modules/auth/identity-provider/diw-user-login.identity-provider';
import { resolveFactorySourceProvinces } from '../../src/shared/services/factory-source-provinces';

const resolveProvinces = jest.mocked(resolveFactorySourceProvinces);

describe('DIW operator province source regression', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it.each([undefined, '1000'])(
    'leaves the province unresolved when DIW sends %s',
    async (loginProvince) => {
      const provider = new DiwUserLoginIdentityProvider({
        operatorUrl: 'https://example.test/operator',
        officerUrl: 'https://example.test/officer',
        clientId: 'test-client',
        timeoutMs: 1000,
        fetchImpl: (async () =>
          new Response(
            JSON.stringify({
              status: true,
              citizen_id: '0000000000000',
              juristic: [
                {
                  JuristicID: 'TEST',
                  JuristicNameTh: 'ทดสอบ',
                  FactoryList: [
                    {
                      FID: 'FACTORY-TEST-1',
                      CODE: 'TEST-1',
                      FNAME: 'ทดสอบ 1',
                      PROVINCE_ID: loginProvince,
                    },
                  ],
                },
              ],
            }),
          )) as typeof fetch,
      });
      const result = await provider.authenticateOperator('0000000000000', 'test-password');
      expect(result?.juristics[0].factories[0]).toMatchObject({
        fid: 'FACTORY-TEST-1',
        province_id: null,
      });
      expect(resolveProvinces).not.toHaveBeenCalled();
    },
  );
});
