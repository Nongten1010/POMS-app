# รายงานค่าความคลาดเคลื่อน BOD/COD Online

นโยบายชนิดไฟล์ การบล็อกโปรแกรม/สคริปต์/macro และการตรวจ ZIP ใช้ [นโยบายอัปโหลดไฟล์ทั่วไป](../../shared/file-uploads/README.md) โดยคงขนาดและสิทธิ์เดิมของเมนู

> Owner: Backend

## Frontend Quick Start

เมนูนี้ใช้สำหรับผู้ประกอบการส่งผลเปรียบเทียบเครื่องตรวจวัดกับห้องปฏิบัติการ และใช้สำหรับเจ้าหน้าที่ตรวจสอบ บันทึกแบบแจ้งผล และอนุมัติรายงาน ทุก endpoint ต้องส่ง Bearer token และถูกจำกัดด้วย permission กับ data scope ของผู้ใช้

permission code, alias ที่ frontend ใช้, และ scope keyword ที่อ้างในหน้านี้ใช้ canonical definition เดียวกับ [สิทธิ์การใช้งาน](../permissions/README.md)

### Main Flow

1. เรียก `GET /api/v1/bod-cod-deviation-reports/factories` เพื่อเลือกโรงงาน จุดตรวจวัด ปี และรอบที่ยังยื่นได้
2. ถ้ามีไฟล์ ให้ upload ทีละไฟล์ผ่าน `POST /api/v1/bod-cod-deviation-reports/attachments`
3. ส่งรายงานผ่าน `POST /api/v1/bod-cod-deviation-reports`; backend ออก `reportNo` และเริ่ม workflow ทันที
4. อ่านรายการและเปิดรายละเอียดก่อนดำเนินการ ใช้ `allowedActions` และ `currentStep` ล่าสุดจากรายละเอียดเพื่อแสดงและตรวจคำสั่ง
5. เจ้าหน้าที่ตรวจความถูกต้องด้วย `APPROVE` ที่ขั้น `INSPECTOR` แล้วบันทึกแบบแจ้งผลผ่าน `POST` หรือ `PUT /:id/result-notice` ระบบคงสถานะ `WAITING_RESULT_NOTICE` จนกว่าจะส่งอนุมัติ
6. ส่งแบบแจ้งผลที่บันทึกแล้วด้วย `APPROVE` ที่ขั้น `RESULT_NOTICE` ทั้งสองสายจะเข้าสู่ `WAITING_APPROVAL` ผอ.กฝม. อนุมัติส่วนกลาง และ ผอ.ศูนย์ฯ อนุมัติส่วนภูมิภาค โดยใช้ `APPROVE` ที่ขั้น `APPROVER`
7. เมื่อถูกขอแก้ไข ผู้ประกอบการหรือเจ้าหน้าที่ที่มีสิทธิ์แก้ไขรายงานนั้นส่งข้อมูลทั้งฉบับผ่าน `PUT /:id/resubmission`

**แบบแจ้งผล BOD/COD** อ่านรายละเอียดล่าสุดก่อนแสดงตัวอย่างหรือสร้าง PDF ใช้ [คู่มือผู้ลงนามและข้อมูลติดต่อสำหรับ Frontend และ QA](./result-notice-frontend.md) เมื่อต้องจัดวางชื่อ ตำแหน่ง และข้อมูลติดต่อท้ายเอกสาร

```bash
curl --request GET \
  --url '<BASE_URL>/api/v1/bod-cod-deviation-reports/<REPORT_ID>' \
  --header 'Authorization: Bearer <ACCESS_TOKEN>'
```

**ค่าจากเครื่องมือ (M)** ส่ง `measurements[].deviceValueMgL` เป็นข้อความจากช่องกรอก เช่น `"4.0"` ทั้งตอนสร้างและส่งแก้ไข เมื่อเปิดรายงานหรือสร้าง PDF ให้แสดง `deviceValueMgLText` จากรายละเอียด และใช้ `deviceValueMgL` ที่เป็นตัวเลขสำหรับคำนวณ

ดู[คู่มือส่งต่อทีม Frontend และ QA](../../../guides/frontend-handoffs/bod-cod-device-precision/README.md) สำหรับตัวอย่างการแก้ฟอร์ม การอ่านค่ากลับ และการตรวจ PDF หลังส่งรายงาน

อ่านข้อมูลโรงงานปัจจุบันก่อนเลือกจุดและส่งรายงาน:

```bash
curl --request GET \
  --url '<BASE_URL>/api/v1/bod-cod-deviation-reports/factories' \
  --header 'Authorization: Bearer <ACCESS_TOKEN>'
```

```bash
curl --request POST \
  --url '<BASE_URL>/api/v1/bod-cod-deviation-reports' \
  --header 'Authorization: Bearer <ACCESS_TOKEN>' \
  --header 'Content-Type: application/json' \
  --data '{
    "reportRoundNo": 2,
    "reportYear": 2569,
    "factoryId": "FID-001",
    "factoryName": "บริษัท ตัวอย่าง จำกัด",
    "factoryRegistrationNo": "10520000225172",
    "provinceName": "กาญจนบุรี",
    "connectedMeasurementPointId": 9,
    "pointCode": "WEMS-0001/2569",
    "pointName": "จุดระบายน้ำทิ้ง A",
    "selectedParameterCode": "BOD",
    "measurements": [
      {
        "sampleDate": "2026-07-01",
        "sampleTime": "09:30",
        "deviceValueMgL": "4.0",
        "labValueMgL": 1.5,
        "standardDeviationMgL": 7
      }
    ],
    "attachments": []
  }'
```

คำสั่งสำหรับตรวจความถูกต้อง ส่งแบบแจ้งผล หรืออนุมัติ ใช้ body เดียวกัน ระบบเลือกผลตามขั้นปัจจุบัน ให้โหลดรายละเอียดเพื่อยืนยันขั้นก่อนเรียก และบันทึกแบบแจ้งผลก่อนใช้คำสั่งที่ขั้น `RESULT_NOTICE`

```bash
curl --request POST \
  --url '<BASE_URL>/api/v1/bod-cod-deviation-reports/<REPORT_ID>/workflow-actions' \
  --header 'Authorization: Bearer <ACCESS_TOKEN>' \
  --header 'Content-Type: application/json' \
  --data '{"action":"APPROVE"}'
```

## กติกาการทำงาน

### กติกาการยื่นรายงานและเลขครั้งรายปี

