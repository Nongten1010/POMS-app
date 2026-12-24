import {
  measurementMinutesSchemas,
  measurementMinutesDescription,
  measurementMinutesUnitUnavailableResponse,
} from './measurement-minutes.openapi';
import {
  eligibleOperatorAccessPaths,
  eligibleOperatorAccessSchemas,
} from './eligible-operator-access.openapi';
import {
  generalUploadPolicyDescription,
  uploadBlockDetailsSchema,
  uploadBlockExample,
} from './upload-policy.openapi';
import { menuBadgePaths, menuBadgeSchemas } from './menu-badges.openapi';
import { generalInformationPaths, generalInformationSchemas } from './general-information.openapi';
import { chatPaths, chatSchemas } from './chat.openapi';
import {
  pomsManagedStatusProperties,
  statusManagementPaths,
  statusManagementSchemas,
} from './poms-status-management.openapi';
import { env } from '../../config/env';
import {
  ALERT_EVENT_ALERT_TYPES,
  ALERT_EVENT_DISPLAY_SYSTEM_TYPES,
  ALERT_EVENT_NOTIFICATION_STATUSES,
  ALERT_EVENT_SYSTEM_TYPES,
  ALERT_EVENT_THRESHOLD_TYPES,
} from '../alert-events/alert-events.types';
import { BOD_COD_DEVIATION_REPORT_STATUSES } from '../bod-cod-deviations/bod-cod-deviation-reports.types';
import {
  deviceValueTextMaxLength,
  deviceValueTextPattern,
} from '../bod-cod-deviations/bod-cod-deviation-reports.validator';
import { CONNECTION_REQUEST_EIA_ASSESSMENTS } from '../connection-requests/connection-request-eia';
import { KWP_FORM_STATUSES, KWP_FORM_TYPES } from '../kwp-form-reports/kwp-form-reports.types';
import { LAW_TYPES, LAW_TYPE_LABELS } from '../laws/laws.types';
import { MONITORING_POINT_STATUSES } from '../monitoring-point-forms/monitoring-point-forms.types';
import { DEVICE_CONNECTION_PROTOCOL } from '../device-connections/device-connections.types';
import {
  EDITABLE_LOCATION_SCOPED_PERMISSION_MODULES,
  EDITABLE_PERMISSION_ACTIONS,
} from '../auth/permissions';
import {
  connectionRequestsOpenApiDocument,
  describeFactoryAreaWriteOperation,
  factoryAreaReadDescription,
  factoryAreaWriteDescription,
} from './connection-requests.openapi';
import { MENU_TAGS } from './openapi.shared';
import {
  decorateOfficerWritePermissionDocs,
  officerWritePermissionDescription,
} from './officer-write-permissions.openapi';
import { decorateWriteRequestValidationDocs } from './request-validation-docs';
import { completeResponseContracts } from './response-contracts.openapi';
import { extendKwpHandoffSchemas, extendKwpCurrentLocationDocs } from './kwp-handoff.openapi';
import {
  buildHomeFactorySchemas,
  decorateHomeHandoffPaths,
  homeHandoffSchemas,
} from './home-handoff.openapi';

type OpenApiObject = Record<string, unknown>;

const baseDocument = connectionRequestsOpenApiDocument as OpenApiObject;
const factoryAddressNamesDescription = `${factoryAreaReadDescription}. ข้อมูลเก่าซ่อมด้วย migrations 0149/0150 พร้อม backup และ canonical revision/event. Migrations 0151/0152 ซ่อม address ของแถวที่ถูกลบและคำขอ CANCELED ตาม manifest ที่ตรวจแล้วโดยรักษาสถานะและ timestamp เดิม; snapshot JSON และ event history คงค่าตามเวลาที่บันทึก`;

interface OperationOptions {
  tag: string;
  summary: string;
  operationId: string;
  description?: string;
  parameters?: OpenApiObject[];
  requestBody?: OpenApiObject;
  successStatus?: string;
  successDescription?: string;
  successSchema?: OpenApiObject;
  successContentType?: string;
  extraResponses?: OpenApiObject;
  security?: OpenApiObject[];
  deprecated?: boolean;
}

const schemaRef = (name: string): OpenApiObject => ({ $ref: `#/components/schemas/${name}` });
const nullableStringSchema = (maxLength: number): OpenApiObject => ({
  type: 'string',
  maxLength,
  nullable: true,
});

const jsonRequestBody = (
  schema: OpenApiObject,
  example?: unknown,
  description?: string,
): OpenApiObject => ({
  required: true,
  ...(description ? { description } : {}),
  content: {
    'application/json': {
      schema,
      ...(example === undefined ? {} : { example }),
    },
  },
});

const multipartRequestBody = (
  schema: OpenApiObject,
  encoding?: Record<string, OpenApiObject>,
  example?: unknown,
): OpenApiObject => ({
  required: true,
  content: {
    'multipart/form-data': {
      schema,
      ...(encoding ? { encoding } : {}),
      ...(example === undefined ? {} : { example }),
    },
  },
});

const successResponse = (
  description: string,
  schema: OpenApiObject = schemaRef('SuccessEnvelope'),
  contentType = 'application/json',
) => ({
  description,
  content:
    contentType === 'none'
      ? undefined
      : {
          [contentType]: {
            schema,
          },
        },
});

const errorResponse = (description: string, example: unknown): OpenApiObject => ({
  description,
  content: {
    'application/json': {
      schema: schemaRef('ErrorEnvelope'),
      example,
    },
  },
});

const standardErrorResponses: OpenApiObject = {
  '400': { $ref: '#/components/responses/BadRequest' },
  '401': { $ref: '#/components/responses/Unauthorized' },
  '403': { $ref: '#/components/responses/Forbidden' },
  '404': { $ref: '#/components/responses/NotFound' },
};

const integrationDeviceConfigDescription =
  'อ่าน config ที่บันทึกแล้วได้ทุกสถานะคำขอยกเว้น CANCELED รวม REJECTED; ' +
  'ใช้ metadata ของ active connected point ก่อน แล้ว fallback ไปจุดในคำขอล่าสุดที่ไม่ถูกยกเลิกหรือลบ. ' +
  'ไม่ใช้ device, parameter หรือ status config จากคำขอ CANCELED รวมสำเนา current; ' +
  'เลือกชุดปัจจุบันที่ใช้ได้ต่ออุปกรณ์ หรือ snapshot ล่าสุดจากคำขอที่ใช้ได้เมื่อสำเนาปัจจุบันมาจากคำขอที่ยกเลิก. ' +
  'ข้อมูลเก่าที่ไม่รู้ต้นทางและมีประวัติคำขอที่ยกเลิก/ลบของอุปกรณ์เดียวกัน ใช้เฉพาะ snapshot ที่ยืนยันต้นทางได้; ' +
  'ไม่คืนอุปกรณ์ที่ถูกลบจากชุดปัจจุบัน. จุดที่ยังใช้ได้แต่ไม่มี config ตอบ 200 พร้อม arrays ว่าง; ' +
  'ไม่พบจุดหรือพบเฉพาะคำขอ CANCELED ตอบ 404 NOT_FOUND. ใช้ scoped X-API-Key และ Cache-Control: no-store; ' +
  'response อาจมี dbPass จริง ห้ามบันทึก response หรือ credentials ลง log. ' +
  'deviceConfigs ส่ง quantity ของ Modbus TCP/serial และ readFunction ของ Modbus (READ_INPUT/READ_HOLDING หรือ null เมื่อไม่ตั้งค่า; ไม่มี default); comPort รักษาทั้ง number และ string เช่น COM3. ' +
  'parameterConfigs ส่ง valueFormat รวม 16bit และ scaleMin, scaleMax, gain เป็น number/null สำหรับทุกรูปแบบค่า รักษา 0/ค่าติดลบ; testMode เป็น false เสมอ. API ส่งค่าตั้งค่า Scale/Gain ให้ Worker. ' +
  'oxygenCorrection7Percent เป็น boolean รายพารามิเตอร์ของแต่ละอุปกรณ์ ข้อมูลเดิมใช้ false. Worker ใช้ค่านี้เปิดการคำนวณ O₂ 7% สำหรับ CEMS และ WPMS. API ส่งค่าตั้งค่าเท่านั้น';

const integrationDeviceConfigNotFound = errorResponse(
  'ไม่พบจุดตรวจวัดที่ใช้ได้ หรือมีเฉพาะคำขอ CANCELED/ข้อมูลที่ถูกลบ',
  { success: false, error: { code: 'NOT_FOUND', message: 'Measurement point not found' } },
);

function operation(options: OperationOptions): OpenApiObject {
  const successStatus = options.successStatus ?? '200';
  return {
    tags: [options.tag],
    summary: options.summary,
    operationId: options.operationId,
    ...(options.description ? { description: options.description } : {}),
    ...(options.parameters ? { parameters: options.parameters } : {}),
    ...(options.requestBody ? { requestBody: options.requestBody } : {}),
    ...(options.deprecated ? { deprecated: true } : {}),
    ...(options.security ? { security: options.security } : {}),
    responses: {
      [successStatus]: successResponse(
        options.successDescription ?? 'สำเร็จ',
        options.successSchema,
        options.successContentType,
      ),
      ...standardErrorResponses,
      ...(options.extraResponses ?? {}),
    },
  };
}

function securedOperation(options: OperationOptions): OpenApiObject {
  return operation({ ...options, security: [{ bearerAuth: [] }] });
}

function publicOperation(options: OperationOptions): OpenApiObject {
  return operation({ ...options, security: [] });
}

function apiKeyOperation(
  scheme: 'deviceConfigApiKey' | 'alertEventApiKey' | 'factoryDashboardApiKey',
  options: OperationOptions,
): OpenApiObject {
  return operation({ ...options, security: [{ [scheme]: [] }] });
}

const positiveIntegerPath = (name: string, description: string, example = 1): OpenApiObject => ({
  name,
  in: 'path',
  required: true,
  description,
  schema: { type: 'integer', minimum: 1 },
  example,
});

const stringPath = (
  name: string,
  description: string,
  maxLength = 128,
  example?: string,
): OpenApiObject => ({
  name,
  in: 'path',
  required: true,
  description,
  schema: { type: 'string', minLength: 1, maxLength },
  ...(example ? { example } : {}),
});

const uuidPath = (name: string, description: string, example: string): OpenApiObject => ({
  name,
  in: 'path',
  required: true,
  description,
  schema: { type: 'string', format: 'uuid' },
  example,
});

const queryString = (
  name: string,
  description: string,
  required = false,
  maxLength?: number,
  pattern?: string,
  format?: string,
): OpenApiObject => ({
  name,
  in: 'query',
  required,
  description,
  schema: {
    type: 'string',
    ...(required ? { minLength: 1 } : {}),
    ...(maxLength ? { maxLength } : {}),
    ...(pattern ? { pattern } : {}),
    ...(format ? { format } : {}),
  },
});

const queryEnum = (
  name: string,
  values: string[],
  description: string,
  required = false,
  defaultValue?: string,
): OpenApiObject => ({
  name,
  in: 'query',
  required,
  description,
  schema: {
    type: 'string',
    enum: values,
    ...(defaultValue ? { default: defaultValue } : {}),
  },
});

const queryInteger = (
  name: string,
  description: string,
  required = false,
  minimum = 1,
  maximum?: number,
  defaultValue?: number,
): OpenApiObject => ({
  name,
  in: 'query',
  required,
  description,
  schema: {
    type: 'integer',
    minimum,
    ...(maximum === undefined ? {} : { maximum }),
    ...(defaultValue === undefined ? {} : { default: defaultValue }),
  },
});

const queryBoolean = (name: string, description: string, required = false): OpenApiObject => ({
  name,
  in: 'query',
  required,
  description,
  schema: { type: 'boolean' },
});

const idParameter = positiveIntegerPath('id', 'รหัส resource ต้องเป็นจำนวนเต็มบวก');
const contentIdParameter = uuidPath(
  'id',
  'Public UUID ของรายการ',
  '0f2386e5-80e0-4f91-a920-586ec2d4d6cb',
);
const userIdParameter = positiveIntegerPath('id', 'รหัสผู้ใช้ ต้องเป็นจำนวนเต็มบวก', 12);
const formIdParameter = positiveIntegerPath('id', 'รหัสฟอร์ม ต้องเป็นจำนวนเต็มบวก', 9);
const alertEventIdParameter = positiveIntegerPath(
  'id',
  'รหัส alert event ต้องเป็นจำนวนเต็มบวก',
  51,
);
const factoryIdParameter = stringPath(
  'factoryId',
  'รหัสโรงงาน ความยาว 1-64 ตัวอักษร',
  64,
  'F000123',
);
const stationIdParameter = {
  name: 'stationId',
  in: 'path',
  required: true,
  description:
    'รหัสจุดตรวจวัด รองรับ legacy safe identifier หรือ annual code; หากมี / ให้ URL-encode เป็น %2F',
  schema: {
    type: 'string',
    minLength: 1,
    maxLength: 64,
    pattern: '^(?:[A-Za-z][A-Za-z0-9_]*|(?:CEMS|WEMS)-\\d{4,}/\\d{4})$',
  },
  example: 'CEMS-0001/2569',
};
const integrationStationIdParameter = {
  ...stationIdParameter,
  description:
    'รหัสจุดตรวจวัด ความยาว 1-64 ตัวอักษร รองรับ [A-Za-z0-9_-]+ หรือ annual code; หากมี / ให้ URL-encode เป็น %2F',
  schema: {
    type: 'string',
    minLength: 1,
    maxLength: 64,
    pattern: '^(?:[A-Za-z0-9_-]+|(?:CEMS|WEMS)-\\d{4,}/\\d{4})$',
  },
};
const alertMonitoringPointCodeSchema = {
  type: 'string',
  minLength: 1,
  maxLength: 128,
  pattern: '^(?:[A-Za-z0-9_-]+|(?:CEMS|WEMS)-\\d{4,}/\\d{4})$',
};
const annualStationIdParameter = {
  name: 'stationId',
  in: 'path',
  required: true,
  description: 'ส่วนหน้า annual code เมื่อ proxy แยก path เป็นสองส่วน',
  schema: {
    type: 'string',
    maxLength: 59,
    pattern: '^(?:CEMS|WEMS)-\\d{4,}$',
  },
  example: 'CEMS-0001',
};
const buddhistYearParameter = {
  name: 'buddhistYear',
  in: 'path',
  required: true,
  description: 'ปี พ.ศ. 4 หลักที่ middleware นำไปประกอบกลับกับ stationId',
  schema: { type: 'string', pattern: '^\\d{4}$' },
  example: '2569',
};
const factoryRegistrationNoParameter = {
  name: 'registrationNo',
  in: 'path',
  required: true,
  description: 'เลขทะเบียนโรงงานใหม่ 14 หลักของโรงงาน current/live ที่เชื่อมต่อ POMS แล้ว',
  schema: { type: 'string', pattern: '^\\d{14}$' },
  example: '40100007125560',
};
const sourceFactoryRegistrationNoParameter = stringPath(
  'factoryRegistrationNo',
  'เลขทะเบียนโรงงานที่ใช้ค้นใน Fac60k แบบตรงกับ FID, FACREG หรือ DISPFACREG; ถ้าค่ามี / ต้อง URL-encode เป็น %2F',
  64,
  '10110500325134',
);
const publicAttachmentIdParameter = {
  name: 'publicId',
  in: 'path',
  required: true,
  description: 'UUID public id ของไฟล์แนบที่ backend ออกให้',
  schema: { type: 'string', format: 'uuid' },
  example: '550e8400-e29b-41d4-a716-446655440000',
};
const expiresParameter = {
  name: 'expires',
  in: 'query',
  required: true,
  description: 'Unix timestamp seconds ที่เซ็นมากับ signed URL',
  schema: { type: 'string', pattern: '^\\d{10}$' },
};
const signatureParameter = {
  name: 'signature',
  in: 'query',
  required: true,
  description: 'HMAC signature แบบ base64url ที่ backend ออกให้',
  schema: { type: 'string', minLength: 43, maxLength: 128 },
};

const systemTypeValues = [...ALERT_EVENT_SYSTEM_TYPES];
const pomsMembershipStatusValues = ['IN_POMS', 'NOT_IN_POMS'];
const isoDatePattern = '^\\d{4}-\\d{2}-\\d{2}$';
const yearMonthPattern = '^\\d{4}-(?:0[1-9]|1[0-2])$';
const fourDigitYearPattern = '^(?!0000)\\d{4}$';
const kwpDateOrHourSchema = {
  oneOf: [
    { type: 'string', format: 'date', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
    {
      type: 'string',
      pattern: '^\\d{4}-\\d{2}-\\d{2}T(?:[01]\\d|2[0-3]):00:00$',
    },
  ],
  nullable: true,
  description: 'วันที่จริงรูปแบบ YYYY-MM-DD หรือ local hour YYYY-MM-DDTHH:00:00',
};
const protocolValues = Object.values(DEVICE_CONNECTION_PROTOCOL);
const pomsFactoryEditRequestStatusValues = [
  'PENDING_REVIEW',
  'REVISION_REQUESTED',
  'REVISED_PENDING_REVIEW',
  'APPROVED',
  'REJECTED',
  'CANCELLED',
];
const pomsFactoryEditDecisionValues = ['APPROVE', 'REQUEST_REVISION', 'REJECT'];
const parameterStatusValues = [
  'Normal',
  'Calibration',
  'Defective',
  'Maintenance',
  'Start up',
  'Shut Down',
  'Turnaround',
  'Etc.',
];
const examplePasswordPlaceholder = '<fill-in-password>';

const loginExample = {
  userType: 'operator',
  username: '1111111111111',
  password: examplePasswordPlaceholder,
};

const authFactoryProvinceReadError = errorResponse(
  'อ่านข้อมูลจังหวัดโรงงานจากฐานข้อมูล POMS ไม่สำเร็จ',
  {
    success: false,
    error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred' },
  },
);

const localUsernameDescription =
  'username ของ provider local ต้องไม่ซ้ำกับบัญชีที่ยังไม่ถูก soft-delete รวมบัญชี inactive/suspended; ใช้ชื่อเดิมซ้ำได้หลังบัญชีเดิมถูก soft-delete แล้วเท่านั้น';
const userIdentityConflictDescription = `${localUsernameDescription}; provider อื่นยังสงวน account key รวมบัญชีที่ soft-delete แล้ว; ตอบ 409 CONFLICT ทั้งเมื่อตรวจพบก่อนบันทึกและเมื่อบันทึกชนกัน โดยไม่แก้ไขบัญชีที่ครองชื่ออยู่`;
const localAccountCreatedDescription =
  'สร้างบัญชี local สำเร็จและได้ user ID ใหม่ แม้ใช้ username ของบัญชีที่ soft-delete แล้ว; ใช้ password, profile, role และ permissions จากคำขอใหม่ตาม validation และ role defaults ปัจจุบัน ไม่คืนชีพหรือรับรหัสผ่าน สิทธิ์ หรือประวัติจากบัญชีเดิม';
const userIdentityConflictResponse = errorResponse(userIdentityConflictDescription, {
  success: false,
  error: { code: 'CONFLICT', message: 'External ID already exists' },
});

const createLocalAccountExample = {
  user: {
    fullName: 'เจ้าหน้าที่ กกพ.',
    username: 'erc_officer',
    password: examplePasswordPlaceholder,
    department: '',
    lineNameTh: '',
    levelNameTh: '',
    roleCodes: ['erc_office'],
    userType: 'officer',
    isActive: true,
  },
};

const createManagedUserExample = {
  username: 'api_officer_01',
  externalId: '1234567890123',
  userType: 'officer',
  firstName: 'สมชาย',
  lastName: 'ใจดี',
  email: 'officer@example.com',
  phone: '0812345678',
  isActive: true,
  roleCodes: ['monitoring_5_centers'],
  profile: {
    lineNameTh: 'นักวิทยาศาสตร์',
    levelNameTh: 'ชำนาญการ',
    provinceName: 'ชลบุรี',
    regionalAccess: { regions: ['ภาคตะวันออก'] },
  },
};

const updateManagedUserExample = {
  user: {
    accountType: 'api',
    source: 'api',
    fullName: 'สมชาย แก้ไข',
    username: 'api_officer',
    roles: 'diw_central',
    isActive: true,
  },
  permissions: {
    dashboard: {
      data: 'IN_REGION',
      view: true,
      export: true,
      region: 'ภาคตะวันออก',
    },
    factories: { data: 'IN_PROVINCE', province: 'ระยอง', view: true },
  },
};

const menuLocationAssignmentDescription =
  'permissionMode=role_default ใช้สิทธิ์เริ่มต้นของบทบาท; เมื่อบันทึก permissions หรือ permissionOverrides จะเปลี่ยนเป็น custom และใช้สิทธิ์ที่บันทึกทั้งชุด ไม่จำกัด action หรือ scope ด้วย role และไม่รับสิทธิ์ที่ไม่ได้บันทึกเพิ่มจาก role. พื้นที่รายเมนูที่ระบุมีผลก่อนพื้นที่โปรไฟล์และไม่ต้องตรงกัน ไม่แก้โปรไฟล์ตามเมนูอัตโนมัติ. ถ้าไม่ระบุพื้นที่ให้ใช้ค่าเริ่มต้นจากโปรไฟล์; ถ้าไม่มีทั้งสองแหล่งให้ไม่คืนข้อมูล. PATCH ที่ส่ง permissions, permissionOverrides (รวมชุดว่าง) หรือ permissionMode และการสร้างบัญชีพร้อมสิทธิ์ custom ต้องมี permissions:manage เพิ่มจาก users:edit มิฉะนั้นตอบ 403 FORBIDDEN. token เดิมใช้สิทธิ์ล่าสุดจากฐานข้อมูลตั้งแต่คำขอถัดไป; เงื่อนไขข้อมูล สถานะและขั้นตอน workflow ยังมีผล';

const menuApprovalAccessDescription =
  'Backend API: approve แยกรายเมนู ใช้ effective permission และ data scope ล่าสุดโดยไม่จำกัด role หรือ userType; ยังตรวจสถานะและขั้นตอนปัจจุบันของ workflow และไม่ให้สิทธิ์ข้ามเมนู. การเปิดอ่านเมนูใช้ view ตาม endpoint เดิม; ไม่เติม view หรือ edit ให้อัตโนมัติเมื่อบันทึก approve ใน custom snapshot';

const bodCodCentralWriteAccessDescription =
  'รายงาน CENTRAL ให้ kwp_director อ่านตาม view scope เท่านั้น การเขียนรายงานใน scope ตอบ 403 FORBIDDEN แม้มี custom grant';

const bodCodResultNoticeAccessDescription =
  'ต้องมี view + approve และผ่านทั้งสอง data scope ใช้ effective bod_cod_errors:approve และ action scope รวม OWN_FACTORY ได้ สำหรับ REGIONAL ไม่จำกัด role ต้องเป็น WAITING_RESULT_NOTICE / RESULT_NOTICE / PENDING การบันทึกคงขั้นเดิมและเก็บ updatedAt เป็นเวลาบันทึกจริง ตรวจสถานะภายใต้ lock ร่วมกับ cancel/workflow. ' +
  bodCodCentralWriteAccessDescription;

const replacePermissionsExample = {
  permissions: [
    {
      code: 'dashboard.stats:export',
      effect: 'allow',
      scope: 'IN_REGION',
      region: 'ภาคตะวันออก',
    },
    {
      code: 'factories:edit',
      effect: 'deny',
    },
  ],
};

const permissionDataScopeSchema: OpenApiObject = {
  type: 'string',
  enum: ['ALL', 'IN_REGION', 'IN_PROVINCE', 'IN_ESTATE', 'OWN_FACTORY', 'FACTORY_TYPE_88'],
  nullable: true,
};

function editablePermissionGroupSchema(module: string, complete: boolean): OpenApiObject {
  const actions = EDITABLE_PERMISSION_ACTIONS[module as keyof typeof EDITABLE_PERMISSION_ACTIONS];
  const isLocationScoped = EDITABLE_LOCATION_SCOPED_PERMISSION_MODULES.has(module);
  const properties: Record<string, OpenApiObject> = {
    ...(isLocationScoped
      ? {
          data: permissionDataScopeSchema,
          region: {
            type: 'string',
            maxLength: 128,
            nullable: true,
            description: 'พื้นที่เมนูเมื่อ data=IN_REGION; มีผลก่อนภาคเริ่มต้นจากโปรไฟล์',
          },
          province: {
            type: 'string',
            maxLength: 128,
            nullable: true,
            description:
              'พื้นที่เมนูเมื่อ data=IN_PROVINCE; รับชื่อหรือรหัสจังหวัดและมีผลก่อนจังหวัดเริ่มต้นจากโปรไฟล์',
          },
          estateCode: {
            type: 'string',
            maxLength: 32,
            nullable: true,
            description:
              'นิคมรายเมนูหนึ่งแห่งเมื่อ data=IN_ESTATE; ใช้ก่อนนิคมเริ่มต้นจากโปรไฟล์และคืนใน grouped response ของ scope นี้',
          },
          estate: {
            type: 'string',
            maxLength: 32,
            nullable: true,
            description: 'compatibility alias ของ estateCode; client ใหม่ใช้ estateCode',
          },
        }
      : {}),
    ...Object.fromEntries(actions.map((action) => [action, { type: 'boolean' }])),
  };
  if (module === 'chat') {
    properties.view.description =
      'มีสิทธิ์ใช้งาน: map เป็น chat:view; อ่านได้ตามขอบเขต Chat ของตนเอง เมื่อมีเพียงสิทธิ์นี้ไม่สามารถเปิดเรื่อง ตอบ หรือปิดเรื่องได้';
    properties.ask.description =
      'เปิดการสนทนา: map เป็น chat:ask; operator/officer/admin เปิด Ticket ได้ภายในทั้ง scope อ่านและ ask รวมติดตามหรือปิดเรื่องที่ตนเปิดเอง';
    properties.edit.description =
      'ตอบคำถาม: map เป็น chat:answer; ตอบหรือปิดเรื่องในทั้ง scope อ่านและ answer โดยไม่เปลี่ยน role บัญชี';
  }

  return {
    type: 'object',
    additionalProperties: false,
    ...(module === 'chat'
      ? {
          description:
            'ขอบเขต Chat อิสระจาก eligible_factories; view=มีสิทธิ์ใช้งาน, ask=เปิดการสนทนา, edit=ตอบคำถาม (raw chat:answer). บังคับ data; IN_REGION ใช้ region และ IN_PROVINCE ใช้ province โดยพื้นที่รายเมนูมีผลก่อนโปรไฟล์. มีเพียง view อ่านได้อย่างเดียว; ask ใช้เปิดเรื่องสำหรับ operator/officer/admin และติดตามหรือปิดเรื่องที่ตนเปิด; edit ใช้ตอบหรือปิดเรื่องในขอบเขตที่มองเห็น. grouped request ไม่รับ answer alias',
          example: {
            data: 'IN_PROVINCE',
            region: null,
            province: 'ระยอง',
            view: true,
            ask: true,
            edit: false,
          },
        }
      : {}),
    ...(complete
      ? { required: [...(isLocationScoped ? ['data', 'region', 'province'] : []), ...actions] }
      : isLocationScoped
        ? { required: ['data'] }
        : {}),
    properties,
  };
}

function editablePermissionGroupsSchema(complete: boolean): OpenApiObject {
  const modules = Object.keys(EDITABLE_PERMISSION_ACTIONS);
  return {
    type: 'object',
    additionalProperties: false,
    ...(complete ? { required: modules } : {}),
    properties: Object.fromEntries(
      modules.map((module) => [module, editablePermissionGroupSchema(module, complete)]),
    ),
  };
}

const createEligibleFactoryExample = {
  factoryName: 'บริษัท ตัวอย่าง จำกัด',
  factoryId: '72220100125563',
  factoryRegistrationNo: '3-60-1/43ปท',
  factoryClass: '60',
  factorySubclass: '1',
  address: '89 หมู่ 1 ตำบลบ้านเลน อำเภอบางปะอิน จังหวัดพระนครศรีอยุธยา 13160',
  provinceName: 'พระนครศรีอยุธยา',
  industrialEstateName: null,
  longitude: 100.5,
  latitude: 13.7,
  businessActivity: 'ประกอบกิจการตัวอย่าง',
  operationStatus: 'ดำเนินกิจการ',
  capitalAmount: null,
  machineryHorsepower: 250,
  productionCapacity: null,
  wastewaterDischargeInfo: null,
  boilerCount: 1,
  boilerSizeEach: null,
  fuelUsed: null,
  hasEia: true,
};

const createEligibleFactoryAddRequestExample = {
  factoryId: '10120000325542',
  reason: 'มีคำขอเชื่อมต่อระบบ CEMS และมีจุดตรวจวัดที่อยู่ในเกณฑ์',
  contactName: 'สมชาย ใจดี',
  contactPhone: '081-234-5678',
};

const reviewEligibleFactoryAddRequestExample = {
  decision: 'APPROVE',
  officerNote: null,
};

const favoriteExample = { isFavorite: true };

const pomsFactoryContactProperties = {
  contactPersons: {
    type: 'array',
    maxItems: 20,
    items: schemaRef('ContactPerson'),
    description: 'รายชื่อผู้ติดต่อ; ไม่ส่งคงเดิม, [] ล้างทั้งหมด, null ไม่ได้',
  },
  notificationEmails: {
    type: 'array',
    maxItems: 20,
    items: { type: 'string', format: 'email', maxLength: 254 },
    description: 'อีเมลแจ้งเตือนโรงงาน; trim, lowercase, ตัดซ้ำ; ไม่ส่งคงเดิม, [] ล้างทั้งหมด',
  },
  officerNotificationEmails: {
    type: 'array',
    maxItems: 20,
    items: { type: 'string', format: 'email', maxLength: 254 },
    description:
      'กำหนดอีเมลเจ้าหน้าที่ให้ active points ในขอบเขตคำขอ; BASIC_INFO ทั้งโรงงาน, MEASUREMENT_POINTS ระบบเดียวที่เลือก. ห้ามส่งพร้อม officerNotificationEmails รายจุด; ไม่ส่งคงเดิม, [] ล้างทั้งหมด; trim, lowercase, ตัดซ้ำ',
  },
};

const pomsFactoryEditableProfileProperties = {
  latitude: {
    type: 'number',
    minimum: -90,
    maximum: 90,
    nullable: true,
    description:
      'Optional; ต้องส่งคู่กับ longitude. omitted = คงค่าเดิม, ส่ง latitude/longitude เป็น null ทั้งคู่ = ล้างพิกัด',
  },
  longitude: {
    type: 'number',
    minimum: -180,
    maximum: 180,
    nullable: true,
    description:
      'Optional; ต้องส่งคู่กับ latitude. omitted = คงค่าเดิม, ส่ง latitude/longitude เป็น null ทั้งคู่ = ล้างพิกัด',
  },
  eia: {
    type: 'string',
    enum: ['มี', 'ไม่มี', 'มี IEE', 'มี EIA', 'มี EHIA', 'อื่นๆ'],
    nullable: true,
    description:
      'Optional; eia = อื่นๆ ต้องส่ง eiaOther. omitted = คงค่าเดิม, null = ล้าง eia และ eiaOther',
  },
  eiaOther: {
    type: 'string',
    minLength: 1,
    maxLength: 500,
    nullable: true,
    description:
      'ส่งข้อความพร้อม eia = อื่นๆ; ล้างข้อความโดยเปลี่ยน eia เป็นค่าอื่นหรือ null. ส่ง eiaOther = null เพียงอย่างเดียวไม่เปลี่ยนค่า',
  },
  projectName: {
    type: 'string',
    minLength: 1,
    maxLength: 500,
    nullable: true,
    description: 'Optional; omitted = คงค่าเดิม, null = ล้างค่า',
  },
  factoryFrontPhotos: {
    type: 'array',
    maxItems: 10,
    items: schemaRef('RequestDocumentImage'),
    description: 'Optional; omitted = คงค่าเดิม, [] = ล้างภาพถ่ายด้านหน้าโรงงานทั้งหมด',
  },
  factoryLogo: {
    allOf: [schemaRef('RequestDocumentImage')],
    nullable: true,
    description: 'Optional; รับสูงสุด 1 object, omitted = คงค่าเดิม, null = ล้างตราสัญลักษณ์โรงงาน',
  },
};

const pomsFactoryEditRequestExample = {
  formType: 'BASIC_INFO',
  contactPersons: [
    { name: 'ผู้ประสานงานใหม่', phone: '0800000000', email: null, position: 'วิศวกร' },
  ],
  notificationEmails: ['factory@example.com'],
  officerNotificationEmails: [],
  latitude: 13.7563,
  longitude: 100.5018,
  eia: 'มี',
  eiaOther: null,
  projectName: 'โครงการปรับปรุงใหม่',
  factoryFrontPhotos: [
    {
      title: 'ภาพถ่ายด้านหน้าโรงงาน',
      fileName: 'factory-front.jpg',
      fileUrl: 'https://example.com/uploads/factory-front.jpg',
      fileType: 'image/jpeg',
      fileSize: 204800,
    },
  ],
  factoryLogo: {
    title: 'ตราสัญลักษณ์โรงงาน',
    fileName: 'factory-logo.png',
    fileUrl: 'https://example.com/uploads/factory-logo.png',
    fileType: 'image/png',
    fileSize: 102400,
  },
};

const pomsFactoryMeasurementPointEditRequestExample = {
  formType: 'MEASUREMENT_POINTS',
  projectName: 'โครงการปรับปรุงระบบตรวจวัด',
  latitude: 13.1,
  longitude: 100.1,
  measurementPoints: [
    {
      connectedPointId: 15,
      pointName: 'ปล่อง A (แก้ไข)',
      monitoringPointStatus: 'อยู่ระหว่างเชื่อมต่อ',
      details: {
        stackHeight: 35,
      },
      documentsAndImages: [],
      measurementInstruments: {
        converterBrand: 'ACME',
        converterModel: 'X-200',
        parameters: [
          {
            parameter: 'CO (ppm)',
          },
          {
            parameter: 'NOx (ppm)',
          },
        ],
      },
    },
  ],
  remarks: 'ขอแก้ไขข้อมูลจุดตรวจวัดหลังเชื่อมต่อแล้ว',
};

const pomsFactoryEditReviewExample = {
  decision: 'REJECT',
};

const pomsFactoryEditReviewProfileConflictExample = {
  success: false,
  error: {
    code: 'CONFLICT',
    message: 'POMS factory profile changed after the edit request was prepared',
    details: {
      expectedUpdatedAt: '2026-08-24T02:00:00.000Z',
      currentUpdatedAt: '2026-08-24T04:00:00.000Z',
    },
  },
};

const pomsFactoryDocumentImageExample = {
  title: 'ภาพถ่ายหน้าโรงงาน',
  description: null,
  link: null,
  fileName: 'factory-front.jpg',
  fileUrl: 'https://example.com/uploads/cems-wpms/document-images/2026/09/factory-front.jpg',
  fileType: 'image/jpeg',
  fileSize: 245760,
};

const pomsFactoryCancelConflictExample = {
  success: false,
  error: {
    code: 'INVALID_STATUS_TRANSITION',
    message: 'ไม่สามารถยกเลิกคำขอในสถานะปัจจุบันได้',
    details: {
      id: 123,
      status: 'APPROVED',
    },
  },
};

const operatorFactoryOverviewExample = {
  success: true,
  data: [
    {
      id: 7,
      eligibleFactoryId: null,
      factoryId: 'F000123',
      factoryName: 'บริษัท โรงงานตัวอย่าง จำกัด',
      newRegistrationNo: '10120000325542',
      oldRegistrationNo: '3-34(3)-3/54นบ',
      factoryLogoUrl: null,
      industryMainOrder: '106',
      industryMainOrderLabel: 'ประเภทโรงงานลำดับที่ 106',
      industrySubOrder: '33',
      eia: null,
      hasEia: null,
      regionCode: null,
      regionName: null,
      provinceCode: '12',
      provinceName: 'นนทบุรี',
      province: 'นนทบุรี',
      address: '39/5 หมู่ 4 ตำบลไทรใหญ่ อำเภอไทรน้อย จังหวัดนนทบุรี 11150',
      latitude: '13.9975',
      longitude: '100.3125',
      districtCode: null,
      districtName: 'ไทรน้อย',
      industrialAreaType: 'OUTSIDE_INDUSTRIAL_ESTATE',
      industrialAreaTypeLabel: 'นอกนิคมอุตสาหกรรม',
      industrialEstateCode: null,
      industrialEstateName: null,
      isEligible: false,
      eligibilityStatus: 'ไม่เข้าข่าย',
      isFavorite: false,
      hasLatestHourlyMeasurement: false,
      monitoringPointCountBySystem: [
        { systemType: 'CEMS', count: 0 },
        { systemType: 'WPMS', count: 0 },
      ],
      status: 'แสดง',
      measurementPoints: [],
      pomsMembershipStatus: 'NOT_IN_POMS',
      pomsMembershipStatusLabel: 'ยังไม่อยู่ในระบบ POMS',
    },
  ],
  meta: {
    total: 1,
    summary: {
      all: 1,
      inPoms: 0,
      connectionInProgress: 1,
      notConnected: 0,
    },
  },
};

const monitoringPointFormExample = {
  factory: {
    eiaInfo: 'อื่นๆ',
    eiaOther: 'รายงานสิ่งแวดล้อมประเภทเฉพาะ',
    projectName: 'โครงการปรับปรุงระบบตรวจวัด',
  },
  points: [
    {
      systemType: 'CEMS',
      pointCode: 'S2001',
      timeSharingParameters: ['NOx (ppm)'],
      sharedStackCode: 'S2002',
      monitoringPointStatus: 'อยู่ระหว่างเชื่อมต่อ',
      attachments: [{ uploadToken: 'mP7bX4qL9nV2cR8tY5kH1fG6dJ3sW0uE_zA4oC9iB7Q' }],
      attachmentLinks: [{ label: 'เอกสารอ้างอิง', url: 'https://example.com/reference' }],
    },
  ],
};

const bodCodDeviceValueText = {
  type: 'string',
  maxLength: deviceValueTextMaxLength,
  pattern: deviceValueTextPattern.source,
  example: '4.0',
};

const bodCodMeasurementRequest = {
  type: 'object',
  additionalProperties: false,
  required: ['sampleDate', 'sampleTime', 'deviceValueMgL', 'labValueMgL'],
  properties: {
    sampleDate: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
    sampleTime: { type: 'string', pattern: '^\\d{2}:\\d{2}$' },
    deviceValueMgL: {
      oneOf: [{ type: 'number' }, bodCodDeviceValueText],
      description:
        'ค่าจากเครื่องมือ (mg/l) ส่งเป็นข้อความ เช่น "4.0" เพื่อรักษาศูนย์ท้ายทั้งตอนสร้างและส่งแก้ไข ข้อความใช้เลขหน้าจุด 1–9 หลัก ทศนิยมเกิน 3 ตำแหน่งได้เฉพาะศูนย์ท้าย',
      example: '4.0',
    },
    deviceValueMgLText: {
      ...bodCodDeviceValueText,
      description:
        'ส่งเพิ่มได้เมื่อส่ง deviceValueMgL เป็นตัวเลข ใช้ข้อความนี้แสดงผล ค่าตัวเลขต้องตรงกัน มิฉะนั้นตอบ 400 VALIDATION_ERROR',
    },
    labValueMgL: { type: 'number' },
    standardDeviationMgL: { type: 'number', nullable: true },
  },
};

const bodCodReportExample = {
  reportRoundNo: 1,
  reportYear: 2569,
  factoryId: 'FID-001',
  factoryName: 'บริษัท ตัวอย่าง จำกัด',
  factoryRegistrationNo: '10520000225172',
  provinceName: 'กาญจนบุรี',
  connectedMeasurementPointId: 9,
  pointCode: 'WEMS-0001/2569',
  pointName: 'จุดระบายน้ำทิ้ง A',
  selectedParameterCode: 'BOD',
  measurements: [
    {
      sampleDate: '2026-07-01',
      sampleTime: '09:30',
      deviceValueMgL: '4.0',
      labValueMgL: 1.5,
      standardDeviationMgL: 7,
    },
  ],
  attachments: [],
};

const kwpParameterWriteDescription =
  'ใช้ kwp_forms:edit ตามขอบเขตโรงงาน/พื้นที่ ตรวจพารามิเตอร์กับ parameterDetails ของจุดตรวจวัด POMS ปัจจุบัน ค่าหรือหน่วยที่ไม่อยู่ในรายการตอบ 400 BAD_REQUEST พร้อม error.details.allowedParameters';
const kwpCreateDescription = `${kwpParameterWriteDescription} ไฟล์แนบต้องอัปโหลดด้วยบัญชีผู้ส่ง`;

const kwp01Example = {
  factoryId: 'F000123',
  factoryName: 'บริษัท โรงงานตัวอย่าง จำกัด',
  connectedPointId: 8,
  issueReason: 'เครื่องมือหรือเครื่องอุปกรณ์พิเศษขัดข้อง',
  problemDate: '2026-07-01T08:00:00',
  expectedDoneDate: '2026-07-05T06:00:00',
  totalDays: 1,
  unreportedParameters: ['NOx (ppm)', 'SO2 (ppm)'],
};

const kwp03Example = {
  factoryId: 'F000123',
  factoryName: 'บริษัท โรงงานตัวอย่าง จำกัด',
  connectedPointId: 8,
  instruments: ['pH Meter'],
  issueReasons: ['เครื่องมือหรือเครื่องอุปกรณ์พิเศษขัดข้อง'],
  failedParameters: ['BOD (mg/l)'],
  problemDate: '2026-07-01T08:00:00',
  expectedDoneDate: '2026-07-05T06:00:00',
};

const kwp05Example = {
  factoryId: 'F000123',
  factoryName: 'บริษัท โรงงานตัวอย่าง จำกัด',
  connectedPointId: 8,
  businessActivity: 'ประกอบกิจการตัวอย่าง',
  calibrationItems: [
    {
      parameters: ['NOx (ppm)'],
      startDate: '2026-07-01',
      endDate: '2026-07-03',
      result: 'ผ่าน',
      verifierCompany: 'Verifier Co., Ltd.',
    },
  ],
};

const alertEventBatchExample = {
  events: [
    {
      systemType: 'CEMS',
      stationId: 'CEMS-0001/2569',
      pointCode: 'CEMS-0001/2569',
      parameterCode: 'nox',
      unit: 'ppm',
      eventDate: '2026-08-10',
      time: '14:00',
      measuredValue: 120,
      thresholdValue: 80,
      thresholdType: 'STANDARD',
    },
  ],
};

const deviceConnectionExample = {
  stationId: 'S2001',
  deviceCode: 'S2001/01',
  protocol: 'MSSQL',
  settings: {
    hostIp: '10.0.0.10',
    port: 1433,
    dbUser: 'poms_reader',
    dbPass: 'test-only-placeholder',
    dbName: 'POMS',
  },
  channels: [
    { dataType: 'CO (ppm)', addressId: 1, testMode: true, oxygenCorrection7Percent: true },
  ],
  statusManagement: null,
};

const emailTestExample = {
  subject: 'POMS test email',
  message: 'ตรวจสอบการส่งอีเมลจากระบบทดสอบ',
};

const createRecipientExample = {
  recipientType: 'PROVINCE',
  provinceName: 'ชลบุรี',
  emails: ['officer@example.com'],
};

const lawExample = {
  id: '0f2386e5-80e0-4f91-a920-586ec2d4d6cb',
  title: 'ประกาศกรมโรงงานอุตสาหกรรม เรื่อง การทวนสอบและสอบเทียบระบบ CEMS',
  category: 'CEMS',
  categoryLabel: 'CEMS',
  type: 'DEPARTMENT_ANNOUNCEMENT',
  typeLabel: 'ประกาศกรมโรงงานอุตสาหกรรม',
  publishedDate: '2025-07-09',
  file: {
    fileName: 'cems-calibration-announcement.pdf',
    fileSize: 824512,
    mimeType: 'application/pdf',
    downloadUrl: '/api/v1/laws/0f2386e5-80e0-4f91-a920-586ec2d4d6cb/file',
  },
  createdAt: '2026-09-04T09:30:00.000Z',
  updatedAt: '2026-09-04T09:30:00.000Z',
};

const createLawExample = {
  title: lawExample.title,
  category: lawExample.category,
  type: lawExample.type,
  publishedDate: lawExample.publishedDate,
  file: '<binary PDF>',
};

const updateLawExample = {
  title: 'ประกาศฉบับแก้ไข เรื่อง การทวนสอบระบบ CEMS',
  category: lawExample.category,
  type: lawExample.type,
  publishedDate: '2026-09-04',
};

const faqExample = {
  id: '8d6a040b-f133-41f6-860d-4bb4dc08e72e',
  question: 'หากระบบ CEMS ส่งข้อมูลไม่ได้ ต้องดำเนินการอย่างไร?',
  answer: 'ให้ตรวจสอบสถานะอุปกรณ์และการเชื่อมต่อก่อน แล้วดำเนินการแจ้งแบบที่เกี่ยวข้อง',
  category: 'CEMS',
  categoryLabel: 'CEMS',
  updatedDate: '2026-09-04',
  createdAt: '2026-09-04T09:30:00.000Z',
  updatedAt: '2026-09-04T09:30:00.000Z',
  links: ['https://example.com/guide', 'https://example.com/support'],
  attachments: [
    {
      id: '11111111-1111-4111-8111-111111111111',
      fileName: 'guide.pdf',
      fileSize: 1024,
      mimeType: 'application/pdf',
      downloadUrl:
        '/api/v1/faqs/8d6a040b-f133-41f6-860d-4bb4dc08e72e/attachments/11111111-1111-4111-8111-111111111111',
    },
  ],
};

const faqRequestExample = {
  question: faqExample.question,
  answer: faqExample.answer,
  category: faqExample.category,
  updatedDate: faqExample.updatedDate,
};

const lawValidationErrorExample = {
  success: false,
  error: {
    code: 'VALIDATION_ERROR',
    message: 'ข้อมูลรายการกฎหมายไม่ถูกต้อง',
    details: {
      category: 'กรุณาเลือกหมวดหมู่',
      file: 'กรุณาแนบไฟล์',
    },
  },
};

const faqValidationErrorExample = {
  success: false,
  error: {
    code: 'VALIDATION_ERROR',
    message: 'Request validation failed',
    details: {
      question: ['Too small: expected string to have >=1 characters'],
      category: ['Invalid option'],
    },
  },
};

const lawRequestProperties: Record<string, OpenApiObject> = {
  title: { type: 'string', minLength: 1, maxLength: 500 },
  category: schemaRef('LawCategory'),
  type: schemaRef('LawInputType'),
  publishedDate: {
    type: 'string',
    format: 'date',
    pattern: '^\\d{4}-\\d{2}-\\d{2}$',
    description: 'วันจริงรูปแบบ YYYY-MM-DD ช่วง 1900-01-01 ถึง 9999-12-31',
  },
};

const lawBinaryFileSchema: OpenApiObject = {
  type: 'string',
  format: 'binary',
  description: `ไฟล์ทั่วไป 1 byte ถึง 10 MiB. ${generalUploadPolicyDescription}`,
  'x-allowed-mime-types': ['application/pdf'],
  'x-max-size-bytes': 10 * 1024 * 1024,
};

const faqRequestProperties: Record<string, OpenApiObject> = {
  links: {
    type: 'array',
    maxItems: 20,
    items: { type: 'string', format: 'uri', maxLength: 2048, pattern: '^https?://' },
    description:
      'URL ใช้ HTTP/HTTPS ไม่มี credentials; trim ก่อนตรวจ; POST ไม่ส่งได้ []; PUT ไม่ส่งจะคงเดิม ส่ง [] เพื่อล้าง',
  },
  attachmentIds: {
    type: 'array',
    maxItems: 10,
    uniqueItems: true,
    items: { type: 'string', format: 'uuid' },
    description:
      'รหัสไฟล์เดิมของ FAQ นี้ที่ต้องการเก็บตามลำดับ; PUT ไม่ส่งจะเก็บทั้งหมด ส่ง [] เพื่อนำไฟล์เดิมทั้งหมดออก; POST ส่งได้เฉพาะ [] หรือไม่ส่ง',
  },
  question: { type: 'string', minLength: 1, maxLength: 1000 },
  answer: { type: 'string', minLength: 1 },
  category: schemaRef('FaqCategory'),
  updatedDate: {
    type: 'string',
    format: 'date',
    pattern: '^\\d{4}-\\d{2}-\\d{2}$',
    description: 'วันจริงรูปแบบ YYYY-MM-DD ช่วง 1900-01-01 ถึง 9999-12-31',
  },
};

function faqRequestBody(): OpenApiObject {
  return {
    required: true,
    content: {
      'application/json': {
        schema: schemaRef('FaqRequest'),
        example: { ...faqRequestExample, links: faqExample.links },
      },
      'multipart/form-data': { schema: schemaRef('FaqMultipartRequest') },
    },
  };
}

const pomsFactoryRegistrationSchema: OpenApiObject = {
  type: 'string',
  minLength: 1,
  maxLength: 80,
  description:
    'เลขทะเบียนสำหรับแสดงผล: ใช้ active eligible_factories.factory_registration_no_old เมื่อไม่ว่าง มิฉะนั้นใช้ factory_registration_no_new และ fallback เลขที่บันทึกไว้เมื่อไม่มี metadata; factoryId คงเดิม',
  example: '3-88(2)-5/48รบ',
};

const pomsFactoryEditRequestSchema: OpenApiObject = {
  type: 'object',
  additionalProperties: false,
  required: [
    'id',
    'requestNo',
    'eligibleFactoryId',
    'factoryId',
    'factoryRegistrationNo',
    'factoryName',
    'formType',
    'status',
    'statusLabel',
    'revisionNo',
    'isOpen',
    'requestNote',
    'revisionReason',
    'officerNote',
    'currentFactory',
    'proposedFactory',
    'currentContacts',
    'proposedContacts',
    'currentMeasurementPoints',
    'proposedMeasurementPoints',
    'createdBy',
    'submittedBy',
    'reviewedBy',
    'submittedAt',
    'reviewedAt',
    'approvedAt',
    'createdAt',
    'updatedAt',
    'events',
  ],
  properties: {
    id: { type: 'integer', minimum: 1 },
    requestNo: {
      type: 'string',
      minLength: 1,
      maxLength: 40,
      description:
        'เลขที่คำขอใหม่: BASIC_INFO ใช้ base-NNNNN/YYYY เช่น base-00001/2569; MEASUREMENT_POINTS ใช้ point-NNNNN/YYYY เช่น point-00001/2569. ลำดับ 5 หลักแยกตามประเภทและปี พ.ศ. ตาม Asia/Bangkok เริ่มที่ 00001; คงเลขเดิมเมื่อ resubmit/review/cancel และคำขอเดิม PFE-* ยังใช้เลขเดิม. Client ต้องถือ requestNo เป็น opaque string และใช้ id อ้างอิงคำขอ',
      example: 'base-00001/2569',
    },
    eligibleFactoryId: { type: 'integer', minimum: 1 },
    factoryId: { type: 'string', minLength: 1, maxLength: 64 },
    factoryRegistrationNo: pomsFactoryRegistrationSchema,
    factoryName: { type: 'string', minLength: 1, maxLength: 500 },
    formType: { type: 'string', enum: ['BASIC_INFO', 'MEASUREMENT_POINTS'] },
    status: schemaRef('PomsFactoryEditRequestStatus'),
    statusLabel: { type: 'string', minLength: 1, maxLength: 128 },
    revisionNo: {
      type: 'integer',
      minimum: 0,
      description: 'เริ่มที่ 0 และเพิ่มเป็น 1 เมื่อ resubmit ครั้งแรก',
    },
    isOpen: { type: 'boolean' },
    requestNote: {
      ...nullableStringSchema(1000),
      description:
        'คำขอ BASIC_INFO ที่ส่งใหม่หรือ resubmit มีค่า null; คำขอเก่ายังคืนหมายเหตุที่บันทึกไว้ ส่วน MEASUREMENT_POINTS ใช้ remarks/note ตามเดิม',
    },
    revisionReason: nullableStringSchema(1000),
    officerNote: nullableStringSchema(1000),
    currentContacts: {
      allOf: [schemaRef('PomsFactoryContactsSnapshot')],
      nullable: true,
      description:
        'ข้อมูลก่อนส่งคำขอรอบล่าสุด; null สำหรับคำขอเก่าหรือคำขอข้ามระบบที่ระบุขอบเขตไม่ได้ ห้ามใช้ข้อมูลล่าสุดแทนประวัติ',
    },
    proposedContacts: {
      allOf: [schemaRef('PomsFactoryContactsSnapshot')],
      nullable: true,
      description: 'ข้อมูลที่เสนอในคำขอรอบล่าสุด; คงเดิมหลังอนุมัติ',
    },
    currentFactory: schemaRef('PomsFactoryProfile'),
    proposedFactory: schemaRef('PomsFactoryProfile'),
    currentMeasurementPoints: {
      type: 'array',
      nullable: true,
      items: schemaRef('PomsMeasurementPoint'),
      description:
        'GET edit-requests/{id}: snapshot ก่อนแก้เฉพาะ connectedPointId ที่ทำคำขอ ตามกติกาจุดเป้าหมายเดียวกับ list; คงลำดับ snapshot เดิม. คำขอเก่าใช้ SNAPSHOT_DIFF ก่อน derive กลุ่มพารามิเตอร์; UNKNOWN คืน [] เมื่อมี snapshot และคง null เมื่อไม่มี snapshot. BASIC_INFO คงเดิม. การกรองนี้ไม่เปลี่ยน snapshot ที่บันทึกไว้หรือ response ของ create/resubmission/review/cancel',
    },
    proposedMeasurementPoints: {
      type: 'array',
      nullable: true,
      items: schemaRef('PomsMeasurementPoint'),
      description:
        'GET edit-requests/{id}: snapshot หลังแก้เฉพาะ connectedPointId ชุดเดียวกับ currentMeasurementPoints รวมจุดที่เลือกแต่ค่าไม่เปลี่ยนเมื่อมี SUBMITTED IDs; ไม่กรองเพียง systemType. คงลำดับ snapshot เดิมและรายละเอียดที่เสนอ. UNKNOWN คืน [] เมื่อมี snapshot และคง null เมื่อไม่มี snapshot. response ของ create/resubmission/review/cancel คง snapshot เต็มตามเดิม',
    },
    createdBy: { type: 'integer', minimum: 1 },
    submittedBy: { type: 'integer', minimum: 1 },
    reviewedBy: { type: 'integer', minimum: 1, nullable: true },
    submittedAt: { type: 'string', format: 'date-time' },
    reviewedAt: { type: 'string', format: 'date-time', nullable: true },
    approvedAt: { type: 'string', format: 'date-time', nullable: true },
    createdAt: { type: 'string', format: 'date-time' },
    updatedAt: { type: 'string', format: 'date-time' },
    events: {
      type: 'array',
      items: schemaRef('PomsFactoryEditRequestEvent'),
      description: 'เรียงจากเหตุการณ์เก่าสุดไปใหม่สุด',
    },
  },
};

const componentSchemas: Record<string, OpenApiObject> = {
  LawCategory: {
    type: 'string',
    enum: ['CEMS', 'WPMS', 'OTHER'],
    'x-enum-labels': { CEMS: 'CEMS', WPMS: 'WPMS', OTHER: 'อื่นๆ' },
  },
  LawType: {
    type: 'string',
    enum: [...LAW_TYPES, 'RULE_AND_ANNOUNCEMENT'],
    description:
      'ประเภทใน response; RULE_AND_ANNOUNCEMENT ใช้อ่านข้อมูลเดิมเท่านั้น ไม่เปลี่ยนประเภทอัตโนมัติ',
    'x-enum-labels': LAW_TYPE_LABELS,
  },
  LawInputType: {
    type: 'string',
    enum: [...LAW_TYPES],
    description:
      'ตัวเลือกตามลำดับสำหรับ POST/PUT; ไม่รับ RULE_AND_ANNOUNCEMENT (400 VALIDATION_ERROR, error.details.type) เมื่อแก้ไขรายการเดิมต้องเลือกหนึ่งใน 5 ค่านี้',
    'x-enum-labels': Object.fromEntries(LAW_TYPES.map((type) => [type, LAW_TYPE_LABELS[type]])),
  },
  LawFile: {
    type: 'object',
    additionalProperties: false,
    required: ['fileName', 'fileSize', 'mimeType', 'downloadUrl'],
    properties: {
      fileName: { type: 'string', minLength: 1, maxLength: 255 },
      fileSize: {
        type: 'integer',
        format: 'int64',
        minimum: 1,
        maximum: 10 * 1024 * 1024,
        description: 'ขนาดไฟล์หน่วย byte',
      },
      mimeType: {
        type: 'string',
        maxLength: 100,
        description: 'MIME ที่ backend กำหนดจากไฟล์ที่ผ่านการตรวจ',
      },
      downloadUrl: {
        type: 'string',
        format: 'uri-reference',
        description: 'URL สาธารณะที่ frontend ใช้ดาวน์โหลดได้โดยตรง',
      },
    },
  },
  Law: {
    type: 'object',
    additionalProperties: false,
    required: [
      'id',
      'title',
      'category',
      'categoryLabel',
      'type',
      'typeLabel',
      'publishedDate',
      'file',
      'createdAt',
      'updatedAt',
    ],
    properties: {
      id: { type: 'string', format: 'uuid' },
      title: { type: 'string', minLength: 1, maxLength: 500 },
      category: schemaRef('LawCategory'),
      categoryLabel: { type: 'string', enum: ['CEMS', 'WPMS', 'อื่นๆ'] },
      type: schemaRef('LawType'),
      typeLabel: {
        type: 'string',
        enum: Object.values(LAW_TYPE_LABELS),
      },
      publishedDate: lawRequestProperties.publishedDate,
      file: schemaRef('LawFile'),
      createdAt: { type: 'string', format: 'date-time' },
      updatedAt: { type: 'string', format: 'date-time' },
    },
    example: lawExample,
  },
  CreateLawRequest: {
    type: 'object',
    additionalProperties: false,
    required: ['title', 'category', 'type', 'publishedDate', 'file'],
    properties: {
      ...lawRequestProperties,
      file: lawBinaryFileSchema,
    },
  },
  UpdateLawRequest: {
    type: 'object',
    additionalProperties: false,
    required: ['title', 'category', 'type', 'publishedDate'],
    properties: {
      ...lawRequestProperties,
      file: lawBinaryFileSchema,
    },
  },
  LawResponse: {
    type: 'object',
    additionalProperties: false,
    required: ['success', 'data'],
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: schemaRef('Law'),
    },
    example: { success: true, data: lawExample },
  },
  LawListResponse: {
    type: 'object',
    additionalProperties: false,
    required: ['success', 'data'],
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: { type: 'array', items: schemaRef('Law') },
    },
    example: { success: true, data: [lawExample] },
  },
  FaqCategory: {
    type: 'string',
    enum: ['CEMS', 'WPMS', 'OTHER'],
    'x-enum-labels': { CEMS: 'CEMS', WPMS: 'WPMS', OTHER: 'อื่นๆ' },
  },
  FaqAttachment: {
    type: 'object',
    additionalProperties: false,
    required: ['id', 'fileName', 'fileSize', 'mimeType', 'downloadUrl'],
    properties: {
      id: { type: 'string', format: 'uuid' },
      fileName: { type: 'string', maxLength: 255 },
      fileSize: { type: 'integer', minimum: 1, maximum: 10485760 },
      mimeType: { type: 'string' },
      downloadUrl: {
        type: 'string',
        description: 'Public download route ของไฟล์ใน FAQ ที่ยังไม่ถูกลบ',
      },
    },
  },
  FaqMultipartRequest: {
    type: 'object',
    additionalProperties: false,
    required: ['question', 'answer', 'category', 'updatedDate'],
    properties: {
      ...faqRequestProperties,
      links: {
        type: 'string',
        description:
          'JSON array ของ HTTP/HTTPS URL สูงสุด 20 รายการ รายการละ 2048 ตัวอักษร ไม่มี credentials; ไม่ส่งเมื่อ PUT จะคงเดิม',
        example: '["https://example.com/a","https://example.com/b"]',
      },
      attachmentIds: {
        type: 'string',
        description:
          'JSON array ของ UUID ไฟล์เดิมที่จะเก็บ สูงสุด 10 รายการ ห้ามซ้ำ; POST ใช้ [] หรือไม่ส่ง; PUT ไม่ส่งเก็บทั้งหมด',
        example: '[]',
      },
      files: {
        type: 'array',
        maxItems: 10,
        items: { type: 'string', format: 'binary', 'x-max-size-bytes': 10485760 },
        description: `ใช้ field files ซ้ำ; ไฟล์ละ 1 byte ถึง 10 MiB รวมกับไฟล์เดิมไม่เกิน 10 ไฟล์. ${generalUploadPolicyDescription}`,
      },
    },
  },
  Faq: {
    type: 'object',
    additionalProperties: false,
    required: [
      'id',
      'question',
      'answer',
      'category',
      'categoryLabel',
      'updatedDate',
      'createdAt',
      'updatedAt',
      'links',
      'attachments',
    ],
    properties: {
      id: { type: 'string', format: 'uuid' },
      question: { type: 'string', minLength: 1, maxLength: 1000 },
      answer: { type: 'string', minLength: 1 },
      category: schemaRef('FaqCategory'),
      categoryLabel: { type: 'string', enum: ['CEMS', 'WPMS', 'อื่นๆ'] },
      updatedDate: faqRequestProperties.updatedDate,
      links: faqRequestProperties.links,
      attachments: { type: 'array', maxItems: 10, items: schemaRef('FaqAttachment') },
      createdAt: { type: 'string', format: 'date-time' },
      updatedAt: { type: 'string', format: 'date-time' },
    },
    example: faqExample,
  },
  FaqRequest: {
    type: 'object',
    additionalProperties: false,
    required: ['question', 'answer', 'category', 'updatedDate'],
    properties: faqRequestProperties,
  },
  FaqResponse: {
    type: 'object',
    additionalProperties: false,
    required: ['success', 'data'],
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: schemaRef('Faq'),
    },
    example: { success: true, data: faqExample },
  },
  FaqListResponse: {
    type: 'object',
    additionalProperties: false,
    required: ['success', 'data'],
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: { type: 'array', items: schemaRef('Faq') },
    },
    example: { success: true, data: [faqExample] },
  },
  DeletedContentResult: {
    type: 'object',
    additionalProperties: false,
    required: ['id', 'deleted'],
    properties: {
      id: { type: 'string', format: 'uuid' },
      deleted: { type: 'boolean', enum: [true] },
    },
  },
  DeletedContentResponse: {
    type: 'object',
    additionalProperties: false,
    required: ['success', 'data'],
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: schemaRef('DeletedContentResult'),
    },
    example: {
      success: true,
      data: { id: '0f2386e5-80e0-4f91-a920-586ec2d4d6cb', deleted: true },
    },
  },
  LoginRequest: {
    type: 'object',
    additionalProperties: false,
    required: ['userType', 'username', 'password'],
    properties: {
      accountType: {
        type: 'string',
        enum: ['poms', 'api'],
        description:
          'poms ตรวจเฉพาะ local; api ยังคงตรวจ local ก่อน และไป DIW เฉพาะเมื่อไม่พบ local identity; client ใหม่ควรละ field นี้',
      },
      userType: { type: 'string', enum: ['officer', 'operator', 'citizen'] },
      provider: { type: 'string', enum: ['local'], description: 'ตรวจเฉพาะบัญชี local POMS' },
      username: { type: 'string', minLength: 1, maxLength: 64 },
      departmentID: { type: 'string', minLength: 1, maxLength: 32 },
      password: {
        type: 'string',
        minLength: 1,
        maxLength: 128,
        description: 'รองรับอักขระ *; ส่งค่ารหัสผ่านเดิมไปตรวจโดยไม่ตัดอักขระนี้',
      },
    },
    description:
      'accountType=api + userType=officer ต้องมี departmentID และ username ต้องเป็นเลข 13 หลักหรือขึ้นต้น U',
  },
  AuthSessionResponse: {
    type: 'object',
    additionalProperties: true,
    required: ['user', 'permissions'],
    properties: {
      accessToken: { type: 'string', nullable: true },
      user: {
        type: 'object',
        additionalProperties: true,
        required: ['permissionMode'],
        properties: {
          permissionMode: schemaRef('PermissionMode'),
          provinceId: {
            ...nullableStringSchema(8),
            description: 'รหัสจังหวัดจากโปรไฟล์เจ้าหน้าที่ ผู้ประกอบการได้ null',
          },
          ownedFactoryIds: {
            type: 'array',
            items: { type: 'string' },
            uniqueItems: true,
            description: 'FID ของโรงงานตามสิทธิ์ปัจจุบัน คืนเฉพาะ operator persona',
            example: ['10100000000001', '10100000000002'],
          },
          ownedFactories: {
            type: 'array',
            description:
              'คืนเฉพาะ operator persona หนึ่งรายการต่อ FID ใน ownedFactoryIds รวมโรงงานที่ผูกสิทธิ์เพิ่มเติม คืน [] เมื่อไม่มีโรงงาน',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['fid', 'provinceId'],
              properties: {
                fid: { type: 'string', description: 'FID เดียวกับรายการใน ownedFactoryIds' },
                provinceId: {
                  ...nullableStringSchema(8),
                  description:
                    'รหัส provinces.id จากโรงงานเข้าข่ายที่ยังใช้งานอยู่ หรือ null เมื่อไม่พบโรงงานเข้าข่ายหรือยืนยันจังหวัดไม่ได้',
                },
              },
            },
            example: [
              { fid: '10100000000001', provinceId: '1021' },
              { fid: '10100000000002', provinceId: null },
            ],
          },
        },
      },
      permissions: schemaRef('AuthPermissionGroups'),
    },
  },
  AuthPermissionGroups: {
    type: 'object',
    required: ['chat'],
    additionalProperties: schemaRef('PermissionGroup'),
    properties: {
      chat: {
        allOf: [
          schemaRef('PermissionGroup'),
          {
            type: 'object',
            required: ['ask'],
            properties: {
              ask: {
                type: 'boolean',
                description:
                  'คืนเสมอ: true เมื่อมี effective chat:ask; false เมื่อไม่มีสิทธิ์ รวม explicit deny, custom ที่ไม่บันทึก action นี้ และบัญชีที่ไม่มีสิทธิ์ Chat ทั้งหมด. ใช้ค่าเดียวกับ GET /users/{id}; role admin ไม่ข้าม custom deny. การมี object chat ไม่ได้หมายความว่ามีสิทธิ์ Chat',
              },
            },
          },
        ],
        example: { data: 'ALL', view: true, edit: true, answer: true, ask: false },
      },
    },
  },
  PermissionMode: {
    type: 'string',
    enum: ['role_default', 'custom'],
    description:
      'role_default ใช้สิทธิ์เริ่มต้นจาก role; custom ใช้สิทธิ์รายคนที่บันทึกทั้งชุดโดยไม่รวม role fallback',
  },
  ManagedUserSummary: {
    type: 'object',
    additionalProperties: true,
    required: ['id', 'permissionMode'],
    properties: {
      id: { type: 'integer', minimum: 1 },
      permissionMode: schemaRef('PermissionMode'),
      roles: { type: 'string' },
      roleCodes: { type: 'array', items: { type: 'string' } },
      isActive: { type: 'boolean' },
    },
  },
  ManagedUserResponse: {
    type: 'object',
    additionalProperties: false,
    required: ['success', 'data'],
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: schemaRef('ManagedUserSummary'),
    },
  },
  ManagedUserListResponse: {
    type: 'object',
    additionalProperties: false,
    required: ['success', 'data', 'meta'],
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: { type: 'array', items: schemaRef('ManagedUserSummary') },
      meta: {
        type: 'object',
        additionalProperties: true,
        required: ['total'],
        properties: { total: { type: 'integer', minimum: 0 } },
      },
    },
  },
  EditablePermissionGroups: {
    ...editablePermissionGroupsSchema(false),
    description:
      'Grouped permissions ที่หน้า Permission Management ส่งได้เท่านั้น; บันทึก editable matrix ทั้งชุด action ที่ละไว้เป็นปิด; internal RBAC actions ไม่อยู่ใน schema นี้. data แสดงขอบเขตรวมของเมนู ถ้าไม่เปลี่ยนขอบเขตเมนู ให้คง scope และ qualifier ราย action เดิมที่แคบกว่า ไม่ขยายสิทธิ์เงียบ ๆ; แก้ scope ราย action ผ่าน raw GET/PUT permissions',
  },
  EditablePermissionGroupsResponse: {
    ...editablePermissionGroupsSchema(true),
    description:
      'Grouped permissions แบบเต็มสำหรับหน้า Permission Management; ทุก action เป็น boolean, scoped modules คืน estateCode เมื่อ data=IN_ESTATE และ binary modules ไม่มี location fields. data เป็นขอบเขตรวมที่แสดงเมนู ไม่ใช่การอนุญาตทุก action ด้วยขอบเขตเดียวกัน',
  },
  ManagedUserEditUser: {
    type: 'object',
    additionalProperties: false,
    required: [
      'accountType',
      'identityProvider',
      'userType',
      'username',
      'fullName',
      'department',
      'lineNameTh',
      'levelNameTh',
      'provinceName',
      'estateCode',
      'regionalAccess',
      'roles',
      'roleCodes',
      'permissionMode',
      'isActive',
      'source',
    ],
    properties: {
      accountType: { type: 'string', enum: ['poms', 'api'] },
      identityProvider: { type: 'string' },
      userType: { type: 'string', enum: ['officer', 'admin'] },
      username: { type: 'string' },
      fullName: { type: 'string' },
      department: { type: 'string', nullable: true },
      lineNameTh: { type: 'string', nullable: true },
      levelNameTh: { type: 'string', nullable: true },
      provinceName: { type: 'string', nullable: true },
      estateCode: { type: 'string', nullable: true },
      regionalAccess: {
        type: 'object',
        nullable: true,
        additionalProperties: false,
        required: ['regions'],
        properties: {
          regions: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 1 },
        },
      },
      roles: { type: 'string' },
      roleCodes: { type: 'array', minItems: 1, maxItems: 1, items: { type: 'string' } },
      permissionMode: schemaRef('PermissionMode'),
      isActive: { type: 'boolean' },
      source: { type: 'string', enum: ['api', 'created'] },
    },
  },
  ManagedUserEditResponse: {
    type: 'object',
    additionalProperties: false,
    required: ['user', 'permissions'],
    properties: {
      user: schemaRef('ManagedUserEditUser'),
      permissions: schemaRef('EditablePermissionGroupsResponse'),
    },
  },
  LegacyCreateLocalAccountRequest: {
    type: 'object',
    additionalProperties: false,
    required: ['fullName', 'username', 'password', 'roles'],
    properties: {
      fullName: { type: 'string', minLength: 1, maxLength: 255 },
      username: {
        type: 'string',
        minLength: 3,
        maxLength: 64,
        description: localUsernameDescription,
      },
      password: { type: 'string', minLength: 8, maxLength: 128 },
      department: { type: 'string', minLength: 1, maxLength: 255 },
      lineNameTh: { type: 'string', minLength: 1, maxLength: 128 },
      levelNameTh: { type: 'string', minLength: 1, maxLength: 64 },
      provinceId: { type: 'string', minLength: 1, maxLength: 32, nullable: true },
      provinceName: { type: 'string', minLength: 1, maxLength: 128, nullable: true },
      estateCode: { type: 'string', minLength: 1, maxLength: 32, nullable: true },
      regionName: { type: 'string', minLength: 1, maxLength: 128, nullable: true },
      regions: {
        type: 'array',
        maxItems: 1,
        nullable: true,
        items: { type: 'string', minLength: 1, maxLength: 128 },
      },
      regionalAccess: {
        type: 'object',
        nullable: true,
        additionalProperties: false,
        required: ['regions'],
        properties: {
          regions: {
            type: 'array',
            minItems: 1,
            maxItems: 1,
            items: { type: 'string', minLength: 1, maxLength: 128 },
          },
        },
      },
      roles: { type: 'string', minLength: 1, maxLength: 32 },
      userType: { type: 'string', enum: ['officer', 'admin'], default: 'officer' },
      isActive: { type: 'boolean', default: true },
      permissionOverrides: {
        type: 'array',
        maxItems: 200,
        items: schemaRef('PermissionOverride'),
        description:
          'ส่งอย่างชัดเจนรวม [] จะสร้าง custom snapshot ต้องมี permissions:manage; ละ field ใช้ role_default; ห้ามมี code ซ้ำกัน',
      },
    },
  },
  NestedCreateLocalAccountRequest: {
    type: 'object',
    additionalProperties: false,
    required: ['user'],
    properties: {
      user: {
        type: 'object',
        additionalProperties: false,
        required: ['fullName', 'username', 'password', 'roleCodes'],
        properties: {
          fullName: { type: 'string', minLength: 1, maxLength: 255 },
          username: {
            type: 'string',
            minLength: 3,
            maxLength: 64,
            description: localUsernameDescription,
          },
          password: { type: 'string', minLength: 8, maxLength: 128 },
          department: { type: 'string', maxLength: 255 },
          lineNameTh: { type: 'string', maxLength: 128 },
          levelNameTh: { type: 'string', maxLength: 64 },
          provinceId: { type: 'string', minLength: 1, maxLength: 32, nullable: true },
          provinceName: { type: 'string', minLength: 1, maxLength: 128, nullable: true },
          estateCode: { type: 'string', minLength: 1, maxLength: 32, nullable: true },
          regionName: { type: 'string', minLength: 1, maxLength: 128, nullable: true },
          regions: {
            type: 'array',
            maxItems: 1,
            nullable: true,
            items: { type: 'string', minLength: 1, maxLength: 128 },
          },
          regionalAccess: {
            type: 'object',
            nullable: true,
            additionalProperties: false,
            required: ['regions'],
            properties: {
              regions: {
                type: 'array',
                minItems: 1,
                maxItems: 1,
                items: { type: 'string', minLength: 1, maxLength: 128 },
              },
            },
          },
          roleCodes: {
            type: 'array',
            minItems: 1,
            maxItems: 1,
            items: { type: 'string', minLength: 1, maxLength: 32 },
          },
          userType: { type: 'string', enum: ['officer', 'admin'], default: 'officer' },
          isActive: { type: 'boolean', default: true },
        },
      },
      permissions: {
        ...schemaRef('EditablePermissionGroups'),
        description:
          'ส่งอย่างชัดเจนรวม {} จะสร้าง custom snapshot ต้องมี permissions:manage; {} คือบัญชีใหม่ไม่มีสิทธิ์รวม internal actions; ละ field ใช้ role_default',
      },
    },
  },
  CreateLocalAccountRequest: {
    oneOf: [
      schemaRef('NestedCreateLocalAccountRequest'),
      schemaRef('LegacyCreateLocalAccountRequest'),
    ],
    description:
      'แนะนำ nested user/permissions ตามหน้า Permission Management; legacy flat payload ยังรองรับเพื่อความเข้ากันได้',
  },
  OfficerProfile: {
    type: 'object',
    additionalProperties: false,
    properties: {
      posNo: { type: 'string', minLength: 1, maxLength: 255, nullable: true },
      pertypeId: { type: 'string', minLength: 1, maxLength: 255, nullable: true },
      pertype: { type: 'string', minLength: 1, maxLength: 255, nullable: true },
      positionTypeId: { type: 'string', minLength: 1, maxLength: 255, nullable: true },
      positionTypeTh: { type: 'string', minLength: 1, maxLength: 255, nullable: true },
      lineId: { type: 'string', minLength: 1, maxLength: 255, nullable: true },
      lineNameTh: { type: 'string', minLength: 1, maxLength: 255, nullable: true },
      levelId: { type: 'string', minLength: 1, maxLength: 255, nullable: true },
      levelNameTh: { type: 'string', minLength: 1, maxLength: 255, nullable: true },
      mpositionId: { type: 'string', minLength: 1, maxLength: 255, nullable: true },
      mposition: { type: 'string', minLength: 1, maxLength: 255, nullable: true },
      organizeId: { type: 'string', minLength: 1, maxLength: 255, nullable: true },
      divisionNameTh: { type: 'string', minLength: 1, maxLength: 255, nullable: true },
      departmentId: { type: 'string', minLength: 1, maxLength: 255, nullable: true },
      ministryId: { type: 'string', minLength: 1, maxLength: 255, nullable: true },
      provinceId: { type: 'string', minLength: 1, maxLength: 255, nullable: true },
      provinceName: { type: 'string', minLength: 1, maxLength: 128, nullable: true },
      estateCode: { type: 'string', minLength: 1, maxLength: 32, nullable: true },
      perStatus: { type: 'string', minLength: 1, maxLength: 255, nullable: true },
      perStatusName: { type: 'string', minLength: 1, maxLength: 255, nullable: true },
      relocationType: { type: 'string', minLength: 1, maxLength: 255, nullable: true },
      relocationName: { type: 'string', minLength: 1, maxLength: 255, nullable: true },
      regionalAccess: {
        type: 'object',
        nullable: true,
        additionalProperties: false,
        required: ['regions'],
        properties: {
          regions: {
            type: 'array',
            minItems: 1,
            maxItems: 1,
            items: { type: 'string', minLength: 1, maxLength: 128 },
          },
        },
      },
    },
  },
  CreateManagedUserRequest: {
    type: 'object',
    additionalProperties: false,
    required: ['username', 'firstName', 'lastName', 'roleCodes'],
    properties: {
      username: {
        type: 'string',
        minLength: 3,
        maxLength: 64,
        description: localUsernameDescription,
      },
      externalId: { type: 'string', minLength: 1, maxLength: 32 },
      userType: { type: 'string', enum: ['officer', 'admin'], default: 'officer' },
      prenameTh: { type: 'string', minLength: 1, maxLength: 64, nullable: true },
      firstName: { type: 'string', minLength: 1, maxLength: 128 },
      lastName: { type: 'string', minLength: 1, maxLength: 128 },
      email: { type: 'string', format: 'email', maxLength: 255, nullable: true },
      phone: { type: 'string', maxLength: 32, nullable: true },
      isActive: { type: 'boolean' },
      roleCodes: {
        type: 'array',
        minItems: 1,
        maxItems: 1,
        items: { type: 'string', minLength: 1, maxLength: 32 },
      },
      profile: schemaRef('OfficerProfile'),
    },
  },
  EditResponseUpdateRequest: {
    type: 'object',
    additionalProperties: false,
    required: ['user'],
    properties: {
      user: {
        type: 'object',
        additionalProperties: false,
        required: ['fullName', 'username', 'isActive'],
        properties: {
          accountType: { type: 'string', enum: ['poms', 'api'] },
          identityProvider: { type: 'string', minLength: 1, maxLength: 32 },
          fullName: { type: 'string', minLength: 1, maxLength: 255 },
          username: {
            type: 'string',
            minLength: 3,
            maxLength: 64,
            description: localUsernameDescription,
          },
          password: { type: 'string', minLength: 8, maxLength: 128, nullable: true },
          department: { type: 'string', maxLength: 255, nullable: true },
          lineNameTh: { type: 'string', maxLength: 128, nullable: true },
          levelNameTh: { type: 'string', maxLength: 64, nullable: true },
          provinceName: { type: 'string', maxLength: 128, nullable: true },
          estateCode: { type: 'string', maxLength: 32, nullable: true },
          regionName: { type: 'string', maxLength: 128, nullable: true },
          regions: {
            type: 'array',
            maxItems: 1,
            nullable: true,
            items: { type: 'string', minLength: 1, maxLength: 128 },
          },
          regionalAccess: {
            type: 'object',
            nullable: true,
            additionalProperties: false,
            required: ['regions'],
            properties: {
              regions: {
                type: 'array',
                minItems: 1,
                maxItems: 1,
                items: { type: 'string', minLength: 1, maxLength: 128 },
              },
            },
          },
          roles: { type: 'string', maxLength: 32, nullable: true },
          roleCodes: {
            type: 'array',
            maxItems: 1,
            items: { type: 'string', minLength: 1, maxLength: 32 },
          },
          isActive: { type: 'boolean' },
          source: { type: 'string', enum: ['api', 'created'] },
          permissionMode: {
            type: 'string',
            enum: ['role_default', 'custom'],
            description:
              'metadata จาก GET user ที่ส่งกลับได้; ไม่มีผลเปลี่ยนโหมด ใช้ permissionMode ที่ root เพื่อสั่ง reset',
          },
        },
        description: 'รองรับ contract หน้า edit user ปัจจุบัน',
      },
      permissions: schemaRef('EditablePermissionGroups'),
      permissionMode: schemaRef('PermissionMode'),
    },
  },
  LegacyUpdateManagedUserRequest: {
    type: 'object',
    additionalProperties: false,
    minProperties: 1,
    properties: {
      username: {
        type: 'string',
        minLength: 3,
        maxLength: 64,
        description: localUsernameDescription,
      },
      externalId: { type: 'string', minLength: 1, maxLength: 32 },
      userType: { type: 'string', enum: ['officer', 'admin'] },
      prenameTh: { type: 'string', minLength: 1, maxLength: 64, nullable: true },
      firstName: { type: 'string', minLength: 1, maxLength: 128 },
      lastName: { type: 'string', minLength: 1, maxLength: 128 },
      email: { type: 'string', format: 'email', maxLength: 255, nullable: true },
      phone: { type: 'string', minLength: 1, maxLength: 32, nullable: true },
      isActive: { type: 'boolean' },
      roleCodes: {
        type: 'array',
        minItems: 1,
        maxItems: 1,
        items: { type: 'string', minLength: 1, maxLength: 32 },
      },
      profile: schemaRef('OfficerProfile'),
      password: { type: 'string', minLength: 8, maxLength: 128 },
      permissionMode: schemaRef('PermissionMode'),
      permissionOverrides: {
        type: 'array',
        maxItems: 200,
        items: schemaRef('PermissionOverride'),
        description:
          'raw PATCH แทนที่ editable permissions ทั้งชุดและคง internal grants เดิมที่ไม่ได้ส่ง; ห้าม code ซ้ำ; [] ปิด editable actions. scope ที่ส่งชัดเจนมีผลตาม request รวมการขยายขอบเขต ไม่ใช้กฎคง scope ที่แคบกว่าของ grouped PATCH. scope ที่ละไว้ใช้ role default ตอนบันทึกและ resolve พื้นที่หลังเติม defaults. PUT /users/{id}/permissions ใช้แทนที่ทุก code ทั้งชุดแทน',
      },
    },
  },
  UpdateManagedUserRequest: {
    oneOf: [schemaRef('LegacyUpdateManagedUserRequest'), schemaRef('EditResponseUpdateRequest')],
    allOf: [
      {
        not: {
          required: ['permissionMode'],
          properties: { permissionMode: { enum: ['role_default'] } },
          anyOf: [{ required: ['permissions'] }, { required: ['permissionOverrides'] }],
        },
      },
      {
        anyOf: [
          {
            not: {
              required: ['permissionMode'],
              properties: { permissionMode: { enum: ['custom'] } },
            },
          },
          { required: ['permissions'] },
          { required: ['permissionOverrides'] },
        ],
      },
    ],
    description:
      'รับได้ทั้ง legacy partial payload และ payload รูปแบบหน้า edit ที่มี user/permissions. ' +
      'permissionMode ที่ root เป็น role_default เพื่อล้าง snapshot และกลับไปใช้ role ปัจจุบัน ห้ามส่งพร้อม permissions หรือ permissionOverrides; custom ต้องส่ง permissions ใน nested shape หรือ permissionOverrides ใน legacy shape ด้วย. การส่งสิทธิ์อย่างชัดเจนโดยไม่ระบุโหมดถือเป็น custom แม้ user.permissionMode ที่ echo มาจาก GET ยังเป็น role_default. Raw PATCH กำหนด scope ราย code ตาม request และคง internal grants ที่ไม่ได้ส่ง; grouped PATCH ที่ไม่เปลี่ยนขอบเขตเมนูคง scope ราย action เดิมที่แคบกว่า. เปลี่ยน role อย่างเดียวไม่เปลี่ยน custom snapshot. ' +
      menuLocationAssignmentDescription,
  },
  PermissionOverride: {
    type: 'object',
    description:
      menuLocationAssignmentDescription +
      '. ' +
      'custom legacy edit/approve ที่บันทึก scope null ใช้ scope และ qualifiers ของ saved view ของ resource เดียวกันเท่านั้น ไม่ fallback role หรือ profile; ถ้า view ถูก deny ไม่มี scope ที่ใช้ได้ หรือขาด region/province/estate qualifier ให้ไม่มี action นั้น; data-scoped view/search/export/direct_connect ที่ scope null หรือไม่ถูกต้องไม่ให้สิทธิ์',
    additionalProperties: false,
    required: ['code', 'effect'],
    properties: {
      code: { type: 'string', minLength: 1, maxLength: 64 },
      effect: { type: 'string', enum: ['allow', 'deny'] },
      scope: {
        type: 'string',
        enum: ['ALL', 'IN_REGION', 'IN_PROVINCE', 'IN_ESTATE', 'OWN_FACTORY', 'FACTORY_TYPE_88'],
        nullable: true,
        description:
          'allow ของ data-scoped code ห้ามส่ง scope: null แม้ code อยู่ใน role (400 BAD_REQUEST); ถ้าละ scope ใช้ role default ตอนบันทึกครั้งเดียว; edit/approve ที่ role default เป็น null ใช้ role view scope ของ resource เดียวกันตอนบันทึก ถ้าไม่มี scope ที่ใช้ได้ตอบ 400 BAD_REQUEST; data-scoped code นอก role ต้องส่ง scope ชัดเจน; IN_REGION/IN_PROVINCE/IN_ESTATE ต้องมี qualifier ที่ใช้ได้หลังเติม defaults และ resolve master มิฉะนั้นตอบ 400 BAD_REQUEST; binary code ใช้ null ได้; deny normalize เป็น null',
      },
      region: { type: 'string', minLength: 1, maxLength: 128, nullable: true },
      province: { type: 'string', minLength: 1, maxLength: 128, nullable: true },
      estateCode: { type: 'string', minLength: 1, maxLength: 32, nullable: true },
      estate: { type: 'string', minLength: 1, maxLength: 32, nullable: true },
    },
  },
  PermissionGroup: {
    type: 'object',
    additionalProperties: {
      oneOf: [{ type: 'boolean' }, { type: 'string', nullable: true }],
    },
    properties: {
      data: {
        type: 'string',
        enum: ['ALL', 'IN_REGION', 'IN_PROVINCE', 'IN_ESTATE', 'OWN_FACTORY', 'FACTORY_TYPE_88'],
        nullable: true,
      },
      region: { type: 'string', maxLength: 128, nullable: true },
      province: { type: 'string', maxLength: 128, nullable: true },
      estateCode: { type: 'string', maxLength: 32, nullable: true },
      estate: { type: 'string', maxLength: 32, nullable: true },
    },
    description:
      'Grouped effective permissions สำหรับ runtime/auth และ endpoint raw permission; หน้า Permission Management ใช้ EditablePermissionGroups แทน. ' +
      menuLocationAssignmentDescription,
  },
  ReplaceUserPermissionsRequest: {
    type: 'object',
    additionalProperties: false,
    required: ['permissions'],
    properties: {
      permissions: {
        type: 'array',
        maxItems: 200,
        items: schemaRef('PermissionOverride'),
        description:
          'แทนที่สิทธิ์ custom ทั้งชุด ห้ามมี code ซ้ำกัน; [] คือ custom ที่ไม่มีสิทธิ์ ไม่ใช่คืนค่า role default',
      },
    },
  },
  UserPermissionGrant: {
    type: 'object',
    additionalProperties: true,
    required: ['code', 'scope'],
    properties: {
      code: { type: 'string' },
      resource: { type: 'string' },
      action: { type: 'string' },
      description: { type: 'string', nullable: true },
      scope: { ...permissionDataScopeSchema, nullable: true },
      region: { type: 'string', nullable: true },
      provinceId: { type: 'string', nullable: true },
      provinceName: { type: 'string', nullable: true },
      estateCode: { type: 'string', nullable: true },
      effect: { type: 'string', enum: ['allow', 'deny'] },
    },
  },
  UserPermissionsResponse: {
    type: 'object',
    additionalProperties: false,
    required: ['success', 'data'],
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: {
        type: 'object',
        additionalProperties: false,
        required: [
          'userId',
          'permissionMode',
          'rolePermissions',
          'overrides',
          'effectiveScopes',
          'permissions',
        ],
        properties: {
          userId: { type: 'integer', minimum: 1 },
          permissionMode: schemaRef('PermissionMode'),
          rolePermissions: {
            type: 'array',
            items: schemaRef('UserPermissionGrant'),
            description: 'role defaults สำหรับอ้างอิง; ไม่รวมเข้า effective เมื่ออยู่ใน custom',
          },
          overrides: {
            type: 'array',
            items: schemaRef('UserPermissionGrant'),
            description: 'สิทธิ์รายคนที่บันทึกใน user_permissions; custom ใช้เป็น snapshot ทั้งชุด',
          },
          effectiveScopes: {
            type: 'object',
            additionalProperties: { ...permissionDataScopeSchema, nullable: true },
          },
          permissions: { type: 'object', additionalProperties: schemaRef('PermissionGroup') },
        },
      },
    },
  },
  CreateEligibleFactoryRequest: {
    type: 'object',
    additionalProperties: false,
    required: [
      'factoryName',
      'factoryId',
      'factoryRegistrationNo',
      'factoryClass',
      'factorySubclass',
      'address',
      'provinceName',
      'industrialEstateName',
      'longitude',
      'latitude',
      'businessActivity',
      'operationStatus',
      'capitalAmount',
      'machineryHorsepower',
      'productionCapacity',
      'wastewaterDischargeInfo',
      'boilerCount',
      'boilerSizeEach',
      'fuelUsed',
      'hasEia',
    ],
    properties: {
      factoryName: { type: 'string', minLength: 1, maxLength: 500 },
      factoryId: {
        type: 'string',
        minLength: 1,
        maxLength: 64,
        description:
          'ใช้ factoryId จาก candidate; บันทึกเป็น sourceFactoryId และ factoryRegistrationNoNew (เลขทะเบียนแบบใหม่)',
        example: '72220100125563',
      },
      factoryRegistrationNo: {
        type: 'string',
        minLength: 1,
        maxLength: 64,
        description:
          'ใช้ factoryRegistrationNo จาก candidate; บันทึกเป็น factoryRegistrationNoOld (เลขทะเบียนแบบเดิม/เลขแสดงผลที่ต้นทาง fallback ให้)',
        example: '3-60-1/43ปท',
      },
      factoryClass: { type: 'string', minLength: 1, maxLength: 64, nullable: true },
      factorySubclass: { type: 'string', minLength: 1, maxLength: 64, nullable: true },
      address: {
        type: 'string',
        minLength: 1,
        maxLength: 1000,
        nullable: true,
        description: factoryAreaWriteDescription,
      },
      provinceName: { type: 'string', minLength: 1, maxLength: 128 },
      industrialEstateName: { type: 'string', minLength: 1, maxLength: 255, nullable: true },
      longitude: { type: 'number', minimum: -180, maximum: 180, nullable: true },
      latitude: { type: 'number', minimum: -90, maximum: 90, nullable: true },
      businessActivity: { type: 'string', minLength: 1, maxLength: 4000, nullable: true },
      operationStatus: { type: 'string', minLength: 1, maxLength: 64 },
      capitalAmount: { type: 'number', nullable: true },
      machineryHorsepower: { type: 'number', nullable: true },
      productionCapacity: { type: 'string', minLength: 1, maxLength: 500, nullable: true },
      wastewaterDischargeInfo: { type: 'string', minLength: 1, maxLength: 4000, nullable: true },
      boilerCount: { type: 'integer', minimum: 0, maximum: 10000, nullable: true },
      boilerSizeEach: { type: 'string', minLength: 1, maxLength: 500, nullable: true },
      fuelUsed: { type: 'string', minLength: 1, maxLength: 500, nullable: true },
      hasEia: { type: 'boolean', nullable: true },
    },
  },
  CreateEligibleFactoryResponse: {
    type: 'object',
    required: ['success', 'data'],
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: {
        type: 'object',
        additionalProperties: true,
        description:
          'ข้อมูลโรงงานที่บันทึก พร้อมข้อมูลทั่วไปและ audit fields; ระบุ schema ฟิลด์ identity ที่ใช้ตรวจเลขทะเบียน',
        required: [
          'id',
          'sourceSystem',
          'sourceFactoryId',
          'factoryRegistrationNoNew',
          'factoryRegistrationNoOld',
        ],
        properties: {
          id: { type: 'integer', minimum: 1 },
          sourceSystem: { type: 'string', example: 'diw.fac_import' },
          sourceFactoryId: { type: 'string', nullable: true, example: '72220100125563' },
          factoryRegistrationNoNew: {
            type: 'string',
            description: 'ค่าจาก request.factoryId',
            example: '72220100125563',
          },
          factoryRegistrationNoOld: {
            type: 'string',
            nullable: true,
            description: 'ค่าจาก request.factoryRegistrationNo',
            example: '3-60-1/43ปท',
          },
        },
      },
    },
  },
  SelectedEligibleFactoriesResponse: {
    type: 'object',
    required: ['success', 'data', 'meta'],
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: true,
          description:
            'รายการโรงงานพร้อมข้อมูลทั่วไป จุดตรวจวัด และสถานะการเชื่อมต่อ; ระบุ schema ฟิลด์ identity ที่ใช้ตรวจเลขทะเบียน',
          required: ['id', 'factoryId', 'factoryRegistrationNo'],
          properties: {
            id: { type: 'integer', minimum: 1 },
            address: {
              ...nullableStringSchema(1000),
              description: factoryAddressNamesDescription,
              example: '7/507 หมู่ 6 ตำบลมาบยางพร อำเภอปลวกแดง จังหวัดระยอง 21140',
            },
            factoryId: {
              type: 'string',
              description:
                'เลขใหม่; สำหรับแถวเก่าจาก diw.fac_import ที่เลขเดิมเป็น null ใช้ sourceFactoryId ที่ไม่ว่าง',
              example: '72220100125563',
            },
            factoryRegistrationNo: {
              type: 'string',
              description:
                'เลขเดิม; fallback เป็นเลขที่เก็บใน factoryRegistrationNoNew เมื่อเลขเดิมเป็น null',
              example: '3-60-1/43ปท',
            },
          },
        },
      },
      meta: {
        type: 'object',
        required: ['total'],
        properties: { total: { type: 'integer', minimum: 0 } },
      },
    },
  },
  EligibleFactoryCandidate: {
    type: 'object',
    additionalProperties: false,
    required: [
      'factoryName',
      'factoryId',
      'factoryRegistrationNo',
      'factoryClass',
      'factorySubclass',
      'address',
      'provinceName',
      'industrialEstateName',
      'longitude',
      'latitude',
      'businessActivity',
      'operationStatus',
      'machineryHorsepower',
      'productionCapacity',
      'boilerSizeEach',
      'fuelUsed',
      'hasEia',
    ],
    properties: {
      factoryName: { type: 'string', minLength: 1, maxLength: 500 },
      factoryId: {
        type: 'string',
        minLength: 1,
        maxLength: 64,
        description: 'รหัสต้นทางของโรงงานจาก Fac60k: FID แล้ว fallback เป็น FACREG หรือ DISPFACREG',
      },
      factoryRegistrationNo: {
        type: 'string',
        minLength: 1,
        maxLength: 64,
        description: 'เลขทะเบียนสำหรับแสดง: DISPFACREG แล้ว fallback เป็น FACREG หรือ factoryId',
      },
      factoryClass: { type: 'string', minLength: 1, maxLength: 64, nullable: true },
      factorySubclass: { type: 'string', minLength: 1, maxLength: 64, nullable: true },
      address: {
        type: 'string',
        minLength: 1,
        maxLength: 1000,
        nullable: true,
        description: factoryAreaWriteDescription,
      },
      provinceName: { type: 'string', minLength: 1, maxLength: 128 },
      industrialEstateName: { type: 'string', minLength: 1, maxLength: 255, nullable: true },
      longitude: { type: 'number', minimum: -180, maximum: 180, nullable: true },
      latitude: { type: 'number', minimum: -90, maximum: 90, nullable: true },
      businessActivity: { type: 'string', minLength: 1, maxLength: 4000, nullable: true },
      operationStatus: {
        type: 'string',
        minLength: 1,
        maxLength: 64,
        enum: ['ยังไม่แจ้งประกอบ', 'แจ้งประกอบแล้ว', 'หยุดชั่วคราว'],
      },
      capitalAmount: { type: 'number', nullable: true },
      machineryHorsepower: { type: 'number', nullable: true },
      productionCapacity: { type: 'string', minLength: 1, maxLength: 500, nullable: true },
      wastewaterDischargeInfo: {
        type: 'string',
        minLength: 1,
        maxLength: 4000,
        nullable: true,
      },
      boilerCount: { type: 'integer', minimum: 0, maximum: 10000, nullable: true },
      boilerSizeEach: { type: 'string', minLength: 1, maxLength: 500, nullable: true },
      fuelUsed: { type: 'string', minLength: 1, maxLength: 500, nullable: true },
      eia: {
        type: 'string',
        enum: CONNECTION_REQUEST_EIA_ASSESSMENTS,
        nullable: true,
      },
      eiaOther: { type: 'string', minLength: 1, maxLength: 500, nullable: true },
      projectName: { type: 'string', minLength: 1, maxLength: 500, nullable: true },
      hasEia: { type: 'boolean', nullable: true },
    },
  },
  EligibleFactoryCandidateResponse: {
    type: 'object',
    additionalProperties: false,
    required: ['success', 'data'],
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: schemaRef('EligibleFactoryCandidate'),
    },
  },
  CreateEligibleFactoryAddRequest: {
    type: 'object',
    additionalProperties: false,
    required: ['factoryId', 'reason'],
    properties: {
      factoryId: {
        type: 'string',
        minLength: 1,
        maxLength: 64,
        description: 'ใช้รหัสจาก owner factory list; โรงงานจาก Fac60k ใช้ FID/เลขทะเบียนใหม่',
        example: '10120000325542',
      },
      reason: { type: 'string', minLength: 1, maxLength: 1000 },
      contactName: {
        type: 'string',
        maxLength: 255,
        nullable: true,
        description:
          'ชื่อ-นามสกุลผู้ติดต่อ ไม่บังคับ; trim ก่อนตรวจความยาว; ไม่ส่ง, null หรือข้อความว่างเก็บและคืน null ไม่เติมจากบัญชีผู้ใช้',
      },
      contactPhone: {
        type: 'string',
        maxLength: 64,
        nullable: true,
        description:
          'เบอร์โทรผู้ติดต่อ ไม่บังคับ; trim ก่อนตรวจความยาว; ไม่ส่ง, null หรือข้อความว่างเก็บและคืน null; เก็บเลขศูนย์นำหน้าและเครื่องหมาย ไม่ตรวจรูปแบบเบอร์โทร และไม่บังคับส่งคู่ contactName',
      },
    },
  },
  ReviewEligibleFactoryAddRequest: {
    oneOf: [
      {
        type: 'object',
        additionalProperties: false,
        required: ['decision'],
        properties: {
          decision: { type: 'string', enum: ['APPROVE'] },
          officerNote: { type: 'string', minLength: 1, maxLength: 1000, nullable: true },
        },
      },
      {
        type: 'object',
        additionalProperties: false,
        required: ['decision', 'officerNote'],
        properties: {
          decision: { type: 'string', enum: ['REJECT'] },
          officerNote: { type: 'string', minLength: 1, maxLength: 1000 },
        },
      },
    ],
    description:
      'officerNote ต้องมีข้อความเมื่อ decision เป็น REJECT; APPROVE ส่ง null หรือละ field ได้ ทั้งสอง decision เปลี่ยนเฉพาะสถานะคำขอและบันทึกข้อมูลการพิจารณา โดยไม่สร้าง ไม่ restore และไม่แก้ไข eligible_factories',
  },
  EligibleFactoryAddRequest: {
    type: 'object',
    additionalProperties: false,
    required: [
      'id',
      'factoryId',
      'factoryRegistrationNo',
      'factoryName',
      'provinceName',
      'reason',
      'contactName',
      'contactPhone',
      'status',
      'statusLabel',
      'eligibleFactoryId',
      'submittedBy',
      'submittedAt',
      'reviewedBy',
      'reviewedAt',
      'reviewNote',
    ],
    properties: {
      id: { type: 'integer', minimum: 1 },
      factoryId: {
        type: 'string',
        minLength: 1,
        maxLength: 64,
        description: 'รหัสโรงงานจาก owner factory list; โรงงานจาก Fac60k ใช้ FID/เลขทะเบียนใหม่',
        example: '10120000325542',
      },
      factoryRegistrationNo: {
        type: 'string',
        minLength: 1,
        maxLength: 80,
        description:
          'เลขทะเบียนสำหรับแสดงผล; ใช้เลขเดิมเมื่อมี มิฉะนั้นเลขใหม่ ไม่ใช่ factoryId เสมอไป',
        example: '3-34(3)-3/54นบ',
      },
      factoryName: { type: 'string', minLength: 1, maxLength: 500 },
      provinceName: { type: 'string', minLength: 1, maxLength: 128 },
      reason: { type: 'string', minLength: 1, maxLength: 1000 },
      contactName: {
        type: 'string',
        maxLength: 255,
        nullable: true,
        description: 'ผู้ติดต่อที่ระบุในคำขอนี้; null เมื่อไม่ระบุหรือเป็นคำขอเดิม',
      },
      contactPhone: {
        type: 'string',
        maxLength: 64,
        nullable: true,
        description: 'เบอร์โทรที่ระบุในคำขอนี้; null เมื่อไม่ระบุหรือเป็นคำขอเดิม',
      },
      status: {
        type: 'string',
        enum: ['PENDING_REVIEW', 'APPROVED', 'REJECTED'],
        'x-enum-labels': {
          PENDING_REVIEW: 'รอพิจารณา',
          APPROVED: 'อนุมัติแล้ว',
          REJECTED: 'ไม่อนุมัติ',
        },
      },
      statusLabel: { type: 'string', enum: ['รอพิจารณา', 'อนุมัติแล้ว', 'ไม่อนุมัติ'] },
      eligibleFactoryId: {
        type: 'integer',
        minimum: 1,
        nullable: true,
        description:
          'คำขอที่อนุมัติใหม่คืน null เพราะ review ไม่สร้าง ไม่ restore และไม่แก้ไข eligible_factories; ข้อมูลประวัติเดิมอาจยังมี id ที่เคย link ไว้',
      },
      submittedBy: { type: 'integer', minimum: 1 },
      submittedAt: { type: 'string', format: 'date-time' },
      reviewedBy: { type: 'integer', minimum: 1, nullable: true },
      reviewedAt: { type: 'string', format: 'date-time', nullable: true },
      reviewNote: { type: 'string', maxLength: 1000, nullable: true },
    },
  },
  EligibleFactoryAddRequestResponse: {
    type: 'object',
    additionalProperties: false,
    required: ['success', 'data'],
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: schemaRef('EligibleFactoryAddRequest'),
    },
  },
  EligibleFactoryAddRequestListResponse: {
    type: 'object',
    additionalProperties: false,
    required: ['success', 'data', 'meta'],
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: {
        type: 'array',
        items: schemaRef('EligibleFactoryAddRequest'),
      },
      meta: {
        type: 'object',
        additionalProperties: false,
        required: ['total'],
        properties: {
          total: { type: 'integer', minimum: 0 },
        },
      },
    },
  },
  OperatorFactoryMeasurementCriteriaRow: {
    type: 'object',
    additionalProperties: false,
    required: ['level', 'min', 'max'],
    properties: {
      level: { type: 'string', enum: ['normal', 'warning', 'critical'] },
      min: { type: 'number', nullable: true },
      max: { type: 'number', nullable: true },
    },
  },
  OperatorFactoryMeasurementCriteria: {
    type: 'object',
    additionalProperties: false,
    required: ['enabled', 'standardValue', 'rows'],
    properties: {
      enabled: { type: 'boolean' },
      standardValue: {
        oneOf: [{ type: 'string' }, { type: 'number' }],
        nullable: true,
      },
      rows: {
        type: 'array',
        items: schemaRef('OperatorFactoryMeasurementCriteriaRow'),
      },
    },
  },
  OperatorFactoryParameterStandard: {
    type: 'object',
    additionalProperties: false,
    required: ['parameter', 'standardCriteria', 'eiaCriteria'],
    properties: {
      parameter: {
        type: 'string',
        description: 'ชื่อพารามิเตอร์พร้อมหน่วย เช่น CO (ppm) หรือ BOD (mg/l)',
      },
      standardCriteria: {
        allOf: [schemaRef('OperatorFactoryMeasurementCriteria')],
        nullable: true,
      },
      eiaCriteria: {
        allOf: [schemaRef('OperatorFactoryMeasurementCriteria')],
        nullable: true,
      },
    },
  },
  OperatorFactoryMeasurementPoint: {
    type: 'object',
    additionalProperties: false,
    required: [
      'stationId',
      'pointName',
      'pointCode',
      'systemType',
      'parameters',
      'parameterStandards',
      'data',
    ],
    properties: {
      ...pomsManagedStatusProperties,
      stationId: { type: 'string', nullable: true },
      pointName: { type: 'string' },
      pointCode: { type: 'string', nullable: true },
      systemType: { type: 'string', enum: systemTypeValues },
      parameters: {
        type: 'array',
        items: {
          type: 'string',
          description: 'ชื่อพารามิเตอร์พร้อมหน่วย',
        },
      },
      monitoringPointStatus: { type: 'string', nullable: true },
      parameterStandards: {
        type: 'array',
        items: schemaRef('OperatorFactoryParameterStandard'),
      },
      data: {
        type: 'array',
        items: { type: 'object', additionalProperties: true },
      },
    },
  },
  OperatorFactorySystemPointCount: {
    type: 'object',
    additionalProperties: false,
    required: ['systemType', 'count'],
    properties: {
      systemType: { type: 'string', enum: systemTypeValues },
      count: { type: 'integer', minimum: 0 },
    },
  },
  OperatorFactoryOverviewRow: {
    type: 'object',
    additionalProperties: false,
    required: [
      'id',
      'eligibleFactoryId',
      'factoryId',
      'factoryName',
      'newRegistrationNo',
      'oldRegistrationNo',
      'factoryLogoUrl',
      'industryMainOrder',
      'industryMainOrderLabel',
      'industrySubOrder',
      'eia',
      'hasEia',
      'regionCode',
      'regionName',
      'provinceCode',
      'provinceName',
      'province',
      'address',
      'latitude',
      'longitude',
      'districtCode',
      'districtName',
      'industrialAreaType',
      'industrialAreaTypeLabel',
      'industrialEstateCode',
      'industrialEstateName',
      'isEligible',
      'eligibilityStatus',
      'isFavorite',
      'hasLatestHourlyMeasurement',
      'monitoringPointCountBySystem',
      'status',
      'measurementPoints',
      'pomsMembershipStatus',
      'pomsMembershipStatusLabel',
    ],
    properties: {
      id: { type: 'integer', minimum: 1, nullable: true },
      eligibleFactoryId: { type: 'integer', minimum: 1, nullable: true },
      factoryId: { type: 'string' },
      factoryName: { type: 'string' },
      newRegistrationNo: { type: 'string', nullable: true },
      oldRegistrationNo: { type: 'string', nullable: true },
      factoryLogoUrl: { type: 'string', format: 'uri', nullable: true },
      industryMainOrder: { type: 'string', nullable: true },
      industryMainOrderLabel: { type: 'string', nullable: true },
      industrySubOrder: { type: 'string', nullable: true },
      eia: {
        type: 'string',
        enum: CONNECTION_REQUEST_EIA_ASSESSMENTS,
        nullable: true,
      },
      eiaOther: {
        type: 'string',
        maxLength: 500,
        nullable: true,
        description: 'Optional nullable รายละเอียด EIA ใน canonical mode',
      },
      hasEia: { type: 'boolean', nullable: true },
      regionCode: { type: 'string', nullable: true },
      regionName: { type: 'string', nullable: true },
      provinceCode: { type: 'string', nullable: true },
      provinceName: { type: 'string', nullable: true },
      province: { type: 'string', nullable: true },
      address: { type: 'string', nullable: true },
      latitude: { type: 'string', nullable: true },
      longitude: { type: 'string', nullable: true },
      districtCode: { type: 'string', nullable: true },
      districtName: { type: 'string', nullable: true },
      industrialAreaType: {
        type: 'string',
        enum: ['INDUSTRIAL_ESTATE', 'OUTSIDE_INDUSTRIAL_ESTATE'],
        nullable: true,
      },
      industrialAreaTypeLabel: {
        type: 'string',
        enum: ['ในนิคมอุตสาหกรรม', 'นอกนิคมอุตสาหกรรม'],
        nullable: true,
      },
      industrialEstateCode: { type: 'string', nullable: true },
      industrialEstateName: { type: 'string', nullable: true },
      isEligible: { type: 'boolean' },
      eligibilityStatus: { type: 'string', enum: ['เข้าข่าย', 'ไม่เข้าข่าย'] },
      isFavorite: { type: 'boolean' },
      hasLatestHourlyMeasurement: { type: 'boolean' },
      monitoringPointCountBySystem: {
        type: 'array',
        items: schemaRef('OperatorFactorySystemPointCount'),
      },
      status: { type: 'string', enum: ['แสดง', 'ซ่อน', 'ยกเลิกการเชื่อมต่อ'] },
      measurementPoints: {
        type: 'array',
        items: schemaRef('OperatorFactoryMeasurementPoint'),
      },
      pomsMembershipStatus: {
        type: 'string',
        enum: pomsMembershipStatusValues,
        'x-enum-labels': {
          IN_POMS: 'อยู่ในระบบ POMS',
          NOT_IN_POMS: 'ยังไม่อยู่ในระบบ POMS',
        },
      },
      pomsMembershipStatusLabel: {
        type: 'string',
        enum: ['อยู่ในระบบ POMS', 'ยังไม่อยู่ในระบบ POMS'],
      },
    },
  },
  OperatorFactoryOverviewResponse: {
    type: 'object',
    additionalProperties: false,
    required: ['success', 'data', 'meta'],
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: {
        type: 'array',
        items: schemaRef('OperatorFactoryOverviewRow'),
      },
      meta: {
        type: 'object',
        additionalProperties: false,
        required: ['total', 'summary'],
        properties: {
          total: { type: 'integer', minimum: 0 },
          summary: {
            type: 'object',
            additionalProperties: false,
            required: ['all', 'inPoms', 'connectionInProgress', 'notConnected'],
            properties: {
              all: { type: 'integer', minimum: 0 },
              inPoms: { type: 'integer', minimum: 0 },
              connectionInProgress: { type: 'integer', minimum: 0 },
              notConnected: { type: 'integer', minimum: 0 },
            },
          },
        },
      },
    },
    example: operatorFactoryOverviewExample,
  },
  FavoriteRequest: {
    type: 'object',
    additionalProperties: false,
    required: ['isFavorite'],
    properties: {
      isFavorite: { type: 'boolean' },
    },
  },
  PomsFactoryEditableProfileRequest: {
    type: 'object',
    additionalProperties: false,
    minProperties: 1,
    description:
      'แก้ไขได้เฉพาะ eia, eiaOther, projectName, factoryFrontPhotos, factoryLogo, latitude, longitude, contactPersons, notificationEmails และ officerNotificationEmails โดยต้องส่งอย่างน้อยหนึ่ง field; field ที่ไม่ส่งคงค่าเดิม ส่วน null ใช้ล้าง nullable field. latitude และ longitude ต้องส่งมาคู่กัน; ไม่รับ factoryName, address, factoryAddress, remarks หรือ note',
    anyOf: [
      { required: ['eia'] },
      { required: ['eiaOther'] },
      { required: ['projectName'] },
      { required: ['factoryFrontPhotos'] },
      { required: ['factoryLogo'] },
      { required: ['latitude'] },
      { required: ['longitude'] },
      { required: ['contactPersons'] },
      { required: ['notificationEmails'] },
      { required: ['officerNotificationEmails'] },
    ],
    properties: {
      formType: {
        type: 'string',
        enum: ['BASIC_INFO'],
        description: 'Optional เพื่อรองรับ client เดิม; omitted จะตีความเป็น BASIC_INFO',
      },
      ...pomsFactoryEditableProfileProperties,
      ...pomsFactoryContactProperties,
    },
    example: pomsFactoryEditRequestExample,
  },
  PomsFactoryMeasurementPointPatchRequest: {
    type: 'object',
    additionalProperties: false,
    required: ['connectedPointId'],
    minProperties: 1,
    description:
      'ต้องส่ง connectedPointId และอย่างน้อยหนึ่ง field ที่อนุญาตให้แก้ไข เว้นแต่ส่ง contactPersons, notificationEmails หรือ officerNotificationEmails ที่ root ซึ่งใช้ connectedPointId อย่างเดียวเพื่อเลือกระบบได้; field ที่ไม่ส่งคงค่าเดิม',
    properties: {
      officerNotificationEmails: {
        type: 'array',
        maxItems: 20,
        items: { type: 'string', format: 'email', maxLength: 254 },
        description:
          'อีเมลเจ้าหน้าที่ของจุดนี้; trim, lowercase และตัดซ้ำ. ไม่ส่ง = คงเดิม, [] = ล้างรายชื่อ, null ไม่ได้. ใช้ค่าใหม่เมื่อคำขออนุมัติแล้ว',
      },
      connectedPointId: { type: 'integer', minimum: 1 },
      pointName: { type: 'string', minLength: 1, maxLength: 255 },
      monitoringPointStatus: {
        type: 'string',
        nullable: true,
        enum: [...MONITORING_POINT_STATUSES],
      },
      details: {
        allOf: [schemaRef('MeasurementPointDetails')],
        nullable: true,
        description:
          'ละ details เพื่อคงค่าเดิมทั้งก้อน ส่ง null เพื่อล้างรายละเอียดอื่นโดยคง eligibleParameters และพารามิเตอร์ที่เชื่อมต่อไว้ เมื่อส่งออบเจ็กต์และละ eligibleParameters จะคงรายการที่เข้าข่ายเดิม ส่ง eligibleParameters: [] เพื่อล้างรายการนี้. requestedParameters เป็นพารามิเตอร์เป้าหมายหลังอนุมัติ: string[] ไม่ซ้ำ (ไม่แยกตัวพิมพ์), [] = ล้างทั้งหมด, ห้าม null และตัวเลือก ไม่มี/ได้รับการยกเว้นทั้งหมด. Approval อัปเดต parameters_json และเลิกใช้ช่องอุปกรณ์ที่ถูกถอดออก พารามิเตอร์ใหม่ต้องตั้ง Address ID จริง',
        properties: {
          requestedParameters: {
            type: 'array',
            maxItems: 100,
            uniqueItems: true,
            items: { type: 'string', minLength: 1, maxLength: 255 },
          },
        },
      },
      documentsAndImages: {
        type: 'array',
        maxItems: 50,
        items: schemaRef('RequestDocumentImage'),
      },
      measurementInstruments: {
        allOf: [schemaRef('MeasurementInstruments')],
        nullable: true,
        description: 'Optional; omitted = คงค่าเดิม, null = ล้างค่า',
      },
    },
  },
  PomsFactoryEditableMeasurementPointsRequest: {
    type: 'object',
    additionalProperties: false,
    required: ['formType', 'measurementPoints'],
    description:
      'รองรับข้อมูลทั่วไปของโรงงานและข้อมูลติดต่อเช่นเดียวกับ BASIC_INFO ควบคู่กับจุดตรวจวัด. ถ้าแก้ข้อมูลติดต่อ ต้องเลือกจุดจากระบบเดียว; contact fields ที่ root มีผลกับ active points ทั้งระบบที่เลือก. ต้องมีการเปลี่ยนแปลงอย่างน้อยหนึ่งส่วน; อนุมัติข้อมูลโรงงาน จุดตรวจวัด และข้อมูลติดต่อใน transaction เดียวกัน. ถ้าข้อมูลติดต่อเปลี่ยนหลังยื่นคำขอ ตอบ 409 CONFLICT โดยไม่บันทึก; resubmit อ่านค่าปัจจุบันใหม่',
    properties: {
      formType: {
        type: 'string',
        enum: ['MEASUREMENT_POINTS'],
      },
      ...pomsFactoryEditableProfileProperties,
      ...pomsFactoryContactProperties,
      measurementPoints: {
        type: 'array',
        minItems: 1,
        maxItems: 100,
        items: schemaRef('PomsFactoryMeasurementPointPatchRequest'),
      },
      remarks: {
        ...nullableStringSchema(1000),
        description:
          'Canonical field ตรงกับแบบคำขอเชื่อมต่อ; response workflow แสดงเป็น requestNote',
      },
      note: {
        ...nullableStringSchema(1000),
        deprecated: true,
        description:
          'Legacy alias ของ remarks; ถ้าส่งทั้งคู่ค่าต้องตรงกัน. response workflow แสดงเป็น requestNote',
      },
    },
    example: pomsFactoryMeasurementPointEditRequestExample,
  },
  PomsFactoryEditSubmissionRequest: {
    oneOf: [
      schemaRef('PomsFactoryEditableProfileRequest'),
      schemaRef('PomsFactoryEditableMeasurementPointsRequest'),
    ],
  },
  PomsFactoryDocumentImageUploadRequest: {
    type: 'object',
    additionalProperties: false,
    required: ['file'],
    description:
      'รับ binary file หนึ่งไฟล์ต่อ request; title, description และ link เป็น metadata optional',
    'x-max-files': 1,
    properties: {
      file: {
        type: 'string',
        format: 'binary',
        description: `ไฟล์ทั่วไป 1 byte ถึง 5 MiB. ${generalUploadPolicyDescription}`,
        'x-min-size-bytes': 1,
        'x-max-size-bytes': 5242880,
        'x-antivirus-enabled': false,
      },
      title: {
        type: 'string',
        maxLength: 255,
        nullable: true,
        description: 'Optional; omitted หรือค่าว่างใช้ค่าเริ่มต้น "เอกสารและรูปภาพ"',
      },
      description: {
        type: 'string',
        maxLength: 1000,
        nullable: true,
        description: 'Optional; omitted หรือค่าว่างคืนเป็น null',
      },
      link: {
        type: 'string',
        format: 'uri',
        maxLength: 2048,
        nullable: true,
        pattern: '^https?://',
        description: 'Optional reference URL; รองรับเฉพาะ absolute http/https URL',
      },
    },
  },
  PomsFactoryUploadedDocumentImage: {
    type: 'object',
    additionalProperties: false,
    required: ['title', 'description', 'link', 'fileName', 'fileUrl', 'fileType', 'fileSize'],
    properties: {
      title: { type: 'string', minLength: 1, maxLength: 255 },
      description: { type: 'string', maxLength: 1000, nullable: true },
      link: {
        type: 'string',
        format: 'uri',
        maxLength: 2048,
        pattern: '^https?://',
        nullable: true,
      },
      fileName: { type: 'string', minLength: 1, maxLength: 255 },
      fileUrl: {
        type: 'string',
        format: 'uri',
        maxLength: 2048,
        pattern: '^https?://',
      },
      fileType: {
        type: 'string',
        maxLength: 128,
        description: 'MIME ที่ backend กำหนด; ชนิดไม่รู้จักใช้ application/octet-stream',
      },
      fileSize: { type: 'integer', minimum: 1, maximum: 5242880 },
    },
    example: pomsFactoryDocumentImageExample,
  },
  PomsFactoryDocumentImageResponse: {
    type: 'object',
    additionalProperties: false,
    required: ['success', 'data'],
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: schemaRef('PomsFactoryUploadedDocumentImage'),
    },
    example: {
      success: true,
      data: pomsFactoryDocumentImageExample,
    },
  },
  PomsFactoryEditReviewRequest: {
    type: 'object',
    additionalProperties: false,
    required: ['decision'],
    properties: {
      decision: { type: 'string', enum: pomsFactoryEditDecisionValues },
      revisionReason: {
        type: 'string',
        minLength: 1,
        maxLength: 1000,
        nullable: true,
        description: 'Required เมื่อ decision = REQUEST_REVISION',
      },
      officerNote: {
        type: 'string',
        maxLength: 1000,
        nullable: true,
        description: 'Optional ทุก decision รวม REJECT; ส่ง null ค่าว่าง หรือละ field ได้',
      },
    },
    example: pomsFactoryEditReviewExample,
  },
  PomsFactoryProfile: {
    type: 'object',
    additionalProperties: false,
    required: [
      'eligibleFactoryId',
      'factoryId',
      'factoryRegistrationNo',
      'factoryName',
      'industryMainOrder',
      'industryMainOrderLabel',
      'industrySubOrder',
      'businessActivity',
      'factoryAddress',
      'provinceName',
      'industrialEstateName',
      'latitude',
      'longitude',
      'eia',
      'eiaOther',
      'projectName',
      'factoryFrontPhotos',
      'factoryLogo',
      'updatedAt',
    ],
    properties: {
      eligibleFactoryId: { type: 'integer', minimum: 1 },
      factoryId: { type: 'string', minLength: 1, maxLength: 64 },
      factoryRegistrationNo: pomsFactoryRegistrationSchema,
      factoryName: { type: 'string', minLength: 1, maxLength: 500 },
      industryMainOrder: {
        ...nullableStringSchema(128),
        description:
          'ลำดับประเภทโรงงานหลักจาก eligible_factories.factory_type_sequence ใน legacy mode หรือข้อมูลทั่วไปหลักร่วมกับเข้าข่ายใน canonical mode',
      },
      industryMainOrderLabel: {
        ...nullableStringSchema(500),
        description: 'ข้อความแสดงผลที่สร้างจากลำดับประเภทโรงงานหลักที่ normalize แล้ว',
      },
      industrySubOrder: {
        ...nullableStringSchema(128),
        description:
          'ลำดับประเภทย่อยจาก eligible_factories.factory_type_sequence ใน legacy mode หรือข้อมูลทั่วไปหลักร่วมกับเข้าข่ายใน canonical mode',
      },
      businessActivity: {
        ...nullableStringSchema(4000),
        description:
          'การประกอบกิจการจาก eligible_factories.business_activity ใน legacy mode หรือข้อมูลทั่วไปหลักร่วมกับเข้าข่ายใน canonical mode',
      },
      factoryAddress: {
        ...nullableStringSchema(1000),
        description: factoryAddressNamesDescription,
        example: '7/507 หมู่ 6 ตำบลมาบยางพร อำเภอปลวกแดง จังหวัดระยอง 21140',
      },
      provinceName: { ...nullableStringSchema(128), description: factoryAreaReadDescription },
      industrialEstateName: nullableStringSchema(255),
      latitude: { type: 'number', minimum: -90, maximum: 90, nullable: true },
      longitude: { type: 'number', minimum: -180, maximum: 180, nullable: true },
      eia: {
        type: 'string',
        enum: ['มี', 'ไม่มี', 'มี IEE', 'มี EIA', 'มี EHIA', 'อื่นๆ'],
        nullable: true,
      },
      eiaOther: nullableStringSchema(500),
      projectName: nullableStringSchema(500),
      factoryFrontPhotos: {
        type: 'array',
        maxItems: 10,
        items: schemaRef('RequestDocumentImage'),
      },
      factoryLogo: {
        allOf: [schemaRef('RequestDocumentImage')],
        nullable: true,
      },
      updatedAt: {
        type: 'string',
        format: 'date-time',
        description:
          'เวลาแก้ข้อมูลทั่วไปโรงงานล่าสุด; canonical mode ใช้เวลา profile แยกจากการแก้จุดตรวจวัด ไม่ใช่ revision ที่ client ต้องส่ง',
      },
    },
  },
  PomsFactorySummary: {
    allOf: [
      schemaRef('PomsFactoryProfile'),
      {
        type: 'object',
        required: ['systemTypes', 'measurementPointCount', 'pendingEditRequestCount'],
        properties: {
          systemTypes: {
            type: 'array',
            minItems: 1,
            maxItems: 2,
            uniqueItems: true,
            items: { type: 'string', enum: systemTypeValues },
          },
          measurementPointCount: { type: 'integer', minimum: 0 },
          pendingEditRequestCount: { type: 'integer', minimum: 0 },
        },
      },
    ],
  },
  PomsMeasurementPoint: {
    type: 'object',
    additionalProperties: false,
    required: [
      'connectedPointId',
      'sourceMeasurementPointId',
      'eligibleFactoryId',
      'factoryId',
      'factoryName',
      'systemType',
      'pointName',
      'pointCode',
      'pointType',
      'parameters',
      'monitoringPointStatus',
      'details',
      'documentsAndImages',
      'measurementInstruments',
      'updatedAt',
    ],
    properties: {
      ...pomsManagedStatusProperties,
      officerNotificationEmails: {
        type: 'array',
        maxItems: 20,
        items: { type: 'string', format: 'email', maxLength: 254 },
        description:
          'อีเมลเจ้าหน้าที่ของจุดนี้; trim, lowercase และตัดซ้ำ. ไม่ส่ง = คงเดิม, [] = ล้างรายชื่อ, null ไม่ได้. ใช้ค่าใหม่เมื่อคำขออนุมัติแล้ว',
      },
      connectedPointId: { type: 'integer', minimum: 1 },
      sourceMeasurementPointId: { type: 'integer', minimum: 1 },
      eligibleFactoryId: { type: 'integer', minimum: 1 },
      factoryId: { type: 'string', minLength: 1, maxLength: 64 },
      factoryName: { type: 'string', minLength: 1, maxLength: 500 },
      systemType: { type: 'string', enum: systemTypeValues },
      pointName: { type: 'string', minLength: 1, maxLength: 255 },
      pointCode: nullableStringSchema(64),
      pointType: { type: 'string', enum: ['STACK', 'WASTEWATER', 'OTHER'] },
      parameters: {
        type: 'array',
        maxItems: 100,
        items: {
          type: 'string',
          minLength: 1,
          maxLength: 255,
          description: 'ชื่อพารามิเตอร์สำหรับแสดงผลพร้อมหน่วย เช่น CO (ppm)',
        },
      },
      monitoringPointStatus: { type: 'string', nullable: true },
      details: { type: 'object', nullable: true, additionalProperties: true },
      documentsAndImages: {
        type: 'array',
        maxItems: 50,
        items: schemaRef('RequestDocumentImage'),
      },
      measurementInstruments: { type: 'object', nullable: true, additionalProperties: true },
      updatedAt: {
        type: 'string',
        format: 'date-time',
        description: 'เวลาแก้ข้อมูลจุดตรวจวัดล่าสุด ใช้แยกจาก updatedAt ของข้อมูลทั่วไปโรงงาน',
      },
    },
  },
  PomsFactoryDetail: {
    allOf: [
      schemaRef('PomsFactorySummary'),
      {
        type: 'object',
        required: ['measurementPoints'],
        properties: {
          ...pomsManagedStatusProperties,
          measurementPoints: {
            type: 'array',
            items: schemaRef('PomsMeasurementPoint'),
            description:
              'จุดตรวจวัด current/live สำหรับแสดงผลและใช้เป็นฐานของฟอร์ม MEASUREMENT_POINTS',
          },
        },
      },
    ],
  },
  PomsFactoryEditRequestStatus: {
    type: 'string',
    enum: pomsFactoryEditRequestStatusValues,
    'x-enum-labels': {
      PENDING_REVIEW: 'รอพิจารณา',
      REVISION_REQUESTED: 'ส่งกลับให้แก้ไข',
      REVISED_PENDING_REVIEW: 'แก้ไขแล้ว รอพิจารณา',
      APPROVED: 'อนุมัติแล้ว',
      REJECTED: 'ไม่อนุมัติ',
      CANCELLED: 'ยกเลิก',
    },
  },
  PomsFactoryEditRequestEvent: {
    type: 'object',
    additionalProperties: false,
    required: [
      'id',
      'action',
      'fromStatus',
      'toStatus',
      'note',
      'actorUserId',
      'actorName',
      'createdAt',
    ],
    properties: {
      id: { type: 'integer', minimum: 1 },
      action: {
        type: 'string',
        enum: ['SUBMIT', 'REQUEST_REVISION', 'RESUBMIT', 'APPROVE', 'REJECT', 'CANCEL'],
      },
      fromStatus: {
        allOf: [schemaRef('PomsFactoryEditRequestStatus')],
        nullable: true,
      },
      toStatus: schemaRef('PomsFactoryEditRequestStatus'),
      note: nullableStringSchema(1000),
      actorUserId: { type: 'integer', minimum: 1 },
      actorName: {
        type: 'string',
        nullable: true,
        description:
          'ชื่อผู้ทำ action จาก users.first_name และ users.last_name ณ เวลาอ่าน โดย trim แต่ละส่วนแล้วเชื่อมส่วนที่มีค่าด้วยช่องว่างหนึ่งตัว; ไม่ใช่ snapshot และอาจเปลี่ยนตามข้อมูลผู้ใช้. คืน null เมื่อไม่มีชื่อหรือไม่พบผู้ใช้ โดยยังคง event และ actorUserId',
        example: 'สมชาย ใจดี',
      },
      createdAt: { type: 'string', format: 'date-time' },
    },
    example: {
      id: 2,
      action: 'REQUEST_REVISION',
      fromStatus: 'PENDING_REVIEW',
      toStatus: 'REVISION_REQUESTED',
      note: 'กรุณาแนบภาพด้านหน้าโรงงานล่าสุด',
      actorUserId: 77,
      actorName: 'สมชาย ใจดี',
      createdAt: '2026-08-24T03:00:00.000Z',
    },
  },
  PomsFactoryContactsSnapshot: {
    type: 'object',
    additionalProperties: false,
    required: ['systemType', 'contactPersons', 'notificationEmails', 'officerNotificationEmails'],
    properties: {
      systemType: {
        type: 'string',
        enum: ['CEMS', 'WPMS'],
        nullable: true,
        description: 'null = ทั้งโรงงาน; ค่า CEMS/WPMS = ระบบที่เลือก',
      },
      contactPersons: { type: 'array', items: schemaRef('ContactPerson') },
      notificationEmails: { type: 'array', items: { type: 'string', format: 'email' } },
      officerNotificationEmails: {
        type: 'array',
        uniqueItems: true,
        items: { type: 'string', format: 'email' },
        description:
          'รวมรายชื่อในขอบเขตแบบไม่ซ้ำ; รายจุดอ่าน currentMeasurementPoints/proposedMeasurementPoints',
      },
    },
    example: {
      systemType: 'CEMS',
      contactPersons: [],
      notificationEmails: ['factory@example.com'],
      officerNotificationEmails: ['officer@example.com'],
    },
  },
  PomsFactoryEditRequest: pomsFactoryEditRequestSchema,
  PomsFactoryEditRequestDetail: {
    ...pomsFactoryEditRequestSchema,
    required: [
      ...(pomsFactoryEditRequestSchema.required as string[]),
      'contactPersons',
      'notificationEmails',
      'officerNotificationEmails',
      'informationProviderName',
      'informationProviderPosition',
    ],
    properties: {
      ...(pomsFactoryEditRequestSchema.properties as OpenApiObject),
      contactPersons: {
        type: 'array',
        maxItems: 20,
        items: schemaRef('ContactPerson'),
        description:
          'ใช้ proposedContacts.contactPersons เมื่อมี snapshot; คำขอเก่า fallback ข้อมูลติดต่อปัจจุบัน',
      },
      notificationEmails: {
        type: 'array',
        maxItems: 20,
        items: { type: 'string', format: 'email', maxLength: 255 },
        description:
          'ใช้ proposedContacts.notificationEmails เมื่อมี snapshot; คำขอเก่า fallback ข้อมูลติดต่อปัจจุบัน',
      },
      officerNotificationEmails: {
        type: 'array',
        maxItems: 20,
        items: { type: 'string', format: 'email', maxLength: 255 },
        description:
          'ใช้ proposedContacts.officerNotificationEmails เมื่อมี snapshot; คำขอเก่าใช้ proposed points แล้ว fallback source',
      },
      informationProviderName: {
        ...nullableStringSchema(255),
        description:
          'ชื่อผู้ให้ข้อมูลหรือผู้รับมอบอำนาจจาก source connection request; null เมื่อไม่มีค่า',
      },
      informationProviderPosition: {
        ...nullableStringSchema(255),
        description:
          'ตำแหน่งผู้ให้ข้อมูลจาก source connection request เดียวกับชื่อ; null เมื่อไม่มีค่า',
      },
    },
  },
  PomsFactoryDetailResponse: {
    type: 'object',
    additionalProperties: false,
    required: ['success', 'data'],
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: schemaRef('PomsFactoryDetail'),
    },
  },
  PomsEditRequestTargetPoint: {
    type: 'object',
    additionalProperties: false,
    required: ['connectedPointId', 'systemType', 'pointCode', 'pointName'],
    properties: {
      connectedPointId: { type: 'integer', minimum: 1 },
      systemType: { type: 'string', enum: ['CEMS', 'WPMS'] },
      pointCode: nullableStringSchema(64),
      pointName: { type: 'string' },
    },
  },
  PomsFactoryEditRequestSummary: {
    type: 'object',
    additionalProperties: false,
    required: [
      'id',
      'requestNo',
      'eligibleFactoryId',
      'factoryId',
      'factoryRegistrationNo',
      'factoryName',
      'provinceName',
      'formType',
      'status',
      'statusLabel',
      'revisionNo',
      'isOpen',
      'submittedBy',
      'submittedAt',
      'createdAt',
      'updatedAt',
      'targetMeasurementPoints',
      'targetMeasurementPointsSource',
    ],
    properties: {
      ...Object.fromEntries(
        [
          'id',
          'requestNo',
          'eligibleFactoryId',
          'factoryId',
          'factoryRegistrationNo',
          'factoryName',
          'formType',
          'status',
          'statusLabel',
          'revisionNo',
          'isOpen',
          'submittedBy',
          'submittedAt',
          'createdAt',
          'updatedAt',
        ].map((key) => [
          key,
          (pomsFactoryEditRequestSchema.properties as Record<string, unknown>)[key],
        ]),
      ),
      provinceName: {
        ...nullableStringSchema(128),
        description: 'จังหวัดจาก active eligible metadata; null เมื่อไม่มีข้อมูล',
      },
      targetMeasurementPoints: {
        type: 'array',
        items: schemaRef('PomsEditRequestTargetPoint'),
        description:
          'จุดจาก ID ที่ส่งใน create/resubmission ล่าสุด ไม่ใช่ทุกจุดของโรงงาน; BASIC_INFO หรือไม่ทราบเป้าหมายคืน []',
      },
      targetMeasurementPointsSource: {
        type: 'string',
        enum: ['SUBMITTED', 'SNAPSHOT_DIFF', 'UNKNOWN', 'NOT_APPLICABLE'],
        description:
          'SUBMITTED = ID ที่บันทึกจาก payload ล่าสุด; SNAPSHOT_DIFF = อนุมานจุดที่เปลี่ยนจาก snapshot เก่า อาจไม่ครบจุดที่ส่งค่าเดิม; UNKNOWN = หลักฐานไม่พอ/ไม่สมบูรณ์ ห้ามเลือกจุดแรกแทน; NOT_APPLICABLE = BASIC_INFO',
      },
    },
    example: {
      id: 48,
      requestNo: 'point-00024/2569',
      eligibleFactoryId: 7,
      factoryId: 'factory-001',
      factoryRegistrationNo: 'old-001',
      factoryName: 'โรงงานตัวอย่าง',
      provinceName: 'กรุงเทพมหานคร',
      formType: 'MEASUREMENT_POINTS',
      status: 'PENDING_REVIEW',
      statusLabel: 'รอพิจารณา',
      revisionNo: 0,
      isOpen: true,
      submittedBy: 42,
      submittedAt: '2026-09-18T00:00:00.000Z',
      createdAt: '2026-09-18T00:00:00.000Z',
      updatedAt: '2026-09-18T00:00:00.000Z',
      targetMeasurementPoints: [
        {
          connectedPointId: 10021,
          systemType: 'CEMS',
          pointCode: 'S0915',
          pointName: 'Unit 4500 (Waste Gas)',
        },
      ],
      targetMeasurementPointsSource: 'SUBMITTED',
    },
  },
  PomsFactoryEditRequestsResponse: {
    type: 'object',
    additionalProperties: false,
    required: ['success', 'data', 'meta'],
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: { type: 'array', items: schemaRef('PomsFactoryEditRequestSummary') },
      meta: {
        type: 'object',
        additionalProperties: false,
        required: ['total'],
        properties: { total: { type: 'integer', minimum: 0 } },
      },
    },
  },
  PomsFactoryEditRequestResponse: {
    type: 'object',
    additionalProperties: false,
    required: ['success', 'data'],
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: schemaRef('PomsFactoryEditRequest'),
    },
  },
  PomsFactoryEditRequestDetailResponse: {
    type: 'object',
    additionalProperties: false,
    required: ['success', 'data'],
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: schemaRef('PomsFactoryEditRequestDetail'),
    },
  },
  DeviceConnectionChannel: {
    type: 'object',
    additionalProperties: true,
    required: ['dataType'],
    properties: {
      addressId: { type: 'number', nullable: true },
      dataType: { type: 'string', minLength: 1 },
      unit: { type: 'string', nullable: true },
      valueRange: {
        type: 'object',
        nullable: true,
        additionalProperties: true,
        properties: {
          min: { type: 'number', nullable: true },
          max: { type: 'number', nullable: true },
        },
      },
      alertLow: { type: 'number', nullable: true },
      alertHigh: { type: 'number', nullable: true },
      testMode: {
        type: 'boolean',
        nullable: true,
        default: false,
        description:
          'คง field เพื่อรองรับ client เดิม; รับ boolean true/false หรือ null และ normalize ค่าที่ใช้งานและบันทึกใหม่เป็น false เสมอ เพราะเลิกใช้ Test mode',
      },
      valueFormat: {
        type: 'string',
        nullable: true,
        description: 'เช่น MEASUREMENT_VALUE, CURRENT, VOLTAGE, 16bit; ไม่จำกัด enum',
        example: '16bit',
      },
      scaleMin: { type: 'number', nullable: true, default: null },
      scaleMax: { type: 'number', nullable: true, default: null },
      gain: { type: 'number', nullable: true, default: null },
      offset: { type: 'number', nullable: true },
      oxygenCorrection7Percent: {
        type: 'boolean',
        default: false,
        example: true,
        description: 'เปิดการคำนวณ O₂ 7% ใน Worker สำหรับพารามิเตอร์นี้ ละฟิลด์ใช้ false',
      },
      encoding: { type: 'string', nullable: true },
      status: { type: 'string', enum: parameterStatusValues, nullable: true },
    },
  },
  StatusSchedule: {
    type: 'object',
    additionalProperties: true,
    required: ['selectedParameters', 'startAt', 'endAt', 'status'],
    properties: {
      selectedParameters: {
        type: 'array',
        minItems: 1,
        maxItems: 200,
        items: { type: 'string', minLength: 1, maxLength: 128 },
      },
      startAt: {
        type: 'string',
        pattern: '^\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}:\\d{2}$',
      },
      endAt: {
        type: 'string',
        pattern: '^\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}:\\d{2}$',
      },
      status: { type: 'string', enum: parameterStatusValues },
    },
  },
  StatusManagement: {
    type: 'object',
    nullable: true,
    additionalProperties: true,
    properties: {
      selectedParameters: {
        type: 'array',
        maxItems: 200,
        items: { type: 'string', minLength: 1, maxLength: 128 },
        nullable: true,
      },
      startAt: {
        type: 'string',
        pattern: '^\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}:\\d{2}$',
        nullable: true,
      },
      endAt: {
        type: 'string',
        pattern: '^\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}:\\d{2}$',
        nullable: true,
      },
      status: { type: 'string', enum: parameterStatusValues, nullable: true },
      schedules: {
        type: 'array',
        maxItems: 100,
        items: schemaRef('StatusSchedule'),
        nullable: true,
      },
    },
    description:
      'startAt/endAt ต้องส่งคู่กันและช่วงเวลาใน schedules ต้องไม่ overlap สำหรับ parameter เดียวกัน',
  },
  DeviceConnectionConfig: {
    type: 'object',
    additionalProperties: false,
    required: ['stationId', 'protocol'],
    properties: {
      stationId: {
        type: 'string',
        minLength: 1,
        maxLength: 64,
      },
      deviceCode: { type: 'string', minLength: 1, maxLength: 64, nullable: true },
      protocol: { type: 'string', enum: protocolValues },
      settings: { type: 'object', nullable: true, default: {}, additionalProperties: true },
      channels: {
        type: 'array',
        maxItems: 200,
        nullable: true,
        default: [],
        items: schemaRef('DeviceConnectionChannel'),
      },
      statusManagement: schemaRef('StatusManagement'),
    },
  },
  DeviceConnectionConfigRequest: {
    oneOf: [
      schemaRef('DeviceConnectionConfig'),
      {
        type: 'object',
        additionalProperties: false,
        required: ['configs'],
        properties: {
          configs: {
            type: 'array',
            minItems: 1,
            maxItems: 50,
            items: schemaRef('DeviceConnectionConfig'),
          },
        },
      },
      {
        type: 'object',
        additionalProperties: false,
        required: ['config'],
        description: 'Structured frontend form wrapper',
        properties: { config: schemaRef('StructuredDeviceConnectionForm') },
      },
    ],
  },
  MonitoringPointAttachmentUploadRequest: {
    type: 'object',
    additionalProperties: false,
    required: ['file'],
    properties: {
      file: {
        type: 'string',
        format: 'binary',
        description: `ไฟล์ทั่วไป 1 byte ถึง 10 MiB. ${generalUploadPolicyDescription}`,
      },
    },
  },
  MonitoringPointAttachmentUploadResponse: {
    type: 'object',
    required: ['success', 'data'],
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: {
        type: 'object',
        required: ['uploadToken', 'fileName', 'fileType', 'fileSize', 'expiresAt'],
        properties: {
          uploadToken: { type: 'string', pattern: '^[A-Za-z0-9_-]{43}$' },
          fileName: { type: 'string', maxLength: 255 },
          fileType: { type: 'string', maxLength: 128 },
          fileSize: { type: 'integer', minimum: 1, maximum: 10485760 },
          expiresAt: { type: 'string', format: 'date-time' },
        },
      },
    },
  },
  BodCodAttachmentUploadRequest: {
    type: 'object',
    additionalProperties: false,
    required: ['file'],
    properties: {
      file: {
        type: 'string',
        format: 'binary',
        description: `ไฟล์ทั่วไป 1 byte ถึง 5 MiB. ${generalUploadPolicyDescription}`,
      },
    },
  },
  BodCodAttachmentUploadResponse: {
    type: 'object',
    required: ['success', 'data'],
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: {
        type: 'object',
        required: [
          'originalFileName',
          'storedFileName',
          'mimeType',
          'fileSize',
          'storagePath',
          'fileUrl',
        ],
        properties: {
          originalFileName: { type: 'string', maxLength: 255 },
          storedFileName: { type: 'string' },
          mimeType: { type: 'string', maxLength: 128 },
          fileSize: { type: 'integer', minimum: 1, maximum: 5242880 },
          storagePath: { type: 'string' },
          fileUrl: { type: 'string', format: 'uri' },
        },
      },
    },
  },
  BodCodReportNo: {
    type: 'string',
    maxLength: 40,
    pattern: '^(?:E-(?:02|03|04|05|06|07)-[0-9]{4}/[0-9]{4}|BODCOD-[0-9]{4}-[0-9]{4})$',
    description:
      'เลขที่รายงานแบบ opaque string; รายงาน regional ปัจจุบันใช้ E-RR-NNNN/YYYY ส่วน BODCOD-YYYY-NNNN เป็นรูปแบบ legacy ที่ยังอ่านได้',
    example: 'E-02-0001/2569',
  },
  BodCodNullableReportNo: {
    type: 'string',
    maxLength: 40,
    nullable: true,
    pattern: '^(?:E-(?:02|03|04|05|06|07)-[0-9]{4}/[0-9]{4}|BODCOD-[0-9]{4}-[0-9]{4})$',
    example: 'E-02-0001/2569',
  },
  BodCodWorkflowStep: {
    type: 'object',
    additionalProperties: false,
    required: [
      'id',
      'stepNo',
      'roleCode',
      'roleLabel',
      'status',
      'actorUserId',
      'actorName',
      'signatureName',
      'signaturePosition',
      'isCurrent',
    ],
    properties: {
      id: { type: 'integer', minimum: 1 },
      stepNo: {
        type: 'integer',
        minimum: 1,
        description:
          'ลำดับขั้นในรายงานฉบับนั้น ขั้น APPROVER ของ CENTRAL อาจอยู่ลำดับ 3 หรือ 4 ใช้ roleCode และ roleLabel เพื่ออ่านบทบาทของขั้น',
      },
      roleCode: {
        type: 'string',
        enum: ['INSPECTOR', 'RESULT_NOTICE', 'REVIEWER', 'APPROVER'],
        description:
          'CENTRAL ใช้ INSPECTOR, RESULT_NOTICE, APPROVER ส่วน REVIEWER ใช้อ่านประวัติเดิม',
      },
      roleLabel: {
        type: 'string',
        description: 'ตำแหน่งและหน้าที่ของขั้น สำหรับ CENTRAL ใช้ค่าที่บันทึกในรายงานฉบับนั้น',
      },
      status: {
        type: 'string',
        enum: ['PENDING', 'WAITING', 'APPROVED', 'REJECTED', 'REVISION_REQUESTED'],
      },
      actorUserId: { type: 'integer', minimum: 1, nullable: true },
      actorName: {
        type: 'string',
        nullable: true,
        description:
          'ชื่อผู้ดำเนินการรวมคำนำหน้า ใช้ในวงเล็บเมื่อมี signatureName ใช้ชื่อที่บันทึกไว้ก่อน หากขาดให้อ่านจาก users ตาม actorUserId ชื่อที่อ่านจากบัญชีอาจเปลี่ยนได้ หากมีเพียง username ให้ใช้แสดงประวัติเท่านั้น คืน null เมื่อไม่พบผู้ดำเนินการหรือชื่อ',
        example: 'นาย สมชาย ใจดี',
      },
      actorPosition: { type: 'string', nullable: true },
      signatureName: {
        type: 'string',
        nullable: true,
        description:
          'ชื่อและนามสกุลไม่มีคำนำหน้าสำหรับบรรทัดลงชื่อของผู้ตรวจสอบ (RESULT_NOTICE) ผู้อนุมัติ (APPROVER) และผู้ทบทวนเดิม (REVIEWER) เฉพาะขั้น APPROVED ที่ isCurrent เป็น false หากไม่เข้าเงื่อนไขหรือไม่มีชื่อให้คืน null ห้ามใช้ username แทนชื่อ',
        example: 'สมชาย ใจดี',
      },
      signaturePosition: {
        type: 'string',
        nullable: true,
        description:
          'ตำแหน่งของผู้ลงนามต่อด้วยระดับโดยไม่เว้นวรรค (lineNameTh + levelNameTh) ถ้าไม่มีระดับใช้ตำแหน่งอย่างเดียว ใช้เงื่อนไขขั้นเดียวกับ signatureName หากไม่เข้าเงื่อนไขหรือไม่มีตำแหน่งให้คืน null',
        example: 'วิศวกรปฏิบัติการ',
      },
      decision: { type: 'string', nullable: true },
      comment: { type: 'string', nullable: true },
      decidedAt: { type: 'string', format: 'date-time', nullable: true },
      isCurrent: { type: 'boolean' },
    },
    example: {
      id: 1,
      stepNo: 2,
      roleCode: 'RESULT_NOTICE',
      roleLabel: 'เจ้าหน้าที่ศูนย์เฝ้าฯ 5 ศูนย์ (บันทึก/แก้ไขแบบแจ้งผล)',
      status: 'APPROVED',
      actorUserId: 77,
      actorName: 'นาย สมชาย ใจดี',
      actorPosition: 'วิศวกรปฏิบัติการ',
      signatureName: 'สมชาย ใจดี',
      signaturePosition: 'วิศวกรปฏิบัติการ',
      decision: 'APPROVED',
      comment: null,
      decidedAt: '2026-09-01T10:00:00.000Z',
      isCurrent: false,
    },
  },
  BodCodMeasurement: {
    type: 'object',
    required: [
      'id',
      'parameterCode',
      'sampleDate',
      'sampleTime',
      'deviceValueMgL',
      'deviceValueMgLText',
      'labValueMgL',
      'deviationValueMgL',
      'standardDeviationMgL',
      'isWithinStandard',
      'sortOrder',
    ],
    properties: {
      id: { type: 'integer' },
      parameterCode: { type: 'string', enum: ['BOD', 'COD'] },
      sampleDate: { type: 'string', format: 'date' },
      sampleTime: { type: 'string', example: '08:45' },
      deviceValueMgL: {
        type: 'number',
        description: 'ค่าจากเครื่องมือ (mg/l) สำหรับคำนวณ',
        example: 4,
      },
      deviceValueMgLText: {
        ...bodCodDeviceValueText,
        description:
          'ข้อความค่าจากเครื่องมือ (mg/l) สำหรับแสดงบนฟอร์มและ PDF หากไม่มีข้อความต้นฉบับจะใช้ค่าตัวเลขแปลงเป็นข้อความโดยไม่เติมศูนย์',
      },
      labValueMgL: { type: 'number', example: 1.5 },
      deviationValueMgL: { type: 'number', example: 2.5 },
      standardDeviationMgL: { type: 'number', nullable: true, example: 7 },
      isWithinStandard: { type: 'boolean', nullable: true, example: true },
      sortOrder: { type: 'integer', example: 1 },
    },
  },
  BodCodReportData: {
    type: 'object',
    additionalProperties: true,
    description:
      'ชื่อ ทะเบียน และจังหวัดของรายงานเป็น snapshot ตอนยื่น; รายการ รายละเอียด และการแก้ไขยึด bod_cod_deviation_reports.factory_id = factories.id ก่อน จับคู่ fid/code ด้วยทะเบียนที่บันทึกไว้เฉพาะรายงาน legacy ที่ factory_id เป็น null เพื่อคงโรงงานเดิมและ data scope แม้ master อีกแถวมี code ตรงกับทะเบียนใหม่',
    required: ['id', 'reportNo', 'reportSequenceNo'],
    properties: {
      id: { type: 'integer', minimum: 1 },
      reportNo: schemaRef('BodCodReportNo'),
      regionName: {
        type: 'string',
        nullable: true,
        readOnly: true,
        description:
          'เฉพาะ GET /bod-cod-deviation-reports/{id} ภาคที่ค้นจากจังหวัดที่บันทึกกับรายงาน คืน null เมื่อไม่พบภาค',
        example: 'ภาคตะวันออก',
      },
      resultNoticeContact: {
        type: 'object',
        nullable: true,
        readOnly: true,
        additionalProperties: false,
        description:
          'เฉพาะ GET /bod-cod-deviation-reports/{id} ข้อมูลติดต่อท้ายแบบแจ้งผล สาย CENTRAL ใช้กลุ่มเฝ้าระวังและเตือนภัยมลพิษโรงงาน สาย REGIONAL ใช้ศูนย์ตาม regionName จาก 5 ภูมิภาค คืน null หากระบุศูนย์ไม่ได้',
        required: ['name', 'phone', 'extension', 'email'],
        properties: {
          name: { type: 'string', example: 'ศูนย์วิจัยและเตือนภัยมลพิษโรงงานภาคตะวันออก' },
          phone: { type: 'string', example: '02-430-6312' },
          extension: { type: 'string', example: '5002' },
          email: { type: 'string', format: 'email', example: 'eimc_eirw@diw.mail.go.th' },
        },
      },
      measurements: {
        type: 'array',
        items: schemaRef('BodCodMeasurement'),
        description: 'ผลตรวจในรายละเอียดรายงาน GET /bod-cod-deviation-reports/{id}',
      },
      reportSequenceNo: {
        type: 'integer',
        minimum: 1,
        nullable: true,
        example: 3,
        description:
          'ครั้งที่รายปี แยกจุดตรวจวัด + BOD/COD + ปี นับต่อข้ามครึ่งปี; server จัดสรร เพิ่มหลัง APPROVED ใช้เลขเดิมหลัง REJECTED/CANCELLED และ resubmit ไม่เพิ่ม; รายงานก่อน migration 0124 คืน null ไม่เติมย้อนหลัง การจัดสรรใหม่ใช้จำนวน APPROVED เดิมเป็นฐานร่วมกับเลขครั้งสูงสุดที่อนุมัติแล้ว',
      },
      reportRoundNo: { type: 'integer', enum: [1, 2], description: 'ครึ่งปี ไม่ใช่เลขครั้งรายปี' },
      reportYear: { type: 'integer', minimum: 2500, maximum: 2700 },
      approvalTrack: {
        type: 'string',
        enum: ['CENTRAL', 'REGIONAL'],
        description:
          'สายงานที่บันทึกไว้กับรายงาน ใช้กำหนดผู้ดำเนินการของขั้นอนุมัติ สำหรับรายงานใหม่ ใช้ provinces.region ของจังหวัดโรงงานที่ตรวจสอบแล้ว ภาคกลางใช้ CENTRAL ภาคอื่นใช้ REGIONAL',
      },
      statusCode: {
        type: 'string',
        enum: [...BOD_COD_DEVIATION_REPORT_STATUSES],
        description:
          'ส่งแบบแจ้งผล CENTRAL แล้วเข้าสู่ WAITING_APPROVAL ส่วน WAITING_REVIEW รองรับข้อมูลเดิมและตัวกรอง',
      },
      currentStep: {
        oneOf: [schemaRef('BodCodWorkflowStep'), { type: 'object', nullable: true, enum: [null] }],
        description:
          'ขั้นที่กำลังดำเนินการจากรายละเอียดหรือผลคำสั่ง คืน null เมื่อไม่มีขั้นปัจจุบัน',
      },
      steps: {
        type: 'array',
        items: schemaRef('BodCodWorkflowStep'),
        description:
          'ขั้นตอนเรียงตาม stepNo พร้อม actorName ระบบเก็บชื่อและตำแหน่ง ณ เวลาลงนาม หากรายงานเก่าขาดข้อมูล ระบบอาจใช้ข้อมูลผู้ดำเนินการจากโปรไฟล์ปัจจุบัน',
      },
      allowedActions: {
        type: 'array',
        items: { type: 'string', enum: ['CANCEL', 'APPROVE', 'REQUEST_REVISION', 'REJECT'] },
        description:
          'ประเมินสิทธิ์และ scope ของบัญชีผู้เรียก APPROVE/REQUEST_REVISION/REJECT ใช้ effective approve และ view ส่วน CANCEL ใช้ edit scope OWN_FACTORY พร้อมสิทธิ์โรงงานจริง. CENTRAL คืน [] ให้ kwp_director ขั้น WAITING_REVIEW ใช้อ่านประวัติ ส่วนขั้นอนุมัติสุดท้ายคืน workflow actions เฉพาะ kpm_director ที่มีสิทธิ์และอยู่ใน scope. สำหรับ REGIONAL ผู้มีสิทธิ์ REJECT ใช้ได้ทุกสถานะโดยไม่ต้องมี current step และใช้กติกานี้กับสถานะอื่นของ CENTRAL ตามข้อกำหนด role. ที่ WAITING_RESULT_NOTICE การมี APPROVE เปิดให้บันทึกแบบแจ้งผลได้ ส่วน CENTRAL ต้องบันทึกก่อนส่งอนุมัติ',
      },
      reporterName: nullableStringSchema(255),
      submittedAt: { type: 'string', format: 'date-time', nullable: true },
    },
  },
  BodCodReportResponse: {
    type: 'object',
    additionalProperties: false,
    required: ['success', 'data'],
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: schemaRef('BodCodReportData'),
    },
  },
  BodCodReportsResponse: {
    type: 'object',
    additionalProperties: false,
    required: ['success', 'data', 'meta'],
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: { type: 'array', items: schemaRef('BodCodReportData') },
      meta: {
        type: 'object',
        additionalProperties: true,
        required: ['total'],
        properties: { total: { type: 'integer', minimum: 0 } },
      },
    },
  },
  BodCodFactoriesResponse: {
    type: 'object',
    additionalProperties: false,
    required: ['success', 'data', 'meta'],
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: true,
          properties: {
            id: {
              type: 'string',
              description: 'identifier โรงงานจาก active connected point; คง identity เดิม',
            },
            factoryId: {
              type: 'string',
              description:
                'identifier โรงงานจาก active connected point; ใช้ส่งรายงานคู่กับทะเบียนปัจจุบัน',
            },
            factoryName: {
              type: 'string',
              description: 'ชื่อโรงงาน current/live จาก connected point',
            },
            factoryRegistration: {
              type: 'string',
              description:
                'เลขทะเบียนใหม่ปัจจุบันจาก active eligible factory ที่ผูกด้วย eligible_factory_id; ค่าเดียวกับ newRegistrationNo และใช้ส่งเป็น factoryRegistrationNo ใน create report',
              example: '10520000225172',
            },
            newRegistrationNo: {
              type: 'string',
              description:
                'เลขทะเบียนใหม่ปัจจุบันจาก eligible_factories.factory_registration_no_new ของ active eligible row ที่ผูกด้วย cp.eligible_factory_id = ef.id ทั้ง legacy และ canonical mode',
              example: '10520000225172',
            },
            oldRegistrationNo: {
              type: 'string',
              nullable: true,
              description: 'เลขทะเบียนเก่าจาก active eligible row เดียวกับ newRegistrationNo',
              example: '3-1-2/17กจ',
            },
            industryType: { type: 'string', nullable: true },
            province: {
              type: 'string',
              nullable: true,
              description:
                'จังหวัดปัจจุบันจาก eligible_factories.province_name ของ active eligible row เดียวกับ newRegistrationNo; ค่าเดียวกับ provinceName',
              example: 'กาญจนบุรี',
            },
            provinceName: {
              type: 'string',
              nullable: true,
              description:
                'จังหวัดปัจจุบันจาก active eligible row ที่ผูกด้วย eligible_factory_id โดยตรง ทั้ง legacy และ canonical mode; ใช้ส่งรายงานและจำกัด scope จังหวัด/ภาค ไม่ย้อนใช้ factories.province_id',
              example: 'กาญจนบุรี',
            },
            regionName: {
              type: 'string',
              nullable: true,
              description:
                'ภาคจาก provinces.region ที่ค้นด้วยจังหวัดของ active eligible row เดียวกับ response และ data scope',
              example: 'ภาคตะวันตก',
            },
            industrialEstateName: { type: 'string', nullable: true },
            address: { type: 'string', nullable: true },
            eligibleFactoryId: {
              type: 'integer',
              nullable: true,
              description:
                'ID ของ active eligible row ที่ตรงกับ cp.eligible_factory_id; คง nullable type เดิม แต่รายการนี้มีค่าเสมอ',
            },
            monitoringPointCount: { type: 'integer', minimum: 0 },
            latestReportId: { type: 'integer', nullable: true },
            latestReportNo: schemaRef('BodCodNullableReportNo'),
            latestReportStatus: {
              type: 'string',
              enum: [...BOD_COD_DEVIATION_REPORT_STATUSES],
              nullable: true,
            },
            latestReportStatusLabel: { type: 'string', nullable: true },
            measurementPoints: {
              type: 'array',
              items: {
                type: 'object',
                additionalProperties: true,
                properties: {
                  reportSlots: {
                    type: 'array',
                    items: {
                      type: 'object',
                      additionalProperties: true,
                      properties: {
                        reportNo: schemaRef('BodCodNullableReportNo'),
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
      meta: {
        type: 'object',
        additionalProperties: true,
        required: ['total'],
        properties: { total: { type: 'integer', minimum: 0 } },
      },
    },
  },
  MonitoringPointFormRequest: {
    type: 'object',
    additionalProperties: false,
    required: ['factory'],
    description:
      'points เป็น optional และ default []; eiaInfo=อื่นๆ ต้องมี eiaOther; point id ห้ามซ้ำ และ details ห้ามซ้ำ field ที่มี typed property แล้ว',
    properties: {
      factory: {
        type: 'object',
        additionalProperties: false,
        properties: {
          factoryName: { type: 'string', maxLength: 500, nullable: true },
          factoryRegistrationNoNew: {
            type: 'string',
            maxLength: 64,
            nullable: true,
            description:
              'canonical mode: PUT ฟอร์มที่ผูกโรงงานเข้าข่ายแล้วต้องคงเลขทะเบียนที่ไม่ว่าง; ไม่ส่ง, null หรือค่าว่างตอบ 409 CONFLICT พร้อม error.details.field = factory.factoryRegistrationNoNew และ eligibleFactoryId. แบบร่างที่ยังไม่ผูกโรงงานและ legacy mode คง optional/null ตามเดิม',
          },
          factoryRegistrationNoOld: { type: 'string', maxLength: 64, nullable: true },
          provinceName: { type: 'string', maxLength: 128, nullable: true },
          factoryTypeMain: { type: 'string', maxLength: 128, nullable: true },
          factoryTypeSub: { type: 'string', maxLength: 128, nullable: true },
          operationStatus: { type: 'string', maxLength: 128, nullable: true },
          eiaInfo: {
            type: 'string',
            maxLength: 255,
            nullable: true,
            description:
              'canonical mode: ก่อนเลือกเข้าข่ายหรือบันทึกฟอร์มที่ผูกเข้าข่ายแล้ว รับเฉพาะ มี, ไม่มี, มี IEE, มี EIA, มี EHIA, อื่นๆ หรือ null; ค่าอื่นตอบ 400 BAD_REQUEST พร้อม error.details.field = factory.eiaInfo และ allowedValues. null/ค่าว่างล้าง EIA, ไม่ส่งคงค่าเดิม. legacy และแบบร่างที่ยังไม่ผูกโรงงานยังรองรับ free-text เดิม',
          },
          eiaOther: { type: 'string', maxLength: 500, nullable: true },
          projectName: { type: 'string', maxLength: 500, nullable: true },
          address: {
            type: 'string',
            maxLength: 1000,
            nullable: true,
            description: factoryAreaWriteDescription,
          },
          businessActivity: { type: 'string', maxLength: 4000, nullable: true },
          machineryHorsepower: { type: 'number', minimum: 0, nullable: true },
          latitude: { type: 'number', minimum: -90, maximum: 90, nullable: true },
          longitude: { type: 'number', minimum: -180, maximum: 180, nullable: true },
        },
      },
      points: {
        type: 'array',
        maxItems: 100,
        default: [],
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['systemType'],
          properties: {
            id: { type: 'integer', minimum: 1 },
            systemType: { type: 'string', enum: systemTypeValues },
            pointCode: { type: 'string', maxLength: 64, nullable: true },
            pointName: { type: 'string', maxLength: 255, nullable: true },
            productionUnitType: { type: 'string', maxLength: 255, nullable: true },
            productionCapacity: { type: 'string', maxLength: 255, nullable: true },
            cemsInstallationRequiredBy: { type: 'string', maxLength: 255, nullable: true },
            cemsInstallationRequiredOther: { type: 'string', maxLength: 255, nullable: true },
            legalAnnexNo: {
              type: 'array',
              maxItems: 12,
              items: { type: 'string', minLength: 1, maxLength: 32 },
            },
            accountingConnectionStatus: { type: 'string', maxLength: 255, nullable: true },
            eligibleParameters: {
              type: 'array',
              maxItems: 100,
              default: [],
              items: { type: 'string', minLength: 1, maxLength: 255 },
            },
            exemptedParameters: {
              type: 'array',
              maxItems: 100,
              default: [],
              items: { type: 'string', minLength: 1, maxLength: 255 },
            },
            connectedParameters: {
              type: 'array',
              maxItems: 100,
              default: [],
              items: { type: 'string', minLength: 1, maxLength: 255 },
            },
            pendingParameters: {
              type: 'array',
              maxItems: 100,
              default: [],
              items: { type: 'string', minLength: 1, maxLength: 255 },
            },
            timeSharingParameters: {
              type: 'array',
              maxItems: 100,
              default: [],
              items: { type: 'string', minLength: 1, maxLength: 255 },
              description: 'ค่า ไม่มี ห้ามใช้ร่วมกับค่าอื่น',
            },
            sharedStackCode: { type: 'string', maxLength: 64, nullable: true },
            monitoringPointStatus: {
              type: 'string',
              enum: [
                'เชื่อมต่อครบแล้ว',
                'ได้รับการยกเว้นทั้งหมด',
                'เชื่อมต่อแล้วแต่ยังไม่ครบ',
                'อยู่ระหว่างขยายเวลา',
                'ยังไม่ได้ดำเนินการเชื่อมต่อ',
                'อยู่ระหว่างการตรวจสอบของจังหวัด',
                'อยู่ระหว่างเชื่อมต่อ',
              ],
              nullable: true,
            },
            attachmentLinks: {
              type: 'array',
              items: {
                type: 'object',
                additionalProperties: false,
                required: ['url'],
                properties: {
                  label: { type: 'string', maxLength: 255, nullable: true },
                  url: {
                    type: 'string',
                    format: 'uri',
                    maxLength: 2048,
                    pattern: '^https?://',
                  },
                },
              },
            },
            attachments: {
              type: 'array',
              items: {
                oneOf: [
                  {
                    type: 'object',
                    additionalProperties: false,
                    required: ['id'],
                    properties: { id: { type: 'integer', minimum: 1 } },
                  },
                  {
                    type: 'object',
                    additionalProperties: false,
                    required: ['uploadToken'],
                    properties: {
                      uploadToken: {
                        type: 'string',
                        pattern: '^[A-Za-z0-9_-]{43}$',
                      },
                    },
                  },
                ],
              },
            },
            primaryFuel: { type: 'string', maxLength: 255, nullable: true },
            primaryFuelOther: { type: 'string', maxLength: 255, nullable: true },
            secondaryFuel: { type: 'string', maxLength: 255, nullable: true },
            secondaryFuelOther: { type: 'string', maxLength: 255, nullable: true },
            details: { type: 'object', nullable: true, additionalProperties: true },
          },
        },
      },
    },
  },
  BodCodReportRequest: {
    type: 'object',
    additionalProperties: false,
    required: [
      'reportRoundNo',
      'reportYear',
      'factoryName',
      'factoryRegistrationNo',
      'provinceName',
      'selectedParameterCode',
      'measurements',
    ],
    properties: {
      reportRoundNo: { type: 'integer', minimum: 1, maximum: 2 },
      reportYear: { type: 'integer', minimum: 2500, maximum: 2700 },
      factoryId: nullableStringSchema(64),
      factoryName: { type: 'string', minLength: 1, maxLength: 500 },
      factoryRegistrationNo: { type: 'string', minLength: 1, maxLength: 80 },
      businessActivity: nullableStringSchema(255),
      factoryAddress: nullableStringSchema(1000),
      provinceName: {
        type: 'string',
        minLength: 1,
        maxLength: 120,
        description: 'ต้องตรงกับจังหวัดที่ตรวจสอบจากข้อมูลโรงงาน',
      },
      connectedMeasurementPointId: { type: 'integer', minimum: 1, nullable: true },
      pointCode: nullableStringSchema(64),
      pointName: nullableStringSchema(255),
      wastewaterFlowM3PerHour: { type: 'number', nullable: true },
      samplerName: nullableStringSchema(255),
      officerRegistrationNo: nullableStringSchema(80),
      laboratoryName: nullableStringSchema(255),
      laboratoryRegistrationNo: nullableStringSchema(80),
      labReportNo: nullableStringSchema(120),
      analysisMethod: nullableStringSchema(255),
      deviceBrand: nullableStringSchema(120),
      deviceModel: nullableStringSchema(120),
      deviceSerialNo: nullableStringSchema(120),
      selectedParameterCode: { type: 'string', enum: ['BOD', 'COD'] },
      reporterName: nullableStringSchema(255),
      reporterPosition: nullableStringSchema(255),
      measurements: {
        type: 'array',
        minItems: 1,
        maxItems: 50,
        items: bodCodMeasurementRequest,
      },
      attachments: {
        type: 'array',
        maxItems: 30,
        default: [],
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['attachmentType', 'originalFileName'],
          properties: {
            attachmentType: {
              type: 'string',
              enum: ['SAMPLE_PHOTO', 'DEVICE_PHOTO', 'LAB_REPORT'],
            },
            originalFileName: { type: 'string', minLength: 1, maxLength: 500 },
            storedFileName: nullableStringSchema(500),
            mimeType: nullableStringSchema(128),
            fileSize: { type: 'integer', minimum: 0, nullable: true },
            storagePath: nullableStringSchema(1000),
          },
        },
      },
    },
  },
  BodCodReportResubmissionRequest: {
    type: 'object',
    additionalProperties: false,
    required: [
      'reportRoundNo',
      'reportYear',
      'factoryName',
      'factoryRegistrationNo',
      'provinceName',
      'selectedParameterCode',
      'measurements',
    ],
    properties: {
      reportRoundNo: { type: 'integer', minimum: 1, maximum: 2 },
      reportYear: { type: 'integer', minimum: 2500, maximum: 2700 },
      factoryId: nullableStringSchema(64),
      factoryName: { type: 'string', minLength: 1, maxLength: 500 },
      factoryRegistrationNo: { type: 'string', minLength: 1, maxLength: 80 },
      businessActivity: nullableStringSchema(255),
      factoryAddress: nullableStringSchema(1000),
      provinceName: {
        type: 'string',
        minLength: 1,
        maxLength: 120,
        description: 'ใช้จังหวัดที่บันทึกกับรายงานเดิมทั้งสาย CENTRAL และ REGIONAL',
      },
      connectedMeasurementPointId: { type: 'integer', minimum: 1, nullable: true },
      pointCode: nullableStringSchema(64),
      pointName: nullableStringSchema(255),
      wastewaterFlowM3PerHour: { type: 'number', nullable: true },
      samplerName: nullableStringSchema(255),
      officerRegistrationNo: nullableStringSchema(80),
      laboratoryName: nullableStringSchema(255),
      laboratoryRegistrationNo: nullableStringSchema(80),
      labReportNo: nullableStringSchema(120),
      analysisMethod: nullableStringSchema(255),
      deviceBrand: nullableStringSchema(120),
      deviceModel: nullableStringSchema(120),
      deviceSerialNo: nullableStringSchema(120),
      selectedParameterCode: { type: 'string', enum: ['BOD', 'COD'] },
      reporterName: nullableStringSchema(255),
      reporterPosition: nullableStringSchema(255),
      measurements: {
        type: 'array',
        minItems: 1,
        maxItems: 50,
        items: bodCodMeasurementRequest,
      },
      attachments: {
        type: 'array',
        maxItems: 30,
        default: [],
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['attachmentType', 'originalFileName'],
          properties: {
            attachmentType: {
              type: 'string',
              enum: ['SAMPLE_PHOTO', 'DEVICE_PHOTO', 'LAB_REPORT'],
            },
            originalFileName: { type: 'string', minLength: 1, maxLength: 500 },
            storedFileName: nullableStringSchema(500),
            mimeType: nullableStringSchema(128),
            fileSize: { type: 'integer', minimum: 0, nullable: true },
            storagePath: nullableStringSchema(1000),
          },
        },
      },
      revisionNote: nullableStringSchema(1000),
    },
  },
  BodCodWorkflowActionRequest: {
    oneOf: [
      {
        type: 'object',
        additionalProperties: false,
        required: ['action', 'revisionReason'],
        properties: {
          action: { type: 'string', enum: ['REQUEST_REVISION'] },
          revisionReason: { type: 'string', minLength: 1, maxLength: 1000 },
          officerNote: {
            type: 'string',
            maxLength: 1000,
            nullable: true,
            description: 'Optional; ค่าว่างถูก trim และ normalize เป็น null',
          },
        },
      },
      {
        type: 'object',
        additionalProperties: false,
        required: ['action'],
        properties: {
          action: { type: 'string', enum: ['APPROVE', 'REJECT'] },
          officerNote: {
            type: 'string',
            maxLength: 1000,
            nullable: true,
            description: 'Optional; ค่าว่างถูก trim และ normalize เป็น null',
          },
        },
      },
    ],
  },
  BodCodResultNoticeRequest: {
    type: 'object',
    additionalProperties: false,
    required: [
      'reportCorrectness',
      'checkedParameters',
      'reviewResult',
      'inspectorName',
      'inspectorPosition',
    ],
    properties: {
      reportCorrectness: {
        type: 'string',
        enum: ['ถูกต้องครบถ้วน', 'ไม่ถูกต้องครบถ้วน'],
      },
      checkedParameters: {
        type: 'array',
        minItems: 1,
        maxItems: 2,
        uniqueItems: true,
        items: { type: 'string', enum: ['BOD', 'COD'] },
      },
      reviewResult: {
        type: 'string',
        enum: ['เห็นควรแจ้งผลการตรวจสอบ', 'เห็นควรให้แก้ไขเพิ่มเติม'],
      },
      comment: {
        type: 'string',
        maxLength: 1000,
        nullable: true,
        description: 'Optional; ค่าว่างถูก trim และ normalize เป็น null',
      },
      inspectorName: { type: 'string', maxLength: 255 },
      inspectorPosition: { type: 'string', maxLength: 255 },
    },
  },
  KwpFormStatusHistoryRow: {
    type: 'object',
    additionalProperties: false,
    required: [
      'id',
      'status',
      'statusLabel',
      'note',
      'changedById',
      'changedBy',
      'changedAt',
      'changedDate',
    ],
    properties: {
      id: { type: 'integer', minimum: 1 },
      status: { type: 'string', enum: [...KWP_FORM_STATUSES] },
      statusLabel: { type: 'string', maxLength: 128 },
      note: nullableStringSchema(2001),
      changedById: { type: 'integer', minimum: 1, nullable: true },
      changedBy: nullableStringSchema(500),
      changedAt: { type: 'string', format: 'date-time' },
      changedDate: {
        type: 'string',
        pattern: '^(?:\\d{2}/\\d{2}/\\d{4}|-)$',
        example: '04/07/2569',
      },
    },
  },
  KwpFormFactoryRow: {
    type: 'object',
    additionalProperties: false,
    required: [
      'id',
      'factoryId',
      'factoryName',
      'newRegistrationNo',
      'oldRegistrationNo',
      'industryType',
      'industryMainOrder',
      'businessActivity',
      'province',
      'address',
      'monitoringPointCount',
    ],
    properties: {
      id: { type: 'string', maxLength: 64, example: '10840002225552' },
      factoryId: { type: 'string', maxLength: 64, example: '10840002225552' },
      factoryName: {
        type: 'string',
        maxLength: 500,
        description:
          'ชื่อโรงงานปัจจุบันจากจุดตรวจวัดที่เชื่อมต่ออยู่ โดย fallback ไปข้อมูลโรงงานที่เข้าข่าย',
        example: 'บริษัท พี.ซี.ปาล์ม(2550) จำกัด',
      },
      newRegistrationNo: {
        type: 'string',
        maxLength: 64,
        description:
          'เลขทะเบียนโรงงานปัจจุบันจาก eligible_factories.factory_registration_no_new; fallback เป็น factories.fid',
        example: '10840002225552',
      },
      oldRegistrationNo: {
        ...nullableStringSchema(64),
        description: 'เลขทะเบียนโรงงานเดิมจาก eligible_factories.factory_registration_no_old',
        example: '3-7(1)-22/55สฎ',
      },
      industryType: nullableStringSchema(500),
      industryMainOrder: nullableStringSchema(32),
      businessActivity: { type: 'string', nullable: true },
      province: {
        ...nullableStringSchema(128),
        description: 'จังหวัดปัจจุบันของ eligible factory เดียวกับ newRegistrationNo',
        example: 'สุราษฎร์ธานี',
      },
      address: nullableStringSchema(1000),
      monitoringPointCount: { type: 'integer', minimum: 0 },
    },
  },
  KwpFormRequestRow: {
    type: 'object',
    additionalProperties: false,
    required: [
      'id',
      'factoryId',
      'factoryName',
      'factoryRegistration',
      'oldRegistrationNo',
      'industryType',
      'factoryAddress',
      'province',
      'type',
      'monitoringPointCode',
      'monitoringPointName',
      'requestNo',
      'form',
      'formType',
      'submittedDate',
      'reviewedDate',
      'status',
      'statusCode',
      'revisionNote',
      'statusHistory',
    ],
    properties: {
      id: { type: 'integer', minimum: 1 },
      factoryId: nullableStringSchema(64),
      factoryName: {
        type: 'string',
        maxLength: 500,
        description:
          'ชื่อโรงงานปัจจุบันจากจุดตรวจวัดที่เชื่อมต่อ/โรงงานที่เข้าข่าย; fallback เป็น snapshot ตอนยื่นคำขอ',
        example: 'บริษัท พี.ซี.ปาล์ม(2550) จำกัด',
      },
      factoryRegistration: {
        ...nullableStringSchema(64),
        description:
          'เลขทะเบียนโรงงานปัจจุบันจาก eligible_factories.factory_registration_no_new; fallback ตาม current master แล้วจึงใช้ snapshot ตอนยื่นคำขอ',
        example: '10840002225552',
      },
      oldRegistrationNo: {
        ...nullableStringSchema(64),
        description: 'เลขทะเบียนโรงงานเดิมจาก eligible factory ที่ resolve ได้',
        example: '3-7(1)-22/55สฎ',
      },
      industryType: nullableStringSchema(255),
      factoryAddress: nullableStringSchema(1000),
      province: {
        ...nullableStringSchema(128),
        description: 'จังหวัดปัจจุบันของ eligible factory เดียวกับ factoryRegistration',
        example: 'สุราษฎร์ธานี',
      },
      type: nullableStringSchema(32),
      monitoringPointCode: nullableStringSchema(64),
      monitoringPointName: nullableStringSchema(255),
      requestNo: { type: 'string', maxLength: 32, example: 'F01-07-0002/2569' },
      form: { type: 'string', enum: ['กวภ.01', 'กวภ.02', 'กวภ.03', 'กวภ.04', 'กวภ.05'] },
      formType: { type: 'string', enum: [...KWP_FORM_TYPES] },
      submittedDate: {
        type: 'string',
        pattern: '^(?:\\d{2}/\\d{2}/\\d{4}|-)$',
        example: '04/07/2569',
      },
      reviewedDate: {
        type: 'string',
        pattern: '^(?:\\d{2}/\\d{2}/\\d{4}|-)$',
        example: '-',
      },
      status: { type: 'string', maxLength: 128 },
      statusCode: { type: 'string', enum: [...KWP_FORM_STATUSES] },
      revisionNote: nullableStringSchema(1000),
      statusHistory: {
        type: 'array',
        items: schemaRef('KwpFormStatusHistoryRow'),
      },
    },
  },
  KwpFormFactoriesResponse: {
    type: 'object',
    additionalProperties: false,
    required: ['success', 'data', 'meta'],
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: { type: 'array', items: schemaRef('KwpFormFactoryRow') },
      meta: {
        type: 'object',
        additionalProperties: false,
        required: ['total'],
        properties: { total: { type: 'integer', minimum: 0 } },
      },
    },
  },
  KwpFormRequestsResponse: {
    type: 'object',
    additionalProperties: false,
    required: ['success', 'data', 'meta'],
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: { type: 'array', items: schemaRef('KwpFormRequestRow') },
      meta: {
        type: 'object',
        additionalProperties: false,
        required: ['total'],
        properties: { total: { type: 'integer', minimum: 0 } },
      },
    },
  },
  KwpAttachmentUploadRequest: {
    type: 'object',
    additionalProperties: false,
    required: ['file'],
    properties: {
      attachmentType: {
        type: 'string',
        maxLength: 64,
        nullable: true,
        description: 'Optional; ค่าว่างถูก normalize เป็นไม่ส่งค่า',
      },
      file: {
        type: 'string',
        format: 'binary',
        description: `GENERAL/RATA_REPORT/CALIBRATION_PHOTO ไม่เกิน 10 MiB ประเภทอื่นไม่เกิน 5 MiB; ไม่รับไฟล์ว่าง. ${generalUploadPolicyDescription}`,
      },
    },
  },
  KwpAttachmentMetadata: {
    type: 'object',
    additionalProperties: false,
    required: ['attachmentType', 'originalFileName'],
    properties: {
      attachmentType: { type: 'string', minLength: 1, maxLength: 64 },
      originalFileName: { type: 'string', minLength: 1, maxLength: 500 },
      storedFileName: nullableStringSchema(500),
      mimeType: nullableStringSchema(128),
      fileSize: { type: 'integer', minimum: 0, nullable: true },
      storagePath: nullableStringSchema(1000),
    },
  },
  KwpMeasurementAttachmentMetadata: {
    allOf: [
      schemaRef('KwpAttachmentMetadata'),
      {
        type: 'object',
        properties: {
          attachmentType: { type: 'string', enum: ['SAMPLING_PHOTO', 'LAB_REPORT'] },
          fileSize: { type: 'integer', minimum: 1, maximum: 5242880, nullable: true },
        },
      },
    ],
    description:
      'เอกสาร กวภ.02/04 รับเฉพาะ SAMPLING_PHOTO และ LAB_REPORT; ชนิดอื่นตอบ 400 VALIDATION_ERROR; ชนิดละไม่เกิน 5 ไฟล์รวมทุกแถว',
  },
  KwpBaseRequest: {
    type: 'object',
    additionalProperties: false,
    required: ['factoryId', 'factoryName'],
    properties: {
      factoryId: { type: 'string', minLength: 1, maxLength: 64 },
      factoryName: { type: 'string', minLength: 1, maxLength: 500 },
      factoryRegistrationNo: {
        ...nullableStringSchema(64),
        description:
          'เลขทะเบียนโรงงานปัจจุบันจาก KwpFormFactoryRow.newRegistrationNo; backend เก็บเป็น submission snapshot',
      },
      factoryAddress: nullableStringSchema(1000),
      industryType: nullableStringSchema(255),
      connectedPointId: { type: 'integer', minimum: 1, nullable: true },
      pointCode: nullableStringSchema(64),
      pointName: nullableStringSchema(255),
      pointType: nullableStringSchema(32),
      productionStack: nullableStringSchema(255),
      primaryFuel: nullableStringSchema(255),
      secondaryFuel: nullableStringSchema(255),
      combustionSystem: nullableStringSchema(64),
      productionCapacity: nullableStringSchema(255),
      productionCapacityUnit: nullableStringSchema(64),
      contactName: nullableStringSchema(255),
      contactPhone: nullableStringSchema(64),
      contactEmail: {
        type: 'string',
        format: 'email',
        maxLength: 255,
        nullable: true,
        description: 'Optional; ค่าว่างถูก trim และ normalize เป็น null',
      },
      reporterName: nullableStringSchema(255),
      reporterPosition: nullableStringSchema(255),
    },
  },
  Kwp01Request: {
    allOf: [
      schemaRef('KwpBaseRequest'),
      {
        type: 'object',
        additionalProperties: false,
        required: ['issueReason', 'unreportedParameters'],
        properties: {
          attachmentLink: {
            type: 'string',
            format: 'uri',
            pattern: '^https?://',
            maxLength: 1000,
            nullable: true,
            description:
              'HTTP(S) URL ไม่มี credentials; null/ข้อความว่างล้างค่า; omit บน PATCH เก็บค่าเดิม',
          },
          attachments: {
            type: 'array',
            maxItems: 5,
            items: schemaRef('KwpAttachmentMetadata'),
            description:
              'GENERAL สูงสุด 5 ไฟล์ ไฟล์ละ 10 MiB; [] ลบทั้งหมด; omit บน PATCH เก็บไฟล์เดิม',
          },
          issueReason: {
            type: 'string',
            enum: ['เครื่องมือหรือเครื่องอุปกรณ์พิเศษขัดข้อง', 'หยุดหน่วยการผลิต'],
          },
          reasonDetail: nullableStringSchema(2000),
          problemDate: kwpDateOrHourSchema,
          expectedDoneDate: {
            ...kwpDateOrHourSchema,
            description:
              'วันที่เสร็จคาดหมาย ต้องไม่น้อยกว่า problemDate; รูปแบบ YYYY-MM-DD หรือ YYYY-MM-DDTHH:00:00',
          },
          totalDays: { type: 'integer', minimum: 0, maximum: 366, nullable: true },
          unreportedParameters: {
            type: 'array',
            maxItems: 100,
            items: { type: 'string', minLength: 1, maxLength: 255 },
          },
          correctiveAction: nullableStringSchema(2000),
        },
      },
    ],
  },
  Kwp02Or04Request: {
    allOf: [
      schemaRef('KwpBaseRequest'),
      {
        type: 'object',
        additionalProperties: false,
        required: ['measurementItems'],
        properties: {
          reportRound: { type: 'integer', minimum: 1, maximum: 2147483647, nullable: true },
          reportYear: {
            type: 'integer',
            minimum: 2400,
            maximum: 9999,
            nullable: true,
            description: 'ปี พ.ศ. โดยตรง ไม่บวก 543; ข้อมูลเก่าไม่เติมปีปัจจุบัน',
          },
          samplingPhotoLink: {
            type: 'string',
            format: 'uri',
            pattern: '^https?://',
            maxLength: 1000,
            nullable: true,
            description: 'HTTP(S) ไม่มี credentials; null ล้างค่า; omit บน PATCH เก็บค่าเดิม',
          },
          labReportLink: {
            type: 'string',
            format: 'uri',
            pattern: '^https?://',
            maxLength: 1000,
            nullable: true,
            description: 'HTTP(S) ไม่มี credentials; null ล้างค่า; omit บน PATCH เก็บค่าเดิม',
          },
          measurementItems: {
            type: 'array',
            minItems: 1,
            maxItems: 100,
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['pollutant'],
              properties: {
                pollutant: { type: 'string', minLength: 1, maxLength: 255 },
                sampleDate: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$', nullable: true },
                measuredValue: {
                  oneOf: [{ type: 'string', minLength: 1, maxLength: 100 }, { type: 'number' }],
                  nullable: true,
                },
                unit: nullableStringSchema(64),
                laboratoryNo: nullableStringSchema(100),
                reportNo: nullableStringSchema(100),
                method: nullableStringSchema(1000),
                attachments: {
                  type: 'array',
                  maxItems: 20,
                  description:
                    'SAMPLING_PHOTO และ LAB_REPORT ชนิดละสูงสุด 5 ไฟล์รวมทุกแถว ไฟล์ละ 5 MiB; frontend รวมไฟล์ไว้ในแถวแรก',
                  default: [],
                  items: schemaRef('KwpMeasurementAttachmentMetadata'),
                },
              },
            },
          },
        },
      },
    ],
  },
  Kwp03Request: {
    allOf: [
      schemaRef('KwpBaseRequest'),
      {
        type: 'object',
        additionalProperties: false,
        required: ['instruments', 'issueReasons', 'failedParameters'],
        properties: {
          attachmentLink: {
            type: 'string',
            format: 'uri',
            pattern: '^https?://',
            maxLength: 1000,
            nullable: true,
            description: 'HTTP(S) ไม่มี credentials; null ล้างค่า; omit บน PATCH เก็บค่าเดิม',
          },
          instruments: {
            type: 'array',
            minItems: 1,
            maxItems: 20,
            items: { type: 'string', minLength: 1, maxLength: 255 },
          },
          measurementTimes: {
            type: 'array',
            maxItems: 20,
            default: [],
            items: { type: 'string', minLength: 1, maxLength: 255 },
          },
          wastewaterSource: nullableStringSchema(500),
          receivingSource: nullableStringSchema(500),
          treatmentSystemType: nullableStringSchema(500),
          dischargePoint: nullableStringSchema(500),
          averageDischarge: {
            oneOf: [{ type: 'string', minLength: 1, maxLength: 100 }, { type: 'number' }],
            nullable: true,
          },
          minimumDischarge: {
            oneOf: [{ type: 'string', minLength: 1, maxLength: 100 }, { type: 'number' }],
            nullable: true,
          },
          maximumDischarge: {
            oneOf: [{ type: 'string', minLength: 1, maxLength: 100 }, { type: 'number' }],
            nullable: true,
          },
          issueReasons: {
            type: 'array',
            minItems: 1,
            maxItems: 3,
            items: {
              type: 'string',
              enum: [
                'เครื่องมือหรือเครื่องอุปกรณ์พิเศษขัดข้อง',
                'ไม่มีการระบายน้ำทิ้งออกนอกโรงงาน',
                'ระบบรับส่งข้อมูล ระบบไฟฟ้า อินเทอร์เน็ต ขัดข้อง',
              ],
            },
          },
          reasonDetail: nullableStringSchema(2000),
          problemDate: kwpDateOrHourSchema,
          expectedDoneDate: {
            ...kwpDateOrHourSchema,
            description:
              'วันที่เสร็จคาดหมาย ต้องไม่น้อยกว่า problemDate; รูปแบบ YYYY-MM-DD หรือ YYYY-MM-DDTHH:00:00',
          },
          totalDays: { type: 'integer', minimum: 0, maximum: 366, nullable: true },
          failedParameters: {
            type: 'array',
            minItems: 1,
            maxItems: 100,
            items: { type: 'string', minLength: 1, maxLength: 255 },
          },
          correctiveAction: nullableStringSchema(2000),
          attachments: {
            type: 'array',
            maxItems: 5,
            description:
              'GENERAL สูงสุด 5 ไฟล์ ไฟล์ละ 10 MiB; รองรับ attachmentType เก่าที่ผูกคำขอแล้ว; [] ลบทั้งหมด; omit บน PATCH เก็บไฟล์เดิม',
            items: schemaRef('KwpAttachmentMetadata'),
          },
        },
      },
    ],
  },
  Kwp05Request: {
    allOf: [
      schemaRef('KwpBaseRequest'),
      {
        type: 'object',
        additionalProperties: false,
        required: ['calibrationItems'],
        properties: {
          businessActivity: nullableStringSchema(500),
          samplerName: nullableStringSchema(255),
          officerRegistration: nullableStringSchema(100),
          laboratoryName: nullableStringSchema(500),
          laboratoryRegistration: nullableStringSchema(100),
          cemsBrand: nullableStringSchema(255),
          cemsDetail: nullableStringSchema(1000),
          reportRound: nullableStringSchema(100),
          reportYear: nullableStringSchema(4),
          calibrationItems: {
            type: 'array',
            minItems: 1,
            maxItems: 100,
            items: {
              type: 'object',
              additionalProperties: false,
              anyOf: [{ required: ['parameter'] }, { required: ['parameters'] }],
              description:
                'ต้องมี parameter หรือ parameters อย่างน้อยหนึ่งค่า; ถ้าส่งทั้งคู่ parameter ต้องตรงกับค่าแรก และ endDate ต้องไม่น้อยกว่า startDate',
              properties: {
                parameter: { type: 'string', minLength: 1, maxLength: 255 },
                parameters: {
                  type: 'array',
                  minItems: 1,
                  maxItems: 100,
                  items: { type: 'string', minLength: 1, maxLength: 255 },
                },
                startDate: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$', nullable: true },
                endDate: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$', nullable: true },
                result: nullableStringSchema(32),
                verifierCompany: nullableStringSchema(500),
                cemsModel: nullableStringSchema(500),
                rataReportLink: nullableStringSchema(1000),
                calibrationPhotoLink: nullableStringSchema(1000),
                attachments: {
                  type: 'array',
                  maxItems: 20,
                  default: [],
                  items: schemaRef('KwpAttachmentMetadata'),
                },
              },
            },
          },
        },
      },
    ],
  },
  KwpResubmitRequest: {
    type: 'object',
    additionalProperties: false,
    properties: {
      note: {
        type: 'string',
        maxLength: 1000,
        nullable: true,
        description: 'Optional; ค่าว่างถูก trim และ normalize เป็น null',
      },
    },
  },
  KwpWorkflowActionRequest: {
    oneOf: [
      {
        type: 'object',
        additionalProperties: false,
        required: ['action'],
        properties: { action: { type: 'string', enum: ['CANCEL'] } },
      },
      {
        type: 'object',
        additionalProperties: false,
        required: ['action', 'revisionReason'],
        properties: {
          action: { type: 'string', enum: ['REQUEST_REVISION'] },
          revisionReason: { type: 'string', minLength: 1, maxLength: 1000 },
          officerNote: {
            type: 'string',
            maxLength: 1000,
            nullable: true,
            description: 'Optional; ค่าว่างถูก trim และ normalize เป็น null',
          },
        },
      },
      {
        type: 'object',
        additionalProperties: false,
        required: ['action'],
        properties: {
          action: { type: 'string', enum: ['APPROVE'] },
          officerNote: {
            type: 'string',
            maxLength: 1000,
            nullable: true,
            description: 'Optional; ค่าว่างถูก trim และ normalize เป็น null',
          },
        },
      },
      {
        type: 'object',
        additionalProperties: false,
        required: ['action'],
        properties: {
          action: { type: 'string', enum: ['REJECT'] },
          revisionReason: {
            type: 'string',
            maxLength: 1000,
            nullable: true,
            description: 'Optional; ค่าว่างถูก trim และ normalize เป็น null',
          },
          officerNote: {
            type: 'string',
            maxLength: 1000,
            nullable: true,
            description: 'Optional; ค่าว่างถูก trim และ normalize เป็น null',
          },
        },
      },
    ],
  },
  IntegrationDeviceConfig: {
    type: 'object',
    additionalProperties: false,
    required: [
      'deviceCode',
      'protocol',
      'hostIp',
      'port',
      'slaveId',
      'comPort',
      'baudRate',
      'parity',
      'stopBits',
      'dataBits',
      'quantity',
      'readFunction',
      'dbUser',
      'dbPass',
      'dbName',
      'minuteTableName',
      'fiveMinuteTableName',
      'hourlyTableName',
      'deviceValueRangeMin',
      'deviceValueRangeMax',
    ],
    properties: {
      deviceCode: { type: 'string', minLength: 1 },
      protocol: { type: 'string', enum: protocolValues },
      hostIp: { type: 'string', nullable: true },
      port: { type: 'number', nullable: true },
      slaveId: {
        type: 'number',
        nullable: true,
        description: 'Slave ID สำหรับ Modbus หรือ device address สำหรับ DCON_ASCII / SERIAL_ASCII',
      },
      comPort: {
        oneOf: [{ type: 'number' }, { type: 'string' }],
        nullable: true,
        description: 'COM port สำหรับ serial protocols; รักษา number หรือ string เช่น COM3',
      },
      baudRate: { type: 'number', nullable: true },
      parity: { type: 'string', nullable: true },
      stopBits: { type: 'number', nullable: true },
      dataBits: { type: 'number', nullable: true },
      quantity: {
        type: 'number',
        nullable: true,
        description: 'Quantity สำหรับ MODBUS_TCP และ serial protocols; รักษา 0',
      },
      readFunction: {
        type: 'string',
        enum: ['READ_INPUT', 'READ_HOLDING'],
        nullable: true,
        description:
          'เฉพาะ MODBUS_RTU/MODBUS_TCP; ไม่ตั้งค่าหรือ protocol อื่นคืน null โดยไม่มี default',
      },
      dbUser: { type: 'string', nullable: true },
      dbPass: {
        type: 'string',
        nullable: true,
        description: 'ข้อมูลลับสำหรับ Worker; ห้าม cache หรือบันทึกลง log',
      },
      dbName: { type: 'string', nullable: true },
      minuteTableName: { type: 'string', nullable: true },
      fiveMinuteTableName: { type: 'string', nullable: true },
      hourlyTableName: { type: 'string', nullable: true },
      deviceValueRangeMin: { type: 'number', nullable: true },
      deviceValueRangeMax: { type: 'number', nullable: true },
    },
  },
  IntegrationParameterConfig: {
    type: 'object',
    additionalProperties: false,
    required: [
      'deviceCode',
      'addressId',
      'parameter',
      'parameterName',
      'parameterUnit',
      'testMode',
      'valueRange',
      'alertLow',
      'alertHigh',
      'valueFormat',
      'scaleMin',
      'scaleMax',
      'gain',
      'offset',
      'oxygenCorrection7Percent',
      'encoding',
      'standardCriteria',
      'eiaCriteria',
      'standardCondition',
      'dryBasis',
      'oxygenOrExcessAir',
      'status',
    ],
    properties: {
      deviceCode: { type: 'string', minLength: 1 },
      addressId: { type: 'number', nullable: true },
      parameter: {
        type: 'string',
        minLength: 1,
        description: 'ชื่อพารามิเตอร์สำหรับแสดงผลพร้อมหน่วย เช่น CO (ppm)',
      },
      parameterName: { type: 'string', nullable: true },
      parameterUnit: { type: 'string', nullable: true },
      testMode: {
        type: 'boolean',
        enum: [false],
        default: false,
        description: 'เลิกใช้ Test mode; response คืน false เสมอ รวม config เก่าที่เก็บ true',
      },
      valueRange: {
        type: 'object',
        nullable: true,
        additionalProperties: false,
        required: ['min', 'max'],
        properties: {
          min: { type: 'number', nullable: true },
          max: { type: 'number', nullable: true },
        },
      },
      alertLow: { type: 'number', nullable: true },
      alertHigh: { type: 'number', nullable: true },
      valueFormat: {
        type: 'string',
        nullable: true,
        example: '16bit',
        description: 'เช่น 16bit, MEASUREMENT_VALUE, CURRENT, VOLTAGE; คง code ตามที่บันทึก',
      },
      scaleMin: {
        type: 'number',
        nullable: true,
        example: -1.5,
        description: 'Scale min; ทุก valueFormat; ไม่มีค่าคืน null',
      },
      scaleMax: {
        type: 'number',
        nullable: true,
        example: 100,
        description: 'Scale max; ทุก valueFormat; ไม่มีค่าคืน null',
      },
      gain: {
        type: 'number',
        nullable: true,
        example: 0.25,
        description: 'ค่า Gain; ทุก valueFormat; ไม่มีค่าคืน null',
      },
      offset: { type: 'number', nullable: true },
      oxygenCorrection7Percent: {
        type: 'boolean',
        default: false,
        example: true,
        description:
          'ค่าตั้งค่า O₂ 7% ที่ Worker ใช้กับพารามิเตอร์ของอุปกรณ์นี้ ข้อมูลเดิมที่ไม่มีค่าเป็น false',
      },
      encoding: { type: 'string', nullable: true },
      standardCriteria: {
        oneOf: [{ type: 'number' }, { type: 'string' }],
        nullable: true,
      },
      eiaCriteria: {
        oneOf: [{ type: 'number' }, { type: 'string' }],
        nullable: true,
      },
      standardCondition: { type: 'boolean', nullable: true },
      dryBasis: { type: 'boolean', nullable: true },
      oxygenOrExcessAir: { type: 'boolean', nullable: true },
      status: { type: 'string', minLength: 1 },
    },
  },
  IntegrationStatusSchedule: {
    type: 'object',
    additionalProperties: false,
    required: ['parameter', 'startAt', 'endAt', 'status'],
    properties: {
      parameter: {
        type: 'string',
        minLength: 1,
        description: 'ชื่อพารามิเตอร์พร้อมหน่วย',
      },
      startAt: { type: 'string', nullable: true },
      endAt: { type: 'string', nullable: true },
      status: { type: 'string', minLength: 1 },
    },
  },
  IntegrationDeviceConfigsData: {
    type: 'object',
    additionalProperties: false,
    required: [
      'stationId',
      'measurementPointType',
      'systemType',
      'pointType',
      'pointName',
      'monitoringPointKind',
      'deviceConfigs',
      'parameterConfigs',
      'statusSchedules',
    ],
    properties: {
      stationId: { type: 'string', minLength: 1 },
      measurementPointType: {
        type: 'string',
        enum: ['CEMS', 'WPMS', 'MOBILE', 'STATION', 'UNKNOWN'],
      },
      systemType: { type: 'string', enum: systemTypeValues },
      pointType: { type: 'string', enum: ['STACK', 'WASTEWATER', 'OTHER'] },
      pointName: {
        type: 'string',
        description:
          'ชื่อจุดติดตั้งจาก point_name ของ active connected point หรือจุดในคำขอที่เลือกเมื่อไม่มี active connected point ที่ใช้ได้',
        example: 'ปล่อง A',
      },
      monitoringPointKind: {
        type: 'string',
        enum: ['CEMS', 'WPMS', 'MOBILE', 'STATION'],
        nullable: true,
      },
      deviceConfigs: {
        type: 'array',
        items: schemaRef('IntegrationDeviceConfig'),
      },
      parameterConfigs: {
        type: 'array',
        items: schemaRef('IntegrationParameterConfig'),
      },
      statusSchedules: {
        type: 'array',
        items: schemaRef('IntegrationStatusSchedule'),
      },
    },
  },
  FactoryDashboardMeasurementCriteriaRow: {
    type: 'object',
    additionalProperties: false,
    required: ['level', 'min', 'max'],
    properties: {
      level: { type: 'string', enum: ['normal', 'warning', 'critical'] },
      min: { type: 'number', nullable: true },
      max: { type: 'number', nullable: true },
    },
  },
  FactoryDashboardMeasurementCriteria: {
    type: 'object',
    additionalProperties: false,
    required: ['enabled', 'standardValue', 'rows'],
    properties: {
      enabled: { type: 'boolean' },
      standardValue: {
        oneOf: [{ type: 'number' }, { type: 'string' }],
        nullable: true,
      },
      rows: {
        type: 'array',
        items: schemaRef('FactoryDashboardMeasurementCriteriaRow'),
      },
    },
  },
  FactoryDashboardParameterStandard: {
    type: 'object',
    additionalProperties: false,
    required: ['parameter', 'standardCriteria', 'eiaCriteria'],
    properties: {
      parameter: {
        type: 'string',
        minLength: 1,
        description: 'ชื่อพารามิเตอร์สำหรับแสดงผลพร้อมหน่วย เช่น CO (ppm) หรือ BOD (mg/l)',
      },
      standardCriteria: {
        allOf: [schemaRef('FactoryDashboardMeasurementCriteria')],
        nullable: true,
      },
      eiaCriteria: {
        allOf: [schemaRef('FactoryDashboardMeasurementCriteria')],
        nullable: true,
      },
    },
  },
  FactoryDashboardMeasurementPoint: {
    type: 'object',
    additionalProperties: false,
    required: [
      'stationId',
      'pointName',
      'pointCode',
      'systemType',
      'parameters',
      'parameterStandards',
      'data',
      'latestMeasurement',
    ],
    properties: {
      ...pomsManagedStatusProperties,
      stationId: { type: 'string', nullable: true },
      pointName: { type: 'string', minLength: 1 },
      pointCode: { type: 'string', nullable: true },
      systemType: { type: 'string', enum: systemTypeValues },
      monitoringPointStatus: { type: 'string', nullable: true },
      parameters: {
        type: 'array',
        items: {
          type: 'string',
          minLength: 1,
          description: 'ชื่อพารามิเตอร์พร้อมหน่วย เช่น CO2 (ppm), CO (%) หรือ Flow Rate (m3/hr)',
        },
      },
      parameterStandards: {
        type: 'array',
        items: schemaRef('FactoryDashboardParameterStandard'),
      },
      latestMeasurement: schemaRef('HomeLatestMeasurement'),
      data: {
        type: 'array',
        description:
          'ข้อมูลชั่วโมงล่าสุดที่มีและจบแล้ว โดยคง cdate/ctime จริง อาจเป็นข้อมูลเก่า ใช้ latestMeasurement.freshness ตรวจ current/stale/noData; key ของค่าตรวจวัดเป็นชื่อพารามิเตอร์พร้อมหน่วย และ operational status อาจเป็น string',
        items: {
          type: 'object',
          additionalProperties: {
            oneOf: [{ type: 'number' }, { type: 'string' }],
            nullable: true,
          },
          properties: {
            station_id: { type: 'string' },
            cdate: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
            ctime: { type: 'string', pattern: '^(?:[01]\\d|2[0-3])[:.]\\d{2}[:.]\\d{2}$' },
          },
        },
      },
    },
  },
  IntegrationFactoryDashboardRow: {
    type: 'object',
    additionalProperties: false,
    required: [
      'id',
      'eligibleFactoryId',
      'factoryId',
      'factoryName',
      'newRegistrationNo',
      'oldRegistrationNo',
      'factoryLogoUrl',
      'industryMainOrder',
      'industryMainOrderLabel',
      'industrySubOrder',
      'eia',
      'hasEia',
      'regionCode',
      'regionName',
      'provinceCode',
      'provinceName',
      'province',
      'address',
      'latitude',
      'longitude',
      'districtCode',
      'districtName',
      'industrialAreaType',
      'industrialAreaTypeLabel',
      'industrialEstateCode',
      'industrialEstateName',
      'isEligible',
      'eligibilityStatus',
      'hasLatestHourlyMeasurement',
      'monitoringPointCountBySystem',
      'status',
      'measurementPoints',
    ],
    properties: {
      id: { type: 'integer', nullable: true },
      eligibleFactoryId: { type: 'integer', nullable: true },
      factoryId: { type: 'string', minLength: 1, maxLength: 64 },
      factoryName: { type: 'string', minLength: 1 },
      newRegistrationNo: { type: 'string', pattern: '^\\d{14}$', nullable: true },
      oldRegistrationNo: { type: 'string', nullable: true },
      factoryLogoUrl: { type: 'string', format: 'uri', nullable: true },
      industryMainOrder: { type: 'string', nullable: true },
      industryMainOrderLabel: { type: 'string', nullable: true },
      industrySubOrder: { type: 'string', nullable: true },
      eia: { type: 'string', nullable: true },
      hasEia: { type: 'boolean', nullable: true },
      regionCode: { type: 'string', nullable: true },
      regionName: { type: 'string', nullable: true },
      provinceCode: { type: 'string', nullable: true },
      provinceName: { type: 'string', nullable: true },
      province: { type: 'string', nullable: true },
      address: { type: 'string', nullable: true },
      latitude: { type: 'string', nullable: true },
      longitude: { type: 'string', nullable: true },
      districtCode: { type: 'string', nullable: true },
      districtName: { type: 'string', nullable: true },
      industrialAreaType: {
        type: 'string',
        enum: ['INDUSTRIAL_ESTATE', 'OUTSIDE_INDUSTRIAL_ESTATE'],
        nullable: true,
      },
      industrialAreaTypeLabel: {
        type: 'string',
        enum: ['ในนิคมอุตสาหกรรม', 'นอกนิคมอุตสาหกรรม'],
        nullable: true,
      },
      industrialEstateCode: { type: 'string', nullable: true },
      industrialEstateName: { type: 'string', nullable: true },
      isEligible: { type: 'boolean', enum: [true] },
      eligibilityStatus: { type: 'string', enum: ['เข้าข่าย'] },
      hasLatestHourlyMeasurement: { type: 'boolean' },
      monitoringPointCountBySystem: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['systemType', 'count'],
          properties: {
            systemType: { type: 'string', enum: systemTypeValues },
            count: { type: 'integer', minimum: 0 },
          },
        },
      },
      status: { type: 'string', enum: ['แสดง', 'ซ่อน', 'ยกเลิกการเชื่อมต่อ'] },
      measurementPoints: {
        type: 'array',
        items: schemaRef('FactoryDashboardMeasurementPoint'),
      },
    },
  },
  IntegrationFactoryDashboardResponse: {
    type: 'object',
    additionalProperties: false,
    required: ['success', 'data', 'meta'],
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: {
        type: 'array',
        minItems: 1,
        maxItems: 1,
        items: schemaRef('IntegrationFactoryDashboardRow'),
      },
      meta: {
        type: 'object',
        additionalProperties: false,
        required: ['total'],
        properties: { total: { type: 'integer', minimum: 1, maximum: 1 } },
      },
    },
  },
  IntegrationDeviceConfigsResponse: {
    type: 'object',
    additionalProperties: false,
    required: ['success', 'data'],
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: schemaRef('IntegrationDeviceConfigsData'),
    },
  },
  IntegrationAlertEventBatchRequest: {
    type: 'object',
    additionalProperties: true,
    required: ['events'],
    properties: {
      events: {
        type: 'array',
        minItems: 1,
        maxItems: 500,
        items: {
          type: 'object',
          additionalProperties: true,
          description:
            'JSON object ที่เก็บตามค่าที่รับมา ไม่ตรวจหรือ normalize field ทางธุรกิจ ไม่ต้องมี connected station และไม่เปรียบเทียบค่าเกิน',
        },
      },
    },
  },
  IntegrationAlertReceiptBatchResponse: {
    type: 'object',
    additionalProperties: false,
    required: ['success', 'data'],
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: {
        type: 'object',
        additionalProperties: false,
        required: [
          'mode',
          'receiptId',
          'receivedAt',
          'total',
          'stored',
          'created',
          'duplicate',
          'failed',
          'results',
        ],
        properties: {
          mode: { type: 'string', enum: ['STORE_ONLY'] },
          receiptId: {
            type: 'string',
            format: 'uuid',
            description: 'ID ของ batch receipt ไม่ใช่ alert event ID',
          },
          receivedAt: { type: 'string', format: 'date-time' },
          total: { type: 'integer', minimum: 1, maximum: 500 },
          stored: {
            type: 'integer',
            minimum: 1,
            maximum: 500,
            description: 'จำนวนรายการที่เก็บใน receipt สำเร็จ เท่ากับ total',
          },
          created: { type: 'integer', enum: [0], description: 'ไม่สร้าง alert event' },
          duplicate: {
            type: 'integer',
            enum: [0],
            description: 'ไม่ตรวจ identity; request ซ้ำเก็บเป็น receipt ใหม่',
          },
          failed: { type: 'integer', enum: [0] },
          results: {
            type: 'array',
            minItems: 1,
            maxItems: 500,
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['index', 'success', 'created', 'duplicate', 'event'],
              properties: {
                index: { type: 'integer', minimum: 0, maximum: 499 },
                success: { type: 'boolean', enum: [true] },
                created: { type: 'boolean', enum: [false] },
                duplicate: { type: 'boolean', enum: [false] },
                event: {
                  type: 'object',
                  nullable: true,
                  enum: [null],
                  description: 'เป็น null เสมอ เพราะไม่สร้างหรือค้น alert event',
                },
              },
            },
          },
        },
      },
    },
  },
  AlertEventStatusRequest: {
    type: 'object',
    additionalProperties: false,
    required: ['notificationStatus'],
    properties: {
      notificationStatus: {
        type: 'string',
        enum: [...ALERT_EVENT_NOTIFICATION_STATUSES],
      },
      note: { type: 'string', maxLength: 1000 },
    },
  },
  AlertEmailPreviewRequest: {
    type: 'object',
    additionalProperties: false,
    required: ['eventIds', 'scheduledAt'],
    properties: {
      eventIds: {
        type: 'array',
        minItems: 1,
        maxItems: 100,
        uniqueItems: true,
        items: { type: 'integer', minimum: 1 },
      },
      scheduledAt: {
        type: 'string',
        format: 'date-time',
        description:
          'วันที่จริงพร้อม Z หรือ offset; รอบต้องไม่ก่อนสิ้นสุดช่วงตรวจวัด; เป็นรอบส่งที่ขอ preview ไม่ใช่วันที่หรือเวลาที่แสดงในเรื่องอีเมล ซึ่งใช้ eventDate และ startedAt ของเหตุการณ์; preview ไม่บังคับนาทีตาม policy ของ worker และไม่ส่งหรือจัดคิวจริง',
      },
    },
  },
  AlertEmailPreview: {
    type: 'object',
    required: ['scheduledAt', 'eventCount', 'subject', 'text', 'html'],
    properties: {
      scheduledAt: {
        type: 'string',
        format: 'date-time',
        description:
          'รอบส่งที่ขอ preview; ไม่ใช่เวลาเริ่มตรวจวัดในเรื่องอีเมล; เช่น ข้อมูลชั่วโมง 11:00 ขอรอบ 12:00 หรือรอบถัดไป 13:00 เรื่องยังแสดง 11.00',
        example: '2026-10-05T12:00:00+07:00',
      },
      eventCount: { type: 'integer', minimum: 1, example: 1 },
      subject: {
        type: 'string',
        description:
          'เรื่องตามแม่แบบ PDF ทั้ง 6 แบบ; วันที่ d-m-พ.ศ. ใช้ eventDate; รายชั่วโมงแสดง startedAt เวลาไทย HH.mm และจำนวนบริษัทในชุด ไม่ใช้ scheduledAt',
        example:
          'D-POMS แจ้งเตือนผลตรวจวัดมลพิษเกินค่ามาตรฐานกระทรวงอุตสาหกรรม ในวันที่ 5-10-2569 เวลา 11.00 น. จำนวน 1 บริษัท',
      },
      text: {
        type: 'string',
        description:
          'จดหมายเรียน เจ้าหน้าที่ที่เกี่ยวข้อง; เรื่อง; ประกาศทดสอบระบบ 3 ย่อหน้าก่อนรายละเอียดทุกประเภท ระบุว่าไม่มีผลผูกพันหรือผลทางกฎหมายและผู้รับไม่จำเป็นต้องดำเนินการใด ๆ; บริษัท/ทะเบียน/จังหวัด; ลำดับจุด CEMS/WPMS; พารามิเตอร์; ข้อความดำเนินการ; ลายเซ็นและข้อมูลติดต่อกรมโรงงานอุตสาหกรรมตาม PDF ไม่มีปุ่มหรือลิงก์เพิ่มเติม; ระยะเวลารวมข้อ 6 ใช้ firstAbnormalAt ถึง endedAt ของค่าผิดปกติล่าสุด; confirmedAbnormalAt ใช้ยืนยันเงื่อนไข ไม่ใช่เวลาสิ้นสุด; ไม่มี endedAt แสดงระยะเวลาไม่ระบุ; หาก timestamp ผิดรูปแบบหรือ endedAt ก่อนเวลาเริ่ม/เวลายืนยัน ตอบ 400 BAD_REQUEST',
        example:
          'เรียน เจ้าหน้าที่ที่เกี่ยวข้อง\nเรื่อง D-POMS แจ้งเตือนผลตรวจวัดมลพิษเกินค่ามาตรฐานกระทรวงอุตสาหกรรม ในวันที่ 5-10-2569 เวลา 11.00 น. จำนวน 1 บริษัท\n\nขณะนี้อยู่ระหว่างการทดสอบระบบแจ้งเตือน ข้อความแจ้งเตือนที่ท่านได้รับเป็นเพียงส่วนหนึ่งของการทดสอบระบบเท่านั้น ไม่มีผลผูกพันหรือผลทางกฎหมายใด ๆ\n\nจึงขอความร่วมมือผู้ประกอบการโรงงานทุกท่าน ไม่จำเป็นต้องดำเนินการใด ๆ ภายหลังได้รับข้อความแจ้งเตือนนี้\n\nขออภัยในความไม่สะดวก และขอขอบคุณในความร่วมมือ\n\n1) บริษัท ตัวอย่าง จำกัด (01000000000001) จังหวัด ระยอง\n    1.1 Stack 1 (CEMS)\n        - SO2 = 250 ppm\n\n** โปรดดำเนินการตรวจสอบ และแก้ไขโดยเร็ว **\nขอแสดงความนับถือ\n--------------------------------------------------\nศูนย์เฝ้าระวังสิ่งแวดล้อมอุตสาหกรรม\nกองวิจัยและเตือนภัยมลพิษโรงงาน กรมโรงงานอุตสาหกรรม\nโทร. 02-430-6312 ต่อ 2109\nไปรษณีย์อิเล็กทรอนิกส์ : poms.support@diw.mail.go.th\nLine ID : @iemcdiw',
      },
      html: {
        type: 'string',
        description:
          'อีเมล HTML แบบการ์ดสีขาวบนพื้นเทาอ่อน หัวเรื่องสีน้ำเงินเข้มและข้อความสีเข้ม มีประกาศทดสอบระบบ 3 ย่อหน้าสีแดง #c62828 หลังเรื่องและก่อนรายละเอียดทุกประเภท ข้อความตรงกับ plain text แยกบริษัท/จุด/แถวค่าตรวจวัดให้อ่านง่าย เน้นข้อความดำเนินการเดิมด้วยพื้นสีอ่อน มี inline styles และ escape ข้อมูล คงข้อความ/ข้อมูลตาม PDF และเงื่อนไขที่ยืนยัน ไม่มี script หรือปุ่ม CTA',
        example:
          '<!DOCTYPE html><html lang="th"><body>เรียน เจ้าหน้าที่ที่เกี่ยวข้อง...</body></html>',
      },
    },
  },
  AlertEmailDelivery: {
    type: 'object',
    additionalProperties: false,
    required: [
      'id',
      'batchId',
      'cadence',
      'alertType',
      'systemType',
      'scheduledAt',
      'periodStart',
      'periodEnd',
      'recipient',
      'cc',
      'subject',
      'text',
      'html',
      'eventIds',
      'status',
      'attempts',
      'nextAttemptAt',
      'messageId',
      'errorCode',
      'acceptedRecipients',
      'rejectedRecipients',
      'createdAt',
      'updatedAt',
      'completedAt',
    ],
    properties: {
      id: { type: 'integer', minimum: 1 },
      batchId: { type: 'integer', minimum: 1 },
      cadence: {
        type: 'string',
        enum: ['HOURLY', 'DAILY'],
        description:
          'ABNORMAL_VALUE ใหม่ใช้ HOURLY: ตรวจทุกชั่วโมงและแจ้งเมื่อ Normal readings ผิดปกติต่อเนื่องครบ 5 ชั่วโมงจริง เช่น 08:00–13:00 รวม 6 ค่า; ไม่รอ 09:00 หรือ delay ของค่าเกินมาตรฐาน; จำกัด 1 ครั้งต่อพารามิเตอร์/หน่วย/จุด/วัน Asia/Bangkok รวมทุกประเภทและ episode; ข้ามวันนับต่อและใช้โควตาใหม่เมื่อมีค่าผิดปกติใหม่ของวันนั้น ส่วน STANDARD_EXCEEDED/EIA_EXCEEDED ใช้ HOURLY และรายงานครบ/ต่อเนื่องใช้ DAILY; ประวัติเดิมคง snapshot',
      },
      alertType: { type: 'string', enum: [...ALERT_EVENT_ALERT_TYPES] },
      systemType: { type: 'string', enum: systemTypeValues, nullable: true },
      scheduledAt: {
        type: 'string',
        format: 'date-time',
        description:
          'รอบที่จัดคิวส่ง ไม่ใช่เวลาเริ่มตรวจวัด; batch STANDARD_EXCEEDED/EIA_EXCEEDED รายชั่วโมงใหม่อิงนาทีรอบส่ง โดย delay 0 ใช้ต้นชั่วโมงและรวมเหตุการณ์ที่ detectedAt ไม่เกินเวลาเริ่มรอบ; callback ช้าหรืองานก่อนหน้ายังไม่จบให้เริ่มเมื่อพร้อมโดยคงรอบและ cutoff เดิม; ข้อมูลชั่วโมง 11:00 รับตอน 12:06 รอรอบ 13:00 แต่เรื่องยังแสดง 11.00; ABNORMAL_VALUE ใช้รอบที่ตรวจพบว่าผิดปกติครบ 5 ชั่วโมงจริงโดยไม่รอ delay; คิวเดิมเป็น immutable snapshot ไม่เปลี่ยนรอบย้อนหลัง; SMTP retry อาจเกิดระหว่างรอบและเวลา Inbox ขึ้นอยู่กับ SMTP',
        example: '2026-10-05T13:00:00+07:00',
      },
      ...Object.fromEntries(
        ['periodStart', 'periodEnd', 'createdAt', 'updatedAt'].map((field) => [
          field,
          { type: 'string', format: 'date-time' },
        ]),
      ),
      recipient: { type: 'string', format: 'email' },
      cc: {
        type: 'array',
        items: { type: 'string', format: 'email' },
        description: 'รวม diw.iemc@gmail.com ทุกฉบับ',
      },
      subject: {
        type: 'string',
        description:
          'snapshot เรื่องอีเมล ณ เวลาจัดคิว; การเปลี่ยนแม่แบบ PDF ไม่สร้างข้อความใหม่หรือส่งซ้ำอัตโนมัติสำหรับ batch เดิม',
      },
      text: {
        type: 'string',
        description:
          'snapshot จดหมาย plain text ณ เวลาจัดคิว; อีเมลที่สร้างด้วยแม่แบบปัจจุบันมีประกาศทดสอบระบบ 3 ย่อหน้าก่อนรายละเอียด ไม่แก้ snapshot เดิมย้อนหลัง',
      },
      html: {
        type: 'string',
        description:
          'snapshot จดหมาย HTML ณ เวลาจัดคิว; อีเมลที่สร้างด้วยแม่แบบปัจจุบันมีประกาศทดสอบระบบสีแดง #c62828 หลังเรื่องและก่อนรายละเอียด ไม่แก้ snapshot เดิมย้อนหลัง',
      },
      eventIds: { type: 'array', items: { type: 'integer', minimum: 1 } },
      status: {
        type: 'string',
        enum: [
          'QUEUED',
          'PROCESSING',
          'SMTP_ACCEPTED',
          'RETRY_PENDING',
          'FAILED',
          'UNKNOWN',
          'SKIPPED',
        ],
        description:
          'SMTP_ACCEPTED หมายถึง SMTP รับแล้ว; UNKNOWN ต้องตรวจสอบก่อนส่งซ้ำ; SKIPPED คือ event eligibility ไม่ผ่านก่อนส่ง รวมค่ารายชั่วโมงเดิมที่ไม่เกินเกณฑ์จริง; แยกจาก notificationStatus',
      },
      attempts: { type: 'integer', minimum: 0, maximum: 5 },
      nextAttemptAt: { type: 'string', format: 'date-time', nullable: true },
      completedAt: { type: 'string', format: 'date-time', nullable: true },
      messageId: { type: 'string', nullable: true },
      errorCode: {
        type: 'string',
        nullable: true,
        description:
          'RECIPIENT_SCOPE_CHANGED สำหรับ SKIPPED ครอบคลุม event eligibility ที่ไม่ผ่าน ไม่ได้หมายถึงเปลี่ยนอีเมลผู้รับเท่านั้น',
      },
      acceptedRecipients: { type: 'array', items: { type: 'string', format: 'email' } },
      rejectedRecipients: { type: 'array', items: { type: 'string', format: 'email' } },
    },
  },
  AlertEmailPreviewResponse: {
    type: 'object',
    required: ['success', 'data'],
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: schemaRef('AlertEmailPreview'),
    },
  },
  AlertEmailDeliveryResponse: {
    type: 'object',
    required: ['success', 'data'],
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: schemaRef('AlertEmailDelivery'),
    },
  },
  EmailTestRequest: {
    type: 'object',
    additionalProperties: false,
    properties: {
      subject: { type: 'string', minLength: 1, maxLength: 120 },
      message: { type: 'string', minLength: 1, maxLength: 1000 },
    },
  },
  OfficerNotificationRecipientRequest: {
    type: 'object',
    additionalProperties: false,
    required: ['recipientType', 'emails'],
    properties: {
      recipientType: { type: 'string', enum: ['PROVINCE', 'INDUSTRIAL_ESTATE'] },
      provinceName: { type: 'string', minLength: 1, maxLength: 128, nullable: true },
      emails: {
        type: 'array',
        minItems: 1,
        maxItems: 20,
        items: { type: 'string', format: 'email', maxLength: 255 },
      },
    },
    description:
      'recipientType=PROVINCE ต้องส่ง provinceName; recipientType=INDUSTRIAL_ESTATE ห้ามส่ง provinceName',
  },
  OfficerNotificationAddEmailRequest: {
    type: 'object',
    additionalProperties: false,
    required: ['email'],
    properties: {
      email: { type: 'string', format: 'email', maxLength: 255 },
    },
  },
  CsvExportResponse: {
    type: 'string',
    format: 'binary',
  },
  AttachmentContentResponse: {
    type: 'string',
    format: 'binary',
  },
};

/**
 * OpenAPI 3.0 does not merge `additionalProperties: false` across `allOf` object
 * branches. Flatten the shared request shapes so inherited fields remain valid
 * while unknown fields are still rejected by the published contract.
 */
function flattenObjectSchema(schemaName: string, baseSchemaName: string): void {
  const composedSchema = componentSchemas[schemaName];
  const baseSchema = componentSchemas[baseSchemaName];
  const branches = composedSchema.allOf;
  if (!Array.isArray(branches)) {
    return;
  }
  if (branches.length !== 2) {
    throw new Error(`Expected ${schemaName} to contain exactly two allOf branches`);
  }

  const extensionSchema = branches[1] as OpenApiObject;
  const baseRequired = Array.isArray(baseSchema.required) ? (baseSchema.required as string[]) : [];
  const extensionRequired = Array.isArray(extensionSchema.required)
    ? (extensionSchema.required as string[])
    : [];

  componentSchemas[schemaName] = {
    type: 'object',
    additionalProperties: false,
    required: [...new Set([...baseRequired, ...extensionRequired])],
    properties: {
      ...((baseSchema.properties as Record<string, OpenApiObject>) ?? {}),
      ...((extensionSchema.properties as Record<string, OpenApiObject>) ?? {}),
    },
  };
}

flattenObjectSchema('Kwp01Request', 'KwpBaseRequest');
flattenObjectSchema('Kwp02Or04Request', 'KwpBaseRequest');
flattenObjectSchema('Kwp03Request', 'KwpBaseRequest');
flattenObjectSchema('Kwp05Request', 'KwpBaseRequest');
extendKwpHandoffSchemas(componentSchemas);

const extraResponses: Record<string, OpenApiObject> = {
  TooManyRequests: {
    description: 'เกินอัตราการเรียกใช้งานหรือ concurrency limit',
    content: {
      'application/json': {
        schema: schemaRef('ErrorEnvelope'),
      },
    },
  },
  Gone: {
    description: 'Signed URL หมดอายุ',
    content: {
      'application/json': {
        schema: schemaRef('ErrorEnvelope'),
      },
    },
  },
};

const extraSecuritySchemes: Record<string, OpenApiObject> = {
  deviceConfigApiKey: {
    type: 'apiKey',
    in: 'header',
    name: 'X-API-Key',
    description: 'API key สำหรับ integration ดึง device config',
  },
  alertEventApiKey: {
    type: 'apiKey',
    in: 'header',
    name: 'X-API-Key',
    description: 'API key สำหรับ integration ส่ง alert events',
  },
  factoryDashboardApiKey: {
    type: 'apiKey',
    in: 'header',
    name: 'X-API-Key',
    description: 'API key เฉพาะสำหรับ integration อ่าน dashboard โรงงานรายเดียว',
  },
};

const extraPaths: Record<string, OpenApiObject> = {
  '/health': {
    get: {
      ...publicOperation({
        tag: 'Common',
        summary: 'Health check',
        operationId: 'getHealth',
        successSchema: {
          type: 'object',
          additionalProperties: false,
          required: ['success', 'status', 'timestamp'],
          properties: {
            success: { type: 'boolean', enum: [true] },
            status: { type: 'string', example: 'ok' },
            timestamp: { type: 'string', format: 'date-time' },
          },
        },
      }),
      servers: [{ url: '/', description: 'Application root; endpoint นี้อยู่นอก API prefix' }],
    },
  },
  '/': {
    get: publicOperation({
      tag: 'Common',
      summary: 'API root',
      operationId: 'getApiRoot',
      successSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['success', 'message', 'version'],
        properties: {
          success: { type: 'boolean', enum: [true] },
          message: { type: 'string', example: 'POMS API' },
          version: { type: 'string', example: '0.1.0' },
        },
      },
    }),
  },
  '/docs': {
    get: publicOperation({
      tag: 'API Docs',
      summary: 'Interactive Swagger UI',
      operationId: 'getApiDocs',
      successDescription: 'Redirect ไป /api/v1/docs/',
      successStatus: '308',
      successSchema: {
        type: 'string',
      },
      extraResponses: {},
    }),
  },
  '/docs/swagger-initializer.js': {
    get: publicOperation({
      tag: 'API Docs',
      summary: 'Swagger initializer',
      operationId: 'getApiDocsInitializer',
      successSchema: { type: 'string' },
      successDescription: 'ไฟล์ JavaScript สำหรับ initialize Swagger UI',
    }),
  },
  '/openapi.json': {
    get: publicOperation({
      tag: 'API Docs',
      summary: 'OpenAPI document',
      operationId: 'getOpenApiDocument',
      successSchema: { type: 'object', additionalProperties: true },
    }),
  },
  '/auth/login': {
    post: publicOperation({
      tag: 'Authentication',
      summary: 'Login',
      operationId: 'login',
      description:
        'ตรวจ users.identity_provider=local ก่อน แม้ส่ง accountType=api; เลือกบัญชีที่ยังไม่ลบก่อนแถวเก่าชื่อเดียวกัน และรวมบัญชี soft-deleted เมื่อไม่พบแถวปัจจุบัน; ' +
        'ถ้าพบ local แต่รหัสผ่าน/สถานะ/persona ไม่ผ่าน คืน generic 401 และไม่เรียก DIW. ' +
        'ไป provider ที่ตั้งค่าไว้เฉพาะเมื่อไม่พบ local identity; accountType=poms หรือ provider=local ยังคง local-only. ' +
        'บัญชี i_industry ที่ sync ไว้ต้องยืนยัน DIW ใหม่ทุกครั้ง. DIW HTTP 200 ที่ status=false ยังคืน 401; ' +
        'ไม่เรียก NEXT API แทน DIW. ส่ง X-Request-Id ที่ backend สร้างให้ใช้ติดตาม safe auth logs. ' +
        'operator persona คืนจังหวัดรายโรงงานใน user.ownedFactories จากรายการเข้าข่ายปัจจุบัน จับคู่ FID กับเลขทะเบียนใหม่หรือ source_factory_id ของข้อมูลเดิม แล้วเทียบกับตาราง provinces. เมื่อไม่พบหรือยืนยันจังหวัดไม่ได้ คืน provinceId=null สำหรับโรงงานนั้นพร้อม 200. การ sync คงค่าจังหวัดของแถว factories ที่มีอยู่ และตั้งจังหวัดตามผลค้นหาสำหรับโรงงาน DIW ที่สร้างใหม่',
      requestBody: jsonRequestBody(schemaRef('LoginRequest'), loginExample),
      successSchema: schemaRef('AuthSessionResponse'),
      extraResponses: {
        '200': {
          ...successResponse('ยืนยันตัวตนสำเร็จ', schemaRef('AuthSessionResponse')),
          headers: {
            'X-Request-Id': {
              description: 'UUID ที่ backend สร้างใหม่สำหรับติดตาม log ของคำขอ login',
              schema: { type: 'string', format: 'uuid' },
            },
          },
        },
        '401': {
          ...errorResponse('Credential, สถานะบัญชี หรือ identity ไม่ผ่าน; ไม่เปิดเผยสาเหตุเฉพาะ', {
            success: false,
            error: { code: 'UNAUTHORIZED', message: 'Invalid credentials' },
          }),
          headers: {
            'X-Request-Id': {
              description: 'UUID ที่ backend สร้างใหม่สำหรับติดตาม log ของคำขอ login',
              schema: { type: 'string', format: 'uuid' },
            },
          },
        },
        '429': { $ref: '#/components/responses/TooManyRequests' },
        '500': authFactoryProvinceReadError,
      },
    }),
  },
  '/auth/me': {
    get: securedOperation({
      tag: 'Authentication',
      summary: 'Current user profile',
      operationId: 'getCurrentUser',
      description:
        'คืน profile, permissionMode และสิทธิ์ล่าสุดจากฐานข้อมูล; token เดิมมีผลสิทธิ์ใหม่ตั้งแต่คำขอถัดไป โดยคง persona ที่เลือกไว้สำหรับ citizen/operator. custom legacy edit/approve ที่บันทึก scope null ใช้ scope และ qualifiers ของ saved view ของ resource เดียวกันเท่านั้น ไม่ fallback role หรือ profile; ถ้า view ถูก deny ไม่มี scope ที่ใช้ได้ หรือขาด region/province/estate qualifier ให้ไม่มี action นั้น; data-scoped view/search/export/direct_connect ที่ scope null หรือไม่ถูกต้องไม่ให้สิทธิ์. ' +
        'operator persona อ่านจังหวัดรายโรงงานจากรายการเข้าข่ายปัจจุบันและคืน user.ownedFactories ตามกติกาเดียวกับ login',
      successSchema: schemaRef('AuthSessionResponse'),
      extraResponses: { '500': authFactoryProvinceReadError },
    }),
  },
  '/laws': {
    get: publicOperation({
      tag: 'Laws',
      summary: 'โหลดรายการกฎหมายทั้งหมด',
      operationId: 'listLaws',
      description:
        'Public endpoint; ตอบรายการทั้งหมดในครั้งเดียว ไม่มี pagination, filter หรือ sort query',
      successSchema: schemaRef('LawListResponse'),
    }),
    post: securedOperation({
      tag: 'Laws',
      summary: 'เพิ่มรายการกฎหมายพร้อมไฟล์แนบ',
      operationId: 'createLaw',
      description: `อัปโหลด multipart/form-data รับไฟล์ทั่วไป 1 ไฟล์ ขนาดไม่เกิน 10 MiB. ${generalUploadPolicyDescription}`,
      requestBody: multipartRequestBody(
        schemaRef('CreateLawRequest'),
        { file: { contentType: '*/*' } },
        createLawExample,
      ),
      successStatus: '201',
      successDescription: 'สร้างรายการกฎหมายสำเร็จ',
      successSchema: schemaRef('LawResponse'),
      extraResponses: {
        '400': errorResponse(
          'ข้อมูล multipart หรือไฟล์ไม่ผ่าน validation',
          lawValidationErrorExample,
        ),
      },
    }),
  },
  '/laws/{id}': {
    put: securedOperation({
      tag: 'Laws',
      summary: 'แก้ไขรายการกฎหมาย',
      operationId: 'updateLaw',
      description:
        'ส่งข้อมูลล่าสุดครบทุก field; file เป็น optional และเมื่อไม่ส่งจะเก็บไฟล์เดิมไว้',
      parameters: [contentIdParameter],
      requestBody: multipartRequestBody(
        schemaRef('UpdateLawRequest'),
        { file: { contentType: '*/*' } },
        updateLawExample,
      ),
      successDescription: 'แก้ไขรายการกฎหมายสำเร็จ',
      successSchema: schemaRef('LawResponse'),
      extraResponses: {
        '400': errorResponse(
          'UUID, ข้อมูล multipart หรือไฟล์ไม่ผ่าน validation',
          lawValidationErrorExample,
        ),
      },
    }),
    delete: securedOperation({
      tag: 'Laws',
      summary: 'ลบรายการกฎหมาย',
      operationId: 'deleteLaw',
      parameters: [contentIdParameter],
      successDescription: 'ลบรายการกฎหมายสำเร็จ',
      successSchema: schemaRef('DeletedContentResponse'),
    }),
  },
  '/laws/{id}/file': {
    get: publicOperation({
      tag: 'Laws',
      summary: 'ดาวน์โหลดไฟล์กฎหมาย',
      operationId: 'downloadLawFile',
      description:
        'Public endpoint ที่ file.downloadUrl ชี้มาโดยตรง; ตอบไฟล์ตาม MIME ที่บันทึก พร้อม Content-Disposition แบบ attachment',
      parameters: [contentIdParameter],
      successDescription: 'ไฟล์แนบของรายการกฎหมาย',
      successSchema: { type: 'string', format: 'binary' },
      successContentType: '*/*',
    }),
  },
  '/faqs': {
    get: publicOperation({
      tag: 'FAQs',
      summary: 'โหลดคำถามที่พบบ่อยทั้งหมด',
      operationId: 'listFaqs',
      description:
        'Public endpoint; ตอบรายการทั้งหมดในครั้งเดียว ไม่มี pagination, filter หรือ sort query',
      successSchema: schemaRef('FaqListResponse'),
    }),
    post: securedOperation({
      tag: 'FAQs',
      summary: 'เพิ่มคำถามที่พบบ่อย',
      operationId: 'createFaq',
      requestBody: faqRequestBody(),
      successStatus: '201',
      successDescription: 'สร้างคำถามที่พบบ่อยสำเร็จ',
      successSchema: schemaRef('FaqResponse'),
      extraResponses: {
        '400': errorResponse(
          'ข้อมูลหรือไฟล์ไม่ผ่าน validation; VALIDATION_ERROR หรือ UPLOAD_ERROR (เกินขนาด/จำนวนไฟล์ หรือ multipart ไม่ถูกต้อง)',
          faqValidationErrorExample,
        ),
      },
    }),
  },
  '/faqs/{id}': {
    put: securedOperation({
      tag: 'FAQs',
      summary: 'แก้ไขคำถามที่พบบ่อย',
      operationId: 'updateFaq',
      parameters: [contentIdParameter],
      requestBody: faqRequestBody(),
      successDescription: 'แก้ไขคำถามที่พบบ่อยสำเร็จ',
      successSchema: schemaRef('FaqResponse'),
      extraResponses: {
        '400': errorResponse(
          'UUID ข้อมูลหรือไฟล์ไม่ผ่าน validation; VALIDATION_ERROR หรือ UPLOAD_ERROR',
          faqValidationErrorExample,
        ),
        '409': errorResponse('CONFLICT: รายการแนบถูกแก้ไขพร้อมกัน กรุณาโหลดข้อมูลใหม่', {
          success: false,
          error: { code: 'CONFLICT', message: 'FAQ changed; reload before saving' },
        }),
      },
    }),
    delete: securedOperation({
      tag: 'FAQs',
      summary: 'ลบคำถามที่พบบ่อย',
      operationId: 'deleteFaq',
      parameters: [contentIdParameter],
      successDescription: 'ลบคำถามที่พบบ่อยสำเร็จ',
      successSchema: schemaRef('DeletedContentResponse'),
    }),
  },
  '/faqs/{id}/attachments/{attachmentId}': {
    get: publicOperation({
      tag: 'FAQs',
      summary: 'ดาวน์โหลดไฟล์แนบคำถามที่พบบ่อย',
      operationId: 'downloadFaqAttachment',
      description:
        'Public; เฉพาะไฟล์ที่ยังอยู่ใน FAQ ที่ยังไม่ถูกลบ; ตอบ Content-Disposition: attachment, Cache-Control: no-store, X-Content-Type-Options: nosniff; ไฟล์ที่นำออกไม่สามารถดาวน์โหลดผ่าน API ได้',
      parameters: [
        contentIdParameter,
        {
          name: 'attachmentId',
          in: 'path',
          required: true,
          schema: { type: 'string', format: 'uuid' },
        },
      ],
      successSchema: { type: 'string', format: 'binary' },
      successContentType: 'application/octet-stream',
      extraResponses: {
        '400': errorResponse('UUID ไม่ถูกต้อง', faqValidationErrorExample),
        '404': errorResponse('ไม่พบ FAQ หรือไฟล์แนบ', {
          success: false,
          error: { code: 'NOT_FOUND', message: 'FAQ attachment not found' },
        }),
      },
    }),
  },
  '/users': {
    get: securedOperation({
      tag: 'Permissions',
      summary: 'List managed users',
      operationId: 'listUsers',
      successSchema: schemaRef('ManagedUserListResponse'),
      parameters: [
        queryInteger('page', 'เลขหน้าสำหรับ pagination'),
        queryInteger('perPage', 'จำนวนรายการต่อหน้า', false, 1, 100),
        queryString('search', 'คำค้นหา trim แล้ว 1-128 ตัวอักษร', false, 128),
        queryString('roleCode', 'กรอง role code', false, 32),
        queryEnum('status', ['active', 'suspended', 'all'], 'กรองสถานะ', false, 'all'),
      ],
    }),
    post: securedOperation({
      tag: 'Permissions',
      summary: 'Create managed user',
      operationId: 'createManagedUser',
      description: `${userIdentityConflictDescription}; สร้างบัญชี local ด้วย user ID ใหม่ ไม่คืนชีพหรือรับสิทธิ์/ประวัติของบัญชีเดิม; endpoint นี้ไม่รับ password`,
      requestBody: jsonRequestBody(schemaRef('CreateManagedUserRequest'), createManagedUserExample),
      successStatus: '201',
      successDescription: 'สร้างบัญชี local ด้วย user ID ใหม่จากข้อมูลในคำขอ',
      successSchema: schemaRef('ManagedUserResponse'),
      extraResponses: { '409': userIdentityConflictResponse },
    }),
  },
  '/users/local-accounts': {
    post: securedOperation({
      tag: 'Permissions',
      summary: 'Create local POMS account',
      operationId: 'createLocalAccount',
      description:
        `${userIdentityConflictDescription}; ${localAccountCreatedDescription}. ` +
        menuLocationAssignmentDescription,
      requestBody: jsonRequestBody(
        schemaRef('CreateLocalAccountRequest'),
        createLocalAccountExample,
      ),
      successStatus: '201',
      successDescription: localAccountCreatedDescription,
      successSchema: schemaRef('ManagedUserResponse'),
      extraResponses: { '409': userIdentityConflictResponse },
    }),
  },
  '/users/{id}': {
    get: securedOperation({
      tag: 'Permissions',
      summary: 'Get managed user detail',
      operationId: 'getUserById',
      description: menuLocationAssignmentDescription,
      parameters: [userIdParameter],
      successSchema: schemaRef('ManagedUserEditResponse'),
    }),
    patch: securedOperation({
      tag: 'Permissions',
      summary: 'Update managed user',
      operationId: 'updateUser',
      description:
        `${userIdentityConflictDescription}; PATCH บัญชี local เปลี่ยน username ไปใช้ชื่อของบัญชีที่ soft-delete แล้วได้ โดยคง user ID ของบัญชีที่กำลังแก้ไขและไม่รับสิทธิ์/ประวัติจากบัญชีที่ลบแล้ว; provider อื่นเปลี่ยน identity ไม่ได้. ` +
        menuLocationAssignmentDescription,
      parameters: [userIdParameter],
      requestBody: jsonRequestBody(schemaRef('UpdateManagedUserRequest'), updateManagedUserExample),
      successSchema: schemaRef('ManagedUserResponse'),
      extraResponses: { '409': userIdentityConflictResponse },
    }),
    delete: securedOperation({
      tag: 'Permissions',
      summary: 'Soft delete managed user',
      operationId: 'deleteUser',
      description:
        'soft-delete บัญชีโดยเก็บข้อมูลและประวัติเดิมไว้; provider local ใช้ username ซ้ำเพื่อสร้างบัญชีใหม่หรือเปลี่ยนชื่อบัญชีอื่นได้หลังลบสำเร็จ การตั้ง inactive/suspended อย่างเดียวไม่คืนชื่อ; provider อื่นยังสงวน account key หลังลบ',
      parameters: [userIdParameter],
      successStatus: '204',
      successDescription: 'ลบผู้ใช้สำเร็จ',
      successContentType: 'none',
    }),
  },
  '/users/{id}/permissions': {
    get: securedOperation({
      tag: 'Permissions',
      summary: 'Get user permission overrides',
      operationId: 'getUserPermissions',
      description:
        'คืน permissionMode, role defaults สำหรับอ้างอิง, สิทธิ์รายคนที่บันทึก และ effective permissions ล่าสุด. ' +
        menuLocationAssignmentDescription,
      parameters: [userIdParameter],
      successSchema: schemaRef('UserPermissionsResponse'),
    }),
    put: securedOperation({
      tag: 'Permissions',
      summary: 'Replace user permission overrides',
      operationId: 'replaceUserPermissions',
      description: 'ต้องมี permissions:manage. ' + menuLocationAssignmentDescription,
      parameters: [userIdParameter],
      requestBody: jsonRequestBody(
        schemaRef('ReplaceUserPermissionsRequest'),
        replacePermissionsExample,
      ),
      successSchema: schemaRef('UserPermissionsResponse'),
    }),
  },
  '/eligible-factories/candidates': {
    get: securedOperation({
      tag: 'Eligible Factories',
      summary: 'List eligible factory candidates',
      operationId: 'listEligibleFactoryCandidates',
      description:
        'คืน candidate จาก Fac60k เฉพาะ FFLAG 0, 1 และ 3 โดยไม่รวม FFLAG 2; mapping สถานะโรงงานคือ 0 = ยังไม่แจ้งประกอบ, 1 = แจ้งประกอบแล้ว, 2 = จำหน่ายทะเบียน และ 3 = หยุดชั่วคราว; ตัดรายการที่เลือกแล้วด้วยทั้งเลขทะเบียนใหม่และเดิมที่เก็บใน eligible_factories. IN_REGION แปลงชื่อจังหวัดจาก POMS province master เป็นรหัส PROV ของต้นทางด้วย canonical mapping ตามชื่อ ไม่ใช้ POMS province ID หรือคำนวณรหัส เช่น 1080 นครศรีธรรมราชใช้ PROV 80. จังหวัดที่ชื่อไม่อยู่ใน mapping ถูกตัดออกจากขอบเขต; ถ้าไม่มีจังหวัดที่แปลงได้คืน 200 พร้อม data [] และ meta.total 0 โดยไม่เรียกต้นทางหรือขยายเป็น ALL; response/query fields เดิม',
      parameters: [
        queryInteger('page', 'เลขหน้า; ต้องส่งคู่กับ perPage'),
        queryInteger('perPage', 'จำนวนรายการต่อหน้า; ต้องส่งคู่กับ page', false, 1, 200),
      ],
    }),
  },
  '/eligible-factories/source-factories/{factoryRegistrationNo}': {
    get: securedOperation({
      tag: 'Eligible Factories',
      summary: 'ดึงข้อมูลโรงงานรายแห่งจาก Fac60k',
      operationId: 'getEligibleFactorySourceFactory',
      description:
        'ค้นแบบตรงด้วย FID, FACREG หรือ DISPFACREG โดยให้ลำดับความสำคัญ FID → FACREG → DISPFACREG เมื่อค่าชนกัน และคืนรูปแบบเดียวกับแถว candidate จากตาราง 60k; รองรับเฉพาะ FFLAG 0, 1 และ 3 ตาม data scope ของผู้ใช้ และยังค้นได้เมื่อโรงงานอยู่ใน eligible_factories แล้ว',
      parameters: [sourceFactoryRegistrationNoParameter],
      successDescription: 'พบข้อมูลโรงงานจาก Fac60k',
      successSchema: schemaRef('EligibleFactoryCandidateResponse'),
    }),
  },
  '/eligible-factories': {
    get: securedOperation({
      tag: 'Eligible Factories',
      summary: 'List eligible factories',
      operationId: 'listEligibleFactories',
      description:
        'คืน active eligible: เลขใหม่ใน factoryId และเลขเดิมใน factoryRegistrationNo; หนึ่ง active row ต่อเลขใหม่ ส่วนประวัติที่ soft-delete อาจมี FID เดียวกันหลายแถว. รองรับแถวเก่าที่ POST เคยสลับช่องโดยไม่เขียนฐานข้อมูลระหว่าง GET',
      successSchema: schemaRef('SelectedEligibleFactoriesResponse'),
    }),
    post: securedOperation({
      tag: 'Eligible Factories',
      summary: 'Create eligible factory',
      operationId: 'createEligibleFactory',
      description:
        'เลือก candidate โดยเก็บ factoryId เป็นเลขใหม่ และ factoryRegistrationNo เป็นเลขเดิม; trim strings, body เป็น strict object. มีได้หนึ่ง active eligible ต่อเลขใหม่; ตรวจ active duplicate รวมแถว legacy จาก diw.fac_import ที่เก็บเลขใหม่ไว้ใน source_factory_id และตอบ 409 เมื่อมี active row แล้วหรือมีคำขอเพิ่มโรงงานที่ยังเปิดอยู่. ประวัติ soft-delete อาจมี FID เดียวกันหลายแถว; ถ้าไม่มี active row ให้ restore ประวัติที่ตรงเลขใหม่กับ source/form ที่ระบุ โดยเลือก deleted_at DESC, id DESC. สิทธิ์ eligible_factories:edit และ data scope เดิม',
      requestBody: jsonRequestBody(
        schemaRef('CreateEligibleFactoryRequest'),
        createEligibleFactoryExample,
      ),
      successStatus: '201',
      successSchema: schemaRef('CreateEligibleFactoryResponse'),
    }),
  },
  '/eligible-factories/add-requests': {
    get: securedOperation({
      tag: 'Eligible Factories',
      summary: 'List eligible-factory add requests',
      operationId: 'listEligibleFactoryAddRequests',
      description:
        'Permission: eligible_factories:view. คืนคำขอทุกสถานะตาม data scope โดยไม่แบ่งหน้า รองรับเฉพาะ optional search และเรียง submittedAt DESC, id DESC; query status, page และ perPage ไม่อยู่ใน contract และถูกปฏิเสธด้วย 400. factoryId ของโรงงาน Fac60k ใช้ FID/เลขทะเบียนใหม่; factoryRegistrationNo ใช้เลขเดิมสำหรับแสดงผลเมื่อมี มิฉะนั้นเลขใหม่. contactName และ contactPhone คืนค่าที่บันทึกในคำขอทุกสถานะ รวมถึงหลังอนุมัติหรือปฏิเสธ; null เฉพาะฟิลด์ที่ไม่ได้บันทึกข้อมูลผู้ติดต่อ',
      parameters: [
        {
          name: 'search',
          in: 'query',
          required: false,
          description: 'ค้นหาชื่อโรงงานหรือเลขทะเบียนโรงงาน',
          schema: { type: 'string', minLength: 1, maxLength: 200 },
        },
      ],
      successDescription: 'คืนคำขอทุกสถานะที่อยู่ใน data scope โดยไม่แบ่งหน้า',
      successSchema: schemaRef('EligibleFactoryAddRequestListResponse'),
    }),
    post: securedOperation({
      tag: 'Eligible Factories',
      summary: 'Submit an eligible-factory add request',
      operationId: 'createEligibleFactoryAddRequest',
      description:
        'Permission (ต้องมีครบ): factories:view + factories:edit. Operator ส่งได้เฉพาะโรงงานใน OWN_FACTORY scope ที่ยังไม่เข้าข่ายและไม่มีคำขอ PENDING_REVIEW. backend resolve ข้อมูลเอง: snapshot.sourceFactoryId และ factoryRegistrationNoNew เก็บ FID/เลขทะเบียนใหม่ของ Fac60k; factoryRegistrationNoOld เก็บเลขเดิม และ factoryRegistrationNo ใน response ใช้เลขเดิมเมื่อมี มิฉะนั้นเลขใหม่. provinceName ของคำขอและ snapshot อ่านจาก diw.fac_import.PROV ด้วย FID และ map กับ province master ไม่คัดลอกค่าค้างจาก factories และไม่เดาเป็นกรุงเทพมหานคร; ยืนยันไม่ได้ตอบ 503 FACTORY_PROVINCE_UNAVAILABLE และไม่สร้างคำขอ',
      requestBody: jsonRequestBody(
        schemaRef('CreateEligibleFactoryAddRequest'),
        createEligibleFactoryAddRequestExample,
      ),
      successStatus: '201',
      successDescription: 'สร้างคำขอเพิ่มโรงงานแล้ว',
      successSchema: schemaRef('EligibleFactoryAddRequestResponse'),
      extraResponses: {
        '409': { $ref: '#/components/responses/Conflict' },
        '503': errorResponse('ยืนยันจังหวัดโรงงานจากฐานต้นทาง กรอ. ไม่ได้; ไม่สร้างคำขอ', {
          success: false,
          error: {
            code: 'FACTORY_PROVINCE_UNAVAILABLE',
            message: 'Factory province could not be verified with DIW. Please try again later.',
          },
        }),
      },
    }),
  },
  '/eligible-factories/add-requests/{id}/review': {
    post: securedOperation({
      tag: 'Eligible Factories',
      summary: 'Review an eligible-factory add request',
      operationId: 'reviewEligibleFactoryAddRequest',
      description:
        'Permission (ต้องมีครบ): eligible_factories:view + eligible_factories:approve. APPROVE และ REJECT เปลี่ยนเฉพาะสถานะคำขอพร้อมบันทึก reviewedBy, reviewedAt และ reviewNote โดยไม่สร้าง ไม่ restore และไม่แก้ไข eligible_factories; REJECT ต้องระบุ officerNote' +
        ' ' +
        menuApprovalAccessDescription,
      parameters: [idParameter],
      requestBody: jsonRequestBody(
        schemaRef('ReviewEligibleFactoryAddRequest'),
        reviewEligibleFactoryAddRequestExample,
      ),
      successDescription: 'พิจารณาคำขอแล้ว',
      successSchema: schemaRef('EligibleFactoryAddRequestResponse'),
      extraResponses: {
        '409': { $ref: '#/components/responses/Conflict' },
      },
    }),
  },
  '/eligible-factories/{id}': {
    delete: securedOperation({
      tag: 'Eligible Factories',
      summary: 'Delete eligible factory',
      operationId: 'deleteEligibleFactory',
      parameters: [idParameter],
      successStatus: '204',
      successDescription: 'ลบโรงงานออกจากรายการสำเร็จ',
      successContentType: 'none',
    }),
  },
  '/public/factory-map-points': {
    get: publicOperation({
      tag: 'Home',
      summary: 'Public factory map points',
      operationId: 'listPublicFactoryMapPoints',
      parameters: [queryEnum('systemType', systemTypeValues, 'กรองระบบตรวจวัด')],
    }),
  },
  '/operator-factory-dashboard': {
    get: securedOperation({
      tag: 'Home',
      summary: 'Connected-only factory dashboard',
      operationId: 'listOperatorFactoryDashboard',
      description:
        'Compatibility dashboard เดิมที่คืนเฉพาะโรงงานซึ่งมี active POMS point; หน้าแรกของผู้ประกอบการที่ต้องเห็นโรงงานของตนเองทั้งหมดให้ใช้ GET /operator-factories',
      parameters: [
        queryEnum('systemType', systemTypeValues, 'กรองระบบตรวจวัด'),
        queryBoolean('favoriteOnly', 'คืนเฉพาะโรงงานโปรด'),
      ],
    }),
  },
  '/operator-factories': {
    get: securedOperation({
      tag: 'Home',
      summary: 'Operator-owned factories with POMS membership',
      operationId: 'listOperatorFactoryOverview',
      description:
        'ต้องมี effective dashboard:view โดยไม่จำกัด role หรือ userType คืนโรงงานจาก ownership ที่ sync ตอน login ของบัญชีผู้เรียกเท่านั้น โดยบังคับ data scope ของ endpoint เป็น OWN_FACTORY ไม่ขยายด้วย scope ALL แล้วแยกสถานะจาก active POMS point; eligibility และสถานะคำขอเป็นข้อมูลคนละส่วน',
      parameters: [
        queryEnum(
          'systemType',
          systemTypeValues,
          'คืนเฉพาะโรงงานที่มี active POMS point ของระบบนี้; โรงงานที่ยังไม่อยู่ใน POMS จะไม่ตรง filter นี้',
        ),
        queryBoolean(
          'favoriteOnly',
          'คืนเฉพาะโรงงานโปรด; runtime รองรับ true/false, 1/0 และ yes/no',
        ),
        queryEnum(
          'pomsMembershipStatus',
          pomsMembershipStatusValues,
          'กรองสถานะสมาชิก POMS: IN_POMS = มี active connected point, NOT_IN_POMS = ไม่มี active connected point',
        ),
      ],
      successDescription: 'คืนโรงงานของผู้ประกอบการพร้อมสถานะ POMS และสรุปจำนวนตามสถานะ',
      successSchema: schemaRef('OperatorFactoryOverviewResponse'),
    }),
  },
  '/operator-factories/{factoryId}/favorite': {
    put: securedOperation({
      tag: 'Home',
      summary: 'Set factory favorite',
      operationId: 'setOperatorFactoryFavorite',
      parameters: [factoryIdParameter],
      requestBody: jsonRequestBody(schemaRef('FavoriteRequest'), favoriteExample),
    }),
  },
  '/connected-measurement-points/{stationId}/measurement-minutes': {
    get: securedOperation({
      tag: 'Connected Measurement Points',
      summary: 'ข้อมูลรายนาทีของชั่วโมงที่เลือก',
      operationId: 'getMeasurementMinutes',
      description: measurementMinutesDescription,
      parameters: [
        stationIdParameter,
        queryString(
          'date',
          'วันที่จริงตามปฏิทิน ค.ศ. YYYY-MM-DD ใน Asia/Bangkok',
          true,
          10,
          isoDatePattern,
          'date',
        ),
        queryString('hour', 'ชั่วโมง 00–23', true, 2, '^(?:[01]\\d|2[0-3])$'),
      ],
      successSchema: schemaRef('MeasurementMinutesResponse'),
      extraResponses: {
        '503': measurementMinutesUnitUnavailableResponse,
        '429': {
          description: 'เรียกเกิน rate limit กลาง 300 requests / 15 นาที ต่อ IP',
          headers: {
            'Retry-After': { schema: { type: 'integer' }, description: 'จำนวนวินาทีก่อนลองใหม่' },
          },
          content: {
            'text/plain': {
              schema: { type: 'string' },
              example: 'Too many requests, please try again later.',
            },
          },
        },
      },
    }),
  },
  '/connected-measurement-points/{stationId}/{buddhistYear}/measurement-minutes': {
    get: securedOperation({
      tag: 'Connected Measurement Points',
      summary: 'ข้อมูลรายนาทีของชั่วโมงที่เลือก',
      operationId: 'getMeasurementMinutesByAnnualPath',
      description: measurementMinutesDescription,
      parameters: [
        annualStationIdParameter,
        buddhistYearParameter,
        queryString(
          'date',
          'วันที่จริงตามปฏิทิน ค.ศ. YYYY-MM-DD ใน Asia/Bangkok',
          true,
          10,
          isoDatePattern,
          'date',
        ),
        queryString('hour', 'ชั่วโมง 00–23', true, 2, '^(?:[01]\\d|2[0-3])$'),
      ],
      successSchema: schemaRef('MeasurementMinutesResponse'),
      extraResponses: {
        '503': measurementMinutesUnitUnavailableResponse,
        '429': {
          description: 'เรียกเกิน rate limit กลาง 300 requests / 15 นาที ต่อ IP',
          headers: {
            'Retry-After': { schema: { type: 'integer' }, description: 'จำนวนวินาทีก่อนลองใหม่' },
          },
          content: {
            'text/plain': {
              schema: { type: 'string' },
              example: 'Too many requests, please try again later.',
            },
          },
        },
      },
    }),
  },
  '/connected-measurement-points/{stationId}/measurement-statistics': {
    get: securedOperation({
      tag: 'Connected Measurement Points',
      summary: 'Measurement statistics by station',
      operationId: 'getMeasurementStatistics',
      description:
        'หน่วยเซลเซียส DegC, C° และ °C เทียบเท่ากันโดยไม่แปลงค่าตัวเลขและคง label ที่ลงทะเบียน; temp_units เป็น null/ว่างอ่าน generic temp_value/temp_status ได้เฉพาะเมื่อลงทะเบียนหน่วยเดียวชัดเจนและไม่มี dedicated ต่างหน่วยแข่งขัน ไม่เดาหน่วยเมื่อกำกวม. กติกาสถานะ ความครบถ้วน และเวลารับข้อมูลคงเดิม',
      parameters: [
        stationIdParameter,
        queryString(
          'date',
          'วันที่จริงตามปฏิทินคริสต์ศักราช YYYY-MM-DD (ปี 0001–9999); วันที่ไม่มีจริงตอบ 400 VALIDATION_ERROR',
          true,
          10,
          isoDatePattern,
          'date',
        ),
      ],
    }),
  },
  '/connected-measurement-points/{stationId}/{buddhistYear}/measurement-statistics': {
    get: securedOperation({
      tag: 'Connected Measurement Points',
      summary: 'Measurement statistics by annual station code',
      operationId: 'getMeasurementStatisticsByAnnualPath',
      description:
        'หน่วยเซลเซียส DegC, C° และ °C เทียบเท่ากันโดยไม่แปลงค่าตัวเลขและคง label ที่ลงทะเบียน; temp_units เป็น null/ว่างอ่าน generic temp_value/temp_status ได้เฉพาะเมื่อลงทะเบียนหน่วยเดียวชัดเจนและไม่มี dedicated ต่างหน่วยแข่งขัน ไม่เดาหน่วยเมื่อกำกวม. กติกาสถานะ ความครบถ้วน และเวลารับข้อมูลคงเดิม',
      parameters: [
        annualStationIdParameter,
        buddhistYearParameter,
        queryString(
          'date',
          'วันที่จริงตามปฏิทินคริสต์ศักราช YYYY-MM-DD (ปี 0001–9999); วันที่ไม่มีจริงตอบ 400 VALIDATION_ERROR',
          true,
          10,
          isoDatePattern,
          'date',
        ),
      ],
    }),
  },
  '/connected-measurement-points/{stationId}/measurement-export.csv': {
    get: securedOperation({
      tag: 'Connected Measurement Points',
      summary: 'Export measurement CSV',
      operationId: 'exportMeasurementCsv',
      description:
        'startDate ต้องไม่เกิน endDate และเป็นวันจริงปี 0001–9999; hourly รวมได้ไม่เกิน 366 วัน และ daily ต้องน้อยกว่า 10 ปีปฏิทิน. CSV จับคู่ physical family เดียวกับรายนาที/สถิติ เช่น hcl_ppm_*, pm2_5_*, co2ppm_*; value/status/completeness ต้องมาจาก family เดียวกัน. Dedicated ที่มี status แต่ value=null ไม่ fallback ไปใช้ generic value; generic ไม่มีหน่วยใช้ได้เฉพาะรายชื่อที่ลงทะเบียนทั้งหมดมีหน่วยเดียวและไม่มี dedicated ต่างหน่วยแข่งขัน มิฉะนั้น cell ว่าง. หน่วย m3hr เทียบเท่า m3/hr และ DegC, C° และ °C เทียบเท่ากันโดยไม่แปลงค่าตัวเลข',
      parameters: [
        stationIdParameter,
        queryEnum('frequency', ['hourly', 'daily'], 'ความถี่ที่ส่งออก', true),
        queryString('startDate', 'วันที่เริ่มต้น YYYY-MM-DD', true, 10, isoDatePattern, 'date'),
        queryString('endDate', 'วันที่สิ้นสุด YYYY-MM-DD', true, 10, isoDatePattern, 'date'),
        {
          name: 'parameters',
          in: 'query',
          required: true,
          description: 'ส่งได้หลายค่าและต้องมีอย่างน้อย 1 รายการ',
          schema: {
            type: 'array',
            minItems: 1,
            items: { type: 'string', minLength: 1 },
          },
          style: 'form',
          explode: true,
        },
      ],
      successSchema: schemaRef('CsvExportResponse'),
      successDescription: 'ไฟล์ CSV',
      extraResponses: {
        '200': {
          description: 'ไฟล์ CSV',
          content: {
            'text/csv': {
              schema: schemaRef('CsvExportResponse'),
            },
          },
        },
      },
    }),
  },
  '/connected-measurement-points/{stationId}/{buddhistYear}/measurement-export.csv': {
    get: securedOperation({
      tag: 'Connected Measurement Points',
      summary: 'Export measurement CSV by annual station code',
      operationId: 'exportMeasurementCsvByAnnualPath',
      description:
        'startDate ต้องไม่เกิน endDate และเป็นวันจริงปี 0001–9999; hourly รวมได้ไม่เกิน 366 วัน และ daily ต้องน้อยกว่า 10 ปีปฏิทิน. CSV จับคู่ physical family เดียวกับรายนาที/สถิติ เช่น hcl_ppm_*, pm2_5_*, co2ppm_*; value/status/completeness ต้องมาจาก family เดียวกัน. Dedicated ที่มี status แต่ value=null ไม่ fallback ไปใช้ generic value; generic ไม่มีหน่วยใช้ได้เฉพาะรายชื่อที่ลงทะเบียนทั้งหมดมีหน่วยเดียวและไม่มี dedicated ต่างหน่วยแข่งขัน มิฉะนั้น cell ว่าง. หน่วย m3hr เทียบเท่า m3/hr และ DegC, C° และ °C เทียบเท่ากันโดยไม่แปลงค่าตัวเลข',
      parameters: [
        annualStationIdParameter,
        buddhistYearParameter,
        queryEnum('frequency', ['hourly', 'daily'], 'ความถี่ที่ส่งออก', true),
        queryString('startDate', 'วันที่เริ่มต้น YYYY-MM-DD', true, 10, isoDatePattern, 'date'),
        queryString('endDate', 'วันที่สิ้นสุด YYYY-MM-DD', true, 10, isoDatePattern, 'date'),
        {
          name: 'parameters',
          in: 'query',
          required: true,
          description: 'ส่งได้หลายค่าและต้องมีอย่างน้อย 1 รายการ',
          schema: {
            type: 'array',
            minItems: 1,
            items: { type: 'string', minLength: 1 },
          },
          style: 'form',
          explode: true,
        },
      ],
      successSchema: schemaRef('CsvExportResponse'),
      successDescription: 'ไฟล์ CSV',
      extraResponses: {
        '200': {
          description: 'ไฟล์ CSV',
          content: {
            'text/csv': {
              schema: schemaRef('CsvExportResponse'),
            },
          },
        },
      },
    }),
  },
  '/connected-measurement-points/{stationId}/calendar-status': {
    get: securedOperation({
      tag: 'Connected Measurement Points',
      summary: 'Calendar status summary',
      operationId: 'getCalendarStatus',
      parameters: [
        stationIdParameter,
        queryString('month', 'เดือนรูปแบบ YYYY-MM', true, 7, yearMonthPattern),
      ],
    }),
  },
  '/connected-measurement-points/{stationId}/{buddhistYear}/calendar-status': {
    get: securedOperation({
      tag: 'Connected Measurement Points',
      summary: 'Calendar status summary by annual station code',
      operationId: 'getCalendarStatusByAnnualPath',
      parameters: [
        annualStationIdParameter,
        buddhistYearParameter,
        queryString('month', 'เดือนรูปแบบ YYYY-MM', true, 7, yearMonthPattern),
      ],
    }),
  },
  '/connected-measurement-points/{stationId}/calendar-status/details': {
    get: securedOperation({
      tag: 'Connected Measurement Points',
      summary: 'Calendar status details',
      operationId: 'getCalendarStatusDetails',
      parameters: [
        stationIdParameter,
        queryString('year', 'ปีรูปแบบ YYYY และต้องมากกว่า 0000', true, 4, fourDigitYearPattern),
        queryEnum('summaryType', ['exceeded', 'lowData'], 'ประเภทสรุป', true),
        queryString('parameterCode', 'รหัสพารามิเตอร์', true, 64),
        queryString('unit', 'หน่วย', false, 64),
      ],
    }),
  },
  '/connected-measurement-points/{stationId}/{buddhistYear}/calendar-status/details': {
    get: securedOperation({
      tag: 'Connected Measurement Points',
      summary: 'Calendar status details by annual station code',
      operationId: 'getCalendarStatusDetailsByAnnualPath',
      parameters: [
        annualStationIdParameter,
        buddhistYearParameter,
        queryString('year', 'ปีรูปแบบ YYYY และต้องมากกว่า 0000', true, 4, fourDigitYearPattern),
        queryEnum('summaryType', ['exceeded', 'lowData'], 'ประเภทสรุป', true),
        queryString('parameterCode', 'รหัสพารามิเตอร์', true, 64),
        queryString('unit', 'หน่วย', false, 64),
      ],
    }),
  },
  '/poms-factories': {
    get: securedOperation({
      tag: 'Master Data',
      summary: 'List current/live POMS factories',
      operationId: 'listPomsFactories',
      successDescription: factoryAddressNamesDescription,
      description:
        'คืนเฉพาะโรงงานที่มี active row ใน cems_wpms_connected_measurement_points ภายใต้ data scope ของ factories:view โดยใช้ response schema เดียวกับ GET /cems-wpms-requests/operator-factories แต่ข้อมูลของแต่ละ row มาจาก current/live connected POMS เท่านั้น ไม่ใช้ snapshot จากคำขอเชื่อมต่อ ฟิลด์ที่ derive/fixed จากการเป็นโรงงานที่เชื่อมต่อแล้วคือ requestStatusCode="CONNECTED", isEligible=true, eligibilityStatus="เข้าข่าย", eligibilityRequest=null, canRequestEligibility=false; officerNotificationEmails รวมอีเมล current ของ active points แบบไม่ซ้ำ; status อ่านสถานะที่ Admin บันทึกเป็น แสดง/ซ่อน/ยกเลิกการเชื่อมต่อ โดยโรงงานเดิมที่ยังไม่ตั้งค่าคือ แสดง',
      parameters: [
        queryString(
          'search',
          'ค้นหาจากชื่อโรงงาน รหัสโรงงาน เลขทะเบียนโรงงาน current/live หรือเลขทะเบียนใหม่/เก่าจาก eligible metadata รวมถึงชื่อ/รหัสจุดตรวจวัด',
          false,
          255,
        ),
      ],
      successSchema: schemaRef('OperatorFactoryTableResponse'),
    }),
  },
  '/poms-factories/{factoryId}': {
    get: securedOperation({
      tag: 'Master Data',
      summary: 'Get current/live POMS factory and measurement points',
      operationId: 'getPomsFactoryDetail',
      successDescription: factoryAddressNamesDescription,
      description:
        'คืนข้อมูลโรงงานและ active measurement points. canonical mode ข้อมูลทั่วไปใช้แหล่งหลักร่วมกับโรงงานเข้าข่าย โดยทะเบียนต้นทาง Fac60k คงเป็น read-only ตามเดิม. measurementPoints ใช้ทั้งสำหรับแสดงผลและเป็นฐานของฟอร์ม MEASUREMENT_POINTS; resource นอก data scope ตอบ 404',
      parameters: [factoryIdParameter],
      successSchema: schemaRef('PomsFactoryDetailResponse'),
    }),
  },
  '/poms-factories/{factoryId}/form': {
    get: securedOperation({
      tag: 'Master Data',
      summary: 'Get current/live POMS factory as connection-request form',
      operationId: 'getPomsFactoryForm',
      description:
        'factoryRegistrationNo ใช้เลขทะเบียนเดิมจาก active eligible_factories ก่อนเลขใหม่เมื่อไม่มีเลขเดิม; factoryId คงเดิม. คืน canonical form-prefill field names ชุดเดียวกับ GET /cems-wpms-requests/{id}/form พร้อม measurementPoints[].connectedPointId สำหรับระบุจุดและส่งคำขอแก้ไข; ใช้ pointCode และ pointName แสดงผล โดยไม่ใช้ลำดับ array เป็น ID. ไม่คืน workflow metadata. ข้อมูลโรงงาน/จุดตรวจวัดมาจาก current/live POMS และ active eligible metadata. สำหรับ measurementPoints[].details: eligibleParameters คงรายการพารามิเตอร์ที่เข้าข่าย, connectedParameters และ requestedParameters เป็นพารามิเตอร์ที่เชื่อมต่ออยู่ปัจจุบันจาก active cems_wpms_connected_measurement_points.parameters_json และ pendingParameters = eligibleParameters - connectedParameters. contactPersons และ notificationEmails ใช้ approved overrides ของ active connected points ก่อน source; [] ที่ล้างแล้วไม่ fallback. informationProviderName และ informationProviderPosition hydrate จาก cems_wpms_connection_requests ที่ผูกผ่าน active point.source_request_id ล่าสุดของ systemType ที่เลือก โดย fallback เป็นค่าว่างเมื่อไม่มี source request. officerNotificationEmails รวมค่าของ active points ใน systemType ที่เลือกแบบไม่ซ้ำ โดยใช้ค่าที่อนุมัติแล้วก่อน source request; [] ที่บันทึกไว้ไม่ fallback. Permission: factories:view; ถ้าโรงงานมีทั้ง CEMS และ WPMS ต้องระบุ systemType. กลุ่มอุตสาหกรรมเติมจาก active eligible_factories.factory_type_sequence และ eligible_factories.business_activity',
      parameters: [
        factoryIdParameter,
        queryEnum(
          'formType',
          ['BASIC_INFO', 'MEASUREMENT_POINTS'],
          'บริบทแบบฟอร์มที่ client จะเปิด; response ยังคงใช้ canonical form shape เดียวกัน',
        ),
        queryEnum(
          'systemType',
          ['CEMS', 'WPMS'],
          'เลือกชนิดระบบ; optional เมื่อโรงงานมี active point เพียงชนิดเดียว',
        ),
      ],
      successSchema: schemaRef('PomsFactoryFormResponse'),
    }),
  },
  '/poms-factories/document-images': {
    post: securedOperation({
      tag: 'Master Data',
      summary: 'Upload a POMS factory document or image',
      operationId: 'uploadPomsFactoryDocumentImage',
      description: `อัปโหลดไฟล์หนึ่งไฟล์เพื่อรับ RequestDocumentImage metadata สำหรับนำไปใส่ใน factoryFrontPhotos หรือ factoryLogo ขนาด 1 byte–5 MiB. ${generalUploadPolicyDescription}. Multer limit failure ตอบ FILE_UPLOAD_FAILED ส่วน file/metadata validation ตอบ BAD_REQUEST`,
      requestBody: multipartRequestBody(
        schemaRef('PomsFactoryDocumentImageUploadRequest'),
        { file: { contentType: '*/*' } },
        {
          file: '<binary>',
          title: 'ภาพถ่ายหน้าโรงงาน',
          description: '',
          link: 'https://example.com/factory-reference',
        },
      ),
      successStatus: '201',
      successDescription: 'อัปโหลดสำเร็จและคืน metadata สำหรับ request payload',
      successSchema: schemaRef('PomsFactoryDocumentImageResponse'),
      extraResponses: {
        '400': {
          description:
            'Multer upload limit failure (FILE_UPLOAD_FAILED) หรือ file/metadata validation ไม่ผ่าน (BAD_REQUEST)',
          content: {
            'application/json': {
              schema: schemaRef('ErrorEnvelope'),
              examples: {
                fileUploadFailed: {
                  summary: 'ไฟล์เกิน 5 MiB หรือ multipart มีไฟล์/ส่วนเกิน limit',
                  value: {
                    success: false,
                    error: {
                      code: 'FILE_UPLOAD_FAILED',
                      message: 'ไม่สามารถอัปโหลดไฟล์ได้',
                      details: { field: 'file', reason: 'LIMIT_FILE_SIZE' },
                    },
                  },
                },
                badRequest: {
                  summary: 'ไฟล์หรือ metadata ไม่ผ่าน validation',
                  value: {
                    success: false,
                    error: {
                      code: 'BAD_REQUEST',
                      message: 'Unsupported file type',
                    },
                  },
                },
              },
            },
          },
        },
      },
    }),
  },
  '/poms-factories/edit-requests': {
    get: securedOperation({
      tag: 'Master Data',
      summary: 'List POMS factory profile edit requests',
      operationId: 'listPomsFactoryEditRequests',
      description:
        'คืนข้อมูลสรุปเฉพาะคำขอของโรงงานใน data scope ของ factories:view พร้อม targetMeasurementPoints และ targetMeasurementPointsSource ตามหลักฐานคำขอล่าสุด; ไม่คืน snapshots, contacts, documents หรือ events ใน list ให้เรียก GET /poms-factories/edit-requests/{id} เมื่อต้องการรายละเอียด; คง filter และเรียง createdAt/id ใหม่ก่อน',
      parameters: [
        queryEnum('status', pomsFactoryEditRequestStatusValues, 'กรองสถานะคำขอแก้ไขข้อมูล'),
        queryString('factoryId', 'กรองด้วย factoryId หรือเลขทะเบียนโรงงาน', false, 64),
        queryString(
          'search',
          'ค้นหาจากเลขคำขอ รหัสโรงงาน เลขทะเบียนโรงงาน หรือชื่อโรงงาน',
          false,
          255,
        ),
      ],
      successSchema: schemaRef('PomsFactoryEditRequestsResponse'),
    }),
  },
  '/poms-factories/{factoryId}/edit-requests': {
    post: securedOperation({
      tag: 'Master Data',
      summary: 'Submit a POMS factory edit request',
      operationId: 'createPomsFactoryEditRequest',
      description:
        'ต้องมี factories:view และ factories:edit โดยการคัดโรงงานสำหรับ mutation ยึด data scope ของ factories:edit. body รองรับ 2 แบบฟอร์ม: BASIC_INFO และ MEASUREMENT_POINTS โดยหนึ่งโรงงานเปิดคำขอได้ครั้งละหนึ่งรายการต่อ formType. BASIC_INFO รับเฉพาะ 7 field ใน PomsFactoryEditableProfileRequest; MEASUREMENT_POINTS รับ 7 field เดียวกันเป็น optional top-level fields ร่วมกับ measurementPoints และยอมรับการเปลี่ยนเฉพาะข้อมูลโรงงาน. canonical mode เก็บ source revision ภายในโดยไม่เพิ่ม field ที่ผู้เรียกต้องส่ง. backend lock ข้อมูล current/live connected POMS เพื่อตรวจ source version ของ snapshot และบันทึกคำขอกับ event ใน transaction เดียวกัน; หากล้มเหลวจะ rollback ทั้ง transaction',
      parameters: [factoryIdParameter],
      requestBody: jsonRequestBody(
        schemaRef('PomsFactoryEditSubmissionRequest'),
        pomsFactoryEditRequestExample,
      ),
      successStatus: '201',
      successSchema: schemaRef('PomsFactoryEditRequestResponse'),
      extraResponses: {
        '409': {
          description:
            'มีคำขอเปิดของโรงงานนี้อยู่แล้ว, current/live profile เปลี่ยนระหว่างทำรายการ หรือ canonical profile ยังไม่พร้อม หรือเลขคำขอของประเภทและปี พ.ศ. นั้นครบ 99999 (CONFLICT)',
          content: {
            'application/json': { schema: schemaRef('ErrorEnvelope') },
          },
        },
      },
    }),
  },
  '/poms-factories/edit-requests/{id}': {
    get: securedOperation({
      tag: 'Master Data',
      summary: 'Get POMS factory edit request detail',
      operationId: 'getPomsFactoryEditRequest',
      description:
        'factoryRegistrationNo ใช้เลขทะเบียนเดิมจาก active eligible_factories ก่อนเลขใหม่เมื่อไม่มีเลขเดิม; factoryId คงเดิม. currentFactory.factoryRegistrationNo และ proposedFactory.factoryRegistrationNo ใช้เลขแสดงผลเดียวกัน โดยไม่เขียนทับ JSON snapshots หรือ events ในฐานข้อมูล. คืน currentFactory, proposedFactory, currentMeasurementPoints, proposedMeasurementPoints และ events เรียงตามเวลา. สำหรับ MEASUREMENT_POINTS ทั้ง currentMeasurementPoints และ proposedMeasurementPoints คืนเฉพาะ connectedPointId ที่ทำคำขอ ตามกติกาเดียวกับ list: SUBMITTED ใช้ IDs ที่บันทึกจากการส่งรอบล่าสุด รวมจุดที่เลือกแต่ค่าไม่เปลี่ยน; คำขอเก่าใช้ SNAPSHOT_DIFF ก่อน derive กลุ่มพารามิเตอร์; UNKNOWN คืน [] สำหรับ snapshot ที่มีอยู่ และคง null เมื่อไม่มี snapshot. คงลำดับ snapshot แต่ละชุด จับคู่ด้วย connectedPointId ไม่ใช้ index หรือ systemType เพียงอย่างเดียว. เช่น id 48 เลือก 10021/CEMS/S0915 จะไม่คืน 10024/WPMS/P0155. ไม่แก้ snapshots ที่จัดเก็บ และไม่เปลี่ยน /form หรือ response ของ mutations. currentMeasurementPoints[].details.connectedParameters และ requestedParameters ใช้ค่าที่เชื่อมต่อจริงจาก snapshot parameters_json ส่วน pendingParameters คำนวณจาก eligibleParameters ลบค่าที่เชื่อมต่อ; proposedMeasurementPoints คง proposed snapshot ตามคำขอแก้ไข. currentContacts/proposedContacts เก็บ snapshot ทั้ง 3 contact arrays ตั้งแต่ create/resubmit และคงเดิมหลังอนุมัติ; คำขอเก่าหรือข้ามระบบที่ระบุ scope ไม่ได้คืน null. contactPersons/notificationEmails/officerNotificationEmails ที่ root ใช้ proposedContacts เมื่อมี snapshot. คำขอเก่า fallback live/source; informationProviderName และ informationProviderPosition อ่าน source หลังตรวจ factories:view แล้ว. BASIC_INFO ใช้ source ล่าสุดของโรงงานข้ามระบบ เรียง req.created_at DESC, req.id DESC; MEASUREMENT_POINTS ที่ระบุระบบเดียวไม่ได้คืน contact/email arrays ว่างและ provider null. เมื่อไม่มี contact snapshot: officerNotificationEmails ใช้ proposedMeasurementPoints ของระบบที่แก้ไข (รวมแบบไม่ซ้ำ); snapshot เก่าที่ไม่มี field และ BASIC_INFO fallback จาก source. currentMeasurementPoints และ proposedMeasurementPoints คืน officerNotificationEmails รายจุดสำหรับเปรียบเทียบก่อน/หลัง. provider fields เป็นบริบทจาก source ปัจจุบัน ไม่ใช่ snapshot ผู้ลงนามในคำขอแก้ไข; resource นอก data scope ตอบ 404',
      parameters: [idParameter],
      successSchema: schemaRef('PomsFactoryEditRequestDetailResponse'),
    }),
  },
  '/poms-factories/edit-requests/{id}/form': {
    get: securedOperation({
      tag: 'Master Data',
      summary: 'Get proposed POMS edit-request form by ID',
      operationId: 'getPomsFactoryEditRequestForm',
      description:
        'factoryRegistrationNo ใช้เลขทะเบียนเดิมจาก active eligible_factories ก่อนเลขใหม่เมื่อไม่มีเลขเดิม; factoryId คงเดิม. คืน proposed snapshot ด้วย canonical form-prefill field names ชุดเดียวกับ GET /cems-wpms-requests/{id}/form พร้อม measurementPoints[].connectedPointId สำหรับระบุจุดและส่งคำขอแก้ไข; ใช้ pointCode และ pointName แสดงผล โดยไม่ใช้ลำดับ array เป็น ID. ไม่คืน workflow metadata. ทั้ง BASIC_INFO และ MEASUREMENT_POINTS overlay เฉพาะ eia, eiaOther, projectName, factoryFrontPhotos, factoryLogo, latitude และ longitude; ชื่อโรงงาน ที่อยู่ และข้อมูลอ่านอย่างเดียวใช้ current/live แม้เป็นคำขอเก่า. เปิดด้วย id ได้โดยไม่ต้องส่ง systemType. ต้องมี current/live POMS และจุดตรวจวัดสำหรับฟอร์มอย่างน้อยหนึ่งจุดเสมอ; หากไม่พบโรงงานที่มีจุดตรวจวัดในขอบเขตสิทธิ์ หรือ snapshot ที่ใช้สร้างฟอร์มว่าง ตอบ 404 NOT_FOUND. เมื่อ points มีระบบเดียวให้ใช้ระบบนั้น; MEASUREMENT_POINTS อนุมานจากจุดที่เปลี่ยนใน stored snapshots หรือ proposedContacts.systemType เมื่อไม่มีจุดเปลี่ยน. หากยังครอบคลุมหลายระบบคืน systemType: null และ measurementPoints ครบพร้อม systemType ของแต่ละจุด; BASIC_INFO ใช้ข้อมูลทั่วไปทั้งโรงงาน. query systemType เป็น optional filter สำหรับผู้เรียกเดิม และตอบ 400 เมื่อระบบที่เลือกไม่มีในชุดจุดตรวจวัด. ผู้ติดต่อและอีเมลใช้ proposedContacts เมื่อขอบเขตตรงกัน รวมถึง [] ที่ล้างไว้. fallback ใช้ source ล่าสุดของระบบที่เลือก หรือทั้งโรงงานสำหรับ BASIC_INFO; MEASUREMENT_POINTS ที่ไม่ระบุระบบชัดเจนไม่เลือก source และคืน provider เป็น null. Permission: factories:view พร้อม data scope เดิม',
      parameters: [
        idParameter,
        queryEnum(
          'systemType',
          ['CEMS', 'WPMS'],
          'Optional filter; ไม่ส่งก็เปิดด้วย id ได้ backend อนุมานระบบจากคำขอ หรือคืนทั้งสองระบบเมื่อ systemType เป็น null',
        ),
      ],
      successSchema: schemaRef('PomsFactoryEditRequestFormResponse'),
    }),
  },
  '/poms-factories/edit-requests/{id}/resubmission': {
    put: securedOperation({
      tag: 'Master Data',
      summary: 'Resubmit a revised POMS factory edit request',
      operationId: 'resubmitPomsFactoryEditRequest',
      description:
        'ต้องมี factories:view และ factories:edit โดยการคัดคำขอสำหรับ mutation ยึด data scope ของ factories:edit. body รองรับทั้ง BASIC_INFO และ MEASUREMENT_POINTS รวม 7 editable factory fields; ทำได้เมื่อ status = REVISION_REQUESTED เท่านั้น. backend lock ข้อมูล current/live connected POMS เพื่อตรวจ source version ของ snapshot รอบใหม่ และบันทึกคำขอกับ event ใน transaction เดียวกัน; หากล้มเหลวจะ rollback ทั้ง transaction',
      parameters: [idParameter],
      requestBody: jsonRequestBody(schemaRef('PomsFactoryEditSubmissionRequest'), {
        ...pomsFactoryEditRequestExample,
        projectName: 'โครงการปรับปรุงตามข้อสังเกตแล้ว',
      }),
      successSchema: schemaRef('PomsFactoryEditRequestResponse'),
      extraResponses: {
        '409': {
          description:
            'สถานะไม่อนุญาตให้ resubmit หรือ current/live profile เปลี่ยนระหว่างทำรายการ',
          content: {
            'application/json': { schema: schemaRef('ErrorEnvelope') },
          },
        },
      },
    }),
  },
  '/poms-factories/edit-requests/{id}/cancel': {
    post: securedOperation({
      tag: 'Master Data',
      summary: 'Cancel a POMS factory edit request',
      operationId: 'cancelPomsFactoryEditRequest',
      description:
        'ผู้มี factories:view กับ factories:edit ยกเลิกแทนกันได้โดยไม่ต้องตรงกับ createdBy; การคัดคำขอและการตรวจซ้ำใน transaction ยึด data scope ของ factories:edit และ regionalAccess. OWN_FACTORY ใช้ user_juristics หรือ user_factory_access. endpoint ไม่มี request body และยกเลิกได้ใน PENDING_REVIEW, REVISION_REQUESTED, REVISED_PENDING_REVIEW หรือ REJECTED; ยกเว้น APPROVED และ CANCELLED',
      parameters: [idParameter],
      successDescription: 'ยกเลิกคำขอสำเร็จ; คืน full edit-request response ในสถานะ CANCELLED',
      successSchema: schemaRef('PomsFactoryEditRequestResponse'),
      extraResponses: {
        '409': {
          description:
            'INVALID_STATUS_TRANSITION เมื่อสถานะปัจจุบันไม่ใช่ PENDING_REVIEW, REVISION_REQUESTED, REVISED_PENDING_REVIEW หรือ REJECTED',
          content: {
            'application/json': {
              schema: schemaRef('ErrorEnvelope'),
              example: pomsFactoryCancelConflictExample,
            },
          },
        },
      },
    }),
  },
  '/poms-factories/edit-requests/{id}/review': {
    post: securedOperation({
      tag: 'Master Data',
      summary: 'Review a POMS factory edit request',
      operationId: 'reviewPomsFactoryEditRequest',
      description:
        'ต้องมี factories:view และ factories:approve โดยการคัดคำขอยึด data scope ของ factories:approve และผู้พิจารณาใช้ effective factories:approve ไม่จำกัดด้วย role หรือ userType; ผู้มีสิทธิ์พิจารณาคำขอของตนเองได้ ทั้งกรณีเป็น original creator (createdBy) หรือ latest submitter (submittedBy) โดยใช้ได้กับ APPROVE, REQUEST_REVISION และ REJECT. REJECT ได้ทุกสถานะเป็น REJECTED และไม่บังคับเหตุผล; officerNote ส่ง null ค่าว่าง หรือละ field ได้. REJECT บันทึกการพิจารณาโดยไม่ย้อนข้อมูล current/live ที่เคยอนุมัติและคง approvedAt เดิม. APPROVE และ REQUEST_REVISION ยังคงตรวจสถานะเดิม. canonical mode ตรวจ revision ของข้อมูลทั่วไปที่ backend เก็บภายใน ผู้เรียกไม่ต้องส่ง revision เพิ่ม; คำขอเก่าที่ไม่มี revision ตรวจ editable baseline ก่อนอนุมัติ. ' +
        'ใน legacy mode APPROVE เทียบเฉพาะฟิลด์ข้อมูลทั่วไปที่จะเขียนจาก snapshot ก่อนแก้กับค่าของทุก active connected point ที่ lock แล้ว พิกัดและ EIA ตรวจและเขียนเป็นกลุ่ม การเปลี่ยน updated_at ของจุดอย่างเดียวผ่านการตรวจข้อมูลทั่วไป ระบบบันทึกฟิลด์ที่เปลี่ยนไปยัง active connected points และ sync ฟิลด์ที่มีใน eligible_factories คำขอที่แก้เฉพาะข้อมูลติดต่อบันทึกข้อมูลติดต่อและผลพิจารณา. ' +
        'APPROVE ตรวจข้อมูลจุดและข้อมูลติดต่อที่เกี่ยวข้อง แล้วบันทึกข้อมูลตาม formType พร้อมสถานะคำขอและ event ใน transaction เดียวกัน หากล้มเหลวจะ rollback ทั้ง transaction.' +
        ' เมื่อ APPROVE คำขอแก้ไขจุด ให้คง details.eligibleParameters เดิมหากข้อเสนอไม่ได้ระบุฟิลด์นี้ รวมถึงคำขอที่บันทึกไว้ก่อนเปลี่ยนกติกานี้ ' +
        menuApprovalAccessDescription,
      parameters: [idParameter],
      requestBody: jsonRequestBody(
        schemaRef('PomsFactoryEditReviewRequest'),
        pomsFactoryEditReviewExample,
      ),
      successSchema: schemaRef('PomsFactoryEditRequestDetailResponse'),
      successDescription: 'พิจารณาสำเร็จ; decision REJECT คืนสถานะ REJECTED',
      extraResponses: {
        '409': {
          description:
            'สถานะไม่อนุญาตสำหรับ APPROVE/REQUEST_REVISION ข้อมูลที่จะอนุมัติเปลี่ยน หรือ canonical profile ยังไม่พร้อม กรณีตรวจพบค่าข้อมูลทั่วไปที่กำลังจะแก้ต่างจาก snapshot ใน legacy mode จะคืน details.expectedUpdatedAt และ details.currentUpdatedAt ประกอบการตรวจสอบ เวลาทั้งสองอาจเท่ากันได้',
          content: {
            'application/json': {
              schema: schemaRef('ErrorEnvelope'),
              examples: {
                legacyProfileChanged: {
                  summary: 'ค่าข้อมูลทั่วไปที่คำขอ legacy จะแก้เปลี่ยนก่อนอนุมัติ',
                  value: pomsFactoryEditReviewProfileConflictExample,
                },
              },
            },
          },
        },
      },
    }),
  },
  '/device-connections': {
    get: securedOperation({
      tag: 'Connection Requests',
      summary: 'List device connection configs',
      operationId: 'listDeviceConnections',
      successSchema: schemaRef('DeviceConnectionConfigListResponse'),
      parameters: [
        queryString('stationId', 'รหัสจุดตรวจวัด', true, 64),
        queryEnum('protocol', protocolValues, 'กรอง protocol'),
      ],
    }),
    post: securedOperation({
      tag: 'Connection Requests',
      summary: 'Create device connection config',
      operationId: 'createDeviceConnection',
      successSchema: schemaRef('DeviceConnectionConfigResponse'),
      requestBody: jsonRequestBody(schemaRef('DeviceConnectionConfig'), deviceConnectionExample),
      successStatus: '201',
    }),
  },
  '/device-connections/{id}': {
    get: securedOperation({
      tag: 'Connection Requests',
      summary: 'Get device connection config',
      operationId: 'getDeviceConnectionById',
      successSchema: schemaRef('DeviceConnectionConfigResponse'),
      parameters: [idParameter],
    }),
  },
  '/monitoring-point-forms': {
    get: securedOperation({
      tag: 'Eligible Factories',
      summary: 'List monitoring point forms',
      operationId: 'listMonitoringPointForms',
      parameters: [
        queryString('factoryRegistrationNoNew', 'เลขทะเบียนโรงงานใหม่', false, 64),
        queryEnum('systemType', systemTypeValues, 'กรองระบบตรวจวัด'),
      ],
    }),
    post: securedOperation({
      tag: 'Eligible Factories',
      summary: 'Create monitoring point form',
      operationId: 'createMonitoringPointForm',
      requestBody: jsonRequestBody(
        schemaRef('MonitoringPointFormRequest'),
        monitoringPointFormExample,
      ),
      successStatus: '201',
    }),
  },
  '/monitoring-point-forms/{id}': {
    get: securedOperation({
      tag: 'Eligible Factories',
      summary: 'Get monitoring point form detail',
      operationId: 'getMonitoringPointFormById',
      parameters: [formIdParameter],
    }),
    put: securedOperation({
      tag: 'Eligible Factories',
      summary: 'Update monitoring point form',
      operationId: 'updateMonitoringPointForm',
      parameters: [formIdParameter],
      requestBody: jsonRequestBody(
        schemaRef('MonitoringPointFormRequest'),
        monitoringPointFormExample,
      ),
    }),
  },
  '/monitoring-point-forms/{id}/select-eligible': {
    post: securedOperation({
      tag: 'Eligible Factories',
      summary: 'Select monitoring point form as eligible factory',
      operationId: 'selectMonitoringPointFormEligible',
      description: menuApprovalAccessDescription,
      parameters: [formIdParameter],
      successStatus: '201',
    }),
  },
  '/monitoring-point-forms/attachments': {
    post: securedOperation({
      tag: 'Eligible Factories',
      summary: 'Upload monitoring point attachment',
      operationId: 'uploadMonitoringPointAttachment',
      successSchema: schemaRef('MonitoringPointAttachmentUploadResponse'),
      requestBody: multipartRequestBody(schemaRef('MonitoringPointAttachmentUploadRequest')),
      successStatus: '201',
      extraResponses: {
        '429': { $ref: '#/components/responses/TooManyRequests' },
      },
    }),
  },
  '/monitoring-point-forms/attachments/{publicId}/content': {
    get: publicOperation({
      tag: 'Eligible Factories',
      summary: 'Download monitoring point attachment content',
      operationId: 'downloadMonitoringPointAttachment',
      description:
        'MIME ตามไฟล์ที่บันทึก; JPEG/PNG/PDF เป็น inline และชนิดอื่นเป็น attachment พร้อม nosniff; ใช้ signed URL และกติกา claim เดิม',
      parameters: [publicAttachmentIdParameter, expiresParameter, signatureParameter],
      successSchema: schemaRef('AttachmentContentResponse'),
      successDescription: 'ไฟล์แนบ',
      extraResponses: {
        '200': {
          description: 'ไฟล์แนบ',
          content: {
            'application/octet-stream': {
              schema: schemaRef('AttachmentContentResponse'),
            },
          },
        },
        '410': { $ref: '#/components/responses/Gone' },
      },
    }),
  },
  '/bod-cod-deviation-reports/attachments': {
    post: securedOperation({
      tag: 'BOD/COD Deviation Reports',
      summary: 'Upload BOD/COD attachment',
      operationId: 'uploadBodCodAttachment',
      successSchema: schemaRef('BodCodAttachmentUploadResponse'),
      requestBody: multipartRequestBody(schemaRef('BodCodAttachmentUploadRequest')),
      successStatus: '201',
    }),
  },
  '/bod-cod-deviation-reports/factories': {
    get: securedOperation({
      tag: 'BOD/COD Deviation Reports',
      summary: 'List BOD/COD factories',
      operationId: 'listBodCodFactories',
      description:
        'คืนโรงงานใน bod_cod_errors:view data scope จาก active connected points ที่ผูก active eligible factory ด้วย cp.eligible_factory_id = ef.id ทั้ง legacy และ canonical mode; ไม่มี fallback สำหรับจุดที่ไม่ผูก eligible หรือ eligible ถูกลบ. factoryRegistration/newRegistrationNo/oldRegistrationNo และ province/provinceName มาจาก eligible row เดียวกัน; region และ scope จังหวัด/ภาคใช้จังหวัดชุดเดียวกับ response. ใช้ทะเบียนและจังหวัดปัจจุบันนี้ส่งรายงานได้ ส่วนรายงานที่ยื่นแล้วคงทะเบียนและจังหวัดเป็น snapshot เดิม. ไม่มี query parameter',
      successSchema: schemaRef('BodCodFactoriesResponse'),
    }),
  },
  '/bod-cod-deviation-reports': {
    get: securedOperation({
      tag: 'BOD/COD Deviation Reports',
      summary: 'List BOD/COD deviation reports',
      operationId: 'listBodCodReports',
      description:
        'ต้องมี bod_cod_errors:view คืน approvalTrack และ statusCode ของแต่ละรายงาน ใช้ WAITING_APPROVAL สำหรับคิวอนุมัติทั้งสองสาย ส่วน WAITING_REVIEW รองรับการกรองข้อมูลเดิม',
      parameters: [
        queryEnum('status', [...BOD_COD_DEVIATION_REPORT_STATUSES], 'กรองสถานะ'),
        queryEnum('parameterCode', ['BOD', 'COD'], 'กรองพารามิเตอร์'),
        queryString('factoryId', 'กรองรหัสโรงงาน', false, 64),
      ],
      successSchema: schemaRef('BodCodReportsResponse'),
    }),
    post: securedOperation({
      tag: 'BOD/COD Deviation Reports',
      summary: 'Create BOD/COD deviation report',
      operationId: 'createBodCodReport',
      description:
        'ต้องมี bod_cod_errors:view + edit และผ่านทั้งสอง data scope (binary action scope null ใช้ view scope). ระบุ connectedMeasurementPointId หรือ pointCode ที่ชี้จุดของโรงงานได้เพียงจุดเดียวและมี selectedParameterCode; ถ้าส่งทั้งสองต้องตรงกัน. หาโรงงานและจังหวัดสำหรับออกเลขรายงานด้วย eligible ID และ internal factory ID ของจุดที่ตรวจสิทธิ์แล้ว; master อีกแถวที่ code ตรงกับทะเบียนใหม่ไม่เปลี่ยนโรงงานที่ยื่น. พารามิเตอร์จุดรองรับ code BOD/COD หรือชื่อรวมหน่วย mg/l โดย request ยังคงส่ง code. ปี พ.ศ./ครึ่งปีต้องเป็นปัจจุบันตาม Asia/Bangkok ตรวจหลัง lock ก่อนบันทึก. จุด+พารามิเตอร์+ปีมีคำขอค้างได้หนึ่งรายการ (APPROVED/REJECTED/CANCELLED เป็นสถานะสิ้นสุด); serialize การสร้างพร้อมกัน. 409 CONFLICT details.reason REPORT_PERIOD_CLOSED หรือ PENDING_REPORT_EXISTS; จุด/พารามิเตอร์ไม่ถูกต้อง 400 BAD_REQUEST, ไม่มีสิทธิ์ action 403 FORBIDDEN. ไม่รับ reportSequenceNo ใน request และไม่แก้ reportNo เก่า. ' +
        'กำหนด approvalTrack จาก provinces.region ของจังหวัดโรงงานที่ตรวจสอบแล้ว ภาคกลางใช้ CENTRAL ภาคอื่นใช้ REGIONAL. ' +
        bodCodCentralWriteAccessDescription,
      requestBody: jsonRequestBody(schemaRef('BodCodReportRequest'), bodCodReportExample),
      successStatus: '201',
      successSchema: schemaRef('BodCodReportResponse'),
      extraResponses: {
        '409': errorResponse(
          'รอบปิด มีคำขอค้าง หรือเลขรายงานเต็ม; details.reason ระบุ REPORT_PERIOD_CLOSED/PENDING_REPORT_EXISTS ตามกรณี',
          {
            success: false,
            error: {
              code: 'CONFLICT',
              message: 'A BOD/COD report is still pending for this point, parameter and year',
              details: {
                reason: 'PENDING_REPORT_EXISTS',
                reportId: 9,
                currentStatus: 'REVISION_REQUESTED',
              },
            },
          },
        ),
      },
    }),
  },
  '/bod-cod-deviation-reports/{id}': {
    get: securedOperation({
      tag: 'BOD/COD Deviation Reports',
      summary: 'Get BOD/COD deviation report detail',
      operationId: 'getBodCodReportById',
      description:
        'ต้องมี bod_cod_errors:view และรายงานอยู่ใน data scope ของผู้ใช้ คืน steps[].actorName เป็นชื่อผู้ดำเนินการแต่ละขั้นตอน (string หรือ null) สำหรับ CENTRAL ใช้ steps[].roleLabel ที่บันทึกไว้ currentStep ใช้ข้อมูลขั้นตอนเดียวกับ steps ใช้ allowedActions ล่าสุดของบัญชีผู้เรียกประกอบการแสดงปุ่ม',
      parameters: [idParameter],
      successSchema: schemaRef('BodCodReportResponse'),
      successDescription:
        'รายละเอียดรายงานมี regionName และ resultNoticeContact เสมอ ทั้งสองฟิลด์อาจเป็น null แบบแจ้งผลใช้ steps[].signatureName ในบรรทัดลงชื่อ เก็บคำนำหน้าในวงเล็บด้วย actorName และพิมพ์ตำแหน่งจาก signaturePosition',
    }),
  },
  '/bod-cod-deviation-reports/{id}/resubmission': {
    put: securedOperation({
      tag: 'BOD/COD Deviation Reports',
      summary: 'Resubmit BOD/COD deviation report',
      operationId: 'resubmitBodCodReport',
      description:
        'ต้องมี bod_cod_errors:view และ bod_cod_errors:edit ที่ได้รับมอบหมายจริง เจ้าหน้าที่ (officer/admin) ส่งฉบับแก้ไขได้ภายในขอบเขตทั้งสองสิทธิ์ แม้เปิดโหมดผ่อนการตรวจสิทธิ์เขียน หาก edit เป็น binary ให้ใช้ขอบเขต view ผู้ประกอบการใช้ OWN_FACTORY เฉพาะโรงงานที่ได้รับมอบหมาย ขาดสิทธิ์ตอบ 403 นอกขอบเขตตอบ 404 ' +
        'รายงานและขั้นปัจจุบันต้องเป็น REVISION_REQUESTED เมื่อส่งสำเร็จสถานะเป็น REVISED_PENDING_REVIEW คง reportNo และ reportSequenceNo ใช้ปี/ครึ่งปีเดิมได้แม้ข้ามรอบ ส่ง connectedMeasurementPointId, pointCode และ provinceName ตามรายงานเดิม ตรวจสถานะและ identity ภายใต้ lock หากไม่ตรงตอบ 409 CONFLICT ดูฟิลด์ที่เปลี่ยนใน details.fields ' +
        bodCodCentralWriteAccessDescription,
      parameters: [idParameter],
      requestBody: jsonRequestBody(schemaRef('BodCodReportResubmissionRequest'), {
        ...bodCodReportExample,
        revisionNote: 'แก้ไขตามคำขอ',
      }),
      successSchema: schemaRef('BodCodReportResponse'),
      extraResponses: {
        '409': errorResponse(
          'สถานะหรือ identity ไม่อนุญาต ให้โหลดรายละเอียดล่าสุด หากส่ง provinceName ต่างจากเดิม ดู details.fields',
          {
            success: false,
            error: {
              code: 'CONFLICT',
              message: 'BOD/COD report identity fields cannot be changed during resubmission',
              details: { fields: ['provinceName'] },
            },
          },
        ),
      },
    }),
  },
  '/bod-cod-deviation-reports/{id}/cancel': {
    post: securedOperation({
      tag: 'BOD/COD Deviation Reports',
      summary: 'Cancel BOD/COD deviation report',
      operationId: 'cancelBodCodReport',
      parameters: [idParameter],
      description:
        'ไม่รับ request body; ต้องมี bod_cod_errors:view + edit และผ่านทั้งสอง data scope. editScope ต้องเป็น OWN_FACTORY พร้อมสิทธิ์โรงงานจริงผ่าน assigned juristic/factory access. ยกเลิกได้ทุกสถานะรวม REJECTED ยกเว้น APPROVED/CANCELLED (409 CONFLICT). editScope ไม่ใช่ OWN_FACTORY 403 FORBIDDEN; นอก scope/ไม่พบ 404 NOT_FOUND. ตรวจซ้ำภายใต้ transaction lock ร่วมกับ workflow/resubmit/result-notice บันทึก event CANCEL และเลิก current step ไม่ลบข้อมูล. ยกเลิกซ้ำไม่เพิ่ม event. คืน reportSequenceNo เดิม (legacy null), statusCode CANCELLED, currentStep null, steps จริง และ allowedActions []. ' +
        bodCodCentralWriteAccessDescription,
      successSchema: schemaRef('BodCodReportResponse'),
      extraResponses: {
        '200': {
          description: 'ยกเลิกสำเร็จ',
          content: {
            'application/json': {
              schema: schemaRef('BodCodReportResponse'),
              example: {
                success: true,
                data: {
                  id: 9,
                  reportNo: 'E-02-0001/2569',
                  reportSequenceNo: 1,
                  statusCode: 'CANCELLED',
                  approvalTrack: 'REGIONAL',
                  currentStep: null,
                  steps: [],
                  allowedActions: [],
                },
              },
            },
          },
        },
        '409': errorResponse('อนุมัติแล้วหรือยกเลิกแล้ว; ไม่เพิ่ม event ซ้ำ', {
          success: false,
          error: {
            code: 'CONFLICT',
            message: 'BOD/COD report cannot be cancelled',
            details: { currentStatus: 'APPROVED' },
          },
        }),
      },
    }),
  },
  '/bod-cod-deviation-reports/{id}/workflow-actions': {
    post: securedOperation({
      tag: 'BOD/COD Deviation Reports',
      summary: 'Change BOD/COD workflow status',
      operationId: 'changeBodCodWorkflowStatus',
      description:
        'Backend API ใช้ approve แยกรายเมนู ต้องมี bod_cod_errors:view + bod_cod_errors:approve และผ่านทั้งสอง data scope รวม OWN_FACTORY การกำหนด approve ไม่เติม view หรือ edit ให้อัตโนมัติ ตรวจสถานะและขั้นตอนปัจจุบันภายใต้ lock ร่วมกับ cancel/resubmit. ' +
        'REGIONAL ใช้ effective permission โดยไม่จำกัด role หรือ userType ผู้มีสิทธิ์ REJECT ได้ทุกสถานะเป็น REJECTED และไม่ต้องมี current step นโยบายนี้ใช้กับสถานะอื่นของ CENTRAL ตามข้อกำหนด role และไม่บังคับเหตุผล ค่า officerNote ว่างบันทึกเป็น null. ' +
        'CENTRAL ส่งแบบแจ้งผลที่บันทึกแล้วจาก RESULT_NOTICE ไป WAITING_APPROVAL โดยตรง ถ้ายังไม่มีแบบแจ้งผลตอบ 409 CONFLICT พร้อม details.reason RESULT_NOTICE_REQUIRED ที่ WAITING_APPROVAL ใช้ APPROVE, REQUEST_REVISION หรือ REJECT ได้เฉพาะ kpm_director ที่มีสิทธิ์ในทั้งสอง scope และขั้นปัจจุบันเป็น APPROVER / PENDING ของ ผอ.กฝม. APPROVE สำเร็จคืน APPROVED และ currentStep null. ' +
        bodCodCentralWriteAccessDescription,
      parameters: [idParameter],
      requestBody: jsonRequestBody(schemaRef('BodCodWorkflowActionRequest'), {
        action: 'REJECT',
      }),
      successSchema: schemaRef('BodCodReportResponse'),
      successDescription:
        'เปลี่ยน workflow สำเร็จ ส่งแบบแจ้งผล CENTRAL คืน WAITING_APPROVAL ผอ.กฝม. อนุมัติคืน APPROVED และ action REJECT คืน REJECTED',
      extraResponses: {
        '409': errorResponse(
          'สถานะหรือขั้นปัจจุบันเปลี่ยน ให้โหลดรายละเอียดล่าสุด สำหรับ CENTRAL ถ้าส่งแบบแจ้งผลก่อนบันทึก ให้บันทึกแบบแจ้งผลเมื่อได้ details.reason RESULT_NOTICE_REQUIRED',
          {
            success: false,
            error: {
              code: 'CONFLICT',
              message: 'Save the BOD/COD result notice before submitting for approval',
              details: { reason: 'RESULT_NOTICE_REQUIRED', currentStatus: 'WAITING_RESULT_NOTICE' },
            },
          },
        ),
      },
    }),
  },
  '/bod-cod-deviation-reports/{id}/result-notice': {
    post: securedOperation({
      tag: 'BOD/COD Deviation Reports',
      summary: 'Create BOD/COD result notice',
      operationId: 'createBodCodResultNotice',
      description: bodCodResultNoticeAccessDescription,
      parameters: [idParameter],
      requestBody: jsonRequestBody(schemaRef('BodCodResultNoticeRequest'), {
        reportCorrectness: 'ถูกต้องครบถ้วน',
        checkedParameters: ['BOD'],
        reviewResult: 'เห็นควรแจ้งผลการตรวจสอบ',
        inspectorName: 'เจ้าหน้าที่ตรวจสอบ',
        inspectorPosition: 'นักวิชาการสิ่งแวดล้อม',
      }),
      successSchema: schemaRef('BodCodReportResponse'),
      extraResponses: {
        '409': errorResponse('สถานะ/ขั้นตอน/identity ไม่อนุญาต ให้โหลดรายละเอียดล่าสุด', {
          success: false,
          error: {
            code: 'CONFLICT',
            message: 'BOD/COD workflow action is not allowed for current status',
          },
        }),
      },
    }),
    put: securedOperation({
      tag: 'BOD/COD Deviation Reports',
      summary: 'Update BOD/COD result notice',
      operationId: 'updateBodCodResultNotice',
      description: bodCodResultNoticeAccessDescription,
      parameters: [idParameter],
      requestBody: jsonRequestBody(schemaRef('BodCodResultNoticeRequest'), {
        reportCorrectness: 'ไม่ถูกต้องครบถ้วน',
        checkedParameters: ['BOD', 'COD'],
        reviewResult: 'เห็นควรให้แก้ไขเพิ่มเติม',
        comment: 'เพิ่มเอกสารแนบ',
        inspectorName: 'เจ้าหน้าที่ตรวจสอบ',
        inspectorPosition: 'นักวิชาการสิ่งแวดล้อม',
      }),
      successSchema: schemaRef('BodCodReportResponse'),
      extraResponses: {
        '409': errorResponse('สถานะ/ขั้นตอน/identity ไม่อนุญาต ให้โหลดรายละเอียดล่าสุด', {
          success: false,
          error: {
            code: 'CONFLICT',
            message: 'BOD/COD workflow action is not allowed for current status',
          },
        }),
      },
    }),
  },
  '/kwp-form-reports/factories': {
    get: securedOperation({
      tag: 'KWP Forms',
      summary: 'List KWP factories',
      operationId: 'listKwpFactories',
      description:
        'คืนเฉพาะโรงงานที่มีจุดตรวจวัดเชื่อมต่ออยู่ โดย newRegistrationNo และ province มาจาก eligible factory เดียวกัน',
      successSchema: schemaRef('KwpFormFactoriesResponse'),
    }),
  },
  '/kwp-form-reports/factories/{factoryId}/measurement-points': {
    get: securedOperation({
      tag: 'KWP Forms',
      summary: 'อ่านจุดตรวจวัดและพารามิเตอร์ที่เข้าข่ายสำหรับ กวภ.',
      operationId: 'listKwpEligibleMeasurementPoints',
      parameters: [stringPath('factoryId', 'รหัสโรงงานจากตาราง กวภ.', 64)],
      description:
        'ใช้ kwp_forms:view และขอบเขตโรงงาน/พื้นที่ของเมนู กวภ. คืน parameterDetails จาก details.eligibleParameters ของจุดตรวจวัด POMS ปัจจุบัน ใช้รายการนี้เลือกพารามิเตอร์สำหรับ POST/PATCH กวภ.01–05',
      successSchema: schemaRef('KwpEligibleMeasurementPointsResponse'),
    }),
  },
  '/kwp-form-reports/requests': {
    get: securedOperation({
      tag: 'KWP Forms',
      summary: 'List KWP requests',
      operationId: 'listKwpRequests',
      parameters: [
        queryEnum('formType', [...KWP_FORM_TYPES], 'กรองประเภทแบบ'),
        queryEnum('status', [...KWP_FORM_STATUSES], 'กรองสถานะ'),
        queryString(
          'factoryId',
          'กรองด้วย factory id, เลขทะเบียนปัจจุบัน หรือเลขทะเบียนเดิม',
          false,
          64,
        ),
      ],
      description:
        'คืนรายการคำขอโดย resolve ข้อมูลโรงงานปัจจุบันแบบ deterministic; snapshot ตอนยื่นยังคงอยู่ในฐานข้อมูลและใช้เป็น fallback เมื่อหา current identity ไม่ได้',
      successSchema: schemaRef('KwpFormRequestsResponse'),
    }),
  },
  '/kwp-form-submissions/attachments': {
    post: securedOperation({
      tag: 'KWP Forms',
      summary: 'Upload KWP attachment',
      operationId: 'uploadKwpAttachment',
      successSchema: schemaRef('KwpAttachmentUploadResponse'),
      description:
        'ใช้ kwp_forms:edit; ไฟล์ใหม่เก็บในพื้นที่ของผู้ใช้ปัจจุบัน ส่ง metadata ที่คืนมาโดยไม่แก้ storagePath/storedFileName/mimeType/fileSize',
      requestBody: multipartRequestBody(schemaRef('KwpAttachmentUploadRequest')),
      successStatus: '201',
    }),
  },
  '/kwp-form-submissions/kwp01': {
    post: securedOperation({
      tag: 'KWP Forms',
      summary: 'Create KWP01',
      operationId: 'createKwp01',
      successSchema: schemaRef('KwpCreatedResponse'),
      description: kwpCreateDescription,
      requestBody: jsonRequestBody(schemaRef('Kwp01Request'), kwp01Example),
      successStatus: '201',
    }),
  },
  '/kwp-form-submissions/kwp01/{id}': {
    get: securedOperation({
      tag: 'KWP Forms',
      summary: 'Get KWP01 detail',
      operationId: 'getKwp01ById',
      successSchema: schemaRef('KwpSubmissionDetailResponse'),
      parameters: [idParameter],
    }),
    patch: securedOperation({
      tag: 'KWP Forms',
      summary: 'Update KWP01',
      operationId: 'updateKwp01',
      description: kwpParameterWriteDescription,
      successSchema: schemaRef('KwpSubmissionDetailResponse'),
      parameters: [idParameter],
      requestBody: jsonRequestBody(schemaRef('Kwp01Request'), kwp01Example),
    }),
  },
  '/kwp-form-submissions/kwp01/{id}/resubmit': {
    post: securedOperation({
      tag: 'KWP Forms',
      summary: 'Resubmit KWP01',
      operationId: 'resubmitKwp01',
      successSchema: schemaRef('KwpWorkflowResponse'),
      parameters: [idParameter],
      requestBody: jsonRequestBody(schemaRef('KwpResubmitRequest'), { note: 'แก้ไขแล้ว' }),
    }),
  },
  '/kwp-form-submissions/kwp02': {
    post: securedOperation({
      tag: 'KWP Forms',
      summary: 'Create KWP02',
      operationId: 'createKwp02',
      successSchema: schemaRef('KwpCreatedResponse'),
      description: kwpCreateDescription,
      requestBody: jsonRequestBody(schemaRef('Kwp02Or04Request'), {
        factoryId: 'F000123',
        factoryName: 'บริษัท โรงงานตัวอย่าง จำกัด',
        connectedPointId: 8,
        measurementItems: [{ pollutant: 'BOD (mg/l)' }],
      }),
      successStatus: '201',
    }),
  },
  '/kwp-form-submissions/kwp02/{id}': {
    get: securedOperation({
      tag: 'KWP Forms',
      summary: 'Get KWP02 detail',
      operationId: 'getKwp02ById',
      successSchema: schemaRef('KwpSubmissionDetailResponse'),
      parameters: [idParameter],
    }),
    patch: securedOperation({
      tag: 'KWP Forms',
      summary: 'Update KWP02',
      operationId: 'updateKwp02',
      description: kwpParameterWriteDescription,
      successSchema: schemaRef('KwpSubmissionDetailResponse'),
      parameters: [idParameter],
      requestBody: jsonRequestBody(schemaRef('Kwp02Or04Request'), {
        factoryId: 'F000123',
        factoryName: 'บริษัท โรงงานตัวอย่าง จำกัด',
        connectedPointId: 8,
        measurementItems: [{ pollutant: 'BOD (mg/l)' }],
      }),
    }),
  },
  '/kwp-form-submissions/kwp02/{id}/resubmit': {
    post: securedOperation({
      tag: 'KWP Forms',
      summary: 'Resubmit KWP02',
      operationId: 'resubmitKwp02',
      successSchema: schemaRef('KwpWorkflowResponse'),
      parameters: [idParameter],
      requestBody: jsonRequestBody(schemaRef('KwpResubmitRequest'), { note: 'แก้ไขแล้ว' }),
    }),
  },
  '/kwp-form-submissions/kwp03': {
    post: securedOperation({
      tag: 'KWP Forms',
      summary: 'Create KWP03',
      operationId: 'createKwp03',
      successSchema: schemaRef('KwpCreatedResponse'),
      description: kwpCreateDescription,
      requestBody: jsonRequestBody(schemaRef('Kwp03Request'), kwp03Example),
      successStatus: '201',
    }),
  },
  '/kwp-form-submissions/kwp03/{id}': {
    get: securedOperation({
      tag: 'KWP Forms',
      summary: 'Get KWP03 detail',
      operationId: 'getKwp03ById',
      successSchema: schemaRef('KwpSubmissionDetailResponse'),
      parameters: [idParameter],
    }),
    patch: securedOperation({
      tag: 'KWP Forms',
      summary: 'Update KWP03',
      operationId: 'updateKwp03',
      description: kwpParameterWriteDescription,
      successSchema: schemaRef('KwpSubmissionDetailResponse'),
      parameters: [idParameter],
      requestBody: jsonRequestBody(schemaRef('Kwp03Request'), kwp03Example),
    }),
  },
  '/kwp-form-submissions/kwp03/{id}/resubmit': {
    post: securedOperation({
      tag: 'KWP Forms',
      summary: 'Resubmit KWP03',
      operationId: 'resubmitKwp03',
      successSchema: schemaRef('KwpWorkflowResponse'),
      parameters: [idParameter],
      requestBody: jsonRequestBody(schemaRef('KwpResubmitRequest'), { note: 'แก้ไขแล้ว' }),
    }),
  },
  '/kwp-form-submissions/kwp04': {
    post: securedOperation({
      tag: 'KWP Forms',
      summary: 'Create KWP04',
      operationId: 'createKwp04',
      successSchema: schemaRef('KwpCreatedResponse'),
      description: `${kwpCreateDescription} บังคับ measurementItems[].reportCondition เป็น string 4(1), 4(2), 11(3) หรือ 16 ทุกแถวและไม่มีค่าเริ่มต้น ผิดหรือขาดค่าได้ 400 VALIDATION_ERROR. กวภ.02 ไม่รับฟิลด์นี้`,
      requestBody: jsonRequestBody(schemaRef('Kwp04Request'), {
        factoryId: 'F000123',
        factoryName: 'บริษัท โรงงานตัวอย่าง จำกัด',
        connectedPointId: 8,
        measurementItems: [{ pollutant: 'CO (ppm)', reportCondition: '4(1)' }],
      }),
      successStatus: '201',
    }),
  },
  '/kwp-form-submissions/kwp04/{id}': {
    get: securedOperation({
      tag: 'KWP Forms',
      summary: 'Get KWP04 detail',
      operationId: 'getKwp04ById',
      description:
        'ใช้ kwp_forms:view ตามขอบเขตโรงงาน/พื้นที่; คืน measurementItems[].reportCondition แยกต่อรายการ ข้อมูลเก่าเป็น null ไม่เติมค่าอัตโนมัติ',
      successSchema: schemaRef('Kwp04SubmissionDetailResponse'),
      parameters: [idParameter],
    }),
    patch: securedOperation({
      tag: 'KWP Forms',
      summary: 'Update KWP04',
      operationId: 'updateKwp04',
      description: `${kwpParameterWriteDescription} แก้ได้ในสถานะ REVISION_REQUESTED โดยส่งข้อมูลแบบและ measurementItems[] ทั้งชุด พร้อม reportCondition ทุกแถว รวมรายการเก่าที่นำมาแก้ไข ค่าที่ขาด ว่าง null ไม่ใช่ string หรือนอก enum ได้ 400 VALIDATION_ERROR จากนั้นจึง POST resubmit`,
      successSchema: schemaRef('Kwp04SubmissionDetailResponse'),
      parameters: [idParameter],
      requestBody: jsonRequestBody(schemaRef('Kwp04Request'), {
        factoryId: 'F000123',
        factoryName: 'บริษัท โรงงานตัวอย่าง จำกัด',
        connectedPointId: 8,
        measurementItems: [{ pollutant: 'CO (ppm)', reportCondition: '4(2)' }],
      }),
    }),
  },
  '/kwp-form-submissions/kwp04/{id}/resubmit': {
    post: securedOperation({
      tag: 'KWP Forms',
      summary: 'Resubmit KWP04',
      operationId: 'resubmitKwp04',
      description:
        'ใช้ kwp_forms:edit และสถานะ REVISION_REQUESTED ตามขอบเขตเดิม; payload รับเฉพาะ note ตามเดิม ต้อง PATCH reportCondition ให้ครบก่อนส่งซ้ำ. หากรายการที่บันทึกยังไม่มี reportCondition ที่ถูกต้อง ได้ 400 BAD_REQUEST และสถานะไม่เปลี่ยน; ห้ามส่ง measurementItems ใน resubmit payload',
      successSchema: schemaRef('KwpWorkflowResponse'),
      parameters: [idParameter],
      requestBody: jsonRequestBody(schemaRef('KwpResubmitRequest'), { note: 'แก้ไขแล้ว' }),
    }),
  },
  '/kwp-form-submissions/kwp05': {
    post: securedOperation({
      tag: 'KWP Forms',
      summary: 'Create KWP05',
      operationId: 'createKwp05',
      successSchema: schemaRef('KwpCreatedResponse'),
      description: kwpCreateDescription,
      requestBody: jsonRequestBody(schemaRef('Kwp05Request'), kwp05Example),
      successStatus: '201',
    }),
  },
  '/kwp-form-submissions/kwp05/{id}': {
    get: securedOperation({
      tag: 'KWP Forms',
      summary: 'Get KWP05 detail',
      operationId: 'getKwp05ById',
      successSchema: schemaRef('KwpSubmissionDetailResponse'),
      parameters: [idParameter],
    }),
    patch: securedOperation({
      tag: 'KWP Forms',
      summary: 'Update KWP05',
      operationId: 'updateKwp05',
      description: kwpParameterWriteDescription,
      successSchema: schemaRef('KwpSubmissionDetailResponse'),
      parameters: [idParameter],
      requestBody: jsonRequestBody(schemaRef('Kwp05Request'), kwp05Example),
    }),
  },
  '/kwp-form-submissions/kwp05/{id}/resubmit': {
    post: securedOperation({
      tag: 'KWP Forms',
      summary: 'Resubmit KWP05',
      operationId: 'resubmitKwp05',
      successSchema: schemaRef('KwpWorkflowResponse'),
      parameters: [idParameter],
      requestBody: jsonRequestBody(schemaRef('KwpResubmitRequest'), { note: 'แก้ไขแล้ว' }),
    }),
  },
  '/kwp-form-submissions/{id}/workflow': {
    get: securedOperation({
      tag: 'KWP Forms',
      summary: 'Get KWP workflow',
      operationId: 'getKwpWorkflow',
      description:
        'allowedActions ประเมิน view, edit และ approve action scopes แยกกัน; view อย่างเดียวไม่ให้ workflow actions. คืน REJECT ให้ผู้มี effective kwp_forms:approve ผ่าน action data scope ในทุกสถานะโดยไม่จำกัด role หรือ userType; CANCEL ต้องผ่าน edit scope และ assigned ownership พร้อมสถานะที่ยกเลิกได้; action อื่นยังตรวจสถานะและขั้นตอนเดิม',
      successSchema: schemaRef('KwpWorkflowResponse'),
      parameters: [idParameter],
    }),
  },
  '/kwp-form-submissions/{id}/workflow-actions': {
    post: securedOperation({
      tag: 'KWP Forms',
      summary: 'Change KWP workflow status',
      operationId: 'changeKwpWorkflowStatus',
      description:
        'REJECT ได้ทุกสถานะเป็น REJECTED โดยไม่บังคับเหตุผล; ส่ง action อย่างเดียวได้ และ revisionReason/officerNote เป็น optional nullable ค่าว่าง normalize เป็น null. ต้องมี effective kwp_forms:approve ผ่าน action data scope รวม OWN_FACTORY โดยไม่จำกัด role หรือ userType. CANCEL: ผู้มี kwp_forms:edit ผ่าน action scope ตัดกับ assigned ownership ของโรงงานโดยไม่จำกัด userType; นอก edit scope หรือไม่ใช่โรงงานที่ได้รับมอบหมายตอบ 404 NOT_FOUND. อนุญาตทุกสถานะยกเว้น APPROVED/CANCELLED; ตรวจสถานะซ้ำขณะ UPDATE และตอบ 409 เมื่อสถานะเปลี่ยน REQUEST_REVISION/APPROVE ยังคงใช้ข้อจำกัดสถานะเดิมและต้องมี effective kwp_forms:approve พร้อม action scope โดยไม่จำกัด role' +
        ' ' +
        menuApprovalAccessDescription,
      successSchema: schemaRef('KwpWorkflowResponse'),
      successDescription: 'เปลี่ยน workflow สำเร็จ; action REJECT คืน status REJECTED',
      parameters: [idParameter],
      requestBody: jsonRequestBody(schemaRef('KwpWorkflowActionRequest'), {
        action: 'REJECT',
      }),
    }),
  },
  '/integrations/device-configs/{stationId}': {
    get: apiKeyOperation('deviceConfigApiKey', {
      tag: 'Integrations',
      summary: 'Get device config for station',
      operationId: 'getIntegrationDeviceConfig',
      description: integrationDeviceConfigDescription,
      parameters: [integrationStationIdParameter],
      successSchema: schemaRef('IntegrationDeviceConfigsResponse'),
      successDescription: 'config ที่ใช้ได้ หรือ arrays ว่างเมื่อจุดยังไม่มี config',
      extraResponses: { '404': integrationDeviceConfigNotFound },
    }),
  },
  '/integrations/lasthour/factories/{registrationNo}': {
    get: {
      ...apiKeyOperation('factoryDashboardApiKey', {
        tag: 'Integrations',
        summary: 'Get latest hourly dashboard for one connected factory',
        operationId: 'getIntegrationFactoryDashboard',
        description:
          'คืนโรงงาน current/live หนึ่งแห่งและข้อมูลรายชั่วโมงล่าสุดที่มีและจบแล้วตาม Asia/Bangkok; cdate/ctime เป็นเวลาตรวจวัดจริง latestMeasurement.freshness แยก current/stale/noData ไม่มีตารางรายชั่วโมงไม่ใช้ค่ารายนาทีแทน; response ไม่คืน isFavorite และใช้ Cache-Control: no-store',
        parameters: [factoryRegistrationNoParameter],
        successSchema: schemaRef('IntegrationFactoryDashboardResponse'),
        extraResponses: {
          '429': {
            description:
              'เกิน global rate limit; ใช้ Retry-After และ RateLimit headers เพื่อ retry',
            content: {
              'text/html': {
                schema: {
                  type: 'string',
                  example: 'Too many requests, please try again later.',
                },
              },
            },
          },
        },
      }),
      servers: [{ url: '/', description: 'Application root; endpoint นี้อยู่นอก API prefix' }],
    },
  },
  '/integrations/factories/{registrationNo}/dashboard': {
    get: apiKeyOperation('factoryDashboardApiKey', {
      tag: 'Integrations',
      summary: 'Legacy factory dashboard endpoint',
      operationId: 'getLegacyIntegrationFactoryDashboard',
      description:
        'Compatibility alias ที่ deprecated แล้ว; client ใหม่ให้ใช้ GET /integrations/lasthour/factories/{registrationNo}',
      deprecated: true,
      parameters: [factoryRegistrationNoParameter],
      successSchema: schemaRef('IntegrationFactoryDashboardResponse'),
      extraResponses: {
        '429': {
          description: 'เกิน global rate limit; ใช้ Retry-After และ RateLimit headers เพื่อ retry',
          content: {
            'text/html': {
              schema: {
                type: 'string',
                example: 'Too many requests, please try again later.',
              },
            },
          },
        },
      },
    }),
  },
  '/integrations/device-configs/{stationId}/{buddhistYear}': {
    get: apiKeyOperation('deviceConfigApiKey', {
      tag: 'Integrations',
      summary: 'Get device config for annual station code',
      operationId: 'getIntegrationDeviceConfigByAnnualPath',
      description: integrationDeviceConfigDescription,
      parameters: [annualStationIdParameter, buddhistYearParameter],
      successSchema: schemaRef('IntegrationDeviceConfigsResponse'),
      successDescription: 'config ที่ใช้ได้ หรือ arrays ว่างเมื่อจุดยังไม่มี config',
      extraResponses: { '404': integrationDeviceConfigNotFound },
    }),
  },
  '/integrations/alert-events': {
    post: apiKeyOperation('alertEventApiKey', {
      tag: 'Integrations',
      summary: 'Store integration alert receipts only',
      operationId: 'createIntegrationAlertEvents',
      description:
        'STORE_ONLY: รับข้อมูลจาก integration และเก็บเป็น batch receipt ใน integration_alert_receipts เท่านั้น; ตอบ 200 หลังบันทึกสำเร็จ ไม่เขียน alert_events ไม่แสดงในหน้าแจ้งเตือน ไม่เข้าคิวหรือส่งอีเมล และไม่ใช้ข้อมูลนี้กันซ้ำหรือแก้ไขผลของตัวตรวจภายใน; รับ events เป็น JSON objects 1–500 รายการพร้อม field เพิ่มเติม เก็บค่าเดิมโดยไม่ normalize ไม่ตรวจ connected station/date/time และไม่เปรียบเทียบ measuredValue กับ thresholdValue; request ซ้ำได้ receiptId ใหม่; API key เดิมยังบังคับใช้ รูปแบบ envelope ผิดตอบ 400 VALIDATION_ERROR และบันทึกไม่ได้ตอบ 500 โดยไม่ตอบสำเร็จลวง; response created/duplicate/failed เป็น 0 และ results[].event เป็น null ใช้ receiptId สำหรับการรับข้อมูล ไม่ใช่ event.id',
      successSchema: schemaRef('IntegrationAlertReceiptBatchResponse'),
      successDescription: 'เก็บข้อมูลรับเข้าแล้ว โดยไม่สร้างแจ้งเตือนหรืออีเมล',
      extraResponses: {
        '500': errorResponse('บันทึก receipt ไม่สำเร็จ ไม่มีการตอบรับสำเร็จ', {
          success: false,
          error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred' },
        }),
      },
      requestBody: jsonRequestBody(
        schemaRef('IntegrationAlertEventBatchRequest'),
        alertEventBatchExample,
      ),
    }),
  },
  '/alert-events': {
    get: securedOperation({
      tag: 'Notifications',
      summary: 'List alert events',
      operationId: 'listAlertEvents',
      description:
        'STANDARD_EXCEEDED/EIA_EXCEEDED ใหม่สร้างโดย worker ภายในเมื่อเปิด ALERT_EXCEEDANCE_MODE=active สำหรับจุดใน allowlist; POST /integrations/alert-events เก็บ receipt อย่างเดียว ไม่สร้างแจ้งเตือนหรืออีเมล; ประวัติ alert เดิมยังอยู่ตามเดิม; ตัวตรวจอ่านข้อมูล 60m เฉพาะสถานะ Normal เทียบเกณฑ์ อก./EIA พร้อมหน่วย โดย measuredValue > thresholdValue ใช้ identity เดียวกับ integration; ค่าเริ่มต้น off และ shadow ไม่สร้าง alert event หรืออีเมล; รูปแบบ response และนโยบายอีเมลเดิมคงเดิม; ถ้าส่ง dateFrom และ dateTo ต้องมี dateTo ไม่น้อยกว่า dateFrom; ABNORMAL_VALUE ตรวจทุกชั่วโมง ใช้เฉพาะสถานะ Normal ที่ผิดปกติต่อเนื่องอย่างน้อย 5 ชั่วโมงจริงและอย่างน้อย 6 ค่ารายชั่วโมง เช่น 08:00–13:00; ZERO คือศูนย์, NEGATIVE คือติดลบต่อเนื่องโดยค่าต่างกันได้, CONSTANT คือค่าบวกเท่ากันจริง; ชั่วโมงขาด ค่าไม่มี สถานะอื่น หรือข้อมูลซ้ำขัดแย้งกันตัดลำดับ; แจ้ง 1 ครั้งต่อพารามิเตอร์/หน่วย/จุด/วัน Asia/Bangkok รวมทุกประเภทและ episode ข้ามวันนับลำดับต่อและใช้โควตาใหม่เมื่อมีค่าผิดปกติใหม่ของวันนั้น; เริ่มนับตั้งแต่ activation จริงและไม่ใช้ข้อมูลอนาคต; client ใช้ event.id และไม่แยกองค์ประกอบ idempotencyKey',
      parameters: [
        queryEnum('systemType', systemTypeValues, 'กรอง systemType'),
        queryEnum(
          'displaySystemType',
          [...ALERT_EVENT_DISPLAY_SYSTEM_TYPES],
          'กรอง display system',
        ),
        queryEnum('alertType', [...ALERT_EVENT_ALERT_TYPES], 'กรองประเภท alert'),
        queryEnum('thresholdType', [...ALERT_EVENT_THRESHOLD_TYPES], 'กรองประเภทเกณฑ์'),
        queryString('factoryId', 'กรองรหัสโรงงาน', false, 128),
        {
          name: 'stationId',
          in: 'query',
          required: false,
          description: 'กรองรหัสจุดตรวจวัดแบบ safe code หรือ annual monitoring point code',
          schema: alertMonitoringPointCodeSchema,
        },
        {
          name: 'parameterCode',
          in: 'query',
          required: false,
          description: 'กรองรหัสพารามิเตอร์; backend normalize เป็น lowercase',
          schema: {
            type: 'string',
            minLength: 1,
            maxLength: 128,
            pattern: '^[A-Za-z0-9_-]+$',
          },
        },
        queryString('dateFrom', 'วันที่เริ่มต้น YYYY-MM-DD', false, 10, isoDatePattern),
        queryString('dateTo', 'วันที่สิ้นสุด YYYY-MM-DD', false, 10, isoDatePattern),
        queryInteger('page', 'เลขหน้า', false, 1),
        queryInteger('pageSize', 'จำนวนรายการต่อหน้า', false, 1, 100),
      ],
    }),
  },
  '/alert-events/{id}': {
    get: securedOperation({
      tag: 'Notifications',
      summary: 'Get alert event detail',
      operationId: 'getAlertEventById',
      parameters: [alertEventIdParameter],
    }),
  },
  '/alert-events/{id}/status': {
    patch: securedOperation({
      tag: 'Notifications',
      summary: 'Update alert event status',
      operationId: 'updateAlertEventStatus',
      parameters: [alertEventIdParameter],
      requestBody: jsonRequestBody(schemaRef('AlertEventStatusRequest'), {
        notificationStatus: 'ACKNOWLEDGED',
        note: 'รับทราบแล้ว',
      }),
    }),
  },
  '/email-test/send': {
    post: securedOperation({
      tag: 'Internal Tools',
      summary: 'Send test email',
      description: 'ส่งอีเมลทดสอบผ่าน SMTP โดย backend เพิ่ม diw.iemc@gmail.com เป็น CC อัตโนมัติ',
      operationId: 'sendEmailTest',
      requestBody: jsonRequestBody(schemaRef('EmailTestRequest'), emailTestExample),
    }),
  },
  '/alert-email-previews': {
    post: securedOperation({
      tag: 'Notifications',
      summary: 'Preview an alert email without sending',
      operationId: 'previewAlertEmail',
      description:
        'ต้องมี notifications:edit และเข้าถึงทุก eventIds ตาม scope; จำกัด 1–100 ID ไม่ซ้ำ; ประเภทเดียวกัน, eventDate เดียวกัน และ CONSECUTIVE_NO_REPORT ระบบเดียวกัน; STANDARD_EXCEEDED/EIA_EXCEEDED ต้อง startedAt เดียวกัน และเป็น finite measuredValue > thresholdValue พร้อม thresholdType ตรงประเภท; ผสมวัน/เวลาเริ่มตรวจวัดหรือข้อมูลไม่ผ่านตอบ 400 BAD_REQUEST รวมข้อมูลเดิม; เรื่องและจดหมายตามแม่แบบ PDF ทั้ง 6 แบบ แสดง eventDate แบบ d-m-พ.ศ. และ startedAt เวลาไทย HH.mm ไม่ใช้รอบส่ง scheduledAt; ไม่รับผู้รับ/เนื้อหาจาก client; วันที่จริงพร้อม timezone; รอบหลังช่วงตรวจวัดสิ้นสุด; preview ไม่บังคับนาทีตาม policy ของ worker; ABNORMAL_VALUE ใช้รอบรายชั่วโมงเมื่อผิดปกติต่อเนื่องครบ 5 ชั่วโมงจริง ไม่รอ 09:00 หรือ delay และจำกัด 1 ครั้งต่อพารามิเตอร์/หน่วย/จุด/วัน Asia/Bangkok; ไม่มี SMTP หรือการเข้าคิว',
      requestBody: jsonRequestBody(schemaRef('AlertEmailPreviewRequest'), {
        eventIds: [51],
        scheduledAt: '2026-10-05T12:00:00+07:00',
      }),
      successSchema: schemaRef('AlertEmailPreviewResponse'),
    }),
  },
  '/alert-email-deliveries/{id}': {
    get: securedOperation({
      tag: 'Notifications',
      summary: 'Get scoped alert email delivery evidence',
      operationId: 'getAlertEmailDelivery',
      description:
        'ต้องมี notifications:view_status และเข้าถึงทุกเหตุการณ์ใน batch; นอก scope หรือไม่พบคืน 404; batch STANDARD_EXCEEDED/EIA_EXCEEDED รายชั่วโมงใหม่อิงรอบที่กำหนด โดย delay 0 ตรงต้นชั่วโมง ข้อมูลที่รับหลังเริ่มรอบรอรอบถัดไปภายใน 24 ชั่วโมง และ scheduledAt แสดงรอบนั้นโดยคงเวลาตรวจวัดในเรื่อง; callback ช้าหรืองานก่อนหน้ายังไม่จบเริ่มเมื่อพร้อมโดยคงรอบและ cutoff เดิม; หนึ่งรอบอาจมีหลายฉบับตามประเภท/ผู้รับ/ช่วงตรวจวัด; คิวเดิม immutable และ retry คงเดิม; ABNORMAL_VALUE ใหม่ใช้ cadence HOURLY เมื่อผิดปกติต่อเนื่องครบ 5 ชั่วโมงจริงและไม่รอ hourly delay จำกัด 1 ครั้งต่อพารามิเตอร์/หน่วย/จุด/วัน Asia/Bangkok; ประวัติเก่าคง snapshot เดิม; SMTP_ACCEPTED ไม่รับรองการเข้ากล่องปลายทาง; ไม่คืน lease หรือ key ภายใน; ไม่เปลี่ยนสถานะติดตามของเจ้าหน้าที่',
      parameters: [alertEventIdParameter],
      successSchema: schemaRef('AlertEmailDeliveryResponse'),
    }),
  },
  '/officer-notification-email-recipients': {
    get: securedOperation({
      tag: 'Notifications',
      summary: 'List officer notification email recipients',
      description:
        'คืนรายชื่อกลางตามพื้นที่ โดยกรุงเทพมหานครใช้ SARABAN@DIW.MAIL.GO.TH และนิคมอุตสาหกรรมใช้ warroom.emcc@ieat.go.th',
      operationId: 'listOfficerNotificationRecipients',
    }),
    post: securedOperation({
      tag: 'Notifications',
      summary: 'Create officer notification email recipient group',
      operationId: 'createOfficerNotificationRecipient',
      requestBody: jsonRequestBody(
        schemaRef('OfficerNotificationRecipientRequest'),
        createRecipientExample,
      ),
      successStatus: '201',
    }),
  },
  '/officer-notification-email-recipients/{id}/emails': {
    post: securedOperation({
      tag: 'Notifications',
      summary: 'Add email to recipient group',
      operationId: 'addOfficerNotificationRecipientEmail',
      parameters: [idParameter],
      requestBody: jsonRequestBody(schemaRef('OfficerNotificationAddEmailRequest'), {
        email: 'new-officer@example.com',
      }),
    }),
  },
};

const tags: OpenApiObject[] = [
  {
    name: MENU_TAGS.SYSTEM,
    description: 'Health check, API root, หน้าเอกสาร, login, current user และเครื่องมือทดสอบภายใน',
  },
  {
    name: MENU_TAGS.HOME,
    description:
      'โรงงานของผู้ประกอบการ, POMS membership, connected dashboard, public map และ favorite',
  },
  {
    name: MENU_TAGS.MASTER_DATA,
    description: 'ข้อมูลจุดตรวจวัดที่เชื่อมต่อแล้ว ประวัติคำขอ และ device config ปัจจุบัน',
  },
  {
    name: MENU_TAGS.CONNECTION_REQUESTS,
    description: 'คำขอ CEMS/WPMS, parameter values และการตั้งค่าอุปกรณ์',
  },
  {
    name: MENU_TAGS.KWP_FORMS,
    description: 'อัปโหลด ส่ง แก้ไข resubmit อ่านรายละเอียด และ workflow ของแบบ กวภ. 01-05',
  },
  {
    name: MENU_TAGS.BOD_COD_REPORTS,
    description: 'รายงานค่าความคลาดเคลื่อน เอกสารแนบ workflow และแบบแจ้งผล',
  },
  {
    name: MENU_TAGS.NOTIFICATIONS,
    description: 'Alert events, สถานะแจ้งเตือน และผู้รับอีเมลเจ้าหน้าที่',
  },
  {
    name: MENU_TAGS.STATISTICS,
    description: 'สถิติ ค่าปฏิทิน และการส่งออก CSV ของจุดตรวจวัด',
  },
  {
    name: MENU_TAGS.GENERAL_INFORMATION,
    description:
      'สรุปโรงงาน จุดตรวจวัด พารามิเตอร์ และอัตราการระบายทั่วประเทศสำหรับเจ้าหน้าที่/แอดมิน',
  },
  {
    name: MENU_TAGS.PERMISSIONS,
    description: 'ผู้ใช้ บัญชี local permission overrides และการระงับผู้ใช้',
  },
  {
    name: MENU_TAGS.ELIGIBLE_FACTORIES,
    description: 'รายชื่อโรงงานที่เข้าข่ายและฟอร์มข้อมูลจุดตรวจวัด',
  },
  {
    name: MENU_TAGS.LAWS,
    description: 'รายการกฎหมาย ไฟล์แนบ และการดูแลข้อมูลกฎหมาย',
  },
  {
    name: MENU_TAGS.FAQS,
    description: 'คำถาม คำตอบ หมวดหมู่ และการดูแลคำถามที่พบบ่อย',
  },
  {
    name: MENU_TAGS.CHAT,
    description: 'เปิดเรื่อง สอบถามเจ้าหน้าที่ และติดตามประวัติการสนทนาตามสิทธิ์โรงงาน',
  },
  {
    name: MENU_TAGS.INTEGRATIONS,
    description: 'API key contract สำหรับอุปกรณ์และระบบภายนอก',
  },
];

const operationMethods = new Set([
  'get',
  'put',
  'post',
  'delete',
  'options',
  'head',
  'patch',
  'trace',
]);

function menuTagForPath(path: string): string {
  if (
    path === '/' ||
    path === '/health' ||
    path.startsWith('/docs') ||
    path === '/openapi.json' ||
    path.startsWith('/auth/') ||
    path.startsWith('/me/') ||
    path.startsWith('/email-test/')
  ) {
    return MENU_TAGS.SYSTEM;
  }
  if (
    path.startsWith('/public/factory-map-points') ||
    path.startsWith('/operator-factory-dashboard') ||
    path === '/operator-factories' ||
    path.startsWith('/operator-factories/')
  ) {
    return MENU_TAGS.HOME;
  }
  if (path.startsWith('/connected-measurement-points/')) {
    if (
      path.includes('/measurement-statistics') ||
      path.includes('/measurement-minutes') ||
      path.includes('/measurement-export.csv') ||
      path.includes('/calendar-status')
    ) {
      return MENU_TAGS.STATISTICS;
    }
    return MENU_TAGS.MASTER_DATA;
  }
  if (path === '/connected-measurement-points') return MENU_TAGS.MASTER_DATA;
  if (path === '/general-information') return MENU_TAGS.GENERAL_INFORMATION;
  if (path.startsWith('/poms-factories')) return MENU_TAGS.MASTER_DATA;
  if (
    path.startsWith('/cems-wpms-requests') ||
    path.startsWith('/device-connections') ||
    path.startsWith('/parameter-values')
  ) {
    return MENU_TAGS.CONNECTION_REQUESTS;
  }
  if (path.startsWith('/kwp-form-')) return MENU_TAGS.KWP_FORMS;
  if (path.startsWith('/bod-cod-deviation-reports')) return MENU_TAGS.BOD_COD_REPORTS;
  if (
    path.startsWith('/alert-events') ||
    path.startsWith('/alert-email-') ||
    path.startsWith('/officer-notification-email-recipients')
  ) {
    return MENU_TAGS.NOTIFICATIONS;
  }
  if (path.startsWith('/users')) return MENU_TAGS.PERMISSIONS;
  if (path.startsWith('/eligible-factories') || path.startsWith('/monitoring-point-forms')) {
    return MENU_TAGS.ELIGIBLE_FACTORIES;
  }
  if (path.startsWith('/laws')) return MENU_TAGS.LAWS;
  if (path.startsWith('/faqs')) return MENU_TAGS.FAQS;
  if (path.startsWith('/chat/')) return MENU_TAGS.CHAT;
  if (path.startsWith('/integrations')) return MENU_TAGS.INTEGRATIONS;
  throw new Error(`OpenAPI path is not assigned to a POMS menu: ${path}`);
}

interface AuthorizationRequirement {
  permissions: string[];
  mode: 'any' | 'all';
}

function authorizationRequirementFor(path: string, method: string): AuthorizationRequirement {
  if (path === '/general-information') return { permissions: [], mode: 'any' };
  if (path.startsWith('/chat/')) {
    return {
      permissions:
        path === '/chat/tickets' && method === 'post' ? ['chat:view', 'chat:ask'] : ['chat:view'],
      mode: 'all',
    };
  }
  if (
    path === '/auth/me' ||
    path === '/me/menu-badges' ||
    path === '/email-test/send' ||
    path === '/cems-wpms-requests/operator-factory-dashboard'
  ) {
    return { permissions: [], mode: 'any' };
  }

  if (path.startsWith('/users')) {
    if (path.endsWith('/permissions')) {
      return { permissions: ['permissions:manage'], mode: 'any' };
    }
    return method === 'get'
      ? { permissions: ['users:view', 'permissions:manage'], mode: 'any' }
      : { permissions: ['users:edit', 'permissions:manage'], mode: 'any' };
  }

  if (path === '/eligible-factories/add-requests') {
    return method === 'get'
      ? { permissions: ['eligible_factories:view'], mode: 'any' }
      : { permissions: ['factories:view', 'factories:edit'], mode: 'all' };
  }
  if (path === '/eligible-factories/add-requests/{id}/review') {
    return {
      permissions: ['eligible_factories:view', 'eligible_factories:approve'],
      mode: 'all',
    };
  }
  if (path.includes('/operator-access'))
    return { permissions: ['eligible_factories:view'], mode: 'any' };
  if (path.startsWith('/eligible-factories')) {
    return method === 'get'
      ? { permissions: ['eligible_factories:view'], mode: 'any' }
      : { permissions: ['eligible_factories:edit'], mode: 'any' };
  }

  if (path === '/operator-factory-dashboard') {
    return { permissions: ['dashboard:view'], mode: 'any' };
  }
  if (path === '/operator-factories') {
    return { permissions: ['dashboard:view'], mode: 'any' };
  }
  if (path.startsWith('/operator-factories/')) {
    return { permissions: ['dashboard.alerts:view'], mode: 'any' };
  }

  if (path.startsWith('/connected-measurement-points')) {
    if (path.includes('/measurement-export.csv')) {
      return { permissions: ['dashboard.stats:export'], mode: 'any' };
    }
    if (
      path.includes('/measurement-statistics') ||
      path.includes('/measurement-minutes') ||
      path.includes('/calendar-status')
    ) {
      return { permissions: ['dashboard.stats:view'], mode: 'any' };
    }
    return method === 'post'
      ? { permissions: ['cems_wpms_requests:edit'], mode: 'any' }
      : { permissions: ['cems_wpms_requests:view'], mode: 'any' };
  }

  if (path.startsWith('/poms-factories')) {
    if (path.endsWith('/status-management') && method === 'patch') {
      return { permissions: ['factories:view', 'factories:edit'], mode: 'all' };
    }
    if (path === '/poms-factories/document-images' && method === 'post') {
      return { permissions: ['factories:edit'], mode: 'any' };
    }
    if (path === '/poms-factories/edit-requests/{id}/cancel' && method === 'post') {
      return { permissions: ['factories:view', 'factories:edit'], mode: 'all' };
    }
    if (path.includes('/edit-requests/') && path.endsWith('/review')) {
      return { permissions: ['factories:view', 'factories:approve'], mode: 'all' };
    }
    if (
      (path.endsWith('/edit-requests') && method === 'post') ||
      (path.endsWith('/resubmission') && method === 'put')
    ) {
      return { permissions: ['factories:view', 'factories:edit'], mode: 'all' };
    }
    return { permissions: ['factories:view'], mode: 'any' };
  }

  if (path.startsWith('/cems-wpms-requests')) {
    if (path.endsWith('/operator-factories') || path.includes('/factories/{factoryId}/general')) {
      return { permissions: ['factories:view'], mode: 'any' };
    }
    if (path.endsWith('/direct-connections')) {
      return { permissions: ['cems_wpms_requests:direct_connect'], mode: 'any' };
    }
    if (
      path.endsWith('/review') ||
      path.endsWith('/status') ||
      path.endsWith('/verify-connection')
    ) {
      return { permissions: ['cems_wpms_requests:approve'], mode: 'any' };
    }
    return method === 'get'
      ? { permissions: ['cems_wpms_requests:view'], mode: 'any' }
      : { permissions: ['cems_wpms_requests:edit'], mode: 'any' };
  }

  if (path.startsWith('/device-connections')) {
    return method === 'get'
      ? { permissions: ['cems_wpms_requests:view'], mode: 'any' }
      : { permissions: ['cems_wpms_requests:edit'], mode: 'any' };
  }
  if (path === '/parameter-values/connection-test') {
    return {
      permissions: ['cems_wpms_requests:view', 'cems_wpms_requests:approve'],
      mode: 'any',
    };
  }
  if (path.startsWith('/parameter-values')) {
    return { permissions: ['cems_wpms_requests:view'], mode: 'any' };
  }

  if (path.startsWith('/monitoring-point-forms')) {
    if (path.endsWith('/select-eligible')) {
      return { permissions: ['eligible_factories:approve'], mode: 'any' };
    }
    return method === 'get'
      ? { permissions: ['cems_wpms_requests:view'], mode: 'any' }
      : { permissions: ['cems_wpms_requests:edit'], mode: 'any' };
  }

  if (path.startsWith('/bod-cod-deviation-reports')) {
    if (method === 'get') return { permissions: ['bod_cod_errors:view'], mode: 'any' };
    if (
      path.endsWith('/attachments') ||
      path === '/bod-cod-deviation-reports' ||
      path.endsWith('/resubmission') ||
      path.endsWith('/cancel')
    ) {
      return { permissions: ['bod_cod_errors:view', 'bod_cod_errors:edit'], mode: 'all' };
    }
    return { permissions: ['bod_cod_errors:view', 'bod_cod_errors:approve'], mode: 'all' };
  }

  if (path.startsWith('/kwp-form-reports')) {
    return { permissions: ['kwp_forms:view'], mode: 'any' };
  }
  if (path.startsWith('/kwp-form-submissions')) {
    if (path.endsWith('/workflow') && method === 'get') {
      return { permissions: ['kwp_forms:view'], mode: 'any' };
    }
    if (path.endsWith('/workflow-actions')) {
      return { permissions: ['kwp_forms:approve', 'kwp_forms:edit'], mode: 'any' };
    }
    return method === 'get'
      ? { permissions: ['kwp_forms:view'], mode: 'any' }
      : { permissions: ['kwp_forms:edit'], mode: 'any' };
  }

  if (path.startsWith('/alert-email-previews')) {
    return { permissions: ['notifications:edit'], mode: 'any' };
  }
  if (path.startsWith('/alert-email-deliveries')) {
    return { permissions: ['notifications:view_status'], mode: 'any' };
  }
  if (path.startsWith('/alert-events')) {
    return method === 'get'
      ? { permissions: ['notifications:view'], mode: 'any' }
      : { permissions: ['notifications:edit'], mode: 'any' };
  }
  if (path.startsWith('/officer-notification-email-recipients')) {
    return { permissions: ['notifications:edit'], mode: 'any' };
  }

  if (path.startsWith('/laws')) {
    return { permissions: ['laws:edit'], mode: 'any' };
  }
  if (path.startsWith('/faqs')) {
    return { permissions: ['faq:edit'], mode: 'any' };
  }

  throw new Error(
    `Bearer OpenAPI operation has no permission mapping: ${method.toUpperCase()} ${path}`,
  );
}

function hasBearerSecurity(operation: OpenApiObject): boolean {
  if (!Array.isArray(operation.security)) return false;
  return operation.security.some(
    (requirement) =>
      requirement !== null &&
      typeof requirement === 'object' &&
      Object.hasOwn(requirement, 'bearerAuth'),
  );
}

function authorizationDescription(requirement: AuthorizationRequirement): string {
  if (requirement.permissions.length === 0) {
    return 'Authentication: Bearer token; ไม่มี permission code เพิ่มเติม';
  }
  if (requirement.permissions.length === 1) {
    return `Permission: ${requirement.permissions[0]}`;
  }
  const qualifier = requirement.mode === 'all' ? 'ต้องมีครบ' : 'อย่างน้อย 1';
  return `Permission (${qualifier}): ${requirement.permissions.join(' + ')}`;
}

function decorateOperations(paths: Record<string, OpenApiObject>): Record<string, OpenApiObject> {
  return Object.fromEntries(
    Object.entries(paths).map(([path, pathItem]) => [
      path,
      Object.fromEntries(
        Object.entries(pathItem).map(([key, value]) => {
          if (!operationMethods.has(key)) return [key, value];
          const operation = value as OpenApiObject;
          if (!hasBearerSecurity(operation)) {
            return [key, { ...operation, tags: [menuTagForPath(path)] }];
          }

          const requirement = authorizationRequirementFor(path, key);
          const currentDescription =
            typeof operation.description === 'string' ? operation.description : '';
          const description = /(?:Permission(?: \([^)]+\))?|Authentication):/i.test(
            currentDescription,
          )
            ? currentDescription
            : [currentDescription, authorizationDescription(requirement)]
                .filter(Boolean)
                .join('\n\n');

          return [
            key,
            {
              ...operation,
              tags: [menuTagForPath(path)],
              description,
              'x-poms-permissions': requirement.permissions,
              'x-poms-permission-mode':
                requirement.permissions.length === 0 ? 'authenticated' : requirement.mode,
            },
          ];
        }),
      ),
    ]),
  );
}

function mergePathMaps(...maps: Record<string, OpenApiObject>[]): Record<string, OpenApiObject> {
  const result: Record<string, OpenApiObject> = {};
  for (const map of maps) {
    for (const [path, pathItem] of Object.entries(map)) {
      result[path] = {
        ...(result[path] ?? {}),
        ...pathItem,
      };
    }
  }
  return result;
}

const baseComponents = (baseDocument.components ?? {}) as OpenApiObject;
const baseSchemas = (baseComponents.schemas as Record<string, OpenApiObject>) ?? {};
// Extend shared form fields with POMS point identity; only edit requests allow mixed systems.
const baseFormSchema = baseSchemas.ConnectionRequestForm;
const baseFormProperties = baseFormSchema.properties as Record<string, OpenApiObject>;
const baseFormPoints = baseFormProperties.measurementPoints;
const baseMeasurementPoint = baseSchemas.MeasurementPoint;
const baseFormExample = baseFormSchema.example as OpenApiObject;
const pomsFormExample = {
  ...baseFormExample,
  requestType: 'NEW_CONNECTION',
  measurementPoints: (baseFormExample.measurementPoints as OpenApiObject[]).map((point, index) => ({
    ...point,
    connectedPointId: 15 + index,
  })),
};
const pomsFormMeasurementPoint: OpenApiObject = {
  ...baseMeasurementPoint,
  required: [...(baseMeasurementPoint.required as string[]), 'connectedPointId'],
  properties: {
    ...(baseMeasurementPoint.properties as OpenApiObject),
    connectedPointId: {
      type: 'integer',
      minimum: 1,
      readOnly: true,
      example: 15,
      description:
        'ID ของจุดตรวจวัดใน current/live POMS; ใช้จับคู่รายการและส่งเป็น connectedPointId ในคำขอแก้ไข ห้ามใช้ลำดับ array, pointName หรือ pointCode แทน',
    },
  },
};
const editRequestFormSchemas: Record<string, OpenApiObject> = {
  PomsFactoryFormMeasurementPoint: pomsFormMeasurementPoint,
  PomsFactoryForm: {
    ...baseFormSchema,
    description:
      'ฟอร์ม current/live POMS ใช้ shared form fields พร้อม connectedPointId รายจุดสำหรับจับคู่และส่งคำขอแก้ไข',
    example: pomsFormExample,
    properties: {
      ...baseFormProperties,
      address: { ...baseFormProperties.address, description: factoryAddressNamesDescription },
      provinceName: { ...baseFormProperties.provinceName, description: factoryAreaReadDescription },
      districtName: { ...baseFormProperties.districtName, description: factoryAreaReadDescription },
      subdistrictName: {
        ...baseFormProperties.subdistrictName,
        description: factoryAreaReadDescription,
      },
      measurementPoints: {
        ...baseFormPoints,
        minItems: 1,
        items: schemaRef('PomsFactoryFormMeasurementPoint'),
        description: 'จุดตรวจวัดทั้งหมดของระบบที่เลือก พร้อม connectedPointId รายจุด',
      },
    },
  },
  PomsFactoryFormResponse: {
    ...baseSchemas.ConnectionRequestFormResponse,
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: schemaRef('PomsFactoryForm'),
    },
  },
  PomsFactoryEditRequestFormMeasurementPoint: {
    ...pomsFormMeasurementPoint,
    properties: {
      ...(pomsFormMeasurementPoint.properties as OpenApiObject),
      systemType: {
        type: 'string',
        enum: ['CEMS', 'WPMS'],
        description: 'ระบบของจุดตรวจวัด; คืนเมื่อ systemType ระดับฟอร์มเป็น null',
      },
    },
  },
  PomsFactoryEditRequestForm: {
    ...baseFormSchema,
    example: pomsFormExample,
    description:
      'ฟอร์ม proposed values เปิดด้วย edit-request ID; ต้องมีจุดตรวจวัดอย่างน้อยหนึ่งจุดเสมอ และ systemType เป็น null เฉพาะเมื่อครอบคลุมหลายระบบ',
    properties: {
      ...baseFormProperties,
      address: { ...baseFormProperties.address, description: factoryAddressNamesDescription },
      provinceName: { ...baseFormProperties.provinceName, description: factoryAreaReadDescription },
      districtName: { ...baseFormProperties.districtName, description: factoryAreaReadDescription },
      subdistrictName: {
        ...baseFormProperties.subdistrictName,
        description: factoryAreaReadDescription,
      },
      systemType: { type: 'string', nullable: true, enum: ['CEMS', 'WPMS', null] },
      measurementPoints: {
        ...baseFormPoints,
        minItems: 1,
        items: schemaRef('PomsFactoryEditRequestFormMeasurementPoint'),
        description:
          'คืนจุดของระบบที่เลือกหรืออนุมานได้; ถ้า systemType เป็น null คืนทุกจุดพร้อม systemType รายจุด',
      },
    },
  },
  PomsFactoryEditRequestFormResponse: {
    ...baseSchemas.ConnectionRequestFormResponse,
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: schemaRef('PomsFactoryEditRequestForm'),
    },
  },
};
const baseErrorEnvelope = (baseSchemas.ErrorEnvelope ?? {}) as OpenApiObject;
const baseErrorEnvelopeProperties =
  (baseErrorEnvelope.properties as Record<string, OpenApiObject>) ?? {};
const baseError = (baseErrorEnvelopeProperties.error ?? {}) as OpenApiObject;
const baseErrorProperties = (baseError.properties as Record<string, OpenApiObject>) ?? {};

const components: OpenApiObject = {
  ...baseComponents,
  schemas: {
    ...componentSchemas,
    ...buildHomeFactorySchemas(componentSchemas),
    ...homeHandoffSchemas,
    ...measurementMinutesSchemas,
    ...menuBadgeSchemas,
    ...generalInformationSchemas,
    ...chatSchemas,
    ...statusManagementSchemas,
    ...baseSchemas,
    ...editRequestFormSchemas,
    ...eligibleOperatorAccessSchemas,
    UploadBlockDetails: uploadBlockDetailsSchema,
    ErrorEnvelope: {
      ...baseErrorEnvelope,
      properties: {
        ...baseErrorEnvelopeProperties,
        error: {
          ...baseError,
          properties: {
            ...baseErrorProperties,
            details: {
              type: 'object',
              additionalProperties: true,
              description: 'รายละเอียด validation หรือ error แยกราย field เมื่อมี',
              anyOf: [
                schemaRef('UploadBlockDetails'),
                { type: 'object', additionalProperties: true },
              ],
            },
          },
        },
      },
    },
  },
  responses: {
    ...((baseComponents.responses as Record<string, OpenApiObject>) ?? {}),
    ...extraResponses,
  },
  securitySchemes: {
    ...((baseComponents.securitySchemes as Record<string, OpenApiObject>) ?? {}),
    ...extraSecuritySchemes,
  },
};

const paths = decorateWriteRequestValidationDocs(
  decorateOperations(
    decorateHomeHandoffPaths(
      mergePathMaps(
        (baseDocument.paths as Record<string, OpenApiObject>) ?? {},
        extraPaths,
        statusManagementPaths,
        menuBadgePaths,
        generalInformationPaths,
        chatPaths,
        eligibleOperatorAccessPaths,
      ),
    ),
  ),
  components,
);

for (const [path, method] of [
  ['/eligible-factories', 'post'],
  ['/eligible-factories/add-requests', 'post'],
  ['/monitoring-point-forms', 'post'],
  ['/monitoring-point-forms/{id}', 'put'],
  ['/monitoring-point-forms/{id}/select-eligible', 'post'],
]) {
  const operation = paths[path]?.[method] as OpenApiObject | undefined;
  if (operation) describeFactoryAreaWriteOperation(operation);
}

for (const [path, schemaName] of [
  ['/poms-factories/{factoryId}/form', 'PomsFactoryForm'],
  ['/poms-factories/edit-requests/{id}/form', 'PomsFactoryEditRequestForm'],
]) {
  const operation = paths[path]?.get as OpenApiObject | undefined;
  if (!operation) continue;
  const response = (operation.responses as OpenApiObject)['200'] as OpenApiObject;
  const media = (response.content as OpenApiObject)['application/json'] as OpenApiObject;
  media.examples = {
    verifiedAreaNames: {
      summary: 'ชื่อพื้นที่จากข้อมูลเดิมที่ตรวจยืนยันได้; ไม่เปลี่ยนช่องรหัส',
      value: { success: true, data: editRequestFormSchemas[schemaName].example },
    },
  };
}

for (const authPath of ['/auth/login', '/auth/me']) {
  const operation = paths[authPath]?.[authPath.endsWith('login') ? 'post' : 'get'] as
    | OpenApiObject
    | undefined;
  if (operation)
    operation.description =
      String(operation.description ?? '') +
      '\n\nเมื่อเปิด ELIGIBLE_OPERATOR_ACCESS_ENABLED หลัง migration 0158: operator persona รวมโรงงานเข้าข่ายที่ admin ผูกไว้และมีผลตาม Fac60k FFLAG=0/ความสด แม้ provider ส่ง juristics ว่าง; citizen persona คงเดิม. ownedFactoryIds เป็น FID จริงและตัดซ้ำ ไม่ใช้ eligible row ID. การผูกไม่ข้ามการยืนยันตัวตนหรือ action permission. สิทธิ์ปัจจุบันตรวจซ้ำเมื่อใช้ token เดิม; ดู API operator-access และคู่มือ factory status sync.';
}

extendKwpCurrentLocationDocs(paths);
decorateOfficerWritePermissionDocs(paths);

for (const [uploadPath, method] of [
  ['/cems-wpms-requests/document-images', 'post'],
  ['/poms-factories/document-images', 'post'],
  ['/monitoring-point-forms/attachments', 'post'],
  ['/bod-cod-deviation-reports/attachments', 'post'],
  ['/kwp-form-submissions/attachments', 'post'],
  ['/laws', 'post'],
  ['/laws/{id}', 'put'],
  ['/faqs', 'post'],
  ['/faqs/{id}', 'put'],
]) {
  const operation = paths[uploadPath]?.[method] as OpenApiObject | undefined;
  if (!operation) continue;
  const description = String(operation.description ?? '');
  if (!description.includes(generalUploadPolicyDescription)) {
    operation.description = `${description}\n\n${generalUploadPolicyDescription}`;
  }
  operation['x-antivirus-enabled'] = false;
  const responses = operation.responses as Record<string, OpenApiObject>;
  const badRequest =
    responses['400'].$ref === '#/components/responses/BadRequest'
      ? (components.responses as Record<string, OpenApiObject>).BadRequest
      : responses['400'];
  const content = badRequest.content as Record<string, OpenApiObject>;
  const { example, examples, ...media } = content['application/json'];
  responses['400'] = {
    ...badRequest,
    content: {
      ...content,
      'application/json': {
        ...media,
        examples: {
          ...(example ? { validation: { value: example } } : {}),
          ...(examples as OpenApiObject),
          blockedFileType: uploadBlockExample(uploadPath),
        },
      },
    },
  };
}

completeResponseContracts(paths, components.schemas as Record<string, OpenApiObject>);

export const pomsOpenApiDocument: OpenApiObject = {
  openapi: '3.0.3',
  info: {
    title: 'POMS API',
    version: '0.4.0',
    description:
      officerWritePermissionDescription +
      '\n\n' +
      'Interactive contract สำหรับ HTTP endpoint ทั้ง 165 รายการใน POMS แยกตามเมนูงานจริง พร้อม payload, validation, auth และตัวอย่างทดสอบ\n\nSwagger แสดง 175 operations เพราะขยาย optional buddhistYear path อีก 10 รูปแบบเพื่อรองรับทั้ง annual point code ที่ URL-encode และ path ที่ proxy ถอดรหัสแล้ว' +
      '\n\nการแบ่งจังหวัดตามภาค: ภาคกลาง 11 จังหวัด, ภาคตะวันตก 8 จังหวัด, ภาคตะวันออก 8 จังหวัด, ภาคเหนือ 16 จังหวัด, ภาคตะวันออกเฉียงเหนือ 20 จังหวัด และภาคใต้ 14 จังหวัด รวม 77 จังหวัด. นครนายกอยู่ภาคตะวันออก; ตาก กำแพงเพชร และนครสวรรค์อยู่ภาคเหนือ; สมุทรสาคร สมุทรสงคราม นครปฐม และสุพรรณบุรีอยู่ภาคตะวันตก; อุทัยธานียังคงอยู่ภาคกลาง. region/regionName สำหรับข้อมูลปัจจุบันและ snapshot คำขอเชื่อมต่อที่ยังใช้งานอยู่ใช้พื้นที่ใหม่นี้ โดย regionCode ของ snapshot คำขอเชื่อมต่อเก็บชื่อภาคเดียวกับ regionName. IN_REGION ยังคงใช้ qualifier รายเมนูก่อนค่าเริ่มต้นจากโปรไฟล์ และไม่มีการเปลี่ยนชื่อภาคหรือสิทธิ์ผู้ใช้. แบบ กวภ.01–05 ทั้งเก่าและใหม่ใช้จังหวัดปัจจุบันของโรงงานและ provinces.region ชุดเดียวกันสำหรับรายการ รายละเอียด การแก้ไข ส่งกลับหลังแก้ไข และการพิจารณา โดยตรวจ scope ของ view/edit/approve แยกตาม action; ใช้ active connected point และ eligible factory ปัจจุบันก่อน และ fallback ไป factory master เฉพาะเมื่อไม่มี eligible row ทั้ง legacy/canonical mode. submission_region_name เป็นประวัติตอนออกเลขเท่านั้น ไม่ใช้กรองสิทธิ์; คำขอใหม่ออกเลขจากภาคปัจจุบัน. เลขเอกสารและ running เดิมคงอยู่; รหัสภาคสำหรับออกเลขเอกสารยังเป็น 02-07. ต้องรัน migration 0139_update_provincial_regional_jurisdictions ก่อนใช้งาน',
  },
  servers: [{ url: env.API_PREFIX }],
  tags,
  paths,
  components,
  'x-poms-canonical-operation-count': 165,
  'x-poms-eligible-operator-access-enabled': env.ELIGIBLE_OPERATOR_ACCESS_ENABLED,
  'x-poms-factory-status-sync-enabled': env.FACTORY_STATUS_SYNC_ENABLED,
  'x-poms-officer-write-permission-checks-enabled': env.OFFICER_WRITE_PERMISSION_CHECKS_ENABLED,
};

export function countOpenApiOperations(document: OpenApiObject): number {
  return Object.values(document.paths as Record<string, Record<string, unknown>>).reduce(
    (count, pathItem) =>
      count + Object.keys(pathItem).filter((key) => operationMethods.has(key)).length,
    0,
  );
}

export const pomsOpenApiStats = {
  operationCount: countOpenApiOperations(pomsOpenApiDocument),
  canonicalOperationCount: countOpenApiOperations({
    paths: Object.fromEntries(
      Object.entries(paths).filter(([path]) => !path.includes('/{buddhistYear}')),
    ),
  }),
  tagCount: tags.length,
};
