# ส่งต่อทีม Frontend — ค่าจากเครื่องมือในรายงาน BOD/COD

**เมื่อกรอก `4.0` ช่องค่าที่เครื่องมือตรวจวัดได้ (M) ต้องแสดง `4.0` เหมือนกันในพรีวิว รายงานที่เปิดหลังส่ง หน้าแก้ไข และ PDF** ถ้ากรอก `4` หรือ `4.00` ให้คงรูปแบบนั้นด้วย ทั้งฝั่งผู้ประกอบการและเจ้าหน้าที่

Backend บน production รองรับแล้ว ใช้ [สัญญา API รายงาน BOD/COD](../../../api/menus/bod-cod-deviation-reports/README.md) และ [Swagger UI](https://d-poms.diw.go.th/api/v1/docs/) สำหรับข้อมูลฟอร์มเต็มและสิทธิ์

## จุดที่ต้องปรับในหน้าเว็บ

ใน [BodCodReportPage.jsx](../../../../../frontend/src/pages/BodCodReportPage.jsx) เก็บ `measurementResult.deviceValue` จาก `event.target.value` เป็นข้อความต่อไป พรีวิวจึงเห็นศูนย์ท้าย จุดที่ทำให้ศูนย์หายคือการแปลงเป็นตัวเลขก่อนสร้าง JSON

### 1. ส่งข้อความจากช่องกรอกทุกครั้ง

ใน `buildBodCodReportPayload` เปลี่ยนเฉพาะค่า M ของแต่ละแถว ทั้งตอนสร้างและตอนส่งแก้ไข

```diff
- deviceValueMgL: toNumberOrNull(measurement.deviceValue),
+ deviceValueMgL: String(measurement.deviceValue ?? '').trim(),
```

| การทำงาน | Endpoint | เมื่อสำเร็จ |
| --- | --- | --- |
| ส่งครั้งแรก | `POST /api/v1/bod-cod-deviation-reports` | `201` |
| ส่งฉบับแก้ไข | `PUT /api/v1/bod-cod-deviation-reports/:id/resubmission` | `200` |
| เปิดรายละเอียด | `GET /api/v1/bod-cod-deviation-reports/:id` | `200` |

ตัวอย่างหนึ่งแถวใน `measurements[]` ของรายงาน BOD ดู [ตัวอย่างคำขอเต็ม](../../../api/menus/bod-cod-deviation-reports/README.md#frontend-quick-start) เมื่อต้องการทดสอบทั้งฟอร์ม

```json
{
  "sampleDate": "2026-12-01",
  "sampleTime": "08:45",
  "deviceValueMgL": "4.0",
  "labValueMgL": 1.5,
  "standardDeviationMgL": 7
}
```

ตรวจใน Network ว่าค่า M เป็น `"4.0"` พร้อมเครื่องหมายคำพูด ถ้าแปลงเป็น `4` ไปแล้ว การเรียก `String(4)` จะได้เพียง `"4"` วิธีนี้ส่ง `deviceValueMgL` ช่องเดียวได้ อย่าส่ง `deviceValueMgLText` เดิมซ้ำหลังผู้ใช้แก้ค่า เพราะอาจทำให้รูปแบบเดิมทับค่าที่กรอกใหม่

### 2. เปิดรายงานและส่งค่าให้ PDF

อ่าน `data.measurements[]` จาก **GET รายละเอียด** หลังส่งสำเร็จ ตัวอย่างเฉพาะฟิลด์ที่เกี่ยวข้องในหนึ่งแถว

```json
{
  "deviceValueMgL": 4,
  "deviceValueMgLText": "4.0",
  "labValueMgL": 1.5,
  "deviationValueMgL": 2.5
}
```

ใน `mapBodCodReportDetail` ใช้ข้อความสำหรับช่องกรอกและตาราง เก็บค่า `0` ไว้ด้วย `??`

```diff
- deviceValue: measurement.deviceValueMgL ?? '',
+ deviceValue: measurement.deviceValueMgLText ?? String(measurement.deviceValueMgL ?? ''),
```

[ตาราง PDF](../../../../../frontend/src/utils/bodCodReportPdf.js) อ่าน `row.deviceValue` อยู่แล้ว ให้ส่งข้อความนี้ผ่านไปตรง ๆ หลีกเลี่ยง `Number()`, `parseFloat()` และ `toFixed(1)` ในช่อง M เพราะจะทำให้ `4`, `4.0` และ `4.00` แสดงเหมือนกัน รายงานเก่าที่ไม่มีรูปแบบต้นฉบับให้ใช้ค่าที่ API คืนมาโดยไม่เติมศูนย์เอง

คงการคำนวณ `E = M - T` และ[กติกาปัดเศษของแต่ละพารามิเตอร์](../../../../../frontend/src/utils/bodCodDeviationCriteria.js) ตามเดิม ใช้ค่าตัวเลขในการคำนวณ โดยไม่เขียนผลแปลงตัวเลขทับข้อความ M ค่าห้องปฏิบัติการ (T) และเกณฑ์ความคลาดเคลื่อนใช้รูปแบบเดิม

## รายการตรวจรับสำหรับ Frontend และ QA

ทดสอบทั้ง BOD และ COD ในระบบทดสอบ ให้เปิดรายงานจากประวัติหลังรีโหลดหน้าเพื่อยืนยันว่าใช้ค่าจากเซิร์ฟเวอร์

| กรอก M | ค่าใน JSON ที่ส่ง | ค่า M ที่ต้องเห็นในพรีวิว หลังเปิดใหม่ และ PDF |
| --- | --- | --- |
| `4` | `"4"` | `4` |
| `4.0` | `"4.0"` | `4.0` |
| `4.00` | `"4.00"` | `4.00` |
| `4.50` | `"4.50"` | `4.50` |
| `0.0` | `"0.0"` | `0.0` |

- [ ] กรณี BOD ในตัวอย่างข้างต้น เมื่อ M เป็น `4.0` และ T เป็น `1.5` ต้องเห็น E เป็น `2.5` และเกณฑ์เป็น `± 7.0`
- [ ] เมื่อรายงานอยู่ในสถานะ `REVISION_REQUESTED` ให้ลองแก้ช่องอื่นแล้วส่งซ้ำ ค่า M ต้องยังเป็น `4.0` จากนั้นลองเปลี่ยนเฉพาะรูปแบบจาก `4.0` เป็น `4.00` ในรอบแก้ไขถัดไป เปิดใหม่แล้วต้องเห็น `4.00`
- [ ] ตรวจค่าว่างและข้อความผิดรูปแบบตาม[กติกาการส่งรายงาน](../../../api/menus/bod-cod-deviation-reports/README.md#สร้างรายงานและ-resubmit) เช่น `4.1250` ใช้ได้ ส่วน `4.1234` ที่ส่งเป็นข้อความจะได้ `400 VALIDATION_ERROR` ให้แจ้งที่ช่อง M และคงค่าที่ผู้ใช้กรอกไว้
- [ ] เพิ่มกรณีส่งแล้วเปิดใหม่ใน [ชุดทดสอบรายงานและ PDF](../../../../../frontend/src/utils/bodCodReport.integration.test.mjs) ให้ตรวจทั้ง JSON ที่ส่งและข้อความในเซลล์ M ของ PDF หลังอ่านรายละเอียด
