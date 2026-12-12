import type { PublicFactoryMapPointDTO } from '../connection-requests/connection-requests.types';
import type {
  CalendarStatusDetailsResultDTO,
  CalendarStatusResultDTO,
  MeasurementStatisticsResultDTO,
} from '../parameter-values/parameter-values.types';

type Schema = Record<string, unknown>;
const ref = (name: string): Schema => ({ $ref: `#/components/schemas/${name}` });
const text = { type: 'string' };
const date = { type: 'string', format: 'date' };
const count = { type: 'integer', minimum: 0 };
const percent = { type: 'number', minimum: 0, maximum: 100 };
const nullablePercent = { ...percent, nullable: true };
const dailyCompleteness = {
  ...nullablePercent,
  description:
    'ร้อยละคู่พารามิเตอร์ที่แสดง–ชั่วโมงที่ส่งตรงเวลาเท่านั้น เฉพาะ Normal/Ok (code 1) ที่มีค่าตัวเลขตรงหน่วย; สถานะอื่นไม่นับแม้มีค่า 0; ตัด Shut Down (code 6) ออกจากทั้งตัวตั้งและตัวหาร รวมส่งช้า ค่า 0 และสถานะที่ไม่มีค่าตัวเลข; วันย้อนหลังใช้ฐาน 24 ชั่วโมงต่อพารามิเตอร์แล้วหักชั่วโมง Shut Down; วันปัจจุบันใช้เฉพาะชั่วโมงที่จบแล้วตาม Asia/Bangkok แล้วหักชั่วโมง Shut Down; แต่ละ parameter-hour ใช้สถานะล่าสุดตามแถวที่เลือกแสดงในตาราง และไม่หักชั่วโมงซ้ำ; ชั่วโมงที่ไม่มีข้อมูลยังอยู่ในตัวหาร; ทุกอุปกรณ์ส่งได้ถึงสิ้นสุดชั่วโมงถัดจากรอบตรวจวัด ก่อนต้นรอบ + 2 ชั่วโมง; เช่น Normal ส่งตรงเวลา 5 ชั่วโมงและ Shut Down 8 ชั่วโมงจาก 13 ชั่วโมงที่จบแล้ว ได้ 5 / (13 - 8) = 100%; ใช้เปอร์เซ็นต์เดียวกันสำหรับ lowData/lowDataDays/lowData details; ไม่มี expected buckets คืน null รวมวันที่เป็น Shut Down ครบทุกชั่วโมง',
};
const lateCompleteness = {
  ...nullablePercent,
  description:
    'ร้อยละคู่พารามิเตอร์–ชั่วโมงที่ส่งช้าเฉพาะ Normal/Ok (code 1) ที่มีค่าตัวเลขตรงหน่วย สถานะอื่นไม่นับแม้มีค่า 0 และไม่มีรายการตรงเวลาที่นับได้ใน bucket เดียวกัน; ตัด Shut Down (code 6) ออกจากทั้งตัวตั้งและตัวหาร รวมค่า 0 และสถานะที่ไม่มีค่าตัวเลข โดยใช้สถานะล่าสุดของแต่ละ parameter-hour ตามแถวที่เลือกแสดง; เส้นตายคือก่อนต้นรอบ + 2 ชั่วโมงสำหรับทุกอุปกรณ์ ใช้ฐานหลังหัก Shut Down เดียวกับเปอร์เซ็นต์ส่งตรงเวลา ทั้งวันนี้และวันย้อนหลังแยกจากเปอร์เซ็นต์หลัก; บวกกับเปอร์เซ็นต์ส่งตรงเวลาได้ยอดรับรวมของ Normal/Ok; ไม่มี expected buckets คืน null',
};
const array = (items: Schema): Schema => ({ type: 'array', items });
const object = (
  properties: Record<string, Schema>,
  required = Object.keys(properties),
): Schema => ({
  type: 'object',
  required,
  properties,
});
const valueDefinitions = { type: 'object', additionalProperties: true };
const status = {
  type: 'string',
  enum: ['normal', 'lateData', 'warning', 'exceeded', 'insufficient', 'noData', 'invalid'],
  description:
    'ค่าปกติและข้อความสถานะเครื่องเช่น Shut Down ที่ส่งล่าช้าใช้ lateData โดยคง displayValue เดิม; source NoData (code 0) คง noData; ค่าที่มีระดับมลพิษใช้ exceeded > warning > lateData > normal โดยไม่กลบค่าผิดรูปแบบหรือ insufficient; ทุกอุปกรณ์ส่งได้ถึงสิ้นสุดชั่วโมงถัดไป เช่นรอบ 09:00 ส่งได้ถึง 10:59:59.999 และตั้งแต่ 11:00:00 เป็น lateData',
};
const pollutionStatus = {
  type: 'string',
  enum: ['normal', 'lateData', 'warning', 'exceeded', 'insufficient'],
};
const completenessStatus = { type: 'string', enum: ['lowData', 'highData', null], nullable: true };
const parameterLabel = {
  type: 'string',
  description: 'ชื่อพารามิเตอร์พร้อมหน่วย เช่น CO (ppm), CO (%) หรือ BOD (mg/l)',
};
const measurementFactory = object({ factoryId: text, factoryName: text, systemType: text });
const sourceMeta = {
  stationId: text,
  interval: { type: 'string', enum: ['60m'] },
  schemaName: text,
  tableName: text,
  count,
  registeredParameters: array(parameterLabel),
};
const response = (data: Schema, meta: Schema): Schema =>
  object({ success: { type: 'boolean', enum: [true] }, data, meta });

