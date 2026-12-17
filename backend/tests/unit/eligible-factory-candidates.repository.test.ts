import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockDb = jest.fn();

jest.mock('../../src/config/env', () => ({
  env: {
    FACTORY_DB_SCHEMA: 'dbo',
    FACTORY_DB_TABLE: 'fac_import',
    BOILER_DB_SCHEMA: 'dbo',
    BOILER_DB_TABLE: 'boiler_list',
  },
}));

jest.mock('../../src/config/factory-source-database', () => ({
  factorySourceDb: Object.assign(jest.fn(), { raw: jest.fn() }),
  factorySourceTableName: jest.fn(() => 'dbo.fac_import'),
}));

jest.mock('../../src/config/database', () => ({
  db: mockDb,
}));

jest.mock('../../src/config/boiler-source-database', () => ({
  boilerSourceDb: jest.fn(),
  boilerSourceTableName: jest.fn(() => 'dbo.boiler_list'),
}));

jest.mock('../../src/modules/eligible-factories/eligible-factories.repository', () => ({
  eligibleFactoriesRepository: {
    listActiveRegistrationNumbers: jest.fn(),
  },
}));

import { eligibleFactoriesRepository } from '../../src/modules/eligible-factories/eligible-factories.repository';
import { factorySourceDb } from '../../src/config/factory-source-database';
import { boilerSourceDb } from '../../src/config/boiler-source-database';
import { eligibleFactoryCandidatesRepository } from '../../src/modules/eligible-factories/eligible-factory-candidates.repository';

const mockedEligibleFactoriesRepository = jest.mocked(eligibleFactoriesRepository);
const mockedFactorySourceDb = jest.mocked(factorySourceDb);
const mockedBoilerSourceDb = jest.mocked(boilerSourceDb);

