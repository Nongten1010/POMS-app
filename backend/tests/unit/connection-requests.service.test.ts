import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

// These non-geography fixtures use invented area names. Keep the real normalizer,
// but an empty master makes its unresolved-name behavior deterministic and offline.
const mockFactorySourceDb = jest.fn((_table: string) => ({
  where: jest.fn().mockReturnThis(),
  whereIn: jest.fn().mockReturnThis(),
  timeout: jest.fn().mockReturnThis(),
  select: jest.fn(async () => []),
}));
jest.mock('../../src/config/factory-source-database', () => ({
  factorySourceDb: mockFactorySourceDb,
  factorySourceTableName: () => 'dbo.fac_import',
}));

jest.mock('../../src/modules/connection-requests/connection-requests.repository', () => ({
  connectionRequestsRepository: {
    create: jest.fn(),
    findById: jest.fn(),
    canEditRequest: jest.fn(),
    findByIdForReadAccess: jest.fn(),
    findPreviousRequestForReadAccess: jest.fn(),
    findFactorySummariesForRequests: jest.fn(),
    findCurrentPomsFactoryNamesForRequests: jest.fn(),
    replaceForm: jest.fn(),
    autoCancelExpiredWaitingConnectionRequests: jest.fn(),
    syncConnectedMeasurementPoints: jest.fn(),
    connect: jest.fn(),
    updateStatus: jest.fn(),
    returnToFactoryRevisionAfterProfileChange: jest.fn(),
    list: jest.fn(),
    listFactoriesForAccess: jest.fn(),
    listFactoryMainTypeLabels: jest.fn(),
    listProvinceRegions: jest.fn(),
    findFactoryGeneral: jest.fn(),
    findActiveEligibleFactoryReference: jest.fn(),
    listConnectedMeasurementPointsForFactories: jest.fn(),
    getHomeMeasurementPointVisibility: jest.fn(),
    listPublicConnectedMeasurementPointsForFactories: jest.fn(),
    listOfficerNotificationEmailsForFactories: jest.fn(),
    listFavoriteFactoryIds: jest.fn(),
    listRequestsForFactories: jest.fn(),
    listOpenEligibleFactoryAddRequestsForFactoryMasterIds: jest.fn(),
    setFactoryFavorite: jest.fn(),
    findDirectConnectionFactory: jest.fn(),
    createDirectConnection: jest.fn(),
  },
}));

jest.mock('../../src/modules/device-connections/device-connections.service', () => ({
  deviceConnectionsService: {
    create: jest.fn(),
    createMany: jest.fn(),
    createForRequest: jest.fn(),
    createManyForRequest: jest.fn(),
    replaceCurrentStation: jest.fn(),
    listActiveSettings: jest.fn(),
    listByRequestId: jest.fn(),
  },
}));

jest.mock('../../src/modules/parameter-values/parameter-values.service', () => ({
  evaluateHomeMeasurementRows: jest.requireActual<
    typeof import('../../src/modules/parameter-values/parameter-values.service')
  >('../../src/modules/parameter-values/parameter-values.service').evaluateHomeMeasurementRows,
  parameterValuesService: {
    calendarStatus: jest.fn(),
    calendarStatusDetails: jest.fn(),
    latestHourly: jest.fn(),
    prepareHomeHourlyReader: jest.fn(),
    measurementStatistics: jest.fn(),
  },
}));

jest.mock('../../src/modules/eligible-factories/eligible-factories.service', () => ({
  eligibleFactoriesService: {
    list: jest.fn(),
  },
}));

jest.mock('../../src/config/logger', () => ({
  logger: {
    debug: jest.fn(),
    warn: jest.fn(),
  },
}));

import { deviceConnectionsService } from '../../src/modules/device-connections/device-connections.service';
import type { DeviceConnectionConfigDTO } from '../../src/modules/device-connections/device-connections.types';
import { parameterValuesService } from '../../src/modules/parameter-values/parameter-values.service';
import type { LatestHourlyParameterValuesResultDTO } from '../../src/modules/parameter-values/parameter-values.types';
import { eligibleFactoriesService } from '../../src/modules/eligible-factories/eligible-factories.service';
import type { SelectedEligibleFactoryDTO } from '../../src/modules/eligible-factories/eligible-factories.types';
import { logger } from '../../src/config/logger';
import { env } from '../../src/config/env';
import { connectionRequestsRepository } from '../../src/modules/connection-requests/connection-requests.repository';
import {
  connectionRequestsService,
  toConnectionRequestFormDTO,
} from '../../src/modules/connection-requests/connection-requests.service';
import { resubmitConnectionRequestWithTypeSchema } from '../../src/modules/connection-requests/connection-requests.validator';
import {
  CONNECTION_REQUEST_STATUS,
  CONNECTION_REQUEST_TYPE,
  type ConnectionRequestDTO,
  type CreateConnectionRequestInput,
  type CurrentFactoryMeasurementPointDTO,
  type FactoryGeneralDTO,
  type FactorySummaryDTO,
} from '../../src/modules/connection-requests/connection-requests.types';

const mockedRepository = jest.mocked(connectionRequestsRepository);
const mockedDeviceConnectionsService = jest.mocked(deviceConnectionsService);
const mockedParameterValuesService = jest.mocked(parameterValuesService);
const mockedEligibleFactoriesService = jest.mocked(eligibleFactoriesService);
const mockedLogger = jest.mocked(logger);

const serialProtocols = ['MODBUS_RTU', 'DCON_ASCII'] as const;
const currentProtocols = ['MODBUS_TCP', 'DCON_ASCII'] as const;