export const homeHandoffSchemas: Record<string, Schema> = {
  HomeMeasurementSummary: object({
    exceededDays: {
      ...count,
      description:
        'จำนวนวันไม่ซ้ำที่พารามิเตอร์ที่แสดงอย่างน้อยหนึ่งตัวเกินมาตรฐาน ตั้งแต่ 1 มกราคมถึงวันสิ้นสุด รวมวันต้นและวันสิ้นสุด; ไม่นับ warning',
    },
    lowDataDays: {
      ...count,
      description:
        'จำนวนวันส่งตรงเวลาต่ำกว่า 80% ต่อเนื่องล่าสุด ใช้เปอร์เซ็นต์ส่งตรงเวลาเดียวกับเปอร์เซ็นต์หลัก ย้อนจากวันสิ้นสุดได้ข้ามปี หยุดเมื่อถึงอย่างน้อย 80% วันที่ไม่มี expected data หลังหัก Shut Down หรือวันเริ่มเชื่อมต่อ; นับเฉพาะวันที่จบแล้วตาม Asia/Bangkok เริ่มย้อนจากวันสิ้นสุดหรือเมื่อวานเมื่อวันสิ้นสุดเป็นวันนี้ ไม่นำเปอร์เซ็นต์วันนี้มาตัดช่วงต่อเนื่อง; วันสิ้นสุดที่จบแล้วถึง 80% หรือไม่มี expected data คืน 0',
    },
    todayDataCompletenessPercent: dailyCompleteness,
    lateDataPercent: lateCompleteness,
  }),
  HomeMeasurementValue: object({
    value: { type: 'number', nullable: true },
    displayValue: text,
    status,
  }),
  HomeLatestMeasurement: {
    ...object({
      date: {
        ...date,
        nullable: true,
        description: 'cdate จริงของข้อมูลที่เลือก; null เมื่อไม่มีข้อมูลรายชั่วโมง',
      },
      time: {
        type: 'string',
        nullable: true,
        description: 'ctime จริงของแถวล่าสุดในชั่วโมงที่เลือก; null เมื่อไม่มีข้อมูลรายชั่วโมง',
      },
      freshness: {
        type: 'string',
        enum: ['current', 'stale', 'noData'],
        description:
          'current = มีแถวของชั่วโมงก่อนหน้าตาม Asia/Bangkok; stale = แถวรายชั่วโมงล่าสุดเก่ากว่านั้น; noData = ไม่มีแถวหรือตารางรายชั่วโมง ไม่ใช่สถานะมลพิษหรือสถานะเครื่องของแต่ละค่า',
      },
      values: {
        type: 'object',
        description:
          'ทุกพารามิเตอร์ที่แสดงใช้ key เป็นชื่อพร้อมหน่วย เลือกชั่วโมงล่าสุดที่มีและจบแล้วทั้งจุด; เกณฑ์มลพิษใช้เฉพาะ standardCriteria.rows ตามประกาศ อก. ไม่ใช้ eiaCriteria เป็นเกณฑ์สำรอง เมื่อไม่มี standardCriteria.rows ใช้ normal ก่อนกฎคุณภาพข้อมูลและส่งล่าช้า; สถิติและปฏิทินยังใช้ standardCriteria.rows ก่อนและใช้ eiaCriteria.rows เมื่อไม่มีเกณฑ์ อก.; พารามิเตอร์ที่ไม่มีค่าในชั่วโมงที่เลือกคืน value:null, status:noData ไม่ปะค่าจากชั่วโมงอื่นและไม่ข้าม source NoData ไปหาค่าปกติที่เก่ากว่า',
        additionalProperties: ref('HomeMeasurementValue'),
      },
    }),
    example: {
      date: '2026-09-23',
      time: '09:00:00',
      freshness: 'current',
      values: {
        'CO (ppm)': { value: 10, displayValue: '10.00', status: 'lateData' },
        'CO2 (ppm)': { value: null, displayValue: '-', status: 'noData' },
      },
    },
  },
  HomeMeasurementStatisticRow: object({
    time: { type: 'string', example: '09.00-09.59 น.' },
    chartTime: { type: 'string', example: '09:00' },
    dataCompletenessPercent: {
      ...percent,
      description:
        'ร้อยละพารามิเตอร์ที่มีค่าตัวเลขตรงหน่วย สถานะ Normal/Ok (code 1) และส่งตรงเวลาในชั่วโมงนั้นเท่านั้น; ตัด Shut Down (code 6) ออกจากทั้งตัวตั้งและตัวหาร โดยใช้สถานะล่าสุดของพารามิเตอร์ตามแถวที่เลือกแสดง แม้ไม่มีค่าตัวเลข; ชั่วโมงที่ไม่มีพารามิเตอร์ที่ต้องส่งหรือมีเฉพาะข้อมูลส่งช้าคืน 0 แต่ยังแสดงค่า/ข้อความและ status ตามกติกาเดิม; วันปัจจุบันชั่วโมงปัจจุบันและถัดไปคืน 0 และ values เป็น noData',
    },
    values: {
      type: 'object',
      description:
        'key เป็นชื่อพารามิเตอร์พร้อมหน่วย; คืนเฉพาะพารามิเตอร์ที่แสดง; วันปัจจุบันชั่วโมงที่ยังไม่จบและถัดไปคืน value: null, displayValue: -, status: noData แม้มีข้อมูลต้นทางแล้ว',
      additionalProperties: ref('HomeMeasurementValue'),
      example: { 'CO (ppm)': { value: 10, displayValue: '10.00', status: 'lateData' } },
    },
  }),
  HomeMeasurementStatisticsResponse: response(
    object({
      metadata: object({ description: text, date, valueDefinitions }),
      factory: measurementFactory,
      summary: ref('HomeMeasurementSummary'),
      thresholds: array(
        object({
          parameterCode: text,
          parameterLabel,
          unit: text,
          normalMax: { type: 'number', nullable: true },
          warningMax: { type: 'number', nullable: true },
        }),
      ),
      measurementPoints: array(
        object(
          {
            pointCode: text,
            stationId: text,
            pointName: text,
            latitude: { type: 'number', nullable: true },
            longitude: { type: 'number', nullable: true },
            date,
            rows: array(ref('HomeMeasurementStatisticRow')),
          },
          ['pointCode', 'stationId', 'date', 'rows'],
        ),
      ),
    }),
    object({ ...sourceMeta, date }),
  ),
  HomeCalendarDay: object({
    date,
    dataCompletenessPercent: dailyCompleteness,
    lateDataPercent: lateCompleteness,
    dataCompletenessStatus: completenessStatus,
    pollutionStatus,
    display: object({ backgroundStatus: completenessStatus, borderStatus: pollutionStatus }),
  }),
  HomeParameterSummary: object({
    parameterCode: text,
    parameterName: text,
    parameterLabel,
    unit: text,
    exceededDays: {
      ...count,
      description: 'จำนวนวันเกินมาตรฐานของพารามิเตอร์นี้ตั้งแต่ 1 มกราคมถึง endDate',
    },
    lowDataDays: {
      ...count,
      description:
        'ช่วงส่งตรงเวลาต่ำกว่า 80% ต่อเนื่องล่าสุดของพารามิเตอร์นี้ นับเฉพาะวันที่จบแล้วตาม Asia/Bangkok ย้อนจาก endDate หรือเมื่อวานเมื่อ endDate เป็นวันนี้ ไม่นำเปอร์เซ็นต์วันนี้มาตัดช่วงต่อเนื่อง ใช้ฐาน 24 ชั่วโมงหลังหัก Shut Down และเปอร์เซ็นต์ส่งตรงเวลาเดียวกับเปอร์เซ็นต์หลัก; วันที่ไม่เหลือชั่วโมงที่ต้องส่งไม่เป็น lowData และหยุดช่วงต่อเนื่อง',
    },
    todayDataCompletenessPercent: {
      ...dailyCompleteness,
      description: `${dailyCompleteness.description} ใช้เฉพาะพารามิเตอร์นี้ ณ endDate แม้ชื่อ field มี today; ตรวจวันที่จาก meta.endDate`,
    },
    lateDataPercent: lateCompleteness,
  }),
  HomeCalendarStatusResponse: response(
    object({
      metadata: object({
        description: text,
        month: text,
        endDate: { ...date, description: 'วันที่เลือกสำหรับ summary และ monthlySummary' },
        calendarEndDate: {
          ...date,
          description:
            'วันสิ้นสุดของปฏิทิน ใช้วันนี้ตาม Asia/Bangkok หรือวันสิ้นเดือนที่ถึงก่อน เป็นอิสระจาก endDate',
        },
        valueDefinitions,
      }),
      factory: measurementFactory,
      summary: ref('HomeMeasurementSummary'),
      calendar: object({
        year: { type: 'integer' },
        month: { type: 'integer', minimum: 1, maximum: 12 },
        days: {
          ...array(ref('HomeCalendarDay')),
          description:
            'สถานะรายวันในเดือนที่ขอถึง calendarEndDate ไม่ตัดตาม endDate ของวันที่เลือก และไม่สร้างวันอนาคต',
        },
      }),
      monthlySummary: {
        ...array(ref('HomeParameterSummary')),
        description:
          'ชื่อ field เดิมเพื่อ compatibility; exceededDays สะสมในปีถึง endDate และ lowDataDays เป็นช่วงต่อเนื่องล่าสุด',
      },
    }),
    object({
      ...sourceMeta,
      month: text,
      endDate: { ...date, description: 'วันสิ้นสุดที่ใช้คำนวณ summary และ monthlySummary' },
      calendarEndDate: {
        ...date,
        description: 'วันสิ้นสุดที่แสดงในปฏิทิน ตรงกับ data.metadata.calendarEndDate',
      },
      count: {
        ...count,
        description: 'จำนวน source rows ที่โหลดถึง calendarEndDate สำหรับปฏิทินและสถิติ',
      },
    }),
  ),
  HomeCalendarExceededDetailRow: object({
    date,
    time: text,
    displayTime: text,
    value: { type: 'number' },
    displayValue: text,
    standardValue: { type: 'number' },
    displayStandardValue: text,
    exceededBy: { type: 'number' },
    displayExceededBy: text,
  }),
  HomeCalendarLowDataDetailRow: object({
    date: { ...date, description: 'วันที่จบแล้วตาม Asia/Bangkok ไม่คืนวันปัจจุบัน' },
    dataCompletenessPercent: {
      ...dailyCompleteness,
      description: `${dailyCompleteness.description} รายละเอียด lowData คืนเฉพาะวันที่จบแล้วตาม Asia/Bangkok จึงใช้ฐาน 24 ชั่วโมงทุกแถว`,
    },
  }),
  HomeCalendarStatusDetailsResponse: response(
    object({
      metadata: object({
        description: text,
        year: { type: 'integer' },
        endDate: date,
        summaryType: { type: 'string', enum: ['exceeded', 'lowData'] },
        valueDefinitions,
      }),
      factory: measurementFactory,
      parameter: object({
        parameterCode: text,
        parameterName: text,
        parameterLabel,
        unit: text,
        exceededStandard: object({
          value: { type: 'number' },
          displayValue: text,
          operator: { type: 'string', enum: ['>', '>='] },
        }),
      }),
      summary: object({ affectedDays: count }),
      rows: {
        type: 'array',
        description:
          'exceeded คืนวันเกินมาตรฐานตั้งแต่ 1 มกราคมถึง endDate; lowData คืนเฉพาะช่วงต่ำกว่า 80% ต่อเนื่องล่าสุดของวันที่จบแล้วตาม Asia/Bangkok สิ้นสุด endDate หรือเมื่อวานเมื่อ endDate เป็นวันนี้ ไม่นำเปอร์เซ็นต์วันนี้มาตัดช่วงต่อเนื่อง',
        items: {
          oneOf: [ref('HomeCalendarExceededDetailRow'), ref('HomeCalendarLowDataDetailRow')],
        },
      },
    }),
    object({ ...sourceMeta, year: text, endDate: date }),
  ),
};