describe('eligibleFactoryCandidatesRepository', () => {
  const externalRows: Array<Record<string, unknown>> = [
    {
      FNAME: 'โรงงานจริง 1',
      FID: 'real-1',
      FACREG: 'fac-reg-1',
      DISPFACREG: 'real-reg-1',
      CLASS: '00100',
      FADDR: '197',
      FMOO: '5',
      TUMBOL: 7,
      AMP: 4,
      PROV: 18,
      ZIPCODE: '17150',
      FFLAG: 1,
    },
    {
      FNAME: 'โรงงานจริง 2',
      FID: 'real-2',
      FACREG: 'fac-reg-2',
      DISPFACREG: 'real-reg-2',
      CLASS: '00100',
      PROV: 21,
      FFLAG: 3,
      COLONY_INDUST_CODE: '000022',
    },
  ];

  beforeEach(() => {
    jest.clearAllMocks();
  });

  function mockExternalCandidates(candidateRows: Array<Record<string, unknown>> = externalRows) {
    const informationSchemaQuery = {
      where: jest.fn().mockReturnThis(),
      whereIn: jest.fn().mockReturnThis(),
      select: jest
        .fn<() => Promise<Array<{ COLUMN_NAME: string }>>>()
        .mockResolvedValue([
          { COLUMN_NAME: 'FNAME' },
          { COLUMN_NAME: 'FID' },
          { COLUMN_NAME: 'FACREG' },
          { COLUMN_NAME: 'DISPFACREG' },
          { COLUMN_NAME: 'CLASS' },
          { COLUMN_NAME: 'FADDR' },
          { COLUMN_NAME: 'FMOO' },
          { COLUMN_NAME: 'TUMBOL' },
          { COLUMN_NAME: 'AMP' },
          { COLUMN_NAME: 'PROV' },
          { COLUMN_NAME: 'ZIPCODE' },
          { COLUMN_NAME: 'FFLAG' },
        ]),
    };
    const facImportQuery = {
      whereIn: jest.fn().mockReturnThis(),
      whereNotIn: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      timeout: jest.fn().mockReturnThis(),
      offset: jest.fn().mockReturnThis(),
      limit: jest
        .fn<(...args: unknown[]) => Promise<typeof externalRows>>()
        .mockResolvedValue(candidateRows),
      then: jest.fn((resolve: (rows: typeof externalRows) => unknown) =>
        Promise.resolve(resolve(candidateRows)),
      ),
    };
    const countQuery = {
      whereIn: jest.fn().mockReturnThis(),
      whereNotIn: jest.fn().mockReturnThis(),
      timeout: jest.fn().mockReturnThis(),
      count: jest
        .fn<(...args: unknown[]) => Promise<Array<{ total: string | number | null }>>>()
        .mockResolvedValue([{ total: candidateRows.length }]),
    };
    const registrationMatchQuery = {
      where: jest.fn().mockReturnThis(),
      orWhere: jest.fn().mockReturnThis(),
    };
    const baseQuery = {
      clone: jest.fn().mockReturnValueOnce(countQuery).mockReturnValueOnce(facImportQuery),
      whereIn: jest.fn().mockReturnThis(),
      whereNotIn: jest.fn().mockReturnThis(),
      whereRaw: jest.fn().mockReturnThis(),
      where: jest.fn((clause: unknown) => {
        if (typeof clause === 'function') {
          clause.call(registrationMatchQuery, registrationMatchQuery);
        }
        return baseQuery;
      }),
      select: jest.fn().mockReturnThis(),
      orderByRaw: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      timeout: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      first: jest
        .fn<() => Promise<Record<string, unknown> | undefined>>()
        .mockResolvedValue(candidateRows[0]),
      then: jest.fn((resolve: (rows: Array<Record<string, unknown>>) => unknown) =>
        Promise.resolve(resolve(candidateRows)),
      ),
    };
    const checkEiaQuery = {
      whereIn: jest.fn().mockReturnThis(),
      timeout: jest.fn().mockReturnThis(),
      select: jest
        .fn<
          (...columns: string[]) => Promise<Array<{ FACREG: string | null; FID: string | null }>>
        >()
        .mockResolvedValue([{ FACREG: 'real-reg-2', FID: null }]),
    };
    const industrialEstateQuery = {
      whereIn: jest.fn().mockReturnThis(),
      timeout: jest.fn().mockReturnThis(),
      select: jest
        .fn<
          (
            ...columns: string[]
          ) => Promise<
            Array<{ COLONY_INDUST_CODE: string | null; COLONY_INDUST_DESC: string | null }>
          >
        >()
        .mockResolvedValue([{ COLONY_INDUST_CODE: '000022', COLONY_INDUST_DESC: 'แหลมฉบัง' }]),
    };
    const administrativeAreaQuery = {
      whereIn: jest.fn().mockReturnThis(),
      timeout: jest.fn().mockReturnThis(),
      select: jest
        .fn<
          (...columns: string[]) => Promise<
            Array<{
              PROV: string | number | null;
              AMP: string | number | null;
              TUMBOL: string | number | null;
              TUMNAME: string | null;
              AMPNAME: string | null;
            }>
          >
        >()
        .mockResolvedValue([
          {
            PROV: 18,
            AMP: 4,
            TUMBOL: 7,
            TUMNAME: 'หาดอาษา',
            AMPNAME: 'สรรพยา',
          },
        ]),
    };
    const facProdQuery = {
      join: jest.fn().mockReturnThis(),
      leftJoin: jest.fn().mockReturnThis(),
      whereIn: jest.fn().mockReturnThis(),
      timeout: jest.fn().mockReturnThis(),
      select: jest
        .fn<
          () => Promise<
            Array<{
              FID: string | null;
              PRODNAME: string | null;
              PRODQUAN: string | number | null;
              UNT_ENAME: string | null;
            }>
          >
        >()
        .mockResolvedValue([
          {
            FID: 'real-2',
            PRODNAME: 'น้ำตาลทราย',
            PRODQUAN: 1200,
            UNT_ENAME: 'ตัน/ปี',
          },
          {
            FID: 'real-2',
            PRODNAME: 'กากน้ำตาล',
            PRODQUAN: 300,
            UNT_ENAME: 'ตัน/ปี',
          },
        ]),
    };
    const facClassQuery = {
      whereIn: jest.fn().mockReturnThis(),
      timeout: jest.fn().mockReturnThis(),
      select: jest
        .fn<
          (...columns: string[]) => Promise<Array<{ FID: string | null; CLASS: string | null }>>
        >()
        .mockResolvedValue([
          { FID: 'real-1', CLASS: '00100' },
          { FID: 'real-1', CLASS: '00201' },
          { FID: 'real-2', CLASS: '00100' },
        ]),
    };
    const activeFacClassQuery = {
      join: jest.fn().mockReturnThis(),
      whereIn: jest.fn().mockReturnThis(),
      timeout: jest.fn().mockReturnThis(),
      select: jest
        .fn<
          (...columns: string[]) => Promise<Array<{ FID: string | null; CLASS: string | null }>>
        >()
        .mockResolvedValue([
          { FID: 'real-1', CLASS: '00100' },
          { FID: 'real-1', CLASS: '00201' },
          { FID: 'real-2', CLASS: '00100' },
        ]),
    };
    const provinceRowsByRegion = new Map<
      string,
      Array<{ id: string; name_th: string; region: string }>
    >([
      ['ภาคกลาง', [{ id: '1018', name_th: 'ชัยนาท', region: 'ภาคกลาง' }]],
      ['ภาคตะวันออก', [{ id: '1021', name_th: 'ระยอง', region: 'ภาคตะวันออก' }]],
    ]);
    const provinceQuery = {
      whereIn: jest.fn((_column: string, regions: string[]) => {
        const matchingRows = regions.flatMap((region) => provinceRowsByRegion.get(region) ?? []);
        provinceQuery.select.mockResolvedValueOnce(matchingRows);
        return provinceQuery;
      }),
      select: jest
        .fn<() => Promise<Array<{ id: string; name_th: string; region: string }>>>()
        .mockResolvedValue([{ id: '18', name_th: 'ชัยนาท', region: 'ภาคกลาง' }]),
    };
    mockedFactorySourceDb.mockImplementation(((tableName: unknown) => {
      if (tableName === 'INFORMATION_SCHEMA.COLUMNS') return informationSchemaQuery as never;
      if (tableName === 'dbo.check_eia') return checkEiaQuery as never;
      if (tableName === 'dbo.FAC_COLONY_INDUST') return industrialEstateQuery as never;
      if (tableName === 'dbo.TUMBOL') return administrativeAreaQuery as never;
      if (tableName === 'dbo.FAC_PROD as fp') return facProdQuery as never;
      if (tableName === 'dbo.FACCLASS') return facClassQuery as never;
      if (tableName === 'dbo.FACCLASS as fc') return activeFacClassQuery as never;
      return baseQuery as never;
    }) as never);
    mockDb.mockImplementation((tableName: unknown) => {
      if (tableName === 'industrial_estates') {
        return {
          modify: jest.fn((callback: (builder: unknown) => void) => {
            callback({
              where: jest.fn(),
              orWhere: jest.fn(),
              whereRaw: jest.fn(),
            });
            return {
              select: jest
                .fn<() => Promise<Array<{ id: number; code: string; name_th: string }>>>()
                .mockResolvedValue([{ id: 1, code: 'MTP', name_th: 'แหลมฉบัง' }]),
            };
          }),
          whereIn: jest.fn().mockReturnThis(),
          select: jest
            .fn<() => Promise<Array<{ id: string; name_th: string; region: string }>>>()
            .mockResolvedValue([{ id: '18', name_th: 'ชัยนาท', region: 'ภาคกลาง' }]),
        };
      }
      if (tableName === 'provinces') {
        return provinceQuery;
      }
      throw new Error(`Unexpected local table: ${String(tableName)}`);
    });
    return {
      baseQuery,
      countQuery,
      facImportQuery,
      checkEiaQuery,
      facProdQuery,
      facClassQuery,
      activeFacClassQuery,
      industrialEstateQuery,
      administrativeAreaQuery,
      provinceQuery,
      registrationMatchQuery,
    };
  }

  it('maps DIW administrative codes to district and subdistrict names in the address', async () => {
    const { administrativeAreaQuery } = mockExternalCandidates();
    mockedEligibleFactoriesRepository.listActiveRegistrationNumbers.mockResolvedValue([]);

    const result = await eligibleFactoryCandidatesRepository.list({ page: 1, perPage: 50 });

    expect(result.data[0]?.address).toBe('197 หมู่ 5 ตำบลหาดอาษา อำเภอสรรพยา จังหวัดชัยนาท 17150');
    expect(administrativeAreaQuery.select).toHaveBeenCalledWith(
      'PROV',
      'AMP',
      'TUMBOL',
      'TUMNAME',
      'AMPNAME',
    );
  });

  it('paginates candidates before loading related lookup data', async () => {
    const { countQuery, facImportQuery, facProdQuery, facClassQuery, industrialEstateQuery } =
      mockExternalCandidates();
    mockedEligibleFactoriesRepository.listActiveRegistrationNumbers.mockResolvedValue([]);

    const result = await eligibleFactoryCandidatesRepository.list({ page: 2, perPage: 50 });

    expect(result.meta).toEqual({
      total: 2,
      page: 2,
      perPage: 50,
      totalPages: 1,
      source: 'external',
    });
    expect(result.data).toHaveLength(2);
    expect(result.data[1]?.factoryRegistrationNo).toBe('real-reg-2');
    expect(result.data[1]?.industrialEstateName).toBe('แหลมฉบัง');
    expect(result.data[1]?.eia).toBeNull();
    expect(result.data[1]?.hasEia).toBeNull();
    expect(result.data[1]?.productionCapacity).toBe('น้ำตาลทราย 1200 ตัน/ปี, กากน้ำตาล 300 ตัน/ปี');
    expect(result.data[0]?.factorySubclass).toBe('00201');
    expect(result.data[1]?.boilerSizeEach).toBeNull();
    expect(result.data[1]?.fuelUsed).toBeNull();
    expect(countQuery.count).toHaveBeenCalledWith({ total: '*' });
    expect(facImportQuery.offset).toHaveBeenCalledWith(50);
    expect(facImportQuery.limit).toHaveBeenCalledWith(50);
    expect(facImportQuery.whereIn).toHaveBeenCalledWith('FFLAG', ['0', '1', '3']);
    expect(industrialEstateQuery.select).toHaveBeenCalledWith(
      'COLONY_INDUST_CODE',
      'COLONY_INDUST_DESC',
    );
    expect(mockedFactorySourceDb).not.toHaveBeenCalledWith('dbo.check_eia');
    expect(facProdQuery.leftJoin).toHaveBeenCalledWith('dbo.UNIT as u', 'fp.UNIT', 'u.UNIT');
    expect(facProdQuery.whereIn).toHaveBeenCalledWith('fp.FID', ['real-1', 'real-2']);
    expect(facClassQuery.whereIn).toHaveBeenCalledWith('FID', ['real-1', 'real-2']);
    expect(mockedBoilerSourceDb).not.toHaveBeenCalled();
  });

  it('loads FACCLASS without joining fac_import when exporting all candidates', async () => {
    const manyRows = Array.from({ length: 5001 }, (_, index) => ({
      FNAME: `โรงงานจริง ${index + 1}`,
      FID: `real-${index + 1}`,
      DISPFACREG: `real-reg-${index + 1}`,
      CLASS: '00100',
      PROV: 10,
      FFLAG: 1,
    }));
    const { facClassQuery, activeFacClassQuery } = mockExternalCandidates(manyRows);
    mockedEligibleFactoriesRepository.listActiveRegistrationNumbers.mockResolvedValue([]);

    const result = await eligibleFactoryCandidatesRepository.list({});

    expect(result.meta).toEqual({
      total: 5001,
      source: 'external',
    });
    expect(result.data).toHaveLength(5001);
    expect(result.data[0]?.factorySubclass).toBe('00201');
    expect(activeFacClassQuery.join).not.toHaveBeenCalled();
    expect(facClassQuery.whereIn).not.toHaveBeenCalled();
    expect(activeFacClassQuery.whereIn).toHaveBeenCalled();
    expect(activeFacClassQuery.select).toHaveBeenCalledWith('fc.FID', 'fc.CLASS');
  });

  it('returns all candidates when pagination is not requested', async () => {
    const { facImportQuery } = mockExternalCandidates();
    mockedEligibleFactoriesRepository.listActiveRegistrationNumbers.mockResolvedValue([]);

    const result = await eligibleFactoryCandidatesRepository.list({});

    expect(result.meta).toEqual({
      total: 2,
      source: 'external',
    });
    expect(result.data).toHaveLength(2);
    expect(facImportQuery.offset).not.toHaveBeenCalled();
    expect(facImportQuery.limit).not.toHaveBeenCalled();
  });

  it('finds one Fac60k row by exact FID, FACREG, or DISPFACREG within data scope without selected-factory exclusion', async () => {
    const { baseQuery, registrationMatchQuery } = mockExternalCandidates(externalRows.slice(0, 1));
    mockedEligibleFactoriesRepository.listActiveRegistrationNumbers.mockResolvedValue([
      'real-reg-1',
    ]);

    const result = await eligibleFactoryCandidatesRepository.findByRegistrationNo('real-reg-1', {
      actorUserId: 42,
      scope: { scope: 'IN_PROVINCE', province: 'ชัยนาท', region: null },
    });

    expect(result).toMatchObject({
      factoryName: 'โรงงานจริง 1',
      factoryId: 'real-1',
      factoryRegistrationNo: 'real-reg-1',
      factoryClass: '00100',
      factorySubclass: '00201',
      provinceName: 'ชัยนาท',
      operationStatus: 'แจ้งประกอบแล้ว',
    });
    expect(baseQuery.whereIn).toHaveBeenCalledWith('FFLAG', ['0', '1', '3']);
    expect(baseQuery.whereIn).toHaveBeenCalledWith('PROV', ['18']);
    expect(registrationMatchQuery.where).toHaveBeenCalledWith('FID', 'real-reg-1');
    expect(registrationMatchQuery.orWhere).toHaveBeenCalledWith('FACREG', 'real-reg-1');
    expect(registrationMatchQuery.orWhere).toHaveBeenCalledWith('DISPFACREG', 'real-reg-1');
    expect(mockedEligibleFactoriesRepository.listActiveRegistrationNumbers).not.toHaveBeenCalled();
  });

  it('returns null when no Fac60k row exactly matches the registration number', async () => {
    mockExternalCandidates([]);

    await expect(
      eligibleFactoryCandidatesRepository.findByRegistrationNo('missing-reg', {
        actorUserId: 42,
        scope: { scope: 'ALL' },
      }),
    ).resolves.toBeNull();
  });

  it('resolves identifier collisions deterministically with FID before FACREG and DISPFACREG', async () => {
    const { baseQuery } = mockExternalCandidates(externalRows.slice(0, 1));

    await eligibleFactoryCandidatesRepository.findByRegistrationNo('shared-registration', {
      actorUserId: 42,
      scope: { scope: 'ALL' },
    });

    expect(baseQuery.orderByRaw).toHaveBeenCalledWith(
      'CASE WHEN ?? = ? THEN 0 WHEN ?? = ? THEN 1 WHEN ?? = ? THEN 2 ELSE 3 END',
      [
        'FID',
        'shared-registration',
        'FACREG',
        'shared-registration',
        'DISPFACREG',
        'shared-registration',
      ],
    );
    expect(baseQuery.orderBy).toHaveBeenNthCalledWith(1, 'FID', 'asc');
    expect(baseQuery.orderBy).toHaveBeenNthCalledWith(2, 'FACREG', 'asc');
    expect(baseQuery.orderBy).toHaveBeenNthCalledWith(3, 'DISPFACREG', 'asc');
  });

  it('filters external candidates by province scope before count and row queries', async () => {
    const { countQuery, facImportQuery } = mockExternalCandidates();
    mockedEligibleFactoriesRepository.listActiveRegistrationNumbers.mockResolvedValue([]);

    await eligibleFactoryCandidatesRepository.list(
      { page: 1, perPage: 50 },
      {
        actorUserId: 42,
        scope: { scope: 'IN_PROVINCE', province: 'ชัยนาท', region: null },
      },
    );

    expect(countQuery.whereIn).toHaveBeenCalledWith('PROV', ['18']);
    expect(facImportQuery.whereIn).toHaveBeenCalledWith('PROV', ['18']);
  });

  it('fails closed for province-scoped candidates without a province detail', async () => {
    mockedEligibleFactoriesRepository.listActiveRegistrationNumbers.mockResolvedValue([]);

    const result = await eligibleFactoryCandidatesRepository.list(
      {},
      {
        actorUserId: 42,
        scope: { scope: 'IN_PROVINCE', province: null, region: null },
      },
    );

    expect(result).toEqual({
      data: [],
      meta: {
        total: 0,
        source: 'external',
      },
    });
  });

  it('uses the candidate menu region independently of regionalAccess', async () => {
    const { countQuery, facImportQuery, provinceQuery } = mockExternalCandidates();
    mockedEligibleFactoriesRepository.listActiveRegistrationNumbers.mockResolvedValue([]);

    const result = await eligibleFactoryCandidatesRepository.list(
      {},
      {
        actorUserId: 42,
        scope: { scope: 'IN_REGION', region: 'ภาคกลาง' },
        regionalAccess: { regions: ['ภาคตะวันออก'] },
      },
    );

    expect(result.meta.source).toBe('external');
    expect(provinceQuery.whereIn).toHaveBeenCalledWith('region', ['ภาคกลาง']);
    expect(countQuery.whereIn).toHaveBeenCalledWith('PROV', ['18']);
    expect(facImportQuery.whereIn).toHaveBeenCalledWith('PROV', ['18']);
  });

  it('uses the candidate menu region without a profile region', async () => {
    const { countQuery, facImportQuery, provinceQuery } = mockExternalCandidates();
    mockedEligibleFactoriesRepository.listActiveRegistrationNumbers.mockResolvedValue([]);

    const result = await eligibleFactoryCandidatesRepository.list(
      {},
      {
        actorUserId: 42,
        scope: { scope: 'IN_REGION', region: 'ภาคกลาง' },
        regionalAccess: null,
      },
    );

    expect(result.meta.source).toBe('external');
    expect(provinceQuery.whereIn).toHaveBeenCalledWith('region', ['ภาคกลาง']);
    expect(countQuery.whereIn).toHaveBeenCalledWith('PROV', ['18']);
    expect(facImportQuery.whereIn).toHaveBeenCalledWith('PROV', ['18']);
  });

  it.each([
    ['ภาคกลาง', '1000', 'กรุงเทพมหานคร', '10'],
    ['ภาคตะวันออก', '1021', 'ระยอง', '21'],
    ['ภาคตะวันตก', '1071', 'กาญจนบุรี', '71'],
    ['ภาคตะวันออกเฉียงเหนือ', '1030', 'นครราชสีมา', '30'],
    ['ภาคเหนือ', '1050', 'เชียงใหม่', '50'],
    ['ภาคใต้', '1080', 'นครศรีธรรมราช', '80'],
    ['ภาคใต้', '1090', 'สงขลา', '90'],
  ])(
    'maps %s province master ID %s to the Fac60k province code by name',
    async (region, id, provinceName, expectedCode) => {
      const { countQuery, facImportQuery, provinceQuery } = mockExternalCandidates();
      provinceQuery.select.mockResolvedValueOnce([{ id, name_th: provinceName, region }]);
      mockedEligibleFactoriesRepository.listActiveRegistrationNumbers.mockResolvedValue([]);

      await eligibleFactoryCandidatesRepository.list(
        { page: 1, perPage: 50 },
        { actorUserId: 42, scope: { scope: 'IN_REGION', region } },
      );

      expect(countQuery.whereIn).toHaveBeenCalledWith('PROV', [expectedCode]);
      expect(facImportQuery.whereIn).toHaveBeenCalledWith('PROV', [expectedCode]);
    },
  );

  it('uses all mapped southern provinces instead of the four-digit province master IDs', async () => {
    const { countQuery, facImportQuery, provinceQuery } = mockExternalCandidates();
    const southernProvinces = [
      ['1080', 'นครศรีธรรมราช'],
      ['1081', 'กระบี่'],
      ['1082', 'พังงา'],
      ['1083', 'ภูเก็ต'],
      ['1084', 'สุราษฎร์ธานี'],
      ['1085', 'ระนอง'],
      ['1086', 'ชุมพร'],
      ['1090', 'สงขลา'],
      ['1091', 'สตูล'],
      ['1092', 'ตรัง'],
      ['1093', 'พัทลุง'],
      ['1094', 'ปัตตานี'],
      ['1095', 'ยะลา'],
      ['1096', 'นราธิวาส'],
    ];
    provinceQuery.select.mockResolvedValueOnce(
      southernProvinces.map(([id, name_th]) => ({ id, name_th, region: 'ภาคใต้' })),
    );
    mockedEligibleFactoriesRepository.listActiveRegistrationNumbers.mockResolvedValue([]);

    await eligibleFactoryCandidatesRepository.list(
      {},
      { actorUserId: 42, scope: { scope: 'IN_REGION', region: 'ภาคใต้' } },
    );

    const expectedCodes = [
      '80',
      '81',
      '82',
      '83',
      '84',
      '85',
      '86',
      '90',
      '91',
      '92',
      '93',
      '94',
      '95',
      '96',
    ];
    expect(countQuery.whereIn).toHaveBeenCalledWith('PROV', expectedCodes);
    expect(facImportQuery.whereIn).toHaveBeenCalledWith('PROV', expectedCodes);
  });

  it.each([
    { reason: 'the master has no provinces', provinces: [] },
    {
      reason: 'the province name has no DIW code',
      provinces: [{ id: '80', name_th: 'จังหวัดที่ไม่รู้จัก', region: 'ภาคใต้' }],
    },
  ])('fails closed when $reason', async ({ provinces }) => {
    const { provinceQuery } = mockExternalCandidates();
    provinceQuery.select.mockResolvedValueOnce(provinces);

    const result = await eligibleFactoryCandidatesRepository.list(
      { page: 1, perPage: 50 },
      { actorUserId: 42, scope: { scope: 'IN_REGION', region: 'ภาคใต้' } },
    );

    expect(result).toEqual({
      data: [],
      meta: { total: 0, page: 1, perPage: 50, totalPages: 0, source: 'external' },
    });
    expect(mockedFactorySourceDb).not.toHaveBeenCalled();
    expect(mockedEligibleFactoriesRepository.listActiveRegistrationNumbers).not.toHaveBeenCalled();
  });

  it('filters external candidates by authoritative estate code when provided', async () => {
    const rows = [
      {
        FNAME: 'โรงงานในนิคม',
        FID: 'estate-1',
        DISPFACREG: 'estate-reg-1',
        CLASS: '00100',
        PROV: 21,
        FFLAG: 1,
        COLONY_INDUST_CODE: 'MTP',
      },
    ];
    const { countQuery, facImportQuery } = mockExternalCandidates(rows);
    mockedEligibleFactoriesRepository.listActiveRegistrationNumbers.mockResolvedValue([]);

    await eligibleFactoryCandidatesRepository.list(
      {},
      {
        actorUserId: 42,
        scope: { scope: 'IN_ESTATE', estateCode: 'MTP' } as never,
      },
    );

    expect(countQuery.whereIn).toHaveBeenCalledWith('COLONY_INDUST_CODE', ['MTP']);
    expect(facImportQuery.whereIn).toHaveBeenCalledWith('COLONY_INDUST_CODE', ['MTP']);
  });

  it('accepts the legacy estate qualifier as a fallback for candidate filtering', async () => {
    const { countQuery, facImportQuery } = mockExternalCandidates();
    mockedEligibleFactoriesRepository.listActiveRegistrationNumbers.mockResolvedValue([]);

    await eligibleFactoryCandidatesRepository.list(
      {},
      {
        actorUserId: 42,
        scope: { scope: 'IN_ESTATE', estate: 'MTP' } as never,
      },
    );

    expect(countQuery.whereIn).toHaveBeenCalledWith('COLONY_INDUST_CODE', ['MTP']);
    expect(facImportQuery.whereIn).toHaveBeenCalledWith('COLONY_INDUST_CODE', ['MTP']);
  });

  it('fails closed for estate-scoped candidates without an authoritative assignment', async () => {
    mockedEligibleFactoriesRepository.listActiveRegistrationNumbers.mockResolvedValue([]);
    mockDb.mockImplementation((tableName: unknown) => {
      if (tableName === 'industrial_estates') {
        return {
          modify: jest.fn().mockReturnValue({
            select: jest
              .fn<() => Promise<Array<{ id: number; code: string; name_th: string }>>>()
              .mockResolvedValue([]),
          }),
        };
      }
      if (tableName === 'provinces') {
        return {
          whereIn: jest.fn().mockReturnThis(),
          select: jest
            .fn<() => Promise<Array<{ id: string; name_th: string; region: string }>>>()
            .mockResolvedValue([]),
        };
      }
      throw new Error(`Unexpected local table: ${String(tableName)}`);
    });

    const result = await eligibleFactoryCandidatesRepository.list(
      {},
      {
        actorUserId: 42,
        scope: { scope: 'IN_ESTATE' } as never,
      },
    );

    expect(result).toEqual({
      data: [],
      meta: {
        total: 0,
        source: 'external',
      },
    });
    expect(mockedFactorySourceDb).not.toHaveBeenCalledWith('dbo.fac_import');
  });

  it('does not narrow ALL candidate reads with regionalAccess', async () => {
    const { countQuery } = mockExternalCandidates();
    mockedEligibleFactoriesRepository.listActiveRegistrationNumbers.mockResolvedValue([]);

    await eligibleFactoryCandidatesRepository.list(
      {},
      {
        actorUserId: 42,
        scope: { scope: 'ALL' },
        regionalAccess: { regions: ['ภาคตะวันออก'] },
      },
    );

    expect(countQuery.whereIn).not.toHaveBeenCalledWith('PROV', expect.any(Array));
  });

  it('returns candidates when selected factory exclusion cannot be loaded', async () => {
    mockExternalCandidates();
    mockedEligibleFactoriesRepository.listActiveRegistrationNumbers.mockRejectedValue(
      new Error('selected table is unavailable'),
    );

    const result = await eligibleFactoryCandidatesRepository.list({});

    expect(result.meta).toEqual({
      total: 2,
      source: 'external',
    });
    expect(result.data).toHaveLength(2);
  });

  it('surfaces external Fac60k source failures instead of returning mock data', async () => {
    const failingInformationSchemaQuery = {
      where: jest.fn().mockReturnThis(),
      whereIn: jest.fn().mockReturnThis(),
      select: jest
        .fn<() => Promise<never>>()
        .mockRejectedValue(new Error('fac_import unavailable')),
    };
    mockedFactorySourceDb.mockReturnValue(failingInformationSchemaQuery as never);
    mockedEligibleFactoriesRepository.listActiveRegistrationNumbers.mockResolvedValue([]);

    await expect(eligibleFactoryCandidatesRepository.list({})).rejects.toThrow(
      'fac_import unavailable',
    );
  });
});
