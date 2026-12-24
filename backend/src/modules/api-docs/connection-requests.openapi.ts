import { generalUploadPolicyDescription } from './upload-policy.openapi';
import { pomsManagedStatusProperties } from './poms-status-management.openapi';
import { env } from '../../config/env';
import {
  CANCELLABLE_CONNECTION_REQUEST_STATUSES,
  CONNECTION_REQUEST_DOCUMENT_TITLE,
  CONNECTION_REQUEST_STATUS_LABELS,
  CONNECTION_REQUEST_TYPE_LABELS,
  MAX_MEASUREMENT_PARAMETER_NAME_LENGTH,
  MAX_MEASUREMENT_POINT_PARAMETERS,
  MAX_WPMS_OUTSIDE_FACTORY_DISCHARGE_POINT_PHOTOS,
  PREVIOUS_REQUEST_GENERAL_FIELDS,
} from '../connection-requests/connection-requests.types';
import { CONNECTION_REQUEST_EIA_ASSESSMENTS } from '../connection-requests/connection-request-eia';
import { MONITORING_POINT_STATUSES } from '../monitoring-point-forms/monitoring-point-forms.types';
import {
  DEVICE_CONNECTION_PROTOCOL,
  MODBUS_READ_FUNCTIONS,
} from '../device-connections/device-connections.types';

type OpenApiObject = Record<string, unknown>;
type EnumLabelMap = Record<string, string>;

const measurementPointParametersSchema = {
  type: 'array',
  minItems: 0,
  maxItems: MAX_MEASUREMENT_POINT_PARAMETERS,
  items: { type: 'string', minLength: 1, maxLength: MAX_MEASUREMENT_PARAMETER_NAME_LENGTH },
  description:
    'Optional; รับ 0-100 รายการ ชื่อละ 1-128 ตัวอักษรหลัง trim. รับ [] และคืน [] เมื่อไม่มีพารามิเตอร์ รวมจุดที่ได้รับการยกเว้นทั้งหมดหรืออยู่ระหว่างขยายเวลา. ใช้ข้อจำกัดเดียวกับ measurementInstruments.parameters เพื่อให้ส่งแบบแก้ไขผ่าน validation ซ้ำได้; details.requestedParameters มีลำดับความสำคัญก่อนข้อมูลพารามิเตอร์อื่น',
};

export const factoryAreaNameCompletionDescription =
  'provinceName, districtName และ subdistrictName ที่มี property เดิมแต่เป็น null/undefined/สตริงว่าง เติมได้เฉพาะชื่อที่ยืนยันจากจังหวัด/รหัส/ชื่อพื้นที่ใน address ที่บันทึกไว้กับทะเบียน TUMBOL. ยึดพื้นที่ในข้อมูลเดิม ไม่ใช้ตำแหน่งปัจจุบันของ Fac60k มาเติมช่องว่างของประวัติ แม้มี factoryId; ถ้ามีเพียงจังหวัดที่ยืนยันได้และไม่มีข้อมูลอำเภอ/ตำบล เติมจังหวัดจาก mapping ที่ระบบรู้จักได้โดยคงชื่อท้องถิ่นว่าง. เมื่อมีข้อมูลอำเภอ/ตำบล ต้องมีแถวทะเบียนที่ตรงกับข้อมูลพื้นที่ทั้งหมดก่อน; ข้อมูลท้องถิ่นขัดแย้งหรือไม่มีแถวตรงให้คงชื่อว่างทั้งหมด แม้พอระบุจังหวัดได้. เมื่อมีหลายแถวที่ตรงกัน เติมแยกตามชื่อที่ไม่กำกวม จึงอาจเติมจังหวัด/อำเภอได้แต่ตำบลยังว่าง. เมื่อข้อมูลไม่พอหรือชื่อยังกำกวม คงช่องว่าง; ไม่เพิ่ม property ที่ไม่มีเดิม ไม่เปลี่ยนชื่อที่อ่านได้หรือช่องรหัส และไม่เติม address ที่เป็น null';
export const factoryAreaWriteDescription =
  'ก่อนบันทึก address, districtName และ subdistrictName ที่เป็นรหัสตัวเลข Backend ตรวจชื่อกับทะเบียน TUMBOL ด้วยจังหวัด+อำเภอ+ตำบล และเปลี่ยนเฉพาะป้ายพื้นที่/ช่องชื่อที่เป็นตัวเลข. รองรับเลขไทยและป้าย ตำบล/อำเภอ/แขวง/เขต/ต./อ.; เก็บเลขบ้าน หมู่ ซอย ถนน รหัสไปรษณีย์ ข้อความที่อ่านได้ และช่องรหัสพื้นที่เดิม; ไม่ตีความอักษรในชื่อซอย เช่น ซอยเอ.6 เป็นป้ายรหัสอำเภอ. ใช้กติกาเดียวกันทั้ง legacy/canonical. สำหรับป้าย/ชื่อที่เป็นตัวเลข รหัสไม่ตรง หาชื่อไม่ได้ หรือชื่อกำกวมตอบ 400 BAD_REQUEST พร้อม details.path และ details.reason = UNRESOLVED_ADMINISTRATIVE_AREA โดยไม่บันทึกการเปลี่ยนแปลง. ' +
  factoryAreaNameCompletionDescription +
  '. อ่านทะเบียนสำหรับค่าตัวเลข หรือสำหรับช่องชื่อว่างที่รหัสหรือชื่อใน address ระบุพื้นที่เดิมได้ชัดเจนไม่ได้ชั่วคราว ตอบ 503 FACTORY_AREA_LOOKUP_UNAVAILABLE ให้ลองใหม่ภายหลัง';
export const factoryAreaReadDescription =
  'การอ่านข้อมูลทั้ง legacy/canonical แปลงป้ายพื้นที่หรือช่องชื่ออำเภอ/ตำบลที่เป็นตัวเลขเมื่อยืนยันชื่อจากทะเบียน TUMBOL ด้วย PROV+AMP+TUMBOL ได้; ถ้ายืนยันไม่ได้จะละป้ายพื้นที่ตัวเลขและคืน null ในช่องชื่อที่เป็นตัวเลข โดยรักษารายละเอียดที่อยู่ ชื่อที่อ่านได้ และช่องรหัสเดิม. ' +
  factoryAreaNameCompletionDescription +
  '. หากอ่านทะเบียนไม่ได้ ให้คงช่องชื่อว่าง ไม่เดาชื่อ. GET ไม่เขียนกลับฐานข้อมูลหรือ snapshot JSON/event history';

export function describeFactoryAreaWriteOperation(operation: OpenApiObject): void {
  operation.description = `${String(operation.description ?? '')}\n\n${factoryAreaWriteDescription}`;
  const responses = (operation.responses ?? {}) as Record<string, OpenApiObject>;
  for (const [status, description, exampleName, example] of [
    [
      '400',
      'BAD_REQUEST เมื่อรหัสพื้นที่ไม่ตรงทะเบียน หาชื่อไม่ได้ หรือกำกวม; details.path ระบุ field และ reason เป็น UNRESOLVED_ADMINISTRATIVE_AREA',
      'unresolvedAdministrativeArea',
      {
        success: false,
        error: {
          code: 'BAD_REQUEST',
          message: 'Administrative area codes cannot be resolved to verified names',
          details: { path: 'address', reason: 'UNRESOLVED_ADMINISTRATIVE_AREA' },
        },
      },
    ],
    [
      '503',
      'FACTORY_AREA_LOOKUP_UNAVAILABLE เมื่ออ่านทะเบียนสำหรับค่าตัวเลข หรือช่องชื่อว่างที่รหัสหรือชื่อใน address ระบุพื้นที่เดิมได้ชัดเจนไม่ได้ชั่วคราว; ไม่บันทึกชื่อพื้นที่เป็นรหัสและให้ลองใหม่ภายหลัง',
      'factoryAreaLookupUnavailable',
      {
        success: false,
        error: {
          code: 'FACTORY_AREA_LOOKUP_UNAVAILABLE',
          message: 'Administrative area lookup is temporarily unavailable',
        },
      },
    ],
  ] as const) {
    const previous = responses[status] ?? {};
    const previousContent =
      ((previous.content as OpenApiObject | undefined)?.['application/json'] as
        | OpenApiObject
        | undefined) ?? {};
    const previousExample = previousContent.example as OpenApiObject | undefined;
    const previousError = previousExample?.error as OpenApiObject | undefined;
    const previousExampleName =
      previousError?.code === 'MEASUREMENT_CLEANUP_FAILED'
        ? 'measurementCleanupFailed'
        : 'otherFailure';
    const examples = {
      ...((previousContent.examples ?? {}) as OpenApiObject),
      ...(previousContent.example === undefined
        ? {}
        : { [previousExampleName]: { value: previousContent.example } }),
      [exampleName]: { value: example },
    };
    const lookupFailureSchema: OpenApiObject = {
      allOf: [
        schemaRef('ErrorEnvelope'),
        {
          type: 'object',
          properties: {
            error: {
              type: 'object',
              required: ['code', 'message'],
              properties: {
                code: { type: 'string', enum: ['FACTORY_AREA_LOOKUP_UNAVAILABLE'] },
                message: { type: 'string' },
              },
            },
          },
        },
      ],
    };
    const previousSchema = previousContent.schema as OpenApiObject | undefined;
    const responseSchema =
      status === '503' && previousSchema
        ? { anyOf: [previousSchema, lookupFailureSchema] }
        : (previousSchema ?? schemaRef('ErrorEnvelope'));
    responses[status] = {
      description:
        `${String(previous.description ?? (status === '400' ? 'Payload/query/path ไม่ผ่าน validation หรือ business rule. ' : ''))} ${description}`.trim(),
      content: {
        'application/json': {
          schema: responseSchema,
          examples,
        },
      },
    };
  }
  operation.responses = responses;
}

const canceledPointCodeReuseDescription =
  'เมื่อยกเลิก ADD_PARAMETER ระบบคืนค่าก่อนบันทึกครั้งแรกเฉพาะชุดที่มีประวัติอ้างอิงและยังมาจากคำขอนี้ โดยไม่ทับค่าที่แก้แยกภายหลัง หากพบข้อมูลอ้างอิงแต่ตรวจสอบจุด อุปกรณ์ หรือช่องเดิมไม่ได้ ตอบ 409 CONFLICT และย้อนกลับทั้งรายการ. ' +
  'เมื่อยกเลิกโดยผู้ประกอบการ เจ้าหน้าที่ หรือหมดเวลาอัตโนมัติ ระบบ soft delete request device configs, current configs ที่ source_request_id ตรงกับคำขอ และ device_measurement_channels ใน transaction เดียวกับสถานะและประวัติ โดยเก็บแถวเดิมและไม่แตะ config ของคำขออื่นหรือ config อิสระ. รหัสเดิม เช่น P0267 จากคำขอ CANCELED ที่ยังไม่เคยเชื่อมต่อ ใช้กับคำขอใหม่ของโรงงานเดิมและ systemType เดิมได้. Backend ตรวจและเปลี่ยนเจ้าของการจองใน transaction ตอนกำหนดรหัส MANUAL_LEGACY หรือสร้าง direct connection โดยเก็บคำขอและจุดเดิมเป็นประวัติ; ใช้ได้กับคำขอที่ยกเลิกไว้ก่อน deploy ด้วย. กรณี config ค้างจากการยกเลิกในระบบรุ่นเก่า เช่น P0212 backend ตรวจเจ้าของการจองและโรงงาน/ระบบตรงกัน และไม่มีประวัติเชื่อมต่อจากคำขอเก่าหรือรหัส/alias ที่ถูกป้องกัน ก่อน soft delete configs ที่ผูกกับคำขอเก่าและ channels โดย updated_by เป็นผู้อนุมัติคำขอใหม่ ใน transaction เดียวกับการจองรหัส; หากขั้นตอนต่อมาล้มเหลว rollback ทั้งหมด ไม่ต้องยกเลิกคำขอเก่าซ้ำ. ห้ามนำรหัสที่เคยเชื่อมต่อ รวมแถวที่เลิกใช้งานแล้ว รหัสที่มีจุดอื่นใช้อยู่หรือมี live device config ของคำขออื่นหรือ config อิสระกลับมาใช้; กรณีไม่เข้าเงื่อนไขยังตอบ 409 CONFLICT reason POINT_CODE_ALREADY_ASSIGNED. ช่วงรหัส legacy และการออกเลข AUTO ไม่เปลี่ยน';

const noDeviceSetupApprovalDescription =
  'คำขอ ADD_MEASUREMENT_POINT ที่ทุกจุดได้รับการยกเว้นทั้งหมด หรืออยู่ระหว่างขยายเวลาโดยไม่มีพารามิเตอร์ จะใช้ flow อนุมัติเดียวกัน: APPROVE_DESIGN/APPROVE_FORM ออกรหัสจุดและสร้าง active POMS point parameters = [] พร้อมเปลี่ยนคำขอเป็น CONNECTED และ verifiedAt เป็นเวลาอนุมัติ โดยคง monitoringPointStatus เดิม ไม่ผ่าน WAITING_CONNECTION, device config, confirm หรือ verify และไม่เริ่มกำหนดตั้งค่าอุปกรณ์ 30 วัน. ตัวเลือกหน้าจอ อยู่ระหว่างขยายระยะเวลาทั้งปล่อง ให้ส่ง monitoringPointStatus = อยู่ระหว่างขยายเวลา, details.requestedParameters = [] และ measurementInstruments.parameters = []; ไม่ส่งข้อความตัวเลือกเป็นชื่อพารามิเตอร์. สถานะขยายเวลาที่มีพารามิเตอร์จริงหรือคำขอ ADD_PARAMETER ยังใช้ flow ตั้งค่าอุปกรณ์ปกติ';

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
  successExamples?: OpenApiObject;
  extraResponses?: OpenApiObject;
  deprecated?: boolean;
  focus?: boolean;
}
const schemaRef = (name: string): OpenApiObject => ({ $ref: `#/components/schemas/${name}` });
const protocolValues = Object.values(DEVICE_CONNECTION_PROTOCOL);
const modbusReadFunctionSchema = {
  type: 'string',
  enum: [...MODBUS_READ_FUNCTIONS],
  description:
    'ใช้เฉพาะ MODBUS_RTU / MODBUS_TCP; optional ไม่รับ null หรือสตริงว่าง และไม่มีค่าเริ่มต้น หากไม่เลือกให้ละ property นี้',
};
const serialConnectionSettingsSchema: OpenApiObject = {
  type: 'object',
  nullable: true,
  additionalProperties: true,
  description: 'Serial settings ของ DCON_ASCII / SERIAL_ASCII; device address ใช้ settings.slaveId',
  properties: {
    comPort: { oneOf: [{ type: 'number' }, { type: 'string' }], nullable: true },
    slaveId: {
      type: 'number',
      nullable: true,
      description:
        'Slave ID ของ Modbus หรือ device address ของ DCON / Serial ASCII; ใช้ key slaveId เดิม',
    },
    baudRate: { type: 'number', nullable: true },
    parity: { type: 'string', nullable: true },
    stopBits: { type: 'number', nullable: true },
    dataBits: { type: 'number', nullable: true },
    quantity: { type: 'number', nullable: true },
    valueRange: { allOf: [schemaRef('DeviceConnectionRange')], nullable: true },
  },
};
const retiredTestModeDescription =
  'เลิกใช้ Test mode แต่คง field testMode เพื่อรองรับ client เดิม; payload รับ boolean true/false หรือ null ตามเดิมและ normalize ค่าที่ใช้งาน/บันทึกใหม่เป็น false; ทุก response คืน false เสมอ รวม config เก่าที่เก็บ true';
const testModeResponseField: OpenApiObject = {
  type: 'boolean',
  enum: [false],
  default: false,
  description: retiredTestModeDescription,
};
const oxygenCorrection7PercentField: OpenApiObject = {
  type: 'boolean',
  default: false,
  example: true,
  description:
    'เปิดการคำนวณ O₂ 7% ใน Worker สำหรับพารามิเตอร์ของอุปกรณ์นี้ ใช้กับ CEMS และ WPMS ข้อมูลเดิมหรือการบันทึกโดยละฟิลด์ใช้ false',
};
const deviceConfigIdentityDescription =
  'เมื่อมี deviceCode ใช้ (stationId, deviceCode) เป็น identity ภายในคำขอหรือชุดปัจจุบันเดียวกัน; นอกกรณี ADD_PARAMETER เปลี่ยน protocol ได้และการบันทึกจะแทนที่ config กับ channels เก่าของอุปกรณ์นั้นแม้ต่าง protocol. เมื่อ deviceCode เป็น null ยังคงแยกตาม (stationId, protocol, null). ห้ามส่ง identity ซ้ำใน batch เดียวกัน: 400 BAD_REQUEST';
const deviceChannelUniquenessDescription =
  'dataType รวมหน่วยต้องไม่ซ้ำภายในอุปกรณ์เดียวกัน โดยเปรียบเทียบหลัง normalize unit, Unicode NFKC, trim, ยุบช่องว่างต่อเนื่อง และไม่แยกตัวพิมพ์ใหญ่เล็ก; ซ้ำตอบ 400 VALIDATION_ERROR. พารามิเตอร์ต่างหน่วยหรือคนละอุปกรณ์ยังแยกกัน และ addressId ซ้ำหรือ null ได้';
const deviceConfigFormNormalizationDescription =
  'ฟอร์มตัดข้อมูลเก่าที่ซ้ำก่อนสร้าง connectionForms, deviceCodeOptions, parameterMappings และ rawConfigs: คำขอทั่วไปที่มี measurementInstruments.parameters ใช้รายชื่อนั้นกรอง channel โดยเปรียบเทียบชื่อพร้อมหน่วยหลัง Unicode NFKC, trim, ยุบช่องว่างต่อเนื่อง และไม่แยกตัวพิมพ์ใหญ่เล็ก แล้วคืน label ตามรายชื่อก่อนตัดข้อมูลซ้ำ; หน่วยต่างกันยังเป็นคนละพารามิเตอร์. ภายใน station/request/device เดียวกันเลือก config ที่ updatedAt ล่าสุด แล้วใช้ id มากสุดเมื่อเวลาเท่ากัน; deviceCode null ยังคงแยก protocol. Channel ที่ชื่อพร้อมหน่วยซ้ำเลือกแถวที่มี addressId ก่อน ตามด้วยแถวที่มีค่าตั้งค่ามากกว่า และแถวแรกที่บันทึกเมื่อเท่ากัน โดยใช้ทั้งแถว ไม่ผสมค่า. GET ไม่แก้ฐานข้อมูล';
const serialAndReadFunctionDescription =
  'SERIAL_ASCII แยกจาก DCON_ASCII และใช้ serial settings เดิม; device address ใช้ settings.slaveId. MODBUS_RTU / MODBUS_TCP รองรับ settings.readFunction = READ_INPUT หรือ READ_HOLDING แบบ optional; ไม่รับ null/สตริงว่าง ไม่มี default และละ property เมื่อไม่เลือก. GET คืน values.readFunction เมื่อบันทึกไว้และไม่เพิ่มให้ protocol อื่น. ต้องรัน migration 0147_allow_serial_ascii_device_protocol ก่อนใช้งาน';
const deviceScalingDescription =
  'valueFormat รองรับ 16bit โดยคงตัวเลือกเดิม; scaleMin, scaleMax, gain เป็น number/null แบบ optional สำหรับทุกรูปแบบค่า รับทศนิยมและค่าติดลบ รักษา 0 และไม่ส่งจะเก็บ null. MODBUS_TCP รองรับ settings.quantity เป็น number/null เช่นเดียวกับ RTU. เก็บ/คืนค่าโดยไม่คำนวณ Scale/Gain; ต้องรัน migration 0148_add_device_channel_scale_and_gain ก่อนใช้งาน';
const deviceConfigWriteDescription = `${deviceConfigIdentityDescription}. ${deviceChannelUniquenessDescription}. ${retiredTestModeDescription}. ${serialAndReadFunctionDescription}. ${deviceScalingDescription}. oxygenCorrection7Percent รับเฉพาะ boolean ที่ channels[], configs[].channels[] หรือ config.channels[] การละฟิลด์เมื่อบันทึกใช้ false. settings.dbPass = ******** รักษารหัสจริงได้เฉพาะ active config ที่ stationId + protocol + deviceCode ตรงกัน; เมื่อเปลี่ยน protocol แล้วไม่มีรหัสที่ตรงกัน ต้องกรอกรหัสจริงใหม่ มิฉะนั้นตอบ 400 BAD_REQUEST`;
const requestDeviceConfigReplacementDescription =
  'สำหรับ ADD_PARAMETER ส่งเฉพาะพารามิเตอร์ใหม่หรือส่งครบชุดได้ ระบบคงอุปกรณ์ การตั้งค่า channels และ schedules เดิม รวมถึง oxygenCorrection7Percent ของช่องเดิม บันทึกซ้ำไม่เพิ่มช่องซ้ำ และคืนชุดรวมตาม stationId ให้ทั้งผู้บันทึกและ Worker. พารามิเตอร์นอกชุดเดิมและชุดที่ขอเพิ่ม หรือตารางสถานะที่ทับซ้อนกับของเดิม ตอบ 400 BAD_REQUEST หากเจ้าของจุดไม่ตรง ชนกับคำขออื่นที่ยังดำเนินการอยู่ หรือพยายามเปลี่ยน protocol ของอุปกรณ์เดิม ตอบ 409 CONFLICT. ' +
  'สำหรับคำขอประเภทอื่น แทนที่อุปกรณ์ทั้งหมดของแต่ละ stationId ที่ส่งมา ทั้ง config เดี่ยว, configs[] และ config.device[]; ต้องส่งอุปกรณ์/channels/schedules ที่ต้องการเก็บให้ครบทุกครั้ง. อุปกรณ์ที่ไม่ส่งมาจะถูก soft delete พร้อม channels ทั้ง request snapshot ของคำขอนี้และ current settings ใน transaction เดียวกัน; ไม่แก้ snapshot ของคำขออื่นหรือ station ที่ไม่ส่งมา. ส่ง P0002/01 ตัวเดียวหลังเคยมี P0002/01 และ P0002/02 จะเหลือเฉพาะ P0002/01; Worker ไม่คืน current config ที่ลบไปแล้ว. configs: [] หรือ config.device: [] ตอบ 400 VALIDATION_ERROR และไม่ลบข้อมูล';
const deviceConfigBadRequestResponse: OpenApiObject = {
  description:
    '400 VALIDATION_ERROR เมื่อพารามิเตอร์ซ้ำภายในอุปกรณ์, readFunction ของ Modbus ไม่ใช่ READ_INPUT/READ_HOLDING (รวม null/สตริงว่าง), scaleMin/scaleMax/gain หรือ quantity ของ Modbus ไม่ใช่ number/null, oxygenCorrection7Percent ของ channel ที่จะบันทึกไม่ใช่ boolean หรือโครงสร้าง payload ไม่ถูกต้อง; 400 BAD_REQUEST เมื่อ identity อุปกรณ์ซ้ำใน batch, station/parameter ไม่อยู่ในขอบเขตคำขอ หรือไม่มีรหัสฐานข้อมูลจริงให้รักษา',
  content: {
    'application/json': {
      schema: schemaRef('ErrorEnvelope'),
      examples: {
        duplicateParameter: {
          summary: 'พารามิเตอร์พร้อมหน่วยซ้ำในอุปกรณ์เดียวกัน',
          value: {
            success: false,
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Request validation failed',
              details: {
                channels: ['Duplicate parameter; already present in channels[0] for this device'],
              },
              issues: [
                {
                  code: 'custom',
                  path: ['channels', 1, 'dataType'],
                  pathString: 'channels.1.dataType',
                  message: 'Duplicate parameter; already present in channels[0] for this device',
                },
              ],
            },
          },
        },
        duplicateDevice: {
          summary: 'deviceCode เดียวกันใน station เดียวกัน แม้ต่าง protocol',
          value: {
            success: false,
            error: {
              code: 'BAD_REQUEST',
              message:
                'Device connection configs in the same request must have unique device identities',
              details: {
                duplicates: [{ stationId: 'S2014', protocol: 'MSSQL', deviceCode: 'S2014/01' }],
              },
            },
          },
        },
      },
    },
  },
};
const currentDeviceConfigFormSchema: OpenApiObject = {
  type: 'object',
  required: ['success', 'data'],
  properties: {
    success: { type: 'boolean', example: true },
    data: {
      type: 'object',
      properties: {
        connectionForms: {
          type: 'array',
          description: deviceConfigFormNormalizationDescription,
          items: {
            type: 'object',
            properties: {
              type: {
                type: 'string',
                enum: [
                  'POMS Box',
                  'Modbus RTU',
                  'DCON',
                  'Serial ASCII',
                  'Modbus TCP',
                  'Microsoft SQL',
                  'MySQL',
                ],
                example: 'Serial ASCII',
              },
              protocol: { type: 'string', enum: protocolValues, example: 'SERIAL_ASCII' },
              values: {
                type: 'object',
                additionalProperties: { type: 'string' },
                properties: {
                  readFunction: modbusReadFunctionSchema,
                  quantity: {
                    type: 'string',
                    description: 'Quantity ของ serial / Modbus TCP; 0 คืน "0", null/ไม่ส่งคืน ""',
                    example: '4',
                  },
                },
                description:
                  'DCON / Serial ASCII ใช้ comport, slaveId, baudRate, parity, stopBits, dataBits, quantity, measureMin, measureMax เช่นเดียวกับ Modbus RTU; Modbus TCP คืน quantity ด้วย. null แสดงเป็นสตริงว่าง. readFunction คืนเฉพาะ Modbus RTU/TCP เมื่อมีค่าที่บันทึก; ข้อมูลเดิมที่ไม่มี field นี้ยังคงไม่มี ไม่เติม default',
                example: { comport: 'COM3', slaveId: '7', measureMin: '0', measureMax: '' },
              },
            },
          },
        },
        rawConfigs: {
          ...schemaRef('DeviceConfigPayload'),
          description:
            'config ที่บันทึกจริงหลังตัดข้อมูลซ้ำสำหรับฟอร์ม; DCON คง protocol DCON_ASCII และ settings.slaveId รวมถึงค่า null และ 0; channels[].testMode คืน false เสมอ',
        },
        parameterOptions: {
          type: 'array',
          items: { type: 'string' },
          description:
            'พารามิเตอร์พร้อมหน่วยของจุดที่เลือก ในแบบ ADD_PARAMETER รวมรายการเดิมกับรายการที่ขอเพิ่ม',
        },
        parameterMappings: {
          type: 'array',
          description:
            'หนึ่ง mapping ต่อพารามิเตอร์พร้อมหน่วยของแต่ละอุปกรณ์; พารามิเตอร์เดียวกันจากคนละอุปกรณ์ยังคงอยู่',
          items: {
            type: 'object',
            required: ['testMode', 'oxygenCorrection7Percent'],
            properties: {
              configId: {
                type: 'integer',
                nullable: true,
                description: 'null เมื่อเป็นพารามิเตอร์ใหม่ที่ยังไม่ได้เลือกอุปกรณ์',
              },
              deviceCode: { type: 'string' },
              parameter: { type: 'string' },
              testMode: testModeResponseField,
              oxygenCorrection7Percent: {
                ...oxygenCorrection7PercentField,
                description: 'ค่าที่บันทึกไว้ หรือ false สำหรับข้อมูลเดิมและแถวที่ยังไม่ได้ตั้งค่า',
              },
              valueFormat: {
                type: 'string',
                description:
                  '16bit คืน "16bit" ให้ frontend แสดง 16 bit Resolution; label เดิมคงเดิม',
                example: '16bit',
              },
              scaleMin: {
                type: 'string',
                description: 'null/ไม่ส่งคืน ""; 0 คืน "0"',
                example: '-1.5',
              },
              scaleMax: {
                type: 'string',
                description: 'null/ไม่ส่งคืน ""; 0 คืน "0"',
                example: '100',
              },
              gain: {
                type: 'string',
                description: 'null/ไม่ส่งคืน ""; 0 คืน "0"',
                example: '0.25',
              },
              addressId: {
                type: 'string',
                description:
                  'ค่าว่างเมื่อยังไม่ได้ตั้ง Address ID; ไม่ใช้ address ของพารามิเตอร์ที่ถอดออกแทน',
              },
            },
          },
        },
      },
    },
  },
};
const currentConnectedPointDescription =
  'อ่าน pointName, pointCode, pointType, parameters, monitoringPointStatus, details, documentsAndImages และ measurementInstruments จาก active connected point ปัจจุบันตาม allowlist; null และ [] ที่ล้างแล้วไม่ดึงค่า snapshot เก่ากลับมา. รายการตัดจุด inactive ออก; endpoint ของสถานีที่ไม่ active หรือนอก scope ตอบ 404. canonical mode ใช้ข้อมูลทั่วไปโรงงานร่วมกับเข้าข่าย; ประวัติคำขอยังคง snapshot เดิม';