/** Keep home-only factory fields separate while sharing the hourly snapshot contract. */
export function buildHomeFactorySchemas(existing: Record<string, Schema>): Record<string, Schema> {
  const basePoint = existing.FactoryDashboardMeasurementPoint;
  const baseFactory = existing.IntegrationFactoryDashboardRow;
  const factoryProperties = baseFactory.properties as Record<string, Schema>;
  const pointProperties = basePoint.properties as Record<string, Schema>;
  const point = {
    ...basePoint,
    required: [...(basePoint.required as string[])],
    description:
      'เฉพาะจุดปัจจุบันที่แสดง ไม่ลบ ไม่ยกเลิกเชื่อมต่อ และ monitoringPointStatus ไม่เป็น ได้รับการยกเว้นทั้งหมด หรือ อยู่ระหว่างขยายเวลา กรองพารามิเตอร์ที่ซ่อนก่อนคำนวณค่า/สถานะ/จำนวน',
    properties: {
      ...pointProperties,
      latestMeasurement: ref('HomeLatestMeasurement'),
      data: {
        ...pointProperties.data,
        description: `รูปแบบเดิมจากชั่วโมงล่าสุดที่มีและจบแล้วของจุดนั้น อาจเก่ากว่าชั่วโมงก่อนหน้า; เก็บ cdate/ctime จริง ใช้ latestMeasurement.freshness แยก current/stale/noData; ไม่มีแถวหรือตารางรายชั่วโมงคืน [] โดยไม่ใช้ข้อมูลรายนาทีแทน; ${parameterColumnRules}`,
      },
    },
  };
  const publicFactory = {
    ...baseFactory,
    properties: {
      ...factoryProperties,
      factoryLogoUrl: {
        ...factoryProperties.factoryLogoUrl,
        description:
          'URL รูปสำหรับหมุดและการ์ดหน้า Home โดยรูปที่อัปโหลดใน POMS และรองรับการแปลงจะใช้รูปย่อ',
      },
      industrialAreaType: {
        ...factoryProperties.industrialAreaType,
        description:
          'ใช้ประเภทพื้นที่ต้นทางหรือชื่อ/รหัสที่จับคู่ได้แน่นอน; รหัสนิคมว่างไม่ได้แปลว่าอยู่นอกนิคม และไม่เดารหัสจากชื่อที่ไม่ชัดเจน',
      },
      isEligible: { type: 'boolean' },
      hasLatestHourlyMeasurement: {
        type: 'boolean',
        description:
          'true เมื่อทุกจุดมีข้อมูลของชั่วโมงก่อนหน้าตาม Asia/Bangkok; stale/noData ทำให้เป็น false แต่ห้ามใช้ซ่อนค่าล่าสุดที่ยังอยู่ใน data/latestMeasurement',
      },
      eligibilityStatus: { type: 'string', enum: ['เข้าข่าย', 'ไม่เข้าข่าย'] },
      measurementPoints: {
        ...array(ref('HomeFactoryMeasurementPoint')),
        minItems: 1,
        description:
          'กรองตามสถานะโรงงาน → จุด → พารามิเตอร์ และตัดจุดที่ลบ ยกเลิกเชื่อมต่อ ได้รับการยกเว้นทั้งหมด หรือ อยู่ระหว่างขยายเวลา ก่อนสรุป; ถ้าไม่เหลือจุดไม่คืน factory row',
      },
    },
  };
  const operatorFactory = {
    ...publicFactory,
    required: [...(baseFactory.required as string[]), 'isFavorite'],
    properties: { ...publicFactory.properties, isFavorite: { type: 'boolean' } },
  };
  const meta = object({ total: count });
  return {
    HomeFactoryMeasurementPoint: point,
    HomePublicFactoryRow: publicFactory,
    HomeOperatorFactoryRow: operatorFactory,
    HomePublicFactoryMapResponse: response(array(ref('HomePublicFactoryRow')), meta),
    HomeOperatorFactoryDashboardResponse: response(array(ref('HomeOperatorFactoryRow')), meta),
  };
}

