import request from 'supertest';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { ForbiddenError } from '../../src/shared/errors/AppError';
import { signTestAccessToken as signAccessToken } from '../helpers/live-authorization-fixture';

jest.mock('../../src/modules/bod-cod-deviations/bod-cod-deviation-reports.service', () => ({
  bodCodDeviationReportsService: {
    listFactories: jest.fn(),
    listReports: jest.fn(),
    createReport: jest.fn(),
    resubmitReport: jest.fn(),
    cancelReport: jest.fn(),
    upsertResultNotice: jest.fn(),
    changeWorkflowStatus: jest.fn(),
    getReportById: jest.fn(),
  },
}));

const mockSaveBodCodAttachment = jest.fn<(...args: unknown[]) => Promise<unknown>>();

jest.mock('../../src/modules/bod-cod-deviations/bod-cod-deviation-attachments.service', () => ({
  MAX_BOD_COD_ATTACHMENT_FILE_SIZE_BYTES: 5 * 1024 * 1024,
  allowedBodCodAttachmentFileTypes: new Map([
    ['image/jpeg', new Set(['.jpg', '.jpeg'])],
    ['image/png', new Set(['.png'])],
    ['application/pdf', new Set(['.pdf'])],
  ]),
  createBodCodAttachmentStorage: jest.fn(() => ({
    save: mockSaveBodCodAttachment,
  })),
}));

import { createApp } from '../../src/app';
import { bodCodDeviationReportsService } from '../../src/modules/bod-cod-deviations/bod-cod-deviation-reports.service';
import type {
  CreateBodCodDeviationReportDTO,
  UpsertBodCodResultNoticeDTO,
} from '../../src/modules/bod-cod-deviations/bod-cod-deviation-reports.types';

const mockedService = jest.mocked(bodCodDeviationReportsService);
const expectedPublicBaseUrl = process.env.PUBLIC_BASE_URL ?? 'http://d-poms.diw.go.th';