const currentParameterFormAssetsDescription =
  'formDefaults.measurementPoints[0].documentsAndImages รวมเอกสารอื่นของจุดปัจจุบันกับรูปหน้าโรงงานและโลโก้จากข้อมูลโรงงานปัจจุบัน โดยแทนที่รายการ title ภาพถ่ายหน้าโรงงานหรือป้ายโรงงาน และ สัญลักษณ์ของโรงงานหรือโลโก้บริษัท ด้วยไฟล์ปัจจุบันเท่านั้น; ปรับ title ของรูปโรงงานใน response เป็นสองชื่อดังกล่าวตามประเภท แม้ต้นทางใช้ชื่ออื่น โดยคง metadata อื่นทั้งหมด. ไม่คืนไฟล์เก่าจากจุดหรือ snapshot เมื่อรูปโรงงานถูกล้างเป็น null หรือ []; ไม่ซ้ำไฟล์โรงงาน title/URL เดียวกัน และคืน [] เมื่อไม่มีเอกสารหรือรูป';
const currentParameterFormDescription =
  'details ใช้กติกาเดียวกับ GET /poms-factories/{factoryId}/form?formType=MEASUREMENT_POINTS: eligibleParameters จากรายละเอียดจุดปัจจุบัน; connectedParameters และ requestedParameters จาก active cems_wpms_connected_measurement_points.parameters_json แม้ยังไม่มี device channel; pendingParameters = eligibleParameters - connectedParameters โดย normalize Unicode/ตัวพิมพ์/ช่องว่างในการเปรียบเทียบและคง label พร้อมหน่วยใน response. ไม่ลบ exemptedParameters ออกจาก pendingParameters เพิ่มเติม และไม่ใช้สถานะเก่าจาก request snapshot. ' +
  currentParameterFormAssetsDescription;
const connectionProfileWriteDescription =
  'การเชื่อมต่อครั้งแรกปรับเฉพาะข้อมูลทั่วไปที่อนุญาต โดย canonical mode ตรวจ source revision ที่ backend เก็บเมื่อยื่น/ส่งกลับก่อนบันทึก; ถ้า revision หายหรือเปลี่ยนและคำขอมีข้อมูลทั่วไป ให้ส่งคำขอกลับมาใหม่. เมื่อมีจุดเชื่อมต่ออยู่แล้วใช้ข้อมูลโรงงานปัจจุบัน รวม null โดยไม่นำ snapshot เก่ามาเขียนทับ. Backend เก็บ revision ภายใน ผู้เรียกไม่ต้องส่ง field เพิ่ม';
const addParameterEligibilityDescription =
  'เมื่อ ADD_PARAMETER เป็น CONNECTED ให้คง details.eligibleParameters ของจุด POMS ปัจจุบันเมื่อคำขอไม่ส่งฟิลด์นี้ รวมกรณีละ details หรือส่ง details: null หากส่ง eligibleParameters ให้ใช้ค่าที่ส่ง โดย [] ล้างรายการที่เข้าข่าย';
const measurementCleanupDescription =
  'ก่อนยืนยัน CONNECTED ของ NEW_CONNECTION หรือ ADD_MEASUREMENT_POINT ล้างค่าทดสอบเฉพาะรหัสจุดใหม่ในตาราง <stationId>_data_real, _data_1m, _data_5m, _data_60m, _data_1day, _data_test; ข้ามตารางที่ไม่มี. การล้างทั้งตารางนี้ไม่ใช้กับ ADD_PARAMETER หรือรหัสที่เคยมี connected point แม้เลิกใช้งานแล้ว รวมชื่อจุด legacy ที่ใช้แทนรหัส และไม่ย้อนล้างจุดเดิม. เลือกตารางจาก pointCode และล้างทุกแถวในตารางของจุดใหม่ รวมถึงแถวที่ station_id ระบุรหัสจุดอื่น โดยไม่ตามไปล้างตารางของรหัสนั้น หากขาดคอลัมน์ station_id หรือมีค่า null หรือว่างหลังตัดช่องว่างหัวท้าย ให้หยุดทั้งคำขอโดยไม่ลบข้อมูลหรือบันทึกผลการล้าง และตอบ 503 MEASUREMENT_CLEANUP_FAILED. ล้างแถวที่มีอยู่เมื่อจับล็อกตารางครบ เก็บค่าที่เข้ามาภายหลังรวมข้อมูลย้อนหลัง โดยไม่ใช้ verifiedAt หรือเวลาจากเครื่องเป็นเกณฑ์. เก็บประวัติการล้างและป้องกันล้างซ้ำแม้การยืนยันสถานะภายหลังล้มเหลว; ล้างไม่สำเร็จตอบ 503 MEASUREMENT_CLEANUP_FAILED และยังไม่เชื่อมต่อสำเร็จ';
const addedParameterCleanupDescription =
  'สำหรับ ADD_PARAMETER ล้างเฉพาะพารามิเตอร์ที่เพิ่มใหม่เมื่อ verify-connection จาก CONNECTION_CONFIRMED เป็น CONNECTED เท่านั้น ไม่ล้างตอนอนุมัติแบบผ่าน review/status. เทียบพารามิเตอร์กับ current connected point ด้วยชื่อพร้อมหน่วย รวม alias Flow Rate/Flow แล้วตั้งเฉพาะ *_value และ *_status เป็น null ใน real, 1m, 5m, 60m, 1day และ test ที่มีอยู่ โดยเก็บ *_units วันเวลา พารามิเตอร์อื่น และทุกแถวไว้ ห้ามลบแถวหรือทั้งตาราง. ล้างทุก family ที่ยืนยันว่าตรงพารามิเตอร์และหน่วย รวมทั้ง co2_ppm และ co2 generic ที่มีหน่วย ppm โดยคง co2_percent/%; รักษา underscore ของ PM2.5 เช่น pm2_5. ก่อนล้างค่า ตรวจ station_id ทุกแถวในตารางที่ต้องล้างกับ pointCode ของจุดเดิม โดยตัดช่องว่างหัวท้ายและไม่แยกตัวพิมพ์เล็กใหญ่ หากขาดคอลัมน์ รหัสว่าง เป็น null หรือมีรหัสต่างจุดปะปน ให้หยุดทั้งคำขอก่อนอัปเดตและตอบ 503 MEASUREMENT_CLEANUP_FAILED. เมื่อหาหน่วย ให้ข้ามแถวที่ทั้ง *_value, *_status และ *_units เป็น null หรือข้อความว่างความยาวศูนย์ เช่น แถวเก่าก่อนเพิ่ม O2 (%). ถ้ามีค่ารวมถึง 0 หรือมีสถานะ แต่ไม่มีหน่วยในคอลัมน์ที่ใช้ร่วมกัน ให้หยุดด้วย 503 ยกเว้น pH ที่ไร้มิติ. หาก metadata, baseline หรือคอลัมน์กำกวม หรือ parameters_json ผิดรูปแบบให้หยุด. ตรวจผลทุก family ก่อนบันทึก receipt โดยคง identity hash เดิมและไม่ล้างซ้ำเมื่อลองใหม่ ข้อมูลที่เข้าหลังการล้างคงอยู่; ไม่ลบ receipt เก่าหรือย้อนล้างคำขอ CONNECTED อัตโนมัติ. ล้างหรือยืนยันผลไม่ได้ตอบ 503 MEASUREMENT_CLEANUP_FAILED และยังไม่ยืนยัน CONNECTED';
const measurementCleanupFailureResponse: OpenApiObject = {
  description:
    'ล้างค่าทดสอบหรือยืนยันผลการล้างไม่ได้: คำขอเดิมคงสถานะก่อนหน้า; direct CONNECT ไม่สร้างจุดสำเร็จ. error.details.retryable=true ให้โหลดสถานะล่าสุดก่อนลองใหม่. หากการล้าง commit แล้วแต่การบันทึกสถานะล้มเหลว ผลการล้างยังอยู่และ retry จะไม่ล้างซ้ำ',
  content: {
    'application/json': {
      schema: {
        allOf: [
          schemaRef('ErrorEnvelope'),
          {
            type: 'object',
            properties: {
              success: { type: 'boolean', enum: [false] },
              error: {
                type: 'object',
                required: ['code', 'message', 'details'],
                properties: {
                  code: { type: 'string', enum: ['MEASUREMENT_CLEANUP_FAILED'] },
                  message: { type: 'string' },
                  details: {
                    type: 'object',
                    required: ['retryable'],
                    properties: { retryable: { type: 'boolean', enum: [true] } },
                  },
                },
              },
            },
          },
        ],
      },
      example: {
        success: false,
        error: {
          code: 'MEASUREMENT_CLEANUP_FAILED',
          message: 'Unable to clear test measurements; connection was not completed',
          details: { retryable: true },
        },
      },
    },
  },
};
const parameterMeasurementCleanupFailureResponse: OpenApiObject = {
  ...measurementCleanupFailureResponse,
  content: {
    'application/json': {
      ...(measurementCleanupFailureResponse.content as Record<string, OpenApiObject>)[
        'application/json'
      ],
      example: {
        success: false,
        error: {
          code: 'MEASUREMENT_CLEANUP_FAILED',
          message: 'Unable to clear added parameter measurements; connection was not completed',
          details: { retryable: true },
        },
      },
    },
  },
};
const connectionProfileConflictResponse: OpenApiObject = {
  description:
    '409 CONFLICT: legacy สำเนาข้อมูลโรงงานปัจจุบันขัดกัน ใช้ error.details.reason = FACTORY_PROFILE_CONFLICT; canonical การเชื่อมต่อครั้งแรกมีข้อมูลทั่วไปแต่ source revision หายหรือเก่า ใช้ error.details.reason = FACTORY_PROFILE_CHANGED ให้ reload และ resubmit. canonical profile ยังไม่พร้อม หรือ eligible factory ไม่ active ก็ตอบ CONFLICT; ไม่มี partial update',
  content: { 'application/json': { schema: schemaRef('ErrorEnvelope') } },
};
const addParameterOwnershipDescription =
  'สำหรับ ADD_PARAMETER รหัสต้องอ้าง active connected point เพียงรายการเดียวที่มี eligible_factory_id เดียวกับโรงงานของคำขอและ systemType ตรงกัน. เทียบรหัสโดย trim และไม่แยกตัวพิมพ์; ตอนสร้าง/ส่งแบบแก้ไขและบันทึกจุดปัจจุบันใช้ pointCode ตามค่าที่เก็บในจุดต้นทาง. จุดต้นทางต้องมี stable eligible_factory_id; ไม่ใช้ชื่อหรือเลขทะเบียนเดาเจ้าของจุด. การตรวจโรงงานของคำขอยังใช้กฎ active eligible factory และ error เดิมก่อนตรวจเจ้าของจุด. source request/measurement point IDs ต่างกันได้เมื่อเป็นจุดของโรงงานและระบบเดียวกัน. ตรวจตอนสร้าง ส่งแบบแก้ไข อนุมัติ ยืนยัน และก่อนเชื่อมต่อจริงซ้ำใน transaction. เมื่อไม่พบจุด active ที่ระบุได้แน่นอน เจ้าของไม่ตรง ระบบไม่ตรง หรือจุดต้นทางไม่มี stable owner ตอบ 409 CONFLICT พร้อม error.details.reason = ADD_PARAMETER_POINT_OWNERSHIP_INVALID และ path = measurementPoints.i.pointCode โดยไม่เปิดเผยโรงงานหรือจุดของผู้อื่นและไม่บันทึกบางส่วน. โหลดรายการจุดของโรงงานและระบบที่เลือกใหม่ก่อนส่งอีกครั้ง';
const addParameterOwnershipConflictExample: OpenApiObject = {
  summary: 'จุดเดิมไม่ใช่ active point ของโรงงานและระบบที่ระบุ',
  value: {
    success: false,
    error: {
      code: 'CONFLICT',
      message:
        'Add parameter point must reference an active point owned by this factory and system',
      details: {
        path: 'measurementPoints.0.pointCode',
        reason: 'ADD_PARAMETER_POINT_OWNERSHIP_INVALID',
      },
    },
  },
};
const addParameterOwnershipConflictResponse: OpenApiObject = {
  description:
    'ข้อมูลขัดแย้ง เช่น pointCode ซ้ำ หรือสถานะไม่รองรับ action. ' +
    addParameterOwnershipDescription,
  content: {
    'application/json': {
      schema: schemaRef('ErrorEnvelope'),
      examples: { addParameterPointOwnershipInvalid: addParameterOwnershipConflictExample },
    },
  },
};
const connectionProfileAndParameterConflictResponse: OpenApiObject = {
  ...addParameterOwnershipConflictResponse,
  description: `${connectionProfileConflictResponse.description} ${addParameterOwnershipDescription}`,
};
const requestApprovalAccessDescription =
  'Backend API: effective cems_wpms_requests:approve ใช้เฉพาะเมนูขอเชื่อมต่อและ scope ที่ได้รับ ไม่จำกัด role หรือ userType; ยังตรวจสถานะ workflow เดิมและตรวจ approve scope/assignment ซ้ำภายใต้ transaction lock ของคำขอก่อนเปลี่ยนสถานะ จองรหัสจุด หรือเขียนผลข้างเคียง. OWN_FACTORY ตรวจ assignment ปัจจุบันผ่าน user_factory_access หรือ user_juristics ที่ยังไม่ revoked และ supporting factory ยัง active; direct factory assignment ไม่ขยายไปโรงงานอื่นในนิติบุคคลเดียวกัน และ createdBy อย่างเดียวไม่ให้สิทธิ์อนุมัติ. saved OWN_FACTORY ไม่ถูกจำกัดซ้ำด้วยภาคโปรไฟล์เดิม. ไม่มี approve ตอบ 403; ไม่พบคำขอหรืออยู่นอก scope/assignment ตอบ 404. Mutation นี้ตรวจ approve; การอ่านเมนูยังใช้ view แยกกัน และไม่เติม view อัตโนมัติ';

const requestEditAccessDescription =
  'Permission: cems_wpms_requests:edit ตาม scope และ regionalAccess. OWN_FACTORY ใช้ assignment ผ่าน user_juristics หรือ user_factory_access; ผู้ทำรายการไม่ต้องตรงกับ createdBy และผู้สร้างเดิมก็ต้องผ่าน scope. เก็บ createdBy เดิมและบันทึกผู้ทำรายการจริง. ';
const resubmitPointReplacementDescription =
  'เมื่อส่งแบบแก้ไข จุด active ที่มีรหัสและยังอยู่ในฟอร์มคง ID เดิม, pointCode เดิม, assignment metadata และเจ้าของการจองเดิม; แก้เฉพาะรายละเอียดจุด. จับคู่ด้วย pointCode เดิมโดย trim และไม่แยกตัวพิมพ์ หรือชื่อเดิมเมื่อไม่ส่งรหัส; หากคำขอและ payload มีจุดเดียวสามารถเปลี่ยนชื่อโดยไม่ส่งรหัสได้. ไม่จับคู่ตามลำดับ array. เมื่อส่งรหัสเดิมเพื่อระบุแต่ละจุด สามารถสลับหรือวนชื่อ pointName ระหว่างจุดได้หากชื่อสุดท้ายไม่ซ้ำกัน โดยบันทึกทั้งชุดใน transaction เดียว. เมื่อคำขอมีจุดที่ได้รับรหัสแล้ว รหัสที่ส่งต้องเป็นรหัสเดิมของจุดในคำขอเท่านั้น; รหัสอื่นหรืออ้างจุดเดิมซ้ำตอบ 400 BAD_REQUEST พร้อม reason POINT_CODE_READ_ONLY และ path measurementPoints.i.pointCode. หากหลายจุดจับคู่ไม่ได้และยังมีจุดเดิมที่มีรหัสเหลืออยู่ ตอบ POINT_CODE_IDENTITY_REQUIRED ที่ path measurementPoints ให้ส่งรหัสเดิมเพื่อระบุจุด. หากทะเบียนของจุดที่จะเก็บหายหรือเจ้าของ/assignment mode ไม่ตรง ตอบ 409 CONFLICT พร้อม reason POINT_CODE_RESERVATION_MISMATCH, path measurementPoints.i.pointCode, requestId, measurementPointId และ pointCode. จุดใหม่ต้องไม่กำหนดรหัสเอง; คำขอที่ยังไม่มีจุดได้รับรหัสจะล้าง client pointCode ตามเดิม. จุดที่มีรหัสซึ่งตัดออกจริงหรือแถว soft-delete เก่าจะถูกลบถาวรและคืนการจองหลังตรวจการอ้างอิง; จุดเดิมที่มีรหัสและยังอยู่ไม่ถูกลบหรือคืนรหัส. snapshot ของจุดที่ยังไม่มีรหัสยังถูกลบแล้วสร้างใหม่และได้รับ ID ใหม่ตาม flow เดิม แม้ยังอยู่ในฟอร์ม. ไม่เก็บแถวจุดที่ลบเป็นประวัติ แต่ยังเก็บตัวคำขอและ statusHistory. ADD_PARAMETER ยังคงแทนที่ snapshot ในคำขอและได้รับ ID ใหม่ แต่คง pointCode เดิมและไม่คืนการจองของจุดต้นทาง. จุดที่สร้างใหม่มี ID ใหม่ ให้ใช้ response ล่าสุดในการอนุมัติและส่ง pointCodeAssignments เฉพาะจุดที่ยังไม่มีรหัส; จุดที่มีรหัสแล้วไม่ต้องกำหนดซ้ำ. หากจุดเดิมในคำขอมีข้อมูลเชื่อมต่ออ้างอิงอยู่ รวมรายการที่เลิกใช้งานแล้วและจุดที่ต้องการเก็บไว้ ตอบ REQUEST_POINTS_ALREADY_CONNECTED; หากรหัสที่จะคืนยังมีผู้ใช้อื่นหรือคืนอย่างปลอดภัยไม่ได้ ตอบ POINT_CODE_RELEASE_BLOCKED. สองเหตุผลหลังเป็น 409 CONFLICT และมี details.path = measurementPoints และ requestId; POINT_CODE_RELEASE_BLOCKED อาจมี pointCode. ไม่มี partial update';
const currentDeviceConfigDescription =
  'อ่านพารามิเตอร์จาก active connected point หลังตรวจสิทธิ์; คง mapping เดิมที่ยังอยู่, ซ่อนช่องที่ถอดออก, เพิ่ม mapping ว่างสำหรับพารามิเตอร์ใหม่. rawConfigs แสดงเฉพาะค่าที่บันทึกจริง. แบบคำขอทั่วไปอ่าน snapshot ของคำขอ ส่วน ADD_PARAMETER ระหว่าง WAITING_CONNECTION รวมการตั้งค่าเดิมของจุดด้วย. ' +
  deviceConfigFormNormalizationDescription;