const parameterColumnRules =
  'จับคู่พารามิเตอร์ตามชื่อและหน่วย เช่น HCl (ppm) อ่าน hcl_ppm_value พร้อม hcl_ppm_status จากชุดคอลัมน์เดียวกัน เลือกชุดที่ระบุหน่วยตรงก่อนชุดชื่อทั่วไป hcl_value; ชุดระบุหน่วยในชื่อใช้ได้แม้ช่อง units ว่าง แต่ถ้าระบุ units ขัดกันจะไม่ใช้ชุดนั้น ชุดชื่อทั่วไปที่ไม่มีหน่วยใช้ได้เฉพาะเมื่อหน่วยไม่กำกวม ไม่ปะค่าหรือสถานะข้ามชุดคอลัมน์; กรณีจับคู่ไม่ได้คงค่า null และไม่เพิ่มความครบถ้วน';

const timestampRules =
  'เฉพาะหน้าหลัก: cdate/ctime เป็นเวลาตรวจวัดหน้าเครื่อง ใช้จัดวัน/ชั่วโมง; udate/utime เป็นเวลาที่เครื่องส่งข้อมูล ทั้งสองชุดใช้ Asia/Bangkok ที่ต้นทางปรับ timezone แล้ว เปรียบเทียบวันและเวลาที่เก็บโดยตรง ไม่บวกหรือลบ timezone ซ้ำ ทุกอุปกรณ์และทุก protocol ใช้เส้นตายเดียวกัน ส่งได้ถึงสิ้นสุดชั่วโมงถัดจากรอบ cdate/ctime เช่นรอบ 09:00–09:59 ส่งได้ถึง 10:59:59.999 และตั้งแต่ 11:00:00 เป็นย้อนหลัง (เวลาส่งต้องน้อยกว่าต้นรอบ + 2 ชั่วโมง) รวมกรณีข้ามวัน/เดือน/ปี; รอบล่าสุดยังเป็นเวลาปัจจุบันลบ 1 ชั่วโมง และ freshness แยกจากการส่งตรงเวลา ข้อมูลส่งช้าแสดงค่าได้; เปอร์เซ็นต์หลักรวมถึงเปอร์เซ็นต์แถวสถิติ ปฏิทิน lowData/lowDataDays/lowData details นับเฉพาะส่งตรงเวลาจาก Normal/Ok (code 1) ที่มีค่าตัวเลขตรงหน่วย สถานะอื่นไม่นับแม้มีค่า 0; ตัด Shut Down (code 6) ออกจากทั้งตัวตั้งและตัวหาร รวมส่งช้าหรือไม่มีค่าตัวเลข แยกตามสถานะล่าสุดของแต่ละ parameter-hour ที่เลือกแสดง; วันย้อนหลังใช้ฐาน 24 ชั่วโมงต่อพารามิเตอร์ วันปัจจุบันใช้เฉพาะชั่วโมงที่จบแล้ว เช่น 22:15 ใช้ถึง 21:59 แล้วหักชั่วโมง Shut Down; ชั่วโมงขาดยังอยู่ในตัวหาร; lowDataDays และ lowData details นับเฉพาะวันที่จบแล้วตาม Asia/Bangkok ย้อนจากวันสิ้นสุดหรือเมื่อวานเมื่อเลือกวันนี้ ไม่นำเปอร์เซ็นต์วันนี้มาตัดช่วงต่อเนื่อง; ตารางคง 24 แถว แต่ชั่วโมง 22–23 คืน value: null, displayValue: -, status: noData; lateDataPercent แยกจากเปอร์เซ็นต์หลักทุกวัน บวกกับเปอร์เซ็นต์ส่งตรงเวลาได้ยอดรับรวม; สถานะ Normal ส่งตรงเวลา 12/22 ชั่วโมงได้ 54.55% และ lateDataPercent 45.45%; Normal ส่งตรงเวลา 5 ชั่วโมงและ Shut Down 8 ชั่วโมงจาก 13 ชั่วโมงที่จบแล้ว ได้ 5 / (13 - 8) = 100%; ถ้าทุกชั่วโมงเป็น Shut Down เปอร์เซ็นต์รายวันเป็น null และไม่เป็นวัน lowData; ข้อความสถานะเครื่องที่ส่งช้าเช่น Shut Down คืน value:null, displayValue:Shut Down, status:lateData; source NoData คง noData และ warning/exceeded คงระดับมลพิษ; 00:00–00:59 การส่งข้อมูลวันนี้เป็น null และ popup เลือกชั่วโมงล่าสุดที่มีและจบแล้วไม่เกิน 23 ของวันก่อนหน้า โดยคืน cdate/ctime จริงและ freshness=current/stale/noData กรองโรงงาน → จุด → พารามิเตอร์ที่ซ่อนก่อนคำนวณ ใช้เกณฑ์เดียวกับ GET /general-information เมื่อระบบ พื้นที่และตัวกรองตรงกัน: ใช้จุด/profile ปัจจุบันที่ไม่ลบ ตัดโรงงาน inactive และโรงงาน/จุดที่ connectionStatus=DISCONNECTED จุดที่แสดงไม่เปิดโรงงานที่ซ่อนกลับมา ตัด monitoringPointStatus ที่เป็น ได้รับการยกเว้นทั้งหมด หรือ อยู่ระหว่างขยายเวลา ทั้งมีและไม่มีพารามิเตอร์ และถ้าไม่เหลือจุดไม่คืนโรงงาน; การเรียก stationId ที่ถูกตัดออกโดยตรงตอบ 404 NOT_FOUND';