describe('BOD/COD deviation report routes', () => {
  it('cancels using the explicit route and both access scopes', async () => {
    mockedService.cancelReport.mockResolvedValueOnce({
      id: 9,
      reportNo: 'E-02-0001/2569',
      reportSequenceNo: 1,
      statusCode: 'CANCELLED',
      approvalTrack: 'REGIONAL',
      currentStep: null,
      steps: [],
      allowedActions: [],
    });
    const response = await request(createApp())
      .post('/api/v1/bod-cod-deviation-reports/9/cancel')
      .set('Authorization', `Bearer ${operatorToken()}`);
    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({ statusCode: 'CANCELLED', reportSequenceNo: 1 });
    expect(mockedService.cancelReport).toHaveBeenCalledWith(9, {
      actorUserId: 42,
      scope: { scope: 'OWN_FACTORY' },
      editScope: { scope: 'OWN_FACTORY' },
      viewScope: { scope: 'OWN_FACTORY' },
      roles: ['factory_operator'],
      regionalAccess: undefined,
    });
  });

  it('rejects cancel bodies and invalid ids without calling the service', async () => {
    for (const [id, body] of [
      ['9', { action: 'CANCEL' }],
      ['0', {}],
    ] as const) {
      const response = await request(createApp())
        .post(`/api/v1/bod-cod-deviation-reports/${id}/cancel`)
        .set('Authorization', `Bearer ${operatorToken()}`)
        .send(body);
      expect(response.status).toBe(400);
    }
    expect(mockedService.cancelReport).not.toHaveBeenCalled();
  });

  it.each(['view', 'edit'])(
    'requires %s as well as the other cancellation permission',
    async (missing) => {
      const token = signAccessToken({
        sub: '42',
        userType: 'operator',
        roles: ['factory_operator'],
        scopes: { [`bod_cod_errors:${missing === 'view' ? 'edit' : 'view'}`]: 'OWN_FACTORY' },
      });
      const response = await request(createApp())
        .post('/api/v1/bod-cod-deviation-reports/9/cancel')
        .set('Authorization', `Bearer ${token}`);
      expect(response.status).toBe(403);
      expect(mockedService.cancelReport).not.toHaveBeenCalled();
    },
  );

  beforeEach(() => {
    jest.clearAllMocks();
    mockedService.listFactories.mockResolvedValue({
      data: [
        {
          id: 'FID-001',
          factoryId: 'FID-001',
          factoryName: 'บริษัท ทดสอบน้ำเสีย จำกัด',
          factoryRegistration: '10520000225172',
          newRegistrationNo: '10520000225172',
          oldRegistrationNo: '3-1-2/17ลป',
          province: 'ลำปาง',
          provinceName: 'ลำปาง',
          regionName: 'ภาคเหนือ',
          industrialEstateName: null,
          address: '99 หมู่ 1',
          eligibleFactoryId: 10,
          latestReportId: 5,
          latestReportNo: 'BODCOD-2569-0005',
          latestReportStatus: 'SUBMITTED',
          latestReportStatusLabel: 'รอพิจารณา',
          industryType: 'ผลิตอาหารและเครื่องดื่ม',
          monitoringPointCount: 1,
          measurementPoints: [
            {
              id: 9,
              stationId: 'P0001',
              code: 'P0001',
              name: 'จุดระบายน้ำทิ้ง A',
              type: 'WPMS',
              parameters: 'BOD, COD',
              parameterCodes: ['BOD', 'COD'],
              round1Status: 'รอพิจารณา',
              round2Status: 'ยังไม่ยื่น',
              pointCode: 'P0001',
              pointName: 'จุดระบายน้ำทิ้ง A',
              pointType: 'WASTEWATER',
              systemType: 'WPMS',
              reportSlots: [
                {
                  roundNo: 1,
                  year: 2569,
                  status: 'SUBMITTED',
                  statusLabel: 'รอพิจารณา',
                  reportId: 5,
                  reportNo: 'BODCOD-2569-0005',
                },
                {
                  roundNo: 2,
                  year: 2569,
                  status: 'NOT_SUBMITTED',
                  statusLabel: 'ยังไม่ยื่น',
                  reportId: null,
                  reportNo: null,
                },
              ],
            },
          ],
        },
      ],
      meta: { total: 1 },
    });
    mockedService.listReports.mockResolvedValue({
      data: [
        {
          id: 5,
          reportSequenceNo: 1,
          reportNo: 'BODCOD-2569-0005',
          reportRound: 'ครั้งที่ 2',
          reportRoundNo: 2,
          reportYear: 2569,
          year: 2569,
          selectedParameterCode: 'BOD',
          selectedParameterLabel: 'BOD (mg/l)',
          factoryId: 'FID-001',
          factoryName: 'บริษัท ทดสอบน้ำเสีย จำกัด',
          factoryRegistration: '10520000225172',
          factoryRegistrationNo: '10520000225172',
          monitoringPointId: 9,
          monitoringPointCode: 'P0001',
          monitoringPointName: 'จุดระบายน้ำทิ้ง A',
          province: 'ลำปาง',
          provinceName: 'ลำปาง',
          approvalTrack: 'REGIONAL',
          status: 'ส่งรายงานแล้ว',
          statusCode: 'SUBMITTED',
          statusLabel: 'ส่งรายงานแล้ว',
          submittedDate: '01/07/2569',
          reviewedDate: '-',
          submittedAt: '2026-07-01T10:00:00.000Z',
          createdAt: '2026-07-01T09:00:00.000Z',
          updatedAt: '2026-07-01T10:00:00.000Z',
          measurementCount: 1,
          statusHistory: [
            {
              id: 5,
              status: 'SUBMITTED',
              statusLabel: 'ส่งรายงานแล้ว',
              note: null,
              changedById: 42,
              changedBy: 'นาย บรรณณ์ ศิริวัฒน์',
              changedAt: '2026-07-01T10:00:00.000Z',
              changedDate: '01/07/2569',
            },
          ],
        },
      ],
      meta: { total: 1 },
    });
    mockedService.createReport.mockResolvedValue({
      id: 9,
      reportSequenceNo: 1,
      reportNo: 'E-04-0009/2569',
      statusCode: 'SUBMITTED',
      approvalTrack: 'REGIONAL',
      currentStep: {
        stepNo: 1,
        roleCode: 'INSPECTOR',
        roleLabel: 'เจ้าหน้าที่ศูนย์เฝ้าฯ 5 ศูนย์ (ตรวจสอบความถูกต้อง)',
        status: 'PENDING',
        isCurrent: true,
      },
      steps: [
        {
          stepNo: 1,
          roleCode: 'INSPECTOR',
          roleLabel: 'เจ้าหน้าที่ศูนย์เฝ้าฯ 5 ศูนย์ (ตรวจสอบความถูกต้อง)',
          status: 'PENDING',
          isCurrent: true,
        },
        {
          stepNo: 2,
          roleCode: 'RESULT_NOTICE',
          roleLabel: 'เจ้าหน้าที่ศูนย์เฝ้าฯ 5 ศูนย์ (บันทึก/แก้ไขแบบแจ้งผล)',
          status: 'WAITING',
          isCurrent: false,
        },
        {
          stepNo: 3,
          roleCode: 'APPROVER',
          roleLabel: 'ผอ.ศูนย์ (อนุมัติ)',
          status: 'WAITING',
          isCurrent: false,
        },
      ],
      allowedActions: ['CANCEL'],
    });
    mockedService.resubmitReport.mockResolvedValue({
      id: 9,
      reportSequenceNo: 1,
      reportNo: 'BODCOD-2569-0009',
      statusCode: 'REVISED_PENDING_REVIEW',
      approvalTrack: 'REGIONAL',
      currentStep: {
        id: 15,
        stepNo: 1,
        roleCode: 'INSPECTOR',
        roleLabel: 'เจ้าหน้าที่ศูนย์เฝ้าฯ 5 ศูนย์ (ตรวจสอบความถูกต้อง)',
        status: 'PENDING',
        isCurrent: true,
      },
      steps: [
        {
          id: 15,
          stepNo: 1,
          roleCode: 'INSPECTOR',
          roleLabel: 'เจ้าหน้าที่ศูนย์เฝ้าฯ 5 ศูนย์ (ตรวจสอบความถูกต้อง)',
          status: 'PENDING',
          isCurrent: true,
        },
        {
          id: 16,
          stepNo: 2,
          roleCode: 'RESULT_NOTICE',
          roleLabel: 'เจ้าหน้าที่ศูนย์เฝ้าฯ 5 ศูนย์ (บันทึก/แก้ไขแบบแจ้งผล)',
          status: 'WAITING',
          isCurrent: false,
        },
        {
          id: 17,
          stepNo: 3,
          roleCode: 'APPROVER',
          roleLabel: 'ผอ.ศูนย์ (อนุมัติ)',
          status: 'WAITING',
          isCurrent: false,
        },
      ],
      allowedActions: ['CANCEL'],
    });
    mockedService.upsertResultNotice.mockResolvedValue({
      id: 9,
      reportSequenceNo: 1,
      reportNo: 'BODCOD-2569-0009',
      statusCode: 'WAITING_RESULT_NOTICE',
      approvalTrack: 'REGIONAL',
      currentStep: {
        id: 16,
        stepNo: 2,
        roleCode: 'RESULT_NOTICE',
        roleLabel: 'เจ้าหน้าที่ศูนย์เฝ้าฯ 5 ศูนย์ (บันทึก/แก้ไขแบบแจ้งผล)',
        status: 'PENDING',
        isCurrent: true,
      },
      steps: [
        {
          id: 15,
          stepNo: 1,
          roleCode: 'INSPECTOR',
          roleLabel: 'เจ้าหน้าที่ศูนย์เฝ้าฯ 5 ศูนย์ (ตรวจสอบความถูกต้อง)',
          status: 'APPROVED',
          isCurrent: false,
        },
        {
          id: 16,
          stepNo: 2,
          roleCode: 'RESULT_NOTICE',
          roleLabel: 'เจ้าหน้าที่ศูนย์เฝ้าฯ 5 ศูนย์ (บันทึก/แก้ไขแบบแจ้งผล)',
          status: 'PENDING',
          isCurrent: true,
        },
        {
          id: 17,
          stepNo: 3,
          roleCode: 'APPROVER',
          roleLabel: 'ผอ.ศูนย์ (อนุมัติ)',
          status: 'WAITING',
          isCurrent: false,
        },
      ],
      allowedActions: ['APPROVE', 'REQUEST_REVISION', 'REJECT'],
      resultNotice: {
        id: 4,
        reportId: 9,
        ...resultNoticePayload(),
        updatedBy: 77,
        updatedAt: '2026-07-06T10:00:00.000Z',
      },
    });
    mockedService.changeWorkflowStatus.mockResolvedValue({
      id: 9,
      reportSequenceNo: 1,
      reportNo: 'BODCOD-2569-0009',
      statusCode: 'WAITING_RESULT_NOTICE',
      approvalTrack: 'REGIONAL',
      currentStep: {
        id: 16,
        stepNo: 2,
        roleCode: 'RESULT_NOTICE',
        roleLabel: 'เจ้าหน้าที่ศูนย์เฝ้าฯ 5 ศูนย์ (บันทึก/แก้ไขแบบแจ้งผล)',
        status: 'PENDING',
        isCurrent: true,
      },
      steps: [
        {
          id: 15,
          stepNo: 1,
          roleCode: 'INSPECTOR',
          roleLabel: 'เจ้าหน้าที่ศูนย์เฝ้าฯ 5 ศูนย์ (ตรวจสอบความถูกต้อง)',
          status: 'APPROVED',
          isCurrent: false,
        },
        {
          id: 16,
          stepNo: 2,
          roleCode: 'RESULT_NOTICE',
          roleLabel: 'เจ้าหน้าที่ศูนย์เฝ้าฯ 5 ศูนย์ (บันทึก/แก้ไขแบบแจ้งผล)',
          status: 'PENDING',
          isCurrent: true,
        },
        {
          id: 17,
          stepNo: 3,
          roleCode: 'APPROVER',
          roleLabel: 'ผอ.ศูนย์ (อนุมัติ)',
          status: 'WAITING',
          isCurrent: false,
        },
      ],
      allowedActions: ['APPROVE', 'REQUEST_REVISION', 'REJECT'],
    });
    mockedService.getReportById.mockResolvedValue({
      id: 9,
      reportSequenceNo: 1,
      reportNo: 'BODCOD-2569-0009',
      reportRound: 'ครั้งที่ 1',
      reportRoundNo: 1,
      reportYear: 2569,
      year: 2569,
      selectedParameterCode: 'BOD',
      selectedParameterLabel: 'BOD (mg/l)',
      factoryId: 'FID-001',
      factoryName: 'บริษัท ทดสอบน้ำเสีย จำกัด',
      factoryRegistration: '10520000225172',
      factoryRegistrationNo: '10520000225172',
      monitoringPointId: 9,
      monitoringPointCode: 'P0001',
      monitoringPointName: 'จุดระบายน้ำทิ้ง A',
      province: 'ลำปาง',
      provinceName: 'ลำปาง',
      approvalTrack: 'REGIONAL',
      status: 'รอพิจารณา',
      statusCode: 'SUBMITTED',
      statusLabel: 'รอพิจารณา',
      submittedDate: '01/07/2569',
      reviewedDate: '-',
      submittedAt: '2026-07-01T10:00:00.000Z',
      createdAt: '2026-07-01T09:00:00.000Z',
      updatedAt: '2026-07-01T10:00:00.000Z',
      businessActivity: 'ผลิตอาหารและเครื่องดื่ม',
      factoryAddress: '99 หมู่ 1',
      wastewaterFlowM3PerHour: 120.5,
      samplerName: 'นายเก็บ ตัวอย่าง',
      officerRegistrationNo: 'LAB-001',
      laboratoryName: 'ห้องปฏิบัติการกลาง',
      laboratoryRegistrationNo: 'LAB-REG-001',
      labReportNo: 'LAB-REPORT-001',
      analysisMethod: 'Standard Methods',
      deviceBrand: 'Brand A',
      deviceModel: 'Model B',
      deviceSerialNo: 'SN-001',
      reporterName: 'นายรายงาน ผล',
      reporterPosition: 'เจ้าหน้าที่สิ่งแวดล้อม',
      statusHistory: [
        {
          id: 9,
          status: 'SUBMITTED',
          statusLabel: 'รอพิจารณา',
          note: null,
          changedById: 42,
          changedBy: 'นาย บรรณณ์ ศิริวัฒน์',
          changedAt: '2026-07-01T10:00:00.000Z',
          changedDate: '01/07/2569',
        },
      ],
      measurements: [
        {
          id: 1,
          parameterCode: 'BOD',
          sampleDate: '2026-07-01',
          sampleTime: '09:30',
          deviceValueMgL: 12.5,
          deviceValueMgLText: '12.50',
          labValueMgL: 10,
          deviationValueMgL: 2.5,
          standardDeviationMgL: 3,
          isWithinStandard: true,
          sortOrder: 1,
        },
      ],
      attachments: [],
      regionName: 'ภาคเหนือ',
      resultNoticeContact: {
        name: 'ศูนย์วิจัยและเตือนภัยมลพิษโรงงานภาคเหนือ',
        phone: '02-430-6312',
        extension: '5401',
        email: 'nimc.poms@diw.mail.go.th',
      },
      resultNotice: null,
      currentStep: {
        stepNo: 1,
        roleCode: 'INSPECTOR',
        roleLabel: 'เจ้าหน้าที่ศูนย์เฝ้าฯ 5 ศูนย์ (ตรวจสอบความถูกต้อง)',
        status: 'PENDING',
        isCurrent: true,
      },
      steps: [
        {
          stepNo: 1,
          roleCode: 'INSPECTOR',
          roleLabel: 'เจ้าหน้าที่ศูนย์เฝ้าฯ 5 ศูนย์ (ตรวจสอบความถูกต้อง)',
          status: 'PENDING',
          isCurrent: true,
        },
        {
          stepNo: 2,
          roleCode: 'RESULT_NOTICE',
          roleLabel: 'เจ้าหน้าที่ศูนย์เฝ้าฯ 5 ศูนย์ (บันทึก/แก้ไขแบบแจ้งผล)',
          status: 'WAITING',
          isCurrent: false,
        },
        {
          stepNo: 3,
          roleCode: 'APPROVER',
          roleLabel: 'ผอ.ศูนย์ (อนุมัติ)',
          status: 'WAITING',
          isCurrent: false,
        },
      ],
      allowedActions: ['CANCEL'],
    });
    mockSaveBodCodAttachment.mockResolvedValue({
      originalFileName: 'lab-report.pdf',
      storedFileName: 'mock-lab-report.pdf',
      mimeType: 'application/pdf',
      fileSize: 1024,
      storagePath: 'bod-cod/deviation-attachments/2026/07/mock-lab-report.pdf',
      fileUrl:
        'http://localhost:3000/uploads/bod-cod/deviation-attachments/2026/07/mock-lab-report.pdf',
    });
  });

  it('uploads a BOD/COD attachment and returns stored file metadata', async () => {
    const app = createApp();

    const response = await request(app)
      .post('/api/v1/bod-cod-deviation-reports/attachments')
      .set('Authorization', `Bearer ${operatorToken()}`)
      .attach('file', Buffer.from('%PDF-1.4'), {
        filename: 'lab-report.pdf',
        contentType: 'application/pdf',
      });

    expect(response.status).toBe(201);
    expect(mockSaveBodCodAttachment).toHaveBeenCalledWith(
      expect.objectContaining({
        originalName: 'lab-report.pdf',
        mimeType: 'application/pdf',
        size: expect.any(Number),
      }),
    );
    expect(response.body).toEqual({
      success: true,
      data: {
        originalFileName: 'lab-report.pdf',
        storedFileName: 'mock-lab-report.pdf',
        mimeType: 'application/pdf',
        fileSize: 1024,
        storagePath: 'bod-cod/deviation-attachments/2026/07/mock-lab-report.pdf',
        fileUrl:
          'http://localhost:3000/uploads/bod-cod/deviation-attachments/2026/07/mock-lab-report.pdf',
      },
    });
  });

  it('lists operator factories for the factory table with own-factory scope', async () => {
    const app = createApp();

    const response = await request(app)
      .get('/api/v1/bod-cod-deviation-reports/factories')
      .set('Authorization', `Bearer ${operatorToken()}`);

    expect(response.status).toBe(200);
    expect(mockedService.listFactories).toHaveBeenCalledWith(
      42,
      { scope: 'OWN_FACTORY' },
      undefined,
    );
    expect(response.body).toEqual({
      success: true,
      data: expect.any(Array),
      meta: { total: 1 },
    });
    expect(response.body.data[0]).toMatchObject({
      factoryId: 'FID-001',
      factoryName: 'บริษัท ทดสอบน้ำเสีย จำกัด',
      newRegistrationNo: '10520000225172',
      oldRegistrationNo: '3-1-2/17ลป',
      province: 'ลำปาง',
      monitoringPointCount: 1,
      measurementPoints: expect.arrayContaining([
        expect.objectContaining({
          code: 'P0001',
          name: 'จุดระบายน้ำทิ้ง A',
          type: 'WPMS',
          parameters: 'BOD, COD',
          round1Status: 'รอพิจารณา',
          round2Status: 'ยังไม่ยื่น',
          reportSlots: expect.arrayContaining([
            expect.objectContaining({ roundNo: 1, statusLabel: 'รอพิจารณา' }),
            expect.objectContaining({ roundNo: 2, statusLabel: 'ยังไม่ยื่น' }),
          ]),
        }),
      ]),
      latestReportStatusLabel: 'รอพิจารณา',
    });
  });

  it('lists report requests for officers using the BOD/COD menu permission scope', async () => {
    const app = createApp();

    const response = await request(app)
      .get('/api/v1/bod-cod-deviation-reports?status=SUBMITTED&parameterCode=BOD')
      .set('Authorization', `Bearer ${officerToken()}`);

    expect(response.status).toBe(200);
    expect(mockedService.listReports).toHaveBeenCalledWith(
      { status: 'SUBMITTED', parameterCode: 'BOD' },
      77,
      { scope: 'ALL' },
      { regions: ['ภาคเหนือ'] },
    );
    expect(response.body.data[0]).toMatchObject({
      reportNo: 'BODCOD-2569-0005',
      factoryRegistration: '10520000225172',
      province: 'ลำปาง',
      reportRound: 'ครั้งที่ 2',
      year: 2569,
      selectedParameterLabel: 'BOD (mg/l)',
      status: 'ส่งรายงานแล้ว',
      statusCode: 'SUBMITTED',
      submittedDate: '01/07/2569',
      reviewedDate: '-',
      statusHistory: [
        expect.objectContaining({
          status: 'SUBMITTED',
          changedById: 42,
        }),
      ],
    });
  });

  it('rejects users without the BOD/COD report menu permission', async () => {
    const app = createApp();

    const response = await request(app)
      .get('/api/v1/bod-cod-deviation-reports')
      .set('Authorization', `Bearer ${tokenWithoutBodCodPermission()}`);

    expect(response.status).toBe(403);
    expect(mockedService.listReports).not.toHaveBeenCalled();
  });

  it('rejects the removed UNDER_REVIEW status filter for BOD/COD reports', async () => {
    const app = createApp();

    const response = await request(app)
      .get('/api/v1/bod-cod-deviation-reports?status=UNDER_REVIEW')
      .set('Authorization', `Bearer ${operatorToken()}`);

    expect(response.status).toBe(400);
    expect(mockedService.listReports).not.toHaveBeenCalled();
  });

  it('creates a submitted BOD/COD deviation form and initializes workflow steps', async () => {
    const app = createApp();

    const response = await request(app)
      .post('/api/v1/bod-cod-deviation-reports')
      .set('Authorization', `Bearer ${operatorToken()}`)
      .send(createReportPayload());

    expect(response.status).toBe(201);
    expect(response.headers.location).toBe('/api/v1/bod-cod-deviation-reports/9');
    expect(mockedService.createReport).toHaveBeenCalledWith(createReportPayload(), {
      actorUserId: 42,
      scope: { scope: 'OWN_FACTORY' },
      editScope: { scope: 'OWN_FACTORY' },
      viewScope: { scope: 'OWN_FACTORY' },
      roles: ['factory_operator'],
      regionalAccess: undefined,
    });
    expect(response.body).toEqual({
      success: true,
      data: expect.objectContaining({
        id: 9,
        reportSequenceNo: 1,
        reportNo: 'E-04-0009/2569',
        statusCode: 'SUBMITTED',
        approvalTrack: 'REGIONAL',
        currentStep: expect.objectContaining({
          stepNo: 1,
          roleCode: 'INSPECTOR',
        }),
        allowedActions: ['CANCEL'],
      }),
    });
  });

  it('retains trailing zeros present in a raw JSON device number on create and resubmission', async () => {
    const app = createApp();
    const body = JSON.stringify(createReportPayload()).replace(
      '"deviceValueMgL":12.5',
      '"deviceValueMgL":4.00',
    );
    const reports = '/api/v1/bod-cod-deviation-reports';
    for (const operation of [
      request(app).post(reports),
      request(app).put(`${reports}/9/resubmission`),
    ]) {
      const response = await operation
        .set('Authorization', `Bearer ${operatorToken()}`)
        .type('json')
        .send(body);
      expect(response.status).toBeLessThan(300);
    }
    const expected = { deviceValueMgL: 4, deviceValueMgLText: '4.00', labValueMgL: 10 };
    expect(mockedService.createReport.mock.calls[0][0].measurements[0]).toMatchObject(expected);
    expect(mockedService.resubmitReport.mock.calls[0][1].measurements[0]).toMatchObject(expected);
  });

  it.each([
    { deviceValueMgL: null },
    { deviceValueMgL: '' },
    { deviceValueMgL: '  ' },
    { deviceValueMgL: '4x' },
    { deviceValueMgL: '4.1234' },
    { deviceValueMgL: '1000000000.0' },
    { deviceValueMgL: '4.' + '0'.repeat(31) },
    { deviceValueMgL: 4, deviceValueMgLText: '5.0' },
  ])('rejects invalid or inconsistent machine readings %j', async (reading) => {
    const payload = createReportPayload();
    const response = await request(createApp())
      .post('/api/v1/bod-cod-deviation-reports')
      .set('Authorization', `Bearer ${operatorToken()}`)
      .send({ ...payload, measurements: [{ ...payload.measurements[0], ...reading }] })
      .expect(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(mockedService.createReport).not.toHaveBeenCalled();
  });

  it('gets a saved BOD/COD deviation form by id with workflow steps', async () => {
    const app = createApp();

    const response = await request(app)
      .get('/api/v1/bod-cod-deviation-reports/9')
      .set('Authorization', `Bearer ${operatorToken()}`);

    expect(response.status).toBe(200);
    expect(mockedService.getReportById).toHaveBeenCalledWith(9, {
      actorUserId: 42,
      scope: { scope: 'OWN_FACTORY' },
      editScope: { scope: 'OWN_FACTORY' },
      approveScope: undefined,
      regionalAccess: undefined,
      publicBaseUrl: expectedPublicBaseUrl,
      publicPath: '/uploads',
      roles: ['factory_operator'],
    });
    expect(response.body.data).toMatchObject({
      id: 9,
      reportSequenceNo: 1,
      reportNo: 'BODCOD-2569-0009',
      selectedParameterLabel: 'BOD (mg/l)',
      measurements: [
        expect.objectContaining({
          parameterCode: 'BOD',
          deviationValueMgL: 2.5,
          isWithinStandard: true,
        }),
      ],
      currentStep: expect.objectContaining({
        stepNo: 1,
        roleCode: 'INSPECTOR',
      }),
      allowedActions: ['CANCEL'],
      statusHistory: [
        expect.objectContaining({
          status: 'SUBMITTED',
          changedById: 42,
        }),
      ],
    });
  });

  it('resubmits a returned BOD/COD deviation form with full replacement payload', async () => {
    const app = createApp();
    const payload = {
      ...createReportPayload(),
      revisionNote: 'แก้ไขผลตรวจวัดตามข้อสังเกตของเจ้าหน้าที่',
    };

    const response = await request(app)
      .put('/api/v1/bod-cod-deviation-reports/9/resubmission')
      .set('Authorization', `Bearer ${operatorToken()}`)
      .send(payload);

    expect(response.status).toBe(200);
    expect(mockedService.resubmitReport).toHaveBeenCalledWith(9, payload, {
      actorUserId: 42,
      actorUserType: 'operator',
      scope: { scope: 'OWN_FACTORY' },
      editScope: { scope: 'OWN_FACTORY' },
      viewScope: { scope: 'OWN_FACTORY' },
      roles: ['factory_operator'],
      regionalAccess: undefined,
    });
    expect(response.body.data).toMatchObject({
      id: 9,
      statusCode: 'REVISED_PENDING_REVIEW',
      currentStep: {
        stepNo: 1,
        status: 'PENDING',
        isCurrent: true,
      },
      allowedActions: ['CANCEL'],
    });
  });

  it('uses the own-factory view data scope when resubmitting with a binary edit grant', async () => {
    mockedService.resubmitReport.mockImplementationOnce(async (_id, _payload, access) => {
      if (typeof access.scope !== 'object' || access.scope?.scope !== 'OWN_FACTORY') {
        throw new ForbiddenError('Only own-factory operators can resubmit BOD/COD reports');
      }
      return {
        id: 9,
        reportSequenceNo: 1,
        reportNo: 'BODCOD-2569-0009',
        statusCode: 'REVISED_PENDING_REVIEW',
        approvalTrack: 'REGIONAL',
        currentStep: {
          id: 15,
          stepNo: 1,
          roleCode: 'INSPECTOR',
          roleLabel: 'เจ้าหน้าที่ศูนย์เฝ้าฯ 5 ศูนย์ (ตรวจสอบความถูกต้อง)',
          status: 'PENDING',
          isCurrent: true,
        },
        steps: [],
        allowedActions: ['CANCEL'],
      };
    });
    const app = createApp();
    const payload = {
      ...createReportPayload(),
      revisionNote: 'แก้ไขผลตรวจวัดตามข้อสังเกตของเจ้าหน้าที่',
    };

    const response = await request(app)
      .put('/api/v1/bod-cod-deviation-reports/9/resubmission')
      .set('Authorization', `Bearer ${operatorBinaryEditToken()}`)
      .send(payload);

    expect(response.status).toBe(200);
    expect(mockedService.resubmitReport).toHaveBeenCalledWith(9, payload, {
      actorUserId: 42,
      actorUserType: 'operator',
      scope: { scope: 'OWN_FACTORY' },
      editScope: { scope: 'OWN_FACTORY' },
      viewScope: { scope: 'OWN_FACTORY' },
      roles: ['factory_operator'],
      regionalAccess: undefined,
    });
  });

  it('lets officers apply BOD/COD workflow actions', async () => {
    const app = createApp();

    const response = await request(app)
      .post('/api/v1/bod-cod-deviation-reports/9/workflow-actions')
      .set('Authorization', `Bearer ${officerToken()}`)
      .send({
        action: 'APPROVE',
        officerNote: 'ข้อมูลถูกต้อง ส่งต่อผู้อนุมัติ',
      });

    expect(response.status).toBe(200);
    expect(mockedService.changeWorkflowStatus).toHaveBeenCalledWith(
      9,
      {
        action: 'APPROVE',
        officerNote: 'ข้อมูลถูกต้อง ส่งต่อผู้อนุมัติ',
      },
      {
        actorUserId: 77,
        scope: { scope: 'ALL' },
        approveScope: { scope: 'ALL' },
        viewScope: { scope: 'ALL' },
        regionalAccess: { regions: ['ภาคเหนือ'] },
        roles: ['monitoring_kpm'],
      },
    );
    expect(response.body.data).toMatchObject({
      id: 9,
      statusCode: 'WAITING_RESULT_NOTICE',
      currentStep: {
        stepNo: 2,
        roleCode: 'RESULT_NOTICE',
        status: 'PENDING',
      },
      allowedActions: ['APPROVE', 'REQUEST_REVISION', 'REJECT'],
    });
  });

  it('lets officers save the BOD/COD result notice form at the result-notice step', async () => {
    const app = createApp();
    const payload = resultNoticePayload();

    const response = await request(app)
      .put('/api/v1/bod-cod-deviation-reports/9/result-notice')
      .set('Authorization', `Bearer ${officerToken()}`)
      .send(payload);

    expect(response.status).toBe(200);
    expect(mockedService.upsertResultNotice).toHaveBeenCalledWith(9, payload, {
      actorUserId: 77,
      scope: { scope: 'ALL' },
      approveScope: { scope: 'ALL' },
      viewScope: { scope: 'ALL' },
      regionalAccess: { regions: ['ภาคเหนือ'] },
      roles: ['monitoring_kpm'],
    });
    expect(response.body.data).toMatchObject({
      id: 9,
      statusCode: 'WAITING_RESULT_NOTICE',
      currentStep: {
        stepNo: 2,
        roleCode: 'RESULT_NOTICE',
        status: 'PENDING',
      },
      resultNotice: {
        reportCorrectness: 'ถูกต้องครบถ้วน',
        checkedParameters: ['BOD', 'COD'],
        reviewResult: 'เห็นควรแจ้งผลการตรวจสอบ',
        comment: 'ตรวจสอบแล้วข้อมูลครบถ้วน',
        inspectorName: 'นางเจ้าหน้าที่ ตรวจสอบ',
        inspectorPosition: 'นักวิชาการสิ่งแวดล้อมชำนาญการ',
      },
    });
  });

  it('lets officers create the BOD/COD result notice form with POST as an upsert alias', async () => {
    const app = createApp();
    const payload = resultNoticePayload();

    const response = await request(app)
      .post('/api/v1/bod-cod-deviation-reports/9/result-notice')
      .set('Authorization', `Bearer ${officerToken()}`)
      .send(payload);

    expect(response.status).toBe(200);
    expect(mockedService.upsertResultNotice).toHaveBeenCalledWith(9, payload, {
      actorUserId: 77,
      scope: { scope: 'ALL' },
      approveScope: { scope: 'ALL' },
      viewScope: { scope: 'ALL' },
      regionalAccess: { regions: ['ภาคเหนือ'] },
      roles: ['monitoring_kpm'],
    });
    expect(response.body.data.resultNotice).toMatchObject({
      reportCorrectness: 'ถูกต้องครบถ้วน',
      checkedParameters: ['BOD', 'COD'],
      reviewResult: 'เห็นควรแจ้งผลการตรวจสอบ',
    });
  });

  it.each(['post', 'put'] as const)(
    'lets monitoring_5_centers save a result notice with %s',
    async (method) => {
      const token = signAccessToken({
        sub: '77',
        userType: 'officer',
        roles: ['monitoring_5_centers'],
        scopes: { 'bod_cod_errors:view': 'IN_REGION', 'bod_cod_errors:approve': 'IN_REGION' },
        regionalAccess: { regions: ['ภาคเหนือ'] },
      });
      const payload: UpsertBodCodResultNoticeDTO = {
        ...resultNoticePayload(),
        checkedParameters: ['COD'],
        comment: 'ทดสอบแบบแจ้งผล',
        inspectorName: '',
        inspectorPosition: '',
      };
      const response = await request(createApp())
        [method]('/api/v1/bod-cod-deviation-reports/13/result-notice')
        .set('Authorization', `Bearer ${token}`)
        .send(payload);
      expect(response.status).toBe(200);
      expect(mockedService.upsertResultNotice).toHaveBeenCalledWith(13, payload, {
        actorUserId: 77,
        scope: { scope: 'IN_REGION' },
        approveScope: { scope: 'IN_REGION' },
        viewScope: { scope: 'IN_REGION' },
        regionalAccess: { regions: ['ภาคเหนือ'] },
        roles: ['monitoring_5_centers'],
      });
    },
  );
  it('lets officers save the BOD/COD result notice form when inspector signature fields are blank', async () => {
    const app = createApp();
    const payload: UpsertBodCodResultNoticeDTO = {
      ...resultNoticePayload(),
      checkedParameters: ['COD'],
      comment: 'ถูกต้อง',
      inspectorName: '',
      inspectorPosition: '',
    };

    const response = await request(app)
      .post('/api/v1/bod-cod-deviation-reports/9/result-notice')
      .set('Authorization', `Bearer ${officerToken()}`)
      .send(payload);

    expect(response.status).toBe(200);
    expect(mockedService.upsertResultNotice).toHaveBeenCalledWith(9, payload, {
      actorUserId: 77,
      scope: { scope: 'ALL' },
      approveScope: { scope: 'ALL' },
      viewScope: { scope: 'ALL' },
      regionalAccess: { regions: ['ภาคเหนือ'] },
      roles: ['monitoring_kpm'],
    });
  });

  it('preserves bare province scope details on BOD/COD reads so downstream fail-closed filters can run', async () => {
    const app = createApp();

    const response = await request(app)
      .get('/api/v1/bod-cod-deviation-reports/9')
      .set('Authorization', `Bearer ${provinceScopedBodViewerWithoutProvince()}`);

    expect(response.status).toBe(200);
    expect(mockedService.getReportById).toHaveBeenCalledWith(9, {
      actorUserId: 77,
      scope: { scope: 'IN_PROVINCE' },
      regionalAccess: undefined,
      publicBaseUrl: expectedPublicBaseUrl,
      publicPath: '/uploads',
      roles: ['provincial_industry'],
    });
  });

  it('passes both scopes and regionalAccess for admin creation', async () => {
    const app = createApp();

    const response = await request(app)
      .post('/api/v1/bod-cod-deviation-reports')
      .set('Authorization', `Bearer ${regionalBodEditorTokenWithoutExplicitRegion()}`)
      .send(createReportPayload());

    expect(response.status).toBe(201);
    expect(mockedService.createReport).toHaveBeenCalledWith(createReportPayload(), {
      actorUserId: 77,
      scope: { scope: 'IN_REGION' },
      editScope: { scope: 'IN_REGION' },
      viewScope: { scope: 'IN_REGION' },
      roles: ['admin'],
      regionalAccess: { regions: ['ภาคเหนือ'] },
    });
  });

  it('preserves explicit IN_REGION approval scope details over broader profile regions', async () => {
    const app = createApp();

    const response = await request(app)
      .post('/api/v1/bod-cod-deviation-reports/9/workflow-actions')
      .set('Authorization', `Bearer ${regionalBodApproverTokenWithExplicitRegion()}`)
      .send({
        action: 'APPROVE',
        officerNote: 'ข้อมูลถูกต้อง ส่งต่อผู้อนุมัติ',
      });

    expect(response.status).toBe(200);
    expect(mockedService.changeWorkflowStatus).toHaveBeenCalledWith(
      9,
      {
        action: 'APPROVE',
        officerNote: 'ข้อมูลถูกต้อง ส่งต่อผู้อนุมัติ',
      },
      {
        actorUserId: 77,
        scope: { scope: 'IN_REGION', region: 'ภาคตะวันออกเฉียงเหนือ' },
        approveScope: { scope: 'IN_REGION', region: 'ภาคตะวันออกเฉียงเหนือ' },
        viewScope: { scope: 'IN_REGION', region: 'ภาคตะวันออกเฉียงเหนือ' },
        regionalAccess: { regions: ['ภาคเหนือ'] },
        roles: ['monitoring_5_centers'],
      },
    );
  });

  it('rejects invalid BOD/COD result notice payloads before calling service', async () => {
    const app = createApp();
    const { inspectorName: _inspectorName, ...payload } = resultNoticePayload();

    const response = await request(app)
      .put('/api/v1/bod-cod-deviation-reports/9/result-notice')
      .set('Authorization', `Bearer ${officerToken()}`)
      .send(payload);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(mockedService.upsertResultNotice).not.toHaveBeenCalled();
  });

  it('rejects operators from saving the BOD/COD result notice form', async () => {
    const app = createApp();

    const response = await request(app)
      .put('/api/v1/bod-cod-deviation-reports/9/result-notice')
      .set('Authorization', `Bearer ${operatorToken()}`)
      .send(resultNoticePayload());

    expect(response.status).toBe(403);
    expect(mockedService.upsertResultNotice).not.toHaveBeenCalled();
  });

  it('rejects removed START_REVIEW workflow action before calling service', async () => {
    const app = createApp();

    const response = await request(app)
      .post('/api/v1/bod-cod-deviation-reports/9/workflow-actions')
      .set('Authorization', `Bearer ${officerToken()}`)
      .send({
        action: 'START_REVIEW',
        officerNote: 'รับเรื่องเข้าพิจารณา',
      });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(mockedService.changeWorkflowStatus).not.toHaveBeenCalled();
  });

  it('requires a revision reason when officers return BOD/COD reports for correction', async () => {
    const app = createApp();

    const response = await request(app)
      .post('/api/v1/bod-cod-deviation-reports/9/workflow-actions')
      .set('Authorization', `Bearer ${officerToken()}`)
      .send({
        action: 'REQUEST_REVISION',
      });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(mockedService.changeWorkflowStatus).not.toHaveBeenCalled();
  });

  it('rejects operators from BOD/COD officer workflow actions', async () => {
    const app = createApp();

    const response = await request(app)
      .post('/api/v1/bod-cod-deviation-reports/9/workflow-actions')
      .set('Authorization', `Bearer ${operatorToken()}`)
      .send({
        action: 'APPROVE',
        officerNote: 'ข้อมูลถูกต้อง',
      });

    expect(response.status).toBe(403);
    expect(mockedService.changeWorkflowStatus).not.toHaveBeenCalled();
  });
});

function operatorToken(): string {
  return signAccessToken({
    sub: '42',
    userType: 'operator',
    roles: ['factory_operator'],
    scopes: {
      'bod_cod_errors:view': 'OWN_FACTORY',
      'bod_cod_errors:edit': 'OWN_FACTORY',
    },
  });
}

function operatorBinaryEditToken(): string {
  return signAccessToken({
    sub: '42',
    userType: 'operator',
    roles: ['factory_operator'],
    scopes: {
      'bod_cod_errors:view': 'OWN_FACTORY',
      'bod_cod_errors:edit': null,
    },
  });
}

function officerToken(): string {
  return signAccessToken({
    sub: '77',
    userType: 'officer',
    roles: ['monitoring_kpm'],
    scopes: {
      'bod_cod_errors:view': 'ALL',
      'bod_cod_errors:approve': 'ALL',
    },
    regionalAccess: { regions: ['ภาคเหนือ'] },
  });
}

function provinceScopedBodViewerWithoutProvince(): string {
  return signAccessToken({
    sub: '77',
    userType: 'officer',
    roles: ['provincial_industry'],
    scopes: {
      'bod_cod_errors:view': 'IN_PROVINCE',
    },
    scopeDetails: {
      'bod_cod_errors:view': { scope: 'IN_PROVINCE' },
    },
  });
}

function regionalBodApproverTokenWithExplicitRegion(): string {
  return signAccessToken({
    sub: '77',
    userType: 'officer',
    roles: ['monitoring_5_centers'],
    scopes: {
      'bod_cod_errors:view': 'IN_REGION',
      'bod_cod_errors:approve': 'IN_REGION',
    },
    scopeDetails: {
      'bod_cod_errors:view': { scope: 'IN_REGION', region: 'ภาคตะวันออกเฉียงเหนือ' },
      'bod_cod_errors:approve': { scope: 'IN_REGION', region: 'ภาคตะวันออกเฉียงเหนือ' },
    },
    regionalAccess: { regions: ['ภาคเหนือ'] },
  });
}

function regionalBodEditorTokenWithoutExplicitRegion(): string {
  return signAccessToken({
    sub: '77',
    userType: 'officer',
    roles: ['admin'],
    scopes: {
      'bod_cod_errors:edit': 'IN_REGION',
      'bod_cod_errors:view': 'IN_REGION',
    },
    scopeDetails: {
      'bod_cod_errors:edit': { scope: 'IN_REGION' },
      'bod_cod_errors:view': { scope: 'IN_REGION' },
    },
    regionalAccess: { regions: ['ภาคเหนือ'] },
  });
}

function tokenWithoutBodCodPermission(): string {
  return signAccessToken({
    sub: '7',
    userType: 'officer',
    roles: ['public_user'],
    scopes: {
      'factories:view': 'ALL',
    },
  });
}

function createReportPayload(): CreateBodCodDeviationReportDTO {
  return {
    reportRoundNo: 1,
    reportYear: 2569,
    factoryId: 'FID-001',
    factoryName: 'บริษัท ทดสอบน้ำเสีย จำกัด',
    factoryRegistrationNo: '10520000225172',
    businessActivity: 'ผลิตอาหารและเครื่องดื่ม',
    factoryAddress: '99 หมู่ 1',
    provinceName: 'ลำปาง',
    connectedMeasurementPointId: 9,
    pointCode: 'P0001',
    pointName: 'จุดระบายน้ำทิ้ง A',
    wastewaterFlowM3PerHour: 120.5,
    samplerName: 'นายเก็บ ตัวอย่าง',
    officerRegistrationNo: 'LAB-001',
    laboratoryName: 'ห้องปฏิบัติการกลาง',
    laboratoryRegistrationNo: 'LAB-REG-001',
    labReportNo: 'LAB-REPORT-001',
    analysisMethod: 'Standard Methods',
    deviceBrand: 'Brand A',
    deviceModel: 'Model B',
    deviceSerialNo: 'SN-001',
    selectedParameterCode: 'BOD',
    reporterName: 'นายรายงาน ผล',
    reporterPosition: 'เจ้าหน้าที่สิ่งแวดล้อม',
    measurements: [
      {
        sampleDate: '2026-07-01',
        sampleTime: '09:30',
        deviceValueMgL: 12.5,
        labValueMgL: 10,
        standardDeviationMgL: 3,
      },
    ],
    attachments: [
      {
        attachmentType: 'LAB_REPORT',
        originalFileName: 'lab-report.pdf',
        storedFileName: 'lab-report-uuid.pdf',
        mimeType: 'application/pdf',
        fileSize: 12000,
        storagePath: 'uploads/bod-cod/lab-report-uuid.pdf',
      },
    ],
  };
}

function resultNoticePayload(): UpsertBodCodResultNoticeDTO {
  return {
    reportCorrectness: 'ถูกต้องครบถ้วน',
    checkedParameters: ['BOD', 'COD'],
    reviewResult: 'เห็นควรแจ้งผลการตรวจสอบ',
    comment: 'ตรวจสอบแล้วข้อมูลครบถ้วน',
    inspectorName: 'นางเจ้าหน้าที่ ตรวจสอบ',
    inspectorPosition: 'นักวิชาการสิ่งแวดล้อมชำนาญการ',
  };
}
