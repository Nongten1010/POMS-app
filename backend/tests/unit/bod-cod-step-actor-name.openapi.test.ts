import { describe, expect, it } from '@jest/globals';
import { pomsOpenApiDocument } from '../../src/modules/api-docs/poms.openapi';

describe('BOD/COD step actor name contract', () => {
  const document = JSON.parse(JSON.stringify(pomsOpenApiDocument));
  const schemas = document.components.schemas;
  const detail = document.paths['/bod-cod-deviation-reports/{id}'].get;

  it('documents actorName on the workflow steps returned by the detail endpoint', () => {
    expect(detail.responses['200'].content['application/json'].schema).toEqual({
      $ref: '#/components/schemas/BodCodReportResponse',
    });
    expect(schemas.BodCodReportResponse.properties.data).toEqual({
      $ref: '#/components/schemas/BodCodReportData',
    });
    expect(schemas.BodCodReportData.properties.steps.items).toEqual({
      $ref: '#/components/schemas/BodCodWorkflowStep',
    });
    expect(schemas.BodCodWorkflowStep.required).toContain('actorName');
    expect(schemas.BodCodWorkflowStep.properties.actorName).toMatchObject({
      type: 'string',
      nullable: true,
      example: 'นาย สมชาย ใจดี',
    });
  });

  it('distinguishes the signature line from the full name on a completed notice step', () => {
    expect(schemas.BodCodWorkflowStep).toMatchObject({
      required: expect.arrayContaining(['signatureName', 'signaturePosition']),
      properties: {
        signatureName: { type: 'string', nullable: true },
        signaturePosition: { type: 'string', nullable: true },
      },
      example: {
        roleCode: 'RESULT_NOTICE',
        status: 'APPROVED',
        isCurrent: false,
        actorName: 'นาย สมชาย ใจดี',
        signatureName: 'สมชาย ใจดี',
        signaturePosition: 'วิศวกรปฏิบัติการ',
      },
    });
    expect(schemas.BodCodResultNoticeRequest.properties).not.toHaveProperty('signatureName');
    expect(schemas.BodCodResultNoticeRequest.properties).not.toHaveProperty('signaturePosition');
  });

  it('documents the regional contact on the report detail without accepting it as input', () => {
    expect(detail.responses['200'].description).toContain('resultNoticeContact');
    expect(schemas.BodCodReportData.properties.regionName).toMatchObject({
      type: 'string',
      nullable: true,
      example: 'ภาคตะวันออก',
    });
    expect(schemas.BodCodReportData.properties.resultNoticeContact).toMatchObject({
      type: 'object',
      nullable: true,
      required: expect.arrayContaining(['name', 'phone', 'extension', 'email']),
      properties: {
        name: { type: 'string', example: 'ศูนย์วิจัยและเตือนภัยมลพิษโรงงานภาคตะวันออก' },
        phone: { type: 'string', example: '02-430-6312' },
        extension: { type: 'string', example: '5002' },
        email: { type: 'string', example: 'eimc_eirw@diw.mail.go.th' },
      },
    });
    expect(schemas.BodCodResultNoticeRequest.properties).not.toHaveProperty('resultNoticeContact');
    expect(schemas.BodCodResultNoticeRequest.properties).not.toHaveProperty('regionName');
  });
});