const operatorDashboardScopeRules =
  'ระบบใช้สิทธิ์ dashboard:view ของผู้เรียกทั้งตอนเลือกโรงงานและอ่านค่าตรวจวัดรายชั่วโมง เมื่อสิทธิ์เป็น IN_REGION และไม่ได้ระบุภาคเฉพาะในสิทธิ์ของเมนู ระบบจะใช้ภาคที่กำหนดในบัญชีผู้ใช้';

const operatorDashboardHourlyDataRules =
  'เมื่อเตรียมค่ารายชั่วโมงครั้งแรกครบ ระบบอ่านชุดที่ worker บันทึกไว้ใน POMS ค่าที่ต้นทางเพิ่งส่งจะปรากฏเมื่อ worker อ่านจุดนั้นสำเร็จ หากจุดใหม่หรือข้อมูลประจำจุดเปลี่ยนและยังไม่มีชุดพร้อมอ่าน latestMeasurement คืน freshness=noData, date=null, time=null และ data=[] ชุดเก่าที่ยังตรงกับจุดคงวันเวลาตรวจวัดจริง ระหว่างเตรียมข้อมูลครั้งแรกระบบยังอ่านค่าจากต้นทาง';

const publicMapHourlyDataRules =
  'แผนที่สาธารณะเตรียมค่าตรวจวัดรายชั่วโมงเบื้องหลังเมื่อเริ่มบริการและเมื่อขึ้นนาทีใหม่ ค่าที่ต้นทางเพิ่งส่งอาจปรากฏเมื่ออ่านรอบถัดไปสำเร็จ เมื่ออ่านต้นทางล้มเหลว ระบบใช้ชุดล่าสุดที่อ่านสำเร็จได้ภายใน 120 วินาทีจากเวลาเริ่มอ่านชุดนั้น หากไม่มีชุดที่ยังใช้ได้ คำขอรอรอบที่กำลังเตรียมข้อมูลได้สูงสุด 15 วินาที แล้วอ่านค่าจากต้นทางหากยังไม่มีชุดที่ใช้ได้ หากไม่พบข้อมูลที่ตรงกับจุดเชื่อมต่อและชุดพารามิเตอร์ปัจจุบัน ระบบอ่านค่าของจุดนั้นจากต้นทาง ทุกคำขอตรวจการแสดงผลของโรงงาน จุดวัด และพารามิเตอร์ตามสถานะปัจจุบัน และคำนวณ freshness กับ hasLatestHourlyMeasurement จากเวลาตรวจวัดจริงเทียบกับชั่วโมงล่าสุดที่จบแล้วตาม Asia/Bangkok ตัวกรอง systemType เลือกโรงงานที่มีจุดแสดงผลในระบบที่ระบุ และคืนจุดที่แสดงผลได้ทั้งหมดของโรงงานที่ผ่านตัวกรอง';