- สร้างรายงานใหม่ได้เมื่อมีสิทธิ์ที่ใช้งานจริง `bod_cod_errors:view` ร่วมกับ `bod_cod_errors:edit` และข้อมูลอยู่ภายใต้ scope ทั้งสองสิทธิ์ `OWN_FACTORY` จำกัดเฉพาะโรงงานที่บัญชีได้รับมอบหมาย และการสร้างรายงาน `CENTRAL` อยู่ภายใต้ [ข้อกำหนด role](#สิทธิ์การพิจารณา)
- รายงาน BOD และ COD ใช้ `provinces.region` ของจังหวัดโรงงานที่ตรวจสอบจากข้อมูลฝั่ง server เพื่อกำหนด `approvalTrack` ตอนสร้าง จังหวัดใน `ภาคกลาง` เช่น สิงห์บุรี ใช้ `CENTRAL` จังหวัดในภาคอื่นใช้ `REGIONAL` ดู [การแบ่งจังหวัดตามพื้นที่รับผิดชอบ](../../shared/regional-jurisdictions/README.md#รายชื่อจังหวัด)
- `reportRoundNo` คือครึ่งปี `1` (ม.ค.-มิ.ย.) หรือ `2` (ก.ค.-ธ.ค.) และ `reportYear` คือปี พ.ศ. ปัจจุบันตาม `Asia/Bangkok`; backend ตรวจเวลาหลังรอ lock ก่อนบันทึก ไม่รับการสร้างย้อนหลังหรือข้ามรอบ
- ต้องระบุ `connectedMeasurementPointId` หรือ `pointCode` ที่ระบุจุดปัจจุบันได้เพียงจุดเดียว จุดต้องเป็นของโรงงานที่เลือกและมีพารามิเตอร์ที่รายงาน หากส่งทั้งสอง field ต้องตรงกัน; รองรับพารามิเตอร์จุดที่เก็บเป็น code (`BOD`/`COD`) หรือชื่อรวมหน่วย (`BOD (mg/l)`/`COD (mg/l)`) โดย request ยังคงส่ง code
- จุดเดียวกัน + พารามิเตอร์เดียวกัน + ปีเดียวกันมีคำขอค้างได้หนึ่งฉบับ โดย `APPROVED`, `REJECTED`, `CANCELLED` เป็นสถานะสิ้นสุด; `REVISION_REQUESTED` ยังเป็นคำขอค้าง การตรวจและสร้างทำภายใน transaction ที่ serialize การยื่นของจุดเดียวกัน
- `reportSequenceNo` เป็น integer บวกที่ server จัดสรรและคืนใน list/detail และ response ของ create/resubmission/workflow/result-notice/cancel; ไม่รับ field นี้ใน request นับแยกจุด + BOD/COD + ปี และนับต่อข้ามครึ่งปี
- อนุมัติสำเร็จแล้วครั้งถัดไปเพิ่มหนึ่ง; ยกเลิก/ไม่อนุมัติแล้วคำขอใหม่ใช้เลขครั้งเดิม; resubmit คงเลขครั้ง ปี รอบ และ `reportNo` ของคำขอเดิม และแก้ไขงานค้างข้ามครึ่งปีได้
- รายงานเก่าก่อน migration `0124` คืน `reportSequenceNo: null` เพราะไม่มีหลักฐานเลขครั้งเดิม ไม่เติมเลขย้อนหลัง; การจัดสรรใหม่ใช้จำนวนรายงาน `APPROVED` เดิมเป็นฐาน ร่วมกับเลขครั้งสูงสุดที่อนุมัติแล้ว ไม่แก้ `reportNo` เก่า
- `reportRound` เป็นข้อความรอบเดิมเพื่อความเข้ากันได้; client ต้องใช้ `reportSequenceNo` คู่กับ `reportYear` สำหรับช่องครั้งที่ และแสดง `-` เมื่อเป็น null รวมถึง preview ที่ยังไม่บันทึก

### สิทธิ์การพิจารณา

ทุก mutation ต้องมีสิทธิ์ที่ใช้งานจริง `view` ร่วมกับ `edit` หรือ `approve` ตามงาน และผ่าน data scope ทั้งสองสิทธิ์ ถ้า action เป็น binary grant (`scope: null`) ให้ใช้ scope ของ `view` ภายในพื้นที่เดิม สองเส้นทางทำงานตาม `approvalTrack` ของรายงาน ส่วนกลางใช้เงื่อนไข role เพิ่มตามตาราง [สิทธิ์อนุมัติแยกรายเมนู](../permissions/README.md#สิทธิ์อนุมัติแยกรายเมนู)

| งาน | Permission และเงื่อนไข |
| --- | --- |
| `APPROVE`, `REQUEST_REVISION` | `bod_cod_errors:approve` และ current step `PENDING` ตรงกับสถานะรายงาน ที่ขั้นอนุมัติสุดท้ายของ `CENTRAL` ต้องเป็น `kpm_director` ส่วน `APPROVE` จากขั้น `RESULT_NOTICE` ของ `CENTRAL` ต้องมีแบบแจ้งผลที่บันทึกแล้ว |
| `POST`/`PUT /:id/result-notice` | `bod_cod_errors:approve` และสถานะ `WAITING_RESULT_NOTICE` ที่ขั้น `RESULT_NOTICE` / `PENDING` |
| `REJECT` | `bod_cod_errors:approve` ใช้ได้ทุกสถานะตามสิทธิ์และ scope ที่กำหนด ที่ `WAITING_APPROVAL` ของ `CENTRAL` ต้องเป็น `kpm_director` และมีขั้น `APPROVER` / `PENDING` ที่ระบบกำหนดให้ ผอ.กฝม. |
| `CANCEL` | `bod_cod_errors:edit` scope `OWN_FACTORY` โรงงานอยู่ในรายการที่ได้รับมอบหมาย และสถานะไม่ใช่ `APPROVED`/`CANCELLED` |

สำหรับ `CENTRAL` ผู้มี role `kwp_director` เปิดรายการและรายละเอียดได้ตาม `view` scope ส่วนการสร้าง การส่งฉบับแก้ไข การยกเลิก การใช้ `/workflow-actions` และการบันทึก `/result-notice` ตอบ `403 FORBIDDEN` เมื่อรายงานหรือจุดอยู่ใน scope แม้บัญชีมี custom `edit` หรือ `approve` ขั้นอนุมัติสุดท้ายใช้ `kpm_director` ซึ่งต้องผ่านสิทธิ์และ scope ทั้งสองเช่นเดียวกัน

สำหรับ `REGIONAL` API พิจารณา effective permission, scope และเงื่อนไขของขั้นตามกติกาเดิม `REJECT` ใช้ได้ทุกสถานะโดยไม่ต้องมี current step กติกา `REJECT` นี้ใช้กับสถานะอื่นของ `CENTRAL` สำหรับผู้ที่ผ่านสิทธิ์และกฎของสายงานด้วย หากยังพบ `WAITING_REVIEW` ของ `CENTRAL` ระบบให้เปิดอ่านและส่งต่อผู้ดูแลตรวจข้อมูลค้าง

รายละเอียดและผลการบันทึกคืน `allowedActions` ตามสิทธิ์ ขอบเขต และกฎของขั้นปัจจุบัน ผู้มีเพียง `view` ได้ `[]` ใน `WAITING_RESULT_NOTICE` การมี `APPROVE` อนุญาตให้เปิดแบบแจ้งผลเพื่อบันทึก เมื่อเป็น `CENTRAL` และส่งอนุมัติก่อนบันทึก API ตอบ `409 CONFLICT` โดยคงขั้นเดิม

### ยกเลิกคำขอ

`POST /api/v1/bod-cod-deviation-reports/:id/cancel` ไม่รับ request body (`id` เป็น positive integer) ใช้ Bearer token และ `bod_cod_errors:view` + `bod_cod_errors:edit`

ผู้ที่ได้รับ `edit` scope `OWN_FACTORY` ยกเลิกรายงานของโรงงานที่บัญชีได้รับมอบหมายได้ทุกสถานะยกเว้น `APPROVED`/`CANCELLED` รวมถึง `REJECTED` การยกเลิกรายงาน `CENTRAL` ต้องผ่านข้อกำหนด role ด้วย ระบบตรวจสถานะซ้ำหลัง lock ร่วมกับ workflow/resubmit/result-notice และบันทึก event `CANCEL` ใน transaction เดียวกันโดยเก็บรายงานกับประวัติเดิม

```json
{
  "success": true,
  "data": {
    "id": 9,
    "reportNo": "E-02-0001/2569",
    "reportSequenceNo": 1,
    "statusCode": "CANCELLED",
    "approvalTrack": "REGIONAL",
    "currentStep": null,
    "steps": [],
    "allowedActions": []
  }
}
```

สำเร็จตอบ `200`; `steps` คืนประวัติขั้นตอนจริงโดยไม่มี current step; ยกเลิกซ้ำหรือคำขออนุมัติแล้วตอบ `409 CONFLICT` โดยไม่เพิ่มประวัติซ้ำ ฝั่ง frontend ต้องเชื่อม dialog กับ route นี้ก่อนใช้งานยกเลิกได้ครบ flow

กรณีสร้างผิดรอบหรือมีคำขอค้างตอบ `409 CONFLICT` พร้อม `error.details.reason` เป็น `REPORT_PERIOD_CLOSED` หรือ `PENDING_REPORT_EXISTS`; จุดไม่ถูกต้อง/พารามิเตอร์ไม่มีในจุดตอบ `400 BAD_REQUEST`; ไม่มีสิทธิ์ action ตอบ `403 FORBIDDEN` และรายงานนอก scope ตอบ `404 NOT_FOUND`

## Endpoint Summary

| งาน | Method | Path | Auth | Permission |
| --- | --- | --- | --- | --- |
| Upload เอกสาร | `POST` | `/api/v1/bod-cod-deviation-reports/attachments` | Bearer | `bod_cod_errors:view` + `bod_cod_errors:edit` |
| รายการโรงงานและรอบรายงาน | `GET` | `/api/v1/bod-cod-deviation-reports/factories` | Bearer | `bod_cod_errors:view` |
| รายการรายงาน | `GET` | `/api/v1/bod-cod-deviation-reports` | Bearer | `bod_cod_errors:view` |
| รายละเอียดรายงาน | `GET` | `/api/v1/bod-cod-deviation-reports/:id` | Bearer | `bod_cod_errors:view` |
| สร้างและส่งรายงาน | `POST` | `/api/v1/bod-cod-deviation-reports` | Bearer | `bod_cod_errors:view` + `bod_cod_errors:edit` |
| ส่งรายงานที่แก้ไข | `PUT` | `/api/v1/bod-cod-deviation-reports/:id/resubmission` | Bearer | `bod_cod_errors:view` + `bod_cod_errors:edit` |
| ยกเลิกคำขอ | `POST` | `/api/v1/bod-cod-deviation-reports/:id/cancel` | Bearer | `bod_cod_errors:view` + `bod_cod_errors:edit` |
| ดำเนินการ workflow | `POST` | `/api/v1/bod-cod-deviation-reports/:id/workflow-actions` | Bearer | `bod_cod_errors:view` + `bod_cod_errors:approve` |
| สร้างหรือแก้ไขแบบแจ้งผล | `POST`, `PUT` | `/api/v1/bod-cod-deviation-reports/:id/result-notice` | Bearer | `bod_cod_errors:view` + `bod_cod_errors:approve` |

## เลขที่รายงาน `reportNo`

รายงานที่สร้างใหม่ใช้รูปแบบ:

```text
E-{รหัสภาค 2 หลัก}-{ลำดับ 4 หลัก}/{reportYear}
```

ตัวอย่าง `E-02-0001/2569` หมายถึงรายงานลำดับที่ 1 ของภาคตะวันตกในปีรายงาน 2569

| ภาคจากข้อมูลจังหวัด | รหัส |
| --- | --- |
| ภาคตะวันตก | `02` |
| ภาคตะวันออก | `03` |
| ภาคเหนือ | `04` |
| ภาคใต้ | `05` |
| ภาคตะวันออกเฉียงเหนือ | `06` |
| ภาคกลาง | `07` |

กติกา:

- Backend หา region จากจังหวัดของโรงงานในข้อมูลฝั่ง server ไม่รับ `regionCode` จาก request body
- สำหรับรายงานใหม่ backend หาโรงงานและจังหวัดด้วย eligible ID และ internal factory ID ของจุดที่ตรวจสิทธิ์แล้วตามข้อมูลปัจจุบันในรายการโรงงาน แม้มี master อีกแถวใช้ code ตรงกับเลขทะเบียนใหม่ก็ไม่เปลี่ยนโรงงานที่ใช้ยื่นหรือออกเลข
- Running แยกตาม `region + reportYear` และใช้ชุดเดียวกันระหว่าง BOD, COD และรอบรายงานที่ 1-2
- ลำดับอยู่ระหว่าง `0001`-`9999` และเริ่มที่ `0001` ใหม่เมื่อเปลี่ยน region หรือ `reportYear`
- การ resubmit ใช้ `reportNo` เดิม; เลขที่ถูกใช้แล้วจะไม่นำกลับมาออกซ้ำ
- Migration `0102_change_bod_cod_report_number_prefix_to_e` แปลงเลข regional เดิมจาก `Error-RR-NNNN/YYYY` เป็น `E-RR-NNNN/YYYY`
- รายงานเดิมอาจคืนเลขรูปแบบ `BODCOD-2569-0001` โดยไม่ถูก renumber
- Client ต้องถือ `reportNo` เป็น opaque string: ห้ามสร้าง แก้ ตัด หรือ sort ด้วยส่วนประกอบภายใน และต้อง URL-encode หากนำไปใช้เป็น path/query value

## Contracts

### Upload เอกสาร

`POST /api/v1/bod-cod-deviation-reports/attachments` รับ `multipart/form-data` โดย field ชื่อ `file` จำนวน 1 ไฟล์ รับไฟล์ทั่วไปตามนโยบายร่วม ขนาด 1 byte ถึง 5 MiB

```bash
curl --request POST \
  --url '<BASE_URL>/api/v1/bod-cod-deviation-reports/attachments' \
  --header 'Authorization: Bearer <ACCESS_TOKEN>' \
  --form 'file=@./lab-report.pdf;type=application/pdf'
```

ตัวอย่าง response (`201 Created`):

```json
{
  "success": true,
  "data": {
    "originalFileName": "lab-report.pdf",
    "storedFileName": "66ffed87-bd77-48a5-933d-490c3bfd00e2.pdf",
    "mimeType": "application/pdf",
    "fileSize": 1024,
    "storagePath": "bod-cod/deviation-attachments/2026/07/66ffed87-bd77-48a5-933d-490c3bfd00e2.pdf",
    "fileUrl": "https://example.go.th/uploads/bod-cod/deviation-attachments/2026/07/66ffed87-bd77-48a5-933d-490c3bfd00e2.pdf"
  }
}
```

นำ metadata ใน `data` ไปสร้างสมาชิกของ `attachments[]`; ไม่ส่ง `fileUrl` กลับใน create body

### รายการโรงงานและรอบรายงาน

`GET /api/v1/bod-cod-deviation-reports/factories` ไม่มี query parameter และตอบ:

- `data[]`: ข้อมูลโรงงาน (`factoryId`, ชื่อ เลขทะเบียน จังหวัด ภาค ที่อยู่ และประเภทอุตสาหกรรม)
- `data[].measurementPoints[]`: จุดตรวจวัด พร้อม `parameterCodes`, `round1Status`, `round2Status`
- `data[].measurementPoints[].reportSlots[]`: สถานะรอบ 1 และ 2 โดยมี `year`, `status`, `reportId`, `reportNo`
- `data[].latestReport*`: รายงานล่าสุดของโรงงาน
- `meta.total`: จำนวนโรงงาน

ใช้ Bearer token และ `bod_cod_errors:view` สำเร็จตอบ `200 OK` โดยคืนเฉพาะโรงงานใน data scope ของผู้เรียก

#### แหล่งข้อมูลโรงงานปัจจุบัน

รายการเริ่มจาก active `cems_wpms_connected_measurement_points` และจับคู่ active `eligible_factories` ด้วย `cp.eligible_factory_id = ef.id` ทั้ง legacy และ canonical mode โรงงานที่ไม่มี active eligible row ตรงกับ ID นี้ไม่อยู่ในรายการ ไม่จับคู่โรงงานด้วยชื่อหรือเลขทะเบียนแทน ID

`factoryRegistration`, `newRegistrationNo`, `oldRegistrationNo`, `province` และ `provinceName` ใช้ eligible row เดียวกัน เลขทะเบียนใน connected point หรือข้อมูล master `factories` จึงไม่ย้อนทับทะเบียนและจังหวัดปัจจุบัน ส่วน `regionName` และการจำกัด scope จังหวัด/ภาคใช้จังหวัดชุดเดียวกับ response ใน canonical mode อ่านผ่าน current views ตาม [ข้อมูลทั่วไปโรงงานชุดเดียวกัน](../../../guides/factory-profile-consistency-rollout.md)

เมื่อสร้างรายงาน ให้ใช้ `factoryId`, `factoryRegistration` หรือ `newRegistrationNo`, `provinceName` และจุดจากรายการนี้ส่งเป็น `factoryId`, `factoryRegistrationNo`, `provinceName`, `connectedMeasurementPointId` ตามลำดับ การแก้แหล่งข้อมูลรายการไม่เปลี่ยน identity ของจุดหรือ field/type ของ response รายงานที่ยื่นแล้วคงทะเบียนและจังหวัดที่บันทึกเป็น snapshot เดิม

#### Success Response Fields

| Field | Type | Nullable | Source/Meaning |
| --- | --- | --- | --- |
| `success` | boolean | No | `true` |
| `data` | object[] | No | โรงงานที่มีทั้ง active connected point และ active eligible row ที่ผูกด้วย ID และอยู่ใน scope |
| `data[].id`, `data[].factoryId` | string | No | identifier โรงงานจาก connected point; คง identity เดิม |
| `data[].factoryName` | string | No | ชื่อโรงงาน current/live จาก connected point |
| `data[].factoryRegistration`, `data[].newRegistrationNo` | string | No | เลขทะเบียนใหม่ปัจจุบันจาก `eligible_factories.factory_registration_no_new` ของโรงงานที่ผูก |
| `data[].oldRegistrationNo` | string | Yes | เลขทะเบียนเก่าจาก eligible row เดียวกัน |
| `data[].industryType` | string | Yes | `eligible_factories.business_activity`; fallback ข้อมูลประเภทกิจการจาก master เมื่อไม่มีค่า |
| `data[].province`, `data[].provinceName` | string | Yes | `eligible_factories.province_name` ของโรงงานที่ผูกโดยตรง |
| `data[].regionName` | string | Yes | `provinces.region` ที่ค้นด้วยจังหวัดจาก eligible row เดียวกัน |
| `data[].industrialEstateName` | string | Yes | ชื่อจาก `industrial_estates`; legacy จับคู่ด้วย `factories.industrial_estate_id`, canonical จับคู่ด้วย `eligible_factories.industrial_estate_name` |
| `data[].address` | string | Yes | ที่อยู่จาก eligible row; fallback ที่อยู่ current/live ของ connected point เมื่อไม่มีค่า |
| `data[].eligibleFactoryId` | integer | Yes | `eligible_factories.id` ที่ตรงกับ `cp.eligible_factory_id`; คง nullable type เดิม แต่รายการนี้มีค่าเสมอ |
| `data[].monitoringPointCount` | integer | No | จำนวนจุดตรวจวัดใน `measurementPoints` |
| `data[].measurementPoints` | object[] | No | จุด current/live พร้อม identifier พารามิเตอร์และรอบรายงานตาม contract เดิม |
| `data[].latestReportId` | integer | Yes | ID รายงานล่าสุด; `null` เมื่อไม่มีรายงาน |
| `data[].latestReportNo` | string | Yes | เลขที่รายงานล่าสุด; `null` เมื่อไม่มีรายงาน |
| `data[].latestReportStatus` | string | Yes | [สถานะรายงาน](#สถานะและ-workflow) ล่าสุด; `null` เมื่อไม่มีรายงาน |
| `data[].latestReportStatusLabel` | string | Yes | ชื่อแสดงสถานะรายงานล่าสุด; `null` เมื่อไม่มีรายงาน |
| `meta.total` | integer | No | จำนวนโรงงานใน `data` |

Minimal request ไม่มี body และไม่มี query parameter ตัวอย่าง response (`200 OK`):

```json
{
  "success": true,
  "data": [
    {
      "id": "FID-001",
      "factoryId": "FID-001",
      "factoryName": "บริษัท ตัวอย่าง จำกัด",
      "factoryRegistration": "10520000225172",
      "newRegistrationNo": "10520000225172",
      "oldRegistrationNo": "3-1-2/17กจ",
      "province": "กาญจนบุรี",
      "provinceName": "กาญจนบุรี",
      "regionName": "ภาคตะวันตก",
      "address": "99 หมู่ 1 จังหวัดกาญจนบุรี",
      "eligibleFactoryId": 10,
      "monitoringPointCount": 1,
      "measurementPoints": [
        {
          "id": 9,
          "pointCode": "WEMS-0001/2569",
          "pointName": "จุดระบายน้ำทิ้ง A",
          "systemType": "WPMS",
          "parameterCodes": ["BOD", "COD"],
          "reportSlots": [
            {
              "roundNo": 1,
              "year": 2569,
              "status": "NOT_SUBMITTED",
              "statusLabel": "ยังไม่ยื่น",
              "reportId": null,
              "reportNo": null
            }
          ]
        }
      ],
      "latestReportId": null,
      "latestReportNo": null
    }
  ],
  "meta": { "total": 1 }
}
```

### รายการรายงาน

`GET /api/v1/bod-cod-deviation-reports` รองรับ query ต่อไปนี้:

| Field | Type | Required | Rules |
| --- | --- | --- | --- |
| `status` | string | No | หนึ่งใน [สถานะรายงาน](#สถานะและ-workflow) |
| `parameterCode` | string | No | `BOD` หรือ `COD` |
| `factoryId` | string | No | trim แล้ว 1-64 ตัวอักษร |

Response เป็น `{ success, data[], meta: { total } }`; แต่ละรายการมี `reportSequenceNo` (integer บวก หรือ null สำหรับรายงานก่อน migration) และ identity ของรายงาน/โรงงาน/จุดตรวจวัด, `selectedParameterCode`, `selectedParameterLabel` ซึ่งรวมหน่วย `mg/l`, `approvalTrack`, สถานะ, วันเวลา, `measurementCount` และ `statusHistory[]`

รายการ รายละเอียด และการแก้ไขรายงานยึดโรงงานที่บันทึกด้วย `bod_cod_deviation_reports.factory_id = factories.id` รายงาน legacy ที่ไม่มี `factory_id` จึงค่อยจับคู่ `fid`/`code` ด้วยเลขทะเบียนที่บันทึกไว้ การเปลี่ยนทะเบียนหรือมี master อีกแถวใช้ code ตรงกันจึงไม่ทำให้รายงานที่มี factory ID ซ้ำหรือข้ามโรงงาน ส่วนชื่อ ทะเบียน และจังหวัดของรายงานยังใช้ snapshot ตอนยื่น

```json
{
  "success": true,
  "data": [
    {
      "id": 9,
      "reportNo": "E-02-0001/2569",
      "reportSequenceNo": 3,
      "reportRound": "ครั้งที่ 1",
      "reportRoundNo": 1,
      "reportYear": 2569,
      "selectedParameterCode": "BOD",
      "selectedParameterLabel": "BOD (mg/l)",
      "factoryId": "FID-001",
      "factoryName": "บริษัท ตัวอย่าง จำกัด",
      "provinceName": "กาญจนบุรี",
      "approvalTrack": "REGIONAL",
      "statusCode": "SUBMITTED",
      "statusLabel": "ส่งรายงานแล้ว",
      "measurementCount": 1,
      "statusHistory": []
    }
  ],
  "meta": { "total": 1 }
}
```

### สร้างรายงานและ resubmit

`POST /api/v1/bod-cod-deviation-reports` และ `PUT /api/v1/bod-cod-deviation-reports/:id/resubmission` ใช้ body shape เดียวกัน โดย resubmit เพิ่ม `revisionNote` แบบ optional และเป็น full replacement ของ measurements/attachments

| Field | Type | Required | Rules |
| --- | --- | --- | --- |
| `reportRoundNo` | integer | Yes | `1` หรือ `2`; create ต้องเป็นครึ่งปีปัจจุบันตามเวลาไทย; resubmit คงรอบเดิม |
| `reportYear` | integer | Yes | พ.ศ. `2500`-`2700`; create ต้องเป็นปีปัจจุบันตามเวลาไทย; resubmit คงปีเดิม |
| `factoryId` | string \| null | No | สูงสุด 64 ตัวอักษร |
| `factoryName` | string | Yes | 1-500 ตัวอักษร |
| `factoryRegistrationNo` | string | Yes | 1-80 ตัวอักษร |
| `businessActivity` | string \| null | No | สูงสุด 255 ตัวอักษร |
| `factoryAddress` | string \| null | No | สูงสุด 1,000 ตัวอักษร |
| `provinceName` | string | Yes | 1-120 ตัวอักษร เมื่อสร้างต้องตรงกับจังหวัดที่ตรวจสอบจากข้อมูลโรงงาน เมื่อ resubmit ใช้จังหวัดที่บันทึกกับรายงานเดิม |
| `connectedMeasurementPointId` | positive integer \| null | No | id จุดตรวจวัดที่เชื่อมต่อ |
| `pointCode` | string \| null | No | สูงสุด 64 ตัวอักษร |
| `pointName` | string \| null | No | สูงสุด 255 ตัวอักษร |
| `wastewaterFlowM3PerHour` | number \| null | No | อัตราการไหล `m³/hour` |
| `samplerName` | string \| null | No | สูงสุด 255 ตัวอักษร |
| `officerRegistrationNo` | string \| null | No | สูงสุด 80 ตัวอักษร |
| `laboratoryName` | string \| null | No | สูงสุด 255 ตัวอักษร |
| `laboratoryRegistrationNo` | string \| null | No | สูงสุด 80 ตัวอักษร |
| `labReportNo` | string \| null | No | สูงสุด 120 ตัวอักษร |
| `analysisMethod` | string \| null | No | สูงสุด 255 ตัวอักษร |
| `deviceBrand`, `deviceModel`, `deviceSerialNo` | string \| null | No | แต่ละ field สูงสุด 120 ตัวอักษร |
| `selectedParameterCode` | string | Yes | `BOD` หรือ `COD`; ค่า measurement มีหน่วย `mg/l` |
| `reporterName`, `reporterPosition` | string \| null | No | แต่ละ field สูงสุด 255 ตัวอักษร |
| `measurements` | array | Yes | 1-50 รายการตามตารางถัดไป |
| `attachments` | array | No | 0-30 รายการ; default `[]` |
| `revisionNote` | string \| null | Resubmit only | สูงสุด 1,000 ตัวอักษร |

`measurements[]`:

| Field | Type | Required | Rules |
| --- | --- | --- | --- |
| `sampleDate` | string | Yes | `YYYY-MM-DD` |
| `sampleTime` | string | Yes | `HH:mm` |
| `deviceValueMgL` | number \| string | Yes | ค่าจากเครื่องมือ หน่วย `mg/l` แนะนำให้ส่งข้อความ เช่น `"4.0"` เพื่อรักษาจำนวนตำแหน่งทศนิยม |
| `deviceValueMgLText` | string | No | ส่งเพิ่มได้หากใช้ `deviceValueMgL` แบบตัวเลข เช่น `4` คู่กับ `"4.00"` ระบบใช้ข้อความนี้แสดงผล โดยค่าตัวเลขต้องตรงกัน |
| `labValueMgL` | number | Yes | ค่าจากห้องปฏิบัติการ หน่วย `mg/l` |
| `standardDeviationMgL` | number \| null | No | เกณฑ์ความคลาดเคลื่อน หน่วย `mg/l` |

ข้อความค่าจากเครื่องมือใช้เลขหน้าจุด 1–9 หลัก มีเครื่องหมาย `+` หรือ `-` นำหน้าได้ ใช้จุดเป็นทศนิยม ตำแหน่งที่เกิน 3 ต้องเป็นศูนย์เพื่อให้ค่าเท่ากับที่เก็บใน `DECIMAL(12,3)` เช่น `"4.1250"` ความยาวรวมไม่เกิน 32 ตัวอักษรหลังตัดช่องว่างหัวท้าย ค่าว่าง `null` ข้อความผิดรูปแบบ หรือสองฟิลด์มีค่าไม่ตรงกัน ตอบ `400 VALIDATION_ERROR`

หากแปลง `"4.0"` เป็นตัวเลขก่อนสร้าง JSON ค่าที่ส่งอาจเหลือเพียง `4` ซึ่งกู้จำนวนตำแหน่งเดิมไม่ได้ จึงควรส่งข้อความโดยตรง และใช้ข้อความจากรายละเอียดเมื่อต้องส่งค่าเดิมอีกครั้ง

`attachments[]`:

| Field | Type | Required | Rules |
| --- | --- | --- | --- |
| `attachmentType` | string | Yes | `SAMPLE_PHOTO`, `DEVICE_PHOTO` หรือ `LAB_REPORT` |
| `originalFileName` | string | Yes | 1-500 ตัวอักษร |
| `storedFileName` | string \| null | No | สูงสุด 500 ตัวอักษร |
| `mimeType` | string \| null | No | สูงสุด 128 ตัวอักษร |
| `fileSize` | non-negative integer \| null | No | byte |
| `storagePath` | string \| null | No | สูงสุด 1,000 ตัวอักษร |

Create สำเร็จตอบ `201 Created`, ส่ง `Location: /api/v1/bod-cod-deviation-reports/:id` และ workflow response; resubmit สำเร็จตอบ `200 OK` ด้วย shape เดียวกันและคง `reportNo` เดิม:

```json
{
  "success": true,
  "data": {
    "id": 9,
    "reportNo": "E-02-0001/2569",
    "reportSequenceNo": 1,
    "statusCode": "SUBMITTED",
    "approvalTrack": "REGIONAL",
    "currentStep": {
      "stepNo": 1,
      "roleCode": "INSPECTOR",
      "roleLabel": "เจ้าหน้าที่ศูนย์เฝ้าฯ 5 ศูนย์ (ตรวจสอบความถูกต้อง)",
      "status": "PENDING",
      "isCurrent": true
    },
    "steps": [],
    "allowedActions": ["CANCEL"]
  }
}
```

**การส่งฉบับแก้ไข** ใช้ `PUT /:id/resubmission` เมื่อทั้ง `statusCode` และ `currentStep.status` เป็น `REVISION_REQUESTED` ต้องมี `bod_cod_errors:view` และ `bod_cod_errors:edit` สำหรับรายงานนั้น ไม่ต้องมี `approve` หรือ `CANCEL` ใน `allowedActions`

- เจ้าหน้าที่และผู้ดูแลระบบ (`officer`, `admin`) ส่งได้ในขอบเขตที่ทั้ง `view` และ `edit` อนุญาต ตรวจสิทธิ์ที่ได้รับจริงแม้เปิดโหมดผ่อนการตรวจสิทธิ์เขียน ถ้า `edit` เป็น binary ให้ใช้ขอบเขต `view` สำหรับ `CENTRAL` ยังคง[ข้อจำกัดตามบทบาท](#สิทธิ์การพิจารณา)
- ผู้ประกอบการใช้ `OWN_FACTORY` เฉพาะโรงงานที่บัญชีได้รับมอบหมาย การยกเลิกยังใช้สิทธิ์เดิม
- คงโรงงาน เลขทะเบียน จังหวัด จุดตรวจวัด ปี รอบ และพารามิเตอร์เดิม ส่ง `connectedMeasurementPointId` และ `pointCode` ตามรายละเอียดเดิมทั้งสองค่า หากข้อมูลระบุตัวรายงานเปลี่ยน เช่น `provinceName` จะได้ `409 CONFLICT` พร้อม `error.details.fields`
- เมื่อสำเร็จได้ `200 OK` และ `REVISED_PENDING_REVIEW` กลับไปที่ `INSPECTOR` สถานะ `PENDING` ระบบบันทึกผู้ส่งจริงในประวัติ `RESUBMIT_REVISION`

### รายละเอียดรายงาน

`GET /api/v1/bod-cod-deviation-reports/:id` คืนข้อมูลเดียวกับรายการ และเพิ่มข้อมูลฟอร์มเต็ม, `measurements[]`, `attachments[]`, `resultNotice`, `currentStep`, `steps[]` และ `allowedActions[]`

`id` เป็น path parameter ชนิด positive integer และต้องเป็นรายงานที่ผู้ใช้เข้าถึงได้ตาม data scope

| ฟิลด์ใน `measurements[]` | ชนิด | การใช้งาน |
| --- | --- | --- |
| `deviceValueMgL` | number | ค่าจากเครื่องมือ หน่วย `mg/l` สำหรับคำนวณ เช่น `4` |
| `deviceValueMgLText` | string | ค่าที่แสดงบนรายงาน เช่น `"4.0"` หรือ `"4.00"` หากไม่มีข้อความต้นฉบับ เช่น รายงานก่อน migration `0165` จะคืนค่าตัวเลขในรูปข้อความ เช่น `"4"` โดยไม่เติมศูนย์ย้อนหลัง |

| ฟิลด์ใน `data` ของรายละเอียดรายงาน | ชนิด | การใช้งาน |
| --- | --- | --- |
| `regionName` | string \| null | ภาคจาก `provinces.region` ของจังหวัดที่บันทึกกับรายงาน คืน `null` เมื่อระบุภาคไม่ได้ |
| `resultNoticeContact` | object \| null | หน่วยงานสำหรับท้ายแบบแจ้งผล สาย `CENTRAL` ใช้กลุ่มส่วนกลาง สาย `REGIONAL` ใช้ศูนย์ตามภาคของรายงาน หากหาศูนย์ที่ตรงกันไม่ได้จะคืน `null` |
| `resultNoticeContact.name` | string | ชื่อหน่วยงานเต็มพร้อมชื่อภาคเมื่อเป็นศูนย์ภูมิภาค |
| `resultNoticeContact.phone` | string | เบอร์โทรศัพท์พร้อมขีดคั่น |
| `resultNoticeContact.extension` | string | หมายเลขต่อ แสดงหลังคำว่า “ต่อ” |
| `resultNoticeContact.email` | string | อีเมลของหน่วยงาน |

ข้อมูลผู้ดำเนินการในแต่ละขั้นตอน

| Field | Type | ความหมาย |
| --- | --- | --- |
| `steps[].stepNo` | integer | ลำดับของขั้นในรายงานฉบับนั้น รายงาน `CENTRAL` ใหม่มีขั้นอนุมัติลำดับ 3 งานเดิมที่ย้ายอาจใช้ลำดับ 4 |
| `steps[].roleCode` | string | ประเภทของขั้น ใช้ร่วมกับ `roleLabel` และ `isCurrent` เมื่อแสดงผู้ทำงานและประวัติ |
| `steps[].roleLabel` | string | ชื่อตำแหน่งและหน้าที่ของขั้น สำหรับ `CENTRAL` ใช้ค่าที่บันทึกไว้ในรายงานฉบับนั้น |
| `steps[].actorUserId` | integer \| null | รหัสผู้ดำเนินการของขั้นตอนนั้น |
| `steps[].actorName` | string \| null | ชื่อผู้อนุมัติหรือผู้ดำเนินการของขั้นตอนนั้น ใช้ชื่อที่บันทึกขณะลงนามก่อน รายงานเก่าที่ไม่มีชื่อจะอ่านคำนำหน้า ชื่อ และนามสกุลจาก `users` ตาม `actorUserId` หากไม่มีชื่อใช้ `username` เฉพาะในประวัติ |
| `steps[].signatureName` | string \| null | ชื่อและนามสกุลสำหรับบรรทัดลงชื่อโดยไม่มีคำนำหน้า บรรทัดในวงเล็บใช้ `actorName` เฉพาะเมื่อมี `signatureName` ถ้าขาดชื่อให้เว้นว่างทั้งสองบรรทัด |
| `steps[].signaturePosition` | string \| null | ตำแหน่ง (`lineNameTh`) ต่อด้วยระดับ (`levelNameTh`) โดยไม่เว้นวรรค เช่น วิศวกรปฏิบัติการ ถ้าไม่มีระดับให้ใช้ตำแหน่งอย่างเดียว |
| `steps[].isCurrent` | boolean | เป็นขั้นที่กำลังดำเนินการอยู่หรือไม่ |
| `steps[].status` | string | สถานะขั้นตอน เช่น `APPROVED`, `PENDING` หรือ `WAITING` |
| `steps[].decidedAt` | string \| null | วันเวลาที่ดำเนินการ รูปแบบ ISO 8601 |

`actorName` มี key เสมอและคืน `null` เมื่อยังไม่มีผู้ดำเนินการ หรือไม่มีทั้งชื่อที่บันทึกไว้และชื่อผู้ใช้ที่ค้นหาได้ โดยยังคง step และ `actorUserId` เดิม รายงานเก่าที่มี `actorUserId` แต่ไม่มีชื่อจะอ่านชื่อได้ทันทีโดยไม่ต้องอนุมัติซ้ำ ชื่อที่อ่านจาก `users` อาจเปลี่ยนตามข้อมูลผู้ใช้ ส่วน `currentStep` ใช้ข้อมูลเดียวกับสมาชิกของ `steps[]`

`signatureName` และ `signaturePosition` ใช้กับขั้น `RESULT_NOTICE` (ผู้ตรวจสอบ), `APPROVER` (ผู้อนุมัติ) และ `REVIEWER` (ผู้ทบทวนในประวัติเดิม) เมื่อ `status === "APPROVED"` และ `isCurrent === false` เท่านั้น ขั้นอื่นคืน `null` ทั้งคู่ ระบบเก็บข้อมูลผู้ลงนามขณะส่งแบบแจ้งผลหรืออนุมัติ สำหรับประวัติเดิมที่บันทึกข้อมูลไว้ไม่ครบ ระบบใช้ข้อมูลที่บันทึกไว้ก่อนแล้วจึงอ่านข้อมูลเจ้าหน้าที่ปัจจุบัน ข้อมูลจากบัญชีปัจจุบันอาจต่างจากวันลงนาม ใช้ตำแหน่งตามหน้าจัดการเจ้าหน้าที่ โดยเลือกค่าแรกที่มีข้อมูลจาก `lineNameTh`, `positionTypeTh` และ `mposition` ก่อนต่อระดับ หากไม่มีตำแหน่งจะคืน `null` แม้มีระดับ

เมื่อขั้นลงนามหลัง migration `0166` ไม่มีชื่อจริง ระบบจะคงช่องลงชื่อว่างแม้มีการเพิ่มชื่อในโปรไฟล์ภายหลัง หากต้องส่งแบบใหม่หลังถูกส่งกลับ ขั้นที่เริ่มใหม่จะใช้ข้อมูลผู้ลงนามรอบใหม่

```json
{
  "success": true,
  "data": {
    "id": 9,
    "reportNo": "E-02-0001/2569",
    "reportSequenceNo": 1,
    "reportRoundNo": 1,
    "reportYear": 2569,
    "selectedParameterCode": "BOD",
    "selectedParameterLabel": "BOD (mg/l)",
    "statusCode": "WAITING_RESULT_NOTICE",
    "approvalTrack": "REGIONAL",
    "provinceName": "กาญจนบุรี",
    "regionName": "ภาคตะวันตก",
    "resultNoticeContact": {
      "name": "ศูนย์วิจัยและเตือนภัยมลพิษโรงงานภาคตะวันตก",
      "phone": "02-430-6312",
      "extension": "5101",
      "email": "wimc@diw.mail.go.th"
    },
    "measurements": [
      {
        "id": 1,
        "parameterCode": "BOD",
        "sampleDate": "2026-07-01",
        "sampleTime": "09:30",
        "deviceValueMgL": 4,
        "deviceValueMgLText": "4.0",
        "labValueMgL": 1.5,
        "deviationValueMgL": 2.5,
        "standardDeviationMgL": 7,
        "isWithinStandard": true,
        "sortOrder": 1
      }
    ],
    "attachments": [],
    "resultNotice": null,
    "currentStep": {
      "id": 2,
      "stepNo": 2,
      "roleCode": "RESULT_NOTICE",
      "roleLabel": "เจ้าหน้าที่ศูนย์เฝ้าฯ 5 ศูนย์ (บันทึก/แก้ไขแบบแจ้งผล)",
      "status": "PENDING",
      "actorUserId": null,
      "actorName": null,
      "signatureName": null,
      "signaturePosition": null,
      "decidedAt": null,
      "isCurrent": true
    },
    "steps": [
      {
        "id": 1,
        "stepNo": 1,
        "roleCode": "INSPECTOR",
        "roleLabel": "เจ้าหน้าที่ศูนย์เฝ้าฯ 5 ศูนย์ (ตรวจสอบความถูกต้อง)",
        "status": "APPROVED",
        "actorUserId": 77,
        "actorName": "นาย สมชาย ใจดี",
        "signatureName": null,
        "signaturePosition": null,
        "decidedAt": "2026-09-01T10:00:00.000Z",
        "isCurrent": false
      },
      {
        "id": 2,
        "stepNo": 2,
        "roleCode": "RESULT_NOTICE",
        "roleLabel": "เจ้าหน้าที่ศูนย์เฝ้าฯ 5 ศูนย์ (บันทึก/แก้ไขแบบแจ้งผล)",
        "status": "PENDING",
        "actorUserId": null,
        "actorName": null,
        "signatureName": null,
        "signaturePosition": null,
        "decidedAt": null,
        "isCurrent": true
      },
      {
        "id": 3,
        "stepNo": 3,
        "roleCode": "APPROVER",
        "roleLabel": "ผอ.ศูนย์ (อนุมัติ)",
        "status": "WAITING",
        "actorUserId": null,
        "actorName": null,
        "signatureName": null,
        "signaturePosition": null,
        "decidedAt": null,
        "isCurrent": false
      }
    ],
    "allowedActions": []
  }
}
```

### Workflow action

`POST /api/v1/bod-cod-deviation-reports/:id/workflow-actions` เปลี่ยนขั้นหรือสถานะตามคำสั่งของผู้ใช้

`id` เป็น path parameter ชนิด positive integer

| Field | Type | Required | Rules |
| --- | --- | --- | --- |
| `action` | string | Yes | `APPROVE`, `REQUEST_REVISION` หรือ `REJECT` |
| `revisionReason` | string | เมื่อ `REQUEST_REVISION` | 1-1,000 ตัวอักษร |
| `officerNote` | string \| null | No | สูงสุด 1,000 ตัวอักษร; `REJECT` ไม่บังคับเหตุผล ส่ง omitted, `null` หรือข้อความว่างได้ โดยข้อความว่างบันทึกเป็น `null` |

```json
{
  "action": "APPROVE"
}
```

สำเร็จตอบ `200 OK` ด้วย workflow response shape เดียวกับ create ตัวอย่างย่อของผลหลังเจ้าหน้าที่ส่วนกลางส่งแบบแจ้งผลที่บันทึกแล้ว

```json
{
  "success": true,
  "data": {
    "id": 9,
    "reportNo": "E-07-0001/2569",
    "reportSequenceNo": 1,
    "approvalTrack": "CENTRAL",
    "statusCode": "WAITING_APPROVAL",
    "currentStep": {
      "id": 93,
      "stepNo": 3,
      "roleCode": "APPROVER",
      "roleLabel": "ผอ.กฝม. (อนุมัติ)",
      "status": "PENDING",
      "actorUserId": null,
      "actorName": null,
      "signatureName": null,
      "signaturePosition": null,
      "isCurrent": true
    },
    "allowedActions": []
  }
}
```

ผลของ `allowedActions` เป็นของบัญชีที่ส่งคำสั่ง เมื่อ ผอ.กฝม. เปิดรายละเอียดด้วยบัญชีที่มีสิทธิ์และอยู่ใน scope จะได้รับคำสั่งของขั้นอนุมัติ เมื่ออนุมัติสำเร็จจะได้ `statusCode: "APPROVED"` และ `currentStep: null`

ถ้าส่ง `APPROVE` ที่ขั้น `RESULT_NOTICE` ของ `CENTRAL` ก่อนบันทึกแบบแจ้งผล จะได้ `409 CONFLICT` พร้อม `error.details.reason: "RESULT_NOTICE_REQUIRED"` ให้คงข้อมูลในฟอร์ม บันทึกแบบแจ้งผล แล้วส่งอนุมัติใหม่หลังตรวจขั้นล่าสุด สำหรับ `409` จากขั้นที่เปลี่ยนไป ให้โหลดรายละเอียดใหม่ก่อนให้ผู้ใช้ดำเนินการต่อ

`REJECT` เปลี่ยน `statusCode` เป็น `REJECTED`, ปิด current step และเพิ่มประวัติผู้ดำเนินการพร้อมเหตุผลเมื่อส่งมา โดยคง `reportNo`, `reportSequenceNo`, ผลอนุมัติที่เสร็จแล้ว และประวัติเดิม หากไม่มี current step จะบันทึก event ระดับรายงานโดยไม่สร้างหรือแก้ขั้นอนุมัติ ผู้มีสิทธิ์ยังเรียก `REJECT` ซ้ำได้

### แบบแจ้งผล

`POST` และ `PUT /api/v1/bod-cod-deviation-reports/:id/result-notice` เป็น upsert alias ที่มี behavior เดียวกัน และบันทึกได้เฉพาะ current step `RESULT_NOTICE`

ต้องมี `bod_cod_errors:view` + `bod_cod_errors:approve` และผ่าน data scope ทั้งสองสิทธิ์ รวมถึง `OWN_FACTORY` รายงานต้องอยู่สถานะ `WAITING_RESULT_NOTICE` และ current step เป็น `RESULT_NOTICE` / `PENDING` สำหรับ `CENTRAL` ผู้มี role `kwp_director` บันทึกไม่ได้ การบันทึกคงขั้นเดิม และใช้ `POST /:id/workflow-actions` เพื่อส่งอนุมัติหลังบันทึกสำเร็จ

`id` เป็น path parameter ชนิด positive integer

| Field | Type | Required | Rules |
| --- | --- | --- | --- |
| `reportCorrectness` | string | Yes | `ถูกต้องครบถ้วน` หรือ `ไม่ถูกต้องครบถ้วน` |
| `checkedParameters` | string[] | Yes | 1-2 ค่า, ไม่ซ้ำ, แต่ละค่าเป็น `BOD` หรือ `COD` |
| `reviewResult` | string | Yes | `เห็นควรแจ้งผลการตรวจสอบ` หรือ `เห็นควรให้แก้ไขเพิ่มเติม` |
| `comment` | string \| null | No | สูงสุด 1,000 ตัวอักษร |
| `inspectorName` | string | Yes | field ต้องมีใน body, เป็นค่าว่างได้, สูงสุด 255 ตัวอักษร |
| `inspectorPosition` | string | Yes | field ต้องมีใน body, เป็นค่าว่างได้, สูงสุด 255 ตัวอักษร |

```json
{
  "reportCorrectness": "ถูกต้องครบถ้วน",
  "checkedParameters": ["BOD", "COD"],
  "reviewResult": "เห็นควรแจ้งผลการตรวจสอบ",
  "comment": "ตรวจสอบแล้วข้อมูลครบถ้วน",
  "inspectorName": "นางเจ้าหน้าที่ ตรวจสอบ",
  "inspectorPosition": "นักวิชาการสิ่งแวดล้อมชำนาญการ"
}
```

`inspectorName` และ `inspectorPosition` ยังคงเป็นข้อมูลฟอร์ม การแสดงผู้ลงนามให้อ่านจากขั้นที่เสร็จแล้วใน [รายละเอียดรายงาน](#รายละเอียดรายงาน) ห้ามเพิ่ม `signatureName`, `signaturePosition`, `regionName` หรือ `resultNoticeContact` ลงในคำขอบันทึก

Response `200 OK` เป็น workflow response และเพิ่ม `resultNotice` ที่มี `id`, `reportId`, input fields, `updatedBy`, `updatedAt`

## สถานะและ workflow

สถานะที่ API อาจคืนหรือรับเป็น filter

`DRAFT`, `SUBMITTED`, `REVISED_PENDING_REVIEW`, `WAITING_RESULT_NOTICE`, `WAITING_REVIEW`, `WAITING_APPROVAL`, `APPROVED`, `REJECTED`, `REVISION_REQUESTED`, `CANCELLED`

รายการและรายละเอียดคืน `approvalTrack` ที่บันทึกไว้กับรายงานเป็น `CENTRAL` หรือ `REGIONAL` ขั้นตอนใช้ `roleCode` และสถานะขั้นเป็น `PENDING`, `WAITING`, `APPROVED`, `REJECTED` หรือ `REVISION_REQUESTED`

| การดำเนินการ | ขั้นที่ดำเนินการ | `CENTRAL` | `REGIONAL` |
| --- | --- | --- | --- |
| ผู้ประกอบการยื่นรายงาน | เริ่มที่ `INSPECTOR` | `SUBMITTED` | `SUBMITTED` |
| เจ้าหน้าที่ตรวจความถูกต้อง | `INSPECTOR` | `WAITING_RESULT_NOTICE` | `WAITING_RESULT_NOTICE` |
| เจ้าหน้าที่บันทึกแบบแจ้งผลแล้วส่งอนุมัติ | `RESULT_NOTICE` | `WAITING_APPROVAL` | `WAITING_APPROVAL` |
| ผู้อำนวยการอนุมัติ | `APPROVER` | `APPROVED` โดย ผอ.กฝม. (`kpm_director`) | `APPROVED` โดย ผอ.ศูนย์ฯ ตามสายงานภูมิภาค |

`WAITING_REVIEW` และ `REVIEWER` รองรับข้อมูลและตัวกรองย้อนหลัง สายงานส่วนกลางใหม่มีขั้น `INSPECTOR` → `RESULT_NOTICE` → `APPROVER` รายงานส่วนกลางเดิมที่ยังเปิดอยู่และมีแบบแจ้งผลพร้อมส่งจะเข้าคิวอนุมัติของ ผอ.กฝม. ถ้ารายงานเดิมค้างในขั้นทบทวนหรืออนุมัติและขาดแบบแจ้งผล จะกลับไป `WAITING_RESULT_NOTICE` เพื่อให้เจ้าหน้าที่บันทึกและส่งต่อ รายงานที่สิ้นสุดแล้วคงผลและหลักฐานเดิม ประวัติการทบทวนที่บันทึกไว้ในรายงานค้างยังอ่านได้โดยขั้น `REVIEWER` เป็นประวัติ

### การเชื่อมต่อ Frontend

- ใช้ `approvalTrack` ของรายงานเพื่อเลือกสายงาน ใช้ `currentStep`, `roleCode`, `roleLabel` และ `allowedActions` จากรายละเอียดล่าสุดเพื่อเปิดปุ่มและส่งคำสั่ง ขั้นอนุมัติส่วนกลางอาจอยู่ลำดับ 3 หรือ 4 ตามที่มาของรายงาน `CANCEL` เรียกผ่าน `/cancel` แยกต่างหาก
- คิว `WAITING_APPROVAL` ส่วนกลางแสดงให้ ผอ.กฝม. ตามสิทธิ์ของบัญชี ปุ่มส่งแบบแจ้งผลกับปุ่มอนุมัติใช้ชื่อและข้อความยืนยันตามขั้นจริง จุดแจ้งงานบน Sidebar ใช้ [กติกา Menu Badge](../../shared/menu-badges/README.md#สถานะงานคำขอ)
- ตัวอย่างแบบแจ้งผลและ PDF ใช้ข้อมูลจาก `steps[]` และ `resultNoticeContact` ตาม[คู่มือแสดงผู้ลงนามและข้อมูลติดต่อ](./result-notice-frontend.md) งานส่วนกลางใหม่แสดงผู้ตรวจสอบและผู้อนุมัติ ส่วนงานเดิมแสดงผู้ทบทวนเฉพาะเมื่อมีประวัติการทบทวนที่เสร็จแล้ว
- ก่อนเปิดใช้ ให้ประสานการเปลี่ยน Backend, migration และ Frontend ในรอบเดียวกัน เพราะหน้าเดิมรอ `WAITING_REVIEW` สำหรับ ผอ.กฝม. และจะเปิดปุ่มอนุมัติส่วนกลางจาก `WAITING_APPROVAL` ไม่ได้ ตรวจคิว ปุ่ม การส่งคำสั่ง และ PDF ทั้งสองสายหลังเปลี่ยนเวอร์ชัน

## Errors

Error envelope:

```json
{
  "success": false,
  "error": {
    "code": "CONFLICT",
    "message": "BOD/COD deviation report sequence has reached 9999"
  }
}
```

| HTTP | Code | Condition | Client action |
| --- | --- | --- | --- |
| `400` | `VALIDATION_ERROR` | path/query/body ไม่ตรง schema เช่น status ไม่รู้จัก ปีหรือรอบไม่ถูกต้อง | แสดง validation และแก้ payload |
| `400` | `BAD_REQUEST` | ไม่มีไฟล์, ไฟล์ไม่รองรับ, จังหวัดไม่ตรงข้อมูลโรงงาน หรือหา region สำหรับออกเลขไม่ได้ | โหลดข้อมูลโรงงานใหม่หรือแก้ไฟล์/ข้อมูล |
| `400` | `UPLOAD_ERROR` | เกินข้อจำกัด multer เช่นไฟล์ใหญ่กว่า 5 MB | เลือกไฟล์ใหม่ |
| `401` | `UNAUTHORIZED` | token ขาด หมดอายุ หรือไม่ถูกต้อง | login ใหม่ |
| `403` | `FORBIDDEN` | ไม่มี permission หรือ role ที่ทำ action ในสายงานนั้นได้ หรือเรียก cancel โดยไม่มี `edit` scope `OWN_FACTORY` | ซ่อน action และแจ้งเรื่องสิทธิ์ |
| `404` | `NOT_FOUND` | ไม่พบรายงานใน scope ที่ใช้กับการอ่านหรือ action | กลับหน้ารายการ |
| `409` | `CONFLICT` | รอบ/สถานะ/current step ไม่อนุญาต, ส่งแบบแจ้งผล `CENTRAL` ก่อนบันทึก, identity ตอน resubmit เปลี่ยน หรือ sequence ของ region+ปีถึง `9999` | โหลดรายละเอียดล่าสุด ถ้าได้ `RESULT_NOTICE_REQUIRED` ให้บันทึกแบบแจ้งผล ถ้า sequence เต็มให้ติดต่อผู้ดูแล |

## Business Flow And Explanations

- [เลขรายงาน BOD/COD แยกตามภาคและปี](../../../evidence/bod-cod-deviation-reports/request-numbering.tdd.md)
- [Shared API index](../../shared/README.md)

### ตรวจข้อมูลและเปิดใช้สายอนุมัติส่วนกลาง

Migration `0162_align_open_bod_cod_central_approval_tracks` ใช้จังหวัดที่บันทึกกับรายงานเทียบกับ `provinces.region` ปัจจุบัน เพื่อย้ายรายงาน `REGIONAL` ของ `ภาคกลาง` ที่ยังเปิดอยู่ไปสาย `CENTRAL` พร้อมปรับขั้นงานที่ยังดำเนินการ รายงานค้างอนุมัติที่มีแบบแจ้งผลแล้วเข้าคิว ผอ.กฝม. รายงานค้างอนุมัติที่ยังไม่มีแบบแจ้งผลกลับไป `WAITING_RESULT_NOTICE` เพื่อให้เจ้าหน้าที่บันทึกก่อนส่งอนุมัติ เลขรายงาน ข้อมูลผลตรวจ แบบแจ้งผลที่บันทึกไว้ ประวัติผู้ดำเนินการ และผลของรายงานที่สิ้นสุดแล้วคงเดิม

สถานะที่ migration ตรวจคือ `DRAFT`, `SUBMITTED`, `REVISED_PENDING_REVIEW`, `WAITING_RESULT_NOTICE`, `WAITING_APPROVAL` และ `REVISION_REQUESTED` หากขั้นตอนของรายงานต่างจากที่รองรับ migration จะหยุดและย้อนการย้ายในรอบนั้น ให้ตรวจข้อมูลรายงานที่ระบุในข้อผิดพลาดก่อนรันอีกครั้ง การแก้ข้อมูลหลัง migration สำเร็จต้องใช้ migration ใหม่เพื่อรักษาประวัติที่เกิดหลังย้ายสายงาน

ก่อนรัน migration ให้สำรองฐานข้อมูลและใช้คำสั่งอ่านข้อมูลด้านล่างเพื่อนับรายงานค้างที่สายงานต่างจากภาคปัจจุบัน รายงาน `CENTRAL` ที่จับคู่จังหวัดไม่ได้หรืออยู่ภายนอก `ภาคกลาง` ให้ตรวจร่วมกับผู้ดูแลข้อมูลก่อนเปิดใช้ เพื่อให้ ผอ.กฝม. รับงานตาม scope ที่กำหนด

```sql
SELECT r.province_name, p.region, r.approval_track, r.status, COUNT_BIG(*) AS report_count
FROM dbo.bod_cod_deviation_reports AS r
LEFT JOIN dbo.provinces AS p ON p.name_th = r.province_name
WHERE r.deleted_at IS NULL
  AND r.status IN (
    'DRAFT', 'SUBMITTED', 'REVISED_PENDING_REVIEW', 'WAITING_RESULT_NOTICE',
    'WAITING_REVIEW', 'WAITING_APPROVAL', 'REVISION_REQUESTED'
  )
  AND (
    (r.approval_track = 'CENTRAL' AND (p.region IS NULL OR p.region <> N'ภาคกลาง'))
    OR (r.approval_track = 'REGIONAL' AND p.region = N'ภาคกลาง')
  )
GROUP BY r.province_name, p.region, r.approval_track, r.status;
```

ในช่วงเปลี่ยนเวอร์ชัน ให้หยุดการเขียนรายงานจาก backend เดิมระหว่างรัน migration ตามลำดับ แล้วเริ่ม backend ใหม่พร้อมหน้าเว็บที่รองรับคิว `WAITING_APPROVAL` ตรวจรายงานค้างทั้งกรณีที่มีและขาดแบบแจ้งผล และทดสอบคิวด้วยบัญชีตัวแทนทั้งสองสาย หลัง deploy ที่ได้รับอนุญาต ให้ตรวจซ้ำด้วยคำสั่งข้างต้นและตรวจ OpenAPI ที่ `/api/v1/openapi.json`

## Backend Maintainer Map

| Concern | Canonical source |
| --- | --- |
| Routes | [`bod-cod-deviation-reports.routes.ts`](../../../../../backend/src/modules/bod-cod-deviations/bod-cod-deviation-reports.routes.ts) |
| Controller | [`bod-cod-deviation-reports.controller.ts`](../../../../../backend/src/modules/bod-cod-deviations/bod-cod-deviation-reports.controller.ts) |
| Validators | [`bod-cod-deviation-reports.validator.ts`](../../../../../backend/src/modules/bod-cod-deviations/bod-cod-deviation-reports.validator.ts) |
| Public types | [`bod-cod-deviation-reports.types.ts`](../../../../../backend/src/modules/bod-cod-deviations/bod-cod-deviation-reports.types.ts) |
| Repository | [`bod-cod-deviation-reports.repository.ts`](../../../../../backend/src/modules/bod-cod-deviations/bod-cod-deviation-reports.repository.ts) |
| ข้อมูลผู้ลงนามและหน่วยงานติดต่อ | [กติกาแบบแจ้งผล](../../../../../backend/src/modules/bod-cod-deviations/bod-cod-result-notice.ts), [ทดสอบ API](../../../../../backend/tests/unit/bod-cod-central-approval.api.test.ts) |
| Runtime OpenAPI | [`poms.openapi.ts`](../../../../../backend/src/modules/api-docs/poms.openapi.ts) |
| Migration สายอนุมัติส่วนกลาง | [`0160_switch_bod_cod_central_final_approval.ts`](../../../../../backend/src/db/migrations/0160_switch_bod_cod_central_final_approval.ts) |
| Migration แก้สายงานของรายงานค้าง | [`0162_align_open_bod_cod_central_approval_tracks.ts`](../../../../../backend/src/db/migrations/0162_align_open_bod_cod_central_approval_tracks.ts), [เทส migration](../../../../../backend/tests/unit/bod-cod-central-track-alignment.migration.test.ts) |
| เก็บค่าจากเครื่องมือตามที่กรอก | รัน [`0165_preserve_bod_cod_device_value_text.ts`](../../../../../backend/src/db/migrations/0165_preserve_bod_cod_device_value_text.ts) ก่อนใช้ backend รุ่นนี้ เพื่อเพิ่ม `device_value_mg_l_text` โดยคงค่าตัวเลขและสูตรเดิม |
| ข้อมูลผู้ลงนามในแบบแจ้งผล | รัน [Migration เก็บข้อมูลผู้ลงนาม](../../../../../backend/src/db/migrations/0166_add_bod_cod_signature_snapshot.ts) ก่อนใช้ Backend รุ่นนี้ ระบบเก็บข้อมูลเมื่อส่งแบบแจ้งผลหรืออนุมัติ โดยไม่เติมข้อมูลย้อนหลัง |
| เทสสายอนุมัติส่วนกลาง | [HTTP workflow](../../../../../backend/tests/unit/bod-cod-central-approval.api.test.ts), [Migration](../../../../../backend/tests/unit/bod-cod-central-approval.migration.test.ts) |
| Submission policy | [`bod-cod-report-submission-policy.ts`](../../../../../backend/src/modules/bod-cod-deviations/bod-cod-report-submission-policy.ts) |
| Annual sequence migration | [`0124_add_bod_cod_annual_report_sequence.ts`](../../../../../backend/src/db/migrations/0124_add_bod_cod_annual_report_sequence.ts) |
| Regression tests | [`bod-cod-report-submission-policy.test.ts`](../../../../../backend/tests/unit/bod-cod-report-submission-policy.test.ts), [`bod-cod-cancellation.repository.test.ts`](../../../../../backend/tests/unit/bod-cod-cancellation.repository.test.ts), [`bod-cod-rejection.repository.test.ts`](../../../../../backend/tests/unit/bod-cod-rejection.repository.test.ts) |
| Numbering | [`bod-cod-deviation-report-number.ts`](../../../../../backend/src/modules/bod-cod-deviations/bod-cod-deviation-report-number.ts), [`bod-cod-deviation-report-numbering.repository.ts`](../../../../../backend/src/modules/bod-cod-deviations/bod-cod-deviation-report-numbering.repository.ts) |
| Tests | [`bod-cod-deviation-reports.route.test.ts`](../../../../../backend/tests/unit/bod-cod-deviation-reports.route.test.ts), [`bod-cod-deviation-reports.repository.test.ts`](../../../../../backend/tests/unit/bod-cod-deviation-reports.repository.test.ts), [`bod-cod-deviation-report-number.test.ts`](../../../../../backend/tests/unit/bod-cod-deviation-report-number.test.ts), [`bod-cod-deviation-report-numbering.repository.test.ts`](../../../../../backend/tests/unit/bod-cod-deviation-report-numbering.repository.test.ts) |
| Evidence | [เลขรายงาน BOD/COD แยกตามภาคและปี](../../../evidence/bod-cod-deviation-reports/request-numbering.tdd.md) |
