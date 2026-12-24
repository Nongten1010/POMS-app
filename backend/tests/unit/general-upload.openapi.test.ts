import { describe, expect, it } from '@jest/globals';
import { pomsOpenApiDocument } from '../../src/modules/api-docs/poms.openapi';

type ObjectSchema = {
  properties: Record<string, ObjectSchema>;
  enum?: string[];
  description?: string;
  'x-max-size-bytes'?: number;
};
const document = pomsOpenApiDocument as {
  components: { schemas: Record<string, ObjectSchema> };
  paths: Record<
    string,
    Record<string, { requestBody?: unknown; description?: string; responses?: unknown }>
  >;
};

describe('general upload runtime contract', () => {
  it('removes old MIME enums without changing the POMS factory upload limit', () => {
    const schemas = document.components.schemas;
    expect(schemas.PomsFactoryUploadedDocumentImage.properties.fileType.enum).toBeUndefined();
    expect(schemas.LawFile.properties.mimeType.enum).toBeUndefined();
    expect(
      schemas.KwpAttachmentUploadResponse.properties.data.properties.mimeType.enum,
    ).toBeUndefined();
    expect(schemas.PomsFactoryDocumentImageUploadRequest.properties.file['x-max-size-bytes']).toBe(
      5242880,
    );
  });

  it.each([
    ['/cems-wpms-requests/document-images', 'post'],
    ['/poms-factories/document-images', 'post'],
    ['/monitoring-point-forms/attachments', 'post'],
    ['/bod-cod-deviation-reports/attachments', 'post'],
    ['/kwp-form-submissions/attachments', 'post'],
    ['/laws', 'post'],
    ['/laws/{id}', 'put'],
    ['/faqs', 'post'],
    ['/faqs/{id}', 'put'],
  ])('documents risk filtering and the absence of antivirus for %s %s', (endpoint, method) => {
    const operation = document.paths[endpoint][method];
    const schemas = JSON.stringify(document.components.schemas);
    expect(operation.requestBody).toBeDefined();
    expect(operation.description).toContain('ยังไม่มี antivirus');
    expect(operation.description).toContain('BLOCKED_FILE_TYPE');
    expect(document.components.schemas.UploadBlockDetails.properties.blockedSource.enum).toEqual([
      'fileName',
      'mimeType',
      'archiveEntry',
    ]);
    const field = endpoint.startsWith('/faqs')
      ? 'files'
      : endpoint.startsWith('/laws')
        ? 'file'
        : undefined;
    expect(operation.responses).toMatchObject({
      '400': {
        content: {
          'application/json': {
            examples: {
              blockedFileType: {
                value: {
                  success: false,
                  error: {
                    code: field ? 'VALIDATION_ERROR' : 'BAD_REQUEST',
                    details: {
                      fileName: 'โรงงาน.com.png',
                      reasonCode: 'BLOCKED_FILE_TYPE',
                      blockedToken: '.com',
                      blockedSource: 'fileName',
                      ...(field ? { [field]: expect.stringContaining('.com') } : {}),
                    },
                  },
                },
              },
            },
          },
        },
      },
    });
    expect(operation.description).toContain('PDF ตรวจโครงสร้างออบเจ็กต์');
    expect(operation.description).toContain('PDF active content or embedded files are not allowed');
    expect(operation.description).toContain('Invalid, encrypted or unsupported PDF file');
    expect(operation.description).toContain('details.files');
    expect(operation.description).toContain('report.doc.pdf');
    expect(operation.description).toContain('รวมไฟล์ใน ZIP');
    expect(operation.description).toContain('ยังคงบล็อก .exe.pdf, .docm.pdf, .pdf.exe');
    expect(operation.description).toContain('TXT ต้องเป็น UTF-8 และไม่มี NUL');
    expect(operation.description).toContain('เฉพาะ .txt ไม่รวม XML/ไฟล์ชนิดอื่น');
    expect(operation.description).toContain('TXT ดาวน์โหลดเป็น attachment พร้อม nosniff');
    expect(operation.description).toContain('ภาพ JPEG/PNG/GIF/WebP ที่ตรวจลายเซ็นได้');
    expect(operation.description).toContain('โดยคงชื่อไฟล์เดิมสำหรับแสดงผล');
    expect(operation.description).toContain(
      'PDF, HTML หรือโปรแกรมที่เปลี่ยนชื่อเป็นรูปยังถูกปฏิเสธ',
    );
    expect(schemas).toContain('ZIP');
  });
});