const nullableRef = (name: string): OpenApiObject => ({
  allOf: [schemaRef(name)],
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
const successResponse = (
  description: string,
  schema: OpenApiObject = schemaRef('SuccessEnvelope'),
  examples?: OpenApiObject,
) => ({
  description,
  content: {
    'application/json': {
      schema,
      ...(examples ? { examples } : {}),
    },
  },
});
const standardErrorResponses: OpenApiObject = {
  '400': { $ref: '#/components/responses/BadRequest' },
  '401': { $ref: '#/components/responses/Unauthorized' },
  '403': { $ref: '#/components/responses/Forbidden' },
  '404': { $ref: '#/components/responses/NotFound' },
};
function securedOperation(options: OperationOptions): OpenApiObject {
  const successStatus = options.successStatus ?? '200';
  return {
    tags: [options.tag],
    summary: options.summary,
    operationId: options.operationId,
    ...(options.description ? { description: options.description } : {}),
    ...(options.parameters ? { parameters: options.parameters } : {}),
    ...(options.requestBody ? { requestBody: options.requestBody } : {}),
    ...(options.deprecated ? { deprecated: true } : {}),
    ...(options.focus ? { 'x-focus-endpoint': true } : {}),
    security: [{ bearerAuth: [] }],
    responses: {
      [successStatus]: successResponse(
        options.successDescription ?? 'สำเร็จ',
        options.successSchema,
        options.successExamples,
      ),
      ...standardErrorResponses,
      ...(options.extraResponses ?? {}),
    },
  };
}
const stringQuery = (
  name: string,
  description: string,
  required = false,
  maxLength?: number,
): OpenApiObject => ({
  name,
  in: 'query',
  required,
  description,
  schema: {
    type: 'string',
    minLength: required ? 1 : undefined,
    ...(maxLength ? { maxLength } : {}),
  },
});
const enumSchema = (
  values: readonly string[],
  labels?: EnumLabelMap,
  descriptions?: EnumLabelMap,
  extraSchema: OpenApiObject = {},
): OpenApiObject => ({
  type: 'string',
  enum: [...values],
  ...(labels
    ? { 'x-enum-labels': Object.fromEntries(values.map((value) => [value, labels[value]])) }
    : {}),
  ...(descriptions
    ? {
        'x-enum-descriptions': Object.fromEntries(
          values.map((value) => [value, descriptions[value]]),
        ),
      }
    : {}),
  ...extraSchema,
});
const enumQuery = (
  name: string,
  values: string[],
  description: string,
  required = false,
  defaultValue?: string,
  labels?: EnumLabelMap,
  descriptions?: EnumLabelMap,
): OpenApiObject => ({
  name,
  in: 'query',
  required,
  description,
  schema: enumSchema(values, labels, descriptions, defaultValue ? { default: defaultValue } : {}),
});

const submissionSourceLabels: EnumLabelMap = {
  OPERATOR_FORM: 'แบบฟอร์มจากผู้ประกอบการ',
  OFFICER_DIRECT_API: 'เจ้าหน้าที่เพิ่มจุดตรวจวัดโดยตรง',
};

const systemTypeLabels: EnumLabelMap = {
  CEMS: 'CEMS ระบบตรวจวัดอากาศเสีย',
  WPMS: 'WPMS ระบบตรวจวัดน้ำเสีย',
};

const measurementPointTypeLabels: EnumLabelMap = {
  STACK: 'ปล่องระบายอากาศ',
  WASTEWATER: 'จุดระบายน้ำทิ้ง',
  OTHER: 'อื่นๆ',
};

const monitoringPointStatusLabels: EnumLabelMap = Object.fromEntries(
  MONITORING_POINT_STATUSES.map((status) => [status, status]),
);

const monitoringPointStatusSchema = (description: string): OpenApiObject => ({
  ...enumSchema(MONITORING_POINT_STATUSES, monitoringPointStatusLabels),
  nullable: true,
  description,
});

const reviewDecisionLabels: EnumLabelMap = {
  REJECT: 'ไม่อนุมัติ',
  APPROVE_DESIGN: 'อนุมัติแบบ',
  REQUEST_REVISION: 'แจ้งแก้ไขแบบ',
};

const statusActionLabels: EnumLabelMap = {
  REJECT: 'ไม่อนุมัติ',
  APPROVE_FORM: 'อนุมัติคำขอ',
  REQUEST_REVISION: 'ส่งกลับให้แก้ไข',
  RETURN_TO_WAITING_CONNECTION: 'ย้อนกลับไปรอเชื่อมต่อ',
};

const pointCodeAssignmentModeLabels: EnumLabelMap = {
  AUTO: 'ให้ระบบออกรหัสอัตโนมัติ',
  MANUAL_LEGACY: 'ใช้รหัส legacy ที่เจ้าหน้าที่กำหนด',
  OFFICER_DIRECT: 'รหัสจากการเชื่อมต่อโดยเจ้าหน้าที่โดยตรง',
  LEGACY_IMPORTED: 'รหัส legacy ที่มาจากข้อมูลเดิม',
};

const confirmActionLabels: EnumLabelMap = {
  SAVE: 'บันทึกแบบยังไม่ยืนยัน',
  CONFIRM: 'ยืนยันการเชื่อมต่อ',
};

const requestStatusDescriptions: EnumLabelMap = {
  PENDING_DESIGN_REVIEW: 'เจ้าหน้าที่กำลังตรวจสอบข้อมูลและแบบคำขอ',
  WAITING_CONNECTION: 'แบบผ่านแล้วและรอโรงงานตั้งค่าอุปกรณ์เพื่อเชื่อมต่อ',
  WAITING_FACTORY_REVISION: 'เจ้าหน้าที่ส่งกลับให้โรงงานแก้ไขข้อมูลหรือเอกสาร',
  REVISED_PENDING_DESIGN_REVIEW: 'โรงงานแก้ไขแล้วและรอเจ้าหน้าที่ตรวจแบบอีกครั้ง',
  CONNECTION_CONFIRMED: 'โรงงานยืนยันการตั้งค่าแล้วและรอเจ้าหน้าที่ตรวจยืนยันการเชื่อมต่อ',
  CONNECTED: 'เชื่อมต่อสำเร็จและใช้งานในระบบแล้ว',
  CANCELED: 'คำขอถูกยกเลิกและไม่เดิน workflow ต่อ',
  REJECTED:
    'คำขอไม่อนุมัติ เป็นสถานะสิ้นสุด; ผู้มีสิทธิ์ approve ปฏิเสธได้จากทุกสถานะโดยไม่บังคับเหตุผล',
};

const requestTypeDescriptions: EnumLabelMap = {
  NEW_CONNECTION: 'ใช้เมื่อยื่นคำขอเชื่อมต่อโรงงานหรือระบบใหม่',
  ADD_MEASUREMENT_POINT: 'ใช้เมื่อขอเพิ่มจุดตรวจวัดในโรงงานที่มีอยู่แล้ว',
  ADD_PARAMETER: 'ใช้เมื่อขอเพิ่มพารามิเตอร์ในจุดตรวจวัดเดิม',
};

const connectionRequestStatusFilterDescription =
  'กรองสถานะคำขอ เช่น รอพิจารณาแบบ (PENDING_DESIGN_REVIEW), รอโรงงานตั้งค่าอุปกรณ์ (WAITING_CONNECTION), รอโรงงานแก้ไข (WAITING_FACTORY_REVISION), รอเชื่อมต่อ (CONNECTION_CONFIRMED), เชื่อมต่อแล้ว (CONNECTED)';

const connectionRequestTypeFilterDescription =
  'กรองประเภทคำขอ เช่น ขอเชื่อมต่อใหม่ (NEW_CONNECTION), เพิ่มจุดตรวจวัด (ADD_MEASUREMENT_POINT), เพิ่มพารามิเตอร์ (ADD_PARAMETER)';
const idPathParameter = {
  name: 'id',
  in: 'path',
  required: true,
  description: 'รหัสคำขอ ต้องเป็นจำนวนเต็มบวก',
  schema: { type: 'integer', minimum: 1 },
  example: 101,
};
const configIdPathParameter = {
  name: 'configId',
  in: 'path',
  required: true,
  description: 'รหัส device config ต้องเป็นจำนวนเต็มบวก',
  schema: { type: 'integer', minimum: 1 },
  example: 12,
};
const factoryIdPathParameter = {
  name: 'factoryId',
  in: 'path',
  required: true,
  description: 'รหัสโรงงาน ความยาว 1-64 ตัวอักษร',
  schema: { type: 'string', minLength: 1, maxLength: 64 },
  example: 'F000123',
};
const stationIdPathParameter = {
  name: 'stationId',
  in: 'path',
  required: true,
  description: 'รหัสจุดตรวจวัด ความยาว 1-64 ตัวอักษร; หากมี / ให้ URL-encode เป็น %2F',
  schema: { type: 'string', minLength: 1, maxLength: 64 },
  example: 'S2001',
};
const annualStationIdPathParameter = {
  name: 'stationId',
  in: 'path',
  required: true,
  description: 'ส่วนหน้าของ annual point code เมื่อ proxy ถอด %2F ก่อนส่งต่อ',
  schema: {
    type: 'string',
    pattern: '^(?:CEMS|WEMS)-\\d{4,}$',
    maxLength: 59,
  },
  example: 'CEMS-0001',
};
const buddhistYearPathParameter = {
  name: 'buddhistYear',
  in: 'path',
  required: true,
  description: 'ปี พ.ศ. 4 หลัก ซึ่ง middleware จะประกอบกลับกับ stationId ด้วย /',
  schema: { type: 'string', pattern: '^\\d{4}$' },
  example: '2569',
};
const parameterValueStationIdQuery = {
  name: 'stationId',
  in: 'query',
  required: true,
  description:
    'รหัส legacy ที่ขึ้นต้นด้วยตัวอักษรและมีเฉพาะตัวอักษร/ตัวเลข/_ หรือ annual code รูปแบบ CEMS|WEMS-NNNN/BBBB; ยาวไม่เกิน 64',
  schema: {
    type: 'string',
    minLength: 1,
    maxLength: 64,
    pattern: '^(?:[A-Za-z][A-Za-z0-9_]*|(?:CEMS|WEMS)-\\d{4,}/\\d{4})$',
  },
  example: 'S2001',
};
const requestListParameters = [
  enumQuery(
    'status',
    [
      'PENDING_DESIGN_REVIEW',
      'WAITING_CONNECTION',
      'WAITING_FACTORY_REVISION',
      'REVISED_PENDING_DESIGN_REVIEW',
      'CONNECTION_CONFIRMED',
      'CONNECTED',
      'CANCELED',
      'REJECTED',
    ],
    connectionRequestStatusFilterDescription,
    false,
    undefined,
    CONNECTION_REQUEST_STATUS_LABELS,
    requestStatusDescriptions,
  ),
  enumQuery(
    'requestType',
    ['NEW_CONNECTION', 'ADD_MEASUREMENT_POINT', 'ADD_PARAMETER'],
    connectionRequestTypeFilterDescription,
    false,
    undefined,
    CONNECTION_REQUEST_TYPE_LABELS,
    requestTypeDescriptions,
  ),
  stringQuery('factoryId', 'กรองรหัสโรงงาน', false, 64),
  stringQuery('stationId', 'กรองรหัสจุดตรวจวัด', false, 64),
  stringQuery('regionName', 'กรองชื่อภูมิภาค', false, 128),
  stringQuery('provinceName', 'กรองชื่อจังหวัด', false, 128),
  stringQuery('districtName', 'กรองชื่ออำเภอ/เขต', false, 128),
  stringQuery('subdistrictName', 'กรองชื่อตำบล/แขวง', false, 128),
  stringQuery('industrialEstateName', 'กรองชื่อนิคมอุตสาหกรรม', false, 255),
  stringQuery('factoryMainTypeCode', 'กรองรหัสประเภทโรงงานหลัก', false, 128),
];
const connectedPointFilterParameters = [
  stringQuery('factoryId', 'กรองรหัสโรงงาน', false, 64),
  stringQuery('stationId', 'กรองรหัสจุดตรวจวัด', false, 64),
];
const connectedPointNameDescription =
  'pointName ใช้ชื่อ current/live จาก active cems_wpms_connected_measurement_points โดยจับคู่ source_measurement_point_id กับ id ของจุดในคำขอ หลังตรวจ data scope; ถ้าไม่พบจุดที่จับคู่ได้ให้ใช้ชื่อ snapshot เดิม ไม่แก้ประวัติคำขอหรือรหัสจุดตรวจวัด';
const operatorFactoryParameters = [
  enumQuery('systemType', ['CEMS', 'WPMS'], 'กรองระบบตรวจวัด', false, undefined, systemTypeLabels),
  {
    name: 'favoriteOnly',
    in: 'query',
    required: false,
    description: 'คืนเฉพาะโรงงานโปรด; รับ true/false, 1/0 หรือ yes/no; default false',
    schema: { type: 'boolean', default: false },
  },
];
const nullableString = (maxLength: number, description: string): OpenApiObject => ({
  type: 'string',
  maxLength,
  nullable: true,
  description,
});
const nullableNumber = (minimum: number, maximum: number, description: string): OpenApiObject => ({
  type: 'number',
  minimum,
  maximum,
  nullable: true,
  description,
});
const operatorFormProperties: Record<string, OpenApiObject> = {
  requestType: {
    ...enumSchema(
      ['NEW_CONNECTION', 'ADD_MEASUREMENT_POINT', 'ADD_PARAMETER'],
      CONNECTION_REQUEST_TYPE_LABELS,
      requestTypeDescriptions,
    ),
    description:
      'รับเฉพาะ create/resubmit แบบทั่วไป; dedicated add-point/add-parameter ปฏิเสธ field นี้',
  },
  factoryId: {
    type: 'string',
    minLength: 1,
    maxLength: 64,
    description:
      'Required, not null; ต้อง resolve เป็น active eligible factory. โรงงานจาก Fac60k ใช้ FID/เลขทะเบียนใหม่ เช่น 91120225825674 ไม่ใช้เลขทะเบียนเดิมสำหรับแสดงผลเป็น factoryId',
  },
  factoryName: {
    type: 'string',
    minLength: 1,
    maxLength: 500,
    description: 'Required, not null',
  },
  factoryRegistrationNo: {
    type: 'string',
    maxLength: 64,
    nullable: true,
    description:
      'Optional; เลขทะเบียนสำหรับแสดงผลหรือ alias สำหรับ resolve โรงงาน อาจเป็นเลขเดิมที่มีภาษาไทย; trim แล้วเมื่อไม่ส่ง/null/ค่าว่าง backend ใช้ factoryId. ไม่ใช่ค่าเดียวกับเลขทะเบียนใหม่เสมอไป',
  },
  industryMainOrder: nullableString(128, 'Optional'),
  industryMainOrderLabel: nullableString(500, 'Optional'),
  industrySubOrder: nullableString(128, 'Optional'),
  businessActivity: nullableString(4000, 'Optional'),
  eia: {
    type: 'string',
    enum: ['มี', 'ไม่มี', 'มี IEE', 'มี EIA', 'มี EHIA', 'อื่นๆ'],
    nullable: true,
    description: 'Optional; เมื่อเป็น อื่นๆ ต้องส่ง eiaOther',
  },
  eiaOther: nullableString(500, 'Required เมื่อ eia = อื่นๆ'),
  hasEia: {
    type: 'boolean',
    nullable: true,
    description: 'Optional; ถ้าส่งพร้อม eia ต้องตรงกับค่าที่ derive จาก eia',
  },
  projectName: nullableString(500, 'Optional'),
  address: nullableString(
    1000,
    `Optional. ${factoryAreaWriteDescription} ${factoryAreaReadDescription}`,
  ),
  regionCode: nullableString(64, 'Optional'),
  regionName: nullableString(128, 'Optional'),
  provinceCode: nullableString(32, 'Optional'),
  provinceName: nullableString(128, `Optional. ${factoryAreaNameCompletionDescription}`),
  districtCode: nullableString(32, 'Optional'),
  districtName: nullableString(
    128,
    `Optional; ช่องชื่อไม่เก็บรหัสตัวเลข. ${factoryAreaWriteDescription} ${factoryAreaReadDescription}`,
  ),
  subdistrictCode: nullableString(32, 'Optional'),
  subdistrictName: nullableString(
    128,
    `Optional; ช่องชื่อไม่เก็บรหัสตัวเลข. ${factoryAreaWriteDescription} ${factoryAreaReadDescription}`,
  ),
  industrialEstateCode: nullableString(32, 'Optional'),
  industrialEstateName: nullableString(255, 'Optional'),
  latitude: nullableNumber(-90, 90, 'Optional'),
  longitude: nullableNumber(-180, 180, 'Optional'),
  systemType: {
    ...enumSchema(['CEMS', 'WPMS'], systemTypeLabels),
    description: 'Required, not null',
  },
  type: {
    ...enumSchema(['CEMS', 'WPMS'], systemTypeLabels),
    description: 'Legacy frontend alias; client ใหม่ไม่ควรส่ง',
  },
  contactName: {
    type: 'string',
    maxLength: 255,
    description: 'Required พร้อม contactPhone เมื่อไม่ส่ง contactPersons',
  },
  contactPhone: {
    type: 'string',
    maxLength: 64,
    description: 'Required พร้อม contactName เมื่อไม่ส่ง contactPersons',
  },
  contactEmail: {
    type: 'string',
    format: 'email',
    maxLength: 255,
    nullable: true,
  },
  contactPersons: {
    type: 'array',
    minItems: 1,
    maxItems: 20,
    items: schemaRef('ContactPerson'),
    description: 'Required เมื่อไม่ส่งคู่ contactName/contactPhone',
  },
  notificationEmails: {
    type: 'array',
    maxItems: 20,
    items: { type: 'string', format: 'email', maxLength: 255 },
    description: 'Optional; backend dedupe และ default จาก contactEmail',
  },
  officerNotificationEmails: {
    type: 'array',
    maxItems: 20,
    items: { type: 'string', format: 'email', maxLength: 255 },
  },
  informationProviderName: nullableString(255, 'Optional'),
  informationProviderPosition: nullableString(255, 'Optional'),
  measurementPoints: {
    type: 'array',
    minItems: 1,
    maxItems: 100,
    items: schemaRef('MeasurementPoint'),
  },
  remarks: nullableString(1000, 'Optional'),
};
const dedicatedOperatorFormProperties: Record<string, OpenApiObject> = {
  ...operatorFormProperties,
};
delete dedicatedOperatorFormProperties.requestType;
const connectionRequestFormProperties: Record<string, OpenApiObject> = {
  ...operatorFormProperties,
};
const expectedUpdatedAtProperty: OpenApiObject = {
  type: 'string',
  format: 'date-time',
  description:
    'ส่งค่าจาก GET /cems-wpms-requests/{id}/form กลับโดยไม่เปลี่ยน หากข้อมูลเปลี่ยนแล้วตอบ 409 CONFLICT (REQUEST_CHANGED); optional เพื่อรองรับ client เดิม',
};
delete connectionRequestFormProperties.type;
const previousRequestFoundExample = {
  success: true,
  data: {
    hasPreviousRequest: true,
    sourceRequestId: 17,
    message: 'พบข้อมูลจากคำขอก่อนหน้า',
    formData: {
      ...Object.fromEntries(PREVIOUS_REQUEST_GENERAL_FIELDS.map((field) => [field, null])),
      factoryId: 'factory-001',
      factoryName: 'บริษัท ตัวอย่าง จำกัด',
      factoryRegistrationNo: '3-106-33/50สบ',
      address: '99 หมู่ 1',
      factoryFrontPhotos: [
        {
          title: CONNECTION_REQUEST_DOCUMENT_TITLE.FACTORY_FRONT_PHOTO,
          fileUrl: 'https://example.com/uploads/front.jpg',
        },
      ],
      factoryLogo: {
        title: CONNECTION_REQUEST_DOCUMENT_TITLE.FACTORY_LOGO,
        fileUrl: 'https://example.com/uploads/logo.png',
      },
      contactName: 'สมชาย ใจดี',
      contactPhone: '0812345678',
      contactEmail: null,
      contactPersons: [],
      notificationEmails: ['factory@example.com'],
    },
  },
};
const previousRequestEmptyExample = {
  success: true,
  data: {
    hasPreviousRequest: false,
    sourceRequestId: null,
    formData: null,
    message: 'ไม่พบคำขอก่อนหน้าของโรงงานนี้',
  },
};
const addPointExample = {
  factoryId: 'F000123',
  factoryName: 'โรงงานตัวอย่าง',
  factoryRegistrationNo: 'น.60-1/2560',
  systemType: 'CEMS',
  contactPersons: [
    {
      name: 'สมชาย ใจดี',
      phone: '0812345678',
      email: 'ops@example.com',
      position: 'ผู้ประสานงาน',
    },
  ],
  measurementPoints: [
    {
      pointName: 'ปล่องระบาย A',
      pointType: 'STACK',
      details: {
        monitoringPointKind: 'CEMS',
        stackShape: 'วงกลม',
        stackDiameter: 1.2,
        hasTreatmentSystem: 'มี',
        treatmentSystem: 'ระบบดักจับฝุ่น',
        connectionDevice: 'POMS Box (กรอ.)',
      },
      documentsAndImages: [
        {
          title: 'ภาพถ่ายปล่อง',
          fileUrl: 'https://example.com/uploads/stack-a.jpg',
          fileName: 'stack-a.jpg',
          fileType: 'image/jpeg',
          fileSize: 2048,
        },
      ],
      measurementInstruments: {
        converterBrand: 'Converter Brand',
        converterModel: 'CV-100',
        parameters: [{ parameter: 'NOx (ppm)', technique: 'NDIR' }],
      },
    },
  ],
  remarks: 'ขอเพิ่มจุดตรวจวัดปล่องใหม่',
};
const officerAddPointExample = {
  ...addPointExample,
  submissionAction: 'REQUEST_FACTORY_REVISION',
  revisionReason: 'กรุณาตรวจสอบและแก้ไขรายละเอียดจุดตรวจวัด',
  officerNote: 'ตรวจสอบแบบฟอร์มโดยเจ้าหน้าที่แล้ว',
};
const wholeStackExtensionExample = {
  ...addPointExample,
  measurementPoints: [
    {
      ...addPointExample.measurementPoints[0],
      monitoringPointStatus: 'อยู่ระหว่างขยายเวลา',
      details: {
        ...addPointExample.measurementPoints[0].details,
        requestedParameters: [],
      },
      measurementInstruments: { converterBrand: null, converterModel: null, parameters: [] },
    },
  ],
};
const resubmitEmptyPointExample = {
  ...wholeStackExtensionExample,
  measurementPoints: [
    {
      ...wholeStackExtensionExample.measurementPoints[0],
      monitoringPointStatus: 'ได้รับการยกเว้นทั้งหมด',
      parameters: [],
      details: {
        ...wholeStackExtensionExample.measurementPoints[0].details,
        stackLatitude: 13.643351,
        stackLongitude: 100.584545,
      },
    },
  ],
  remarks: 'แก้ไขพิกัดตามเจ้าหน้าที่แจ้ง',
};
const noDeviceSetupApprovalExamples = {
  wholeStackExtension: {
    summary: 'หลังอนุมัติขยายระยะเวลาทั้งปล่อง (แสดง field สำคัญ)',
    value: {
      success: true,
      data: {
        id: 101,
        requestType: 'ADD_MEASUREMENT_POINT',
        status: 'CONNECTED',
        connectionDueAt: null,
        confirmedAt: null,
        verifiedAt: '2026-10-28T03:00:00.000Z',
        measurementPoints: [
          {
            id: 201,
            pointName: 'ปล่องระบาย A',
            pointCode: 'S2001',
            monitoringPointStatus: 'อยู่ระหว่างขยายเวลา',
            parameters: [],
            details: { requestedParameters: [] },
            measurementInstruments: { parameters: [] },
          },
        ],
      },
    },
  },
};
const addParameterExample = {
  factoryId: 'F000123',
  factoryName: 'โรงงานตัวอย่าง',
  factoryRegistrationNo: 'น.60-1/2560',
  systemType: 'CEMS',
  contactPersons: [
    {
      name: 'สมชาย ใจดี',
      phone: '0812345678',
      email: 'ops@example.com',
      position: 'ผู้ประสานงาน',
    },
  ],
  measurementPoints: [
    {
      pointName: 'ปล่องระบาย A',
      pointCode: 'S2001',
      pointType: 'STACK',
      details: {
        monitoringPointKind: 'CEMS',
        pendingParameters: ['CO (ppm)'],
        requestedParameters: ['CO (ppm)'],
        stackShape: 'วงกลม',
        stackDiameter: 1.2,
        hasTreatmentSystem: 'มี',
        treatmentSystem: 'ระบบดักจับฝุ่น',
        connectionDevice: 'POMS Box (กรอ.)',
      },
      documentsAndImages: [],
      measurementInstruments: {
        converterBrand: 'Converter Brand',
        converterModel: 'CV-100',
        parameters: [{ parameter: 'CO (ppm)', technique: 'NDIR' }],
      },
    },
  ],
};
const officerAddParameterExample = {
  ...addParameterExample,
  measurementPoints: [
    {
      pointName: 'ปล่องระบาย A',
      pointCode: 'S2001',
      pointType: 'STACK',
      parameters: ['CO (ppm)'],
    },
  ],
};
const officerPartialDetailsExample = {
  ...addParameterExample,
  measurementPoints: [
    {
      ...addParameterExample.measurementPoints[0],
      details: { requestedParameters: ['CO (ppm)'], stackShape: null, stackDiameter: null },
    },
  ],
};
const directConnectionExample = {
  factoryId: 'F000123',
  factoryRegistrationNo: null,
  systemType: 'CEMS',
  submissionAction: 'CONNECT',
  contactName: null,
  contactPhone: null,
  contactEmail: null,
  contactPersons: null,
  measurementPoints: [
    {
      pointName: null,
      pointCode: 'S1128',
      pointType: null,
      parameters: null,
      details: null,
      documentsAndImages: null,
      measurementInstruments: null,
    },
  ],
  remarks: null,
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
  channels: [{ dataType: 'CO (ppm)', addressId: 1, testMode: true }],
  statusManagement: null,
};
const dconConnectionExample = {
  stationId: 'S2001',
  deviceCode: 'DCON001',
  protocol: 'DCON_ASCII',
  settings: {
    comPort: 'COM3',
    slaveId: 7,
    baudRate: 9600,
    parity: 'NONE',
    stopBits: 1,
    dataBits: 8,
    quantity: 2,
    valueRange: { min: 0, max: 200 },
  },
  channels: [],
  statusManagement: { schedules: [] },
};
const annualDeviceConnectionExample = {
  ...deviceConnectionExample,
  stationId: 'CEMS-0001/2569',
  deviceCode: 'CEMS-0001/2569/01',
};
const protocolSettingsSchemas: Record<string, string> = {
  POMS_BOX: 'PomsBoxSettings',
  MODBUS_RTU: 'ModbusRtuSettings',
  DCON_ASCII: 'SerialConnectionSettings',
  SERIAL_ASCII: 'SerialConnectionSettings',
  MODBUS_TCP: 'ModbusTcpSettings',
  MSSQL: 'DatabaseConnectionSettings',
  MYSQL: 'DatabaseConnectionSettings',
};
const protocolExamples: Record<string, OpenApiObject> = {
  DCON_ASCII: dconConnectionExample,
  SERIAL_ASCII: { ...dconConnectionExample, deviceCode: 'S2001/01', protocol: 'SERIAL_ASCII' },
  MODBUS_RTU: {
    ...dconConnectionExample,
    deviceCode: 'S2001/01',
    protocol: 'MODBUS_RTU',
    settings: { ...dconConnectionExample.settings, readFunction: 'READ_INPUT' },
  },
  MODBUS_TCP: {
    stationId: 'S2001',
    deviceCode: 'S2001/01',
    protocol: 'MODBUS_TCP',
    settings: {
      hostIp: '192.0.2.1',
      slaveId: 1,
      port: 502,
      readFunction: 'READ_HOLDING',
      quantity: 4,
    },
    channels: [
      {
        dataType: 'CO (ppm)',
        valueFormat: '16bit',
        scaleMin: -1.5,
        scaleMax: 100,
        gain: 0.25,
        oxygenCorrection7Percent: true,
      },
    ],
  },
};
const deviceProtocolSettingsSchema = {
  oneOf: Object.entries(protocolSettingsSchemas).map(([protocol, settingsSchema]) => ({
    type: 'object',
    required: ['protocol'],
    properties: {
      protocol: { type: 'string', enum: [protocol] },
      settings: schemaRef(settingsSchema),
    },
    ...(protocolExamples[protocol] ? { example: protocolExamples[protocol] } : {}),
  })),
};
const statusHistoryNoteSchema: OpenApiObject = {
  type: 'string',
  nullable: true,
  maxLength: 10001,
  description:
    'หมายเหตุสำหรับแสดงผล: เหตุผลกับหมายเหตุที่เหมือนกันหลัง trim บันทึกครั้งเดียว; ข้อความต่างกันคั่นด้วย newline และไม่มีข้อความคืน null. เมื่อส่งฟอร์มซ้ำใช้ โรงงานแก้ไขข้อมูลและส่งแบบฟอร์มอีกครั้ง. ประวัติเก่า WAITING_FACTORY_REVISION ที่เป็นข้อความสองบล็อกเหมือนกันทุกบรรทัดแสดงบล็อกเดียว; REVISED_PENDING_DESIGN_REVIEW ที่ขึ้นต้น แก้ไขและส่งฟอร์มอีกครั้ง; fields: แสดงข้อความส่งฟอร์มซ้ำแบบใหม่ โดยเก็บข้อความเดิมในฐานข้อมูลไว้ ไม่เขียนทับหรือลบประวัติ',
};
const componentSchemas: Record<string, OpenApiObject> = {
  ErrorEnvelope: {
    type: 'object',
    additionalProperties: false,
    required: ['success', 'error'],
    properties: {
      success: { type: 'boolean', enum: [false] },
      error: {
        type: 'object',
        required: ['code', 'message'],
        properties: {
          code: {
            type: 'string',
            example: 'VALIDATION_ERROR',
          },
          message: { type: 'string', example: 'Validation failed' },
          issues: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                path: { type: 'array', items: {} },
                pathString: { type: 'string', example: 'measurementPoints.0.pointName' },
                message: { type: 'string' },
              },
            },
          },
        },
      },
    },
  },
  SuccessEnvelope: {
    type: 'object',
    additionalProperties: true,
    required: ['success', 'data'],
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: { nullable: true },
      meta: { type: 'object', additionalProperties: true },
    },
  },
  ConnectionFactoryGeneral: {
    type: 'object',
    additionalProperties: true,
    required: ['factoryId', 'factoryName', 'eligibleFactoryId'],
    description:
      'ข้อมูลทั่วไปตาม FactoryGeneralDTO; คง field และชนิดข้อมูลเดิม เพิ่ม eiaOther เป็น optional nullable field สำหรับ canonical mode',
    properties: {
      factoryId: {
        type: 'string',
        maxLength: 64,
        description: 'รหัสโรงงาน; สำหรับ Fac60k ใช้ FID/เลขทะเบียนใหม่',
        example: '91120225825674',
      },
      factoryName: { type: 'string', maxLength: 500 },
      eligibleFactoryId: { type: 'integer', minimum: 1, nullable: true },
      newRegistrationNo: {
        type: 'string',
        nullable: true,
        description: 'เลขทะเบียนใหม่; โรงงานจาก Fac60k ใช้ FID ไม่ใช้ DISPFACREG/FACREG',
        example: '91120225825674',
      },
      oldRegistrationNo: {
        type: 'string',
        nullable: true,
        description: 'เลขทะเบียนเดิมสำหรับแสดงผล; null เมื่อไม่มี',
        example: 'ข3-59-7/67ปจ',
      },
      address: nullableString(1000, 'ที่อยู่ปัจจุบัน'),
      provinceName: nullableString(128, 'จังหวัดปัจจุบัน'),
      industrialEstateName: nullableString(255, 'ชื่อนิคมปัจจุบัน'),
      eia: { type: 'string', enum: [...CONNECTION_REQUEST_EIA_ASSESSMENTS], nullable: true },
      eiaOther: nullableString(
        500,
        'Optional; canonical mode คืนรายละเอียดเมื่อ eia = อื่นๆ หรือ null; ไม่ใช่ field ใหม่ที่ต้องส่งใน request',
      ),
      hasEia: { type: 'boolean', nullable: true },
      projectName: nullableString(500, 'ชื่อโครงการปัจจุบัน'),
      latitude: { type: 'string', nullable: true },
      longitude: { type: 'string', nullable: true },
    },
  },
  ConnectionFactoryGeneralResponse: {
    type: 'object',
    required: ['success', 'data'],
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: schemaRef('ConnectionFactoryGeneral'),
    },
  },
  OperatorFactoryEligibilityRequest: {
    type: 'object',
    additionalProperties: false,
    required: ['id', 'status', 'statusLabel', 'submittedAt'],
    properties: {
      id: { type: 'integer', minimum: 1 },
      status: { type: 'string', enum: ['PENDING_REVIEW'] },
      statusLabel: { type: 'string', enum: ['รอพิจารณา'] },
      submittedAt: { type: 'string', format: 'date-time' },
    },
  },
  OperatorFactoryTableRow: {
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
      'industrySubOrder',
      'businessActivity',
      'eia',
      'projectName',
      'address',
      'latitude',
      'longitude',
      'province',
      'officerNotificationEmails',
      'isEligible',
      'eligibilityStatus',
      'eligibilityRequest',
      'canRequestEligibility',
      'monitoringPointCount',
      'requestStatusCode',
      'status',
    ],
    properties: {
      id: { type: 'integer', minimum: 1, nullable: true },
      factoryId: {
        type: 'string',
        minLength: 1,
        maxLength: 64,
        description: 'รหัสโรงงานสำหรับ action และ scope; โรงงานจาก Fac60k ใช้ FID/เลขทะเบียนใหม่',
        example: '91120225825674',
      },
      factoryName: { type: 'string' },
      newRegistrationNo: {
        type: 'string',
        nullable: true,
        description: 'เลขทะเบียนใหม่/FID เมื่อเข้าข่าย; null เมื่อไม่เข้าข่าย',
        example: '91120225825674',
      },
      oldRegistrationNo: {
        type: 'string',
        nullable: true,
        description: 'เลขทะเบียนเดิมจาก DISPFACREG/FACREG เมื่อมี; null เมื่อไม่มีหรือไม่เข้าข่าย',
        example: 'ข3-59-7/67ปจ',
      },
      industryType: {
        type: 'string',
        nullable: true,
        description: 'คำอธิบายการประกอบกิจการจาก businessActivity; null เมื่อไม่มีข้อมูล',
      },
      industryMainOrder: {
        type: 'string',
        nullable: true,
        description: 'ลำดับหลักจากข้อมูลโรงงานเข้าข่าย; null เมื่อไม่มีข้อมูล',
      },
      industrySubOrder: {
        type: 'string',
        nullable: true,
        description: 'ลำดับย่อยจากข้อมูลโรงงานเข้าข่าย; null เมื่อไม่มีข้อมูล',
      },
      businessActivity: { type: 'string', nullable: true },
      eia: {
        type: 'string',
        enum: [...CONNECTION_REQUEST_EIA_ASSESSMENTS],
        nullable: true,
      },
      eiaOther: nullableString(
        500,
        'รายละเอียด EIA ที่บันทึกไว้; connection factory lists คืนให้โรงงานเข้าข่ายทั้งโหมดข้อมูลเดิมและ canonical; optional nullable',
      ),
      projectName: {
        type: 'string',
        nullable: true,
        description: 'ชื่อโครงการที่บันทึกไว้; null เมื่อไม่มีข้อมูล',
      },
      address: { type: 'string', nullable: true },
      latitude: { type: 'string', nullable: true },
      longitude: { type: 'string', nullable: true },
      province: { type: 'string', nullable: true },
      officerNotificationEmails: {
        type: 'array',
        items: { type: 'string', format: 'email' },
      },
      isEligible: { type: 'boolean' },
      eligibilityStatus: { type: 'string', enum: ['เข้าข่าย', 'ไม่เข้าข่าย'] },
      eligibilityRequest: nullableRef('OperatorFactoryEligibilityRequest'),
      canRequestEligibility: { type: 'boolean' },
      monitoringPointCount: { type: 'integer', minimum: 0 },
      requestStatusCode: {
        type: 'string',
        enum: Object.keys(CONNECTION_REQUEST_STATUS_LABELS),
        nullable: true,
      },
      status: { type: 'string', enum: ['แสดง', 'ซ่อน', 'ยกเลิกการเชื่อมต่อ'] },
    },
  },
  OperatorFactoryTableResponse: {
    type: 'object',
    additionalProperties: false,
    required: ['success', 'data', 'meta'],
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: {
        type: 'array',
        items: schemaRef('OperatorFactoryTableRow'),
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
  ConnectionRequestTableRow: {
    type: 'object',
    required: [
      'id',
      'factoryId',
      'factoryName',
      'industryType',
      'province',
      'type',
      'requestNo',
      'submittedAt',
      'submittedDate',
      'monitoringPointCode',
      'monitoringPointName',
      'codeIssuedAt',
      'codeIssuedDate',
      'connectionDueAt',
      'waitingConnectionDaysRemaining',
      'waitingConnectionText',
      'form',
      'status',
      'statusCode',
      'requestType',
    ],
    properties: {
      id: { type: 'integer' },
      factoryId: {
        type: 'string',
        description:
          'รหัสโรงงานที่บันทึกในคำขอ; สำหรับ Fac60k คือ FID/เลขทะเบียนใหม่ เช่น 91120225825674 ไม่ใช่เลขเดิมสำหรับแสดงผล',
        example: '91120225825674',
      },
      factoryName: { type: 'string' },
      industryType: { type: 'string', nullable: true },
      province: { type: 'string', nullable: true },
      type: { type: 'string', enum: ['CEMS', 'WPMS'] },
      requestNo: {
        type: 'string',
        description:
          'เลขคำขอแบบ opaque string; คำขอใหม่ใช้ CEMS-NNNN/YYYY หรือ WPMS-NNNN/YYYY โดยใช้เลขลำดับสูงสุดที่มีรูปแบบถูกต้องของประเภทและปี พ.ศ. ตาม Asia/Bangkok บวกหนึ่ง รวมคำขอที่ปิดแล้วหรือ soft-delete; WPMS รวมเลขเดิม WEMS ในปีเดียวกันด้วย ลำดับอาจมีช่องว่าง',
      },
      submittedAt: { type: 'string', format: 'date-time' },
      submittedDate: { type: 'string', description: 'วันที่แบบ DD/MM/พ.ศ.' },
      monitoringPointCode: {
        type: 'string',
        nullable: true,
        example: 'S2001',
        description:
          'รหัสจุดตรวจวัดจาก measurementPoints[0].pointCode ของคำขอ; null เมื่อยังไม่มีรหัสหรือไม่มีจุด',
      },
      monitoringPointName: {
        type: 'string',
        nullable: true,
        example: 'ปล่องระบาย A',
        description:
          'ชื่อจุดตรวจวัดจาก measurementPoints[0].pointName ใน snapshot คำขอ เป็นจุดเดียวกับ monitoringPointCode; null เมื่อไม่มีจุด และยังคืนชื่อแม้ยังไม่มีรหัส แสดงคอลัมน์ถัดจากรหัสจุดตรวจวัด',
      },
      codeIssuedAt: { type: 'string', format: 'date-time', nullable: true },
      codeIssuedDate: { type: 'string', nullable: true },
      connectionDueAt: { type: 'string', format: 'date-time', nullable: true },
      waitingConnectionDaysRemaining: {
        type: 'integer',
        minimum: 0,
        nullable: true,
        description:
          'จำนวนวันคงเหลือถึง connectionDueAt ปัดขึ้น คืน 0 เมื่อถึงกำหนดหรือพ้นกำหนดขณะที่คำขอยังอยู่ใน WAITING_CONNECTION ค่าเริ่มต้นพักการยกเลิกอัตโนมัติเมื่อพ้นกำหนด',
      },
      waitingConnectionText: {
        type: 'string',
        nullable: true,
        description:
          'ข้อความรอโรงงานตั้งค่าอุปกรณ์ภายใน {waitingConnectionDaysRemaining} วัน; null เมื่อไม่ใช่ WAITING_CONNECTION หรือไม่มีกำหนดเวลาที่ถูกต้อง',
        example: 'รอโรงงานตั้งค่าอุปกรณ์ภายใน 21 วัน',
      },
      form: { type: 'string' },
      status: { type: 'string' },
      statusCode: { type: 'string', enum: Object.keys(CONNECTION_REQUEST_STATUS_LABELS) },
      requestType: { type: 'string', enum: Object.keys(CONNECTION_REQUEST_TYPE_LABELS) },
    },
  },
  ConnectionRequestTableResponse: {
    type: 'object',
    required: ['success', 'data', 'meta'],
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: { type: 'array', items: schemaRef('ConnectionRequestTableRow') },
      meta: {
        type: 'object',
        required: ['total'],
        properties: { total: { type: 'integer', minimum: 0 } },
      },
    },
  },
  ConnectionRequestResponse: {
    type: 'object',
    additionalProperties: true,
    required: ['success', 'data'],
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: {
        type: 'object',
        additionalProperties: true,
        required: ['id', 'requestType', 'status'],
        properties: {
          id: { type: 'integer', minimum: 1, example: 101 },
          deviceConfigs: {
            type: 'array',
            items: schemaRef('DeviceConfigPayload'),
            description: 'มีใน response รายละเอียดที่แนบ config; testMode คืน false เสมอ',
          },
          requestNo: {
            type: 'string',
            description:
              'เลขที่คำขอแบบ opaque string; คำขอใหม่ใช้ CEMS-NNNN/YYYY หรือ WPMS-NNNN/YYYY โดยใช้เลขลำดับสูงสุดที่มีรูปแบบถูกต้องของประเภทและปี พ.ศ. ตาม Asia/Bangkok บวกหนึ่ง รวมคำขอที่ปิดแล้วหรือ soft-delete; WPMS รวมเลขเดิม WEMS ในปีเดียวกันด้วย ลำดับอาจมีช่องว่าง',
            example: 'WPMS-0001/2569',
          },
          requestType: {
            ...enumSchema(
              ['NEW_CONNECTION', 'ADD_MEASUREMENT_POINT', 'ADD_PARAMETER'],
              CONNECTION_REQUEST_TYPE_LABELS,
              requestTypeDescriptions,
            ),
          },
          requestTypeLabel: { type: 'string', example: 'เพิ่มจุดตรวจวัด' },
          submissionSource: {
            ...enumSchema(['OPERATOR_FORM', 'OFFICER_DIRECT_API'], submissionSourceLabels),
          },
          status: {
            ...enumSchema(
              [
                'PENDING_DESIGN_REVIEW',
                'WAITING_CONNECTION',
                'WAITING_FACTORY_REVISION',
                'REVISED_PENDING_DESIGN_REVIEW',
                'CONNECTION_CONFIRMED',
                'CONNECTED',
                'CANCELED',
                'REJECTED',
              ],
              CONNECTION_REQUEST_STATUS_LABELS,
              requestStatusDescriptions,
            ),
          },
          statusLabel: { type: 'string' },
          revisionReason: { type: 'string', maxLength: 5000, nullable: true },
          officerNote: { type: 'string', maxLength: 5000, nullable: true },
          statusHistory: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'integer' },
                status: { type: 'string', enum: Object.keys(CONNECTION_REQUEST_STATUS_LABELS) },
                statusLabel: { type: 'string' },
                note: statusHistoryNoteSchema,
                changedById: { type: 'integer' },
                changedBy: { type: 'string' },
                changedAt: { type: 'string', format: 'date-time', nullable: true },
                endedAt: { type: 'string', format: 'date-time', nullable: true },
                durationDays: { type: 'integer', nullable: true },
                durationText: { type: 'string', nullable: true },
                isTerminal: { type: 'boolean' },
              },
            },
            example: [
              {
                status: 'WAITING_FACTORY_REVISION',
                statusLabel: 'รอโรงงานแก้ไข',
                note: 'กรุณาแก้ไขรายการพารามิเตอร์และแนบเอกสารเพิ่มเติม',
              },
              {
                status: 'REVISED_PENDING_DESIGN_REVIEW',
                statusLabel: 'แก้ไขแล้ว/รอพิจารณาแบบ',
                note: 'โรงงานแก้ไขข้อมูลและส่งแบบฟอร์มอีกครั้ง',
              },
            ],
          },
          measurementPoints: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: true,
              properties: {
                pointName: { type: 'string' },
                pointCode: { type: 'string', nullable: true },
                pointCodeAssignmentMode: {
                  ...enumSchema(
                    ['AUTO', 'MANUAL_LEGACY', 'OFFICER_DIRECT', 'LEGACY_IMPORTED'],
                    pointCodeAssignmentModeLabels,
                  ),
                  nullable: true,
                  description:
                    'Optional; บอกแหล่งที่มาของ pointCode. `AUTO` คือระบบออกรหัส S/P2001-9999, `MANUAL_LEGACY` คือเจ้าหน้าที่ reuse รหัสเดิมช่วง S/P0001-1999, `OFFICER_DIRECT` คือ direct connection, `LEGACY_IMPORTED` คือข้อมูลเดิมที่ import มา',
                },
                pointType: {
                  ...enumSchema(['STACK', 'WASTEWATER', 'OTHER'], measurementPointTypeLabels),
                },
                parameters: { type: 'array', items: { type: 'string' } },
                monitoringPointStatus: monitoringPointStatusSchema(
                  'สถานะระดับจุด; จุดที่ได้รับการยกเว้นทั้งหมดหรืออยู่ระหว่างขยายเวลาทั้งปล่องยังเป็น active POMS point และมี parameters ว่างได้',
                ),
              },
            },
          },
        },
      },
    },
  },
  CancelConnectionRequestResponse: {
    allOf: [
      schemaRef('ConnectionRequestResponse'),
      {
        type: 'object',
        properties: {
          data: {
            type: 'object',
            required: ['status', 'statusLabel', 'revisionReason', 'statusHistory'],
            properties: {
              status: { type: 'string', enum: ['CANCELED'] },
              statusLabel: { type: 'string', enum: ['ยกเลิก'] },
              revisionReason: { type: 'string', nullable: true },
              statusHistory: {
                type: 'array',
                description:
                  'ประวัติเดิมและรายการยกเลิกที่เพิ่มใน transaction เดียวกับการเปลี่ยนสถานะ',
                items: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', enum: Object.keys(CONNECTION_REQUEST_STATUS_LABELS) },
                    statusLabel: { type: 'string' },
                    note: statusHistoryNoteSchema,
                    changedById: { type: 'integer', nullable: true },
                    changedAt: { type: 'string', format: 'date-time' },
                    isTerminal: { type: 'boolean' },
                  },
                },
              },
            },
          },
        },
      },
    ],
  },
  ContactPerson: {
    type: 'object',
    additionalProperties: false,
    required: ['name', 'phone'],
    properties: {
      name: { type: 'string', minLength: 1, maxLength: 255 },
      phone: { type: 'string', minLength: 1, maxLength: 64 },
      email: { type: 'string', format: 'email', maxLength: 255, nullable: true },
      position: { type: 'string', maxLength: 255, nullable: true },
    },
  },
  ConnectionRequestDocumentImageUploadResponse: {
    type: 'object',
    required: ['success', 'data'],
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: schemaRef('RequestDocumentImage'),
    },
  },
  RequestDocumentImage: {
    type: 'object',
    additionalProperties: false,
    required: ['title'],
    description:
      'แต่ละหัวข้อ/row มี link หรือ fileUrl อย่างใดอย่างหนึ่งก็พอ; ช่องที่ว่างหรือมีแต่ whitespace จะแปลงเป็น null; placeholder ที่ยังไม่มีไฟล์จะถูกละทิ้ง',
    example: {
      title: CONNECTION_REQUEST_DOCUMENT_TITLE.WPMS_OUTSIDE_FACTORY_DISCHARGE_POINT_PHOTO,
      fileName: 'outside-factory-discharge-point.jpg',
      fileUrl: 'https://example.com/uploads/outside-factory-discharge-point.jpg',
      fileType: 'image/jpeg',
      fileSize: 3072,
    },
    properties: {
      title: {
        type: 'string',
        minLength: 1,
        maxLength: 255,
        example: CONNECTION_REQUEST_DOCUMENT_TITLE.WPMS_OUTSIDE_FACTORY_DISCHARGE_POINT_PHOTO,
        description: `ใช้ ${CONNECTION_REQUEST_DOCUMENT_TITLE.WPMS_OUTSIDE_FACTORY_DISCHARGE_POINT_PHOTO} สำหรับช่องภาพถ่ายจุดระบายน้ำทิ้งของ WPMS; ส่งได้ไม่เกิน ${MAX_WPMS_OUTSIDE_FACTORY_DISCHARGE_POINT_PHOTOS} rows ต่อจุดตรวจวัด โดย title อื่นยังรองรับตามเดิม`,
      },
      description: { type: 'string', maxLength: 1000, nullable: true },
      link: {
        type: 'string',
        maxLength: 2048,
        nullable: true,
        description:
          'ข้อความว่างหรือ whitespace แปลงเป็น null; หากช่องนี้ว่าง ต้องมีค่าในอีกช่อง; รับข้อความหลัง trim โดยไม่ตรวจรูปแบบ URL หรือบังคับ http/https; เจ้าหน้าที่ตรวจสอบลิงก์และตีกลับเพื่อแก้ไขได้',
      },
      fileName: { type: 'string', maxLength: 255, nullable: true },
      fileUrl: {
        type: 'string',
        maxLength: 2048,
        nullable: true,
        description:
          'ข้อความว่างหรือ whitespace แปลงเป็น null; หากช่องนี้ว่าง ต้องมีค่าในอีกช่อง; รับข้อความหลัง trim โดยไม่ตรวจรูปแบบ URL หรือบังคับ http/https; เจ้าหน้าที่ตรวจสอบลิงก์และตีกลับเพื่อแก้ไขได้',
      },
      fileType: { type: 'string', maxLength: 128, nullable: true },
      fileSize: {
        type: 'integer',
        minimum: 1,
        maximum: 5242880,
        nullable: true,
        description: 'หน่วย byte; สูงสุด 5 MiB',
      },
    },
  },
  CriteriaRangeRow: {
    type: 'object',
    additionalProperties: false,
    required: ['level', 'min', 'max'],
    properties: {
      level: { type: 'string', enum: ['normal', 'warning', 'critical'] },
      min: { type: 'number', nullable: true },
      max: { type: 'number', nullable: true },
    },
  },
  MeasurementCriteria: {
    type: 'object',
    required: ['enabled'],
    properties: {
      enabled: {
        oneOf: [{ type: 'boolean' }, { type: 'string', enum: ['true', 'false'] }],
        description:
          'รับ boolean หรือ string true/false; เมื่อ true backend อาจ derive 3 rows จาก standardValue',
      },
      standardValue: {
        oneOf: [{ type: 'string', minLength: 1, maxLength: 255 }, { type: 'number' }],
        nullable: true,
        description: 'เมื่อมีค่าจริงต้องแปลงเป็น finite positive number ได้',
      },
      rows: {
        type: 'array',
        maxItems: 3,
        items: schemaRef('CriteriaRangeRow'),
        description: 'เมื่อใช้ rows ต้องมี normal, warning และ critical ครบโดยไม่ซ้ำ',
      },
    },
  },
  MeasurementInstrumentParameter: {
    type: 'object',
    additionalProperties: false,
    required: ['parameter'],
    properties: {
      parameter: {
        type: 'string',
        minLength: 1,
        maxLength: MAX_MEASUREMENT_PARAMETER_NAME_LENGTH,
        example: 'CO (ppm)',
        description: 'ชื่อพารามิเตอร์พร้อมหน่วย',
      },
      technique: nullableString(255, 'Optional'),
      range: nullableString(255, 'Optional'),
      brand: nullableString(255, 'Optional'),
      supplier: nullableString(255, 'Optional'),
      eiaStandard: nullableString(255, 'Optional'),
      standardCondition: { type: 'boolean', nullable: true },
      dryBasis: { type: 'boolean', nullable: true },
      oxygenOrExcessAir: { type: 'boolean', nullable: true },
      standardCriteria: nullableRef('MeasurementCriteria'),
      eiaCriteria: nullableRef('MeasurementCriteria'),
    },
  },
  MeasurementInstruments: {
    type: 'object',
    additionalProperties: false,
    properties: {
      converterBrand: nullableString(255, 'Optional'),
      converterModel: nullableString(255, 'Optional'),
      parameters: {
        type: 'array',
        maxItems: MAX_MEASUREMENT_POINT_PARAMETERS,
        items: schemaRef('MeasurementInstrumentParameter'),
        default: [],
      },
    },
  },
  MeasurementPointDetails: {
    type: 'object',
    additionalProperties: true,
    description:
      'Generic JSON record: key ยาว 1-128; array แต่ละระดับสูงสุด 100 รายการ และมี business rules ตาม systemType',
    properties: {
      monitoringPointKind: { ...enumSchema(['CEMS', 'WPMS'], systemTypeLabels) },
      eligibleParameters: { type: 'array', items: { type: 'string' }, maxItems: 100 },
      exemptedParameters: { type: 'array', items: { type: 'string' }, maxItems: 100 },
      connectedParameters: { type: 'array', items: { type: 'string' }, maxItems: 100 },
      pendingParameters: { type: 'array', items: { type: 'string' }, maxItems: 100 },
      requestedParameters: {
        type: 'array',
        items: { type: 'string' },
        maxItems: 100,
        description:
          'ไม่บังคับให้ส่ง pendingParameters; requestedParameters เลือกนอก eligibleParameters และ pendingParameters ได้ แต่ต้องเป็นชุดเดียวกับ measurementInstruments.parameters เมื่อส่งเครื่องมือ; เฉพาะเจ้าหน้าที่สร้างผ่าน POST /parameters ละเครื่องมือหรือส่ง null ได้. Direct Connection ที่ CONNECT และมี pendingParameters จริงต้องมีพารามิเตอร์ที่เลือกอย่างน้อย 1 ค่า โดย requestedParameters เป็นค่าหลักเมื่อส่ง field นี้',
      },
      timeSharingParameters: {
        type: 'array',
        items: { type: 'string' },
        maxItems: 100,
        description: 'CEMS only',
      },
      hasTreatmentSystem: { type: 'string', enum: ['มี', 'ไม่มี'] },
      treatmentSystem: { type: 'string', maxLength: 1000 },
      treatmentSystemOther: { type: 'string', maxLength: 1000 },
      connectionDevice: { type: 'string', maxLength: 1000 },
      connectionDeviceOther: { type: 'string', maxLength: 1000 },
      stackShape: {
        type: 'string',
        enum: ['วงกลม', 'สี่เหลี่ยม', 'อื่นๆ', '', null],
        nullable: true,
        description:
          'CEMS required; เฉพาะเจ้าหน้าที่สร้างผ่าน POST /parameters ละ stackShape หรือส่ง null/ข้อความว่างได้ แม้ส่ง details เป็น object. เมื่อระบุรูปทรงต้องส่งขนาดหรือคำอธิบายตามกฎเดิม',
      },
      stackDiameter: {
        type: 'number',
        nullable: true,
        description:
          'Required เมื่อ stackShape = วงกลม; ส่ง null ได้เมื่อเจ้าหน้าที่ไม่ได้ระบุ stackShape ใน POST /parameters',
      },
      stackWidth: { type: 'number', description: 'Required เมื่อ stackShape = สี่เหลี่ยม' },
      stackLength: { type: 'number', description: 'Required เมื่อ stackShape = สี่เหลี่ยม' },
      stackShapeOther: { type: 'string', description: 'Required เมื่อ stackShape = อื่นๆ' },
      sharedStackCode: { type: 'string', nullable: true },
      legalAnnexNo: {
        type: 'array',
        items: {
          type: 'string',
          enum: ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13'],
        },
      },
      exemptedParameterRegulationClauses: {
        type: 'string',
        enum: ['ไม่มี', '4(1)', '4(2)', '11(3)', 'อื่นๆ'],
      },
      exemptedParameterRegulationClauseOther: {
        type: 'string',
        maxLength: 500,
        nullable: true,
        description: 'Required เมื่อ exemptedParameterRegulationClauses = อื่นๆ',
      },
      primaryFuel: { type: 'string' },
      primaryFuelOther: { type: 'string' },
      primaryFuelPercent: { type: 'number', nullable: true },
      secondaryFuel: { type: 'string' },
      secondaryFuelOther: { type: 'string' },
      secondaryFuelPercent: { type: 'number', nullable: true },
      combustionControlSystem: {
        type: 'string',
        enum: ['ระบบปิด', 'ระบบเปิด', 'ควบคุมอัตโนมัติ'],
      },
      averageWastewaterDischarge: { type: 'number', description: 'WPMS only' },
      maxTreatmentCapacity: {
        type: 'number',
        description: 'WPMS required เมื่อ hasTreatmentSystem = มี',
      },
      instrumentLatitude: { type: 'number', minimum: -90, maximum: 90 },
      instrumentLongitude: { type: 'number', minimum: -180, maximum: 180 },
      wastewaterSource: { type: 'string' },
    },
  },
  MeasurementPoint: {
    type: 'object',
    additionalProperties: false,
    required: ['pointName'],
    properties: {
      ...pomsManagedStatusProperties,
      pointName: { type: 'string', minLength: 1, maxLength: 255 },
      pointCode: {
        type: 'string',
        minLength: 1,
        maxLength: 64,
        nullable: true,
        description:
          'เมื่อส่ง PUT /:id/form ให้ส่งรหัสเดิมจาก GET form เพื่อระบุจุดที่ได้รับรหัสแล้ว โดย backend คงรหัสและเจ้าของเดิม ผู้ประกอบการเปลี่ยนรหัสเองไม่ได้; จุดใหม่ให้ไม่ส่งหรือส่ง null',
      },
      pointType: {
        ...enumSchema(['STACK', 'WASTEWATER', 'OTHER'], measurementPointTypeLabels),
        description: 'Required หาก backend infer จาก monitoringPointKind หรือ legacy type ไม่ได้',
      },
      latitude: nullableNumber(-90, 90, 'Optional'),
      longitude: nullableNumber(-180, 180, 'Optional'),
      parameters: {
        ...measurementPointParametersSchema,
        description:
          measurementPointParametersSchema.description +
          '. ฟอร์มทั่วไป backend split comma, dedupe และตัดค่า ไม่มี',
      },
      description: nullableString(1000, 'Optional'),
      monitoringPointStatus: monitoringPointStatusSchema(
        'Optional สถานะระดับจุด; ค่าว่าง normalize เป็น null',
      ),
      details: nullableRef('MeasurementPointDetails'),
      documentsAndImages: {
        type: 'array',
        maxItems: 50,
        items: schemaRef('RequestDocumentImage'),
      },
      measurementInstruments: nullableRef('MeasurementInstruments'),
    },
  },
  ConnectionRequestForm: {
    type: 'object',
    additionalProperties: false,
    required: [
      'requestType',
      'factoryId',
      'factoryName',
      'factoryRegistrationNo',
      'industryMainOrder',
      'industryMainOrderLabel',
      'industrySubOrder',
      'businessActivity',
      'eia',
      'eiaOther',
      'hasEia',
      'projectName',
      'address',
      'regionCode',
      'regionName',
      'provinceCode',
      'provinceName',
      'districtCode',
      'districtName',
      'subdistrictCode',
      'subdistrictName',
      'industrialEstateCode',
      'industrialEstateName',
      'latitude',
      'longitude',
      'systemType',
      'contactName',
      'contactPhone',
      'contactEmail',
      'notificationEmails',
      'officerNotificationEmails',
      'informationProviderName',
      'informationProviderPosition',
      'measurementPoints',
      'remarks',
    ],
    properties: {
      ...connectionRequestFormProperties,
      expectedUpdatedAt: expectedUpdatedAtProperty,
    },
    description:
      'Canonical form-prefill shape ที่ใช้ร่วมกันระหว่างคำขอเชื่อมต่อและข้อมูล current/live POMS; ชื่อ field ตรงกับ normalized PUT /cems-wpms-requests/{id}/form และไม่คืน workflow id, eligibleFactoryId หรือ measurement-point id. address ใช้ชื่ออำเภอ/ตำบลที่อ่านได้; migrations 0151/0152 ซ่อมที่อยู่ตัวเลขในคำขอ CANCELED ที่ตรวจยืนยันไว้ โดยรักษาสถานะยกเลิกและ timestamp เดิม ไม่แก้ snapshot JSON หรือ event history และใช้ได้ทั้ง legacy/canonical',
    example: {
      ...addPointExample,
      requestType: 'ADD_MEASUREMENT_POINT',
      industryMainOrder: null,
      industryMainOrderLabel: null,
      industrySubOrder: null,
      businessActivity: null,
      eia: null,
      eiaOther: null,
      hasEia: null,
      projectName: null,
      regionCode: null,
      regionName: null,
      industrialEstateCode: null,
      industrialEstateName: null,
      latitude: null,
      longitude: null,
      contactName: 'สมชาย ใจดี',
      contactPhone: '0812345678',
      contactEmail: 'ops@example.com',
      notificationEmails: [],
      officerNotificationEmails: [],
      informationProviderName: null,
      informationProviderPosition: null,
      address: '7/507 หมู่ 6 ตำบลมาบยางพร อำเภอปลวกแดง จังหวัดระยอง 21140',
      provinceCode: null,
      provinceName: 'ระยอง',
      districtCode: null,
      districtName: 'ปลวกแดง',
      subdistrictCode: null,
      subdistrictName: 'มาบยางพร',
    },
  },
  ConnectionRequestFormResponse: {
    type: 'object',
    additionalProperties: false,
    required: ['success', 'data'],
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: schemaRef('ConnectionRequestForm'),
    },
  },
  AddParameterFormResponse: {
    type: 'object',
    required: ['success', 'data'],
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: {
        type: 'object',
        required: [
          'requestType',
          'sourceRequestId',
          'sourceRequestNo',
          'stationId',
          'formDefaults',
        ],
        properties: {
          requestType: { type: 'string', enum: ['ADD_PARAMETER'] },
          sourceRequestId: { type: 'integer' },
          sourceRequestNo: { type: 'string' },
          stationId: { type: 'string' },
          formDefaults: {
            type: 'object',
            properties: {
              ...connectionRequestFormProperties,
              newRegistrationNo: {
                type: 'string',
                description: 'เลขทะเบียนใหม่; โรงงานจาก Fac60k ใช้ FID',
              },
              oldRegistrationNo: {
                type: 'string',
                nullable: true,
                description: 'เลขทะเบียนเดิมสำหรับแสดงผล; null เมื่อไม่มี',
              },
              measurementPoints: {
                type: 'array',
                minItems: 1,
                maxItems: 1,
                items: {
                  type: 'object',
                  required: ['parameters', 'details', 'documentsAndImages'],
                  properties: {
                    pointCode: { type: 'string', nullable: true },
                    parameters: { type: 'array', items: { type: 'string' } },
                    documentsAndImages: {
                      type: 'array',
                      items: schemaRef('RequestDocumentImage'),
                      description: currentParameterFormAssetsDescription,
                    },
                    details: {
                      type: 'object',
                      required: [
                        'eligibleParameters',
                        'connectedParameters',
                        'pendingParameters',
                        'requestedParameters',
                      ],
                      properties: {
                        eligibleParameters: {
                          type: 'array',
                          items: { type: 'string' },
                          description: 'รายการเข้าข่ายจากจุดปัจจุบัน; [] เมื่อไม่มี',
                        },
                        connectedParameters: {
                          type: 'array',
                          items: { type: 'string' },
                          description: 'parameters ของ active connected point พร้อมหน่วย',
                        },
                        pendingParameters: {
                          type: 'array',
                          items: { type: 'string' },
                          description: 'eligibleParameters - connectedParameters',
                        },
                        requestedParameters: {
                          type: 'array',
                          items: { type: 'string' },
                          description: 'รายการเดียวกับ connectedParameters',
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
    example: {
      success: true,
      data: {
        requestType: 'ADD_PARAMETER',
        sourceRequestId: 12,
        sourceRequestNo: 'WPMS-0001/2569',
        stationId: 'P0155',
        formDefaults: {
          systemType: 'WPMS',
          measurementPoints: [
            {
              pointCode: 'P0155',
              parameters: ['COD (mg/l)', 'Flow rate (m3/hr)', 'Watt (kW/hr)'],
              documentsAndImages: [
                {
                  title: CONNECTION_REQUEST_DOCUMENT_TITLE.FACTORY_FRONT_PHOTO,
                  fileName: 'factory-front.jpg',
                  fileUrl: 'https://example.com/uploads/factory-front.jpg',
                  fileType: 'image/jpeg',
                },
                {
                  title: CONNECTION_REQUEST_DOCUMENT_TITLE.FACTORY_LOGO,
                  fileName: 'factory-logo.png',
                  fileUrl: 'https://example.com/uploads/factory-logo.png',
                  fileType: 'image/png',
                },
              ],
              details: {
                eligibleParameters: ['Flow rate (m3/hr)', 'Watt (kW/hr)', 'COD (mg/l)'],
                connectedParameters: ['COD (mg/l)', 'Flow rate (m3/hr)', 'Watt (kW/hr)'],
                pendingParameters: [],
                requestedParameters: ['COD (mg/l)', 'Flow rate (m3/hr)', 'Watt (kW/hr)'],
              },
            },
          ],
        },
      },
    },
  },
  PreviousRequestFormData: {
    type: 'object',
    additionalProperties: false,
    required: [
      ...PREVIOUS_REQUEST_GENERAL_FIELDS,
      'factoryFrontPhotos',
      'factoryLogo',
      'contactName',
      'contactPhone',
      'contactEmail',
      'contactPersons',
      'notificationEmails',
    ],
    properties: {
      ...Object.fromEntries(
        PREVIOUS_REQUEST_GENERAL_FIELDS.map((field) => [
          field,
          connectionRequestFormProperties[field],
        ]),
      ),
      factoryFrontPhotos: {
        type: 'array',
        items: schemaRef('RequestDocumentImage'),
        description:
          'ภาพหน้าโรงงานหรือป้ายโรงงานจากทุกจุดตรวจวัด ตัดรูปที่ใช้ fileUrl/link เดียวกันซ้ำ; ไม่มีรูปคืน []',
      },
      factoryLogo: {
        ...nullableRef('RequestDocumentImage'),
        description: 'โลโก้รายการแรกตามลำดับจุดตรวจวัดและเอกสาร; ไม่มีคืน null',
      },
      contactName: connectionRequestFormProperties.contactName,
      contactPhone: connectionRequestFormProperties.contactPhone,
      contactEmail: connectionRequestFormProperties.contactEmail,
      contactPersons: { type: 'array', items: schemaRef('ContactPerson') },
      notificationEmails: connectionRequestFormProperties.notificationEmails,
    },
  },
  PreviousConnectionRequestResponse: {
    type: 'object',
    additionalProperties: false,
    required: ['success', 'data'],
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: {
        oneOf: [
          {
            type: 'object',
            additionalProperties: false,
            required: ['hasPreviousRequest', 'sourceRequestId', 'formData', 'message'],
            properties: {
              hasPreviousRequest: { type: 'boolean', enum: [true] },
              sourceRequestId: { type: 'integer', minimum: 1, example: 17 },
              formData: schemaRef('PreviousRequestFormData'),
              message: { type: 'string', example: 'พบข้อมูลจากคำขอก่อนหน้า' },
            },
          },
          {
            type: 'object',
            additionalProperties: false,
            required: ['hasPreviousRequest', 'sourceRequestId', 'formData', 'message'],
            properties: {
              hasPreviousRequest: { type: 'boolean', enum: [false] },
              sourceRequestId: { type: 'integer', nullable: true, enum: [null] },
              formData: { type: 'object', nullable: true, enum: [null] },
              message: { type: 'string', example: 'ไม่พบคำขอก่อนหน้าของโรงงานนี้' },
            },
          },
        ],
      },
    },
    example: previousRequestFoundExample,
  },
  AddPointMeasurementPoint: {
    type: 'object',
    additionalProperties: false,
    required: ['pointName', 'details', 'measurementInstruments'],
    properties: {
      pointName: { type: 'string', minLength: 1, maxLength: 255 },
      pointCode: {
        type: 'string',
        minLength: 1,
        maxLength: 64,
        nullable: true,
        description: 'Optional; backend clear pending pointCode ก่อนบันทึก',
      },
      pointType: {
        ...enumSchema(['STACK', 'WASTEWATER', 'OTHER'], measurementPointTypeLabels),
        description: 'CEMS ต้องเป็น STACK; WPMS ต้องเป็น WASTEWATER',
      },
      latitude: nullableNumber(-90, 90, 'Optional'),
      longitude: nullableNumber(-180, 180, 'Optional'),
      parameters: measurementPointParametersSchema,
      description: nullableString(1000, 'Optional'),
      monitoringPointStatus: monitoringPointStatusSchema(noDeviceSetupApprovalDescription),
      details: {
        allOf: [schemaRef('MeasurementPointDetails')],
        minProperties: 1,
        description: 'Required, not null และต้องไม่เป็น object ว่าง',
      },
      documentsAndImages: {
        type: 'array',
        maxItems: 50,
        items: schemaRef('RequestDocumentImage'),
        description: 'Required และอย่างน้อย 1 รายการเมื่อ systemType = CEMS; WPMS ส่งว่างได้',
      },
      measurementInstruments: schemaRef('MeasurementInstruments'),
    },
  },
  AddParameterMeasurementPoint: {
    type: 'object',
    additionalProperties: false,
    required: ['pointName', 'pointCode'],
    description:
      'OWN_FACTORY และ edit grant ที่ endpoint ได้เป็น scope null ต้องส่ง details และ measurementInstruments; effective cems_wpms_requests:edit scope ที่ระบุชัดเจน ไม่ใช่ OWN_FACTORY หรือ null สามารถละทั้งสอง field หรือส่ง null ได้โดยไม่จำกัด role หรือ userType',
    properties: {
      pointName: { type: 'string', minLength: 1, maxLength: 255 },
      pointCode: {
        type: 'string',
        minLength: 1,
        maxLength: 64,
        description:
          'รหัสไม่ว่างของ active connected point ที่มี eligible_factory_id และ systemType ตรงคำขอ ต้องระบุได้เพียงจุดเดียวหลัง trim และเทียบโดยไม่แยกตัวพิมพ์; ใช้ค่ารหัสที่เก็บในจุดต้นทางเมื่อบันทึกคำขอ',
      },
      pointType: { ...enumSchema(['STACK', 'WASTEWATER', 'OTHER'], measurementPointTypeLabels) },
      latitude: nullableNumber(-90, 90, 'Optional'),
      longitude: nullableNumber(-180, 180, 'Optional'),
      parameters: measurementPointParametersSchema,
      description: nullableString(1000, 'Optional'),
      monitoringPointStatus: monitoringPointStatusSchema(
        'สถานะระดับจุดเดิมหรือสถานะใหม่หลังเพิ่มพารามิเตอร์',
      ),
      details: {
        nullable: true,
        anyOf: [
          { allOf: [schemaRef('MeasurementPointDetails')], minProperties: 1 },
          { type: 'object', nullable: true, enum: [null] },
        ],
        description:
          'เจ้าหน้าที่ละ field หรือส่ง null ได้; ผู้ประกอบการต้องส่ง object ที่ไม่ว่าง. เมื่อส่ง object ต้องผ่านกฎ CEMS/WPMS เดิม ยกเว้นเจ้าหน้าที่ละ stackShape หรือส่ง null/ข้อความว่างได้',
      },
      documentsAndImages: {
        type: 'array',
        maxItems: 50,
        items: schemaRef('RequestDocumentImage'),
        description: 'Optional แม้เป็น CEMS',
      },
      measurementInstruments: {
        nullable: true,
        anyOf: [
          schemaRef('MeasurementInstruments'),
          { type: 'object', nullable: true, enum: [null] },
        ],
        description:
          'เจ้าหน้าที่ละ field หรือส่ง null ได้; ผู้ประกอบการต้องส่ง object. หากส่ง object พร้อม details.requestedParameters รายการเครื่องมือต้องตรงกับพารามิเตอร์ที่ขอ',
      },
    },
  },
  CreateConnectionRequest: {
    type: 'object',
    additionalProperties: false,
    required: ['factoryId', 'factoryName', 'systemType', 'measurementPoints'],
    properties: operatorFormProperties,
    description:
      'หากไม่ส่ง requestType backend ใช้ NEW_CONNECTION; ต้องมี contactPersons หรือคู่ contactName/contactPhone',
  },
  AddMeasurementPointRequest: {
    type: 'object',
    additionalProperties: false,
    required: ['factoryId', 'factoryName', 'systemType', 'measurementPoints'],
    properties: {
      ...dedicatedOperatorFormProperties,
      submissionAction: {
        ...enumSchema(['REQUEST_FACTORY_REVISION', 'CONNECT'], {
          REQUEST_FACTORY_REVISION: 'รอโรงงานแก้ไข',
          CONNECT: 'เชื่อมต่อแล้ว',
        }),
        description:
          'Optional; ใช้เฉพาะ officer/admin flow. หากไม่ส่งจะสร้าง PENDING_DESIGN_REVIEW ตาม flow เดิม',
      },
      revisionReason: nullableString(
        1000,
        'Required เมื่อ submissionAction = REQUEST_FACTORY_REVISION',
      ),
      officerNote: nullableString(1000, 'Optional note จากเจ้าหน้าที่'),
      measurementPoints: {
        type: 'array',
        minItems: 1,
        maxItems: 100,
        items: schemaRef('AddPointMeasurementPoint'),
      },
    },
    description:
      'ห้ามส่ง requestType; backend stamp ADD_MEASUREMENT_POINT. หากไม่ส่ง submissionAction จะสร้าง PENDING_DESIGN_REVIEW; officer/admin เลือก REQUEST_FACTORY_REVISION หรือ CONNECT ได้ โดย CONNECT ต้องมี direct-connect permission, exactly 1 point และ pointCode. ' +
      noDeviceSetupApprovalDescription,
    example: officerAddPointExample,
  },
  AddParameterRequest: {
    type: 'object',
    additionalProperties: false,
    required: ['factoryId', 'factoryName', 'systemType', 'measurementPoints'],
    properties: {
      ...dedicatedOperatorFormProperties,
      measurementPoints: {
        type: 'array',
        minItems: 1,
        maxItems: 1,
        items: schemaRef('AddParameterMeasurementPoint'),
      },
    },
    description:
      'ห้ามส่ง requestType; backend stamp ADD_PARAMETER. ต้องอ้าง point เดิม exactly 1 point. เฉพาะ userType officer/admin และ role monitoring_kpm/admin จาก access token ไม่บังคับ details และ measurementInstruments (ละ field หรือ null); ผู้ประกอบการยังบังคับทั้งสองส่วน. กฎ field อื่นและสถานะ PENDING_DESIGN_REVIEW คงเดิม. ' +
      addParameterOwnershipDescription,
    example: addParameterExample,
  },
  PointCodeAssignment: {
    type: 'object',
    additionalProperties: false,
    required: ['measurementPointId', 'assignmentMode'],
    properties: {
      measurementPointId: {
        type: 'integer',
        minimum: 1,
        example: 201,
        description: 'รหัส measurement point ภายในคำขอที่กำลังอนุมัติ',
      },
      assignmentMode: {
        ...enumSchema(['AUTO', 'MANUAL_LEGACY'], {
          AUTO: pointCodeAssignmentModeLabels.AUTO,
          MANUAL_LEGACY: pointCodeAssignmentModeLabels.MANUAL_LEGACY,
        }),
        description:
          'ถ้าเป็น `AUTO` หรือไม่ส่งทั้ง array ระบบจะออกรหัสใหม่ตามลำดับ S/P2001-9999 เฉพาะจุดที่ยังไม่มีรหัส; จุดที่มีรหัสแล้วคงรหัสเดิมและไม่ต้องส่ง assignment ซ้ำ; ถ้าเป็น `MANUAL_LEGACY` ต้องส่ง pointCode และ reason',
      },
      pointCode: {
        type: 'string',
        nullable: true,
        pattern: '^[SP]\\d{4}$',
        example: 'S1054',
        description:
          'Required เมื่อ assignmentMode = MANUAL_LEGACY; ต้องเป็นรหัส legacy รูปแบบ S/P ตามด้วย 4 หลัก, ค่าตัวเลขช่วง 0001-1999 และ prefix ต้องตรงกับ systemType (CEMS = S, WPMS = P). รหัสที่ยังจองอยู่ตอบ 409 CONFLICT พร้อม reason POINT_CODE_ALREADY_ASSIGNED; รหัสที่คืนการจองแล้วจากการลบจุดที่ยังไม่เคยเชื่อมต่อขณะส่งแบบแก้ไข ใช้ได้หากยังว่าง. ' +
          canceledPointCodeReuseDescription,
      },
      reason: {
        type: 'string',
        maxLength: 500,
        nullable: true,
        example: 'ใช้รหัสเดิมของจุดตรวจวัดเก่าตามทะเบียนโรงงาน',
        description:
          'Required เมื่อ assignmentMode = MANUAL_LEGACY; อธิบายเหตุผลที่ต้อง reuse รหัส legacy',
      },
    },
  },
  ResubmitConnectionRequest: {
    type: 'object',
    additionalProperties: false,
    required: ['factoryId', 'factoryName', 'systemType', 'measurementPoints'],
    properties: { ...operatorFormProperties, expectedUpdatedAt: expectedUpdatedAtProperty },
    description:
      'ใช้ requestType เดิมของคำขอ validate; factoryId, factoryRegistrationNo, systemType และ requestType ต้องตรงของเดิม ผู้เรียกมี cems_wpms_requests:edit ตาม data scope และคำขออยู่สถานะ WAITING_FACTORY_REVISION; OWN_FACTORY ต้องได้รับมอบหมายโรงงานผ่าน user_juristics หรือ user_factory_access แม้เป็นผู้สร้างเดิม. ' +
      'รองรับจุดพารามิเตอร์ว่าง ทั้ง CEMS/WPMS และฟอร์มหลายจุด รวมกรณีแก้เฉพาะพิกัด; parameters รับ 0-100 รายการ ชื่อละ 1-128 ตัวอักษร และคง monitoringPointStatus กับพิกัดที่ส่งมาเมื่อบันทึกสำเร็จ. ' +
      resubmitPointReplacementDescription +
      ' ' +
      addParameterOwnershipDescription,
    example: addPointExample,
  },
  DirectConnectionMeasurementPoint: {
    type: 'object',
    additionalProperties: false,
    required: ['pointCode'],
    properties: {
      pointName: nullableString(255, 'Optional; default เป็น pointCode'),
      pointCode: {
        type: 'string',
        minLength: 1,
        maxLength: 64,
        description:
          'ห้ามซ้ำกับรหัสที่ยังจองอยู่ในทะเบียนกลาง รวมจุดที่เลิกใช้งานแล้ว; การส่งแบบแก้ไขคงรหัสของจุดเดิมที่ยังอยู่ในฟอร์ม คืนได้เฉพาะการจองของจุดที่ตัดออกจริงหรือ soft-delete เก่า ซึ่งยังไม่เคยเชื่อมต่อและผ่านการตรวจการใช้งานก่อนลบถาวร. ' +
          canceledPointCodeReuseDescription,
      },
      pointType: {
        ...enumSchema(['STACK', 'WASTEWATER', 'OTHER'], measurementPointTypeLabels),
        nullable: true,
        description: 'Default STACK สำหรับ CEMS หรือ WASTEWATER สำหรับ WPMS',
      },
      latitude: nullableNumber(-90, 90, 'Optional'),
      longitude: nullableNumber(-180, 180, 'Optional'),
      parameters: { ...measurementPointParametersSchema, nullable: true },
      description: nullableString(1000, 'Optional'),
      monitoringPointStatus: monitoringPointStatusSchema('Optional สถานะระดับจุด'),
      details: nullableRef('MeasurementPointDetails'),
      documentsAndImages: {
        type: 'array',
        maxItems: 50,
        nullable: true,
        items: schemaRef('RequestDocumentImage'),
      },
      measurementInstruments: nullableRef('MeasurementInstruments'),
    },
  },
  DirectConnectionRequest: {
    type: 'object',
    additionalProperties: false,
    required: ['systemType', 'measurementPoints'],
    anyOf: [
      {
        required: ['factoryId'],
        properties: {
          factoryId: { type: 'string', minLength: 1, maxLength: 64 },
        },
      },
      {
        required: ['factoryRegistrationNo'],
        properties: {
          factoryRegistrationNo: { type: 'string', minLength: 1, maxLength: 64 },
        },
      },
    ],
    description:
      'ต้องมี factoryId หรือ factoryRegistrationNo อย่างน้อยหนึ่งค่า; actor ต้องเป็น officer/admin ที่มี role และ scope ตาม contract. แนะนำให้ client ส่ง submissionAction; หากไม่ส่งทั้ง submissionAction และ status จะใช้ CONNECTED',
    properties: {
      factoryId: nullableString(
        64,
        'Conditional: ต้องมีอย่างน้อย factoryId หรือ factoryRegistrationNo; โรงงานจาก Fac60k ใช้ FID/เลขทะเบียนใหม่เป็น factoryId',
      ),
      factoryName: nullableString(500, 'Optional; backend ใช้ชื่อ canonical เมื่อไม่ส่ง'),
      factoryRegistrationNo: nullableString(
        64,
        'Conditional: ต้องมีอย่างน้อย factoryId หรือ factoryRegistrationNo; รับเลขเดิมเป็น alias สำหรับ resolve โดยไม่เปลี่ยน factoryId ให้เป็นเลขเดิม',
      ),
      industryMainOrder: nullableString(128, 'Optional'),
      industryMainOrderLabel: nullableString(500, 'Optional'),
      industrySubOrder: nullableString(128, 'Optional'),
      businessActivity: nullableString(4000, 'Optional'),
      eia: {
        type: 'string',
        enum: ['มี', 'ไม่มี', 'มี IEE', 'มี EIA', 'มี EHIA', 'อื่นๆ'],
        nullable: true,
      },
      eiaOther: nullableString(500, 'Required เมื่อ eia = อื่นๆ'),
      hasEia: { type: 'boolean', nullable: true },
      projectName: nullableString(500, 'Optional'),
      address: nullableString(
        1000,
        `Optional. ${factoryAreaWriteDescription} ${factoryAreaReadDescription}`,
      ),
      regionCode: nullableString(64, 'Optional'),
      regionName: nullableString(128, 'Optional'),
      provinceCode: nullableString(32, 'Optional'),
      provinceName: nullableString(128, `Optional. ${factoryAreaNameCompletionDescription}`),
      districtCode: nullableString(32, 'Optional'),
      districtName: nullableString(
        128,
        `Optional; ช่องชื่อไม่เก็บรหัสตัวเลข. ${factoryAreaWriteDescription} ${factoryAreaReadDescription}`,
      ),
      subdistrictCode: nullableString(32, 'Optional'),
      subdistrictName: nullableString(
        128,
        `Optional; ช่องชื่อไม่เก็บรหัสตัวเลข. ${factoryAreaWriteDescription} ${factoryAreaReadDescription}`,
      ),
      industrialEstateCode: nullableString(32, 'Optional'),
      industrialEstateName: nullableString(255, 'Optional'),
      latitude: nullableNumber(-90, 90, 'Optional'),
      longitude: nullableNumber(-180, 180, 'Optional'),
      systemType: { ...enumSchema(['CEMS', 'WPMS'], systemTypeLabels) },
      type: {
        ...enumSchema(['CEMS', 'WPMS'], systemTypeLabels),
        nullable: true,
        description: 'Legacy alias; stripped และไม่เทียบกับ systemType',
      },
      submissionAction: {
        ...enumSchema(['REQUEST_FACTORY_REVISION', 'CONNECT'], {
          REQUEST_FACTORY_REVISION: 'รอโรงงานแก้ไข',
          CONNECT: 'เชื่อมต่อแล้ว',
        }),
        description:
          'Optional และเป็น field ที่แนะนำสำหรับ client; REQUEST_FACTORY_REVISION map เป็น WAITING_FACTORY_REVISION, CONNECT map เป็น CONNECTED. ถ้าส่งพร้อม status ค่าต้องสอดคล้องกัน',
      },
      status: {
        ...enumSchema(['WAITING_FACTORY_REVISION', 'CONNECTED'], {
          WAITING_FACTORY_REVISION: 'รอโรงงานแก้ไข',
          CONNECTED: 'เชื่อมต่อแล้ว',
        }),
        nullable: true,
        description:
          'Optional legacy field สำหรับ backward compatibility; client ใหม่ควรใช้ submissionAction',
      },
      revisionReason: nullableString(1000, 'Required เมื่อผลลัพธ์เป็น WAITING_FACTORY_REVISION'),
      officerNote: nullableString(1000, 'Optional'),
      contactName: nullableString(255, 'Optional; default empty string'),
      contactPhone: nullableString(64, 'Optional; default empty string'),
      contactEmail: { type: 'string', format: 'email', maxLength: 255, nullable: true },
      contactPersons: {
        type: 'array',
        maxItems: 20,
        nullable: true,
        items: schemaRef('ContactPerson'),
      },
      notificationEmails: {
        type: 'array',
        maxItems: 20,
        nullable: true,
        items: { type: 'string', format: 'email', maxLength: 255 },
      },
      officerNotificationEmails: {
        type: 'array',
        maxItems: 20,
        nullable: true,
        items: { type: 'string', format: 'email', maxLength: 255 },
      },
      informationProviderName: nullableString(255, 'Optional'),
      informationProviderPosition: nullableString(255, 'Optional'),
      measurementPoints: {
        type: 'array',
        minItems: 1,
        maxItems: 1,
        items: schemaRef('DirectConnectionMeasurementPoint'),
      },
      remarks: nullableString(1000, 'Optional'),
    },
    example: directConnectionExample,
  },
  DeviceConnectionRange: {
    type: 'object',
    additionalProperties: true,
    properties: {
      min: { type: 'number', nullable: true, default: null },
      max: { type: 'number', nullable: true, default: null },
    },
  },
  DatabaseConnectionSettings: {
    type: 'object',
    nullable: true,
    additionalProperties: true,
    properties: {
      hostIp: { type: 'string', nullable: true },
      port: { type: 'number', nullable: true },
      dbUser: { type: 'string', nullable: true },
      dbPass: {
        type: 'string',
        format: 'password',
        nullable: true,
        writeOnly: true,
        description: 'ห้ามใช้ production secret ในหน้า Swagger',
      },
      dbName: { type: 'string', nullable: true },
      minuteTableName: { type: 'string', nullable: true },
      fiveMinuteTableName: { type: 'string', nullable: true },
      hourlyTableName: { type: 'string', nullable: true },
      valueRange: nullableRef('DeviceConnectionRange'),
    },
  },
  SerialConnectionSettings: serialConnectionSettingsSchema,
  PomsBoxSettings: { type: 'object', nullable: true, additionalProperties: true },
  ModbusRtuSettings: {
    ...serialConnectionSettingsSchema,
    description:
      'MODBUS_RTU ใช้ serial settings และ optional readFunction; DCON_ASCII / SERIAL_ASCII ใช้ SerialConnectionSettings',
    properties: {
      ...(serialConnectionSettingsSchema.properties as OpenApiObject),
      readFunction: modbusReadFunctionSchema,
    },
  },
  ModbusTcpSettings: {
    type: 'object',
    nullable: true,
    additionalProperties: true,
    properties: {
      hostIp: { type: 'string', nullable: true },
      slaveId: { type: 'number', nullable: true },
      port: { type: 'number', nullable: true },
      quantity: {
        type: 'number',
        nullable: true,
        description: 'Quantity; ว่างส่ง null และรักษา 0',
      },
      valueRange: nullableRef('DeviceConnectionRange'),
      readFunction: modbusReadFunctionSchema,
    },
  },
  DeviceChannel: {
    type: 'object',
    additionalProperties: true,
    required: ['dataType'],
    properties: {
      addressId: { type: 'number', nullable: true, default: null },
      dataType: {
        type: 'string',
        example: 'CO (ppm)',
        description: `Required เมื่อมี channel row; ใช้ชื่อพารามิเตอร์พร้อมหน่วย. ${deviceChannelUniquenessDescription}`,
      },
      unit: { type: 'string', nullable: true },
      valueRange: nullableRef('DeviceConnectionRange'),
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
      scaleMin: {
        type: 'number',
        nullable: true,
        default: null,
        description: 'Scale min; ทุก valueFormat',
        example: -1.5,
      },
      scaleMax: {
        type: 'number',
        nullable: true,
        default: null,
        description: 'Scale max; ทุก valueFormat',
        example: 100,
      },
      gain: {
        type: 'number',
        nullable: true,
        default: null,
        description: 'ค่า Gain; ทุก valueFormat',
        example: 0.25,
      },
      offset: { type: 'number', nullable: true },
      oxygenCorrection7Percent: oxygenCorrection7PercentField,
      encoding: { type: 'string', nullable: true },
      status: {
        type: 'string',
        enum: [
          'Normal',
          'Calibration',
          'Defective',
          'Maintenance',
          'Start up',
          'Shut Down',
          'No Discharge',
          'Turnaround',
          'Etc.',
        ],
        nullable: true,
      },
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
      startAt: { type: 'string', example: '2026-08-05 08:00:00' },
      endAt: {
        type: 'string',
        example: '2026-08-05 12:00:00',
        description: 'ต้องอยู่หลัง startAt',
      },
      status: {
        type: 'string',
        enum: [
          'Normal',
          'Calibration',
          'Defective',
          'Maintenance',
          'Start up',
          'Shut Down',
          'No Discharge',
          'Turnaround',
          'Etc.',
        ],
      },
    },
  },
  StatusManagement: {
    type: 'object',
    nullable: true,
    additionalProperties: true,
    properties: {
      selectedParameters: {
        type: 'array',
        minItems: 1,
        maxItems: 200,
        nullable: true,
        items: { type: 'string', minLength: 1, maxLength: 128 },
      },
      startAt: { type: 'string', nullable: true },
      endAt: { type: 'string', nullable: true, description: 'ต้องอยู่หลัง startAt' },
      status: {
        type: 'string',
        enum: [
          'Normal',
          'Calibration',
          'Defective',
          'Maintenance',
          'Start up',
          'Shut Down',
          'No Discharge',
          'Turnaround',
          'Etc.',
        ],
        nullable: true,
      },
      schedules: {
        type: 'array',
        maxItems: 100,
        nullable: true,
        items: schemaRef('StatusSchedule'),
        description: 'ช่วงของพารามิเตอร์เดียวกันห้ามทับกัน',
      },
    },
  },
  DeviceChannelResponse: {
    type: 'object',
    additionalProperties: true,
    required: ['dataType', 'testMode', 'oxygenCorrection7Percent'],
    properties: {
      deviceCode: { type: 'string' },
      addressId: { type: 'number', nullable: true },
      dataType: { type: 'string', description: 'ชื่อพารามิเตอร์พร้อมหน่วย' },
      testMode: testModeResponseField,
      valueRange: nullableRef('DeviceConnectionRange'),
      alertLow: { type: 'number', nullable: true },
      alertHigh: { type: 'number', nullable: true },
      valueFormat: { type: 'string', nullable: true, example: '16bit' },
      scaleMin: { type: 'number', nullable: true, example: -1.5 },
      scaleMax: { type: 'number', nullable: true, example: 100 },
      gain: { type: 'number', nullable: true, example: 0.25 },
      offset: { type: 'number', nullable: true },
      oxygenCorrection7Percent: oxygenCorrection7PercentField,
      encoding: { type: 'string', nullable: true },
      status: { type: 'string', nullable: true },
    },
  },
  DeviceConnectionConfigData: {
    type: 'object',
    additionalProperties: true,
    required: ['id', 'stationId', 'protocol', 'channels'],
    properties: {
      id: { type: 'integer' },
      requestId: { type: 'integer', nullable: true },
      stationId: { type: 'string' },
      deviceCode: { type: 'string', nullable: true },
      protocol: {
        type: 'string',
        enum: protocolValues,
      },
      settings: { type: 'object', additionalProperties: true },
      channels: { type: 'array', items: schemaRef('DeviceChannelResponse') },
      statusManagement: { type: 'object', nullable: true, additionalProperties: true },
    },
  },
  DeviceConnectionConfigResponse: {
    type: 'object',
    required: ['success', 'data'],
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: schemaRef('DeviceConnectionConfigData'),
    },
  },
  DeviceConnectionConfigListResponse: {
    type: 'object',
    required: ['success', 'data', 'meta'],
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: { type: 'array', items: schemaRef('DeviceConnectionConfigData') },
      meta: {
        type: 'object',
        required: ['total'],
        properties: { total: { type: 'integer', minimum: 0 } },
      },
    },
  },
  DeviceConfigPayload: {
    type: 'object',
    required: ['stationId', 'device', 'channels', 'statusManagement'],
    properties: {
      stationId: { type: 'string' },
      device: { type: 'array', items: schemaRef('StructuredDeviceConnectionDevice') },
      channels: { type: 'array', items: schemaRef('DeviceChannelResponse') },
      statusManagement: { type: 'object', additionalProperties: true },
    },
  },
  DeviceConfigPayloadResponse: {
    type: 'object',
    required: ['success', 'data'],
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: {
        oneOf: [
          schemaRef('DeviceConfigPayload'),
          { type: 'array', items: schemaRef('DeviceConfigPayload') },
        ],
      },
    },
  },
  DeviceConfigFormDetailResponse: currentDeviceConfigFormSchema,
  DeviceConfigEmbeddedListResponse: {
    type: 'object',
    required: ['success', 'data'],
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: true,
          properties: {
            deviceConfigs: { type: 'array', items: schemaRef('DeviceConfigPayload') },
          },
        },
      },
      meta: { type: 'object', additionalProperties: true },
    },
  },
  DeviceConnectionConfig: {
    type: 'object',
    description: deviceConfigIdentityDescription,
    additionalProperties: false,
    required: ['stationId', 'protocol'],
    discriminator: { propertyName: 'protocol' },
    allOf: [deviceProtocolSettingsSchema],
    properties: {
      stationId: { type: 'string', minLength: 1, maxLength: 64 },
      deviceCode: { type: 'string', minLength: 1, maxLength: 64, nullable: true },
      protocol: {
        type: 'string',
        enum: protocolValues,
      },
      settings: {
        type: 'object',
        additionalProperties: true,
        nullable: true,
        default: {},
        description: serialAndReadFunctionDescription,
      },
      channels: {
        type: 'array',
        maxItems: 200,
        nullable: true,
        default: [],
        items: schemaRef('DeviceChannel'),
        description: deviceChannelUniquenessDescription,
      },
      statusManagement: nullableRef('StatusManagement'),
    },
    example: deviceConnectionExample,
  },
  StructuredDeviceConnectionDevice: {
    type: 'object',
    description: deviceConfigIdentityDescription,
    additionalProperties: true,
    required: ['protocol'],
    allOf: [deviceProtocolSettingsSchema],
    properties: {
      deviceCode: { type: 'string', minLength: 1, maxLength: 64, nullable: true },
      protocol: {
        type: 'string',
        enum: protocolValues,
      },
      settings: {
        type: 'object',
        nullable: true,
        default: {},
        additionalProperties: true,
      },
    },
  },
  StructuredDeviceConnectionChannel: {
    allOf: [
      schemaRef('DeviceChannel'),
      {
        type: 'object',
        properties: {
          deviceCode: {
            type: 'string',
            minLength: 1,
            maxLength: 64,
            nullable: true,
            description: 'ใช้จับคู่ channel กับ device; ละได้เมื่อมี device เดียว',
          },
        },
      },
    ],
  },
  StructuredDeviceConnectionForm: {
    type: 'object',
    additionalProperties: true,
    required: ['stationId', 'device'],
    properties: {
      stationId: { type: 'string', minLength: 1, maxLength: 64 },
      device: {
        type: 'array',
        minItems: 1,
        maxItems: 50,
        items: schemaRef('StructuredDeviceConnectionDevice'),
        description: deviceConfigIdentityDescription,
      },
      channels: {
        type: 'array',
        nullable: true,
        default: [],
        items: schemaRef('StructuredDeviceConnectionChannel'),
        description: `หลังจับคู่แล้ว แต่ละ device รับได้ไม่เกิน 200 channels. ${deviceChannelUniquenessDescription}`,
      },
      statusManagement: nullableRef('StatusManagement'),
    },
  },
  DeviceConnectionConfigRequest: {
    description: deviceConfigWriteDescription,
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
            description: deviceConfigIdentityDescription,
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
  ParameterConnectionTestResponse: {
    type: 'object',
    required: ['success', 'data', 'meta'],
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: {
        type: 'array',
        maxItems: 10,
        description:
          'สูงสุด 10 แถวล่าสุดจากตารางที่เลือกตาม protocol ของ saved active device_connection_configs ที่ผู้เรียกเข้าถึงได้: MODBUS_RTU, MODBUS_TCP หรือ DCON_ASCII ใช้ <stationId>_data_real; protocol อื่นหรือไม่มี config ใช้ <stationId>_data_1m. เรียง cdate DESC, ctime DESC; คืน [] เมื่อตารางไม่มีแถว',
        items: {
          type: 'object',
          required: ['timestamp', 'values', 'statuses'],
          properties: {
            timestamp: {
              type: 'string',
              nullable: true,
              description:
                'วันเวลาจริงจาก source row; ใช้ cdate/ctime หรือ udate/utime เมื่อไม่มี cdate',
              example: '2026-10-19 10:15:00',
            },
            values: {
              type: 'object',
              additionalProperties: {},
              description:
                'key เป็น label จาก registeredParameters รวมหน่วยเมื่อพารามิเตอร์มีหน่วย; pH ไร้มิติใช้ label เดิม. คืนค่าตรวจวัดตามต้นทางเสมอ รวม 0 และชนิดข้อมูลเดิม แม้ status ไม่ใช่ Normal/Ok; values/statuses ของพารามิเตอร์หนึ่งต้องมาจาก family เดียวกัน. เลือกชุดคอลัมน์เฉพาะหน่วยก่อนในแต่ละแถวเมื่อมี value หรือ status แม้อีกค่าเป็น null; ใช้ generic ที่ตรงหน่วยเมื่อคู่ dedicated ไม่มีข้อมูลทั้งคู่เท่านั้น; generic รุ่นเก่าที่ไม่มีหน่วยใช้ได้เฉพาะ registered unit เดียวที่ชัดเจนและไม่มี dedicated ต่างหน่วยแข่งขันกัน. เทียบหน่วยเซลเซียส C° และ °C เป็นหน่วยเดียวกัน รวม DegC โดยไม่สนตัวพิมพ์เล็กใหญ่และช่องว่างรอบหน่วยใน 1m/real โดยคง label ที่ลงทะเบียนและไม่แปลงค่าตัวเลข; C, °F, F° และ K ไม่ถือเป็นหน่วยเดียวกัน. รักษาชื่อคอลัมน์ pm2_5 และรองรับ pH ไร้มิติที่หน่วยว่าง/null. ห้ามนำ ppm ไปซ้ำใต้ %. ไม่มีค่าหรือคอลัมน์ให้คืน null โดยมี key คู่กันเสมอ',
              example: { 'CO (ppm)': '12.5', 'NOx (ppm)': '88.2' },
            },
            statuses: {
              type: 'object',
              additionalProperties: {},
              description:
                'key เป็นชื่อพารามิเตอร์พร้อมหน่วย (pH ไร้มิติใช้ label เดิม); เลือกจาก family เดียวกับ values เท่านั้น ไม่เติม status จาก generic เมื่อเลือก dedicated. StatusCode 0–9 แปลงเป็น NoData, Ok, Calibration, Defective, Maintenance, Start up, Shut Down, Turnaround, Etc., No Discharge ตามลำดับ; status เดิมที่ไม่รู้จักคงค่าเดิม และคืน null เมื่อไม่มี',
              example: { 'CO (ppm)': 'Ok', 'NOx (ppm)': 'Shut Down' },
            },
          },
        },
      },
      meta: {
        type: 'object',
        required: [
          'stationId',
          'interval',
          'schemaName',
          'tableName',
          'count',
          'registeredParameters',
        ],
        properties: {
          stationId: { type: 'string', example: 'S2003' },
          interval: {
            type: 'string',
            enum: ['real', '1m'],
            description:
              'real เมื่อมี config ที่เข้าถึงได้เป็น MODBUS_RTU, MODBUS_TCP หรือ DCON_ASCII (DCON); นอกนั้นเป็น 1m',
          },
          schemaName: { type: 'string', example: 'ingest' },
          tableName: {
            type: 'string',
            description: '<stationId>_data_real หรือ <stationId>_data_1m ตาม meta.interval',
            example: 'S2003_data_1m',
          },
          count: { type: 'integer', minimum: 0, maximum: 10 },
          registeredParameters: {
            type: 'array',
            items: { type: 'string' },
            description: 'ชื่อพารามิเตอร์พร้อมหน่วยที่ลงทะเบียนและผู้เรียกมีสิทธิ์',
            example: ['CO (ppm)', 'NOx (ppm)'],
          },
        },
      },
    },
  },
  DeviceConnectionTestResponse: {
    type: 'object',
    additionalProperties: false,
    required: ['success', 'data'],
    properties: {
      success: { type: 'boolean', enum: [true] },
      data: {
        type: 'object',
        required: ['success', 'mode', 'protocol', 'stationId', 'message', 'checkedAt'],
        properties: {
          success: { type: 'boolean', enum: [true] },
          mode: {
            type: 'string',
            enum: ['MOCK'],
            description: 'ปัจจุบันยังไม่เชื่อมต่อ transport/database จริง',
          },
          protocol: {
            type: 'string',
            enum: protocolValues,
          },
          stationId: { type: 'string' },
          message: { type: 'string', example: 'Mock connection succeeded' },
          checkedAt: { type: 'string', format: 'date-time' },
          details: { type: 'object', additionalProperties: true },
        },
      },
    },
  },
};
// Keep the POMS list's shared table contract separate from request-form additions.
componentSchemas.ConnectionRequestFactoryTableRow = {
  ...componentSchemas.OperatorFactoryTableRow,
  required: [
    ...(componentSchemas.OperatorFactoryTableRow.required as string[]),
    'industrialEstateName',
  ],
  properties: {
    ...(componentSchemas.OperatorFactoryTableRow.properties as OpenApiObject),
    industrialEstateName: {
      ...nullableString(
        255,
        'ชื่อนิคมจากข้อมูลโรงงานเข้าข่าย; null เมื่อไม่มีข้อมูลหรือไม่เข้าข่าย',
      ),
      example: 'นิคมอุตสาหกรรมมาบตาพุด',
    },
  },
};
componentSchemas.ConnectionRequestFactoryTableResponse = {
  ...componentSchemas.OperatorFactoryTableResponse,
  properties: {
    ...(componentSchemas.OperatorFactoryTableResponse.properties as OpenApiObject),
    data: {
      type: 'array',
      items: schemaRef('ConnectionRequestFactoryTableRow'),
    },
  },
};

componentSchemas.OperatorFactoryListRow = {
  ...componentSchemas.ConnectionRequestFactoryTableRow,
  properties: {
    ...(componentSchemas.ConnectionRequestFactoryTableRow.properties as OpenApiObject),
    id: {
      oneOf: [
        { type: 'integer', minimum: 1 },
        {
          type: 'string',
          minLength: 9,
          maxLength: 72,
          pattern: '^factory-.+$',
          example: 'factory-40490171025682',
        },
      ],
      description:
        'คีย์แถวที่ไม่เป็น null: ใช้ factories.id เดิมเมื่อมี master; หากไม่มีใช้ factory-<factoryId>. ใช้ factoryId สำหรับ action/scope ไม่แปลงคีย์ข้อความเป็น primary key และไม่สร้าง master เพิ่ม; คงค่าเดิมเมื่อ factoryId และการมี master ไม่เปลี่ยน',
    },
  },
  example: {
    id: 'factory-40490171025682',
    factoryId: '40490171025682',
    factoryName: 'โรงงานที่ผูกสิทธิ์เพิ่มเติม',
    newRegistrationNo: '40490171025682',
    oldRegistrationNo: null,
    industryType: null,
    industryMainOrder: null,
    industrySubOrder: null,
    businessActivity: null,
    eia: null,
    eiaOther: null,
    projectName: null,
    address: null,
    latitude: null,
    longitude: null,
    province: 'มุกดาหาร',
    industrialEstateName: null,
    officerNotificationEmails: [],
    isEligible: true,
    eligibilityStatus: 'เข้าข่าย',
    monitoringPointCount: 0,
    requestStatusCode: null,
    eligibilityRequest: null,
    canRequestEligibility: false,
    status: 'แสดง',
  },
};
componentSchemas.OperatorFactoryListResponse = {
  ...componentSchemas.ConnectionRequestFactoryTableResponse,
  properties: {
    ...(componentSchemas.ConnectionRequestFactoryTableResponse.properties as OpenApiObject),
    data: {
      type: 'array',
      items: schemaRef('OperatorFactoryListRow'),
    },
  },
};

const connectionRequestPaths: Record<string, OpenApiObject> = {
  '/cems-wpms-requests': {
    get: securedOperation({
      tag: 'คำขอเชื่อมต่อ',
      summary: 'อ่านรายการคำขอ',
      operationId: 'listConnectionRequests',
      description: 'Permission: cems_wpms_requests:view',
      parameters: requestListParameters,
    }),
    post: securedOperation({
      tag: 'คำขอเชื่อมต่อ',
      summary: 'สร้างคำขอเชื่อมต่อใหม่',
      operationId: 'createConnectionRequest',
      description:
        'Permission: cems_wpms_requests:edit. ถ้าไม่ส่ง requestType backend ใช้ NEW_CONNECTION',
      requestBody: jsonRequestBody(schemaRef('CreateConnectionRequest'), {
        ...addPointExample,
        requestType: 'NEW_CONNECTION',
      }),
      successStatus: '201',
      successDescription: 'สร้างคำขอแล้ว',
      successSchema: schemaRef('ConnectionRequestResponse'),
    }),
  },
  '/cems-wpms-requests/table-rows': {
    get: securedOperation({
      tag: 'คำขอเชื่อมต่อ',
      summary: 'อ่านรายการคำขอสำหรับตาราง',
      operationId: 'listConnectionRequestTableRows',
      description:
        'Permission: cems_wpms_requests:view. factoryId เป็นรหัสโรงงานที่บันทึกในคำขอ; โรงงานจาก Fac60k ใช้ FID/เลขทะเบียนใหม่ ไม่ใช้ DISPFACREG/FACREG ที่เป็นเลขเดิม. คอลัมน์รหัสจุดตรวจวัดใช้ monitoringPointCode ตามด้วยชื่อจุดตรวจวัด monitoringPointName จากจุดแรกใน snapshot คำขอ ใช้เหมือนกันทั้งเจ้าหน้าที่และผู้ประกอบการตาม scope เดิม; ลำดับคอลัมน์กำหนดที่ client ไม่อาศัยลำดับ key ใน JSON',
      parameters: requestListParameters,
      successSchema: schemaRef('ConnectionRequestTableResponse'),
      successExamples: {
        requestTable: {
          summary: 'รายการคำขอพร้อมรหัสและชื่อจุดตรวจวัด',
          value: {
            success: true,
            data: [
              {
                id: 101,
                factoryId: '10120000325542',
                factoryName: 'บริษัท ทดสอบ จำกัด',
                industryType: null,
                province: 'สระบุรี',
                type: 'CEMS',
                requestNo: 'CEMS-0001/2569',
                submittedAt: '2026-09-13T03:00:00.000Z',
                submittedDate: '13/09/2569',
                monitoringPointCode: 'S2001',
                monitoringPointName: 'ปล่องระบาย A',
                codeIssuedAt: '2026-09-13T04:00:00.000Z',
                codeIssuedDate: '13/09/2569',
                connectionDueAt: null,
                waitingConnectionDaysRemaining: null,
                waitingConnectionText: null,
                form: CONNECTION_REQUEST_TYPE_LABELS.NEW_CONNECTION,
                status: CONNECTION_REQUEST_STATUS_LABELS.CONNECTED,
                statusCode: 'CONNECTED',
                requestType: 'NEW_CONNECTION',
              },
            ],
            meta: { total: 1 },
          },
        },
      },
    }),
  },
  '/cems-wpms-requests/operator-factories': {
    get: securedOperation({
      tag: 'ข้อมูลประกอบฟอร์ม',
      summary: 'อ่านโรงงานของผู้ประกอบการ',
      operationId: 'listOperatorFactories',
      description:
        'Permission: factories:view. คืนทุกโรงงานที่ผู้ใช้เข้าถึงได้ พร้อม status ปัจจุบันจาก POMS ด้วย eligible factory id: แสดง, ซ่อน หรือ ยกเลิกการเชื่อมต่อ. สถานะใช้เป็นป้ายกำกับ ไม่กรองแถวหรือรายละเอียดออก; meta.total รวมทุกแถวที่คืน. โรงงานที่ยังไม่มีจุดตรวจวัดและโรงงานไม่เข้าข่ายยังแสดงตามสิทธิ์เดิม. industryType ใช้ businessActivity, ลำดับหลัก/ย่อยที่ไม่มีข้อมูลเป็น null และคงค่า EIA/ชื่อโครงการที่บันทึกไว้. industrialEstateName คืนชื่อนิคมจากข้อมูลโรงงานเข้าข่าย หรือ null เมื่อไม่มีข้อมูลหรือไม่เข้าข่าย. ทุก row คืน eligibilityRequest และ canRequestEligibility เพื่อควบคุมปุ่มแจ้งความประสงค์โดยไม่ต้องเดาสถานะจาก client. id เป็นคีย์แถว number|string ที่ไม่เป็น null: ใช้ factories.id เดิม หรือ factory-<factoryId> เมื่อไม่มี master; action และ scope ยังคงใช้ factoryId',
      parameters: operatorFactoryParameters,
      successSchema: schemaRef('OperatorFactoryListResponse'),
      successExamples: {
        assignedFactoryWithoutMaster: {
          summary: 'โรงงานผูกเพิ่มที่ไม่มี factory master ได้คีย์แถวข้อความ',
          value: {
            success: true,
            data: [componentSchemas.OperatorFactoryListRow.example],
            meta: { total: 1 },
          },
        },
      },
    }),
  },
  '/cems-wpms-requests/eligible-factories': {
    get: securedOperation({
      tag: 'ข้อมูลประกอบฟอร์ม',
      summary: 'อ่านโรงงานเข้าข่ายสำหรับเจ้าหน้าที่',
      operationId: 'listOfficerEligibleFactories',
      description:
        'Permission: cems_wpms_requests:view. status อ่านสถานะโรงงานเดียวกับข้อมูลพื้นฐาน: ยกเลิกการเชื่อมต่อ มีลำดับก่อน ซ่อน และ แสดง; หากยังไม่มีสถานะที่บันทึกไว้ใช้ แสดง. ไม่กรองแถวที่ซ่อนหรือยกเลิกการเชื่อมต่อออกจากรายการ. eia, eiaOther และ projectName คงค่าที่บันทึกในข้อมูลโรงงานเข้าข่าย โดยใช้ hasEia เป็นค่า fallback เฉพาะเมื่อไม่มีค่า eia. industrialEstateName คืนชื่อนิคมจากข้อมูลโรงงานเข้าข่าย หรือ null เมื่อไม่มีข้อมูล',
      parameters: operatorFactoryParameters,
      successSchema: schemaRef('ConnectionRequestFactoryTableResponse'),
    }),
  },
  '/cems-wpms-requests/operator-factory-dashboard': {
    get: {
      tags: ['คำขอเชื่อมต่อ'],
      summary: 'Compatibility route ที่ยกเลิกแล้ว',
      operationId: 'deprecatedOperatorFactoryDashboard',
      deprecated: true,
      description: 'ตอบ 404 เสมอ; ใช้ GET /operator-factory-dashboard แทน',
      security: [{ bearerAuth: [] }],
      responses: {
        '401': { $ref: '#/components/responses/Unauthorized' },
        '404': {
          description: 'Compatibility response ที่ชี้ไป route ใหม่',
          content: {
            'application/json': {
              schema: schemaRef('ErrorEnvelope'),
              example: {
                success: false,
                error: {
                  code: 'NOT_FOUND',
                  message: 'Use GET /api/v1/operator-factory-dashboard',
                },
              },
            },
          },
        },
      },
    },
  },
  '/cems-wpms-requests/factories/{factoryId}/general': {
    get: securedOperation({
      tag: 'ข้อมูลประกอบฟอร์ม',
      summary: 'อ่านข้อมูลทั่วไปของโรงงาน',
      operationId: 'getConnectionRequestFactoryGeneral',
      description:
        'Permission: factories:view. ข้อมูลมี 3 ชุด: ทะเบียนต้นทาง Fac60k เป็น read-only ตามเดิม; canonical mode ใช้ข้อมูลทั่วไปปัจจุบันร่วมกันเฉพาะโรงงานเข้าข่ายและ POMS. factoryId และ newRegistrationNo ของโรงงาน Fac60k ใช้ FID/เลขทะเบียนใหม่; oldRegistrationNo ใช้เลขเดิม DISPFACREG/FACREG. formDefaults.factoryRegistrationNo ใช้เลขเดิมเมื่อมี มิฉะนั้นเลขใหม่. แถว DIW รุ่นเก่าที่สลับช่องทะเบียนยัง resolve เลขใหม่จาก source_factory_id โดยไม่ใช้ชื่อบริษัทจับคู่. โรงงานที่ยังไม่เข้าข่ายยังอ่านทะเบียนต้นทางตาม contract เดิม; เพิ่ม eiaOther แบบ optional nullable โดยคง factoryId และ field เดิม',
      successSchema: schemaRef('ConnectionFactoryGeneralResponse'),
      parameters: [factoryIdPathParameter],
    }),
  },
  '/cems-wpms-requests/connected-measurement-points': {
    get: securedOperation({
      tag: 'จุดตรวจวัด',
      summary: 'อ่านจุดที่เชื่อมต่อแล้วผ่าน alias',
      operationId: 'listConnectedMeasurementPointsAlias',
      successSchema: schemaRef('DeviceConfigEmbeddedListResponse'),
      description: `Permission: cems_wpms_requests:view. ${connectedPointNameDescription} ${currentConnectedPointDescription}`,
      parameters: connectedPointFilterParameters,
    }),
  },
  '/cems-wpms-requests/measurement-points': {
    post: securedOperation({
      tag: 'Flow หลัก',
      summary: 'ขอเพิ่มจุดตรวจวัด',
      operationId: 'createMeasurementPointRequest',
      description:
        'Permission: cems_wpms_requests:edit. ห้ามส่ง requestType; backend stamp ADD_MEASUREMENT_POINT. default เป็น PENDING_DESIGN_REVIEW; ผู้มี effective permission ที่เกี่ยวข้องส่ง submissionAction=REQUEST_FACTORY_REVISION หรือ CONNECT ได้ โดย CONNECT ต้องมี direct-connect permission เพิ่ม' +
        ' ' +
        measurementCleanupDescription,
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: schemaRef('AddMeasurementPointRequest'),
            examples: {
              officer: { summary: 'เจ้าหน้าที่ส่งให้โรงงานแก้ไข', value: officerAddPointExample },
              wholeStackExtension: {
                summary: 'อยู่ระหว่างขยายระยะเวลาทั้งปล่อง',
                value: wholeStackExtensionExample,
              },
            },
          },
        },
      },
      successStatus: '201',
      successDescription: 'สร้างคำขอเพิ่มจุดตรวจวัดแล้ว',
      successSchema: schemaRef('ConnectionRequestResponse'),
      focus: true,
      extraResponses: { '503': measurementCleanupFailureResponse },
    }),
  },
  '/cems-wpms-requests/direct-connections': {
    post: securedOperation({
      tag: 'Flow หลัก',
      summary: 'เพิ่มจุดตรวจวัดโดยเจ้าหน้าที่',
      operationId: 'createDirectConnection',
      description:
        'Permission: cems_wpms_requests:direct_connect. ใช้ effective permission และ data scope ล่าสุดโดยไม่จำกัด role หรือ userType หรือภาคตาม role; active eligible factory ต้องอยู่ใน scope; submissionAction=REQUEST_FACTORY_REVISION สร้างสถานะ WAITING_FACTORY_REVISION และ CONNECT สร้างสถานะ CONNECTED. หากไม่ส่ง action/status จะใช้ CONNECTED. เมื่อ CONNECT และ point มี pendingParameters จริง ต้องมีพารามิเตอร์ที่เลือกอย่างน้อย 1 ค่า มิฉะนั้นตอบ 400 VALIDATION_ERROR' +
        ` ${connectionProfileWriteDescription}` +
        ' ' +
        measurementCleanupDescription,
      requestBody: jsonRequestBody(schemaRef('DirectConnectionRequest'), directConnectionExample),
      successStatus: '201',
      successDescription: 'เพิ่มจุดตรวจวัดและบันทึกสถานะที่เลือกแล้ว',
      successSchema: schemaRef('ConnectionRequestResponse'),
      extraResponses: {
        '409': connectionProfileConflictResponse,
        '503': measurementCleanupFailureResponse,
      },
      focus: true,
    }),
  },
  '/cems-wpms-requests/document-images': {
    post: securedOperation({
      tag: 'ข้อมูลประกอบฟอร์ม',
      summary: 'อัปโหลดรูปหรือเอกสารสำหรับฟอร์ม',
      operationId: 'uploadConnectionRequestDocumentImage',
      successSchema: schemaRef('ConnectionRequestDocumentImageUploadResponse'),
      description: `Permission: cems_wpms_requests:edit. ต้องมี file หรือ link อย่างน้อยหนึ่งค่า; file สูงสุด 5 MiB. ${generalUploadPolicyDescription}`,
      requestBody: {
        required: true,
        content: {
          'multipart/form-data': {
            schema: {
              type: 'object',
              additionalProperties: false,
              anyOf: [{ required: ['file'] }, { required: ['link'] }],
              properties: {
                file: {
                  type: 'string',
                  format: 'binary',
                  description: `Optional เมื่อมี link; 1 byte ถึง 5 MiB. ${generalUploadPolicyDescription}`,
                },
                title: {
                  type: 'string',
                  example:
                    CONNECTION_REQUEST_DOCUMENT_TITLE.WPMS_OUTSIDE_FACTORY_DISCHARGE_POINT_PHOTO,
                  description: `Optional; ใช้ ${CONNECTION_REQUEST_DOCUMENT_TITLE.WPMS_OUTSIDE_FACTORY_DISCHARGE_POINT_PHOTO} สำหรับช่องรูปจุดระบายน้ำทิ้ง WPMS; trim แล้วถ้าว่าง/ไม่ส่ง backend ใช้ เอกสารและรูปภาพ`,
                },
                description: { type: 'string', nullable: true },
                link: {
                  type: 'string',
                  format: 'uri',
                  minLength: 1,
                  description: 'Optional เมื่อมี file; ต้องเป็น URL แบบ http หรือ https',
                },
              },
            },
          },
        },
      },
      successStatus: '201',
      successDescription: 'อัปโหลดแล้ว',
    }),
  },
  '/cems-wpms-requests/parameters': {
    post: securedOperation({
      tag: 'Flow หลัก',
      summary: 'ขอเพิ่มพารามิเตอร์ให้จุดเดิม',
      operationId: 'createParameterRequest',
      description:
        'Permission: cems_wpms_requests:edit. ห้ามส่ง requestType; backend stamp ADD_PARAMETER. ต้องมี exactly 1 measurement point พร้อม pointCode เดิม. effective cems_wpms_requests:edit scope ที่ระบุชัดเจน ไม่ใช่ OWN_FACTORY หรือ null ละ details และ measurementInstruments หรือส่ง null ได้โดยไม่จำกัด role หรือ userType; OWN_FACTORY และ edit grant ที่ endpoint ได้เป็น scope null ยังต้องส่งทั้งสองส่วน. โรงงานต้องเป็น active eligible factory ภายใน effective edit scope; OWN_FACTORY ตรวจ assignment ปัจจุบันของโรงงานและนิติบุคคลจริง. Legacy edit grant ที่ endpoint ได้เป็น scope null ใช้ granted view scope เพื่อจำกัดข้อมูลเท่านั้น ไม่ลดรายละเอียดฟอร์ม; ไม่มี data scope ที่ใช้ได้ตอบ 403 FORBIDDEN และโรงงานนอก scope/assignment หรือไม่พบตอบ 404 NOT_FOUND ก่อนสร้างคำขอ. ข้อมูลที่ส่งมาต้องผ่าน validation เดิม; การจับคู่ requestedParameters กับเครื่องมือใช้เมื่อมี measurementInstruments. สร้าง PENDING_DESIGN_REVIEW เหมือนเดิม. เมื่อ CONNECTED ให้รวมพารามิเตอร์เดิมของ active point กับรายการใหม่ ไม่แทนที่รายการเดิม; เก็บลำดับเดิมแล้วต่อท้ายตัวใหม่ ไม่ซ้ำเมื่อแตกต่างเพียงตัวพิมพ์หรือช่องว่างหัวท้าย และแยกหน่วยที่ต่างกัน. เก็บข้อมูลเครื่องมือเดิมที่ยังอยู่ในจุดปัจจุบันแม้ส่งเฉพาะเครื่องมือใหม่หรือละ/ส่ง null ตามสิทธิ์; ถ้าส่งพารามิเตอร์เดิมซ้ำ ใช้ค่าใหม่เฉพาะ field ที่ระบุรวม explicit null และเก็บ field ที่ละไว้ ไม่คืนเครื่องมือของพารามิเตอร์ที่ถูกนำออก. ตัวอย่างเดิม Flow Rate (m3/hr) เพิ่ม NOx (ppm), SO2 (ppm), O2 (%) แล้วจุดปัจจุบันมีครบ 4 ตัว. Response และประวัติคำขอยังคงเป็น snapshot ของคำขอ; การยื่นคำขอยังไม่เปลี่ยน active point. ' +
        `${addParameterOwnershipDescription} ${addParameterEligibilityDescription}`,
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: schemaRef('AddParameterRequest'),
            examples: {
              operator: { summary: 'ผู้ประกอบการ: ส่งครบสองส่วน', value: addParameterExample },
              officer: {
                summary: 'เจ้าหน้าที่: ละ details และ measurementInstruments',
                value: officerAddParameterExample,
              },
              officerPrefill: {
                summary: 'เจ้าหน้าที่: ส่ง details ที่ยังไม่มีรูปทรงปล่อง',
                value: officerPartialDetailsExample,
              },
            },
          },
        },
      },
      successStatus: '201',
      successDescription: 'สร้างคำขอเพิ่มพารามิเตอร์แล้ว',
      successSchema: schemaRef('ConnectionRequestResponse'),
      extraResponses: { '409': addParameterOwnershipConflictResponse },
      focus: true,
    }),
  },
  '/cems-wpms-requests/{id}': {
    get: securedOperation({
      tag: 'คำขอเชื่อมต่อ',
      summary: 'อ่านสรุปคำขอ',
      operationId: 'getConnectionRequestById',
      description: 'Permission: cems_wpms_requests:view',
      parameters: [idPathParameter],
      successSchema: schemaRef('ConnectionRequestResponse'),
    }),
  },
  '/cems-wpms-requests/{id}/detail': {
    get: securedOperation({
      tag: 'คำขอเชื่อมต่อ',
      summary: 'อ่านรายละเอียดเต็มสำหรับ prefill',
      operationId: 'getConnectionRequestDetail',
      description: 'Permission: cems_wpms_requests:view',
      parameters: [idPathParameter],
      successSchema: schemaRef('ConnectionRequestResponse'),
    }),
  },
  '/cems-wpms-requests/{id}/device-configs': {
    get: securedOperation({
      tag: 'ตั้งค่าอุปกรณ์',
      summary: 'อ่านแบบตั้งค่าอุปกรณ์ในคำขอ',
      operationId: 'getConnectionRequestDeviceConfigs',
      successSchema: schemaRef('DeviceConfigFormDetailResponse'),
      description:
        'Permission: cems_wpms_requests:view. ถ้าไม่ส่ง stationId backend ใช้จุดแรกในคำขอ; DCON / Serial ASCII คืน type, protocol, values.slaveId และ rawConfigs.device[].settings ตาม protocol. ' +
        'สำหรับ ADD_PARAMETER ระหว่าง WAITING_CONNECTION ระบบตรวจเจ้าของจุดก่อนโหลดค่าปัจจุบัน หากไม่ตรงตอบ 409 CONFLICT. parameterMappings คงช่องเดิมและเติมแถวว่างให้พารามิเตอร์ใหม่ ส่วน rawConfigs มีเฉพาะค่าที่บันทึกแล้ว เช่น เพิ่ม SO2 (ppm) จากเดิม 3 ช่อง จะเห็น 4 แถวและมีช่องที่บันทึกแล้ว 3 ช่องก่อนบันทึกครั้งแรก. ' +
        serialAndReadFunctionDescription +
        '. ' +
        deviceConfigFormNormalizationDescription,
      extraResponses: { '409': { $ref: '#/components/responses/Conflict' } },
      parameters: [
        idPathParameter,
        stringQuery('stationId', 'เลือกจุดตรวจวัด; optional และยาวไม่เกิน 64', false, 64),
      ],
    }),
    post: securedOperation({
      tag: 'ตั้งค่าอุปกรณ์',
      summary: 'บันทึก config อุปกรณ์ในคำขอ',
      operationId: 'saveConnectionRequestDeviceConfigs',
      successSchema: schemaRef('DeviceConfigPayloadResponse'),
      description:
        requestEditAccessDescription +
        'รับ config เดี่ยว, batch 1-50 หรือ structured form wrapper; คำขอต้องอยู่ WAITING_CONNECTION. ' +
        'ล็อกคำขอและตรวจสถานะซ้ำใน transaction ก่อนแก้ config; หากคำขอถูกยกเลิกหรือพ้น WAITING_CONNECTION ระหว่างบันทึก ตอบ 409 CONFLICT พร้อม error.details.requestId และ currentStatus โดยไม่เปลี่ยน config หรือ channels. ' +
        requestDeviceConfigReplacementDescription +
        '. ' +
        deviceConfigWriteDescription,
      parameters: [idPathParameter],
      requestBody: jsonRequestBody(schemaRef('DeviceConnectionConfigRequest'), {
        ...dconConnectionExample,
        settings: { ...dconConnectionExample.settings, quantity: 4 },
        channels: [{ dataType: 'SO2 (ppm)', addressId: 4, status: 'Normal' }],
      }),
      successStatus: '201',
      extraResponses: {
        '400': deviceConfigBadRequestResponse,
        '409': { $ref: '#/components/responses/Conflict' },
      },
      successDescription: 'บันทึก config แล้ว',
    }),
  },
  '/cems-wpms-requests/{id}/device-configs/{configId}': {
    get: securedOperation({
      tag: 'ตั้งค่าอุปกรณ์',
      summary: 'อ่าน config เดียวในคำขอ',
      operationId: 'getSingleConnectionRequestDeviceConfig',
      successSchema: schemaRef('DeviceConfigFormDetailResponse'),
      description:
        'Permission: cems_wpms_requests:view. อ่าน configId ที่ระบุในคำขอนี้และตัด channel ซ้ำด้วยกติกาเดียวกับฟอร์มรวม; ไม่เปลี่ยนไปเลือก configId อื่น',
      parameters: [idPathParameter, configIdPathParameter],
    }),
  },
  '/cems-wpms-requests/factories/{factoryId}/previous-request': {
    get: securedOperation({
      tag: 'Flow หลัก',
      summary: 'โหลดข้อมูลโรงงานจากคำขอก่อนหน้าสำหรับเติมฟอร์ม',
      operationId: 'getPreviousConnectionRequest',
      description:
        'Permission: cems_wpms_requests:view. ใช้ factoryId ที่บันทึกในคำขอ (trim 1-64 ตัวอักษร; URL-encode หากมี /). เลือกคำขอที่ยังไม่ถูกลบและอ่านได้ตาม owner/data scope เดียวกับ GET /cems-wpms-requests/{id}/form โดย created_at DESC, id DESC ทุกสถานะ/ประเภทคำขอ รวม CEMS/WPMS. คืน snapshot เฉพาะข้อมูลทั่วไป รูปหน้าโรงงาน โลโก้ ผู้ติดต่อ และอีเมลแจ้งเตือนโรงงาน; ไม่สร้างหรือแก้ไขคำขอ. ไม่พบคำขอที่อ่านได้ (รวม factoryId ที่ไม่มีหรืออยู่นอกสิทธิ์) คืน 200 พร้อม hasPreviousRequest=false, sourceRequestId=null, formData=null. นำรูปกลับไปใส่ measurementPoints[].documentsAndImages เมื่อส่งคำขอใหม่',
      parameters: [factoryIdPathParameter],
      successSchema: schemaRef('PreviousConnectionRequestResponse'),
      successExamples: {
        found: { summary: 'พบคำขอก่อนหน้า', value: previousRequestFoundExample },
        notFound: { summary: 'ไม่พบคำขอก่อนหน้า', value: previousRequestEmptyExample },
      },
      focus: true,
    }),
  },
  '/cems-wpms-requests/{id}/form': {
    get: securedOperation({
      tag: 'Flow หลัก',
      summary: 'อ่านข้อมูลลงแบบคำขอเชื่อมต่อ',
      operationId: 'getConnectionRequestForm',
      description:
        'Permission: cems_wpms_requests:view และต้องเข้าถึงคำขอตาม owner/data scope. อ่าน snapshot ของคำขอเพื่อแก้ไข/ตรวจย้อนหลัง; ไม่ใช่ API ข้อมูลปัจจุบัน. คืนเฉพาะ canonical form fields ที่ส่งกลับเข้า PUT endpoint ได้ โดยไม่คืน workflow IDs',
      parameters: [idPathParameter],
      successSchema: schemaRef('ConnectionRequestFormResponse'),
      focus: true,
    }),
    put: securedOperation({
      tag: 'Flow หลัก',
      summary: 'ส่งแบบใหม่หลังถูกแจ้งแก้ไข',
      operationId: 'resubmitConnectionRequestForm',
      description:
        'บันทึก statusHistory[].note เป็น โรงงานแก้ไขข้อมูลและส่งแบบฟอร์มอีกครั้ง โดยไม่ต่อท้ายชื่อ field ภายใน. ' +
        'Permission: cems_wpms_requests:edit ตาม data scope. OWN_FACTORY ต้องได้รับมอบหมายโรงงานผ่าน user_juristics หรือ user_factory_access; createdBy อย่างเดียวไม่ให้สิทธิ์แก้ไข. เจ้าหน้าที่ต้องมี edit scope ครอบคลุมคำขอและผ่าน regionalAccess. ใช้ได้เฉพาะ WAITING_FACTORY_REVISION; factoryId, factoryRegistrationNo, systemType และ requestType ถ้าส่งต้องตรงเดิม. เก็บ createdBy เดิมและบันทึกผู้แก้จริงใน updated_by/ประวัติ. ตรวจสิทธิ์ สถานะและ updatedAt ซ้ำภายใต้ transaction lock. แนะนำส่ง expectedUpdatedAt จาก GET form เพื่อป้องกันฟอร์มเก่าข้ามรอบแก้ไข; ถ้าไม่ส่งยังตรวจการเปลี่ยนระหว่างประมวลผล แต่ไม่ทราบรุ่นที่ client เปิดอ่าน. ข้อมูลเปลี่ยนตอบ 409 CONFLICT พร้อม reason REQUEST_CHANGED. ' +
        resubmitPointReplacementDescription +
        ' ' +
        addParameterOwnershipDescription,
      parameters: [idPathParameter],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: schemaRef('ResubmitConnectionRequest'),
            examples: {
              normal: { summary: 'ส่งแบบแก้ไขที่มีพารามิเตอร์ตรวจวัด', value: addPointExample },
              emptyParameters: {
                summary: 'แก้พิกัดปล่องที่ได้รับการยกเว้นทั้งหมด โดยไม่มีพารามิเตอร์',
                value: resubmitEmptyPointExample,
              },
            },
          },
        },
      },
      successDescription: 'ส่งแบบแก้ไขแล้วและเปลี่ยนเป็น REVISED_PENDING_DESIGN_REVIEW',
      successSchema: schemaRef('ConnectionRequestResponse'),
      extraResponses: {
        '400': {
          description:
            'VALIDATION_ERROR เมื่อ body ไม่ผ่าน schema. BAD_REQUEST เมื่อเปลี่ยน identity ของคำขอหรือสถานะไม่อนุญาต. POINT_CODE_READ_ONLY: รหัสไม่ตรงจุดที่ได้รับรหัสแล้วหรืออ้างจุดเดิมซ้ำ; ใช้ pointCode เดิมจาก GET form. POINT_CODE_IDENTITY_REQUIRED: มีหลายจุดและจับคู่ชื่อไม่ได้; ส่งรหัสเดิมของแต่ละจุดเพื่อยืนยันตัวตน ไม่กำหนดรหัสใหม่เอง',
          content: {
            'application/json': {
              schema: schemaRef('ErrorEnvelope'),
              examples: {
                pointCodeReadOnly: {
                  summary: 'ผู้ประกอบการเปลี่ยนรหัสที่กำหนดแล้วไม่ได้',
                  value: {
                    success: false,
                    error: {
                      code: 'BAD_REQUEST',
                      message:
                        'Assigned measurement point codes cannot be changed during resubmission',
                      details: {
                        path: 'measurementPoints.0.pointCode',
                        reason: 'POINT_CODE_READ_ONLY',
                      },
                    },
                  },
                },
                pointCodeIdentityRequired: {
                  summary: 'ส่งรหัสเดิมเพื่อระบุจุดที่เปลี่ยนชื่อในฟอร์มหลายจุด',
                  value: {
                    success: false,
                    error: {
                      code: 'BAD_REQUEST',
                      message:
                        'Existing point codes are required to identify renamed measurement points',
                      details: {
                        path: 'measurementPoints',
                        reason: 'POINT_CODE_IDENTITY_REQUIRED',
                      },
                    },
                  },
                },
              },
            },
          },
        },
        '409': {
          description:
            'REQUEST_CHANGED: คำขอเปลี่ยนแล้ว ให้โหลดฟอร์มล่าสุดก่อนส่งใหม่. POINT_CODE_RESERVATION_MISMATCH: ทะเบียนของจุดที่จะเก็บหายหรือเจ้าของ/assignment mode ไม่ตรง ให้เจ้าหน้าที่ตรวจทะเบียน; มี path = measurementPoints.i.pointCode, requestId, measurementPointId และ pointCode. REQUEST_POINTS_ALREADY_CONNECTED: จุดเดิมในคำขอมีข้อมูลเชื่อมต่ออ้างอิงอยู่ รวมรายการที่เลิกใช้งานแล้วและจุดที่ต้องการเก็บไว้. POINT_CODE_RELEASE_BLOCKED: รหัสที่จะคืนยังมีผู้ใช้อื่นหรือคืนอย่างปลอดภัยไม่ได้; ให้เจ้าหน้าที่ตรวจข้อมูลอ้างอิงก่อนส่งใหม่. reason อยู่ใน error.details; สองกรณีหลังมี path = measurementPoints และ requestId และอาจมี pointCode เมื่อคืนรหัสไม่ได้. ไม่มี partial update. ' +
            addParameterOwnershipDescription,
          content: {
            'application/json': {
              schema: schemaRef('ErrorEnvelope'),
              examples: {
                addParameterPointOwnershipInvalid: addParameterOwnershipConflictExample,
                requestChanged: {
                  summary: 'คำขอเปลี่ยนแล้ว ให้โหลดฟอร์มล่าสุดก่อนส่งใหม่',
                  value: {
                    success: false,
                    error: {
                      code: 'CONFLICT',
                      message:
                        'Connection request has changed; reload the form before resubmitting',
                      details: { reason: 'REQUEST_CHANGED' },
                    },
                  },
                },
                pointsAlreadyConnected: {
                  summary: 'จุดเดิมในคำขอมีข้อมูลเชื่อมต่ออ้างอิงอยู่ จึงส่งแบบแก้ไขไม่ได้',
                  value: {
                    success: false,
                    error: {
                      code: 'CONFLICT',
                      message: 'Connected measurement points cannot be removed by resubmission',
                      details: {
                        path: 'measurementPoints',
                        reason: 'REQUEST_POINTS_ALREADY_CONNECTED',
                        requestId: 101,
                      },
                    },
                  },
                },
                pointCodeReservationMismatch: {
                  summary: 'ทะเบียนรหัสไม่ตรงกับจุดเดิมที่ต้องเก็บ',
                  value: {
                    success: false,
                    error: {
                      code: 'CONFLICT',
                      message: 'Measurement point code reservation does not match its source point',
                      details: {
                        path: 'measurementPoints.0.pointCode',
                        reason: 'POINT_CODE_RESERVATION_MISMATCH',
                        requestId: 101,
                        measurementPointId: 201,
                        pointCode: 'S1054',
                      },
                    },
                  },
                },
                pointCodeReleaseBlocked: {
                  summary: 'รหัสที่จะคืนยังมีผู้ใช้อื่นหรือคืนอย่างปลอดภัยไม่ได้',
                  value: {
                    success: false,
                    error: {
                      code: 'CONFLICT',
                      message: 'Measurement point code is still referenced and cannot be released',
                      details: {
                        path: 'measurementPoints',
                        reason: 'POINT_CODE_RELEASE_BLOCKED',
                        requestId: 101,
                        pointCode: 'S1054',
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
      focus: true,
    }),
  },
  '/cems-wpms-requests/{id}/review': {
    post: securedOperation({
      tag: 'พิจารณาคำขอ',
      summary: 'อนุมัติแบบหรือแจ้งแก้ไข',
      operationId: 'reviewConnectionRequest',
      description:
        noDeviceSetupApprovalDescription +
        '. ' +
        canceledPointCodeReuseDescription +
        ' ' +
        'Permission: cems_wpms_requests:approve พร้อม data scope. decision REJECT เปลี่ยนเป็น REJECTED ได้จากทุกสถานะ รวม CONNECTED, CANCELED และ REJECTED ซ้ำ โดยไม่บังคับ officerNote/revisionReason (omitted, null หรือข้อความว่างได้). ล็อกคำขอและตรวจ approve scope ซ้ำก่อนบันทึก; นอก scope ตอบ 404 โดยไม่เปลี่ยนสถานะ/ประวัติ. บันทึกสถานะและประวัติ ไม่ยกเลิกการเชื่อมต่อหรือย้อนข้อมูล live ที่เชื่อมต่อแล้ว. คำสั่งอื่นคงข้อจำกัดสถานะเดิม; คำสั่งที่ล่าช้าหลัง REJECTED ตอบ 409 CONFLICT พร้อม error.details.currentStatus = REJECTED ก่อนจองรหัสหรือ activate จุด. ' +
        addParameterOwnershipDescription +
        ' ' +
        requestApprovalAccessDescription +
        ' ' +
        measurementCleanupDescription,
      parameters: [idPathParameter],
      successExamples: noDeviceSetupApprovalExamples,
      requestBody: jsonRequestBody(
        {
          oneOf: [
            {
              type: 'object',
              additionalProperties: false,
              required: ['decision'],
              properties: {
                decision: { ...enumSchema(['APPROVE_DESIGN'], reviewDecisionLabels) },
                officerNote: { type: 'string', maxLength: 1000, nullable: true },
                pointCodeAssignments: {
                  type: 'array',
                  minItems: 1,
                  maxItems: 100,
                  items: schemaRef('PointCodeAssignment'),
                  description:
                    'Optional; omission = AUTO เฉพาะจุดที่ยังไม่มีรหัส. จุดที่มีรหัสแล้วคงรหัสเดิมและไม่ต้องส่ง assignment ซ้ำ. ถ้าส่ง ต้องระบุทุกจุดที่ยังไม่มีรหัสให้ครบและไม่ซ้ำกัน โดยเลือก AUTO หรือ MANUAL_LEGACY ตอน APPROVE_DESIGN',
                },
              },
            },
            {
              type: 'object',
              additionalProperties: false,
              required: ['decision', 'revisionReason'],
              properties: {
                decision: { ...enumSchema(['REQUEST_REVISION'], reviewDecisionLabels) },
                revisionReason: { type: 'string', minLength: 1, maxLength: 2000 },
                officerNote: { type: 'string', maxLength: 2000, nullable: true },
              },
            },
            {
              type: 'object',
              additionalProperties: false,
              required: ['decision'],
              properties: {
                decision: { ...enumSchema(['REJECT'], reviewDecisionLabels) },
                officerNote: { type: 'string', maxLength: 1000, nullable: true },
                revisionReason: { type: 'string', maxLength: 1000, nullable: true },
              },
              example: { decision: 'REJECT' },
            },
          ],
          discriminator: { propertyName: 'decision' },
        },
        {
          decision: 'APPROVE_DESIGN',
          officerNote: null,
          pointCodeAssignments: [
            {
              measurementPointId: 201,
              assignmentMode: 'MANUAL_LEGACY',
              pointCode: 'S1054',
              reason: 'ใช้รหัสเดิมของจุดตรวจวัดเก่าตามทะเบียนโรงงาน',
            },
            {
              measurementPointId: 202,
              assignmentMode: 'AUTO',
            },
          ],
        },
      ),
      extraResponses: {
        '409': addParameterOwnershipConflictResponse,
        '503': measurementCleanupFailureResponse,
      },
    }),
  },
  '/cems-wpms-requests/{id}/status': {
    post: securedOperation({
      tag: 'พิจารณาคำขอ',
      summary: 'เปลี่ยนสถานะหรือแจ้งแก้ไข',
      operationId: 'changeConnectionRequestStatus',
      description:
        noDeviceSetupApprovalDescription +
        '. ' +
        canceledPointCodeReuseDescription +
        ' ' +
        'action RETURN_TO_WAITING_CONNECTION ใช้จาก CONNECTION_CONFIRMED ล้าง confirmedAt และคง connectionDueAt เดิม ค่าเริ่มต้นคืน WAITING_CONNECTION แม้พ้นกำหนดแล้ว เมื่อเปิดการยกเลิกอัตโนมัติ คำขอที่พ้นกำหนดจะเปลี่ยนเป็น CANCELED. ' +
        'ล็อกคำขอและตรวจ approve scope ซ้ำก่อน REJECT; นอก scope ตอบ 404 โดยไม่เปลี่ยนสถานะ/ประวัติ. คำสั่งอื่นที่ล่าช้าหลัง REJECTED ตอบ 409 CONFLICT พร้อม error.details.currentStatus = REJECTED ก่อนจองรหัสหรือ activate จุด. ' +
        'action REJECT เปลี่ยนเป็น REJECTED ได้จากทุกสถานะ รวม CONNECTED, CANCELED และ REJECTED ซ้ำ โดยไม่บังคับ officerNote/revisionReason (omitted, null หรือข้อความว่างได้). ตรวจ approve permission และ data scope เดิม บันทึกสถานะและประวัติ ไม่ยกเลิกการเชื่อมต่อหรือย้อนข้อมูล live ที่เชื่อมต่อแล้ว. ' +
        'Permission: cems_wpms_requests:approve. ใน canonical mode ผู้พิจารณาใช้ action REQUEST_REVISION จาก WAITING_CONNECTION หรือ CONNECTION_CONFIRMED กลับ WAITING_FACTORY_REVISION ได้เฉพาะการเชื่อมต่อครั้งแรกที่ยังไม่มี active connected point และ source revision หายหรือเก่าสำหรับข้อมูลทั่วไปที่ส่งมา; จากนั้นผู้มีสิทธิ์ edit ตาม scope/assignment ของโรงงาน resubmit เพื่อเก็บ revision ใหม่ ทั้ง OPERATOR_FORM และ OFFICER_DIRECT_API โดยคง createdBy เดิม. กรณีอื่นคงข้อจำกัด transition เดิม. ' +
        addParameterOwnershipDescription +
        ' ' +
        requestApprovalAccessDescription +
        ' ' +
        measurementCleanupDescription,
      parameters: [idPathParameter],
      successExamples: noDeviceSetupApprovalExamples,
      requestBody: jsonRequestBody(
        {
          oneOf: [
            {
              type: 'object',
              additionalProperties: false,
              required: ['action'],
              properties: {
                action: { ...enumSchema(['APPROVE_FORM'], statusActionLabels) },
                officerNote: { type: 'string', maxLength: 1000, nullable: true },
                pointCodeAssignments: {
                  type: 'array',
                  minItems: 1,
                  maxItems: 100,
                  items: schemaRef('PointCodeAssignment'),
                  description:
                    'Optional; omission = AUTO เฉพาะจุดที่ยังไม่มีรหัส. จุดที่มีรหัสแล้วคงรหัสเดิมและไม่ต้องส่ง assignment ซ้ำ. ถ้าส่ง ต้องระบุทุกจุดที่ยังไม่มีรหัสให้ครบและไม่ซ้ำกัน โดยเลือก AUTO หรือ MANUAL_LEGACY ตอน APPROVE_FORM',
                },
              },
            },
            {
              type: 'object',
              additionalProperties: false,
              required: ['action', 'revisionReason'],
              properties: {
                action: { ...enumSchema(['REQUEST_REVISION'], statusActionLabels) },
                revisionReason: { type: 'string', minLength: 1, maxLength: 2000 },
                officerNote: { type: 'string', maxLength: 2000, nullable: true },
              },
            },
            {
              type: 'object',
              additionalProperties: false,
              required: ['action', 'revisionReason'],
              properties: {
                action: { ...enumSchema(['RETURN_TO_WAITING_CONNECTION'], statusActionLabels) },
                revisionReason: { type: 'string', minLength: 1, maxLength: 2000 },
                officerNote: { type: 'string', maxLength: 2000, nullable: true },
              },
            },
            {
              type: 'object',
              additionalProperties: false,
              required: ['action'],
              properties: {
                action: { ...enumSchema(['REJECT'], statusActionLabels) },
                officerNote: { type: 'string', maxLength: 1000, nullable: true },
                revisionReason: { type: 'string', maxLength: 1000, nullable: true },
              },
              example: { action: 'REJECT' },
            },
          ],
          discriminator: { propertyName: 'action' },
        },
        {
          action: 'APPROVE_FORM',
          officerNote: 'ตรวจข้อมูลครบแล้ว',
          pointCodeAssignments: [
            {
              measurementPointId: 201,
              assignmentMode: 'MANUAL_LEGACY',
              pointCode: 'P0188',
              reason: 'ใช้รหัสเดิมของจุดตรวจวัดเก่า',
            },
          ],
        },
      ),
      extraResponses: {
        '409': addParameterOwnershipConflictResponse,
        '503': measurementCleanupFailureResponse,
      },
    }),
  },
  '/cems-wpms-requests/{id}/cancel': {
    post: securedOperation({
      tag: 'คำขอเชื่อมต่อ',
      summary: 'ผู้ประกอบการยกเลิกคำขอ',
      operationId: 'cancelConnectionRequest',
      description:
        requestEditAccessDescription +
        'รองรับเฉพาะ OPERATOR_FORM. ' +
        `ยกเลิกได้ทุกขั้นตอนก่อนสถานะปลายทาง: ${CANCELLABLE_CONNECTION_REQUEST_STATUSES.join(', ')}. ` +
        'CONNECTED (เชื่อมต่อแล้ว) และ CANCELED (ยกเลิก) ตอบ 409 CONFLICT รวมถึงการยกเลิกซ้ำ; ไม่เปลี่ยนข้อมูลหรือเพิ่มประวัติซ้ำ. ' +
        'ตรวจสิทธิ์และสถานะซ้ำหลัง lock แถวใน transaction; ไม่ลบข้อมูลคำขอหรือข้อมูลประกอบ. ' +
        canceledPointCodeReuseDescription,
      parameters: [idPathParameter],
      requestBody: jsonRequestBody(
        {
          type: 'object',
          additionalProperties: false,
          properties: {
            reason: {
              type: 'string',
              maxLength: 1000,
              nullable: true,
              description: 'ไม่บังคับ; trim ก่อนตรวจความยาวและบันทึก ค่าว่างหรือไม่ส่งเป็น null',
            },
          },
        },
        { reason: 'ยุติโครงการติดตั้งระบบตรวจวัด' },
      ),
      successDescription:
        'ยกเลิกคำขอสำเร็จ คืน full connection-request DTO ที่ status เป็น CANCELED',
      successSchema: schemaRef('CancelConnectionRequestResponse'),
      successExamples: {
        canceled: {
          summary: 'คำขอหลังยกเลิก (แสดงเฉพาะ field สำคัญ)',
          value: {
            success: true,
            data: {
              id: 101,
              requestNo: 'CEMS-0001/2569',
              requestType: 'NEW_CONNECTION',
              submissionSource: 'OPERATOR_FORM',
              status: 'CANCELED',
              statusLabel: 'ยกเลิก',
              revisionReason: 'ยุติโครงการติดตั้งระบบตรวจวัด',
              statusHistory: [
                {
                  status: 'CANCELED',
                  statusLabel: 'ยกเลิก',
                  note: 'ยุติโครงการติดตั้งระบบตรวจวัด',
                  changedById: 42,
                  changedAt: '2026-09-13T03:00:00.000Z',
                  isTerminal: true,
                },
              ],
            },
          },
        },
      },
      extraResponses: {
        '409': {
          description:
            'CONNECTED หรือ CANCELED: error.details มี currentStatus และ allowedStatuses; OFFICER_DIRECT_API: มี submissionSource. ให้ refresh และไม่ retry อัตโนมัติ',
          content: {
            'application/json': {
              schema: schemaRef('ErrorEnvelope'),
              example: {
                success: false,
                error: {
                  code: 'CONFLICT',
                  message: 'Connection request cannot be canceled from its current status',
                  details: {
                    currentStatus: 'CANCELED',
                    allowedStatuses: [...CANCELLABLE_CONNECTION_REQUEST_STATUSES],
                  },
                },
              },
            },
          },
        },
      },
    }),
  },
  '/cems-wpms-requests/{id}/confirm-connection': {
    post: securedOperation({
      tag: 'ตั้งค่าอุปกรณ์',
      summary: 'บันทึกหรือยืนยันการเชื่อมต่อ',
      operationId: 'confirmConnectionRequestConnection',
      description:
        requestEditAccessDescription +
        'ใช้ได้ใน WAITING_CONNECTION โดย SAVE คงสถานะรอ ส่วน CONFIRM เปลี่ยนเป็น CONNECTION_CONFIRMED และต้องมี connectionDueAt ค่าเริ่มต้น CONNECTION_REQUEST_AUTO_CANCEL_ENABLED=false อนุญาตให้ยืนยันได้แม้พ้นกำหนด 30 วัน เมื่อเปิดเป็น true และ confirmedAt เกิน connectionDueAt จะตอบ 400 BAD_REQUEST หากละ confirmedAt ใช้เวลาปัจจุบันของ Backend. ' +
        connectionProfileWriteDescription +
        ' ' +
        addParameterOwnershipDescription,
      extraResponses: { '409': connectionProfileAndParameterConflictResponse },
      parameters: [idPathParameter],
      requestBody: jsonRequestBody(
        {
          type: 'object',
          additionalProperties: false,
          properties: {
            action: {
              ...enumSchema(['SAVE', 'CONFIRM'], confirmActionLabels, undefined, {
                default: 'CONFIRM',
              }),
            },
            confirmedAt: { type: 'string', format: 'date-time' },
            note: { type: 'string', maxLength: 1000, nullable: true },
          },
        },
        { action: 'CONFIRM', note: null },
      ),
    }),
  },
  '/cems-wpms-requests/{id}/verify-connection': {
    post: securedOperation({
      tag: 'พิจารณาคำขอ',
      summary: 'เจ้าหน้าที่ตรวจยืนยันการเชื่อมต่อ',
      operationId: 'verifyConnectionRequestConnection',
      description:
        'Permission: cems_wpms_requests:approve' +
        ` ${connectionProfileWriteDescription} ${addParameterOwnershipDescription} ${addParameterEligibilityDescription}` +
        ' ' +
        requestApprovalAccessDescription +
        ' ' +
        measurementCleanupDescription +
        ' ' +
        addedParameterCleanupDescription,
      extraResponses: {
        '409': connectionProfileAndParameterConflictResponse,
        '503': parameterMeasurementCleanupFailureResponse,
      },
      parameters: [idPathParameter],
      requestBody: jsonRequestBody(
        {
          type: 'object',
          additionalProperties: false,
          properties: {
            verifiedAt: { type: 'string', format: 'date-time' },
            note: { type: 'string', maxLength: 1000, nullable: true },
          },
        },
        { note: 'ตรวจสอบข้อมูลทดสอบแล้ว' },
      ),
    }),
  },
  '/connected-measurement-points': {
    get: securedOperation({
      tag: 'จุดตรวจวัด',
      summary: 'อ่านจุดที่เชื่อมต่อแล้ว',
      operationId: 'listConnectedMeasurementPoints',
      successSchema: schemaRef('DeviceConfigEmbeddedListResponse'),
      description: `Permission: cems_wpms_requests:view. ${connectedPointNameDescription} ${currentConnectedPointDescription}`,
      parameters: connectedPointFilterParameters,
    }),
  },
  '/connected-measurement-points/factories/{factoryId}': {
    get: securedOperation({
      tag: 'จุดตรวจวัด',
      summary: 'อ่านจุดที่เชื่อมต่อแล้วของโรงงาน',
      operationId: 'listConnectedMeasurementPointsForFactory',
      successSchema: schemaRef('DeviceConfigEmbeddedListResponse'),
      description: `Permission: cems_wpms_requests:view. ${connectedPointNameDescription} ${currentConnectedPointDescription}`,
      parameters: [factoryIdPathParameter],
    }),
  },
  '/connected-measurement-points/{stationId}/requests': {
    get: securedOperation({
      tag: 'จุดตรวจวัด',
      summary: 'อ่านประวัติคำขอของจุดตรวจวัด',
      operationId: 'listRequestsForConnectedMeasurementPoint',
      successSchema: schemaRef('DeviceConfigEmbeddedListResponse'),
      description: 'Permission: cems_wpms_requests:view',
      parameters: [stationIdPathParameter],
    }),
  },
  '/connected-measurement-points/{stationId}/parameter-form': {
    get: securedOperation({
      tag: 'ข้อมูลประกอบฟอร์ม',
      summary: 'อ่าน prefill ฟอร์มเพิ่มพารามิเตอร์',
      operationId: 'getAddParameterFormDetail',
      description: `Permission: cems_wpms_requests:view. ${currentConnectedPointDescription} ${currentParameterFormDescription}`,
      successSchema: schemaRef('AddParameterFormResponse'),
      parameters: [stationIdPathParameter],
    }),
  },
  '/connected-measurement-points/{stationId}/device-configs': {
    get: securedOperation({
      tag: 'ตั้งค่าอุปกรณ์',
      summary: 'อ่าน config ปัจจุบันของจุดตรวจวัด',
      operationId: 'getCurrentConnectedPointDeviceConfigs',
      description: `Permission: cems_wpms_requests:view. ${currentDeviceConfigDescription}`,
      successSchema: currentDeviceConfigFormSchema,
      parameters: [stationIdPathParameter],
    }),
    post: securedOperation({
      tag: 'ตั้งค่าอุปกรณ์',
      summary: 'แทนที่ config ปัจจุบันของจุดตรวจวัด',
      operationId: 'saveCurrentConnectedPointDeviceConfigs',
      successSchema: schemaRef('DeviceConfigPayloadResponse'),
      description:
        requestEditAccessDescription +
        'stationId ต้องตรงกับ path. ทุก channel ต้องอยู่ในพารามิเตอร์ live ที่อนุมัติแล้ว; ช่องเก่าตอบ 400 BAD_REQUEST. ตรวจซ้ำภายใต้ lock และตอบ 409 CONFLICT หากสถานะเปลี่ยนระหว่างบันทึก. ' +
        deviceConfigWriteDescription,
      parameters: [stationIdPathParameter],
      requestBody: jsonRequestBody(
        schemaRef('DeviceConnectionConfigRequest'),
        dconConnectionExample,
      ),
      successStatus: '201',
      extraResponses: {
        '400': deviceConfigBadRequestResponse,
        '409': {
          description: 'พารามิเตอร์จุดตรวจวัดเปลี่ยนก่อนบันทึก config; refresh และตั้งค่าใหม่',
        },
      },
      successDescription: 'แทนที่ config แล้ว',
    }),
  },
  '/connected-measurement-points/{stationId}/{buddhistYear}/requests': {
    get: securedOperation({
      tag: 'จุดตรวจวัด',
      summary: 'อ่านประวัติคำขอของ annual point code (proxy-decoded path)',
      operationId: 'listRequestsForAnnualConnectedMeasurementPoint',
      successSchema: schemaRef('DeviceConfigEmbeddedListResponse'),
      description:
        'Permission: cems_wpms_requests:view. Compatibility path เมื่อ reverse proxy ถอด %2F ในรหัส เช่น CEMS-0001/2569 ก่อนส่งถึง Express',
      parameters: [annualStationIdPathParameter, buddhistYearPathParameter],
    }),
  },
  '/connected-measurement-points/{stationId}/{buddhistYear}/parameter-form': {
    get: securedOperation({
      tag: 'ข้อมูลประกอบฟอร์ม',
      summary: 'อ่าน prefill เพิ่มพารามิเตอร์ของ annual point code (proxy-decoded path)',
      operationId: 'getAnnualAddParameterFormDetail',
      description: `Permission: cems_wpms_requests:view. Compatibility path สำหรับ annual point code ที่ถูกแยกเป็น 2 path segments. ${currentConnectedPointDescription} ${currentParameterFormDescription}`,
      successSchema: schemaRef('AddParameterFormResponse'),
      parameters: [annualStationIdPathParameter, buddhistYearPathParameter],
    }),
  },
  '/connected-measurement-points/{stationId}/{buddhistYear}/device-configs': {
    get: securedOperation({
      tag: 'ตั้งค่าอุปกรณ์',
      summary: 'อ่าน config ของ annual point code (proxy-decoded path)',
      operationId: 'getAnnualConnectedPointDeviceConfigs',
      description: `Permission: cems_wpms_requests:view. Compatibility path สำหรับ annual point code ที่ถูกแยกเป็น 2 path segments. ${currentDeviceConfigDescription}`,
      successSchema: currentDeviceConfigFormSchema,
      parameters: [annualStationIdPathParameter, buddhistYearPathParameter],
    }),
    post: securedOperation({
      tag: 'ตั้งค่าอุปกรณ์',
      summary: 'แทนที่ config ของ annual point code (proxy-decoded path)',
      operationId: 'saveAnnualConnectedPointDeviceConfigs',
      successSchema: schemaRef('DeviceConfigPayloadResponse'),
      description:
        requestEditAccessDescription +
        'Middleware ประกอบ stationId/buddhistYear กลับเป็น annual point code ก่อนตรวจ body. stationId ต้องตรงกับ path. ทุก channel ต้องอยู่ในพารามิเตอร์ live ที่อนุมัติแล้ว; ช่องเก่าตอบ 400 BAD_REQUEST. ตรวจซ้ำภายใต้ lock และตอบ 409 CONFLICT หากสถานะเปลี่ยนระหว่างบันทึก. ' +
        deviceConfigWriteDescription,
      parameters: [annualStationIdPathParameter, buddhistYearPathParameter],
      requestBody: jsonRequestBody(
        schemaRef('DeviceConnectionConfigRequest'),
        annualDeviceConnectionExample,
      ),
      successStatus: '201',
      extraResponses: {
        '400': deviceConfigBadRequestResponse,
        '409': {
          description: 'พารามิเตอร์จุดตรวจวัดเปลี่ยนก่อนบันทึก config; refresh และตั้งค่าใหม่',
        },
      },
      successDescription: 'แทนที่ config แล้ว',
    }),
  },
  '/parameter-values/tables': {
    get: securedOperation({
      tag: 'ทดสอบข้อมูล',
      summary: 'อ่านรายชื่อตารางข้อมูลที่มีสิทธิ์',
      operationId: 'listParameterValueTables',
      description: 'Permission: cems_wpms_requests:view; ไม่มี input',
    }),
  },
  '/parameter-values/connection-test': {
    get: securedOperation({
      tag: 'ทดสอบข้อมูล',
      summary: 'อ่านข้อมูลล่าสุดไม่เกิน 10 แถวตาม protocol เพื่อทดสอบการเชื่อมต่อ',
      operationId: 'getParameterConnectionTest',
      description:
        'Permission: operator ใช้ cems_wpms_requests:view ตามขอบเขตเดิม; officer/admin ต้องมี cems_wpms_requests:approve และใช้ scope ของ approve เท่านั้น ไม่ fallback ไปหา scope ของ view แม้ view จะกว้างกว่า และไม่ต้องมี view เพิ่มสำหรับ endpoint นี้. citizen/ประเภทบัญชีอื่นหรือเจ้าหน้าที่มีแค่ view ตอบ 403 FORBIDDEN. เจ้าหน้าที่อ่าน current connected point ในขอบเขตอนุมัติ หรือจุดในคำขอ WAITING_CONNECTION / CONNECTION_CONFIRMED ที่ยังไม่ถูกลบและอยู่ในขอบเขตอนุมัติ; ผู้ประกอบการคง current connected point / WAITING_CONNECTION เดิม. scope อนุมัติรองรับ ALL, IN_REGION, IN_PROVINCE, IN_ESTATE, FACTORY_TYPE_88; ขาด scope หรือค่าพื้นที่ที่จำเป็นไม่ให้สิทธิ์. จุดระหว่างคำขอใช้ request factory snapshot ตามขอบเขตเดียวกับการอนุมัติ ทั้งตรวจ station อ่าน registered parameters และเลือก saved active device_connection_configs ด้วย scope เดียวกัน. จุดระหว่างคำขอรองรับชื่อหรือรหัสพื้นที่ตาม snapshot; current connected point สำหรับ IN_REGION ต้องใช้ค่า region ที่ตรงกับข้อมูลภาคปัจจุบัน ไม่มีการแปลงรหัสภาคจาก snapshot อัตโนมัติ และรหัสที่เทียบไม่ได้ตอบ 403 FORBIDDEN. config ของ current connected point ต้องมี request_id เป็น null; config ของคำขอต้องอ้างอิง snapshot ที่เข้าถึงได้. MODBUS_RTU, MODBUS_TCP หรือ DCON_ASCII (DCON) อ่าน <stationId>_data_real และ meta.interval=real; protocol อื่น (POMS_BOX, MSSQL, MYSQL) หรือไม่มี config ใช้ <stationId>_data_1m และ meta.interval=1m. ถ้ามีหลาย protocol และอย่างน้อยหนึ่ง config ใช้ realtime ให้เลือก real. อ่านล่าสุดไม่เกิน 10 แถว เรียง cdate DESC, ctime DESC และ map values/statuses ด้วยชื่อพารามิเตอร์พร้อมหน่วย. ไม่มีตารางที่เลือกตอบ 404 โดยไม่ fallback ไปอ่าน interval อื่น; ตารางว่างคืน [] และ count=0. ไม่มี query เพิ่มให้เลือก interval. สิทธิ์นี้ไม่ขยายไปยังการแก้/ทดสอบ config หรือ raw/latest/tables endpoints',
      parameters: [parameterValueStationIdQuery],
      successSchema: schemaRef('ParameterConnectionTestResponse'),
      successExamples: {
        celsiusUnitAlias: {
          summary: 'Temp. (C°) อ่าน temp_units=DegC หรือ °C ได้ โดยคงชื่อที่ลงทะเบียนและค่าต้นทาง',
          value: {
            success: true,
            data: [
              {
                timestamp: '2026-11-11 11:32:00',
                values: { 'Temp. (C°)': '90.15' },
                statuses: { 'Temp. (C°)': 'Ok' },
              },
            ],
            meta: {
              stationId: 'S2004',
              interval: '1m',
              schemaName: 'ingest',
              tableName: 'S2004_data_1m',
              count: 1,
              registeredParameters: ['Temp. (C°)'],
            },
          },
        },
        mixedParameterFamilies: {
          summary:
            'CO2 แยก ppm/% และ PM2.5/pH: ไม่ผสมค่า generic กับสถานะ dedicated ของแถวเดียวกัน',
          value: {
            success: true,
            data: [
              {
                timestamp: '2026-10-26 10:15:00',
                values: {
                  'CO2 (ppm)': null,
                  'CO2 (%)': '0.04',
                  'PM2.5 (µg/m3)': 0,
                  pH: '7.2',
                },
                statuses: {
                  'CO2 (ppm)': 'Maintenance',
                  'CO2 (%)': 'Normal',
                  'PM2.5 (µg/m3)': 'Calibration',
                  pH: 'Normal',
                },
              },
              {
                timestamp: '2026-10-26 10:14:00',
                values: {
                  'CO2 (ppm)': '420.0',
                  'CO2 (%)': null,
                  'PM2.5 (µg/m3)': null,
                  pH: null,
                },
                statuses: {
                  'CO2 (ppm)': 'Normal',
                  'CO2 (%)': null,
                  'PM2.5 (µg/m3)': null,
                  pH: null,
                },
              },
            ],
            meta: {
              stationId: 'S2003',
              interval: 'real',
              schemaName: 'ingest',
              tableName: 'S2003_data_real',
              count: 2,
              registeredParameters: ['CO2 (ppm)', 'CO2 (%)', 'PM2.5 (µg/m3)', 'pH'],
            },
          },
        },
        latestRealtimeRows: {
          summary: 'ตัวอย่าง MODBUS_RTU, MODBUS_TCP หรือ DCON_ASCII มีข้อมูล realtime 1 แถว',
          value: {
            success: true,
            data: [
              {
                timestamp: '2026-10-21 10:15:00',
                values: { 'CO (ppm)': '12.5', 'NOx (ppm)': '88.2' },
                statuses: { 'CO (ppm)': 'Ok', 'NOx (ppm)': 'Shut Down' },
              },
            ],
            meta: {
              stationId: 'S2003',
              interval: 'real',
              schemaName: 'ingest',
              tableName: 'S2003_data_real',
              count: 1,
              registeredParameters: ['CO (ppm)', 'NOx (ppm)'],
            },
          },
        },
        latestMinuteRows: {
          summary: 'ตัวอย่าง protocol อื่นหรือไม่มี config มีข้อมูลรายนาที 1 แถว',
          value: {
            success: true,
            data: [
              {
                timestamp: '2026-10-19 10:15:00',
                values: { 'CO (ppm)': '12.5', 'NOx (ppm)': '88.2' },
                statuses: { 'CO (ppm)': 'Ok', 'NOx (ppm)': 'Shut Down' },
              },
            ],
            meta: {
              stationId: 'S2003',
              interval: '1m',
              schemaName: 'ingest',
              tableName: 'S2003_data_1m',
              count: 1,
              registeredParameters: ['CO (ppm)', 'NOx (ppm)'],
            },
          },
        },
      },
    }),
  },
  '/parameter-values/latest': {
    get: securedOperation({
      tag: 'ทดสอบข้อมูล',
      summary: 'อ่าน raw row ล่าสุด',
      operationId: 'getLatestParameterValue',
      description: 'Permission: cems_wpms_requests:view',
      parameters: [
        parameterValueStationIdQuery,
        enumQuery(
          'interval',
          ['real', '1m', '5m', '60m', '1day', 'test'],
          'ช่วงข้อมูล',
          false,
          'real',
        ),
      ],
    }),
  },
  '/parameter-values': {
    get: securedOperation({
      tag: 'ทดสอบข้อมูล',
      summary: 'อ่าน raw rows ตามช่วงวัน',
      operationId: 'listParameterValues',
      description: 'Permission: cems_wpms_requests:view; startDate ต้องไม่เกิน endDate',
      parameters: [
        parameterValueStationIdQuery,
        enumQuery(
          'interval',
          ['real', '1m', '5m', '60m', '1day', 'test'],
          'ช่วงข้อมูล',
          false,
          'real',
        ),
        {
          name: 'startDate',
          in: 'query',
          required: true,
          description: 'วันเริ่มต้องเป็นวันที่จริงตามปฏิทินคริสต์ศักราช YYYY-MM-DD (ปี 0001–9999)',
          schema: { type: 'string', format: 'date', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
          example: '2026-08-08',
        },
        {
          name: 'endDate',
          in: 'query',
          required: true,
          description:
            'วันสิ้นสุดต้องเป็นวันที่จริงตามปฏิทินคริสต์ศักราช YYYY-MM-DD (ปี 0001–9999) และต้องไม่น้อยกว่า startDate',
          schema: { type: 'string', format: 'date', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
          example: '2026-08-08',
        },
      ],
    }),
  },
  '/device-connections/test-connection': {
    post: securedOperation({
      tag: 'ทดสอบข้อมูล',
      summary: 'ตรวจ schema และสิทธิ์ของ config ก่อนบันทึก (MOCK)',
      operationId: 'testDeviceConnection',
      description:
        'Permission: cems_wpms_requests:edit. รับ config เดี่ยวเท่านั้น ไม่รับ batch/wrapper. ปัจจุบันตรวจ schema และ station scope แต่ยังไม่เชื่อมต่อ transport/database จริง',
      requestBody: jsonRequestBody(schemaRef('DeviceConnectionConfig'), deviceConnectionExample),
      successDescription: 'ผ่านการตรวจแบบ mock',
      successSchema: schemaRef('DeviceConnectionTestResponse'),
      focus: true,
    }),
  },
};
for (const [path, method] of [
  ['/cems-wpms-requests', 'post'],
  ['/cems-wpms-requests/measurement-points', 'post'],
  ['/cems-wpms-requests/direct-connections', 'post'],
  ['/cems-wpms-requests/parameters', 'post'],
  ['/cems-wpms-requests/{id}/form', 'put'],
]) {
  const operation = connectionRequestPaths[path]?.[method] as OpenApiObject | undefined;
  if (operation) describeFactoryAreaWriteOperation(operation);
}

const formResponse = (
  (connectionRequestPaths['/cems-wpms-requests/{id}/form'].get as OpenApiObject)
    .responses as OpenApiObject
)['200'] as OpenApiObject;
const formResponseContent = (formResponse.content as OpenApiObject)[
  'application/json'
] as OpenApiObject;
formResponseContent.examples = {
  verifiedAreaNames: {
    summary: 'เติมช่องชื่อว่างจากพื้นที่ใน address เดิม โดยคงช่องรหัส null',
    value: { success: true, data: componentSchemas.ConnectionRequestForm.example },
  },
};

export const connectionRequestsOpenApiDocument: OpenApiObject = {
  openapi: '3.0.3',
  info: {
    title: 'POMS — API หน้าขอเชื่อมต่อ',
    version: '1.0.0',
    description:
      'OpenAPI สำหรับ 34 canonical route signatures ของเมนูขอเชื่อมต่อ โดยขยาย optional buddhistYear compatibility path เป็น 39 operations เพื่อให้ทดสอบ annual point code ได้ทั้งแบบ encode %2F และแบบ proxy-decoded; ใน canonical set มี 34 operations ที่ใช้งานได้ และ 1 compatibility route ที่ตอบ 404 เสมอ\n\nทุก API ต้องใช้ Bearer JWT. กด Authorize แล้วใส่ token (ไม่ต้องพิมพ์คำว่า Bearer หาก UI เติมให้อัตโนมัติ) ก่อนใช้ Try it out. ห้ามใช้ production secrets ในตัวอย่างทดสอบ',
  },
  servers: [
    {
      url: env.API_PREFIX,
      description: 'POMS API prefix ของ environment ปัจจุบัน',
    },
  ],
  tags: [
    { name: 'Flow หลัก', description: '4 flow ที่หน้าแบบคำขอใช้งานโดยตรง' },
    { name: 'คำขอเชื่อมต่อ', description: 'รายการ รายละเอียด และการจัดการคำขอ' },
    { name: 'ข้อมูลประกอบฟอร์ม', description: 'โรงงาน prefill และไฟล์แนบ' },
    { name: 'พิจารณาคำขอ', description: 'งานอนุมัติ แจ้งแก้ไข และยืนยันโดยเจ้าหน้าที่' },
    { name: 'จุดตรวจวัด', description: 'ข้อมูลจุดตรวจวัดที่เชื่อมต่อแล้ว' },
    { name: 'ตั้งค่าอุปกรณ์', description: 'อ่านและบันทึก device config' },
    { name: 'ทดสอบข้อมูล', description: 'API ตรวจข้อมูลและ config หลังกรอกแบบ' },
  ],
  paths: connectionRequestPaths,
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Access token จากระบบ POMS',
      },
    },
    schemas: componentSchemas,
    responses: {
      BadRequest: {
        description: 'Payload/query/path ไม่ผ่าน validation หรือ business state ไม่ถูกต้อง',
        content: { 'application/json': { schema: schemaRef('ErrorEnvelope') } },
      },
      Unauthorized: {
        description: 'ไม่มี Bearer token หรือ token ใช้ไม่ได้',
        content: { 'application/json': { schema: schemaRef('ErrorEnvelope') } },
      },
      Forbidden: {
        description: 'ไม่มี permission หรือข้อมูลอยู่นอก scope/assignment',
        content: { 'application/json': { schema: schemaRef('ErrorEnvelope') } },
      },
      NotFound: {
        description: 'ไม่พบ resource หรือ active eligible factory ภายใน scope',
        content: { 'application/json': { schema: schemaRef('ErrorEnvelope') } },
      },
      Conflict: {
        description: 'ข้อมูลขัดแย้ง เช่น pointCode ซ้ำ หรือสถานะไม่รองรับ action',
        content: { 'application/json': { schema: schemaRef('ErrorEnvelope') } },
      },
    },
  },
};