export function decorateHomeHandoffPaths(paths: Record<string, Schema>): Record<string, Schema> {
  const result = { ...paths };
  for (const [path, pathItem] of Object.entries(paths)) {
    let responseSchema: string;
    let endDatePeriod: 'month' | 'year' | undefined;
    if (path === '/operator-factory-dashboard') {
      responseSchema = 'HomeOperatorFactoryDashboardResponse';
    } else if (path === '/public/factory-map-points') {
      responseSchema = 'HomePublicFactoryMapResponse';
    } else if (path.startsWith('/connected-measurement-points/')) {
      if (path.endsWith('/measurement-statistics')) {
        responseSchema = 'HomeMeasurementStatisticsResponse';
      } else if (path.endsWith('/calendar-status/details')) {
        responseSchema = 'HomeCalendarStatusDetailsResponse';
        endDatePeriod = 'year';
      } else if (path.endsWith('/calendar-status')) {
        responseSchema = 'HomeCalendarStatusResponse';
        endDatePeriod = 'month';
      } else continue;
    } else continue;
    const operation = pathItem.get as Schema;
    const responses = operation.responses as Record<string, Schema>;
    const success = responses['200'];
    const content = success.content as Record<string, Schema>;
    const parameters = [...((operation.parameters as Schema[]) ?? [])];
    if (endDatePeriod) {
      parameters.push({
        name: 'endDate',
        in: 'query',
        required: false,
        schema: { ...date, pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
        description: `วันสิ้นสุดที่รวมในการสรุป ต้องเป็นวันจริงใน ${endDatePeriod} ที่ขอและไม่เกินวันนี้ตาม Asia/Bangkok; ไม่ส่งใช้วันที่น้อยกว่าระหว่างวันนี้กับวันสุดท้ายของ ${endDatePeriod}; ไม่ถูกต้องคืน 400 VALIDATION_ERROR; lowDataDays และ lowData details นับเฉพาะวันที่จบแล้วตาม Asia/Bangkok เมื่อ endDate เป็นวันนี้ใช้เมื่อวานเป็นวันสุดท้าย โดย meta.endDate ยังคงเป็นวันที่เลือก${endDatePeriod === 'month' ? '; เมื่อคลิกวันในปฏิทิน ต้องส่ง endDate ของวันนั้นพร้อม month เพื่อคำนวณ todayDataCompletenessPercent และ lateDataPercent ของวันที่เลือก; calendar.days แสดงถึง calendarEndDate ซึ่งเป็นวันนี้หรือวันสิ้นเดือนที่ถึงก่อน ไม่ตัดตาม endDate' : ''}`,
        example: '2026-09-23',
      });
    }
    result[path] = {
      ...pathItem,
      get: {
        ...operation,
        description: [
          operation.description,
          path === '/operator-factory-dashboard' ? operatorDashboardScopeRules : undefined,
          path === '/operator-factory-dashboard' ? operatorDashboardHourlyDataRules : undefined,
          path === '/public/factory-map-points' ? publicMapHourlyDataRules : undefined,
          timestampRules,
          parameterColumnRules,
        ]
          .filter(Boolean)
          .join('\n\n'),
        parameters,
        responses: {
          ...responses,
          '200': {
            ...success,
            content: {
              ...content,
              'application/json': {
                ...content['application/json'],
                schema: ref(responseSchema),
                example: homeResponseExamples[responseSchema],
              },
            },
          },
        },
      },
    };
  }
  return result;
}

const summaryExample = {
  exceededDays: 0,
  lowDataDays: 0,
  todayDataCompletenessPercent: 91.67,
  lateDataPercent: 4.17,
};
const metaExample = {
  stationId: 'S1128',
  interval: '60m' as const,
  schemaName: 'dbo',
  tableName: 'S1128_60m',
  count: 23,
  registeredParameters: ['CO (ppm)'],
};
const factoryExample = { factoryId: 'F001', factoryName: 'โรงงานตัวอย่าง', systemType: 'CEMS' };
const statisticsExample: MeasurementStatisticsResultDTO = {
  data: {
    metadata: { description: 'สถิติรายชั่วโมง', date: '2026-09-23', valueDefinitions: {} },
    summary: summaryExample,
    thresholds: [
      {
        parameterCode: 'CO',
        parameterLabel: 'CO (ppm)',
        unit: 'ppm',
        normalMax: 80,
        warningMax: 100,
      },
    ],
    measurementPoints: [
      {
        pointCode: 'S1128',
        stationId: 'S1128',
        date: '2026-09-23',
        rows: [
          {
            time: '09.00-09.59 น.',
            chartTime: '09:00',
            dataCompletenessPercent: 0,
            values: { 'CO (ppm)': { value: null, displayValue: 'Shut Down', status: 'lateData' } },
          },
        ],
      },
    ],
  },
  meta: { ...metaExample, date: '2026-09-23' },
};
const calendarExample: CalendarStatusResultDTO = {
  data: {
    metadata: {
      description: 'ปฏิทินรายเดือน',
      month: '2026-09',
      endDate: '2026-09-23',
      calendarEndDate: '2026-09-23',
      valueDefinitions: {},
    },
    summary: summaryExample,
    calendar: {
      year: 2026,
      month: 9,
      days: [
        {
          date: '2026-09-23',
          dataCompletenessPercent: 91.67,
          lateDataPercent: 4.17,
          dataCompletenessStatus: 'highData',
          pollutionStatus: 'lateData',
          display: { backgroundStatus: 'highData', borderStatus: 'lateData' },
        },
      ],
    },
    monthlySummary: [
      {
        parameterCode: 'CO',
        parameterName: 'CO',
        parameterLabel: 'CO (ppm)',
        unit: 'ppm',
        ...summaryExample,
      },
    ],
  },
  meta: { ...metaExample, month: '2026-09', endDate: '2026-09-23', calendarEndDate: '2026-09-23' },
};
const detailsExample: CalendarStatusDetailsResultDTO = {
  data: {
    metadata: {
      description: 'รายละเอียดวันเกินมาตรฐาน',
      year: 2026,
      endDate: '2026-09-23',
      summaryType: 'exceeded',
      valueDefinitions: {},
    },
    parameter: {
      parameterCode: 'CO',
      parameterName: 'CO',
      parameterLabel: 'CO (ppm)',
      unit: 'ppm',
      exceededStandard: { value: 100, displayValue: '100.00', operator: '>' },
    },
    summary: { affectedDays: 0 },
    rows: [],
  },
  meta: { ...metaExample, year: '2026', endDate: '2026-09-23' },
};
const publicFactoryExample: PublicFactoryMapPointDTO = {
  id: 1,
  eligibleFactoryId: 1,
  factoryId: 'F001',
  factoryName: 'โรงงานตัวอย่าง',
  newRegistrationNo: '10840002225552',
  oldRegistrationNo: null,
  factoryLogoUrl: null,
  industryMainOrder: null,
  industryMainOrderLabel: null,
  industrySubOrder: null,
  eia: null,
  hasEia: null,
  regionCode: null,
  regionName: null,
  provinceCode: null,
  provinceName: null,
  province: null,
  address: null,
  latitude: '13.7563',
  longitude: '100.5018',
  districtCode: null,
  districtName: null,
  industrialAreaType: 'OUTSIDE_INDUSTRIAL_ESTATE',
  industrialAreaTypeLabel: 'นอกนิคมอุตสาหกรรม',
  industrialEstateCode: null,
  industrialEstateName: null,
  isEligible: true,
  eligibilityStatus: 'เข้าข่าย',
  hasLatestHourlyMeasurement: false,
  monitoringPointCountBySystem: [{ systemType: 'CEMS', count: 1 }],
  status: 'แสดง',
  measurementPoints: [
    {
      stationId: 'S1128',
      pointName: 'ปล่อง 1',
      pointCode: 'S1128',
      systemType: 'CEMS',
      parameters: ['CO (ppm)'],
      parameterStandards: [],
      data: [],
      latestMeasurement: {
        date: null,
        time: null,
        freshness: 'noData',
        values: {
          'CO (ppm)': { value: null, displayValue: '-', status: 'noData' },
        },
      },
    },
  ],
};
const withFactory = (result: { data: unknown; meta: unknown }) => ({
  success: true,
  ...result,
  data: { ...(result.data as Schema), factory: factoryExample },
});
const homeResponseExamples: Record<string, unknown> = {
  HomeMeasurementStatisticsResponse: withFactory(statisticsExample),
  HomeCalendarStatusResponse: withFactory(calendarExample),
  HomeCalendarStatusDetailsResponse: withFactory(detailsExample),
  HomePublicFactoryMapResponse: { success: true, data: [publicFactoryExample], meta: { total: 1 } },
  HomeOperatorFactoryDashboardResponse: {
    success: true,
    data: [{ ...publicFactoryExample, isFavorite: false }],
    meta: { total: 1 },
  },
};