describe('connectionRequestsService', () => {
  const actorUserId = 42;
  const now = new Date('2026-05-27T10:00:00.000Z');
  const dueAt = new Date('2026-06-26T10:00:00.000Z').toISOString();
  const originalAutoCancelEnabled = env.CONNECTION_REQUEST_AUTO_CANCEL_ENABLED;
  const payload: CreateConnectionRequestInput = {
    factoryId: 'factory-001',
    factoryName: 'บริษัท ทดสอบ จำกัด',
    factoryRegistrationNo: '3-106-33/50สบ',
    industryMainOrder: '106',
    industryMainOrderLabel: null,
    industrySubOrder: '33',
    businessActivity: 'ผลิตเคมีภัณฑ์',
    eia: 'มี',
    eiaOther: null,
    hasEia: true,
    projectName: 'โครงการทดสอบ CEMS',
    address: '99 หมู่ 1 ตำบลทดสอบ อำเภอเมือง จังหวัดสระบุรี',
    regionCode: null,
    regionName: null,
    provinceCode: null,
    provinceName: null,
    districtCode: null,
    districtName: null,
    subdistrictCode: null,
    subdistrictName: null,
    industrialEstateCode: null,
    industrialEstateName: null,
    latitude: 13.7563,
    longitude: 100.5018,
    systemType: 'CEMS',
    contactName: 'สมชาย ใจดี',
    contactPhone: '0812345678',
    contactEmail: 'ops@example.com',
    contactPersons: [
      {
        name: 'สมชาย ใจดี',
        phone: '0812345678',
        email: 'ops@example.com',
        position: 'ผู้จัดการสิ่งแวดล้อม',
      },
      {
        name: 'สมหญิง ใจดี',
        phone: '0899999999',
        email: 'ops2@example.com',
        position: 'วิศวกร',
      },
    ],
    notificationEmails: ['ops@example.com', 'ops2@example.com'],
    officerNotificationEmails: ['officer@example.com'],
    informationProviderName: 'ธนากรณ์ ศรีคอม',
    informationProviderPosition: 'ผู้จัดการโรงงาน',
    measurementPoints: [
      {
        pointName: 'ปล่องระบาย A',
        pointCode: 'STACK-A',
        pointType: 'STACK',
      },
    ],
    remarks: null,
  };
  const payloadWithoutPointCodes: CreateConnectionRequestInput = {
    ...payload,
    measurementPoints: payload.measurementPoints.map((point) => ({
      ...point,
      pointCode: null,
    })),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockedRepository.canEditRequest.mockResolvedValue(true);
    mockedRepository.findByIdForReadAccess.mockImplementation((id) =>
      mockedRepository.findById(id),
    );
    mockedRepository.listFavoriteFactoryIds.mockResolvedValue([]);
    mockedRepository.listRequestsForFactories.mockResolvedValue([]);
    mockedRepository.listOpenEligibleFactoryAddRequestsForFactoryMasterIds.mockResolvedValue(
      new Map(),
    );
    mockedRepository.listFactoryMainTypeLabels.mockResolvedValue(new Map());
    mockedRepository.listProvinceRegions.mockResolvedValue(new Map());
    mockedRepository.listOfficerNotificationEmailsForFactories.mockResolvedValue(new Map());
    mockedRepository.listConnectedMeasurementPointsForFactories.mockResolvedValue([]);
    mockedRepository.listPublicConnectedMeasurementPointsForFactories.mockResolvedValue([]);
    mockedRepository.findCurrentPomsFactoryNamesForRequests.mockResolvedValue(new Map());
    mockedRepository.findDirectConnectionFactory.mockResolvedValue({
      factoryId: 'factory-001',
      factoryName: 'บริษัท ทดสอบ จำกัด',
      newRegistrationNo: '3-106-33/50สบ',
      isEligible: true,
      eligibleFactoryId: 9,
    } as never);
    mockedRepository.createDirectConnection.mockResolvedValue(
      requestDto({
        requestType: CONNECTION_REQUEST_TYPE.ADD_MEASUREMENT_POINT,
        status: CONNECTION_REQUEST_STATUS.CONNECTED,
        createdBy: actorUserId,
      }) as never,
    );
    mockedRepository.findActiveEligibleFactoryReference.mockResolvedValue({
      id: 9,
      sourceFactoryId: 'factory-001',
      factoryRegistrationNoNew: '3-106-33/50สบ',
      factoryRegistrationNoOld: null,
    });
    mockedEligibleFactoriesService.list.mockResolvedValue({ data: [], meta: { total: 0 } });
    mockedDeviceConnectionsService.listActiveSettings.mockResolvedValue([]);
    mockedDeviceConnectionsService.listByRequestId.mockResolvedValue([]);
    mockedDeviceConnectionsService.create.mockResolvedValue(deviceConnectionConfig());
    mockedDeviceConnectionsService.createMany.mockResolvedValue([deviceConnectionConfig()]);
    mockedDeviceConnectionsService.replaceCurrentStation.mockResolvedValue([
      deviceConnectionConfig(),
    ]);
    mockedParameterValuesService.latestHourly.mockResolvedValue({
      data: [],
      meta: {
        stationId: 'S0001',
        interval: '60m',
        schemaName: 'ingest',
        tableName: 'S0001_data_60m',
        count: 0,
        registeredParameters: [],
        returnedColumns: [],
      },
    });
    mockedParameterValuesService.prepareHomeHourlyReader.mockImplementation(
      async (_stationIds, access, cutoff) => (stationId) =>
        mockedParameterValuesService.latestHourly(stationId, access, cutoff, { homeHour: true }),
    );

    mockedParameterValuesService.measurementStatistics.mockResolvedValue({
      data: {
        summary: {
          exceededDays: 0,
          lowDataDays: 0,
          todayDataCompletenessPercent: null,
          lateDataPercent: null,
        },
        metadata: {
          description: 'สถิติรายชั่วโมงสำหรับตารางสถิติข้อมูลและกราฟแนวโน้มสถานการณ์มลพิษ',
          date: '2026-06-09',
          valueDefinitions: {},
        },
        thresholds: [],
        measurementPoints: [
          {
            pointCode: 'STACK-A',
            stationId: 'STACK-A',
            date: '2026-06-09',
            rows: [],
          },
        ],
      },
      meta: {
        stationId: 'STACK-A',
        interval: '60m',
        schemaName: 'ingest',
        tableName: 'STACK-A_data_60m',
        date: '2026-06-09',
        count: 0,
        registeredParameters: [],
      },
    });
    mockedParameterValuesService.calendarStatus.mockResolvedValue({
      data: {
        summary: {
          exceededDays: 0,
          lowDataDays: 0,
          todayDataCompletenessPercent: null,
          lateDataPercent: null,
        },
        metadata: {
          description: 'DateCalendar และตารางสรุปสถานะรายเดือนของโรงงาน',
          month: '2026-06',
          endDate: '2026-06-09',
          calendarEndDate: '2026-06-30',
          valueDefinitions: {},
        },
        calendar: {
          year: 2026,
          month: 6,
          days: [],
        },
        monthlySummary: [],
      },
      meta: {
        stationId: 'S0001',
        interval: '60m',
        schemaName: 'ingest',
        tableName: 'S0001_data_60m',
        month: '2026-06',
        endDate: '2026-06-09',
        calendarEndDate: '2026-06-30',
        count: 0,
        registeredParameters: [],
      },
    });
    mockedParameterValuesService.calendarStatusDetails.mockResolvedValue({
      data: {
        metadata: {
          description: 'รายละเอียดรายวันที่ใช้คำนวณตารางสรุปสถานะของปีที่เลือก',
          year: 2026,
          endDate: '2026-06-09',
          summaryType: 'exceeded',
          valueDefinitions: {},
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
          affectedDays: 0,
        },
        rows: [],
      },
      meta: {
        stationId: 'STACK-A',
        interval: '60m',
        schemaName: 'ingest',
        tableName: 'STACK-A_data_60m',
        year: '2026',
        endDate: '2026-06-09',
        count: 0,
        registeredParameters: ['CO (ppm)'],
      },
    });
    connectionRequestsService.setClockForTests(() => now);
  });

  afterEach(() => {
    env.CONNECTION_REQUEST_AUTO_CANCEL_ENABLED = originalAutoCancelEnabled;
  });

  it('returns request table rows formatted for officer/operator grids', async () => {
    connectionRequestsService.setClockForTests(() => new Date('2026-06-08T10:00:00.000Z'));
    const request = requestDto({
      createdBy: 7,
      status: CONNECTION_REQUEST_STATUS.WAITING_CONNECTION,
      statusLabel: 'รอโรงงานตั้งค่าอุปกรณ์',
      requestType: CONNECTION_REQUEST_TYPE.ADD_MEASUREMENT_POINT,
      requestTypeLabel: 'เพิ่มจุดตรวจวัด',
      connectionDueAt: dueAt,
      measurementPoints: [
        {
          id: 1,
          pointName: 'ปล่องระบาย A',
          pointCode: 'STACK-A',
          pointType: 'STACK',
          latitude: null,
          longitude: null,
          parameters: ['NOx'],
          description: null,
        },
      ],
      statusHistory: [
        {
          id: 1,
          status: CONNECTION_REQUEST_STATUS.WAITING_CONNECTION,
          statusLabel: 'รอโรงงานตั้งค่าอุปกรณ์',
          note: null,
          changedById: 7,
          changedBy: 'นายสมชาย เจ้าหน้าที่',
          changedAt: '2026-05-28T10:00:00.000Z',
          endedAt: null,
          durationDays: null,
          durationText: null,
          isTerminal: false,
        },
      ],
    });
    const connectedRequest = requestDto({
      id: 2,
      createdBy: 7,
      status: CONNECTION_REQUEST_STATUS.CONNECTED,
      statusLabel: 'เชื่อมต่อแล้ว',
      connectionDueAt: dueAt,
    });
    const expiredDueAt = '2026-06-08T09:59:59.000Z';
    const expiredRequest = { ...request, id: 3, connectionDueAt: expiredDueAt };
    mockedRepository.list.mockResolvedValue({
      rows: [request, connectedRequest, expiredRequest],
      total: 3,
    });
    mockedRepository.findFactorySummariesForRequests.mockResolvedValue(
      new Map([[request.factoryId, factorySummary()]]),
    );

    const result = await connectionRequestsService.listTableRows({}, actorUserId, 'OWN_FACTORY');

    expect(mockedRepository.list).toHaveBeenCalledWith(
      {},
      {
        actorUserId,
        scope: 'OWN_FACTORY',
        regionalAccess: undefined,
        useAssignedFactoryAccess: true,
      },
    );
    expect(result.data[0]).toMatchObject({
      factoryName: 'บริษัท ทดสอบ จำกัด',
      industryType: 'ผลิตเคมีภัณฑ์',
      province: 'สระบุรี',
      monitoringPointCode: 'STACK-A',
      monitoringPointName: 'ปล่องระบาย A',
      codeIssuedDate: '28/05/2569',
      form: 'เพิ่มจุดตรวจวัด',
      status: 'รอโรงงานตั้งค่าอุปกรณ์',
      connectionDueAt: dueAt,
      waitingConnectionDaysRemaining: 18,
      waitingConnectionText: 'รอโรงงานตั้งค่าอุปกรณ์ภายใน 18 วัน',
    });
    expect(result.data[1]).toMatchObject({
      monitoringPointCode: null,
      monitoringPointName: null,
      status: 'เชื่อมต่อแล้ว',
      connectionDueAt: null,
      waitingConnectionDaysRemaining: null,
      waitingConnectionText: null,
    });
    expect(result.data[2]).toMatchObject({
      statusCode: CONNECTION_REQUEST_STATUS.WAITING_CONNECTION,
      connectionDueAt: expiredDueAt,
      waitingConnectionDaysRemaining: 0,
      waitingConnectionText: 'รอโรงงานตั้งค่าอุปกรณ์ภายใน 0 วัน',
    });
  });

  it.each(['ALL', 'OWN_FACTORY'] as const)(
    'pairs the request table point name with the first point code for %s',
    async (scope) => {
      const firstPoint = {
        id: 1,
        pointName: 'ปล่องระบาย A',
        pointCode: 'STACK-A',
        pointType: 'STACK' as const,
        latitude: null,
        longitude: null,
        parameters: [],
        description: null,
      };
      const points = [
        firstPoint,
        { ...firstPoint, id: 2, pointName: 'ปล่องระบาย B', pointCode: 'STACK-B' },
      ];
      mockedRepository.list.mockResolvedValue({
        rows: [
          requestDto({ measurementPoints: points }),
          requestDto({ id: 2, measurementPoints: [{ ...firstPoint, pointCode: null }] }),
        ],
        total: 2,
      });
      mockedRepository.findFactorySummariesForRequests.mockResolvedValue(new Map());

      const result = await connectionRequestsService.listTableRows({}, actorUserId, scope);

      expect(result.data[0]).toMatchObject({
        monitoringPointCode: 'STACK-A',
        monitoringPointName: 'ปล่องระบาย A',
      });
      expect(result.data[1]).toMatchObject({
        monitoringPointCode: null,
        monitoringPointName: 'ปล่องระบาย A',
      });
      expect(result.meta.total).toBe(2);
    },
  );

  it('keeps the request snapshot province when no factory master row exists', async () => {
    const request = requestDto({
      factoryId: '40100007125560',
      factoryRegistrationNo: '40100007125560',
      provinceName: 'กรุงเทพมหานคร',
    });
    mockedRepository.list.mockResolvedValue({ rows: [request], total: 1 });
    mockedRepository.findFactorySummariesForRequests.mockResolvedValue(new Map());

    const result = await connectionRequestsService.listTableRows({}, actorUserId, 'ALL');

    expect(result.data[0]?.province).toBe('กรุงเทพมหานคร');
  });

  it('uses the current POMS factory name in request rows without a factory master', async () => {
    const request = requestDto({
      factoryId: '10120000325542',
      factoryName: 'ชื่อ snapshot เดิม',
      factoryRegistrationNo: '10120000325542',
      status: CONNECTION_REQUEST_STATUS.CONNECTED,
    });
    mockedRepository.list.mockResolvedValue({ rows: [request], total: 1 });
    mockedRepository.findFactorySummariesForRequests.mockResolvedValue(new Map());
    mockedRepository.findCurrentPomsFactoryNamesForRequests.mockResolvedValue(
      new Map([['10120000325542', 'บริษัท เมโทร ปาร์ติเกิล จำกัด']]),
    );

    const result = await connectionRequestsService.listTableRows({}, actorUserId, 'ALL');

    expect(mockedRepository.findCurrentPomsFactoryNamesForRequests).toHaveBeenCalledWith([request]);
    expect(result.data[0]?.factoryName).toBe('บริษัท เมโทร ปาร์ติเกิล จำกัด');
  });

  it('passes stationId filters through request table rows for selected monitoring point history', async () => {
    mockedRepository.list.mockResolvedValue({ rows: [], total: 0 });
    mockedRepository.findFactorySummariesForRequests.mockResolvedValue(new Map());

    await connectionRequestsService.listTableRows({ stationId: 'STACK-A' }, actorUserId, 'ALL');

    expect(mockedRepository.list).toHaveBeenCalledWith(
      { stationId: 'STACK-A' },
      {
        actorUserId,
        scope: 'ALL',
        regionalAccess: undefined,
        useAssignedFactoryAccess: true,
      },
    );
  });

  it('returns request details for selected monitoring point history', async () => {
    const request = requestDto({
      createdBy: 7,
      measurementPoints: [
        {
          id: 1,
          pointName: 'ปล่องระบาย A',
          pointCode: 'STACK-A',
          pointType: 'STACK',
          latitude: null,
          longitude: null,
          parameters: ['NOx'],
          description: null,
        },
      ],
    });
    mockedRepository.list.mockResolvedValue({ rows: [request], total: 1 });
    mockedRepository.findFactorySummariesForRequests.mockResolvedValue(
      new Map([[request.factoryId, factorySummary()]]),
    );
    mockedDeviceConnectionsService.listByRequestId.mockResolvedValue([
      deviceConnectionConfig({
        requestId: request.id,
        stationId: 'STACK-A',
        deviceCode: 'STACK-A/01',
      }),
    ]);

    const result = await connectionRequestsService.listDetails(
      { stationId: 'STACK-A' },
      actorUserId,
      'OWN_FACTORY',
    );

    expect(mockedRepository.list).toHaveBeenCalledWith(
      { stationId: 'STACK-A' },
      {
        actorUserId,
        scope: 'OWN_FACTORY',
        regionalAccess: undefined,
        useAssignedFactoryAccess: true,
      },
    );
    expect(result.data[0]).toMatchObject({
      id: 1,
      requestNo: 'CEMS-0001/2569',
      factory: {
        factoryId: 'factory-001',
      },
      measurementPoints: [{ pointCode: 'STACK-A' }],
      deviceConfigs: [
        {
          stationId: 'STACK-A',
          device: [{ deviceCode: 'STACK-A/01' }],
        },
      ],
    });
    expect(result.meta.total).toBe(1);
  });

  it('returns operator factories in the original table response shape', async () => {
    mockedRepository.listFactoriesForAccess.mockResolvedValue([factorySummary()]);
    mockedRepository.listOfficerNotificationEmailsForFactories.mockResolvedValue(
      new Map([['factory-001', ['saraban_saraburi@industry.go.th']]]),
    );
    mockedRepository.listRequestsForFactories.mockResolvedValue([
      requestDto({
        status: CONNECTION_REQUEST_STATUS.CONNECTED,
        measurementPoints: [
          {
            id: 1,
            pointName: 'ปล่องระบาย A',
            pointCode: 'S0001',
            pointType: 'STACK',
            latitude: 13.7563,
            longitude: 100.5018,
            parameters: ['NOx'],
            description: null,
          },
          {
            id: 2,
            pointName: 'ปล่องระบาย B',
            pointCode: 'S0002',
            pointType: 'STACK',
            latitude: 13.7564,
            longitude: 100.5019,
            parameters: ['SO2'],
            description: null,
          },
        ],
      }),
    ]);
    mockedRepository.listConnectedMeasurementPointsForFactories.mockResolvedValue([
      {
        factoryId: '3-106-33/50สบ',
        stationId: 'S0001',
        pointName: 'ปล่องระบาย A',
        pointCode: 'S0001',
        systemType: 'CEMS',
        parameters: ['NOx'],
        documentsAndImages: [],
        data: [],
      },
    ]);

    const result = await connectionRequestsService.listOperatorFactories(
      actorUserId,
      'OWN_FACTORY',
    );

    expect(mockedRepository.listFactoriesForAccess).toHaveBeenCalledWith({
      actorUserId,
      scope: 'OWN_FACTORY',
    });
    expect(mockedRepository.listOfficerNotificationEmailsForFactories).toHaveBeenCalledWith([
      {
        factoryId: 'factory-001',
        provinceName: 'สระบุรี',
        industrialAreaType: 'OUTSIDE_INDUSTRIAL_ESTATE',
      },
    ]);
    expect(mockedRepository.listRequestsForFactories).toHaveBeenCalledWith(['factory-001']);
    expect(mockedRepository.listFavoriteFactoryIds).not.toHaveBeenCalled();
    expect(mockedRepository.listConnectedMeasurementPointsForFactories).toHaveBeenCalledWith(
      [],
      [17],
    );
    expect(mockedParameterValuesService.latestHourly).not.toHaveBeenCalled();
    expect(result.data[0]).toEqual({
      id: 1,
      factoryId: 'factory-001',
      factoryName: 'บริษัท ทดสอบ จำกัด',
      newRegistrationNo: '3-106-33/50สบ',
      oldRegistrationNo: null,
      industryType: 'ผลิตเคมีภัณฑ์',
      industryMainOrder: '106',
      industrySubOrder: '33',
      businessActivity: 'ผลิตเคมีภัณฑ์',
      eia: 'มี',
      projectName: null,
      address: '99 หมู่ 1',
      latitude: '13.7563',
      longitude: '100.5018',
      province: 'สระบุรี',
      industrialEstateName: null,
      officerNotificationEmails: ['saraban_saraburi@industry.go.th'],
      isEligible: true,
      eligibilityStatus: 'เข้าข่าย',
      monitoringPointCount: 1,
      requestStatusCode: CONNECTION_REQUEST_STATUS.CONNECTED,
      eligibilityRequest: null,
      canRequestEligibility: false,
      status: 'แสดง',
    });
    expect(result.data[0]).not.toHaveProperty('measurementPoints');
    expect(result.data[0]).not.toHaveProperty('monitoringPointCountBySystem');
  });

  it('keeps numeric master ids and gives each masterless operator factory a stable row id', async () => {
    const factories = [
      factorySummary({ id: 77, factoryId: 'with-master' }),
      factorySummary({ id: null, factoryId: '40490171025682', eligibleFactoryId: 18 }),
      factorySummary({ id: null, factoryId: '77', eligibleFactoryId: 19 }),
    ];
    mockedRepository.listFactoriesForAccess.mockResolvedValue(factories);

    const first = await connectionRequestsService.listOperatorFactories(actorUserId, 'OWN_FACTORY');

    expect(first.data.map(({ id }) => id)).toEqual([77, 'factory-40490171025682', 'factory-77']);
    expect(new Set(first.data.map(({ id }) => id)).size).toBe(3);
    expect(first.meta.total).toBe(3);
    expect(factories.map(({ id }) => id)).toEqual([77, null, null]);

    mockedRepository.listFactoriesForAccess.mockResolvedValue([...factories].reverse());
    const reordered = await connectionRequestsService.listOperatorFactories(
      actorUserId,
      'OWN_FACTORY',
    );
    expect(reordered.data.map(({ factoryId, id }) => ({ factoryId, id }))).toEqual(
      first.data.map(({ factoryId, id }) => ({ factoryId, id })).reverse(),
    );
  });

  it('gives a non-eligible operator factory without a master a non-null row id', async () => {
    mockedRepository.listFactoriesForAccess.mockResolvedValue([
      factorySummary({
        id: null,
        eligibleFactoryId: null,
        factoryId: 'not-eligible',
        isEligible: false,
        eligibilityStatus: 'ไม่เข้าข่าย',
      }),
    ]);

    const result = await connectionRequestsService.listOperatorFactories(
      actorUserId,
      'OWN_FACTORY',
    );

    expect(result.data[0]).toMatchObject({
      id: 'factory-not-eligible',
      factoryId: 'not-eligible',
      isEligible: false,
      eligibilityRequest: null,
      canRequestEligibility: true,
    });
    expect(
      mockedRepository.listOpenEligibleFactoryAddRequestsForFactoryMasterIds,
    ).toHaveBeenCalledWith([]);
  });

  it('uses IEAT officer notification emails for factories inside an industrial estate', async () => {
    mockedRepository.listFactoriesForAccess.mockResolvedValue([
      factorySummary({
        industrialAreaType: 'INDUSTRIAL_ESTATE',
        industrialEstateCode: 'MTP',
        industrialEstateName: 'นิคมอุตสาหกรรมมาบตาพุด',
      }),
    ]);
    mockedRepository.listOfficerNotificationEmailsForFactories.mockResolvedValue(
      new Map([['factory-001', ['contact@ieat.mail.go.th', 'investment.1@ieat.mail.go.th']]]),
    );
    mockedRepository.listRequestsForFactories.mockResolvedValue([]);

    const result = await connectionRequestsService.listOperatorFactories(
      actorUserId,
      'OWN_FACTORY',
    );

    expect(mockedRepository.listOfficerNotificationEmailsForFactories).toHaveBeenCalledWith([
      {
        factoryId: 'factory-001',
        provinceName: 'สระบุรี',
        industrialAreaType: 'INDUSTRIAL_ESTATE',
      },
    ]);
    expect(result.data[0]?.officerNotificationEmails).toEqual([
      'contact@ieat.mail.go.th',
      'investment.1@ieat.mail.go.th',
    ]);
    expect(result.data[0]?.industrialEstateName).toBe('นิคมอุตสาหกรรมมาบตาพุด');
  });

  it('returns selected eligible factories for officer connection request forms in the operator table shape', async () => {
    mockedEligibleFactoriesService.list.mockResolvedValue({
      data: [
        {
          id: 7,
          monitoringPointFormId: 3,
          factoryId: '3-88(2)-5/49อบ',
          factoryName: 'โรงงานเข้าข่ายจากระบบเดิม จำกัด',
          factoryRegistrationNo: '3-88(2)-5/49อบ',
          factoryClass: '8802',
          factorySubclass: '0001,0002',
          address: '88 หมู่ 2',
          provinceName: 'ชลบุรี',
          industrialEstateName: 'นิคมอุตสาหกรรมอมตะซิตี้ ชลบุรี',
          longitude: 100.7002,
          latitude: 13.5001,
          businessActivity: 'ผลิตพลังงานไฟฟ้า',
          operationStatus: 'ประกอบกิจการ',
          capitalAmount: null,
          machineryHorsepower: null,
          productionCapacity: '10 เมกะวัตต์',
          wastewaterDischargeInfo: null,
          boilerCount: null,
          boilerSizeEach: null,
          fuelUsed: null,
          hasEia: false,
          cemsConnectionStatusSummary: 'ยังไม่แล้วเสร็จ',
          wpmsConnectionStatusSummary: 'ยังไม่แล้วเสร็จ',
          measurementPoints: [
            {
              id: 31,
              systemType: 'CEMS',
              pointCode: 'S001',
              pointName: 'ปล่อง A',
              productionUnitType: null,
              productionCapacity: null,
              cemsInstallationRequiredBy: null,
              cemsInstallationRequiredOther: null,
              legalAnnexNo: [],
              accountingConnectionStatus: null,
              eligibleParameters: ['NOx'],
              exemptedParameters: [],
              connectedParameters: [],
              pendingParameters: [],
              primaryFuel: null,
              primaryFuelOther: null,
              secondaryFuel: null,
              secondaryFuelOther: null,
              attachmentLinks: [],
              attachments: [],
              details: null,
            },
            {
              id: 32,
              systemType: 'WPMS',
              pointCode: 'W001',
              pointName: 'น้ำทิ้ง A',
              productionUnitType: null,
              productionCapacity: null,
              cemsInstallationRequiredBy: null,
              cemsInstallationRequiredOther: null,
              legalAnnexNo: [],
              accountingConnectionStatus: null,
              eligibleParameters: ['BOD'],
              exemptedParameters: [],
              connectedParameters: [],
              pendingParameters: [],
              primaryFuel: null,
              primaryFuelOther: null,
              secondaryFuel: null,
              secondaryFuelOther: null,
              attachmentLinks: [],
              attachments: [],
              details: null,
            },
          ],
        },
      ],
      meta: { total: 1 },
    });
    mockedRepository.listOfficerNotificationEmailsForFactories.mockResolvedValue(
      new Map([['3-88(2)-5/49อบ', ['contact@ieat.mail.go.th']]]),
    );
    mockedRepository.listConnectedMeasurementPointsForFactories.mockResolvedValue([
      currentFactoryMeasurementPoint({
        factoryId: '3-88(2)-5/49อบ',
        pointCode: 'POM-WPMS-001',
        systemType: 'WPMS',
      }),
    ]);

    const result = await connectionRequestsService.listOfficerEligibleFactories(
      actorUserId,
      { scope: 'ALL' },
      {
        systemType: 'WPMS',
        favoriteOnly: false,
      },
    );

    expect(mockedEligibleFactoriesService.list).toHaveBeenCalledWith(
      {},
      {
        actorUserId,
        scope: { scope: 'ALL' },
        regionalAccess: undefined,
      },
    );
    expect(mockedRepository.listRequestsForFactories).not.toHaveBeenCalled();
    expect(mockedRepository.listConnectedMeasurementPointsForFactories).toHaveBeenCalledWith(
      [],
      [7],
    );
    expect(mockedRepository.listOfficerNotificationEmailsForFactories).toHaveBeenCalledWith([
      {
        factoryId: '3-88(2)-5/49อบ',
        provinceName: 'ชลบุรี',
        industrialAreaType: 'INDUSTRIAL_ESTATE',
      },
    ]);
    expect(result).toEqual({
      data: [
        {
          id: 7,
          factoryId: '3-88(2)-5/49อบ',
          factoryName: 'โรงงานเข้าข่ายจากระบบเดิม จำกัด',
          newRegistrationNo: '3-88(2)-5/49อบ',
          oldRegistrationNo: null,
          industryType: 'ผลิตพลังงานไฟฟ้า',
          industryMainOrder: '8802',
          industrySubOrder: '0001,0002',
          businessActivity: 'ผลิตพลังงานไฟฟ้า',
          eia: 'ไม่มี',
          projectName: null,
          address: '88 หมู่ 2',
          latitude: '13.5001',
          longitude: '100.7002',
          province: 'ชลบุรี',
          industrialEstateName: 'นิคมอุตสาหกรรมอมตะซิตี้ ชลบุรี',
          officerNotificationEmails: ['contact@ieat.mail.go.th'],
          isEligible: true,
          eligibilityStatus: 'เข้าข่าย',
          monitoringPointCount: 1,
          requestStatusCode: null,
          eligibilityRequest: null,
          canRequestEligibility: false,
          status: 'แสดง',
        },
      ],
      meta: { total: 1 },
    });
  });

  it('forwards the officer region boundary to eligible factory reads', async () => {
    mockedEligibleFactoriesService.list.mockResolvedValue({
      data: [
        selectedEligibleFactory({
          id: 10,
          factoryId: 'factory-favorite-east',
          factoryRegistrationNo: 'factory-favorite-east',
          provinceName: 'ชลบุรี',
        }),
        selectedEligibleFactory({
          id: 11,
          factoryId: 'factory-not-favorite-east',
          factoryRegistrationNo: 'factory-not-favorite-east',
          provinceName: 'ชลบุรี',
        }),
      ],
      meta: { total: 2 },
    });

    const result = await connectionRequestsService.listOfficerEligibleFactories(
      actorUserId,
      {
        scope: 'IN_REGION',
        region: 'ภาคตะวันออก',
        province: null,
      },
      { favoriteOnly: true },
      { regions: ['ภาคตะวันออก'] },
    );

    expect(mockedRepository.listFavoriteFactoryIds).not.toHaveBeenCalled();
    expect(mockedRepository.listRequestsForFactories).not.toHaveBeenCalled();
    expect(mockedEligibleFactoriesService.list).toHaveBeenCalledWith(
      {},
      {
        actorUserId,
        scope: {
          scope: 'IN_REGION',
          region: 'ภาคตะวันออก',
          province: null,
        },
        regionalAccess: { regions: ['ภาคตะวันออก'] },
      },
    );
    expect(mockedRepository.listConnectedMeasurementPointsForFactories).toHaveBeenCalledWith(
      [],
      [10, 11],
    );
    expect(result.data.map((factory) => factory.factoryId)).toEqual([
      'factory-favorite-east',
      'factory-not-favorite-east',
    ]);
    expect(result.meta.total).toBe(2);
    expect(result.data.map((factory) => factory.industrialEstateName)).toEqual([null, null]);
  });

  it('keeps all accessible operator factories even when they are inactive or not eligible', async () => {
    mockedRepository.listFactoriesForAccess.mockResolvedValue([
      factorySummary({
        factoryId: 'factory-eligible',
        factoryName: 'โรงงานเข้าข่าย',
      }),
      factorySummary({
        factoryId: 'factory-inactive',
        factoryName: 'โรงงานปิดใช้งาน',
        isActive: false,
      }),
      factorySummary({
        factoryId: 'factory-ineligible',
        factoryName: 'โรงงานไม่เข้าข่าย',
        isEligible: false,
        eligibilityStatus: 'ไม่เข้าข่าย',
        industrialEstateName: 'นิคมจากข้อมูลโรงงานที่ยังไม่เข้าข่าย',
      }),
    ]);
    mockedRepository.listRequestsForFactories.mockResolvedValue([
      requestDto({
        factoryId: 'factory-eligible',
        status: CONNECTION_REQUEST_STATUS.CONNECTED,
        measurementPoints: [
          {
            id: 1,
            pointName: 'ปล่องระบาย A',
            pointCode: 'S0001',
            pointType: 'STACK',
            latitude: null,
            longitude: null,
            parameters: ['NOx'],
            description: null,
          },
        ],
      }),
    ]);

    const result = await connectionRequestsService.listOperatorFactories(
      actorUserId,
      'OWN_FACTORY',
    );

    expect(mockedRepository.listRequestsForFactories).toHaveBeenCalledWith([
      'factory-eligible',
      'factory-inactive',
    ]);
    expect(result.data.map((factory) => factory.factoryId)).toEqual([
      'factory-eligible',
      'factory-inactive',
      'factory-ineligible',
    ]);
    expect(result.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 1,
          factoryId: 'factory-ineligible',
          factoryName: 'โรงงานไม่เข้าข่าย',
          newRegistrationNo: null,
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
          industrialEstateName: null,
          officerNotificationEmails: [],
          isEligible: false,
          eligibilityStatus: 'ไม่เข้าข่าย',
          monitoringPointCount: 0,
          requestStatusCode: null,
          eligibilityRequest: null,
          canRequestEligibility: true,
          status: 'แสดง',
        }),
      ]),
    );
    expect(result.meta.total).toBe(3);
  });

  it('hydrates pending eligibility requests in one batch and disables duplicate requests', async () => {
    mockedRepository.listFactoriesForAccess.mockResolvedValue([
      factorySummary({
        id: 1,
        factoryId: 'factory-eligible',
        newRegistrationNo: 'REG-ELIGIBLE',
      }),
      factorySummary({
        id: 2,
        eligibleFactoryId: null,
        factoryId: 'factory-pending',
        newRegistrationNo: 'REG-PENDING',
        isEligible: false,
        eligibilityStatus: 'ไม่เข้าข่าย',
      }),
      factorySummary({
        id: 3,
        eligibleFactoryId: null,
        factoryId: 'factory-ready',
        newRegistrationNo: 'REG-READY',
        isEligible: false,
        eligibilityStatus: 'ไม่เข้าข่าย',
      }),
    ]);
    mockedRepository.listOpenEligibleFactoryAddRequestsForFactoryMasterIds.mockResolvedValue(
      new Map([
        [
          2,
          {
            id: 41,
            status: 'PENDING_REVIEW' as const,
            statusLabel: 'รอพิจารณา' as const,
            submittedAt: '2026-08-31T03:00:00.000Z',
          },
        ],
      ]),
    );

    const result = await connectionRequestsService.listOperatorFactories(
      actorUserId,
      'OWN_FACTORY',
    );

    expect(
      mockedRepository.listOpenEligibleFactoryAddRequestsForFactoryMasterIds,
    ).toHaveBeenCalledTimes(1);
    expect(
      mockedRepository.listOpenEligibleFactoryAddRequestsForFactoryMasterIds,
    ).toHaveBeenCalledWith([2, 3]);
    expect(result.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          factoryId: 'factory-eligible',
          eligibilityRequest: null,
          canRequestEligibility: false,
        }),
        expect.objectContaining({
          factoryId: 'factory-pending',
          eligibilityRequest: {
            id: 41,
            status: 'PENDING_REVIEW',
            statusLabel: 'รอพิจารณา',
            submittedAt: '2026-08-31T03:00:00.000Z',
          },
          canRequestEligibility: false,
        }),
        expect.objectContaining({
          factoryId: 'factory-ready',
          eligibilityRequest: null,
          canRequestEligibility: true,
        }),
      ]),
    );
  });

  it('annotates every owned factory from active POMS points independently of eligibility', async () => {
    mockedRepository.listFactoriesForAccess.mockResolvedValue([
      factorySummary({
        id: 1,
        factoryId: 'factory-connected',
        newRegistrationNo: 'REG-CONNECTED',
      }),
      factorySummary({
        id: 2,
        eligibleFactoryId: null,
        factoryId: 'factory-pending',
        factoryName: 'โรงงานรอเชื่อมต่อ',
        newRegistrationNo: 'REG-PENDING',
        isEligible: false,
        eligibilityStatus: 'ไม่เข้าข่าย',
      }),
      factorySummary({
        id: 3,
        eligibleFactoryId: null,
        factoryId: 'factory-connected-ineligible',
        factoryName: 'โรงงานไม่เข้าข่ายแต่เชื่อมแล้ว',
        newRegistrationNo: 'REG-CONNECTED-INELIGIBLE',
        isEligible: false,
        eligibilityStatus: 'ไม่เข้าข่าย',
      }),
    ]);
    mockedRepository.listConnectedMeasurementPointsForFactories.mockResolvedValue([
      currentFactoryMeasurementPoint({ factoryId: 'REG-CONNECTED' }),
      currentFactoryMeasurementPoint({
        factoryId: 'factory-connected-ineligible',
        stationId: 'S0002',
        pointCode: 'S0002',
      }),
    ]);
    mockedRepository.listFavoriteFactoryIds.mockResolvedValue(['factory-connected-ineligible']);
    mockedRepository.listRequestsForFactories.mockResolvedValue([
      requestDto({
        id: 145,
        requestNo: 'CEMS-0145/2569',
        factoryId: 'factory-pending',
        factoryRegistrationNo: 'REG-PENDING',
        status: CONNECTION_REQUEST_STATUS.PENDING_DESIGN_REVIEW,
        statusLabel: 'รอพิจารณาแบบ',
        updatedAt: '2026-08-18T03:15:00.000Z',
      }),
    ]);

    const result = await connectionRequestsService.listOperatorFactoryOverview(actorUserId);

    expect(mockedRepository.listFactoriesForAccess).toHaveBeenCalledWith({
      actorUserId,
      scope: 'OWN_FACTORY',
    });
    expect(mockedRepository.listConnectedMeasurementPointsForFactories).toHaveBeenCalledWith(
      expect.arrayContaining([
        'factory-connected',
        'REG-CONNECTED',
        'factory-pending',
        'REG-PENDING',
        'factory-connected-ineligible',
        'REG-CONNECTED-INELIGIBLE',
      ]),
      [17],
    );
    expect(mockedRepository.listRequestsForFactories).toHaveBeenCalledWith(
      expect.arrayContaining([
        'factory-connected',
        'REG-CONNECTED',
        'factory-pending',
        'REG-PENDING',
        'factory-connected-ineligible',
        'REG-CONNECTED-INELIGIBLE',
      ]),
    );
    expect(result.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          factoryId: 'factory-connected',
          pomsMembershipStatus: 'IN_POMS',
          pomsMembershipStatusLabel: 'อยู่ในระบบ POMS',
        }),
        expect.objectContaining({
          factoryId: 'factory-pending',
          newRegistrationNo: 'REG-PENDING',
          isEligible: false,
          pomsMembershipStatus: 'NOT_IN_POMS',
          pomsMembershipStatusLabel: 'ยังไม่อยู่ในระบบ POMS',
          measurementPoints: [],
        }),
        expect.objectContaining({
          factoryId: 'factory-connected-ineligible',
          newRegistrationNo: 'REG-CONNECTED-INELIGIBLE',
          isEligible: false,
          isFavorite: true,
          pomsMembershipStatus: 'IN_POMS',
          measurementPoints: [expect.objectContaining({ stationId: 'S0002' })],
        }),
      ]),
    );
    result.data.forEach((factory) => {
      expect(factory).not.toHaveProperty('latestConnectionRequest');
    });
    expect(result.meta).toEqual({
      total: 3,
      summary: {
        all: 3,
        inPoms: 2,
        connectionInProgress: 1,
        notConnected: 0,
      },
    });
  });

  it('does not treat a completed request as active POMS membership without a current point', async () => {
    mockedRepository.listFactoriesForAccess.mockResolvedValue([
      factorySummary({ factoryId: 'factory-disconnected' }),
    ]);
    mockedRepository.listRequestsForFactories.mockResolvedValue([
      requestDto({
        factoryId: 'factory-disconnected',
        status: CONNECTION_REQUEST_STATUS.CONNECTED,
        statusLabel: 'เชื่อมต่อแล้ว',
      }),
    ]);

    const result = await connectionRequestsService.listOperatorFactoryOverview(actorUserId);

    expect(result.data[0]).toEqual(
      expect.objectContaining({
        factoryId: 'factory-disconnected',
        pomsMembershipStatus: 'NOT_IN_POMS',
      }),
    );
    expect(result.data[0]).not.toHaveProperty('latestConnectionRequest');
    expect(result.meta.summary).toEqual({
      all: 1,
      inPoms: 0,
      connectionInProgress: 0,
      notConnected: 1,
    });
  });

  it('filters the owned factory overview by current POMS system and membership', async () => {
    mockedRepository.listFactoriesForAccess.mockResolvedValue([
      factorySummary({ factoryId: 'factory-connected' }),
      factorySummary({ id: 2, eligibleFactoryId: null, factoryId: 'factory-not-connected' }),
    ]);
    mockedRepository.listConnectedMeasurementPointsForFactories.mockResolvedValue([
      currentFactoryMeasurementPoint({ factoryId: 'factory-connected', systemType: 'CEMS' }),
    ]);

    const connected = await connectionRequestsService.listOperatorFactoryOverview(actorUserId, {
      systemType: 'CEMS',
      pomsMembershipStatus: 'IN_POMS',
    });
    const notConnected = await connectionRequestsService.listOperatorFactoryOverview(actorUserId, {
      pomsMembershipStatus: 'NOT_IN_POMS',
    });

    expect(connected.data.map((factory) => factory.factoryId)).toEqual(['factory-connected']);
    expect(notConnected.data.map((factory) => factory.factoryId)).toEqual([
      'factory-not-connected',
    ]);
  });

  it('returns dashboard rows with negative measurement values normalized to ERROR', async () => {
    connectionRequestsService.setClockForTests(() => new Date('2026-02-25T15:50:00.000Z'));

    mockedRepository.listFactoriesForAccess.mockResolvedValue([
      factorySummary({
        oldRegistrationNo: 'รง.4-เก่า-001',
        industryMainOrder: '8802',
        industrySubOrder: null,
        eia: 'ไม่มี',
        hasEia: false,
        regionCode: 'ภาคตะวันออก',
        regionName: 'ภาคตะวันออก',
        provinceCode: '24',
        provinceName: 'ฉะเชิงเทรา',
        industrialEstateCode: 'MTP',
        industrialEstateName: 'นิคมอุตสาหกรรมมาบตาพุด',
      }),
    ]);
    mockedRepository.listFactoryMainTypeLabels.mockResolvedValue(
      new Map([['8802', 'ประเภทโรงงานลำดับที่ 88(2): การผลิตพลังงานไฟฟ้าจากพลังงานความร้อน']]),
    );
    mockedRepository.listFavoriteFactoryIds.mockResolvedValue(['factory-001']);
    mockedParameterValuesService.latestHourly.mockResolvedValueOnce({
      data: [
        {
          station_id: 'NB-C21',
          cdate: '2026-02-25',
          ctime: '21.00-21.59 น.',
          co_value: -0.05,
          co_status: 1,
          nox_value: -10.54,
          nox_status: 6,
          temp_value: 93.35,
          temp_status: 9,
          o2_value: '-12.58',
          flow_value: 1981710,
          flow_units: 'm3/hr',
          flow_status: 'Maintenance',
        },
      ],
      meta: {
        stationId: 'S0001',
        interval: '60m',
        schemaName: 'ingest',
        tableName: 'S0001_data_60m',
        count: 1,
        registeredParameters: ['CO', 'NOx', 'Temp', 'O2', 'Flow'],
        returnedColumns: [
          'station_id',
          'cdate',
          'ctime',
          'co_value',
          'co_status',
          'nox_value',
          'nox_status',
          'temp_value',
          'temp_status',
          'o2_value',
          'flow_value',
          'flow_status',
        ],
      },
    });
    mockedRepository.listConnectedMeasurementPointsForFactories.mockResolvedValue([
      {
        factoryId: 'factory-001',
        stationId: 'S0001',
        pointName: 'ปล่องระบาย A',
        pointCode: 'S0001',
        systemType: 'CEMS',
        parameters: ['CO', 'NOx', 'Temp', 'O2', 'Flow Rate (m3/hr)', 'Flow (m3/hr)', 'Flow (L/s)'],
        measurementInstruments: {
          parameters: [
            {
              parameter: 'CO (ppm)',
              standardCriteria: {
                enabled: true,
                standardValue: 0.5,
                rows: [{ level: 'normal', min: 0, max: 0.4, internalNote: 'do not expose' }],
                internalSecret: 'do not expose',
              },
              eiaCriteria: {
                enabled: true,
                standardValue: 0.4,
                rows: [],
                deviceConfig: { dbPass: 'do not expose' },
              },
            },
            {
              parameter: 'Temperature (°C)',
              standardCriteria: { enabled: true, standardValue: 180, rows: [] },
              eiaCriteria: null,
            },
            {
              parameter: 'Flow (m3/hr)',
              standardCriteria: { enabled: true, standardValue: 2_000_000, rows: [] },
              eiaCriteria: null,
            },
            {
              parameter: 'Flow Rate (m3/hr)',
              standardCriteria: null,
              eiaCriteria: { enabled: true, standardValue: 1_800_000, rows: [] },
            },
          ],
        },
        factoryLogo: {
          title: 'สัญลักษณ์ของโรงงานหรือโลโก้บริษัท',
          fileUrl: 'https://example.com/files/current-profile-logo.png',
        },
        documentsAndImages: [
          {
            title: 'รายงานผลการทำ RATA หรือ อื่นๆ ที่เทียบเท่า ของระบบ CEMS ครั้งล่าสุด',
            fileUrl: 'https://example.com/files/rata.pdf',
          },
          {
            title: 'เอกสารอื่น',
            fileUrl: 'https://example.com/files/other.pdf',
          },
          {
            title: 'ภาพถ่ายหน้าโรงงานหรือป้ายโรงงาน',
            fileUrl: 'https://example.com/files/factory-front.png',
          },
          {
            title: 'สัญลักษณ์ของโรงงานหรือโลโก้บริษัท',
            fileUrl: 'https://example.com/files/logo.png',
          },
        ],
        data: [],
      },
    ]);

    const result = await connectionRequestsService.listOperatorFactoryDashboard(
      actorUserId,
      'OWN_FACTORY',
    );

    expect(mockedRepository.listFactoriesForAccess).toHaveBeenCalledWith({
      actorUserId,
      scope: 'OWN_FACTORY',
      connectedPomsOnly: false,
      homeDashboard: true,
    });
    expect(mockedRepository.listConnectedMeasurementPointsForFactories).toHaveBeenCalledWith(
      expect.arrayContaining(['factory-001', '3-106-33/50สบ']),
      [17],
    );
    expect(mockedRepository.listRequestsForFactories).not.toHaveBeenCalled();
    expect(result.data[0]).toMatchObject({
      id: 1,
      eligibleFactoryId: 17,
      factoryId: 'factory-001',
      factoryName: 'บริษัท ทดสอบ จำกัด',
      newRegistrationNo: '3-106-33/50สบ',
      oldRegistrationNo: 'รง.4-เก่า-001',
      factoryLogoUrl: 'https://example.com/files/current-profile-logo.png',
      industryMainOrder: '8802',
      industryMainOrderLabel: 'ประเภทโรงงานลำดับที่ 88(2): การผลิตพลังงานไฟฟ้าจากพลังงานความร้อน',
      industrySubOrder: null,
      eia: 'ไม่มี',
      hasEia: false,
      regionCode: 'ภาคตะวันออก',
      regionName: 'ภาคตะวันออก',
      provinceCode: '24',
      provinceName: 'ฉะเชิงเทรา',
      province: 'สระบุรี',
      address: '99 หมู่ 1',
      latitude: '13.7563',
      longitude: '100.5018',
      districtCode: null,
      districtName: null,
      industrialAreaType: 'INDUSTRIAL_ESTATE',
      industrialAreaTypeLabel: 'ในนิคมอุตสาหกรรม',
      industrialEstateCode: 'MTP',
      industrialEstateName: 'นิคมอุตสาหกรรมมาบตาพุด',
      isFavorite: true,
      hasLatestHourlyMeasurement: true,
      monitoringPointCountBySystem: [
        { systemType: 'CEMS', count: 1 },
        { systemType: 'WPMS', count: 0 },
      ],
      status: 'แสดง',
      measurementPoints: [
        {
          stationId: 'S0001',
          pointName: 'ปล่องระบาย A',
          pointCode: 'S0001',
          systemType: 'CEMS',
          parameters: [
            'CO (ppm)',
            'NOx (ppm)',
            'Temp. (°C)',
            'O2 (%)',
            'Flow Rate (m3/hr)',
            'Flow (L/s)',
          ],
          parameterStandards: [
            {
              parameter: 'CO (ppm)',
              standardCriteria: {
                enabled: true,
                standardValue: 0.5,
                rows: [{ level: 'normal', min: 0, max: 0.4 }],
              },
              eiaCriteria: { enabled: true, standardValue: 0.4, rows: [] },
            },
            { parameter: 'NOx (ppm)', standardCriteria: null, eiaCriteria: null },
            {
              parameter: 'Temp. (°C)',
              standardCriteria: { enabled: true, standardValue: 180, rows: [] },
              eiaCriteria: null,
            },
            { parameter: 'O2 (%)', standardCriteria: null, eiaCriteria: null },
            {
              parameter: 'Flow Rate (m3/hr)',
              standardCriteria: null,
              eiaCriteria: { enabled: true, standardValue: 1_800_000, rows: [] },
            },
            { parameter: 'Flow (L/s)', standardCriteria: null, eiaCriteria: null },
          ],
          data: [
            {
              station_id: 'NB-C21',
              cdate: '2026-02-25',
              ctime: '21.00-21.59 น.',
              'CO (ppm)': 'ERROR',
              'NOx (ppm)': 'Shut Down',
              'Temp. (°C)': 'No Discharge',
              'O2 (%)': 'ERROR',
              'Flow Rate (m3/hr)': 'Maintenance',
              'Flow (L/s)': null,
            },
          ],
        },
      ],
    });
    expect(mockedParameterValuesService.latestHourly).toHaveBeenCalledWith(
      'S0001',
      { actorUserId, scope: 'OWN_FACTORY' },
      { date: '2026-02-25', hour: 21 },
      { homeHour: true },
    );
    expect(result.data[0]).not.toHaveProperty('requestStatus');
    expect(result.data[0]).not.toHaveProperty('requestStatusCode');
    expect(result.data[0]).not.toHaveProperty('systemTypes');
    expect(result.data[0].measurementPoints[0]).not.toHaveProperty('requestId');
    expect(result.data[0].measurementPoints[0]).not.toHaveProperty('latestHourlyMeasurement');
    expect(result.data[0].measurementPoints[0]?.parameterStandards[0]).toEqual({
      parameter: 'CO (ppm)',
      standardCriteria: {
        enabled: true,
        standardValue: 0.5,
        rows: [{ level: 'normal', min: 0, max: 0.4 }],
      },
      eiaCriteria: { enabled: true, standardValue: 0.4, rows: [] },
    });
  });

  it('marks latest hourly measurements available when every point is in the latest completed Bangkok hour', async () => {
    connectionRequestsService.setClockForTests(() => new Date('2026-08-08T15:50:00.000Z'));
    mockedRepository.listFactoriesForAccess.mockResolvedValue([factorySummary()]);
    mockedRepository.listConnectedMeasurementPointsForFactories.mockResolvedValue([
      currentFactoryMeasurementPoint({ stationId: 'S0001', pointCode: 'S0001' }),
      currentFactoryMeasurementPoint({
        stationId: 'S0002',
        pointCode: 'S0002',
        pointName: 'ปล่องระบาย B',
      }),
    ]);
    mockedParameterValuesService.latestHourly
      .mockResolvedValueOnce(
        latestHourlyResult('S0001', [
          { station_id: 'S0001', cdate: '2026-08-08', ctime: '21:00:00' },
        ]),
      )
      .mockResolvedValueOnce(
        latestHourlyResult('S0002', [
          { station_id: 'S0002', cdate: '2026-08-08', ctime: '21.00-21.59 น.' },
        ]),
      );

    const result = await connectionRequestsService.listOperatorFactoryDashboard(
      actorUserId,
      'OWN_FACTORY',
    );

    expect(result.data[0]?.hasLatestHourlyMeasurement).toBe(true);
  });

  it('uses the previous Bangkok hour while the current hourly calculation is incomplete', async () => {
    connectionRequestsService.setClockForTests(() => new Date('2026-08-08T14:25:00.000Z'));
    mockedRepository.listFactoriesForAccess.mockResolvedValue([factorySummary()]);
    mockedRepository.listConnectedMeasurementPointsForFactories.mockResolvedValue([
      currentFactoryMeasurementPoint({ stationId: 'S0001', pointCode: 'S0001' }),
    ]);
    mockedParameterValuesService.latestHourly.mockResolvedValueOnce(
      latestHourlyResult('S0001', [
        { station_id: 'S0001', cdate: '2026-08-08', ctime: '20:00:00' },
      ]),
    );

    const result = await connectionRequestsService.listOperatorFactoryDashboard(
      actorUserId,
      'OWN_FACTORY',
    );

    expect(mockedParameterValuesService.latestHourly).toHaveBeenCalledWith(
      'S0001',
      { actorUserId, scope: 'OWN_FACTORY' },
      { date: '2026-08-08', hour: 20 },
      { homeHour: true },
    );
    expect(result.data[0]?.measurementPoints[0]?.data[0]?.ctime).toBe('20:00:00');
    expect(result.data[0]?.hasLatestHourlyMeasurement).toBe(true);
  });

  it('uses the previous Bangkok calendar date before the first hourly calculation finishes', async () => {
    connectionRequestsService.setClockForTests(() => new Date('2026-08-08T17:05:00.000Z'));
    mockedRepository.listFactoriesForAccess.mockResolvedValue([factorySummary()]);
    mockedRepository.listConnectedMeasurementPointsForFactories.mockResolvedValue([
      currentFactoryMeasurementPoint({ stationId: 'S0001', pointCode: 'S0001' }),
    ]);
    mockedParameterValuesService.latestHourly.mockResolvedValueOnce(
      latestHourlyResult('S0001', [
        { station_id: 'S0001', cdate: '2026-08-08', ctime: '23:00:00' },
      ]),
    );

    const result = await connectionRequestsService.listOperatorFactoryDashboard(
      actorUserId,
      'OWN_FACTORY',
    );

    expect(mockedParameterValuesService.latestHourly).toHaveBeenCalledWith(
      'S0001',
      { actorUserId, scope: 'OWN_FACTORY' },
      { date: '2026-08-08', hour: 23 },
      { homeHour: true },
    );
    expect(result.data[0]?.hasLatestHourlyMeasurement).toBe(true);
  });

  it('uses one completed-hour snapshot when measurement loading crosses an hour boundary', async () => {
    let currentTime = new Date('2026-08-08T15:59:59.000Z');
    connectionRequestsService.setClockForTests(() => currentTime);
    mockedRepository.listFactoriesForAccess.mockResolvedValue([factorySummary()]);
    mockedRepository.listConnectedMeasurementPointsForFactories.mockResolvedValue([
      currentFactoryMeasurementPoint({ stationId: 'S0001', pointCode: 'S0001' }),
    ]);
    mockedParameterValuesService.latestHourly.mockImplementationOnce(async () => {
      currentTime = new Date('2026-08-08T16:00:00.000Z');
      return latestHourlyResult('S0001', [
        { station_id: 'S0001', cdate: '2026-08-08', ctime: '21:00:00' },
      ]);
    });

    const result = await connectionRequestsService.listOperatorFactoryDashboard(
      actorUserId,
      'OWN_FACTORY',
    );

    expect(result.data[0]?.hasLatestHourlyMeasurement).toBe(true);
  });

  it('marks latest hourly measurements unavailable when any point is from an earlier hour', async () => {
    connectionRequestsService.setClockForTests(() => new Date('2026-08-08T15:50:00.000Z'));
    mockedRepository.listFactoriesForAccess.mockResolvedValue([factorySummary()]);
    mockedRepository.listConnectedMeasurementPointsForFactories.mockResolvedValue([
      currentFactoryMeasurementPoint({ stationId: 'S0001', pointCode: 'S0001' }),
      currentFactoryMeasurementPoint({
        stationId: 'S0002',
        pointCode: 'S0002',
        pointName: 'ปล่องระบาย B',
      }),
    ]);
    mockedParameterValuesService.latestHourly
      .mockResolvedValueOnce(
        latestHourlyResult('S0001', [
          { station_id: 'S0001', cdate: '2026-08-08', ctime: '21:00:00' },
        ]),
      )
      .mockResolvedValueOnce(
        latestHourlyResult('S0002', [
          { station_id: 'S0002', cdate: '2026-08-08', ctime: '20:00:00' },
        ]),
      );

    const result = await connectionRequestsService.listOperatorFactoryDashboard(
      actorUserId,
      'OWN_FACTORY',
    );

    expect(result.data[0]?.hasLatestHourlyMeasurement).toBe(false);
  });

  it('marks latest hourly measurements unavailable when a point has the same hour on an earlier date', async () => {
    connectionRequestsService.setClockForTests(() => new Date('2026-08-08T15:50:00.000Z'));
    mockedRepository.listFactoriesForAccess.mockResolvedValue([factorySummary()]);
    mockedRepository.listConnectedMeasurementPointsForFactories.mockResolvedValue([
      currentFactoryMeasurementPoint({ stationId: 'S0001', pointCode: 'S0001' }),
      currentFactoryMeasurementPoint({
        stationId: 'S0002',
        pointCode: 'S0002',
        pointName: 'ปล่องระบาย B',
      }),
    ]);
    mockedParameterValuesService.latestHourly
      .mockResolvedValueOnce(
        latestHourlyResult('S0001', [
          { station_id: 'S0001', cdate: '2026-08-08', ctime: '21:00:00' },
        ]),
      )
      .mockResolvedValueOnce(
        latestHourlyResult('S0002', [
          { station_id: 'S0002', cdate: '2026-08-07', ctime: '21:00:00' },
        ]),
      );

    const result = await connectionRequestsService.listOperatorFactoryDashboard(
      actorUserId,
      'OWN_FACTORY',
    );

    expect(result.data[0]?.hasLatestHourlyMeasurement).toBe(false);
  });

  it('marks latest hourly measurements unavailable when any point has no data', async () => {
    connectionRequestsService.setClockForTests(() => new Date('2026-08-08T15:50:00.000Z'));
    mockedRepository.listFactoriesForAccess.mockResolvedValue([factorySummary()]);
    mockedRepository.listConnectedMeasurementPointsForFactories.mockResolvedValue([
      currentFactoryMeasurementPoint({ stationId: 'S0001', pointCode: 'S0001' }),
      currentFactoryMeasurementPoint({
        stationId: 'S0002',
        pointCode: 'S0002',
        pointName: 'ปล่องระบาย B',
      }),
    ]);
    mockedParameterValuesService.latestHourly
      .mockResolvedValueOnce(
        latestHourlyResult('S0001', [
          { station_id: 'S0001', cdate: '2026-08-08', ctime: '22:00:00' },
        ]),
      )
      .mockResolvedValueOnce(latestHourlyResult('S0002', []));

    const result = await connectionRequestsService.listOperatorFactoryDashboard(
      actorUserId,
      'OWN_FACTORY',
    );

    expect(result.data[0]?.hasLatestHourlyMeasurement).toBe(false);
  });

  it('loads hourly measurements when the station id uses the annual point-code format', async () => {
    const stationId = 'CEMS-0001/2569';
    mockedRepository.listFactoriesForAccess.mockResolvedValue([
      factorySummary({ factoryId: 'factory-001', factoryName: 'บริษัท ทดสอบ จำกัด' }),
    ]);
    mockedRepository.listConnectedMeasurementPointsForFactories.mockResolvedValue([
      {
        factoryId: 'factory-001',
        stationId,
        pointName: 'ปล่องระบาย A',
        pointCode: stationId,
        systemType: 'CEMS',
        parameters: ['NOx (ppm)'],
        data: [],
      },
    ]);
    mockedParameterValuesService.latestHourly.mockResolvedValue({
      data: [],
      meta: {
        stationId,
        interval: '60m',
        schemaName: 'ingest',
        tableName: `${stationId}_data_60m`,
        count: 0,
        registeredParameters: ['NOx (ppm)'],
        returnedColumns: [],
      },
    });

    await connectionRequestsService.listOperatorFactoryDashboard(actorUserId, 'OWN_FACTORY');

    expect(mockedParameterValuesService.latestHourly).toHaveBeenCalledWith(
      stationId,
      { actorUserId, scope: 'OWN_FACTORY' },
      { date: '2026-05-27', hour: 16 },
      { homeHour: true },
    );
  });

  it('keeps dashboard measurement values for registered parameters that share a base code', async () => {
    connectionRequestsService.setClockForTests(() => new Date('2026-06-10T17:30:00.000Z'));
    mockedRepository.listFactoriesForAccess.mockResolvedValue([
      factorySummary({ factoryId: 'factory-001', factoryName: 'บริษัท ทดสอบ จำกัด' }),
    ]);
    mockedRepository.listConnectedMeasurementPointsForFactories.mockResolvedValue([
      {
        factoryId: 'factory-001',
        stationId: 'S0001',
        pointName: 'ปล่องระบาย A',
        pointCode: 'S0001',
        systemType: 'CEMS',
        parameters: ['CO2 (%)', 'CO2 (ppm)'],
        data: [],
      },
    ]);
    mockedParameterValuesService.latestHourly.mockResolvedValueOnce({
      data: [
        {
          station_id: 'S0001',
          co2_value: '563',
          co2_units: 'ppm',
          cdate: '2026-06-10',
          ctime: '23:00:00',
        },
      ],
      meta: {
        stationId: 'S0001',
        interval: '60m',
        schemaName: 'ingest',
        tableName: 'S0001_data_60m',
        count: 1,
        registeredParameters: ['CO2 (%)', 'CO2 (ppm)'],
        returnedColumns: ['station_id', 'co2_value', 'co2_units', 'cdate', 'ctime'],
      },
    });

    const result = await connectionRequestsService.listOperatorFactoryDashboard(
      actorUserId,
      'OWN_FACTORY',
    );

    expect(result.data[0]?.measurementPoints[0]?.data).toEqual([
      {
        station_id: 'S0001',
        'CO2 (%)': null,
        'CO2 (ppm)': '563',
        cdate: '2026-06-10',
        ctime: '23:00:00',
      },
    ]);
  });

  it('filters operator factories by requested CEMS or WPMS system type', async () => {
    mockedRepository.listFactoriesForAccess.mockResolvedValue([
      factorySummary({ factoryId: 'factory-cems', factoryName: 'โรงงาน CEMS' }),
      factorySummary({ factoryId: 'factory-wpms', factoryName: 'โรงงาน WPMS' }),
    ]);
    mockedRepository.listConnectedMeasurementPointsForFactories.mockResolvedValue([
      {
        factoryId: 'factory-cems',
        stationId: 'S0001',
        pointName: 'ปล่อง A',
        pointCode: 'S0001',
        systemType: 'CEMS',
        parameters: ['NOx'],
        data: [],
      },
      {
        factoryId: 'factory-wpms',
        stationId: 'P0001',
        pointName: 'น้ำทิ้ง A',
        pointCode: 'P0001',
        systemType: 'WPMS',
        parameters: ['BOD'],
        data: [],
      },
    ]);

    const result = await connectionRequestsService.listOperatorFactoryDashboard(
      actorUserId,
      'OWN_FACTORY',
      { systemType: 'WPMS' },
    );

    expect(result.data).toHaveLength(1);
    expect(result.data[0]).toMatchObject({
      factoryId: 'factory-wpms',
      status: 'แสดง',
      measurementPoints: [{ stationId: 'P0001', systemType: 'WPMS' }],
    });
  });

  it('matches connected measurement points by factory registration aliases', async () => {
    mockedRepository.listFactoriesForAccess.mockResolvedValue([
      factorySummary({
        factoryId: 'factory-001',
        newRegistrationNo: 'REG-001',
        oldRegistrationNo: 'OLD-001',
      }),
    ]);
    mockedRepository.listConnectedMeasurementPointsForFactories.mockResolvedValue([
      {
        factoryId: 'REG-001',
        stationId: 'S0001',
        pointName: 'ปล่อง A',
        pointCode: 'S0001',
        systemType: 'CEMS',
        parameters: ['NOx'],
        data: [],
      },
    ]);

    const result = await connectionRequestsService.listOperatorFactoryDashboard(
      actorUserId,
      'OWN_FACTORY',
    );

    expect(mockedRepository.listConnectedMeasurementPointsForFactories).toHaveBeenCalledWith(
      ['factory-001', 'REG-001', 'OLD-001'],
      [17],
    );
    expect(result.data).toHaveLength(1);
    expect(result.data[0]).toMatchObject({
      factoryId: 'factory-001',
      newRegistrationNo: 'REG-001',
      measurementPoints: [{ stationId: 'S0001' }],
    });
  });

  it('returns an officer-connected eligible factory without a factory master row', async () => {
    mockedRepository.listFactoriesForAccess.mockResolvedValue([
      factorySummary({
        id: null,
        eligibleFactoryId: 17,
        factoryId: '40100007125560',
        factoryName: 'โรงงานที่เจ้าหน้าที่เชื่อมต่อ',
        newRegistrationNo: '40100007125560',
        isActive: true,
      }),
    ]);
    mockedRepository.listConnectedMeasurementPointsForFactories.mockResolvedValue([
      {
        factoryId: 'LEGACY-SOURCE-ID',
        eligibleFactoryId: 17,
        stationId: 'S4010',
        pointName: 'จุดตรวจวัดจากเจ้าหน้าที่',
        pointCode: 'S4010',
        systemType: 'CEMS',
        parameters: ['CO (ppm)'],
        data: [],
      },
    ]);

    const result = await connectionRequestsService.listOperatorFactoryDashboard(
      actorUserId,
      { scope: 'ALL' },
      { connectedOnly: true },
    );

    expect(mockedRepository.listFactoriesForAccess).toHaveBeenCalledWith({
      actorUserId,
      scope: { scope: 'ALL' },
      regionalAccess: undefined,
      connectedPomsOnly: true,
      homeDashboard: true,
    });
    expect(mockedRepository.listConnectedMeasurementPointsForFactories).toHaveBeenCalledWith(
      expect.arrayContaining(['40100007125560']),
      [17],
    );
    expect(result.data).toEqual([
      expect.objectContaining({
        id: null,
        eligibleFactoryId: 17,
        factoryId: '40100007125560',
        newRegistrationNo: '40100007125560',
        measurementPoints: [expect.objectContaining({ stationId: 'S4010' })],
      }),
    ]);
  });

  it('keeps factory rows loadable when latest hourly parameter values fail', async () => {
    mockedRepository.listFactoriesForAccess.mockResolvedValue([factorySummary()]);
    mockedRepository.listConnectedMeasurementPointsForFactories.mockResolvedValue([
      {
        factoryId: 'factory-001',
        stationId: 'S0001',
        pointName: 'ปล่องระบาย A',
        pointCode: 'S0001',
        systemType: 'CEMS',
        parameters: ['NOx'],
        data: [],
      },
    ]);
    mockedParameterValuesService.latestHourly.mockRejectedValueOnce(
      new Error('parameter source database unavailable'),
    );

    const result = await connectionRequestsService.listOperatorFactoryDashboard(
      actorUserId,
      'OWN_FACTORY',
    );

    expect(result.data[0]?.measurementPoints[0]).toMatchObject({
      stationId: 'S0001',
      data: [],
    });
    expect(mockedLogger.warn).toHaveBeenCalledWith(
      '[operator-factories] Failed to load latest hourly measurement values',
      { errorType: 'Error' },
    );
  });

  it('excludes factories whose display status is hidden', async () => {
    mockedRepository.listFactoriesForAccess.mockResolvedValue([
      factorySummary({ factoryId: 'factory-visible', factoryName: 'โรงงานแสดง', isActive: true }),
      factorySummary({ factoryId: 'factory-hidden', factoryName: 'โรงงานซ่อน', isActive: false }),
    ]);
    mockedRepository.listConnectedMeasurementPointsForFactories.mockResolvedValue([
      {
        factoryId: 'factory-visible',
        stationId: 'S0001',
        pointName: 'ปล่อง A',
        pointCode: 'S0001',
        systemType: 'CEMS',
        parameters: ['NOx'],
        data: [],
      },
      {
        factoryId: 'factory-hidden',
        stationId: 'S0002',
        pointName: 'ปล่อง B',
        pointCode: 'S0002',
        systemType: 'CEMS',
        parameters: ['NOx'],
        data: [],
      },
    ]);

    const result = await connectionRequestsService.listOperatorFactoryDashboard(
      actorUserId,
      'OWN_FACTORY',
    );

    expect(result.data).toHaveLength(1);
    expect(result.data[0]).toMatchObject({
      factoryId: 'factory-visible',
      status: 'แสดง',
    });
  });

  it('omits eligible factories without connected measurement points from the home dashboard', async () => {
    mockedRepository.listFactoriesForAccess.mockResolvedValue([
      factorySummary({ factoryId: 'factory-connected', factoryName: 'โรงงานมีจุดตรวจวัด' }),
      factorySummary({ factoryId: 'factory-without-point', factoryName: 'โรงงานไม่มีจุดตรวจวัด' }),
    ]);
    mockedRepository.listConnectedMeasurementPointsForFactories.mockResolvedValue([
      {
        factoryId: 'factory-connected',
        stationId: 'S0001',
        pointName: 'ปล่อง A',
        pointCode: 'S0001',
        systemType: 'CEMS',
        parameters: ['NOx'],
        data: [],
      },
    ]);

    const result = await connectionRequestsService.listOperatorFactoryDashboard(
      actorUserId,
      'OWN_FACTORY',
    );

    expect(result.data).toHaveLength(1);
    expect(result.data[0]).toMatchObject({
      id: 1,
      eligibleFactoryId: 17,
      factoryId: 'factory-connected',
      measurementPoints: [{ stationId: 'S0001' }],
    });
  });

  it('excludes factories without connected measurement points when connectedOnly is requested', async () => {
    mockedRepository.listFactoriesForAccess.mockResolvedValue([
      factorySummary({ factoryId: 'factory-connected', factoryName: 'โรงงานมีจุดตรวจวัด' }),
      factorySummary({ factoryId: 'factory-without-point', factoryName: 'โรงงานไม่มีจุดตรวจวัด' }),
    ]);
    mockedRepository.listConnectedMeasurementPointsForFactories.mockResolvedValue([
      {
        factoryId: 'factory-connected',
        stationId: 'S0001',
        pointName: 'ปล่อง A',
        pointCode: 'S0001',
        systemType: 'CEMS',
        parameters: ['NOx'],
        data: [],
      },
    ]);

    const result = await connectionRequestsService.listOperatorFactoryDashboard(
      actorUserId,
      'OWN_FACTORY',
      { connectedOnly: true },
    );

    expect(result.data).toHaveLength(1);
    expect(result.data[0]).toMatchObject({
      factoryId: 'factory-connected',
      measurementPoints: [{ stationId: 'S0001' }],
    });
  });

  it('returns an eligible factory identity on the public map without a factory master row', async () => {
    mockedRepository.listFactoriesForAccess.mockResolvedValue([
      factorySummary({
        id: null,
        eligibleFactoryId: 29,
        factoryId: '10740000125491',
        factoryName: 'โรงงานแผนที่สาธารณะ',
        newRegistrationNo: '10740000125491',
      }),
    ]);
    mockedRepository.listPublicConnectedMeasurementPointsForFactories.mockResolvedValue([
      currentFactoryMeasurementPoint({
        eligibleFactoryId: 29,
        factoryId: 'LEGACY-PUBLIC-ID',
        stationId: 'S1074',
        pointCode: 'S1074',
      }),
    ]);

    const result = await connectionRequestsService.listPublicFactoryMapPoints();

    expect(result.data).toEqual([
      expect.objectContaining({
        id: null,
        eligibleFactoryId: 29,
        factoryId: '10740000125491',
        measurementPoints: [expect.objectContaining({ stationId: 'S1074' })],
      }),
    ]);
    expect(result.data[0]).toHaveProperty('hasLatestHourlyMeasurement', false);
  });

  it('filters the public dashboard source by the requested new registration number', async () => {
    const requestedRegistrationNo = '40100007125560';
    const otherRegistrationNo = '10740000125491';
    mockedRepository.listFactoriesForAccess.mockResolvedValue([
      factorySummary({
        eligibleFactoryId: 29,
        factoryId: otherRegistrationNo,
        newRegistrationNo: otherRegistrationNo,
      }),
      factorySummary({
        eligibleFactoryId: 30,
        factoryId: requestedRegistrationNo,
        newRegistrationNo: requestedRegistrationNo,
      }),
    ]);
    mockedRepository.listPublicConnectedMeasurementPointsForFactories.mockResolvedValue([
      currentFactoryMeasurementPoint({
        eligibleFactoryId: 30,
        factoryId: 'LEGACY-REQUESTED-ID',
        stationId: 'S4010',
        pointCode: 'S4010',
      }),
    ]);

    const result = await connectionRequestsService.listPublicFactoryMapPoints({
      registrationNo: requestedRegistrationNo,
    });

    const [lookupKeys, eligibleFactoryIds] =
      mockedRepository.listPublicConnectedMeasurementPointsForFactories.mock.calls[0];
    expect(lookupKeys).toContain(requestedRegistrationNo);
    expect(lookupKeys).not.toContain(otherRegistrationNo);
    expect(eligibleFactoryIds).toEqual([30]);
    expect(result).toMatchObject({
      data: [{ factoryId: requestedRegistrationNo }],
      meta: { total: 1 },
    });
  });

  it('returns public map measurements with negative values normalized to ERROR', async () => {
    connectionRequestsService.setClockForTests(() => new Date('2026-06-10T16:50:00.000Z'));
    mockedRepository.listFactoriesForAccess.mockResolvedValue([
      factorySummary({
        factoryId: 'factory-connected',
        factoryName: 'โรงงานมีจุดตรวจวัด',
      }),
      factorySummary({
        factoryId: 'factory-without-point',
        factoryName: 'โรงงานไม่มีจุดตรวจวัด',
      }),
    ]);
    mockedRepository.listFavoriteFactoryIds.mockResolvedValue(['factory-connected']);
    mockedRepository.listPublicConnectedMeasurementPointsForFactories.mockResolvedValue([
      {
        factoryId: 'factory-connected',
        stationId: 'S0001',
        pointName: 'ปล่อง A',
        pointCode: 'S0001',
        systemType: 'CEMS',
        parameters: ['NOx', 'Flow Rate (m3/hr)', 'Flow (m3/hr)'],
        measurementInstruments: {
          parameters: [
            {
              parameter: 'NOx (ppm)',
              standardCriteria: {
                enabled: true,
                standardValue: 120,
                rows: [],
                internalSecret: 'do not expose',
              },
              eiaCriteria: null,
            },
            {
              parameter: 'Flow Rate (m3/hr)',
              standardCriteria: null,
              eiaCriteria: { enabled: true, standardValue: 1500, rows: [] },
            },
          ],
        },
        documentsAndImages: [
          {
            title: 'สัญลักษณ์ของโรงงานหรือโลโก้บริษัท',
            fileUrl: 'https://example.com/files/public-logo.png',
          },
        ],
        data: [],
      },
    ]);
    mockedParameterValuesService.latestHourly.mockResolvedValueOnce({
      data: [
        {
          station_id: 'S0001',
          nox_value: '-10.5',
          nox_units: 'ppm',
          flow_value: '1234.5',
          flow_units: 'm3/hr',
          cdate: '2026-06-10',
          ctime: '22:00:00',
        },
      ],
      meta: {
        stationId: 'S0001',
        interval: '60m',
        schemaName: 'ingest',
        tableName: 'S0001_data_60m',
        count: 1,
        registeredParameters: ['NOx (ppm)', 'Flow Rate (m3/hr)', 'Flow (m3/hr)'],
        returnedColumns: [
          'station_id',
          'nox_value',
          'nox_units',
          'flow_value',
          'flow_units',
          'cdate',
          'ctime',
        ],
      },
    });

    const result = await connectionRequestsService.listPublicFactoryMapPoints();

    expect(mockedRepository.listFactoriesForAccess).toHaveBeenCalledWith({
      actorUserId: 0,
      scope: 'ALL',
      regionalAccess: undefined,
      connectedPomsOnly: true,
      homeDashboard: true,
    });
    expect(mockedRepository.listPublicConnectedMeasurementPointsForFactories).toHaveBeenCalledWith(
      expect.arrayContaining(['factory-connected', '3-106-33/50สบ']),
      [17],
    );
    expect(mockedRepository.listConnectedMeasurementPointsForFactories).not.toHaveBeenCalled();
    expect(mockedRepository.listFavoriteFactoryIds).not.toHaveBeenCalled();
    expect(mockedParameterValuesService.latestHourly).toHaveBeenCalledWith(
      'S0001',
      { actorUserId: 0, scope: 'ALL' },
      { date: '2026-06-10', hour: 22 },
      { homeHour: true },
    );
    expect(result.data).toHaveLength(1);
    expect(result.data[0]).toMatchObject({
      id: 1,
      eligibleFactoryId: 17,
      factoryId: 'factory-connected',
      factoryLogoUrl: 'https://example.com/files/public-logo.png',
      monitoringPointCountBySystem: [
        { systemType: 'CEMS', count: 1 },
        { systemType: 'WPMS', count: 0 },
      ],
      measurementPoints: [
        {
          stationId: 'S0001',
          pointName: 'ปล่อง A',
          pointCode: 'S0001',
          systemType: 'CEMS',
          parameters: ['NOx (ppm)', 'Flow Rate (m3/hr)'],
          parameterStandards: [
            {
              parameter: 'NOx (ppm)',
              standardCriteria: { enabled: true, standardValue: 120, rows: [] },
              eiaCriteria: null,
            },
            {
              parameter: 'Flow Rate (m3/hr)',
              standardCriteria: null,
              eiaCriteria: { enabled: true, standardValue: 1500, rows: [] },
            },
          ],
          data: [
            {
              station_id: 'S0001',
              'NOx (ppm)': 'ERROR',
              'Flow Rate (m3/hr)': '1234.5',
              cdate: '2026-06-10',
              ctime: '22:00:00',
            },
          ],
        },
      ],
    });
    expect(result.data[0]).not.toHaveProperty('isFavorite');
    expect(result.data[0]).toHaveProperty('hasLatestHourlyMeasurement', true);
    expect(result.data[0].measurementPoints[0]?.parameterStandards[0]).toEqual({
      parameter: 'NOx (ppm)',
      standardCriteria: { enabled: true, standardValue: 120, rows: [] },
      eiaCriteria: null,
    });
  });

  it('keeps visible, unconnected and non-eligible owned factories on the connection-request picker', async () => {
    const ownedFactories = Array.from({ length: 7 }, (_, index) => {
      const isEligible = index < 2;
      return factorySummary({
        id: index + 1,
        eligibleFactoryId: isEligible ? 17 + index : undefined,
        factoryId: `factory-${index + 1}`,
        factoryName: isEligible ? `โรงงานเข้าข่าย ${index + 1}` : `โรงงานไม่เข้าข่าย ${index + 1}`,
        isEligible,
        eligibilityStatus: isEligible ? 'เข้าข่าย' : 'ไม่เข้าข่าย',
        newRegistrationNo: `REG-${index + 1}`,
      });
    });
    mockedRepository.listFactoriesForAccess.mockResolvedValue(ownedFactories);
    mockedRepository.listConnectedMeasurementPointsForFactories.mockResolvedValue([
      {
        factoryId: 'factory-1',
        stationId: 'S0001',
        pointName: 'ปล่อง A',
        pointCode: 'S0001',
        systemType: 'CEMS',
        parameters: ['NOx'],
        data: [],
      },
    ]);

    const result = await connectionRequestsService.listOperatorFactories(
      actorUserId,
      'OWN_FACTORY',
    );

    expect(mockedRepository.listConnectedMeasurementPointsForFactories).toHaveBeenCalledWith(
      [],
      [17, 18],
    );
    expect(result.data).toHaveLength(7);
    expect(result.data.filter((factory) => factory.isEligible)).toHaveLength(2);
    expect(result.data.filter((factory) => !factory.isEligible)).toHaveLength(5);
    expect(result.data[0]).toMatchObject({
      factoryId: 'factory-1',
      isEligible: true,
      eligibilityStatus: 'เข้าข่าย',
      status: 'แสดง',
    });
    expect(result.data[2]).toMatchObject({
      id: 3,
      factoryId: 'factory-3',
      factoryName: 'โรงงานไม่เข้าข่าย 3',
      newRegistrationNo: null,
      oldRegistrationNo: null,
      industryType: null,
      industryMainOrder: null,
      industrySubOrder: null,
      businessActivity: null,
      eia: null,
      projectName: null,
      province: null,
      address: null,
      latitude: null,
      longitude: null,
      officerNotificationEmails: [],
      isEligible: false,
      eligibilityStatus: 'ไม่เข้าข่าย',
      monitoringPointCount: 0,
      requestStatusCode: null,
      status: 'แสดง',
    });
  });

  it('toggles factory favorites only after resolving the factory through the actor access scope', async () => {
    mockedRepository.findFactoryGeneral.mockResolvedValue(factoryGeneral());
    mockedRepository.setFactoryFavorite.mockResolvedValue({
      factoryId: 'factory-001',
      isFavorite: true,
    });

    const result = await connectionRequestsService.setOperatorFactoryFavorite(
      'factory-001',
      true,
      actorUserId,
      'OWN_FACTORY',
    );

    expect(mockedRepository.findFactoryGeneral).toHaveBeenCalledWith('factory-001', {
      actorUserId,
      scope: 'OWN_FACTORY',
    });
    expect(mockedRepository.setFactoryFavorite).toHaveBeenCalledWith(
      actorUserId,
      'factory-001',
      true,
    );
    expect(result).toEqual({ factoryId: 'factory-001', isFavorite: true });
  });

  it('returns factory general data for add measurement point form prefill', async () => {
    const factory = factoryGeneral();
    mockedRepository.findFactoryGeneral.mockResolvedValue(factory);

    const result = await connectionRequestsService.getFactoryGeneral(
      'factory-001',
      actorUserId,
      'OWN_FACTORY',
    );

    expect(mockedRepository.findFactoryGeneral).toHaveBeenCalledWith('factory-001', {
      actorUserId,
      scope: 'OWN_FACTORY',
    });
    expect(result.formDefaults).toEqual({
      factoryId: 'factory-001',
      factoryName: 'บริษัท ทดสอบ จำกัด',
      factoryRegistrationNo: '3-106-33/50สบ',
    });
  });

  it('returns request detail with factory summary and device configs for PDF/prefill', async () => {
    const request = requestDto({ createdBy: actorUserId });
    mockedRepository.findById.mockResolvedValue(request);
    mockedRepository.findFactorySummariesForRequests.mockResolvedValue(
      new Map([[request.factoryId, factorySummary({ businessActivity: null })]]),
    );
    mockedDeviceConnectionsService.listByRequestId.mockResolvedValue([
      {
        id: 10,
        requestId: 1,
        stationId: 'STACK-A',
        protocol: 'MODBUS_TCP',
        settings: { hostIp: '192.168.1.10', slaveId: 1, port: 502 },
        channels: [],
        statusManagement: null,
        createdBy: actorUserId,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
      },
    ]);

    const result = await connectionRequestsService.getDetail(1, actorUserId, 'OWN_FACTORY');

    expect(result.factory?.province).toBe('สระบุรี');
    expect(result.factory?.businessActivity).toBe('ผลิตเคมีภัณฑ์');
    expect(result.deviceConfigs).toHaveLength(1);
    expect(result.deviceConfigs[0]).toMatchObject({
      stationId: 'STACK-A',
      device: [
        {
          protocol: 'MODBUS_TCP',
          settings: { hostIp: '192.168.1.10', slaveId: 1, port: 502 },
        },
      ],
      channels: [],
    });
  });

  it('allows an assigned factory operator to read a request created by an officer', async () => {
    const request = requestDto({ createdBy: 99 });
    mockedRepository.findByIdForReadAccess.mockResolvedValue(request);

    await expect(connectionRequestsService.getById(1, actorUserId, 'OWN_FACTORY')).resolves.toEqual(
      request,
    );
    expect(mockedRepository.findByIdForReadAccess).toHaveBeenCalledWith(1, {
      actorUserId,
      scope: 'OWN_FACTORY',
      regionalAccess: undefined,
    });
    expect(mockFactorySourceDb).toHaveBeenCalledWith(`${env.FACTORY_DB_SCHEMA}.TUMBOL`);
  });

  it('returns a form-only request payload that can be sent back to the strict resubmit contract', async () => {
    const request = requestDto({
      eligibleFactoryId: 77,
      createdBy: 99,
      measurementPoints: [
        {
          id: 501,
          pointName: 'ปล่องระบาย A',
          pointCode: 'STACK-A',
          pointType: 'STACK',
          latitude: 13.75,
          longitude: 100.5,
          parameters: ['CO (ppm)'],
          description: 'จุดตรวจวัดหลัก',
          monitoringPointStatus: 'เชื่อมต่อครบแล้ว',
          details: null,
          documentsAndImages: [],
          measurementInstruments: {
            converterBrand: null,
            converterModel: null,
            parameters: [{ parameter: 'CO (ppm)', technique: 'NDIR' }],
          },
          pointCodeAssignmentMode: 'AUTO',
        },
      ],
    });
    Object.assign(request.measurementPoints[0], {
      connectedPointId: 701,
      sourceMeasurementPointId: 501,
    });
    mockedRepository.findByIdForReadAccess.mockResolvedValue(request);

    const result = await connectionRequestsService.getForm(1, actorUserId, 'OWN_FACTORY');

    expect(mockedRepository.findByIdForReadAccess).toHaveBeenCalledWith(1, {
      actorUserId,
      scope: 'OWN_FACTORY',
      regionalAccess: undefined,
    });
    expect(result).toEqual({
      ...toConnectionRequestFormDTO(request),
      expectedUpdatedAt: request.updatedAt,
    });
    expect(result).not.toHaveProperty('id');
    expect(result).not.toHaveProperty('eligibleFactoryId');
    expect(result).not.toHaveProperty('requestNo');
    expect(result).not.toHaveProperty('status');
    expect(result).not.toHaveProperty('statusHistory');
    expect(result).not.toHaveProperty('createdBy');
    expect(result.measurementPoints[0]).not.toHaveProperty('id');
    expect(result.measurementPoints[0]).not.toHaveProperty('connectedPointId');
    expect(result.measurementPoints[0]).not.toHaveProperty('sourceMeasurementPointId');
    expect(result.measurementPoints[0]).not.toHaveProperty('pointCodeAssignmentMode');
    expect(resubmitConnectionRequestWithTypeSchema.safeParse(result).success).toBe(true);
  });

  it('prefills only the requested factory fields and combines factory images from all points', async () => {
    const photo = { title: 'ภาพถ่ายหน้าโรงงานหรือป้ายโรงงาน', fileUrl: '/uploads/front.png' };
    const secondPhoto = { ...photo, fileUrl: '/uploads/sign.png' };
    const logo = {
      title: 'สัญลักษณ์ของโรงงานหรือโลโก้บริษัท',
      link: 'https://example.com/logo.png',
    };
    const source = requestDto({
      id: 17,
      measurementPoints: [
        {
          id: 1,
          pointName: 'A',
          pointType: 'STACK',
          parameters: [],
          documentsAndImages: [photo, { title: 'แผนผัง', fileUrl: '/uploads/plan.pdf' }],
        },
        {
          id: 2,
          pointName: 'B',
          pointType: 'STACK',
          parameters: [],
          documentsAndImages: [photo, secondPhoto, logo],
        },
      ] as ConnectionRequestDTO['measurementPoints'],
    });
    mockedRepository.findPreviousRequestForReadAccess.mockResolvedValue(source);

    const result = await connectionRequestsService.getPreviousRequest(
      'factory-001',
      42,
      'OWN_FACTORY',
    );

    expect(result).toMatchObject({
      hasPreviousRequest: true,
      sourceRequestId: 17,
      formData: {
        factoryId: source.factoryId,
        factoryName: source.factoryName,
        factoryRegistrationNo: source.factoryRegistrationNo,
        address: source.address,
        eia: source.eia,
        latitude: source.latitude,
        longitude: source.longitude,
        factoryFrontPhotos: [photo, secondPhoto],
        factoryLogo: logo,
        contactName: source.contactName,
        contactPhone: source.contactPhone,
        contactEmail: source.contactEmail,
        contactPersons: source.contactPersons,
        notificationEmails: source.notificationEmails,
      },
    });
    for (const field of [
      'measurementPoints',
      'status',
      'id',
      'requestType',
      'systemType',
      'officerNotificationEmails',
      'informationProviderName',
      'remarks',
    ]) {
      expect(result.formData).not.toHaveProperty(field);
    }
    expect(result.formData?.factoryFrontPhotos).not.toBe(
      source.measurementPoints[0].documentsAndImages,
    );
  });

  it('keeps absent images and contact lists explicitly empty on a previous request', async () => {
    mockedRepository.findPreviousRequestForReadAccess.mockResolvedValue(
      requestDto({
        measurementPoints: [],
        contactPersons: [],
        notificationEmails: [],
        contactEmail: null,
      }),
    );
    const result = await connectionRequestsService.getPreviousRequest('factory-001', 42, 'ALL');
    expect(result.formData).toMatchObject({
      factoryFrontPhotos: [],
      factoryLogo: null,
      contactPersons: [],
      notificationEmails: [],
      contactEmail: null,
    });
  });

  it('passes regional request access through to previous-request lookup', async () => {
    mockedRepository.findPreviousRequestForReadAccess.mockResolvedValue(null);
    const scope = { scope: 'IN_PROVINCE' as const, province: 'สระบุรี' };
    await connectionRequestsService.getPreviousRequest('factory-001', 42, scope);
    expect(mockedRepository.findPreviousRequestForReadAccess).toHaveBeenCalledWith('factory-001', {
      actorUserId: 42,
      scope,
      regionalAccess: undefined,
    });
  });

  it('omits an empty measurement-point parameters array so the returned form remains resubmittable', () => {
    const result = toConnectionRequestFormDTO(
      requestDto({
        contactPersons: [],
        measurementPoints: [
          {
            id: 502,
            pointName: 'จุดระบายน้ำทิ้ง A',
            pointCode: null,
            pointType: 'WASTEWATER',
            latitude: null,
            longitude: null,
            parameters: [],
            description: null,
          },
        ],
        systemType: 'WPMS',
      }),
    );

    expect(result).not.toHaveProperty('contactPersons');
    expect(result.measurementPoints[0]).not.toHaveProperty('parameters');
    expect(resubmitConnectionRequestWithTypeSchema.safeParse(result).success).toBe(true);
  });

  it('uses the same scoped request read for detail and device-config GETs', async () => {
    const request = requestDto({
      createdBy: 99,
      measurementPoints: [
        {
          id: 1,
          pointName: 'ปล่องระบาย A',
          pointCode: 'STACK-A',
          pointType: 'STACK',
          latitude: null,
          longitude: null,
          parameters: ['NOx'],
          description: null,
        },
      ],
    });
    mockedRepository.findByIdForReadAccess.mockResolvedValue(request);
    mockedRepository.findFactorySummariesForRequests.mockResolvedValue(new Map());
    mockedDeviceConnectionsService.listByRequestId.mockResolvedValue([
      deviceConnectionConfig({ requestId: 1 }),
    ]);

    await expect(
      connectionRequestsService.getDetail(1, actorUserId, 'OWN_FACTORY'),
    ).resolves.toBeDefined();
    await expect(
      connectionRequestsService.getDeviceConfigFormDetail(1, 'STACK-A', actorUserId, 'OWN_FACTORY'),
    ).resolves.toBeDefined();
    await expect(
      connectionRequestsService.getSingleDeviceConfigFormDetail(1, 10, actorUserId, 'OWN_FACTORY'),
    ).resolves.toBeDefined();

    expect(mockedRepository.findByIdForReadAccess).toHaveBeenCalledTimes(3);
  });

  it('hides a request from an unassigned non-owner factory operator', async () => {
    mockedRepository.findByIdForReadAccess.mockResolvedValue(null);

    await expect(
      connectionRequestsService.getById(1, actorUserId, 'OWN_FACTORY'),
    ).rejects.toMatchObject({
      code: 'NOT_FOUND',
      message: 'Connection request not found',
    });
  });

  it('blocks regional officers from reading request detail outside their permission region scope', async () => {
    mockedRepository.findByIdForReadAccess.mockResolvedValue(null);

    await expect(
      connectionRequestsService.getById(
        1,
        actorUserId,
        { scope: 'IN_REGION', region: 'ภาคตะวันออก', province: null },
        {
          regions: ['ภาคตะวันออก'],
        },
      ),
    ).rejects.toMatchObject({
      code: 'NOT_FOUND',
      message: 'Connection request not found',
    });
  });

  it('does not let regional access narrow ALL-scoped request reads', async () => {
    mockedRepository.findById.mockResolvedValue(
      requestDto({
        createdBy: 99,
        regionName: 'ภาคเหนือ',
        regionCode: 'ภาคเหนือ',
      }),
    );

    await expect(
      connectionRequestsService.getById(1, actorUserId, 'ALL', {
        regions: ['ภาคตะวันออก'],
      }),
    ).resolves.toMatchObject({
      id: 1,
      regionName: 'ภาคเหนือ',
    });
  });

  it('uses regional access for base IN_REGION request reads when the scope omits region details', async () => {
    mockedRepository.findById.mockResolvedValue(
      requestDto({
        createdBy: 99,
        regionName: 'ภาคตะวันออก',
        regionCode: 'ภาคตะวันออก',
      }),
    );

    await expect(
      connectionRequestsService.getById(
        1,
        actorUserId,
        { scope: 'IN_REGION', region: null, province: null },
        { regions: ['ภาคตะวันออก'] },
      ),
    ).resolves.toMatchObject({
      id: 1,
      regionName: 'ภาคตะวันออก',
    });
  });

  it('rejects detail when the access-filtered repository returns no request', async () => {
    mockedRepository.findByIdForReadAccess.mockResolvedValue(null);

    await expect(
      connectionRequestsService.getById(
        1,
        actorUserId,
        { scope: 'IN_REGION', region: 'ภาคตะวันออก', province: null },
        undefined,
      ),
    ).rejects.toMatchObject({
      code: 'NOT_FOUND',
      message: 'Connection request not found',
    });
  });

  it('does not let request ownership bypass a non-owner regional scope', async () => {
    mockedRepository.findByIdForReadAccess.mockResolvedValue(null);

    await expect(
      connectionRequestsService.getById(
        1,
        actorUserId,
        { scope: 'IN_REGION', region: 'ภาคตะวันออก', province: null },
        { regions: ['ภาคตะวันออก'] },
      ),
    ).rejects.toMatchObject({
      code: 'NOT_FOUND',
      message: 'Connection request not found',
    });
  });

  it.each(serialProtocols)('maps %s config to form fields', async (protocol) => {
    const request = requestDto({
      createdBy: actorUserId,
      measurementPoints: [
        {
          id: 1,
          pointName: 'ปล่องระบาย A',
          pointCode: 'STACK-A',
          pointType: 'STACK',
          latitude: null,
          longitude: null,
          parameters: ['NOx'],
          description: null,
        },
      ],
    });
    mockedRepository.findById.mockResolvedValue(request);
    mockedDeviceConnectionsService.listByRequestId.mockResolvedValue([
      {
        id: 10,
        requestId: 1,
        stationId: 'STACK-A',
        deviceCode: 'STACK-A/RTU-01',
        protocol,
        settings: {
          comPort: 1,
          slaveId: 1,
          baudRate: 9600,
          parity: 'NONE',
          stopBits: 1,
          dataBits: 8,
          quantity: 1,
          valueRange: { min: 0, max: 200 },
        },
        channels: [
          {
            addressId: 40001,
            dataType: 'NOx (ppm)',
            testMode: true,
            valueRange: { min: 0, max: 200 },
            valueFormat: 'MEASUREMENT_VALUE',
            offset: 0,
            encoding: 'UNSIGNED16_BIG_ENDIAN',
            status: 'Maintenance',
          },
        ],
        statusManagement: {
          selectedParameters: ['NOx'],
          startAt: '2026-05-30T10:00',
          endAt: '2026-05-30T11:00',
          status: 'Maintenance',
          schedules: [
            {
              selectedParameters: ['NOx (ppm)'],
              startAt: '2026-05-30T10:00:00+07:00',
              endAt: '2026-05-30T11:00:00+07:00',
              status: 'Maintenance',
            },
            {
              selectedParameters: ['NOx (ppm)'],
              startAt: '2026-05-30T13:00:00+07:00',
              endAt: '2026-05-30T14:00:00+07:00',
              status: 'Calibration',
            },
          ],
        },
        createdBy: actorUserId,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
      },
    ]);

    const result = await connectionRequestsService.getDeviceConfigFormDetail(
      1,
      'STACK-A',
      actorUserId,
      'OWN_FACTORY',
    );

    expect(result).toMatchObject({
      requestId: 1,
      stationId: 'STACK-A',
      parameterOptions: ['NOx', 'NOx (ppm)'],
      deviceCodeOptions: ['STACK-A/RTU-01'],
      connectionForms: [
        {
          configId: 10,
          type: protocol === 'DCON_ASCII' ? 'DCON' : 'Modbus RTU',
          deviceCode: 'STACK-A/RTU-01',
          values: {
            comport: '1',
            slaveId: '1',
            baudRate: '9600',
            parity: 'None',
            measureMin: '0',
            measureMax: '200',
          },
        },
      ],
      parameterMappings: [
        {
          deviceCode: 'STACK-A/RTU-01',
          addressId: '40001',
          parameter: 'NOx (ppm)',
          testMode: false,
          valueFormat: 'ค่าข้อมูลตรวจวัด',
          encodingData: 'Unsigned16 - Big Endian',
          status: 'Maintenance',
        },
      ],
      statusManagement: {
        selectedParameters: ['NOx'],
        startAt: '2026-05-30 10:00:00',
        endAt: '2026-05-30 11:00:00',
        status: 'Maintenance',
      },
    });
    expect(Object.keys(result.rawConfigs)).toEqual([
      'stationId',
      'device',
      'channels',
      'statusManagement',
    ]);
    expect(result.statusManagement.schedules).toEqual([
      {
        selectedParameters: ['NOx (ppm)'],
        startAt: '2026-05-30 10:00:00',
        endAt: '2026-05-30 11:00:00',
        status: 'Maintenance',
      },
      {
        selectedParameters: ['NOx (ppm)'],
        startAt: '2026-05-30 13:00:00',
        endAt: '2026-05-30 14:00:00',
        status: 'Calibration',
      },
    ]);
    expect(result.rawConfigs.statusManagement).toEqual(result.statusManagement);
    expect(result.rawConfigs.device[0]).toMatchObject({
      deviceCode: 'STACK-A/RTU-01',
      protocol,
      settings: {
        comPort: 1,
        slaveId: 1,
      },
    });
    expect(result.rawConfigs.channels[0]).toMatchObject({
      deviceCode: 'STACK-A/RTU-01',
      addressId: 40001,
      dataType: 'NOx (ppm)',
      testMode: false,
    });
    expect(result.rawConfigs.channels[0]).not.toHaveProperty('unit');
  });

  it('returns database table names and blank form values for nullable device config fields', async () => {
    const request = requestDto({
      createdBy: actorUserId,
      measurementPoints: [
        {
          id: 1,
          pointName: 'ปล่องระบาย A',
          pointCode: 'STACK-A',
          pointType: 'STACK',
          latitude: null,
          longitude: null,
          parameters: ['NOx (ppm)'],
          description: null,
        },
      ],
    });
    mockedRepository.findById.mockResolvedValue(request);
    mockedDeviceConnectionsService.listByRequestId.mockResolvedValue([
      deviceConnectionConfig({
        id: 11,
        requestId: 1,
        stationId: 'STACK-A',
        deviceCode: 'STACK-A/DB-01',
        protocol: 'MSSQL',
        settings: {
          hostIp: null,
          port: null,
          dbUser: null,
          dbPass: null,
          dbName: null,
          minuteTableName: 'measurements_1m',
          fiveMinuteTableName: 'measurements_5m',
          hourlyTableName: 'measurements_1h',
          valueRange: { min: null, max: 500 },
        },
        channels: [
          {
            addressId: null,
            dataType: 'NOx (ppm)',
            testMode: null,
            valueRange: { min: null, max: 500 },
            alertLow: null,
            alertHigh: null,
            valueFormat: null,
            offset: null,
            encoding: null,
            status: null,
          },
        ],
      }),
    ]);

    const result = await connectionRequestsService.getDeviceConfigFormDetail(
      1,
      'STACK-A',
      actorUserId,
      'OWN_FACTORY',
    );

    expect(result.connectionForms[0].values).toMatchObject({
      hostIp: '',
      port: '',
      dbUser: '',
      dbPass: '',
      dbName: '',
      minuteTableName: 'measurements_1m',
      fiveMinuteTableName: 'measurements_5m',
      hourlyTableName: 'measurements_1h',
      measureMin: '',
      measureMax: '500',
    });
    expect(result.parameterMappings[0]).toMatchObject({
      addressId: '',
      min: '',
      max: '500',
      testMode: false,
      alertLow: '',
      alertHigh: '',
      valueFormat: '',
      offset: '',
      encodingData: '',
      status: '',
    });
    expect(result.rawConfigs.device[0].settings).toMatchObject({
      minuteTableName: 'measurements_1m',
      fiveMinuteTableName: 'measurements_5m',
      hourlyTableName: 'measurements_1h',
    });
    expect(result.rawConfigs.channels[0]).toMatchObject({
      addressId: null,
      valueRange: { min: null, max: 500 },
      testMode: false,
      valueFormat: null,
      offset: null,
      encoding: null,
      status: null,
    });
  });

  it('maps POMS_BOX configs back to the POMS Box form option', async () => {
    const request = requestDto({
      createdBy: actorUserId,
      measurementPoints: [
        {
          id: 1,
          pointName: 'ปล่องระบาย A',
          pointCode: 'S1128',
          pointType: 'STACK',
          latitude: null,
          longitude: null,
          parameters: ['CO (ppm)'],
          description: null,
        },
      ],
    });
    mockedRepository.findById.mockResolvedValue(request);
    mockedDeviceConnectionsService.listByRequestId.mockResolvedValue([
      deviceConnectionConfig({
        stationId: 'S1128',
        deviceCode: 'S1128/01',
        protocol: 'POMS_BOX',
        settings: {},
        channels: [],
      }),
    ]);

    const result = await connectionRequestsService.getDeviceConfigFormDetail(
      1,
      'S1128',
      actorUserId,
      'OWN_FACTORY',
    );

    expect(result.connectionForms[0]).toMatchObject({
      type: 'POMS Box',
      protocol: 'POMS_BOX',
      deviceCode: 'S1128/01',
      values: {},
    });
    expect(result.rawConfigs.device[0]).toMatchObject({
      protocol: 'POMS_BOX',
      settings: {},
    });
  });

  it('matches device config form detail by monitoring point code or name aliases', async () => {
    const request = requestDto({
      createdBy: actorUserId,
      measurementPoints: [
        {
          id: 1,
          pointName: 'ปล่องระบาย A',
          pointCode: 'STACK-A',
          pointType: 'STACK',
          latitude: null,
          longitude: null,
          parameters: ['NOx'],
          description: null,
        },
      ],
    });
    mockedRepository.findById.mockResolvedValue(request);
    mockedDeviceConnectionsService.listByRequestId.mockResolvedValue([
      {
        id: 10,
        requestId: 1,
        stationId: 'ปล่องระบาย A',
        protocol: 'MODBUS_TCP',
        settings: { hostIp: '192.168.1.10', slaveId: 1, port: 502 },
        channels: [],
        statusManagement: null,
        createdBy: actorUserId,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
      },
    ]);

    const result = await connectionRequestsService.getDeviceConfigFormDetail(
      1,
      'STACK-A',
      actorUserId,
      'OWN_FACTORY',
    );

    expect(result.connectionForms).toHaveLength(1);
    expect(result.connectionForms[0]).toMatchObject({
      configId: 10,
      deviceCode: 'STACK-A/01',
      type: 'Modbus TCP',
    });
  });

  it('returns add parameter form defaults from latest connected request for selected station', async () => {
    const request = requestDto({
      eligibleFactoryId: 17,
      factoryId: '10120000325542',
      factoryRegistrationNo: '10120000325542',
      status: CONNECTION_REQUEST_STATUS.CONNECTED,
      statusLabel: 'เชื่อมต่อแล้ว',
      createdBy: 7,
      measurementPoints: [
        {
          id: 1,
          pointName: 'ปล่องระบาย A',
          pointCode: 'STACK-A',
          pointType: 'STACK',
          latitude: 13.7563,
          longitude: 100.5018,
          parameters: ['NOx (ppm)', 'SO2 (ppm)'],
          description: 'จุดเดิม',
          monitoringPointStatus: 'ได้รับการยกเว้นทั้งหมด',
          details: {
            stackShape: 'วงกลม',
            eligibleParameters: ['NOx (ppm)', 'SO2 (ppm)', 'CO (ppm)'],
            exemptedParameters: ['CO (ppm)'],
            connectedParameters: [],
            pendingParameters: ['NOx (ppm)', 'SO2 (ppm)', 'CO (ppm)'],
          },
          documentsAndImages: [{ title: 'ภาพปล่อง' }],
          measurementInstruments: {
            converterBrand: 'ACME',
            converterModel: 'CEMS-1',
            parameters: [{ parameter: 'NOx (ppm)' }],
          },
        },
      ],
    });
    mockedRepository.list.mockResolvedValue({ rows: [request], total: 1 });
    mockActivePointsForRequests([request]);
    mockedRepository.findActiveEligibleFactoryReference.mockResolvedValueOnce({
      id: 17,
      sourceFactoryId: '10120000325542',
      factoryRegistrationNoNew: '10120000325542',
      factoryRegistrationNoOld: '3-34(3)-3/54นบ',
    });
    const result = await connectionRequestsService.getAddParameterFormDetail(
      'STACK-A',
      actorUserId,
      'OWN_FACTORY',
    );

    expect(mockedRepository.list).toHaveBeenCalledWith(
      { stationId: 'STACK-A', status: CONNECTION_REQUEST_STATUS.CONNECTED },
      {
        actorUserId,
        scope: 'OWN_FACTORY',
        regionalAccess: undefined,
        useAssignedFactoryAccess: true,
      },
    );
    expect(mockedRepository.findActiveEligibleFactoryReference).toHaveBeenCalledWith({
      factoryId: '10120000325542',
      factoryRegistrationNo: '10120000325542',
    });
    expect(result).toMatchObject({
      requestType: CONNECTION_REQUEST_TYPE.ADD_PARAMETER,
      sourceRequestId: 1,
      sourceRequestNo: 'CEMS-0001/2569',
      stationId: 'STACK-A',
      formDefaults: {
        requestType: CONNECTION_REQUEST_TYPE.ADD_PARAMETER,
        factoryId: '10120000325542',
        factoryRegistrationNo: '3-34(3)-3/54นบ',
        newRegistrationNo: '10120000325542',
        oldRegistrationNo: '3-34(3)-3/54นบ',
        systemType: 'CEMS',
        eia: 'มี',
        eiaOther: null,
        hasEia: true,
        informationProviderName: 'ธนากรณ์ ศรีคอม',
        informationProviderPosition: 'ผู้จัดการโรงงาน',
        measurementPoints: [
          {
            pointCode: 'STACK-A',
            pointName: 'ปล่องระบาย A',
            monitoringPointStatus: 'ได้รับการยกเว้นทั้งหมด',
            parameters: ['NOx (ppm)', 'SO2 (ppm)'],
            details: {
              stackShape: 'วงกลม',
              eligibleParameters: ['NOx (ppm)', 'SO2 (ppm)', 'CO (ppm)'],
              exemptedParameters: ['CO (ppm)'],
              connectedParameters: ['NOx (ppm)', 'SO2 (ppm)'],
              pendingParameters: ['CO (ppm)'],
              requestedParameters: ['NOx (ppm)', 'SO2 (ppm)'],
            },
            measurementInstruments: {
              converterBrand: 'ACME',
            },
          },
        ],
      },
    });
  });

  it.each([[['COD (mg/l)']], [['COD (mg/l)', 'Flow rate (m3/hr)', 'Watt (kW/hr)']]])(
    'prefills P0155 parameter groups from live connected parameters %j without device channels',
    async (parameters) => {
      const eligibleParameters = [...parameters.slice(1), parameters[0]];
      const request = requestDto({
        systemType: 'WPMS',
        status: CONNECTION_REQUEST_STATUS.CONNECTED,
        measurementPoints: [
          {
            id: 1,
            pointName: 'จุดที่ 1',
            pointCode: 'P0155',
            pointType: 'WASTEWATER',
            latitude: null,
            longitude: null,
            description: null,
            parameters,
            details: {
              eligibleParameters,
              connectedParameters: [],
              pendingParameters: eligibleParameters,
              requestedParameters: parameters,
            },
          },
        ],
      });
      mockedRepository.list.mockResolvedValue({ rows: [request], total: 1 });
      mockActivePointsForRequests([request]);
      mockedDeviceConnectionsService.listActiveSettings.mockResolvedValue([]);

      const result = await connectionRequestsService.getAddParameterFormDetail(
        'P0155',
        actorUserId,
        'ALL',
      );

      expect(result.formDefaults.measurementPoints[0].details).toMatchObject({
        eligibleParameters,
        connectedParameters: parameters,
        pendingParameters: [],
        requestedParameters: parameters,
      });
    },
  );

  it.each([
    { parameters: ['cod (mg/l)'], pendingParameters: ['BOD (mg/l)'] },
    { parameters: [], pendingParameters: ['ＣＯＤ (mg/l)', 'BOD (mg/l)'] },
  ])(
    'uses live parameter groups despite stale snapshots and device channels: %j',
    async ({ parameters, pendingParameters }) => {
      const request = requestDto({ status: CONNECTION_REQUEST_STATUS.CONNECTED });
      const point = { ...request.measurementPoints[0], pointCode: 'P0155' };
      request.measurementPoints = [point];
      mockedRepository.list.mockResolvedValue({ rows: [request], total: 1 });
      mockedRepository.listConnectedMeasurementPointsForFactories.mockResolvedValue([
        currentFactoryMeasurementPoint({
          sourceRequestId: request.id,
          sourceMeasurementPointId: point.id,
          stationId: 'P0155',
          pointCode: 'P0155',
          parameters,
          details: {
            eligibleParameters: ['ＣＯＤ (mg/l)', 'BOD (mg/l)'],
            exemptedParameters: ['BOD (mg/l)'],
            connectedParameters: ['BOD (mg/l)'],
            requestedParameters: ['BOD (mg/l)'],
          },
        }),
      ]);
      mockedDeviceConnectionsService.listActiveSettings.mockResolvedValue([
        deviceConnectionConfig({
          stationId: 'P0155',
          channels: [{ dataType: 'BOD (mg/l)', addressId: 1, offset: 0 }],
        }),
      ]);

      const result = await connectionRequestsService.getAddParameterFormDetail(
        'P0155',
        actorUserId,
        'ALL',
      );

      expect(result.formDefaults.measurementPoints[0].details).toMatchObject({
        eligibleParameters: ['ＣＯＤ (mg/l)', 'BOD (mg/l)'],
        connectedParameters: parameters,
        pendingParameters,
        requestedParameters: parameters,
      });
      expect(mockedDeviceConnectionsService.listActiveSettings).not.toHaveBeenCalled();
    },
  );

  it('rejects removed COD channels when saving current device configuration', async () => {
    const request = requestDto({
      status: CONNECTION_REQUEST_STATUS.CONNECTED,
      measurementPoints: [
        {
          id: 1,
          pointName: 'บ่อ A',
          pointCode: 'P0260',
          pointType: 'WASTEWATER',
          latitude: null,
          longitude: null,
          description: null,
          parameters: ['BOD (mg/l)', 'COD (mg/l)', 'Watt (kW/hr)'],
        },
      ],
    });
    mockedRepository.list.mockResolvedValue({ rows: [request], total: 1 });
    mockedRepository.listConnectedMeasurementPointsForFactories.mockResolvedValue([
      currentFactoryMeasurementPoint({
        sourceMeasurementPointId: 1,
        stationId: 'P0260',
        pointName: 'บ่อ A',
        pointCode: 'P0260',
        parameters: ['BOD (mg/l)', 'Watt (kW/hr)', 'Flow rate (m3/hr)'],
      }),
    ]);
    await expect(
      connectionRequestsService.saveCurrentDeviceConfig(
        'P0260',
        {
          stationId: 'P0260',
          deviceCode: 'P0260/01',
          protocol: 'MODBUS_RTU',
          settings: {},
          channels: [{ dataType: 'COD (mg/l)', addressId: 2, offset: 0 }],
        },
        actorUserId,
        'ALL',
      ),
    ).rejects.toMatchObject({
      code: 'BAD_REQUEST',
      details: { invalidParameters: ['COD (mg/l)'] },
    });
    expect(mockedDeviceConnectionsService.replaceCurrentStation).not.toHaveBeenCalled();
  });

  it('does not fall back to a connection request snapshot when the active point is missing', async () => {
    mockedRepository.list.mockResolvedValue({
      rows: [requestDto({ status: CONNECTION_REQUEST_STATUS.CONNECTED })],
      total: 1,
    });
    mockedRepository.listConnectedMeasurementPointsForFactories.mockResolvedValue([]);
    await expect(
      connectionRequestsService.getCurrentDeviceConfigFormDetail(
        'ปล่องระบาย A',
        actorUserId,
        'ALL',
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(mockedDeviceConnectionsService.listActiveSettings).not.toHaveBeenCalled();
  });

  it.each([false, true])(
    'uses approved live parameters and preserves hardware mappings (unitless channel: %s)',
    async (unitless) => {
      const oldParameters = ['BOD (mg/l)', 'COD (mg/l)', 'Watt (kW/hr)'];
      const newParameters = ['BOD (mg/l)', 'Watt (kW/hr)', 'Flow rate (m3/hr)'];
      const request = requestDto({
        status: CONNECTION_REQUEST_STATUS.CONNECTED,
        measurementPoints: [
          {
            id: 1,
            pointName: 'บ่อ A',
            pointCode: 'P0260',
            pointType: 'WASTEWATER',
            latitude: null,
            longitude: null,
            description: null,
            parameters: oldParameters,
            measurementInstruments: {
              parameters: oldParameters.map((parameter) => ({ parameter })),
            },
          },
        ],
      });
      mockedRepository.list.mockResolvedValue({ rows: [request], total: 1 });
      mockedRepository.listConnectedMeasurementPointsForFactories.mockResolvedValue([
        currentFactoryMeasurementPoint({
          sourceMeasurementPointId: 1,
          stationId: 'P0260',
          pointName: 'บ่อ A',
          pointCode: 'P0260',
          parameters: newParameters,
          measurementInstruments: { parameters: newParameters.map((parameter) => ({ parameter })) },
        }),
      ]);
      mockedDeviceConnectionsService.listActiveSettings.mockResolvedValue([
        deviceConnectionConfig({
          id: 20,
          stationId: 'P0260',
          deviceCode: 'P0260/01',
          channels: oldParameters.map((dataType, index) => ({
            dataType: unitless ? dataType.replace(/\s*\([^)]*\)$/, '') : dataType,
            addressId: index + 1,
            offset: 0,
          })),
        }),
      ]);
      const result = await connectionRequestsService.getCurrentDeviceConfigFormDetail(
        'P0260',
        actorUserId,
        'ALL',
      );
      expect(result.parameterOptions).toEqual(newParameters);
      expect(result.parameterMappings.map((p) => [p.parameter, p.addressId])).toEqual([
        ['BOD (mg/l)', '1'],
        ['Watt (kW/hr)', '3'],
        ['Flow rate (m3/hr)', ''],
      ]);
      expect(result.rawConfigs.channels.map((c) => c.dataType)).toEqual([
        'BOD (mg/l)',
        'Watt (kW/hr)',
      ]);
      expect(request.measurementPoints[0].parameters).toEqual(oldParameters);
    },
  );

  it.each(currentProtocols)('returns current %s form', async (protocol) => {
    mockedRepository.listConnectedMeasurementPointsForFactories.mockResolvedValue([
      currentFactoryMeasurementPoint({
        sourceMeasurementPointId: 1,
        stationId: 'STACK-A',
        pointName: 'ปล่องระบาย A',
        pointCode: 'STACK-A',
        parameters: ['NOx'],
      }),
    ]);
    const request = requestDto({
      createdBy: 7,
      status: CONNECTION_REQUEST_STATUS.CONNECTED,
      measurementPoints: [
        {
          id: 1,
          pointName: 'ปล่องระบาย A',
          pointCode: 'STACK-A',
          pointType: 'STACK',
          latitude: null,
          longitude: null,
          parameters: ['NOx'],
          description: null,
        },
      ],
    });
    mockedRepository.list.mockResolvedValue({ rows: [request], total: 1 });
    mockedDeviceConnectionsService.listActiveSettings.mockResolvedValue([
      deviceConnectionConfig({
        id: 20,
        protocol,
        settings: {
          slaveId: 7,
          comPort: 'COM3',
          parity: 'NONE',
          quantity: null,
          valueRange: { min: 0, max: null },
        },
        stationId: 'STACK-A',
        deviceCode: 'STACK-A/TCP-01',
        channels: [{ addressId: 40001, dataType: 'NOx', offset: 0 }],
      }),
    ]);

    const result = await connectionRequestsService.getCurrentDeviceConfigFormDetail(
      'STACK-A',
      actorUserId,
      'OWN_FACTORY',
    );

    expect(mockedRepository.list).toHaveBeenCalledWith(
      { stationId: 'STACK-A', status: CONNECTION_REQUEST_STATUS.CONNECTED },
      {
        actorUserId,
        scope: 'OWN_FACTORY',
        regionalAccess: undefined,
        useAssignedFactoryAccess: true,
      },
    );
    expect(mockedDeviceConnectionsService.listActiveSettings).toHaveBeenCalledWith({
      stationId: 'STACK-A',
    });
    if (protocol === 'DCON_ASCII') {
      expect(result.connectionForms[0]).toMatchObject({
        type: 'DCON',
        protocol,
        values: {
          slaveId: '7',
          comport: 'COM3',
          parity: 'None',
          quantity: '',
          measureMin: '0',
          measureMax: '',
        },
      });
      expect(result.rawConfigs.device[0].settings).toMatchObject({
        slaveId: 7,
        quantity: null,
        valueRange: { min: 0, max: null },
      });
    }
    expect(result).toMatchObject({
      requestId: 1,
      stationId: 'STACK-A',
      connectionForms: [{ configId: 20, deviceCode: 'STACK-A/TCP-01' }],
      rawConfigs: {
        stationId: 'STACK-A',
        device: [{ deviceCode: 'STACK-A/TCP-01', protocol }],
      },
    });
  });

  it('uses live approved parameters instead of historical eligible point parameters for current device configs', async () => {
    mockedRepository.listConnectedMeasurementPointsForFactories.mockResolvedValue([
      currentFactoryMeasurementPoint({
        sourceMeasurementPointId: 1,
        stationId: 'STACK-A',
        pointName: 'ปล่องระบาย A',
        pointCode: 'STACK-A',
        parameters: ['CO (ppm)', 'NOx (ppm)', 'Temp. (°C)'],
      }),
    ]);
    const request = requestDto({
      createdBy: actorUserId,
      status: CONNECTION_REQUEST_STATUS.CONNECTED,
      requestType: CONNECTION_REQUEST_TYPE.ADD_PARAMETER,
      requestTypeLabel: 'เพิ่มพารามิเตอร์',
      measurementPoints: [
        {
          id: 1,
          pointName: 'ปล่องระบาย A',
          pointCode: 'STACK-A',
          pointType: 'STACK',
          latitude: null,
          longitude: null,
          parameters: ['CO (ppm)', 'NOx (ppm)', 'Temp. (°C)', 'O2 (%)', 'Flow (m3/hr)'],
          description: null,
          measurementInstruments: {
            converterBrand: 'Converter Brand',
            converterModel: 'CV-100',
            parameters: [
              { parameter: 'CO (ppm)' },
              { parameter: 'NOx (ppm)' },
              { parameter: 'Temp. (°C)' },
            ],
          },
        },
      ],
    });
    mockedRepository.list.mockResolvedValue({ rows: [request], total: 1 });
    mockedDeviceConnectionsService.listActiveSettings.mockResolvedValue([
      deviceConnectionConfig({
        id: 20,
        stationId: 'STACK-A',
        deviceCode: 'STACK-A/TCP-01',
        channels: [
          { addressId: 40001, dataType: 'CO (ppm)', testMode: true, offset: 0 },
          { addressId: 40002, dataType: 'NOx (ppm)', testMode: false, offset: 0 },
          { addressId: 40003, dataType: 'Temp. (°C)', testMode: false, offset: 0 },
          { addressId: 40004, dataType: 'O2 (%)', testMode: false, offset: 0 },
          { addressId: 40005, dataType: 'Flow (m3/hr)', testMode: false, offset: 0 },
        ],
      }),
    ]);

    const result = await connectionRequestsService.getCurrentDeviceConfigFormDetail(
      'STACK-A',
      actorUserId,
      'ALL',
    );

    expect(result.parameterOptions).toEqual(['CO (ppm)', 'NOx (ppm)', 'Temp. (°C)']);
    expect(result.monitoringPoint?.parameters).toEqual(['CO (ppm)', 'NOx (ppm)', 'Temp. (°C)']);
    expect(result.parameterMappings.map((mapping) => mapping.parameter)).toEqual([
      'CO (ppm)',
      'NOx (ppm)',
      'Temp. (°C)',
    ]);
    expect(result.parameterMappings[0]?.testMode).toBe(false);
    expect(result.rawConfigs.channels.map((channel) => channel.dataType)).toEqual([
      'CO (ppm)',
      'NOx (ppm)',
      'Temp. (°C)',
    ]);
    expect(result.rawConfigs.channels[0]?.testMode).toBe(false);
  });

  it('returns one device config form detail by config id and rejects missing config', async () => {
    const request = requestDto({ createdBy: actorUserId });
    mockedRepository.findById.mockResolvedValue(request);
    mockedDeviceConnectionsService.listByRequestId.mockResolvedValue([
      {
        id: 10,
        requestId: 1,
        stationId: 'STACK-A',
        protocol: 'MODBUS_TCP',
        settings: { hostIp: '192.168.1.10', slaveId: 1, port: 502 },
        channels: [],
        statusManagement: null,
        createdBy: actorUserId,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
      },
    ]);

    const result = await connectionRequestsService.getSingleDeviceConfigFormDetail(
      1,
      10,
      actorUserId,
      'OWN_FACTORY',
    );

    expect(result.connectionForms[0]).toMatchObject({
      configId: 10,
      type: 'Modbus TCP',
      values: { hostIp: '192.168.1.10', slaveId: '1', port: '502' },
    });

    await expect(
      connectionRequestsService.getSingleDeviceConfigFormDetail(1, 99, actorUserId, 'OWN_FACTORY'),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('returns connected measurement point details only from connected requests', async () => {
    const request = requestDto({
      status: CONNECTION_REQUEST_STATUS.CONNECTED,
      statusLabel: 'เชื่อมต่อแล้ว',
      verifiedAt: '2026-05-29T10:00:00.000Z',
      measurementPoints: [
        {
          id: 1,
          pointName: 'ปล่องระบาย A',
          pointCode: 'STACK-A',
          pointType: 'STACK',
          latitude: null,
          longitude: null,
          parameters: ['NOx'],
          description: null,
        },
      ],
    });
    mockedRepository.list.mockResolvedValue({ rows: [request], total: 1 });
    mockActivePointsForRequests([request]);
    mockedRepository.findFactorySummariesForRequests.mockResolvedValue(
      new Map([[request.factoryId, factorySummary()]]),
    );
    mockedDeviceConnectionsService.listByRequestId.mockResolvedValue([
      {
        id: 10,
        requestId: 1,
        stationId: 'STACK-A',
        protocol: 'MODBUS_TCP',
        settings: {},
        channels: [],
        statusManagement: null,
        createdBy: actorUserId,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
      },
    ]);

    const result = await connectionRequestsService.listConnectedMeasurementPoints(
      {},
      actorUserId,
      'ALL',
    );

    expect(mockedRepository.list).toHaveBeenCalledWith(
      { status: CONNECTION_REQUEST_STATUS.CONNECTED },
      {
        actorUserId,
        scope: 'ALL',
        regionalAccess: undefined,
        useAssignedFactoryAccess: true,
      },
    );
    expect(mockedDeviceConnectionsService.listActiveSettings).toHaveBeenCalledWith({
      stationId: 'STACK-A',
    });
    expect(result.data[0]).toMatchObject({
      requestNo: 'CEMS-0001/2569',
      connectedAt: '2026-05-29T10:00:00.000Z',
      point: { pointCode: 'STACK-A' },
    });
  });

  it('filters connected measurement point details by stationId', async () => {
    const request = requestDto({
      status: CONNECTION_REQUEST_STATUS.CONNECTED,
      statusLabel: 'เชื่อมต่อแล้ว',
      verifiedAt: '2026-05-29T10:00:00.000Z',
      measurementPoints: [
        {
          id: 1,
          pointName: 'ปล่องระบาย A',
          pointCode: 'STACK-A',
          pointType: 'STACK',
          latitude: null,
          longitude: null,
          parameters: ['NOx'],
          description: null,
        },
        {
          id: 2,
          pointName: 'ปล่องระบาย B',
          pointCode: 'STACK-B',
          pointType: 'STACK',
          latitude: null,
          longitude: null,
          parameters: ['SO2'],
          description: null,
        },
      ],
    });
    mockedRepository.list.mockResolvedValue({ rows: [request], total: 1 });
    mockActivePointsForRequests([request]);
    mockedRepository.findFactorySummariesForRequests.mockResolvedValue(
      new Map([[request.factoryId, factorySummary()]]),
    );

    const result = await connectionRequestsService.listConnectedMeasurementPoints(
      { factoryId: 'factory-001', stationId: 'STACK-B' },
      actorUserId,
      'ALL',
    );

    expect(mockedRepository.list).toHaveBeenCalledWith(
      { factoryId: 'factory-001', status: CONNECTION_REQUEST_STATUS.CONNECTED },
      {
        actorUserId,
        scope: 'ALL',
        regionalAccess: undefined,
        useAssignedFactoryAccess: true,
      },
    );
    expect(mockedDeviceConnectionsService.listActiveSettings).toHaveBeenCalledTimes(1);
    expect(mockedDeviceConnectionsService.listActiveSettings).toHaveBeenCalledWith({
      stationId: 'STACK-B',
    });
    expect(result).toMatchObject({
      data: [{ point: { pointCode: 'STACK-B' } }],
      meta: { total: 1 },
    });
  });

  describe('current connected point names after approval', () => {
    const approvedName = 'Boiler 35 T [ทดสอบส่งกลับ 20260909]';

    function setupApprovedRename() {
      const point = Object.freeze({
        id: 15,
        pointName: 'Boiler 35 T',
        pointCode: 'S1125',
        pointType: 'STACK',
        latitude: null,
        longitude: null,
        parameters: ['CO (ppm)'],
        description: null,
      });
      const request = requestDto({
        id: 12,
        eligibleFactoryId: 17,
        status: CONNECTION_REQUEST_STATUS.CONNECTED,
        measurementPoints: [point],
      });
      mockedRepository.list.mockResolvedValue({ rows: [request], total: 1 });
      mockedRepository.findFactorySummariesForRequests.mockResolvedValue(
        new Map([[request.factoryId, factorySummary()]]),
      );
      mockedRepository.listConnectedMeasurementPointsForFactories.mockResolvedValue([
        currentFactoryMeasurementPoint({
          connectedPointId: 9,
          sourceMeasurementPointId: point.id,
          eligibleFactoryId: 17,
          stationId: point.pointCode,
          pointCode: point.pointCode,
          pointName: approvedName,
          parameters: point.parameters,
        }),
      ]);
      return { point, request };
    }

    it.each(['ซ่อน', 'ยกเลิกการเชื่อมต่อ'] as const)(
      'uses saved POMS status %s in shared point reads',
      async (status) => {
        const { point, request } = setupApprovedRename();
        mockedRepository.listConnectedMeasurementPointsForFactories.mockResolvedValue([
          currentFactoryMeasurementPoint({
            connectedPointId: 9,
            sourceMeasurementPointId: point.id,
            eligibleFactoryId: 17,
            stationId: 'S1125',
            pointCode: 'S1125',
            status,
            visibility: 'HIDDEN',
            connectionStatus: status === 'ซ่อน' ? 'CONNECTED' : 'DISCONNECTED',
            effectiveVisibility: 'HIDDEN',
            effectiveConnectionStatus: status === 'ซ่อน' ? 'CONNECTED' : 'DISCONNECTED',
          }),
        ]);
        const result = await connectionRequestsService.listConnectedMeasurementPoints(
          { factoryId: request.factoryId },
          actorUserId,
          'ALL',
        );
        expect(result.data[0]).toMatchObject({
          status,
          statusCode: 'CONNECTED',
          point: { status, effectiveVisibility: 'HIDDEN' },
        });
        expect(request.measurementPoints[0]).not.toHaveProperty('status');
      },
    );

    it('returns the approved live name in the connection page list without changing the request snapshot', async () => {
      const { point, request } = setupApprovedRename();
      const result = await connectionRequestsService.listConnectedMeasurementPoints(
        { factoryId: request.factoryId, stationId: 'S1125' },
        actorUserId,
        'OWN_FACTORY',
      );

      expect(result.data[0]).toMatchObject({
        id: 15,
        requestId: 12,
        point: { ...point, pointName: approvedName },
      });
      expect(request.measurementPoints[0].pointName).toBe('Boiler 35 T');
      expect(mockedRepository.list).toHaveBeenCalledWith(
        { factoryId: request.factoryId, status: CONNECTION_REQUEST_STATUS.CONNECTED },
        {
          actorUserId,
          scope: 'OWN_FACTORY',
          regionalAccess: undefined,
          useAssignedFactoryAccess: true,
        },
      );
      expect(mockedRepository.listConnectedMeasurementPointsForFactories).toHaveBeenCalledWith(
        [request.factoryId],
        [17],
      );
      expect(mockedDeviceConnectionsService.listActiveSettings).toHaveBeenCalledWith({
        stationId: 'S1125',
      });
    });

    it('returns the approved live name and connected identity in the factory modal', async () => {
      const { request } = setupApprovedRename();
      const result = await connectionRequestsService.getConnectedMeasurementPointDetailsByFactory(
        request.factoryId,
        actorUserId,
        'ALL',
      );

      expect(result.data[0]).toMatchObject({
        connectedPointId: 9,
        pointCode: 'S1125',
        pointName: approvedName,
      });
      expect(request.measurementPoints[0].pointName).toBe('Boiler 35 T');
    });

    it.each([
      { currentPoints: [] },
      {
        currentPoints: [
          currentFactoryMeasurementPoint({
            sourceMeasurementPointId: 999,
            pointCode: 'S1125',
            pointName: 'A different point with the same code',
          }),
        ],
      },
    ])(
      'excludes inactive or replaced source points from the current endpoint (%j)',
      async ({ currentPoints }) => {
        const { request } = setupApprovedRename();
        mockedRepository.listConnectedMeasurementPointsForFactories.mockResolvedValue(
          currentPoints,
        );
        const result = await connectionRequestsService.listConnectedMeasurementPoints(
          { factoryId: request.factoryId },
          actorUserId,
          'ALL',
        );
        expect(result).toEqual({ data: [], meta: { total: 0 } });
      },
    );

    it('returns every approved live point field and keeps the request snapshot unchanged', async () => {
      const { point, request } = setupApprovedRename();
      const details = { primaryFuel: 'approved fuel', requestedParameters: ['SO2 (ppm)'] };
      const instruments = { parameters: [{ parameter: 'SO2 (ppm)', brand: 'approved brand' }] };
      const documents = [{ title: 'approved evidence', fileUrl: '/uploads/approved.pdf' }];
      mockedRepository.listConnectedMeasurementPointsForFactories.mockResolvedValue([
        currentFactoryMeasurementPoint({
          sourceMeasurementPointId: point.id,
          sourceRequestId: request.id,
          pointCode: 'S1125',
          pointName: approvedName,
          pointType: 'OTHER',
          parameters: ['SO2 (ppm)'],
          details,
          documentsAndImages: documents,
          measurementInstruments: instruments,
        }),
      ]);
      const result = await connectionRequestsService.listConnectedMeasurementPoints(
        { factoryId: request.factoryId },
        actorUserId,
        'ALL',
      );
      expect(result.data[0].point).toMatchObject({
        id: point.id,
        pointName: approvedName,
        pointType: 'OTHER',
        parameters: ['SO2 (ppm)'],
        details,
        documentsAndImages: documents,
        measurementInstruments: instruments,
      });
      expect(request.measurementPoints[0]).toEqual(point);
      expect(point.parameters).toEqual(['CO (ppm)']);
    });

    it('clears removed live attachments and instruments instead of restoring historical values', async () => {
      const { request } = setupApprovedRename();
      request.measurementPoints = [
        {
          ...request.measurementPoints[0],
          details: { primaryFuel: 'historical fuel' },
          documentsAndImages: [{ title: 'historical document' }],
          measurementInstruments: { parameters: [{ parameter: 'CO (ppm)' }] },
        },
      ];
      mockedRepository.listConnectedMeasurementPointsForFactories.mockResolvedValue([
        currentFactoryMeasurementPoint({
          sourceMeasurementPointId: request.measurementPoints[0].id,
          pointCode: 'S1125',
          documentsAndImages: [],
          measurementInstruments: null,
          parameters: [],
          details: null,
        }),
      ]);
      const result = await connectionRequestsService.listConnectedMeasurementPoints(
        {},
        actorUserId,
        'ALL',
      );
      expect(result.data[0].point).toMatchObject({
        details: null,
        documentsAndImages: [],
        measurementInstruments: null,
        parameters: [],
      });
    });

    it('filters using the approved current station name', async () => {
      setupApprovedRename();
      const result = await connectionRequestsService.listConnectedMeasurementPoints(
        { stationId: approvedName },
        actorUserId,
        'ALL',
      );
      expect(result.data).toHaveLength(1);
      expect(result.data[0].point.pointName).toBe(approvedName);
    });

    it.each(['parameter', 'device'] as const)(
      'hydrates current %s forms after a point rename without changing history',
      async (form) => {
        const { point } = setupApprovedRename();
        const result =
          form === 'parameter'
            ? await connectionRequestsService.getAddParameterFormDetail(
                approvedName,
                actorUserId,
                'ALL',
              )
            : await connectionRequestsService.getCurrentDeviceConfigFormDetail(
                approvedName,
                actorUserId,
                'ALL',
              );
        const current =
          'formDefaults' in result
            ? result.formDefaults.measurementPoints[0]
            : result.monitoringPoint;
        expect(current).toMatchObject({ pointName: approvedName, parameters: ['CO (ppm)'] });
        expect(point.pointName).toBe('Boiler 35 T');
      },
    );

    it('rejects the add-parameter form when the requested source point is no longer active', async () => {
      setupApprovedRename();
      mockedRepository.listConnectedMeasurementPointsForFactories.mockResolvedValue([]);
      await expect(
        connectionRequestsService.getAddParameterFormDetail('S1125', actorUserId, 'ALL'),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    });

    it('prefills canonical current factory values instead of the source request profile', async () => {
      const { request } = setupApprovedRename();
      mockedRepository.findFactoryGeneral.mockResolvedValue(
        factoryGeneral({
          factoryName: 'Approved current factory',
          address: null,
          projectName: null,
          latitude: '14.01',
          longitude: null,
          eia: 'อื่นๆ',
          eiaOther: 'Approved current EIA note',
          hasEia: false,
        }),
      );
      const previousMode = env.FACTORY_PROFILE_MODE;
      env.FACTORY_PROFILE_MODE = 'canonical';
      try {
        const result = await connectionRequestsService.getAddParameterFormDetail(
          'S1125',
          actorUserId,
          'ALL',
        );
        expect(result.formDefaults).toMatchObject({
          factoryId: request.factoryId,
          factoryName: 'Approved current factory',
          address: null,
          projectName: null,
          latitude: 14.01,
          longitude: null,
          eia: 'อื่นๆ',
          eiaOther: 'Approved current EIA note',
          hasEia: false,
        });
        expect(request.factoryName).not.toBe('Approved current factory');
        expect(mockedRepository.findFactoryGeneral).toHaveBeenCalledWith(request.factoryId, {
          actorUserId,
          scope: 'ALL',
          regionalAccess: undefined,
        });
      } finally {
        env.FACTORY_PROFILE_MODE = previousMode;
      }
    });

    it.each(['list', 'parameter', 'device'] as const)(
      'retains hardware settings when the current %s endpoint is selected by renamed point name',
      async (form) => {
        setupApprovedRename();
        mockedDeviceConnectionsService.listActiveSettings.mockImplementation(
          async ({ stationId }) =>
            stationId === 'S1125'
              ? [
                  deviceConnectionConfig({
                    stationId: 'S1125',
                    channels: [{ dataType: 'CO (ppm)', addressId: 40001, offset: 0 }],
                  }),
                ]
              : [],
        );
        if (form === 'list') {
          const result = await connectionRequestsService.listConnectedMeasurementPoints(
            { stationId: approvedName },
            actorUserId,
            'ALL',
          );
          expect(result.data[0].deviceConfigs).toHaveLength(1);
        } else if (form === 'device') {
          const result = await connectionRequestsService.getCurrentDeviceConfigFormDetail(
            approvedName,
            actorUserId,
            'ALL',
          );
          expect(result.connectionForms).toHaveLength(1);
        } else {
          const result = await connectionRequestsService.getAddParameterFormDetail(
            approvedName,
            actorUserId,
            'ALL',
          );
          expect(result.formDefaults.measurementPoints[0].details?.connectedParameters).toEqual([
            'CO (ppm)',
          ]);
        }
      },
    );

    it('does not attach a live point belonging to a different source request', async () => {
      const { point, request } = setupApprovedRename();
      mockedRepository.listConnectedMeasurementPointsForFactories.mockResolvedValue([
        currentFactoryMeasurementPoint({
          sourceMeasurementPointId: point.id,
          sourceRequestId: request.id + 1,
        }),
      ]);
      const result = await connectionRequestsService.listConnectedMeasurementPoints(
        {},
        actorUserId,
        'ALL',
      );
      expect(result).toEqual({ data: [], meta: { total: 0 } });
    });

    it.each([14.91, null])(
      'uses the approved point coordinates even when the request has old top-level values (%s)',
      async (latitude) => {
        const { request } = setupApprovedRename();
        request.measurementPoints = [
          { ...request.measurementPoints[0], latitude: 12.1, longitude: 100.1 },
        ];
        mockedRepository.listConnectedMeasurementPointsForFactories.mockResolvedValue([
          currentFactoryMeasurementPoint({
            sourceMeasurementPointId: 15,
            pointCode: 'S1125',
            details: { stackLatitude: latitude, stackLongitude: null },
          }),
        ]);
        const result = await connectionRequestsService.listConnectedMeasurementPoints(
          {},
          actorUserId,
          'ALL',
        );
        expect(result.data[0].point).toMatchObject({ latitude, longitude: null });
        expect(request.measurementPoints[0].latitude).toBe(12.1);
      },
    );

    it('does not read live points when no connected requests are accessible', async () => {
      mockedRepository.list.mockResolvedValue({ rows: [], total: 0 });
      mockedRepository.findFactorySummariesForRequests.mockResolvedValue(new Map());
      const result = await connectionRequestsService.listConnectedMeasurementPoints(
        { factoryId: 'outside-access-scope' },
        actorUserId,
        'OWN_FACTORY',
      );
      expect(result).toEqual({ data: [], meta: { total: 0 } });
      expect(mockedRepository.listConnectedMeasurementPointsForFactories).not.toHaveBeenCalled();
    });
  });

  it('returns modal detail rows for all connected measurement points in a factory', async () => {
    const request = requestDto({
      status: CONNECTION_REQUEST_STATUS.CONNECTED,
      statusLabel: 'เชื่อมต่อแล้ว',
      verifiedAt: '2026-05-29T10:00:00.000Z',
      measurementPoints: [
        {
          id: 1,
          pointName: 'ปล่องระบาย A',
          pointCode: 'STACK-A',
          pointType: 'STACK',
          latitude: null,
          longitude: null,
          parameters: ['NOx (ppm)', 'SO2 (ppm)'],
          description: null,
          details: {
            primaryFuel: 'ก๊าซธรรมชาติ',
            secondaryFuel: 'น้ำมันเตา',
            productionUnitType: 'หม้อไอน้ำ',
            productionCapacityValue: '100',
            productionCapacityUnit: 'ตัน/วัน',
            combustionControlSystem: 'ระบบปิด',
          },
          measurementInstruments: {
            converterBrand: null,
            converterModel: null,
            parameters: [
              { parameter: 'NOx (ppm)', brand: 'Acme CEMS' },
              { parameter: 'SO2 (ppm)', brand: ' Beta Monitor ' },
              { parameter: 'O2 (%)', brand: 'Acme CEMS' },
              { parameter: 'Opacity (%)', brand: null },
            ],
          },
        },
      ],
    });
    const wpmsRequest = requestDto({
      id: 2,
      requestNo: 'WPMS-0001/2569',
      systemType: 'WPMS',
      status: CONNECTION_REQUEST_STATUS.CONNECTED,
      statusLabel: 'เชื่อมต่อแล้ว',
      verifiedAt: '2026-05-29T10:00:00.000Z',
      measurementPoints: [
        {
          id: 2,
          pointName: 'บ่อบำบัดน้ำเสีย',
          pointCode: 'WWTP-1',
          pointType: 'WASTEWATER',
          latitude: null,
          longitude: null,
          parameters: ['BOD (mg/l)', 'COD (mg/l)'],
          description: null,
          details: {
            primaryFuel: null,
            secondaryFuel: '',
            wastewaterSource: 'ระบบบำบัดน้ำเสียส่วนกลาง',
            dischargeReceivingSource: 'คลองสาธารณะ',
            treatmentSystem: ['ระบบตะกอนเร่ง', 'ระบบกรองชีวภาพ'],
            instrumentLatitude: '13.7563',
            instrumentLongitude: '100.5018',
            averageWastewaterDischarge: 120.5,
            minWastewaterDischarge: 95,
            maxWastewaterDischarge: 160,
          },
          measurementInstruments: {
            converterBrand: 'Converter Brand',
            converterModel: 'CV-100',
            parameters: [
              { parameter: 'BOD (mg/l)', technique: 'Real Time' },
              { parameter: 'COD (mg/l)', technique: '15 นาที' },
            ],
          },
        },
      ],
    });
    mockedRepository.list.mockResolvedValue({ rows: [request, wpmsRequest], total: 2 });
    mockedRepository.findFactorySummariesForRequests.mockResolvedValue(
      new Map([[request.factoryId, factorySummary()]]),
    );
    mockedRepository.listConnectedMeasurementPointsForFactories.mockResolvedValue([
      {
        connectedPointId: 101,
        details: request.measurementPoints[0].details,
        measurementInstruments: request.measurementPoints[0].measurementInstruments,
        sourceMeasurementPointId: 1,
        factoryId: 'factory-001',
        stationId: 'STACK-A',
        pointName: 'ปล่องระบาย A',
        pointCode: 'STACK-A',
        systemType: 'CEMS',
        parameters: ['NOx (ppm)', 'SO2 (ppm)'],
        data: [],
      } as unknown as CurrentFactoryMeasurementPointDTO,
      {
        connectedPointId: 102,
        details: wpmsRequest.measurementPoints[0].details,
        measurementInstruments: wpmsRequest.measurementPoints[0].measurementInstruments,
        sourceMeasurementPointId: 2,
        factoryId: 'factory-001',
        stationId: 'WWTP-1',
        pointName: 'บ่อบำบัดน้ำเสีย',
        pointCode: 'WWTP-1',
        systemType: 'WPMS',
        parameters: ['BOD (mg/l)', 'COD (mg/l)'],
        data: [],
      } as unknown as CurrentFactoryMeasurementPointDTO,
    ]);

    const result = await connectionRequestsService.getConnectedMeasurementPointDetailsByFactory(
      'factory-001',
      actorUserId,
      'ALL',
    );

    expect(mockedRepository.list).toHaveBeenCalledWith(
      { factoryId: 'factory-001', status: CONNECTION_REQUEST_STATUS.CONNECTED },
      {
        actorUserId,
        scope: 'ALL',
        regionalAccess: undefined,
        useAssignedFactoryAccess: true,
      },
    );
    expect(mockedRepository.listConnectedMeasurementPointsForFactories).toHaveBeenCalledWith([
      'factory-001',
    ]);
    expect(result).toEqual({
      data: [
        {
          connectedPointId: 101,
          pointCode: 'STACK-A',
          pointName: 'ปล่องระบาย A',
          pointType: 'CEMS',
          parameterDetails: ['NOx (ppm)', 'SO2 (ppm)'],
          parameterInstrumentDetails: [
            { parameter: 'NOx (ppm)', cemsModel: 'Acme CEMS' },
            { parameter: 'SO2 (ppm)', cemsModel: 'Beta Monitor' },
          ],
          primaryFuel: 'ก๊าซธรรมชาติ',
          secondaryFuel: 'น้ำมันเตา',
          productionStack: 'หม้อไอน้ำ',
          combustionSystem: 'ระบบปิด',
          productionCapacity: '100',
          productionCapacityUnit: 'ตัน/วัน',
          cemsModel: 'Acme CEMS, Beta Monitor',
        },
        {
          connectedPointId: 102,
          pointCode: 'WWTP-1',
          pointName: 'บ่อบำบัดน้ำเสีย',
          pointType: 'WPMS',
          parameterDetails: ['BOD (mg/l)', 'COD (mg/l)'],
          parameterInstrumentDetails: [],
          primaryFuel: null,
          secondaryFuel: null,
          productionStack: null,
          combustionSystem: null,
          productionCapacity: null,
          productionCapacityUnit: null,
          cemsModel: null,
          instruments: ['ค่าบีโอดี (BOD) และ ค่าซีโอดี (COD)'],
          measurementTimes: ['Real Time', '15 นาที'],
          wastewaterSource: 'ระบบบำบัดน้ำเสียส่วนกลาง',
          receivingSource: 'คลองสาธารณะ',
          treatmentSystemType: 'ระบบตะกอนเร่ง, ระบบกรองชีวภาพ',
          dischargePoint: '13.7563, 100.5018',
          averageDischarge: 120.5,
          minimumDischarge: 95,
          maximumDischarge: 160,
        },
      ],
      meta: { total: 2 },
    });
  });

  it('normalizes legacy CEMS prefill values without substituting a request snapshot id', async () => {
    const request = requestDto({
      status: CONNECTION_REQUEST_STATUS.CONNECTED,
      statusLabel: 'เชื่อมต่อแล้ว',
      measurementPoints: [
        {
          id: 3,
          pointName: 'ปล่องเตาเผา',
          pointCode: 'STACK-C',
          pointType: 'STACK',
          latitude: null,
          longitude: null,
          parameters: ['CO (ppm)'],
          description: null,
          details: {
            productionStack: ' ปล่องจากเตาเผา ',
            productionUnitType: 'เตาเผา',
            productionCapacity: '35 ตัน/ชั่วโมง',
            productionCapacityUnit: 'ตัน/ชั่วโมง',
            combustionControlSystem: 'ควบคุมอัตโนมัติ',
          },
          measurementInstruments: {
            converterBrand: null,
            converterModel: null,
            parameters: [{ parameter: 'CO (ppm)', brand: '   ' }],
          },
        },
      ],
    });
    mockedRepository.list.mockResolvedValue({ rows: [request], total: 1 });
    mockActivePointsForRequests([request]);
    mockedRepository.findFactorySummariesForRequests.mockResolvedValue(
      new Map([[request.factoryId, factorySummary()]]),
    );

    const result = await connectionRequestsService.getConnectedMeasurementPointDetailsByFactory(
      'factory-001',
      actorUserId,
      'ALL',
    );

    expect(result.data[0]).toMatchObject({
      connectedPointId: null,
      productionStack: 'ปล่องจากเตาเผา',
      combustionSystem: null,
      productionCapacity: '35',
      productionCapacityUnit: 'ตัน/ชั่วโมง',
      cemsModel: null,
      parameterInstrumentDetails: [{ parameter: 'CO (ppm)', cemsModel: null }],
    });
  });

  it('adds connected point name and coordinates to measurement statistics points', async () => {
    const request = requestDto({
      status: CONNECTION_REQUEST_STATUS.CONNECTED,
      statusLabel: 'เชื่อมต่อแล้ว',
      verifiedAt: '2026-05-29T10:00:00.000Z',
      measurementPoints: [
        {
          id: 1,
          pointName: 'ปล่องระบาย A',
          pointCode: 'STACK-A',
          pointType: 'STACK',
          latitude: null,
          longitude: null,
          parameters: ['CO (ppm)'],
          description: null,
          details: {
            stackLatitude: 13.7563,
            stackLongitude: 100.5018,
          },
        },
      ],
    });
    mockedRepository.list.mockResolvedValue({ rows: [request], total: 1 });
    mockActivePointsForRequests([request]);
    mockedRepository.findFactorySummariesForRequests.mockResolvedValue(
      new Map([[request.factoryId, factorySummary()]]),
    );

    const result = await connectionRequestsService.getMeasurementStatistics(
      'STACK-A',
      { date: '2026-06-09' },
      actorUserId,
      'ALL',
    );

    expect(mockedParameterValuesService.measurementStatistics).toHaveBeenCalledWith(
      { stationId: 'STACK-A', date: '2026-06-09' },
      { actorUserId, scope: 'ALL' },
      expect.objectContaining({
        parameterEvaluations: expect.arrayContaining([
          expect.objectContaining({ parameter: 'CO (ppm)' }),
        ]),
      }),
    );
    expect(result.data.measurementPoints[0]).toMatchObject({
      pointCode: 'STACK-A',
      stationId: 'STACK-A',
      pointName: 'ปล่องระบาย A',
      latitude: 13.7563,
      longitude: 100.5018,
    });
  });

  it('passes measurement criteria and device channel health to connected calendar APIs', async () => {
    const standardCriteria = {
      enabled: false,
      standardValue: null,
      rows: [
        { level: 'normal', min: 0, max: null },
        { level: 'warning', min: 80, max: null },
        { level: 'critical', min: 100, max: null },
      ],
    };
    const request = requestDto({
      status: CONNECTION_REQUEST_STATUS.CONNECTED,
      statusLabel: 'เชื่อมต่อแล้ว',
      verifiedAt: '2026-05-29T10:00:00.000Z',
      measurementPoints: [
        {
          id: 1,
          pointName: 'ปล่องระบาย A',
          pointCode: 'STACK-A',
          pointType: 'STACK',
          latitude: null,
          longitude: null,
          parameters: ['CO (ppm)', 'NOx (ppm)'],
          description: null,
          measurementInstruments: {
            converterBrand: null,
            converterModel: null,
            parameters: [
              {
                parameter: 'CO (ppm)',
                technique: null,
                range: null,
                brand: null,
                supplier: null,
                eiaStandard: null,
                standardCondition: null,
                dryBasis: null,
                oxygenOrExcessAir: null,
                standardCriteria,
                eiaCriteria: null,
              },
              {
                parameter: 'NOx (ppm)',
                technique: null,
                range: null,
                brand: null,
                supplier: null,
                eiaStandard: null,
                standardCondition: null,
                dryBasis: null,
                oxygenOrExcessAir: null,
                standardCriteria: null,
                eiaCriteria: null,
              },
            ],
          },
        },
      ],
    });
    mockedRepository.list.mockResolvedValue({ rows: [request], total: 1 });
    mockActivePointsForRequests([request]);
    mockedRepository.findFactorySummariesForRequests.mockResolvedValue(
      new Map([[request.factoryId, factorySummary()]]),
    );
    mockedDeviceConnectionsService.listActiveSettings.mockResolvedValue([
      deviceConnectionConfig({
        stationId: 'STACK-A',
        channels: [
          {
            addressId: 40001,
            dataType: 'CO (ppm)',
            valueRange: { min: 0, max: 200 },
            valueFormat: 'MEASUREMENT_VALUE',
            offset: 0,
            encoding: 'UNSIGNED16_BIG_ENDIAN',
            status: 'Normal',
          },
          {
            addressId: 40002,
            dataType: 'NOx (ppm)',
            valueRange: { min: 0, max: 200 },
            valueFormat: 'MEASUREMENT_VALUE',
            offset: 0,
            encoding: 'UNSIGNED16_BIG_ENDIAN',
            status: 'Maintenance',
          },
        ],
      }),
    ]);

    const result = await connectionRequestsService.getCalendarStatus(
      'STACK-A',
      { month: '2026-06' },
      actorUserId,
      'ALL',
    );

    expect(mockedParameterValuesService.calendarStatus).toHaveBeenCalledWith(
      { stationId: 'STACK-A', month: '2026-06' },
      { actorUserId, scope: 'ALL' },
      {
        allowedParameterLabels: ['CO (ppm)', 'NOx (ppm)'],
        expectedStartDate: '2026-05-29',
        parameterEvaluations: [
          {
            parameter: 'CO (ppm)',
            standardCriteria,
            eiaCriteria: null,
            channelStatus: 'Normal',
          },
          {
            parameter: 'NOx (ppm)',
            standardCriteria: null,
            eiaCriteria: null,
            channelStatus: 'Maintenance',
          },
        ],
      },
    );
    expect(result.data.factory).toEqual({
      factoryId: 'factory-001',
      factoryName: 'บริษัท ทดสอบ จำกัด',
      systemType: 'CEMS',
    });

    const detailsResult = await connectionRequestsService.getCalendarStatusDetails(
      'STACK-A',
      {
        year: '2026',
        summaryType: 'exceeded',
        parameterCode: 'CO',
        unit: 'ppm',
      },
      actorUserId,
      'ALL',
    );

    expect(mockedParameterValuesService.calendarStatusDetails).toHaveBeenCalledWith(
      {
        stationId: 'STACK-A',
        year: '2026',
        summaryType: 'exceeded',
        parameterCode: 'CO',
        unit: 'ppm',
      },
      { actorUserId, scope: 'ALL' },
      {
        allowedParameterLabels: ['CO (ppm)', 'NOx (ppm)'],
        expectedStartDate: '2026-05-29',
        parameterEvaluations: [
          {
            parameter: 'CO (ppm)',
            standardCriteria,
            eiaCriteria: null,
            channelStatus: 'Normal',
          },
          {
            parameter: 'NOx (ppm)',
            standardCriteria: null,
            eiaCriteria: null,
            channelStatus: 'Maintenance',
          },
        ],
      },
    );
    expect(detailsResult.data.factory).toEqual({
      factoryId: 'factory-001',
      factoryName: 'บริษัท ทดสอบ จำกัด',
      systemType: 'CEMS',
    });
  });

  it('creates a request in pending design review status', async () => {
    mockedRepository.create.mockResolvedValue(
      requestDto({
        status: CONNECTION_REQUEST_STATUS.PENDING_DESIGN_REVIEW,
        connectionDueAt: null,
        createdBy: actorUserId,
      }),
    );

    const result = await connectionRequestsService.create(payload, actorUserId);

    expect(mockedRepository.create).toHaveBeenCalledWith(
      { ...payloadWithoutPointCodes, eligibleFactoryId: 9 },
      actorUserId,
      CONNECTION_REQUEST_STATUS.PENDING_DESIGN_REVIEW,
    );
    expect(result.statusLabel).toBe('รอพิจารณาแบบ');
  });

  it('rejects request submission when the factory is not actively eligible', async () => {
    mockedRepository.findActiveEligibleFactoryReference.mockResolvedValueOnce(null);

    await expect(connectionRequestsService.create(payload, actorUserId)).rejects.toMatchObject({
      statusCode: 404,
      code: 'NOT_FOUND',
    });

    expect(mockedRepository.create).not.toHaveBeenCalled();
  });

  it('creates an add measurement point request with the specific request type', async () => {
    mockedRepository.create.mockResolvedValue(
      requestDto({
        requestType: CONNECTION_REQUEST_TYPE.ADD_MEASUREMENT_POINT,
        requestTypeLabel: 'เพิ่มจุดตรวจวัด',
        status: CONNECTION_REQUEST_STATUS.PENDING_DESIGN_REVIEW,
        createdBy: actorUserId,
      }),
    );

    await connectionRequestsService.createMeasurementPointRequest(
      { ...payload, requestType: CONNECTION_REQUEST_TYPE.ADD_MEASUREMENT_POINT },
      {
        actorUserId,
        userType: 'operator',
        roles: ['factory_operator'],
        editScope: { scope: 'OWN_FACTORY' },
      },
    );

    expect(mockedRepository.create).toHaveBeenCalledWith(
      {
        ...payloadWithoutPointCodes,
        eligibleFactoryId: 9,
        requestType: CONNECTION_REQUEST_TYPE.ADD_MEASUREMENT_POINT,
      },
      actorUserId,
      CONNECTION_REQUEST_STATUS.PENDING_DESIGN_REVIEW,
    );
  });

  it('uses a custom edit grant to create an add-point revision regardless of role', async () => {
    mockedRepository.findDirectConnectionFactory.mockResolvedValueOnce({
      factoryId: 'canonical-factory-id',
      factoryName: 'โรงงานจากฐานข้อมูล',
      newRegistrationNo: 'REG-CANONICAL',
      isEligible: true,
      eligibleFactoryId: 17,
    } as never);
    mockedRepository.create.mockResolvedValue(
      requestDto({
        requestType: CONNECTION_REQUEST_TYPE.ADD_MEASUREMENT_POINT,
        requestTypeLabel: 'เพิ่มจุดตรวจวัด',
        status: CONNECTION_REQUEST_STATUS.WAITING_FACTORY_REVISION,
        revisionReason: 'เอกสารปล่องยังไม่ครบ',
        officerNote: 'ส่งกลับจากฟอร์มเจ้าหน้าที่',
        createdBy: actorUserId,
      }),
    );

    await connectionRequestsService.createMeasurementPointRequest(
      {
        ...payload,
        requestType: CONNECTION_REQUEST_TYPE.ADD_MEASUREMENT_POINT,
        submissionAction: 'REQUEST_FACTORY_REVISION',
        revisionReason: 'เอกสารปล่องยังไม่ครบ',
        officerNote: 'ส่งกลับจากฟอร์มเจ้าหน้าที่',
      },
      {
        actorUserId,
        userType: 'operator',
        roles: ['factory_operator'],
        editScope: { scope: 'ALL' },
      },
    );

    expect(mockedRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        ...payloadWithoutPointCodes,
        factoryId: 'canonical-factory-id',
        factoryName: 'โรงงานจากฐานข้อมูล',
        factoryRegistrationNo: 'REG-CANONICAL',
        requestType: CONNECTION_REQUEST_TYPE.ADD_MEASUREMENT_POINT,
        submissionAction: 'REQUEST_FACTORY_REVISION',
        revisionReason: 'เอกสารปล่องยังไม่ครบ',
        officerNote: 'ส่งกลับจากฟอร์มเจ้าหน้าที่',
        eligibleFactoryId: 17,
      }),
      actorUserId,
      CONNECTION_REQUEST_STATUS.WAITING_FACTORY_REVISION,
      expect.objectContaining({
        revisionReason: 'เอกสารปล่องยังไม่ครบ',
        officerNote: 'ส่งกลับจากฟอร์มเจ้าหน้าที่',
      }),
    );
    expect(mockedRepository.findDirectConnectionFactory).toHaveBeenCalledWith(
      {
        factoryId: 'factory-001',
        factoryRegistrationNo: '3-106-33/50สบ',
      },
      {
        actorUserId,
        scope: { scope: 'ALL' },
        regionalAccess: undefined,
      },
    );
  });

  it('rejects a revision submission without edit permission regardless of role', async () => {
    await expect(
      connectionRequestsService.createMeasurementPointRequest(
        {
          ...payload,
          requestType: CONNECTION_REQUEST_TYPE.ADD_MEASUREMENT_POINT,
          submissionAction: 'REQUEST_FACTORY_REVISION',
          revisionReason: 'กรุณาแก้ไขข้อมูล',
        },
        {
          actorUserId,
          userType: 'operator',
          roles: ['admin'],
          editScope: undefined,
        },
      ),
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });

    expect(mockedRepository.findActiveEligibleFactoryReference).not.toHaveBeenCalled();
    expect(mockedRepository.create).not.toHaveBeenCalled();
    expect(mockedRepository.createDirectConnection).not.toHaveBeenCalled();
  });

  it('rejects an officer revision action when the factory is outside edit scope', async () => {
    mockedRepository.findDirectConnectionFactory.mockResolvedValueOnce(null);

    await expect(
      connectionRequestsService.createMeasurementPointRequest(
        {
          ...payload,
          requestType: CONNECTION_REQUEST_TYPE.ADD_MEASUREMENT_POINT,
          submissionAction: 'REQUEST_FACTORY_REVISION',
          revisionReason: 'กรุณาแก้ไขข้อมูล',
        },
        {
          actorUserId,
          userType: 'officer',
          roles: ['monitoring_kpm'],
          editScope: { scope: 'IN_PROVINCE', province: 'ระยอง' },
        },
      ),
    ).rejects.toMatchObject({ statusCode: 404, code: 'NOT_FOUND' });

    expect(mockedRepository.findDirectConnectionFactory).toHaveBeenCalledWith(
      {
        factoryId: 'factory-001',
        factoryRegistrationNo: '3-106-33/50สบ',
      },
      {
        actorUserId,
        scope: { scope: 'IN_PROVINCE', province: 'ระยอง' },
        regionalAccess: undefined,
      },
    );
    expect(mockedRepository.findActiveEligibleFactoryReference).not.toHaveBeenCalled();
    expect(mockedRepository.create).not.toHaveBeenCalled();
  });

  it('requires edit permission even when an admin has a direct-connect grant', async () => {
    await expect(
      connectionRequestsService.createMeasurementPointRequest(
        {
          ...payload,
          requestType: CONNECTION_REQUEST_TYPE.ADD_MEASUREMENT_POINT,
          submissionAction: 'CONNECT',
          measurementPoints: [{ ...payload.measurementPoints[0], pointCode: 'S2201' }],
        },
        {
          actorUserId,
          userType: 'admin',
          roles: ['admin'],
          directConnectScope: { scope: 'ALL' },
        },
      ),
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });
    expect(mockedRepository.findDirectConnectionFactory).not.toHaveBeenCalled();
    expect(mockedRepository.createDirectConnection).not.toHaveBeenCalled();
  });

  it('checks direct-connect permission before looking up a factory for CONNECT', async () => {
    await expect(
      connectionRequestsService.createMeasurementPointRequest(
        {
          ...payload,
          requestType: CONNECTION_REQUEST_TYPE.ADD_MEASUREMENT_POINT,
          submissionAction: 'CONNECT',
          measurementPoints: [
            {
              ...payload.measurementPoints[0],
              pointCode: 'S2201',
            },
          ],
        },
        {
          actorUserId,
          userType: 'officer',
          roles: ['monitoring_kpm'],
          editScope: { scope: 'ALL' },
        },
      ),
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });

    expect(mockedRepository.findActiveEligibleFactoryReference).not.toHaveBeenCalled();
    expect(mockedRepository.findDirectConnectionFactory).not.toHaveBeenCalled();
    expect(mockedRepository.createDirectConnection).not.toHaveBeenCalled();
  });

  it('uses the direct-connection path when an officer chooses CONNECT', async () => {
    mockedRepository.findDirectConnectionFactory.mockResolvedValueOnce({
      factoryId: 'canonical-factory-id',
      factoryName: 'โรงงานจากฐานข้อมูล',
      newRegistrationNo: 'REG-CANONICAL',
      isEligible: true,
      eligibleFactoryId: 17,
    } as never);

    await connectionRequestsService.createMeasurementPointRequest(
      {
        ...payload,
        requestType: CONNECTION_REQUEST_TYPE.ADD_MEASUREMENT_POINT,
        submissionAction: 'CONNECT',
        officerNote: 'เชื่อมต่อแล้วจากฟอร์ม',
        measurementPoints: [
          {
            ...payload.measurementPoints[0],
            pointCode: ' S2201 ',
          },
        ],
      },
      {
        actorUserId,
        userType: 'operator',
        roles: ['factory_operator'],
        editScope: { scope: 'ALL' },
        directConnectScope: { scope: 'ALL' },
      },
    );

    expect(mockedRepository.findDirectConnectionFactory).toHaveBeenCalledWith(
      {
        factoryId: 'factory-001',
        factoryRegistrationNo: '3-106-33/50สบ',
      },
      {
        actorUserId,
        scope: { scope: 'ALL' },
        regionalAccess: undefined,
      },
    );
    expect(mockedRepository.createDirectConnection).toHaveBeenCalledWith(
      expect.objectContaining({
        requestType: CONNECTION_REQUEST_TYPE.ADD_MEASUREMENT_POINT,
        factoryId: 'canonical-factory-id',
        factoryName: 'โรงงานจากฐานข้อมูล',
        factoryRegistrationNo: 'REG-CANONICAL',
        eligibleFactoryId: 17,
        officerNote: 'เชื่อมต่อแล้วจากฟอร์ม',
        measurementPoints: [expect.objectContaining({ pointCode: 'S2201' })],
      }),
      actorUserId,
    );
  });

  it('rejects an add measurement point request when the factory is not actively eligible', async () => {
    mockedRepository.findActiveEligibleFactoryReference.mockResolvedValueOnce(null);

    await expect(
      connectionRequestsService.createMeasurementPointRequest(
        { ...payload, requestType: CONNECTION_REQUEST_TYPE.ADD_MEASUREMENT_POINT },
        actorUserId,
      ),
    ).rejects.toMatchObject({ statusCode: 404, code: 'NOT_FOUND' });

    expect(mockedRepository.create).not.toHaveBeenCalled();
  });

  it('creates a CEMS add parameter request without requiring documents', async () => {
    const addParameterPayload = {
      ...payload,
      requestType: CONNECTION_REQUEST_TYPE.ADD_PARAMETER,
      measurementPoints: [
        {
          ...payload.measurementPoints[0],
          parameters: ['CO'],
          details: {
            stackShape: 'วงกลม',
            stackDiameter: 1.2,
            connectionDevice: 'POMS Box (กรอ.)',
          },
          documentsAndImages: [],
          measurementInstruments: {
            converterBrand: 'Converter Brand',
            converterModel: 'CV-100',
            parameters: [{ parameter: 'CO', technique: 'NDIR' }],
          },
        },
      ],
    };
    mockedRepository.create.mockResolvedValue(
      requestDto({
        requestType: CONNECTION_REQUEST_TYPE.ADD_PARAMETER,
        requestTypeLabel: 'เพิ่มพารามิเตอร์',
        createdBy: actorUserId,
      }),
    );

    await connectionRequestsService.createParameterRequest(addParameterPayload, {
      actorUserId,
      userType: 'operator',
      roles: ['factory_operator'],
      editScope: { scope: 'OWN_FACTORY' },
    });

    expect(mockedRepository.create).toHaveBeenCalledWith(
      { ...addParameterPayload, eligibleFactoryId: 9 },
      actorUserId,
      CONNECTION_REQUEST_STATUS.PENDING_DESIGN_REVIEW,
    );
  });

  it('rejects an add parameter request when the factory is not actively eligible', async () => {
    mockedRepository.findDirectConnectionFactory.mockResolvedValueOnce(null);
    const addParameterPayload = {
      ...payload,
      requestType: CONNECTION_REQUEST_TYPE.ADD_PARAMETER,
      measurementPoints: [
        {
          ...payload.measurementPoints[0],
          parameters: ['CO'],
          details: {
            stackShape: 'วงกลม',
            stackDiameter: 1.2,
            connectionDevice: 'POMS Box (กรอ.)',
          },
          documentsAndImages: [],
          measurementInstruments: {
            converterBrand: 'Converter Brand',
            converterModel: 'CV-100',
            parameters: [{ parameter: 'CO', technique: 'NDIR' }],
          },
        },
      ],
    };

    await expect(
      connectionRequestsService.createParameterRequest(addParameterPayload, {
        actorUserId,
        userType: 'operator',
        roles: ['factory_operator'],
        editScope: { scope: 'OWN_FACTORY' },
      }),
    ).rejects.toMatchObject({ statusCode: 404, code: 'NOT_FOUND' });

    expect(mockedRepository.create).not.toHaveBeenCalled();
  });

  it('moves an approved design to waiting connection with a 30 day due date', async () => {
    mockedRepository.findById.mockResolvedValue(
      requestDto({
        status: CONNECTION_REQUEST_STATUS.PENDING_DESIGN_REVIEW,
        createdBy: actorUserId,
      }),
    );
    mockedRepository.updateStatus.mockResolvedValue(
      requestDto({
        status: CONNECTION_REQUEST_STATUS.WAITING_CONNECTION,
        connectionDueAt: dueAt,
        createdBy: actorUserId,
      }),
    );

    await connectionRequestsService.review(1, { decision: 'APPROVE_DESIGN' }, 7);

    expect(mockedRepository.updateStatus).toHaveBeenCalledWith(
      1,
      CONNECTION_REQUEST_STATUS.WAITING_CONNECTION,
      7,
      {
        officerNote: null,
        revisionReason: null,
        connectionDueAt: dueAt,
      },
      { approvalAccess: { scope: 'ALL', regionalAccess: undefined } },
    );
  });

  it('approves a fully exempted add-point request directly as an active connected point', async () => {
    mockedRepository.findById.mockResolvedValue(
      requestDto({
        requestType: CONNECTION_REQUEST_TYPE.ADD_MEASUREMENT_POINT,
        requestTypeLabel: 'เพิ่มจุดตรวจวัด',
        status: CONNECTION_REQUEST_STATUS.PENDING_DESIGN_REVIEW,
        createdBy: actorUserId,
        measurementPoints: [
          {
            id: 51,
            pointName: 'ปล่องระบาย A',
            pointCode: null,
            pointType: 'STACK',
            latitude: null,
            longitude: null,
            parameters: [],
            description: null,
            monitoringPointStatus: 'ได้รับการยกเว้นทั้งหมด',
            details: { requestedParameters: [], pendingParameters: [] },
            documentsAndImages: [],
            measurementInstruments: { parameters: [] },
          },
        ],
      }),
    );
    mockedRepository.updateStatus.mockResolvedValue(
      requestDto({
        status: CONNECTION_REQUEST_STATUS.CONNECTED,
        verifiedAt: now.toISOString(),
      }),
    );

    await connectionRequestsService.review(1, { decision: 'APPROVE_DESIGN' }, 7);

    expect(mockedRepository.updateStatus).toHaveBeenCalledWith(
      1,
      CONNECTION_REQUEST_STATUS.CONNECTED,
      7,
      {
        officerNote: null,
        revisionReason: null,
        verifiedAt: now.toISOString(),
      },
      {
        approvalAccess: { scope: 'ALL', regionalAccess: undefined },
        activateFullyExemptedPoints: true,
      },
    );
  });

  it('does not leak request status updates outside the approver region scope', async () => {
    mockedRepository.findById.mockResolvedValue(
      requestDto({
        status: CONNECTION_REQUEST_STATUS.PENDING_DESIGN_REVIEW,
        createdBy: 99,
        regionName: 'ภาคเหนือ',
        regionCode: 'ภาคเหนือ',
      }),
    );

    await expect(
      connectionRequestsService.changeStatus(
        1,
        { action: 'APPROVE_FORM' },
        7,
        { scope: 'IN_REGION', region: 'ภาคตะวันออก', province: null },
        { regions: ['ภาคตะวันออก'] },
      ),
    ).rejects.toMatchObject({
      code: 'NOT_FOUND',
      message: 'Connection request not found',
    });
    expect(mockedRepository.updateStatus).not.toHaveBeenCalled();
  });

  it('limits status approvals with factory type 88 scope to matching requests', async () => {
    mockedRepository.findById.mockResolvedValueOnce(
      requestDto({
        status: CONNECTION_REQUEST_STATUS.PENDING_DESIGN_REVIEW,
        industryMainOrder: '88',
      }),
    );
    mockedRepository.updateStatus.mockResolvedValueOnce(
      requestDto({
        status: CONNECTION_REQUEST_STATUS.WAITING_CONNECTION,
        industryMainOrder: '88',
        connectionDueAt: dueAt,
      }),
    );

    await connectionRequestsService.changeStatus(
      1,
      { action: 'APPROVE_FORM' },
      7,
      'FACTORY_TYPE_88',
    );

    expect(mockedRepository.updateStatus).toHaveBeenCalled();

    mockedRepository.findById.mockResolvedValueOnce(
      requestDto({
        status: CONNECTION_REQUEST_STATUS.PENDING_DESIGN_REVIEW,
        industryMainOrder: '106',
      }),
    );

    await expect(
      connectionRequestsService.changeStatus(1, { action: 'APPROVE_FORM' }, 7, 'FACTORY_TYPE_88'),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it.each(['ALL', { scope: 'IN_REGION', region: 'ภาคเหนือ', province: null }] as const)(
    'does not let the profile region narrow status approvals for %j',
    async (scope) => {
      mockedRepository.findById.mockResolvedValue(
        requestDto({
          status: CONNECTION_REQUEST_STATUS.PENDING_DESIGN_REVIEW,
          createdBy: 99,
          regionName: 'ภาคเหนือ',
          regionCode: 'ภาคเหนือ',
        }),
      );
      mockedRepository.updateStatus.mockResolvedValue(
        requestDto({
          status: CONNECTION_REQUEST_STATUS.WAITING_CONNECTION,
          connectionDueAt: dueAt,
          createdBy: 99,
          regionName: 'ภาคเหนือ',
          regionCode: 'ภาคเหนือ',
        }),
      );

      await connectionRequestsService.changeStatus(1, { action: 'APPROVE_FORM' }, 7, scope, {
        regions: ['ภาคตะวันออก'],
      });

      expect(mockedRepository.updateStatus).toHaveBeenCalledWith(
        1,
        CONNECTION_REQUEST_STATUS.WAITING_CONNECTION,
        7,
        {
          officerNote: null,
          revisionReason: null,
          connectionDueAt: dueAt,
        },
        { approvalAccess: { scope, regionalAccess: { regions: ['ภาคตะวันออก'] } } },
      );
    },
  );

  it('moves a request back to factory revision when officer requests changes', async () => {
    mockedRepository.findById.mockResolvedValue(
      requestDto({
        status: CONNECTION_REQUEST_STATUS.PENDING_DESIGN_REVIEW,
        createdBy: actorUserId,
      }),
    );
    mockedRepository.updateStatus.mockResolvedValue(
      requestDto({
        status: CONNECTION_REQUEST_STATUS.WAITING_FACTORY_REVISION,
        createdBy: actorUserId,
      }),
    );

    await connectionRequestsService.review(
      1,
      { decision: 'REQUEST_REVISION', revisionReason: 'เพิ่มรายละเอียดจุดตรวจวัด' },
      7,
    );

    expect(mockedRepository.updateStatus).toHaveBeenCalledWith(
      1,
      CONNECTION_REQUEST_STATUS.WAITING_FACTORY_REVISION,
      7,
      {
        officerNote: null,
        revisionReason: 'เพิ่มรายละเอียดจุดตรวจวัด',
      },
      { approvalAccess: { scope: 'ALL', regionalAccess: undefined } },
    );
  });

  it('changes status through the form status endpoint action shape', async () => {
    mockedRepository.findById.mockResolvedValue(
      requestDto({
        status: CONNECTION_REQUEST_STATUS.PENDING_DESIGN_REVIEW,
        createdBy: actorUserId,
      }),
    );
    mockedRepository.updateStatus.mockResolvedValue(
      requestDto({
        status: CONNECTION_REQUEST_STATUS.WAITING_CONNECTION,
        connectionDueAt: dueAt,
        createdBy: actorUserId,
      }),
    );

    await connectionRequestsService.changeStatus(1, { action: 'APPROVE_FORM' }, 7);

    expect(mockedRepository.updateStatus).toHaveBeenCalledWith(
      1,
      CONNECTION_REQUEST_STATUS.WAITING_CONNECTION,
      7,
      {
        officerNote: null,
        revisionReason: null,
        connectionDueAt: dueAt,
      },
      { approvalAccess: { scope: 'ALL', regionalAccess: undefined } },
    );
  });

  describe('first connection profile revision recovery', () => {
    let previousMode: typeof env.FACTORY_PROFILE_MODE;

    beforeEach(() => {
      previousMode = env.FACTORY_PROFILE_MODE;
      env.FACTORY_PROFILE_MODE = 'canonical';
    });

    afterEach(() => {
      env.FACTORY_PROFILE_MODE = previousMode;
    });

    it.each([
      CONNECTION_REQUEST_STATUS.WAITING_CONNECTION,
      CONNECTION_REQUEST_STATUS.CONNECTION_CONFIRMED,
    ])(
      'returns %s to factory revision after the atomic repository guard succeeds',
      async (status) => {
        const current = requestDto({ status, submissionSource: 'OFFICER_DIRECT_API' });
        const recovered = requestDto({
          ...current,
          status: CONNECTION_REQUEST_STATUS.WAITING_FACTORY_REVISION,
        });
        mockedRepository.findById.mockResolvedValue(current);
        mockedRepository.returnToFactoryRevisionAfterProfileChange.mockResolvedValue(recovered);

        const result = await connectionRequestsService.changeStatus(
          1,
          {
            action: 'REQUEST_REVISION',
            revisionReason: '  ตรวจสอบข้อมูลโรงงานล่าสุด  ',
            officerNote: 'แก้ข้อมูลก่อนเชื่อมต่ออีกครั้ง',
          },
          7,
          'ALL',
        );

        expect(result).toEqual(recovered);
        expect(mockedRepository.returnToFactoryRevisionAfterProfileChange).toHaveBeenCalledWith(
          1,
          7,
          { scope: 'ALL', regionalAccess: undefined },
          {
            revisionReason: 'ตรวจสอบข้อมูลโรงงานล่าสุด',
            officerNote: 'แก้ข้อมูลก่อนเชื่อมต่ออีกครั้ง',
          },
        );
        expect(mockedRepository.updateStatus).not.toHaveBeenCalled();
        expect(mockedRepository.replaceForm).not.toHaveBeenCalled();
        expect(mockedDeviceConnectionsService.replaceCurrentStation).not.toHaveBeenCalled();
      },
    );

    it('uses current factory scope in the transaction even when the request has an older province', async () => {
      const recovered = requestDto({ status: CONNECTION_REQUEST_STATUS.WAITING_FACTORY_REVISION });
      mockedRepository.findById.mockResolvedValue(
        requestDto({
          status: CONNECTION_REQUEST_STATUS.WAITING_CONNECTION,
          provinceName: 'สระบุรี',
          provinceCode: '19',
          regionName: 'ภาคกลาง',
          regionCode: 'ภาคกลาง',
        }),
      );
      mockedRepository.returnToFactoryRevisionAfterProfileChange.mockResolvedValue(recovered);
      const scope = { scope: 'IN_PROVINCE' as const, province: 'ระยอง', region: null };
      const regionalAccess = { regions: ['ภาคตะวันออก'] };

      await expect(
        connectionRequestsService.changeStatus(
          1,
          { action: 'REQUEST_REVISION', revisionReason: 'ข้อมูลโรงงานเปลี่ยน' },
          7,
          scope,
          regionalAccess,
        ),
      ).resolves.toEqual(recovered);

      expect(mockedRepository.returnToFactoryRevisionAfterProfileChange).toHaveBeenCalledWith(
        1,
        7,
        { scope, regionalAccess },
        { revisionReason: 'ข้อมูลโรงงานเปลี่ยน', officerNote: null },
      );
      expect(mockedRepository.updateStatus).not.toHaveBeenCalled();
    });

    it.each(['CONFLICT', 'NOT_FOUND'])(
      'preserves the transactional %s rejection without an unguarded status update',
      async (code) => {
        mockedRepository.findById.mockResolvedValue(
          requestDto({ status: CONNECTION_REQUEST_STATUS.CONNECTION_CONFIRMED }),
        );
        const rejection = Object.assign(new Error('Recovery denied'), { code });
        mockedRepository.returnToFactoryRevisionAfterProfileChange.mockRejectedValue(rejection);

        await expect(
          connectionRequestsService.changeStatus(
            1,
            { action: 'REQUEST_REVISION', revisionReason: 'ข้อมูลโรงงานเปลี่ยน' },
            7,
          ),
        ).rejects.toBe(rejection);
        expect(mockedRepository.updateStatus).not.toHaveBeenCalled();
      },
    );

    it('requires a nonblank revision reason before entering recovery', async () => {
      mockedRepository.findById.mockResolvedValue(
        requestDto({ status: CONNECTION_REQUEST_STATUS.WAITING_CONNECTION }),
      );

      await expect(
        connectionRequestsService.changeStatus(
          1,
          { action: 'REQUEST_REVISION', revisionReason: '   ' },
          7,
        ),
      ).rejects.toMatchObject({ code: 'BAD_REQUEST', details: { path: 'revisionReason' } });
      expect(mockedRepository.returnToFactoryRevisionAfterProfileChange).not.toHaveBeenCalled();
      expect(mockedRepository.updateStatus).not.toHaveBeenCalled();
    });

    it.each([
      CONNECTION_REQUEST_STATUS.WAITING_CONNECTION,
      CONNECTION_REQUEST_STATUS.CONNECTION_CONFIRMED,
    ])('retains the legacy invalid transition for %s', async (status) => {
      env.FACTORY_PROFILE_MODE = 'legacy';
      mockedRepository.findById.mockResolvedValue(requestDto({ status }));

      await expect(
        connectionRequestsService.changeStatus(
          1,
          { action: 'REQUEST_REVISION', revisionReason: 'ข้อมูลโรงงานเปลี่ยน' },
          7,
        ),
      ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
      expect(mockedRepository.returnToFactoryRevisionAfterProfileChange).not.toHaveBeenCalled();
      expect(mockedRepository.updateStatus).not.toHaveBeenCalled();
    });

    it.each([
      CONNECTION_REQUEST_STATUS.CONNECTED,
      CONNECTION_REQUEST_STATUS.CANCELED,
      CONNECTION_REQUEST_STATUS.WAITING_FACTORY_REVISION,
    ])('does not open recovery from %s', async (status) => {
      mockedRepository.findById.mockResolvedValue(requestDto({ status }));

      await expect(
        connectionRequestsService.changeStatus(
          1,
          { action: 'REQUEST_REVISION', revisionReason: 'ข้อมูลโรงงานเปลี่ยน' },
          7,
        ),
      ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
      expect(mockedRepository.returnToFactoryRevisionAfterProfileChange).not.toHaveBeenCalled();
      expect(mockedRepository.updateStatus).not.toHaveBeenCalled();
    });

    it('preserves the existing design review revision path', async () => {
      mockedRepository.findById.mockResolvedValue(
        requestDto({ status: CONNECTION_REQUEST_STATUS.REVISED_PENDING_DESIGN_REVIEW }),
      );
      const recovered = requestDto({ status: CONNECTION_REQUEST_STATUS.WAITING_FACTORY_REVISION });
      mockedRepository.updateStatus.mockResolvedValue(recovered);

      await expect(
        connectionRequestsService.changeStatus(
          1,
          { action: 'REQUEST_REVISION', revisionReason: 'เพิ่มเติมแบบคำขอ' },
          7,
        ),
      ).resolves.toEqual(recovered);
      expect(mockedRepository.updateStatus).toHaveBeenCalledWith(
        1,
        CONNECTION_REQUEST_STATUS.WAITING_FACTORY_REVISION,
        7,
        { revisionReason: 'เพิ่มเติมแบบคำขอ', officerNote: null },
        { approvalAccess: { scope: 'ALL', regionalAccess: undefined } },
      );
      expect(mockedRepository.returnToFactoryRevisionAfterProfileChange).not.toHaveBeenCalled();
    });

    it('does not let APPROVE_FORM enter the recovery transition', async () => {
      mockedRepository.findById.mockResolvedValue(
        requestDto({ status: CONNECTION_REQUEST_STATUS.CONNECTION_CONFIRMED }),
      );

      await expect(
        connectionRequestsService.changeStatus(1, { action: 'APPROVE_FORM' }, 7),
      ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
      expect(mockedRepository.returnToFactoryRevisionAfterProfileChange).not.toHaveBeenCalled();
      expect(mockedRepository.updateStatus).not.toHaveBeenCalled();
    });
  });

  it('passes point-code assignments through approval actions', async () => {
    mockedRepository.findById.mockResolvedValue(
      requestDto({
        status: CONNECTION_REQUEST_STATUS.PENDING_DESIGN_REVIEW,
        createdBy: actorUserId,
      }),
    );
    mockedRepository.updateStatus.mockResolvedValue(
      requestDto({
        status: CONNECTION_REQUEST_STATUS.WAITING_CONNECTION,
        connectionDueAt: dueAt,
        createdBy: actorUserId,
      }),
    );

    const pointCodeAssignments = [
      {
        measurementPointId: 51,
        assignmentMode: 'MANUAL_LEGACY' as const,
        pointCode: 'S1000',
        reason: 'ใช้รหัสเดิมของจุดตรวจวัดเก่า',
      },
      {
        measurementPointId: 52,
        assignmentMode: 'AUTO' as const,
      },
    ];

    await connectionRequestsService.changeStatus(
      1,
      { action: 'APPROVE_FORM', pointCodeAssignments },
      7,
    );

    expect(mockedRepository.updateStatus).toHaveBeenCalledWith(
      1,
      CONNECTION_REQUEST_STATUS.WAITING_CONNECTION,
      7,
      {
        officerNote: null,
        revisionReason: null,
        connectionDueAt: dueAt,
      },
      {
        approvalAccess: { scope: 'ALL', regionalAccess: undefined },
        pointCodeAssignments,
      },
    );
  });

  it('returns a confirmed connection back to waiting connection for device config revision', async () => {
    const originalDueAt = '2026-06-30T00:00:00.000Z';
    mockedRepository.findById.mockResolvedValue(
      requestDto({
        status: CONNECTION_REQUEST_STATUS.CONNECTION_CONFIRMED,
        connectionDueAt: originalDueAt,
        confirmedAt: '2026-06-01T00:00:00.000Z',
        createdBy: actorUserId,
      }),
    );
    mockedRepository.updateStatus.mockResolvedValue(
      requestDto({
        status: CONNECTION_REQUEST_STATUS.WAITING_CONNECTION,
        connectionDueAt: originalDueAt,
        confirmedAt: null,
        createdBy: actorUserId,
      }),
    );

    await connectionRequestsService.changeStatus(
      1,
      {
        action: 'RETURN_TO_WAITING_CONNECTION',
        revisionReason: 'ตั้งค่าอุปกรณ์ยังไม่ถูกต้อง',
        officerNote: 'แก้ mapping channel',
      },
      7,
    );

    expect(mockedRepository.updateStatus).toHaveBeenCalledWith(
      1,
      CONNECTION_REQUEST_STATUS.WAITING_CONNECTION,
      7,
      {
        officerNote: 'แก้ mapping channel',
        revisionReason: 'ตั้งค่าอุปกรณ์ยังไม่ถูกต้อง',
        confirmedAt: null,
      },
      {
        approvalAccess: { scope: 'ALL', regionalAccess: undefined },
        issueWaitingConnectionSideEffects: false,
      },
    );
  });

  it.each([
    {
      enabled: false,
      status: CONNECTION_REQUEST_STATUS.WAITING_CONNECTION,
      revisionReason: 'ตั้งค่าอุปกรณ์ยังไม่ถูกต้อง',
    },
    {
      enabled: true,
      status: CONNECTION_REQUEST_STATUS.CANCELED,
      revisionReason:
        'ตั้งค่าอุปกรณ์ยังไม่ถูกต้อง\nระบบยกเลิกคำขออัตโนมัติเนื่องจากครบกำหนดเชื่อมต่อ 30 วัน',
    },
  ])(
    'returns an expired confirmed connection to $status with auto-cancel=$enabled',
    async ({ enabled, status, revisionReason }) => {
      env.CONNECTION_REQUEST_AUTO_CANCEL_ENABLED = enabled;
      const originalDueAt = '2026-05-01T00:00:00.000Z';
      mockedRepository.findById.mockResolvedValue(
        requestDto({
          status: CONNECTION_REQUEST_STATUS.CONNECTION_CONFIRMED,
          connectionDueAt: originalDueAt,
          confirmedAt: '2026-04-30T10:00:00.000Z',
          createdBy: actorUserId,
        }),
      );
      mockedRepository.updateStatus.mockResolvedValue(
        requestDto({ status, connectionDueAt: originalDueAt, confirmedAt: null }),
      );

      await connectionRequestsService.changeStatus(
        1,
        {
          action: 'RETURN_TO_WAITING_CONNECTION',
          revisionReason: 'ตั้งค่าอุปกรณ์ยังไม่ถูกต้อง',
          officerNote: 'ครบกำหนดแล้ว',
        },
        7,
      );

      expect(mockedRepository.updateStatus).toHaveBeenCalledWith(
        1,
        status,
        7,
        { officerNote: 'ครบกำหนดแล้ว', revisionReason, confirmedAt: null },
        {
          approvalAccess: { scope: 'ALL', regionalAccess: undefined },
          issueWaitingConnectionSideEffects: false,
        },
      );
    },
  );

  it('rejects returning to waiting connection from a non-confirmed status', async () => {
    mockedRepository.findById.mockResolvedValue(
      requestDto({
        status: CONNECTION_REQUEST_STATUS.WAITING_CONNECTION,
        createdBy: actorUserId,
      }),
    );

    await expect(
      connectionRequestsService.changeStatus(
        1,
        {
          action: 'RETURN_TO_WAITING_CONNECTION',
          revisionReason: 'ตั้งค่าอุปกรณ์ยังไม่ถูกต้อง',
        },
        7,
      ),
    ).rejects.toMatchObject({
      details: {
        currentStatus: CONNECTION_REQUEST_STATUS.WAITING_CONNECTION,
        allowedStatuses: [CONNECTION_REQUEST_STATUS.CONNECTION_CONFIRMED],
      },
    });
    expect(mockedRepository.updateStatus).not.toHaveBeenCalled();
  });

  it.each(['single', 'multiple', 'confirm'] as const)(
    'denies request action %s outside the edit scope even for its creator',
    async (action) => {
      mockedRepository.findById.mockResolvedValue(
        requestDto({
          status: CONNECTION_REQUEST_STATUS.WAITING_CONNECTION,
          createdBy: actorUserId,
        }),
      );
      mockedRepository.canEditRequest.mockResolvedValue(false);
      const config = {
        stationId: 'STACK-A',
        protocol: 'MODBUS_TCP' as const,
        settings: { hostIp: '192.168.1.10', port: 502, slaveId: 1 },
        channels: [],
      };
      const result =
        action === 'single'
          ? connectionRequestsService.createDeviceConfig(1, config, actorUserId)
          : action === 'multiple'
            ? connectionRequestsService.createDeviceConfigs(1, { configs: [config] }, actorUserId)
            : connectionRequestsService.confirmConnection(1, {}, actorUserId);
      await expect(result).rejects.toMatchObject({ code: 'FORBIDDEN' });
      expect(mockedDeviceConnectionsService.createForRequest).not.toHaveBeenCalled();
      expect(mockedDeviceConnectionsService.createManyForRequest).not.toHaveBeenCalled();
      expect(mockedRepository.updateStatus).not.toHaveBeenCalled();
    },
  );

  it('allows an assigned non-creator to save request device configs', async () => {
    const deviceConfig = {
      stationId: 'STACK-A',
      protocol: 'MODBUS_TCP' as const,
      settings: { hostIp: '192.168.1.10', slaveId: 1, port: 502 },
      channels: [
        {
          addressId: 40001,
          dataType: 'NOx',
          unit: 'ppm',
          valueRange: { min: 0, max: 200 },
          valueFormat: 'MEASUREMENT_VALUE' as const,
          offset: 0,
          encoding: 'UNSIGNED16_BIG_ENDIAN' as const,
        },
      ],
    };
    mockedRepository.findById.mockResolvedValue(
      requestDto({
        status: CONNECTION_REQUEST_STATUS.WAITING_CONNECTION,
        createdBy: 99,
        measurementPoints: [
          {
            id: 1,
            pointName: 'ปล่องระบาย A',
            pointCode: 'STACK-A',
            pointType: 'STACK',
            latitude: 13.7563,
            longitude: 100.5018,
            parameters: ['NOx'],
            description: null,
          },
        ],
      }),
    );
    mockedDeviceConnectionsService.createForRequest.mockResolvedValue({
      id: 10,
      requestId: 1,
      ...deviceConfig,
      settings: { hostIp: '192.168.1.10', slaveId: 1, port: 502 },
      statusManagement: null,
      createdBy: actorUserId,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    });

    const result = await connectionRequestsService.createDeviceConfig(1, deviceConfig, actorUserId);

    expect(mockedDeviceConnectionsService.createForRequest).toHaveBeenCalledWith(
      deviceConfig,
      actorUserId,
      1,
    );
    expect(result).toMatchObject({
      stationId: 'STACK-A',
      device: [
        {
          protocol: 'MODBUS_TCP',
          settings: { hostIp: '192.168.1.10', slaveId: 1, port: 502 },
        },
      ],
      channels: [
        {
          deviceCode: 'STACK-A/01',
          addressId: 40001,
          dataType: 'NOx',
        },
      ],
    });
  });

  it('rejects status schedules that target parameters outside the selected measurement point', async () => {
    const schedule = {
      selectedParameters: ['SO2 (ppm)'],
      startAt: '2026-08-05T08:00:00+07:00',
      endAt: '2026-08-05T10:00:00+07:00',
      status: 'Maintenance',
    };
    const deviceConfig = {
      stationId: 'STACK-A',
      protocol: 'MODBUS_TCP' as const,
      settings: {},
      channels: [],
      statusManagement: { ...schedule, schedules: [schedule] },
    };
    mockedRepository.findById.mockResolvedValue(
      requestDto({
        status: CONNECTION_REQUEST_STATUS.WAITING_CONNECTION,
        createdBy: actorUserId,
        measurementPoints: [
          {
            id: 1,
            pointName: 'ปล่องระบาย A',
            pointCode: 'STACK-A',
            pointType: 'STACK',
            latitude: null,
            longitude: null,
            parameters: ['NOx (ppm)'],
            description: null,
          },
        ],
      }),
    );

    await expect(
      connectionRequestsService.createDeviceConfig(1, deviceConfig, actorUserId),
    ).rejects.toMatchObject({
      statusCode: 400,
      code: 'BAD_REQUEST',
    });
    expect(mockedDeviceConnectionsService.createForRequest).not.toHaveBeenCalled();
  });

  it('accepts status schedule labels exposed by the submitted channel configuration', async () => {
    const schedule = {
      selectedParameters: ['NOx (ppm)'],
      startAt: '2026-08-05T08:00:00+07:00',
      endAt: '2026-08-05T10:00:00+07:00',
      status: 'Maintenance',
    };
    const deviceConfig = {
      stationId: 'STACK-A',
      protocol: 'MODBUS_TCP' as const,
      settings: {},
      channels: [{ addressId: 40001, dataType: 'NOx (ppm)', offset: 0 }],
      statusManagement: { ...schedule, schedules: [schedule] },
    };
    mockedRepository.findById.mockResolvedValue(
      requestDto({
        status: CONNECTION_REQUEST_STATUS.WAITING_CONNECTION,
        createdBy: actorUserId,
        measurementPoints: [
          {
            id: 1,
            pointName: 'ปล่องระบาย A',
            pointCode: 'STACK-A',
            pointType: 'STACK',
            latitude: null,
            longitude: null,
            parameters: ['NOx'],
            description: null,
          },
        ],
      }),
    );
    mockedDeviceConnectionsService.createForRequest.mockResolvedValue({
      id: 10,
      requestId: 1,
      ...deviceConfig,
      createdBy: actorUserId,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    });

    await expect(
      connectionRequestsService.createDeviceConfig(1, deviceConfig, actorUserId),
    ).resolves.toBeDefined();
    expect(mockedDeviceConnectionsService.createForRequest).toHaveBeenCalledWith(
      deviceConfig,
      actorUserId,
      1,
    );
  });

  it('rejects invented channel labels as status schedule parameters', async () => {
    const schedule = {
      selectedParameters: ['FAKE (ppm)'],
      startAt: '2026-08-05T08:00:00+07:00',
      endAt: '2026-08-05T10:00:00+07:00',
      status: 'Maintenance',
    };
    const deviceConfig = {
      stationId: 'STACK-A',
      protocol: 'MODBUS_TCP' as const,
      settings: {},
      channels: [{ addressId: 40001, dataType: 'FAKE (ppm)', offset: 0 }],
      statusManagement: { ...schedule, schedules: [schedule] },
    };
    mockedRepository.findById.mockResolvedValue(
      requestDto({
        status: CONNECTION_REQUEST_STATUS.WAITING_CONNECTION,
        createdBy: actorUserId,
        measurementPoints: [
          {
            id: 1,
            pointName: 'ปล่องระบาย A',
            pointCode: 'STACK-A',
            pointType: 'STACK',
            latitude: null,
            longitude: null,
            parameters: ['NOx'],
            description: null,
          },
        ],
      }),
    );

    await expect(
      connectionRequestsService.createDeviceConfig(1, deviceConfig, actorUserId),
    ).rejects.toMatchObject({ statusCode: 400, code: 'BAD_REQUEST' });
    expect(mockedDeviceConnectionsService.createForRequest).not.toHaveBeenCalled();
  });

  it('stores multiple device configs in one request when every station belongs to the assigned factory request', async () => {
    const firstConfig = {
      stationId: 'STACK-A',
      deviceCode: 'STACK-A/01',
      protocol: 'MODBUS_TCP' as const,
      settings: { hostIp: '192.168.1.10', slaveId: 1, port: 502 },
      channels: [
        {
          addressId: 40001,
          dataType: 'NOx',
          unit: 'ppm',
          valueRange: { min: 0, max: 200 },
          valueFormat: 'MEASUREMENT_VALUE' as const,
          offset: 0,
          encoding: 'UNSIGNED16_BIG_ENDIAN' as const,
        },
      ],
    };
    const secondConfig = {
      ...firstConfig,
      deviceCode: 'STACK-A/02',
      channels: [{ ...firstConfig.channels[0], addressId: 40002 }],
    };
    mockedRepository.findById.mockResolvedValue(
      requestDto({
        status: CONNECTION_REQUEST_STATUS.WAITING_CONNECTION,
        createdBy: 99,
        measurementPoints: [
          {
            id: 1,
            pointName: 'ปล่องระบาย A',
            pointCode: 'STACK-A',
            pointType: 'STACK',
            latitude: 13.7563,
            longitude: 100.5018,
            parameters: ['NOx'],
            description: null,
          },
        ],
      }),
    );
    mockedDeviceConnectionsService.createManyForRequest.mockResolvedValue([
      {
        id: 10,
        requestId: 1,
        ...firstConfig,
        settings: firstConfig.settings,
        statusManagement: null,
        createdBy: actorUserId,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
      },
      {
        id: 11,
        requestId: 1,
        ...secondConfig,
        settings: secondConfig.settings,
        statusManagement: null,
        createdBy: actorUserId,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
      },
    ]);

    const result = await connectionRequestsService.createDeviceConfigs(
      1,
      { configs: [firstConfig, secondConfig] },
      actorUserId,
    );

    expect(mockedDeviceConnectionsService.createManyForRequest).toHaveBeenCalledWith(
      [firstConfig, secondConfig],
      actorUserId,
      1,
    );
    expect(result).toMatchObject({
      stationId: 'STACK-A',
      device: [
        { deviceCode: 'STACK-A/01', protocol: 'MODBUS_TCP' },
        { deviceCode: 'STACK-A/02', protocol: 'MODBUS_TCP' },
      ],
      channels: [
        { deviceCode: 'STACK-A/01', addressId: 40001, dataType: 'NOx' },
        { deviceCode: 'STACK-A/02', addressId: 40002, dataType: 'NOx' },
      ],
    });
  });

  it('saves current device configs for a selected connected monitoring point', async () => {
    mockedRepository.listConnectedMeasurementPointsForFactories.mockResolvedValue([
      currentFactoryMeasurementPoint({
        sourceMeasurementPointId: 1,
        stationId: 'STACK-A',
        pointName: 'ปล่องระบาย A',
        pointCode: 'STACK-A',
        parameters: ['NOx'],
      }),
    ]);
    const config = {
      stationId: 'STACK-A',
      deviceCode: 'STACK-A/01',
      protocol: 'MODBUS_TCP' as const,
      settings: { hostIp: '192.168.1.10', slaveId: 1, port: 502 },
      channels: [{ addressId: 40001, dataType: 'NOx', offset: 0 }],
    };
    mockedRepository.list.mockResolvedValue({
      rows: [
        requestDto({
          status: CONNECTION_REQUEST_STATUS.CONNECTED,
          createdBy: actorUserId,
          measurementPoints: [
            {
              id: 1,
              pointName: 'ปล่องระบาย A',
              pointCode: 'STACK-A',
              pointType: 'STACK',
              latitude: null,
              longitude: null,
              parameters: ['NOx'],
              description: null,
            },
          ],
        }),
      ],
      total: 1,
    });
    mockedDeviceConnectionsService.replaceCurrentStation.mockResolvedValue([
      deviceConnectionConfig({
        ...config,
        id: 20,
        requestId: null,
      }),
    ]);

    const result = await connectionRequestsService.saveCurrentDeviceConfigs(
      'STACK-A',
      { configs: [config] },
      actorUserId,
      'OWN_FACTORY',
    );

    expect(mockedRepository.list).toHaveBeenCalledWith(
      { stationId: 'STACK-A', status: CONNECTION_REQUEST_STATUS.CONNECTED },
      {
        actorUserId,
        scope: 'OWN_FACTORY',
        regionalAccess: undefined,
        useAssignedFactoryAccess: true,
      },
    );
    expect(mockedDeviceConnectionsService.replaceCurrentStation).toHaveBeenCalledWith(
      'STACK-A',
      [config],
      actorUserId,
    );
    expect(mockedDeviceConnectionsService.createMany).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      stationId: 'STACK-A',
      device: [{ deviceCode: 'STACK-A/01', protocol: 'MODBUS_TCP' }],
    });
  });

  it('allows an assigned non-creator to replace current device configs', async () => {
    mockedRepository.listConnectedMeasurementPointsForFactories.mockResolvedValue([
      currentFactoryMeasurementPoint({
        sourceMeasurementPointId: 1,
        stationId: 'STACK-A',
        pointCode: 'STACK-A',
        parameters: ['NOx'],
      }),
    ]);
    const staffCreatedRequest = requestDto({
      status: CONNECTION_REQUEST_STATUS.CONNECTED,
      createdBy: 7,
      measurementPoints: [
        {
          id: 1,
          pointName: 'ปล่องระบาย A',
          pointCode: 'STACK-A',
          pointType: 'STACK',
          latitude: null,
          longitude: null,
          parameters: ['NOx'],
          description: null,
        },
      ],
    });
    mockedRepository.list.mockImplementation(async (_query, access) =>
      access.scope === 'OWN_FACTORY' &&
      access.actorUserId !== staffCreatedRequest.createdBy &&
      !access.useAssignedFactoryAccess
        ? { rows: [], total: 0 }
        : { rows: [staffCreatedRequest], total: 1 },
    );
    mockedDeviceConnectionsService.replaceCurrentStation.mockResolvedValue([]);

    await expect(
      connectionRequestsService.saveCurrentDeviceConfigs(
        'STACK-A',
        {
          configs: [
            {
              stationId: 'STACK-A',
              deviceCode: 'STACK-A/01',
              protocol: 'MODBUS_TCP',
              settings: { hostIp: '192.168.1.10', slaveId: 1, port: 502 },
              channels: [{ addressId: 40001, dataType: 'NOx', offset: 0 }],
            },
          ],
        },
        actorUserId,
        'OWN_FACTORY',
      ),
    ).resolves.toBeDefined();
    expect(mockedDeviceConnectionsService.replaceCurrentStation).toHaveBeenCalled();
  });

  it('rejects current device config saves when payload stationId does not match route stationId', async () => {
    mockedRepository.listConnectedMeasurementPointsForFactories.mockResolvedValue([
      currentFactoryMeasurementPoint({
        sourceMeasurementPointId: 1,
        stationId: 'STACK-A',
        pointName: 'ปล่องระบาย A',
        pointCode: 'STACK-A',
        parameters: ['NOx'],
      }),
    ]);
    mockedRepository.list.mockResolvedValue({
      rows: [
        requestDto({
          status: CONNECTION_REQUEST_STATUS.CONNECTED,
          createdBy: actorUserId,
          measurementPoints: [
            {
              id: 1,
              pointName: 'ปล่องระบาย A',
              pointCode: 'STACK-A',
              pointType: 'STACK',
              latitude: null,
              longitude: null,
              parameters: ['NOx'],
              description: null,
            },
          ],
        }),
      ],
      total: 1,
    });

    await expect(
      connectionRequestsService.saveCurrentDeviceConfig(
        'STACK-A',
        {
          stationId: 'STACK-B',
          protocol: 'MODBUS_TCP',
          settings: { hostIp: '192.168.1.10', slaveId: 1, port: 502 },
          channels: [{ addressId: 40001, dataType: 'NOx', offset: 0 }],
        },
        actorUserId,
        'OWN_FACTORY',
      ),
    ).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
    expect(mockedRepository.list).toHaveBeenCalledWith(
      { stationId: 'STACK-A', status: CONNECTION_REQUEST_STATUS.CONNECTED },
      {
        actorUserId,
        scope: 'OWN_FACTORY',
        regionalAccess: undefined,
        useAssignedFactoryAccess: true,
      },
    );
    expect(mockedDeviceConnectionsService.create).not.toHaveBeenCalled();
    expect(mockedDeviceConnectionsService.replaceCurrentStation).not.toHaveBeenCalled();
  });

  it('allows an assigned co-editor to resubmit a revised form without changing its creator', async () => {
    const current = requestDto({
      status: CONNECTION_REQUEST_STATUS.WAITING_FACTORY_REVISION,
      createdBy: 99,
    });
    mockedRepository.findById.mockResolvedValue(current);
    mockedRepository.replaceForm.mockResolvedValue({
      ...current,
      status: CONNECTION_REQUEST_STATUS.REVISED_PENDING_DESIGN_REVIEW,
    });

    await expect(
      connectionRequestsService.resubmit(1, payload, actorUserId),
    ).resolves.toMatchObject({
      createdBy: 99,
      status: CONNECTION_REQUEST_STATUS.REVISED_PENDING_DESIGN_REVIEW,
    });
    expect(mockedRepository.canEditRequest).toHaveBeenCalledWith(1, {
      actorUserId,
      scope: 'OWN_FACTORY',
      regionalAccess: undefined,
    });
  });

  it.each([42, 99])(
    'rejects resubmit outside assigned factory access even when createdBy is %s',
    async (createdBy) => {
      mockedRepository.findById.mockResolvedValue(
        requestDto({ createdBy, status: CONNECTION_REQUEST_STATUS.WAITING_FACTORY_REVISION }),
      );
      mockedRepository.canEditRequest.mockResolvedValue(false);
      await expect(
        connectionRequestsService.resubmit(1, payload, actorUserId),
      ).rejects.toMatchObject({ code: 'FORBIDDEN' });
      expect(mockedRepository.replaceForm).not.toHaveBeenCalled();
    },
  );

  it('checks the edit scope and regional restriction for a scoped officer resubmission', async () => {
    mockedRepository.findById.mockResolvedValue(
      requestDto({ createdBy: 99, status: CONNECTION_REQUEST_STATUS.WAITING_FACTORY_REVISION }),
    );
    const scope = { scope: 'IN_PROVINCE' as const, province: 'สระบุรี' };
    const regionalAccess = { regions: ['กลาง'] } as never;
    await connectionRequestsService.resubmit(1, payload, actorUserId, scope, regionalAccess);
    expect(mockedRepository.canEditRequest).toHaveBeenCalledWith(1, {
      actorUserId,
      scope,
      regionalAccess,
    });
  });

  it('rejects a stale form before replacing any data', async () => {
    mockedRepository.findById.mockResolvedValue(
      requestDto({ status: CONNECTION_REQUEST_STATUS.WAITING_FACTORY_REVISION }),
    );
    await expect(
      connectionRequestsService.resubmit(
        1,
        { ...payload, expectedUpdatedAt: '2026-05-26T10:00:00.000Z' },
        actorUserId,
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT', details: { reason: 'REQUEST_CHANGED' } });
    expect(mockedRepository.replaceForm).not.toHaveBeenCalled();
  });

  it.each([
    { factoryId: 'other-factory' },
    { factoryRegistrationNo: 'other-registration' },
    { systemType: 'WPMS' as const },
  ])('rejects changing resubmit identity: %j', async (change) => {
    mockedRepository.findById.mockResolvedValue(
      requestDto({ status: CONNECTION_REQUEST_STATUS.WAITING_FACTORY_REVISION }),
    );
    await expect(
      connectionRequestsService.resubmit(1, { ...payload, ...change }, actorUserId),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(mockedRepository.replaceForm).not.toHaveBeenCalled();
  });

  it('keeps the revision status restriction for an assigned co-editor', async () => {
    mockedRepository.findById.mockResolvedValue(
      requestDto({ createdBy: 99, status: CONNECTION_REQUEST_STATUS.CONNECTED }),
    );
    await expect(connectionRequestsService.resubmit(1, payload, actorUserId)).rejects.toMatchObject(
      { code: 'BAD_REQUEST' },
    );
    expect(mockedRepository.replaceForm).not.toHaveBeenCalled();
  });

  it('allows the owner to resubmit a revised form', async () => {
    mockedRepository.findById.mockResolvedValue(
      requestDto({
        status: CONNECTION_REQUEST_STATUS.WAITING_FACTORY_REVISION,
        createdBy: actorUserId,
      }),
    );
    mockedRepository.replaceForm.mockResolvedValue(
      requestDto({
        status: CONNECTION_REQUEST_STATUS.REVISED_PENDING_DESIGN_REVIEW,
        createdBy: actorUserId,
      }),
    );

    await connectionRequestsService.resubmit(1, payload, actorUserId);

    const normalizedPayload = resubmitConnectionRequestWithTypeSchema.parse({
      ...payload,
      requestType: CONNECTION_REQUEST_TYPE.NEW_CONNECTION,
    });

    expect(mockedRepository.replaceForm).toHaveBeenCalledWith(
      1,
      { ...normalizedPayload, eligibleFactoryId: 9 },
      actorUserId,
      CONNECTION_REQUEST_STATUS.REVISED_PENDING_DESIGN_REVIEW,
      {
        actorUserId,
        scope: 'OWN_FACTORY',
        regionalAccess: undefined,
        expectedUpdatedAt: now.toISOString(),
      },
    );
  });

  it('preserves an officer-assigned point code when resubmitting a direct request', async () => {
    const assignedPoint: ConnectionRequestDTO['measurementPoints'][number] = {
      id: 10041,
      pointName: 'ปล่องระบาย A',
      pointCode: 'S0527',
      pointCodeAssignmentMode: 'OFFICER_DIRECT',
      pointType: 'STACK',
      latitude: null,
      longitude: null,
      parameters: [],
      description: null,
    };
    const current = requestDto({
      id: 10037,
      submissionSource: 'OFFICER_DIRECT_API',
      status: CONNECTION_REQUEST_STATUS.WAITING_FACTORY_REVISION,
      measurementPoints: [assignedPoint],
    });
    const revisedPayload = {
      ...payload,
      measurementPoints: [{ ...payload.measurementPoints[0], pointCode: 'S0527' }],
    };
    mockedRepository.findById.mockResolvedValue(current);
    mockedRepository.replaceForm.mockResolvedValue({
      ...current,
      status: CONNECTION_REQUEST_STATUS.REVISED_PENDING_DESIGN_REVIEW,
    });

    await connectionRequestsService.resubmit(10037, revisedPayload, actorUserId);

    expect(mockedRepository.replaceForm).toHaveBeenCalledWith(
      10037,
      expect.objectContaining({
        measurementPoints: [expect.objectContaining({ pointCode: 'S0527' })],
      }),
      actorUserId,
      CONNECTION_REQUEST_STATUS.REVISED_PENDING_DESIGN_REVIEW,
      expect.objectContaining({ expectedUpdatedAt: current.updatedAt }),
    );
  });

  it('skips the expiry sweep while auto-cancellation is paused', async () => {
    env.CONNECTION_REQUEST_AUTO_CANCEL_ENABLED = false;

    await expect(connectionRequestsService.autoCancelExpiredWaitingConnections()).resolves.toBe(0);
    expect(mockedRepository.autoCancelExpiredWaitingConnectionRequests).not.toHaveBeenCalled();
  });

  it('auto-cancels expired waiting connection requests when enabled', async () => {
    env.CONNECTION_REQUEST_AUTO_CANCEL_ENABLED = true;
    mockedRepository.autoCancelExpiredWaitingConnectionRequests.mockResolvedValue(2);

    await expect(connectionRequestsService.autoCancelExpiredWaitingConnections()).resolves.toBe(2);

    expect(mockedRepository.autoCancelExpiredWaitingConnectionRequests).toHaveBeenCalledWith(
      now.toISOString(),
    );
  });

  it('preserves the original request type when resubmitting an add parameter form without documents', async () => {
    const revisedPayload = {
      ...payload,
      measurementPoints: [
        {
          ...payload.measurementPoints[0],
          parameters: ['CO'],
          details: {
            stackShape: 'วงกลม',
            stackDiameter: 1.2,
            connectionDevice: 'POMS Box (กรอ.)',
          },
          documentsAndImages: [],
          measurementInstruments: {
            converterBrand: 'Converter Brand',
            converterModel: 'CV-100',
            parameters: [{ parameter: 'CO', technique: 'NDIR' }],
          },
        },
      ],
    };
    mockedRepository.findById.mockResolvedValue(
      requestDto({
        requestType: CONNECTION_REQUEST_TYPE.ADD_PARAMETER,
        status: CONNECTION_REQUEST_STATUS.WAITING_FACTORY_REVISION,
        createdBy: actorUserId,
      }),
    );
    mockedRepository.replaceForm.mockResolvedValue(
      requestDto({
        requestType: CONNECTION_REQUEST_TYPE.ADD_PARAMETER,
        status: CONNECTION_REQUEST_STATUS.REVISED_PENDING_DESIGN_REVIEW,
        createdBy: actorUserId,
      }),
    );

    await connectionRequestsService.resubmit(1, revisedPayload, actorUserId);

    const normalizedPayload = resubmitConnectionRequestWithTypeSchema.parse({
      ...revisedPayload,
      requestType: CONNECTION_REQUEST_TYPE.ADD_PARAMETER,
    });

    expect(mockedRepository.replaceForm).toHaveBeenCalledWith(
      1,
      { ...normalizedPayload, eligibleFactoryId: 9 },
      actorUserId,
      CONNECTION_REQUEST_STATUS.REVISED_PENDING_DESIGN_REVIEW,
      {
        actorUserId,
        scope: 'OWN_FACTORY',
        regionalAccess: undefined,
        expectedUpdatedAt: now.toISOString(),
      },
    );
  });

  it('validates an omitted resubmit request type against the original add-point rules', async () => {
    const revisedPayload: CreateConnectionRequestInput = {
      ...payload,
      measurementPoints: [
        {
          pointName: 'ปล่องระบาย A',
          pointType: 'STACK',
          details: {
            legalAnnexNo: ['14'],
          },
          documentsAndImages: [
            {
              title: 'ภาพถ่ายปล่อง',
              fileName: 'stack.png',
              fileUrl: 'https://example.com/files/stack.png',
              fileType: 'image/png',
              fileSize: 1024,
            },
          ],
          measurementInstruments: {
            converterBrand: 'Converter Brand',
            converterModel: 'CV-100',
            parameters: [{ parameter: 'CO (ppm)', technique: 'NDIR' }],
          },
        },
      ],
    };
    mockedRepository.findById.mockResolvedValue(
      requestDto({
        requestType: CONNECTION_REQUEST_TYPE.ADD_MEASUREMENT_POINT,
        status: CONNECTION_REQUEST_STATUS.WAITING_FACTORY_REVISION,
        createdBy: actorUserId,
      }),
    );

    await expect(
      connectionRequestsService.resubmit(1, revisedPayload, actorUserId),
    ).rejects.toMatchObject({
      issues: expect.arrayContaining([
        expect.objectContaining({
          path: ['measurementPoints', 0, 'details', 'legalAnnexNo'],
        }),
      ]),
    });
    expect(mockedRepository.replaceForm).not.toHaveBeenCalled();
  });

  it('rejects changing the request type while resubmitting a revised form', async () => {
    mockedRepository.findById.mockResolvedValue(
      requestDto({
        requestType: CONNECTION_REQUEST_TYPE.ADD_MEASUREMENT_POINT,
        status: CONNECTION_REQUEST_STATUS.WAITING_FACTORY_REVISION,
        createdBy: actorUserId,
      }),
    );

    await expect(
      connectionRequestsService.resubmit(
        1,
        { ...payload, requestType: CONNECTION_REQUEST_TYPE.NEW_CONNECTION },
        actorUserId,
      ),
    ).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
    expect(mockedRepository.replaceForm).not.toHaveBeenCalled();
  });

  it('rejects resubmitting an add parameter form without measurement instruments', async () => {
    mockedRepository.findById.mockResolvedValue(
      requestDto({
        requestType: CONNECTION_REQUEST_TYPE.ADD_PARAMETER,
        status: CONNECTION_REQUEST_STATUS.WAITING_FACTORY_REVISION,
        createdBy: actorUserId,
      }),
    );

    await expect(connectionRequestsService.resubmit(1, payload, actorUserId)).rejects.toMatchObject(
      {
        issues: expect.arrayContaining([
          expect.objectContaining({
            path: ['measurementPoints', 0, 'measurementInstruments'],
          }),
        ]),
      },
    );
  });

  it('rejects overdue connection confirmation when auto-cancellation is enabled', async () => {
    env.CONNECTION_REQUEST_AUTO_CANCEL_ENABLED = true;
    mockedRepository.findById.mockResolvedValue(
      requestDto({
        status: CONNECTION_REQUEST_STATUS.WAITING_CONNECTION,
        connectionDueAt: '2026-05-01T00:00:00.000Z',
        createdBy: 99,
      }),
    );

    await expect(
      connectionRequestsService.confirmConnection(
        1,
        { confirmedAt: now.toISOString() },
        actorUserId,
      ),
    ).rejects.toMatchObject({
      code: 'BAD_REQUEST',
      message: 'Connection confirmation must be submitted within 30 days',
    });
    expect(mockedRepository.updateStatus).not.toHaveBeenCalled();
  });

  it.each([undefined, '2026-05-26T10:00:00.000Z'])(
    'confirms an overdue waiting connection while auto-cancellation is paused (confirmedAt=%s)',
    async (confirmedAt) => {
      env.CONNECTION_REQUEST_AUTO_CANCEL_ENABLED = false;
      const request = requestDto({
        status: CONNECTION_REQUEST_STATUS.WAITING_CONNECTION,
        connectionDueAt: '2026-05-01T00:00:00.000Z',
        createdBy: 99,
      });
      const confirmedRequest = {
        ...request,
        status: CONNECTION_REQUEST_STATUS.CONNECTION_CONFIRMED,
        confirmedAt: confirmedAt ?? now.toISOString(),
      };
      mockedRepository.findById.mockResolvedValue(request);
      mockedRepository.updateStatus.mockResolvedValue(confirmedRequest);

      await expect(
        connectionRequestsService.confirmConnection(
          1,
          { action: 'CONFIRM', confirmedAt },
          actorUserId,
        ),
      ).resolves.toEqual(confirmedRequest);

      expect(mockedRepository.updateStatus).toHaveBeenCalledWith(
        1,
        CONNECTION_REQUEST_STATUS.CONNECTION_CONFIRMED,
        actorUserId,
        { confirmedAt: confirmedRequest.confirmedAt, officerNote: null },
      );
    },
  );

  it('saves connection confirmation progress without changing to confirmed status', async () => {
    mockedRepository.findById.mockResolvedValue(
      requestDto({
        status: CONNECTION_REQUEST_STATUS.WAITING_CONNECTION,
        connectionDueAt: '2026-06-30T00:00:00.000Z',
        createdBy: 99,
      }),
    );
    mockedRepository.updateStatus.mockResolvedValue(
      requestDto({
        status: CONNECTION_REQUEST_STATUS.WAITING_CONNECTION,
        createdBy: 99,
      }),
    );

    await connectionRequestsService.confirmConnection(
      1,
      { action: 'SAVE', note: 'บันทึก config ชั่วคราว' },
      actorUserId,
    );

    expect(mockedRepository.updateStatus).toHaveBeenCalledWith(
      1,
      CONNECTION_REQUEST_STATUS.WAITING_CONNECTION,
      actorUserId,
      {
        officerNote: 'บันทึก config ชั่วคราว',
      },
    );
  });

  it('confirms connection when operator submits confirm action', async () => {
    mockedRepository.findById.mockResolvedValue(
      requestDto({
        status: CONNECTION_REQUEST_STATUS.WAITING_CONNECTION,
        connectionDueAt: '2026-06-30T00:00:00.000Z',
        createdBy: 99,
      }),
    );
    mockedRepository.updateStatus.mockResolvedValue(
      requestDto({
        status: CONNECTION_REQUEST_STATUS.CONNECTION_CONFIRMED,
        createdBy: 99,
      }),
    );

    await connectionRequestsService.confirmConnection(
      1,
      { action: 'CONFIRM', confirmedAt: now.toISOString(), note: 'ยืนยันแล้ว' },
      actorUserId,
    );

    expect(mockedRepository.updateStatus).toHaveBeenCalledWith(
      1,
      CONNECTION_REQUEST_STATUS.CONNECTION_CONFIRMED,
      actorUserId,
      {
        confirmedAt: now.toISOString(),
        officerNote: 'ยืนยันแล้ว',
      },
    );
  });

  it('moves confirmed requests to connected after officer verification', async () => {
    mockedRepository.findById.mockResolvedValue(
      requestDto({
        status: CONNECTION_REQUEST_STATUS.CONNECTION_CONFIRMED,
        createdBy: 99,
      }),
    );
    mockedRepository.connect.mockResolvedValue(
      requestDto({
        status: CONNECTION_REQUEST_STATUS.CONNECTED,
        createdBy: 99,
      }),
    );

    await connectionRequestsService.verifyConnection(
      1,
      { verifiedAt: '2026-05-27T11:00:00.000Z' },
      7,
    );

    expect(mockedRepository.connect).toHaveBeenCalledWith(
      1,
      7,
      {
        verifiedAt: '2026-05-27T11:00:00.000Z',
        officerNote: null,
      },
      { scope: 'ALL', regionalAccess: undefined },
    );
    expect(mockedRepository.updateStatus).not.toHaveBeenCalled();
    expect(mockedRepository.syncConnectedMeasurementPoints).not.toHaveBeenCalled();
  });

  it('does not leak verified connection requests outside the approver region scope', async () => {
    mockedRepository.findById.mockResolvedValue(
      requestDto({
        status: CONNECTION_REQUEST_STATUS.CONNECTION_CONFIRMED,
        createdBy: 99,
        regionName: 'ภาคเหนือ',
        regionCode: 'ภาคเหนือ',
      }),
    );

    await expect(
      connectionRequestsService.verifyConnection(
        1,
        { verifiedAt: '2026-05-27T11:00:00.000Z' },
        7,
        { scope: 'IN_REGION', region: 'ภาคตะวันออก', province: null },
        { regions: ['ภาคตะวันออก'] },
      ),
    ).rejects.toMatchObject({
      code: 'NOT_FOUND',
      message: 'Connection request not found',
    });
    expect(mockedRepository.connect).not.toHaveBeenCalled();
  });

  it.each(['ALL', { scope: 'IN_REGION', region: 'ภาคเหนือ', province: null }] as const)(
    'does not let the profile region narrow connection verification for %j',
    async (scope) => {
      mockedRepository.findById.mockResolvedValue(
        requestDto({
          status: CONNECTION_REQUEST_STATUS.CONNECTION_CONFIRMED,
          createdBy: 99,
          regionName: 'ภาคเหนือ',
          regionCode: 'ภาคเหนือ',
        }),
      );
      mockedRepository.connect.mockResolvedValue(
        requestDto({
          status: CONNECTION_REQUEST_STATUS.CONNECTED,
          createdBy: 99,
          regionName: 'ภาคเหนือ',
          regionCode: 'ภาคเหนือ',
        }),
      );

      await connectionRequestsService.verifyConnection(
        1,
        { verifiedAt: '2026-05-27T11:00:00.000Z' },
        7,
        scope,
        { regions: ['ภาคตะวันออก'] },
      );

      expect(mockedRepository.connect).toHaveBeenCalledWith(
        1,
        7,
        {
          verifiedAt: '2026-05-27T11:00:00.000Z',
          officerNote: null,
        },
        { scope, regionalAccess: { regions: ['ภาคตะวันออก'] } },
      );
    },
  );
});

function requestDto(overrides: Partial<ConnectionRequestDTO> = {}): ConnectionRequestDTO {
  return {
    id: 1,
    requestNo: 'CEMS-0001/2569',
    requestType: CONNECTION_REQUEST_TYPE.NEW_CONNECTION,
    requestTypeLabel: 'ขอเชื่อมต่อใหม่',
    factoryId: 'factory-001',
    factoryName: 'บริษัท ทดสอบ จำกัด',
    factoryRegistrationNo: '3-106-33/50สบ',
    industryMainOrder: '106',
    industrySubOrder: '33',
    businessActivity: 'ผลิตเคมีภัณฑ์',
    eia: 'มี',
    eiaOther: null,
    hasEia: true,
    projectName: 'โครงการทดสอบ CEMS',
    address: '99 หมู่ 1 ตำบลทดสอบ อำเภอเมือง จังหวัดสระบุรี',
    latitude: 13.7563,
    longitude: 100.5018,
    systemType: 'CEMS',
    status: CONNECTION_REQUEST_STATUS.PENDING_DESIGN_REVIEW,
    statusLabel: 'รอพิจารณาแบบ',
    contactName: 'สมชาย ใจดี',
    contactPhone: '0812345678',
    contactEmail: 'ops@example.com',
    contactPersons: [
      {
        name: 'สมชาย ใจดี',
        phone: '0812345678',
        email: 'ops@example.com',
        position: 'ผู้จัดการสิ่งแวดล้อม',
      },
    ],
    notificationEmails: ['ops@example.com'],
    officerNotificationEmails: ['officer@example.com'],
    informationProviderName: 'ธนากรณ์ ศรีคอม',
    informationProviderPosition: 'ผู้จัดการโรงงาน',
    remarks: null,
    revisionReason: null,
    officerNote: null,
    connectionDueAt: null,
    confirmedAt: null,
    verifiedAt: null,
    measurementPoints: [],
    statusHistory: [],
    statusDurationSummary: {
      startedAt: null,
      startDate: null,
      startStatus: null,
      startStatusLabel: null,
      endedAt: null,
      endDate: null,
      endStatus: null,
      endStatusLabel: null,
      isTerminal: false,
      terminalStatuses: [CONNECTION_REQUEST_STATUS.CONNECTED, CONNECTION_REQUEST_STATUS.CANCELED],
      totalDurationDays: null,
      totalDurationText: null,
    },
    createdBy: 42,
    createdAt: '2026-05-27T10:00:00.000Z',
    updatedAt: '2026-05-27T10:00:00.000Z',
    ...overrides,
    industryMainOrderLabel: overrides.industryMainOrderLabel ?? null,
    regionCode: overrides.regionCode ?? null,
    regionName: overrides.regionName ?? null,
    provinceCode: overrides.provinceCode ?? null,
    provinceName: overrides.provinceName ?? null,
    districtCode: overrides.districtCode ?? null,
    districtName: overrides.districtName ?? null,
    subdistrictCode: overrides.subdistrictCode ?? null,
    subdistrictName: overrides.subdistrictName ?? null,
    industrialEstateCode: overrides.industrialEstateCode ?? null,
    industrialEstateName: overrides.industrialEstateName ?? null,
    submissionSource: overrides.submissionSource ?? 'OPERATOR_FORM',
  };
}

function factorySummary(overrides: Partial<FactorySummaryDTO> = {}): FactorySummaryDTO {
  return {
    id: 1,
    eligibleFactoryId: 17,
    factoryId: 'factory-001',
    factoryName: 'บริษัท ทดสอบ จำกัด',
    newRegistrationNo: '3-106-33/50สบ',
    oldRegistrationNo: null,
    industryType: 'ผลิตเคมีภัณฑ์',
    industryMainOrder: '106',
    industrySubOrder: '33',
    businessActivity: 'ผลิตเคมีภัณฑ์',
    eia: 'มี',
    projectName: null,
    address: '99 หมู่ 1',
    latitude: '13.7563',
    longitude: '100.5018',
    province: 'สระบุรี',
    isEligible: true,
    eligibilityStatus: 'เข้าข่าย',
    ...overrides,
  };
}

function selectedEligibleFactory(
  overrides: Partial<SelectedEligibleFactoryDTO> = {},
): SelectedEligibleFactoryDTO {
  return {
    id: 7,
    monitoringPointFormId: 3,
    factoryId: '3-88(2)-5/49อบ',
    factoryName: 'โรงงานเข้าข่ายจากระบบเดิม จำกัด',
    factoryRegistrationNo: '3-88(2)-5/49อบ',
    factoryClass: '8802',
    factorySubclass: '0001',
    address: '88 หมู่ 2',
    provinceName: 'ชลบุรี',
    industrialEstateName: null,
    longitude: 100.7002,
    latitude: 13.5001,
    businessActivity: 'ผลิตพลังงานไฟฟ้า',
    operationStatus: 'ประกอบกิจการ',
    capitalAmount: null,
    machineryHorsepower: null,
    productionCapacity: '10 เมกะวัตต์',
    wastewaterDischargeInfo: null,
    boilerCount: null,
    boilerSizeEach: null,
    fuelUsed: null,
    hasEia: false,
    cemsConnectionStatusSummary: 'ยังไม่แล้วเสร็จ',
    wpmsConnectionStatusSummary: 'ยังไม่แล้วเสร็จ',
    measurementPoints: [],
    ...overrides,
  };
}

function mockActivePointsForRequests(requests: ConnectionRequestDTO[]): void {
  mockedRepository.getHomeMeasurementPointVisibility.mockImplementation(async (stationId) => {
    const point = requests
      .flatMap((request) => request.measurementPoints)
      .find((candidate) => (candidate.pointCode ?? candidate.pointName) === stationId);
    return point
      ? {
          factoryVisible: true,
          pointVisible: true,
          fullyExempt: false,
          parameters: point.parameters,
          measurementInstruments: point.measurementInstruments ?? null,
        }
      : null;
  });
  mockedRepository.listConnectedMeasurementPointsForFactories.mockResolvedValue(
    requests.flatMap((request) =>
      request.measurementPoints.map((point) =>
        currentFactoryMeasurementPoint({
          ...point,
          sourceRequestId: request.id,
          sourceMeasurementPointId: point.id,
          factoryId: request.factoryId,
          systemType: request.systemType,
          stationId: point.pointCode ?? point.pointName,
          pointCode: point.pointCode ?? null,
        }),
      ),
    ),
  );
}

function currentFactoryMeasurementPoint(
  overrides: Partial<CurrentFactoryMeasurementPointDTO> = {},
): CurrentFactoryMeasurementPointDTO {
  return {
    factoryId: 'factory-001',
    stationId: 'S0001',
    pointName: 'ปล่องระบาย A',
    pointCode: 'S0001',
    systemType: 'CEMS',
    parameters: ['NOx (ppm)'],
    monitoringPointStatus: null,
    documentsAndImages: [],
    data: [],
    ...overrides,
  };
}

function latestHourlyResult(
  stationId: string,
  data: Record<string, unknown>[],
): LatestHourlyParameterValuesResultDTO {
  return {
    data,
    meta: {
      stationId,
      interval: '60m',
      schemaName: 'ingest',
      tableName: `${stationId}_data_60m`,
      count: data.length,
      registeredParameters: ['NOx (ppm)'],
      returnedColumns: ['station_id', 'cdate', 'ctime'],
    },
  };
}

function deviceConnectionConfig(
  overrides: Partial<DeviceConnectionConfigDTO> = {},
): DeviceConnectionConfigDTO {
  return {
    id: 10,
    requestId: null,
    stationId: 'STACK-A',
    protocol: 'MODBUS_TCP',
    settings: { hostIp: '192.168.1.10', slaveId: 1, port: 502 },
    channels: [],
    statusManagement: null,
    createdBy: 42,
    createdAt: '2026-05-27T10:00:00.000Z',
    updatedAt: '2026-05-27T10:00:00.000Z',
    ...overrides,
  };
}

function factoryGeneral(overrides: Partial<FactoryGeneralDTO> = {}): FactoryGeneralDTO {
  return {
    ...factorySummary(),
    eligibleFactoryId: 9,
    juristicId: '0105556125804',
    juristicName: 'บริษัท ทดสอบ จำกัด',
    industrialEstateName: null,
    systemId: 12,
    systemDetail: 'ผลิตเคมีภัณฑ์',
    verifyStatus: 1,
    authorizeStart: '2026-01-01',
    authorizeEnd: '2026-12-31',
    operationStatus: 'ประกอบกิจการ',
    capitalAmount: 1000000,
    machineryHorsepower: 250,
    productionCapacity: '10 ตัน/วัน',
    wastewaterDischargeInfo: 'ระบายน้ำทิ้งหลังบำบัด',
    boilerCount: 1,
    boilerSizeEach: '10 ตันไอน้ำ/ชั่วโมง',
    fuelUsed: 'ก๊าซธรรมชาติ',
    hasEia: true,
    formDefaults: {
      factoryId: 'factory-001',
      factoryName: 'บริษัท ทดสอบ จำกัด',
      factoryRegistrationNo: '3-106-33/50สบ',
    },
    ...overrides,
  };
}
