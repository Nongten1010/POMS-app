# หน้าหลัก

> Owner: Backend

## Frontend Quick Start

หน้าแรกของผู้ประกอบการใช้ `GET /api/v1/operator-factories` เพื่อแสดงโรงงานของตนเองที่ sync มากับการ login ทุกแห่ง แล้วแยก `IN_POMS` กับ `NOT_IN_POMS` จาก active row ใน `cems_wpms_connected_measurement_points`. การเป็นโรงงานเข้าข่ายและสถานะคำขอเชื่อมต่อเป็นข้อมูลคนละส่วน จึงไม่ใช้แทนสถานะ POMS และ API ไม่ส่งรายละเอียดคำขอเชื่อมต่อในแต่ละ factory row.

`GET /api/v1/operator-factory-dashboard` เดิมยังคง contract แบบ connected-only สำหรับหน้าที่ต้องการโรงงาน current/live ใน POMS เท่านั้น ไม่เปลี่ยนความหมายและไม่ใช้เป็น base list ของหน้าแรกผู้ประกอบการ.

การตีความ role, permission code, grouped permission alias และ scope keyword ใช้ canonical contract เดียวกับ [สิทธิ์การใช้งาน](../permissions/README.md)

### Main Flow

1. อ่านโรงงานที่ผู้ประกอบการเป็นเจ้าของจาก factory master และ access mapping ที่ sync ตอน login โดยบังคับ effective scope เป็น `OWN_FACTORY` แม้ token จะมี scope กว้างกว่า.
2. จับคู่ active `cems_wpms_connected_measurement_points`: พบอย่างน้อยหนึ่งจุดเป็น `IN_POMS`; ไม่พบเป็น `NOT_IN_POMS`.
3. แนบ `isEligible` จาก `eligible_factories`; backend ใช้คำขอ `NEW_CONNECTION` ล่าสุดเฉพาะคำนวณ `meta.summary.connectionInProgress` ภายในและไม่ส่งรายละเอียดคำขอใน factory row.
4. แนบ favorite, จุดตรวจวัด และค่ารายชั่วโมงล่าสุดสำหรับโรงงานที่อยู่ใน POMS; โรงงานที่ยังไม่เชื่อมต่อยังคงแสดงด้วย `measurementPoints: []`.
5. ใช้ `meta.summary` แสดงจำนวนโรงงานใน POMS, อยู่ระหว่างเชื่อมต่อ และยังไม่เชื่อมต่อบนหน้าแรก.

```bash
curl --request GET \
  --url '<BASE_URL>/api/v1/operator-factories' \
  --header 'Authorization: Bearer <ACCESS_TOKEN>'
```

API สำหรับเปิด dialog ข้อมูลรายนาทีของชั่วโมงที่เลือกใช้ [สัญญาข้อมูลรายนาที](../../shared/connected-measurement-points/measurement-minutes.md) เรียกเฉพาะเมื่อเปิด dialog และใช้สิทธิ์เดียวกับตารางรายชั่วโมง

## Endpoint Summary

| งาน                          | Method | Path                                                                     | Auth   | Permission               | Contract                                                                                                                                          |
| ---------------------------- | ------ | ------------------------------------------------------------------------ | ------ | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| โรงงานของผู้ประกอบการทั้งหมด  | `GET`  | `/api/v1/operator-factories`                                             | Bearer | `dashboard:view`         | [Operator overview](#get-apiv1operator-factories)                                                                                                 |
| Dashboard โรงงานใน POMS เดิม | `GET`  | `/api/v1/operator-factory-dashboard`                                     | Bearer | `dashboard:view`         | [Connected-only dashboard](#get-apiv1operator-factory-dashboard)                                                                                  |
| จุดโรงงานสำหรับแผนที่สาธารณะ | `GET`  | `/api/v1/public/factory-map-points`                                      | No     | -                        | [Public map](#get-apiv1publicfactory-map-points)                                                                                                  |
| ข้อมูลทั่วไปของโรงงาน        | `GET`  | `/api/v1/cems-wpms-requests/factories/:factoryId/general`                | Bearer | `factories:view`         | [Factory general](#get-apiv1cems-wpms-requestsfactoriesfactoryidgeneral)                                                                          |
| ตั้งค่า favorite             | `PUT`  | `/api/v1/operator-factories/:factoryId/favorite`                         | Bearer | `dashboard.alerts:view`  | [Favorite](#put-apiv1operator-factoriesfactoryidfavorite)                                                                                         |
| ส่งออกข้อมูลตรวจวัด CSV      | `GET`  | `/api/v1/connected-measurement-points/:stationId/measurement-export.csv` | Bearer | `dashboard.stats:export` | [Measurement CSV export](../../shared/connected-measurement-points/README.md#get-apiv1connected-measurement-pointsstationidmeasurement-exportcsv) |

## Contracts

### กติกาข้อมูลหน้าหลัก

กติกาส่วนนี้ใช้กับ `GET /api/v1/operator-factory-dashboard`, `GET /api/v1/public/factory-map-points` และ [สถิติ/ปฏิทินของหน้าหลัก](../../shared/connected-measurement-points/README.md#home-measurement-rules) รวม annual path aliases ของสถิติเท่านั้น `operator-factories`, CSV export, ข้อมูลสำหรับคำขอเชื่อมต่อ และเมนูอื่นใช้ contract ของตนเอง

- รายการ dashboard และ popup แผนที่ใช้ `Asia/Bangkok` เลือกชั่วโมงล่าสุดที่มีข้อมูลและจบแล้วของแต่ละจุด โดยไม่เกินชั่วโมงก่อนหน้า: เวลา `10:30` ใช้ไม่เกิน `09:59`; เวลา `00:30` ใช้ไม่เกิน `23:59` ของวันก่อนหน้า ถ้าชั่วโมงเป้าหมายไม่มีแถวให้ย้อนใช้ชั่วโมงล่าสุดที่มี พร้อมเวลาจริงและ `freshness: "stale"` ตาม [กติกาข้อมูลล่าสุด](#latest-available-hour) ส่วนตารางสถิติและปฏิทินยังคงแสดงข้อมูลตรงวัน/ชั่วโมงของช่องนั้น
- `cdate`/`ctime` เป็นเวลาตรวจวัดหน้าเครื่อง ใช้จัดวัน/ชั่วโมง ส่วน `udate`/`utime` เป็นเวลาที่เครื่องส่งข้อมูล ทั้งสองชุดเป็นเวลา `Asia/Bangkok` ที่ต้นทางปรับแล้ว ทุกอุปกรณ์ส่งได้ถึงสิ้นสุดชั่วโมงถัดจากรอบตรวจวัด เช่นรอบ `09:00–09:59` ส่งได้ถึง `10:59:59.999…` และตั้งแต่ `11:00:00` เป็นย้อนหลัง เปอร์เซ็นต์นับเฉพาะ `Normal`/`Ok` ที่ส่งตรงเวลา โดยตัด SHUTDOWN ออกจากทั้งตัวตั้งและตัวหารแยกตามพารามิเตอร์ ใช้สูตรเดียวกันในสถิติ ปฏิทิน และ low-data; ตัวอย่าง SHUTDOWN 8 ชั่วโมงกับ Normal ส่งตรงเวลา 5 ชั่วโมงจาก 13 ชั่วโมงที่จบแล้วได้ `100%` ดูสูตร กรณีไม่มีฐานคำนวณ และช่วงต่อเนื่องใน [กติกาสถิติและปฏิทิน](../../shared/connected-measurement-points/README.md#home-measurement-rules)
- ใช้เฉพาะจุดปัจจุบันที่ไม่ลบ และ profile ปัจจุบันที่ไม่ลบ; ตัดโรงงาน inactive และโรงงาน/จุดที่ยกเลิกเชื่อมต่อออก ใช้เกณฑ์เดียวกับ [ข้อมูลทั่วไป](../general-information/README.md#กติกาการนับและการคำนวณ) เมื่อขอบเขตข้อมูลตรงกัน
- กรองการแสดงผลตามลำดับโรงงาน → จุดตรวจวัด → พารามิเตอร์ ก่อนสร้างรายการ ค่าตรวจวัด สถานะ จำนวนจุด และผลสรุป รายการที่ซ่อนไม่เป็นทั้งตัวตั้งและตัวหารของเปอร์เซ็นต์
- จุด CEMS/WPMS ที่ `monitoringPointStatus` เป็น `ได้รับการยกเว้นทั้งหมด` หรือ `อยู่ระหว่างขยายเวลา` ทั้งกรณีมีและไม่มีพารามิเตอร์ ไม่ปรากฏในรายการจุด ผลตรวจวัด และแผนที่ และไม่รวมในจำนวนจุดหรือผลสรุป
- หลังกรองทุกเงื่อนไขแล้ว หากโรงงานไม่เหลือจุดตรวจวัดที่แสดงผล ให้ตัด factory row ออกจาก dashboard/map และจำนวนโรงงานด้วย ไม่คืนแถวโรงงานที่มี `measurementPoints: []` ในสอง endpoint นี้
- `industrialAreaType`, `industrialAreaTypeLabel`, `industrialEstateCode` และ `industrialEstateName` ต้องอธิบายพื้นที่เดียวกัน เมื่อมีรหัส ชื่อ หรือประเภทพื้นที่ที่ยืนยันว่าอยู่ในนิคม ให้เป็น `INDUSTRIAL_ESTATE` และจับคู่รหัส/ชื่อกับ master เมื่อทำได้ รหัสนิคมว่างเพียงอย่างเดียวไม่ใช่หลักฐานว่าโรงงานอยู่นอกนิคม หากไม่มีทั้งรหัส ชื่อ และประเภทที่ยืนยันว่าอยู่ในนิคม คง fallback เดิมเป็น `OUTSIDE_INDUSTRIAL_ESTATE`

การแสดง `lateData`, สูตรปฏิทิน และการนับวันใช้ [สัญญาสถิติของหน้าหลัก](../../shared/connected-measurement-points/README.md#home-measurement-rules) เป็นจุดอ้างอิงเดียว

<a id="latest-available-hour"></a>

### ข้อมูลล่าสุดที่มีและสถานะข้อมูลเก่า

ใช้กับ `GET /api/v1/operator-factory-dashboard`, `GET /api/v1/public/factory-map-points` และ [Integration dashboard](../../integrations/factory-dashboard/README.md) ส่วน `operator-factories`, สถิติ ปฏิทิน และ CSV ใช้ contract เดิมของตน

| `latestMeasurement.freshness` | ความหมาย | วันเวลา |
| --- | --- | --- |
| `current` | มีแถวของชั่วโมงก่อนหน้าตาม `Asia/Bangkok` | `date`/`time` เป็น `cdate`/`ctime` จริงของแถวล่าสุดในชั่วโมงนั้น |
| `stale` | ชั่วโมงก่อนหน้าไม่มีแถว จึงเลือกชั่วโมงเก่าล่าสุดที่มี | เก็บวันเวลาจริงของข้อมูลเก่า ไม่แทนด้วยเวลาปัจจุบัน |
| `noData` | ไม่มีแถวรายชั่วโมงที่จบแล้ว หรือไม่มีตารางรายชั่วโมง | `date: null`, `time: null`, `data: []`; values ทุกพารามิเตอร์เป็น `noData` |

เลือกชั่วโมงเดียวต่อจุดและเก็บทุกแถวพารามิเตอร์/หน่วยในชั่วโมงนั้น ไม่ข้ามแถวที่ต้นทางแจ้ง `NoData` เพื่อหาค่าปกติเก่า และไม่ใช้ข้อมูลรายนาทีแทนข้อมูลรายชั่วโมง `freshness` บอกอายุของชุดข้อมูล ส่วน `values.<label>.status` บอกผลประเมินมลพิษ คุณภาพ และการส่งล่าช้า เช่นข้อมูลเก่ายังมี `status: "exceeded"` ได้

<a id="latest-hourly-criteria"></a>

ค่ารายชั่วโมงล่าสุดใน `latestMeasurement.values` ของ dashboard, popup แผนที่ และ Integration dashboard ใช้เฉพาะ `parameterStandards[].standardCriteria.rows` ตามประกาศ อก. เพื่อประเมิน `normal`/`warning`/`exceeded` โดยไม่ใช้ `eiaCriteria` เป็นเกณฑ์สำรอง หากไม่มีแถวเกณฑ์ อก. ส่วนประเมินมลพิษให้ `normal` แล้วใช้กฎคุณภาพข้อมูล สถานะเครื่อง และส่งล่าช้าตามเดิม จึงยังคืน `lateData`, `insufficient`, `noData` หรือ `invalid` ได้ เช่น `NOx (ppm)` มีแต่เกณฑ์ EIA และส่งค่าปกติ `21.52` ตรงเวลา จะไม่เป็น `warning`/`exceeded` จาก EIA

ยังคืน `parameterStandards[].eiaCriteria` ตามที่บันทึกไว้ แต่ client ต้องใช้ `latestMeasurement.values.<label>.status` สำหรับสถานะค่าล่าสุด ไม่ประเมิน EIA ซ้ำ ตารางสถิติและปฏิทินคง [กติกาเดิม](../../shared/connected-measurement-points/README.md#home-measurement-rules): ใช้เกณฑ์ อก. ก่อน และใช้ EIA เมื่อไม่มีแถวเกณฑ์ อก.

Frontend แสดงค่าจาก `latestMeasurement.values` พร้อมวันเวลาจริงและป้าย “ข้อมูลเก่า” เมื่อ `freshness: "stale"` ต้องไม่ซ่อนค่าด้วย `hasLatestHourlyMeasurement: false` เพราะ flag นี้บอกว่าทุกจุดมีแถวของชั่วโมงก่อนหน้าหรือไม่เท่านั้น ไม่เปลี่ยน `noData` ในตารางสถิติหรือคำนวณเปอร์เซ็นต์ใหม่ด้วยค่าเก่า

ตัวอย่างจุดที่ข้อมูลล่าสุดเป็นวันที่ 14 ตุลาคม ขณะเรียกวันที่ 19 ตุลาคม:

```json
{
  "date": "2026-10-14",
  "time": "04:00:00",
  "freshness": "stale",
  "values": {
    "CO (ppm)": { "value": 21.99, "displayValue": "21.99", "status": "normal" }
  }
}
```

หลักฐาน: [ทดสอบข้อมูลล่าสุดและตรวจต้นทาง P0389/S1105](../../../evidence/home/latest-available-hour-and-source-diagnostics.md) และ [ผลกระทบต่อ client](../../CHANGELOG.md#home-latest-available-hour)

### `GET /api/v1/operator-factories`

Endpoint สำหรับรายการโรงงานของบัญชีผู้เรียก ต้องมี effective `dashboard:view` โดยไม่จำกัดชื่อ role หรือ `userType` Backend บังคับอ่านเฉพาะโรงงานที่ actor มี assigned ownership ด้วย `OWN_FACTORY` แม้ permission ของเมนูจะเป็น `ALL` จึงไม่เปิดข้อมูลโรงงานของผู้อื่นจากการเพิ่มสิทธิ์ดูเมนูเพียงอย่างเดียว

Query fields:

| Field                  | Type                         | Required | Rules                                                                                              |
| ---------------------- | ---------------------------- | -------- | -------------------------------------------------------------------------------------------------- |
| `systemType`           | `CEMS` \| `WPMS`             | No       | คืนเฉพาะโรงงานที่มี active POMS point ของระบบนั้น; row ที่ยังไม่อยู่ใน POMS จะไม่ตรง filter นี้    |
| `favoriteOnly`         | boolean                      | No       | รองรับ `true`, `false`, `1`, `0`, `yes`, `no`; default `false`                                     |
| `pomsMembershipStatus` | `IN_POMS` \| `NOT_IN_POMS`   | No       | กรองจาก active `cems_wpms_connected_measurement_points` เท่านั้น                                   |

Request body: ไม่มี

Response fields:

| Field                                         | Type                                   | Meaning                                                                                                                  |
| --------------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `data[].id`                                   | integer \| null                        | `factories.id` ของ factory master                                                                                        |
| `data[].eligibleFactoryId`                    | integer \| null                        | active `eligible_factories.id`; เป็น `null` ได้และไม่ใช่ตัวตัดสิน POMS membership                                       |
| `data[].factoryId`                            | string                                 | identifier โรงงานสำหรับ path/query                                                                                       |
| `data[].factoryName`                          | string                                 | ชื่อโรงงาน; row ที่ยังไม่อยู่ใน POMS ยังคงใช้ข้อมูล factory master ที่ sync ตอน login                                    |
| `data[].newRegistrationNo`                    | string \| null                         | เลขทะเบียนใหม่จากข้อมูลโรงงานที่ผู้ประกอบการเป็นเจ้าของ                                                                  |
| `data[].oldRegistrationNo`                    | string \| null                         | เลขทะเบียนเดิม                                                                                                           |
| `data[].factoryLogoUrl`                       | string \| null                         | URL โลโก้จากข้อมูล POMS เมื่อมี                                                                                           |
| `data[].industryMainOrder`                    | string \| null                         | รหัสประเภทโรงงานหลัก                                                                                                     |
| `data[].industryMainOrderLabel`               | string \| null                         | ชื่อประเภทโรงงานหลัก                                                                                                     |
| `data[].industrySubOrder`                     | string \| null                         | รหัสประเภทย่อย                                                                                                           |
| `data[].eia` / `data[].hasEia`                | string \| null / boolean \| null       | สถานะ EIA                                                                                                                |
| `data[].regionCode` / `data[].regionName`     | string \| null                         | ภูมิภาค                                                                                                                  |
| `data[].provinceCode` / `data[].provinceName` | string \| null                         | จังหวัด                                                                                                                  |
| `data[].province` / `data[].address`          | string \| null                         | จังหวัด compatibility field และที่อยู่                                                                                   |
| `data[].latitude` / `data[].longitude`        | string \| null                         | พิกัดโรงงาน                                                                                                              |
| `data[].districtCode` / `data[].districtName` | string \| null                         | อำเภอ/เขต                                                                                                                |
| `data[].industrialAreaType`                   | enum \| null                           | `INDUSTRIAL_ESTATE` หรือ `OUTSIDE_INDUSTRIAL_ESTATE`                                                                      |
| `data[].industrialAreaTypeLabel`              | string \| null                         | label ประเภทพื้นที่อุตสาหกรรม                                                                                            |
| `data[].industrialEstateCode/Name`            | string \| null                         | รหัสและชื่อนิคมอุตสาหกรรม                                                                                                |
| `data[].isEligible`                           | boolean                                | เป็นโรงงานเข้าข่ายหรือไม่; แยกจากสถานะ POMS                                                                              |
| `data[].eligibilityStatus`                    | `เข้าข่าย` \| `ไม่เข้าข่าย`             | label ของ `isEligible`                                                                                                    |
| `data[].isFavorite`                           | boolean                                | favorite ของผู้ใช้ปัจจุบัน                                                                                                |
| `data[].pomsMembershipStatus`                 | `IN_POMS` \| `NOT_IN_POMS`             | มีหรือไม่มี active connected point                                                                                        |
| `data[].pomsMembershipStatusLabel`            | string                                 | `อยู่ในระบบ POMS` หรือ `ยังไม่อยู่ในระบบ POMS`                                                                            |
| `data[].hasLatestHourlyMeasurement`           | boolean                                | flag ข้อมูลรอบรายชั่วโมงล่าสุด ใช้กติกาเดียวกับ connected-only dashboard                                                |
| `data[].monitoringPointCountBySystem`         | array                                  | จำนวน active point แยก `CEMS` และ `WPMS`                                                                                  |
| `data[].measurementPoints`                    | array                                  | active POMS points; เป็น `[]` เมื่อ `NOT_IN_POMS`                                                                         |
| `data[].status`                               | `แสดง`                                 | display status ของ row                                                                                                    |
| `meta.total`                                  | integer                                | จำนวน row หลังใช้ query filters                                                                                           |
| `meta.summary.all`                            | integer                                | จำนวน row ทั้งหมดหลัง filter และเท่ากับ `meta.total`                                                                      |
| `meta.summary.inPoms`                         | integer                                | จำนวน `IN_POMS`                                                                                                          |
| `meta.summary.connectionInProgress`           | integer                                | จำนวน `NOT_IN_POMS` ที่ latest connection request ยังดำเนินการอยู่                                                        |
| `meta.summary.notConnected`                   | integer                                | จำนวน `NOT_IN_POMS` ที่ไม่มีคำขออยู่ระหว่างดำเนินการ                                                                      |

Minimal response (`200 OK`) สำหรับโรงงานที่ sync ตอน login แล้วและอยู่ระหว่างขอเชื่อมต่อ:

```json
{
  "success": true,
  "data": [
    {
      "id": 7,
      "eligibleFactoryId": null,
      "factoryId": "F000123",
      "factoryName": "บริษัท โรงงานตัวอย่าง จำกัด",
      "newRegistrationNo": "10120000325542",
      "oldRegistrationNo": "3-34(3)-3/54นบ",
      "factoryLogoUrl": null,
      "industryMainOrder": "106",
      "industryMainOrderLabel": "ประเภทโรงงานลำดับที่ 106",
      "industrySubOrder": "33",
      "eia": null,
      "hasEia": null,
      "regionCode": null,
      "regionName": null,
      "provinceCode": "12",
      "provinceName": "นนทบุรี",
      "province": "นนทบุรี",
      "address": "39/5 หมู่ 4 ตำบลไทรใหญ่ อำเภอไทรน้อย จังหวัดนนทบุรี 11150",
      "latitude": "13.9975",
      "longitude": "100.3125",
      "districtCode": null,
      "districtName": "ไทรน้อย",
      "industrialAreaType": "OUTSIDE_INDUSTRIAL_ESTATE",
      "industrialAreaTypeLabel": "นอกนิคมอุตสาหกรรม",
      "industrialEstateCode": null,
      "industrialEstateName": null,
      "isEligible": false,
      "eligibilityStatus": "ไม่เข้าข่าย",
      "isFavorite": false,
      "pomsMembershipStatus": "NOT_IN_POMS",
      "pomsMembershipStatusLabel": "ยังไม่อยู่ในระบบ POMS",
      "hasLatestHourlyMeasurement": false,
      "monitoringPointCountBySystem": [
        { "systemType": "CEMS", "count": 0 },
        { "systemType": "WPMS", "count": 0 }
      ],
      "status": "แสดง",
      "measurementPoints": []
    }
  ],
  "meta": {
    "total": 1,
    "summary": {
      "all": 1,
      "inPoms": 0,
      "connectionInProgress": 1,
      "notConnected": 0
    }
  }
}
```

Business and filtering rules:

- `IN_POMS` ใช้ active connected point เท่านั้น; คำขอสถานะ `CONNECTED` ที่ยังไม่มี active point ยังคงเป็น `NOT_IN_POMS`.
- `isEligible` ไม่ทำให้โรงงานเป็น `IN_POMS` และโรงงานที่ `isEligible: false` ต้องยังแสดงข้อมูล factory master ของผู้ประกอบการ.
- API ไม่คืน `latestConnectionRequest`; backend ใช้คำขอ `NEW_CONNECTION` ล่าสุดตามเวลาเฉพาะแบ่งยอด `connectionInProgress` กับ `notConnected` โดยคำขอ `ADD_MEASUREMENT_POINT` และ `ADD_PARAMETER` ไม่กระทบยอดนี้.
- `systemType` ตรวจจาก active point เท่านั้นและไม่เดาจากคำขอล่าสุด ดังนั้นใช้ `systemType` พร้อม `pomsMembershipStatus=NOT_IN_POMS` จะได้รายการว่าง.
- กลุ่ม summary แบ่งแบบไม่ซ้ำกันเป็น `inPoms`, `connectionInProgress` และ `notConnected`; ทุกค่าคำนวณหลังใช้ filters.
- สีที่ frontend แนะนำสำหรับแต่ละโรงงาน: `IN_POMS` สีเขียว และ `NOT_IN_POMS` สีเทา; `meta.summary.connectionInProgress` เป็นยอดรวมและไม่ใช้ระบุสีของ row รายโรงงาน.

Validation ผิดตอบ `400`; ไม่มี/invalid token ตอบ `401`; ไม่ใช่ operator, ไม่มี `dashboard:view` หรือไม่ผ่าน authorization ตอบ `403`. Error body ใช้ [shared error envelope](../../shared/common-api/README.md).

### `GET /api/v1/operator-factory-dashboard`

`factoryLogoUrl` ใช้แสดงรูปบนหมุดและการ์ดหน้า Home รวมถึงหน้าต่างที่เปิดจาก Home ฟิลด์นี้อาจส่ง URL รูปย่อของ JPEG หรือ PNG ที่อัปโหลดใน POMS ทั้ง endpoint นี้และ `GET /api/v1/public/factory-map-points` ใช้กติกาเดียวกัน ระหว่างที่ระบบเตรียมรูปย่อหรือเมื่อไฟล์แปลงไม่ได้ URL ดังกล่าวจะเปิดรูปต้นฉบับ เมนูรายละเอียดข้อมูลโรงงานและเอกสารใช้ URL รูปต้นฉบับตามเดิม

ระบบใช้สิทธิ์ `dashboard:view` ของผู้เรียกทั้งตอนเลือกโรงงานและอ่านค่าตรวจวัดรายชั่วโมง เมื่อสิทธิ์เป็น `IN_REGION` และไม่ได้ระบุภาคเฉพาะในสิทธิ์ของเมนู ระบบจะใช้ภาคที่กำหนดในบัญชีผู้ใช้

เมื่อเตรียมค่ารายชั่วโมงครั้งแรกครบ ระบบอ่านชุดที่ worker บันทึกไว้ใน POMS ค่าที่ต้นทางเพิ่งส่งจะปรากฏเมื่อ worker อ่านจุดนั้นสำเร็จ หากจุดใหม่หรือข้อมูลประจำจุดเปลี่ยนและยังไม่มีชุดพร้อมอ่าน `latestMeasurement` คืน `freshness: noData`, `date: null`, `time: null` และ `data: []` ชุดเก่าที่ยังตรงกับจุดคงวันเวลาตรวจวัดจริง ระหว่างเตรียมข้อมูลครั้งแรกระบบยังอ่านค่าจากต้นทาง

API เดิมนี้คงไว้แบบ connected-only: คืนเฉพาะโรงงานที่มี active POMS point และไม่คืนโรงงานของผู้ประกอบการที่ยังไม่เชื่อมต่อ. หน้าแรกผู้ประกอบการให้ใช้ `GET /api/v1/operator-factories` แทน.

Query fields:

| Field          | Type             | Required | Rules                                                          |
| -------------- | ---------------- | -------- | -------------------------------------------------------------- |
| `systemType`   | `CEMS` \| `WPMS` | No       | คืนเฉพาะโรงงานที่มี active point ของระบบนั้น                   |
| `favoriteOnly` | boolean          | No       | รองรับ `true`, `false`, `1`, `0`, `yes`, `no`; default `false` |

Request body: ไม่มี

Response fields ที่ใช้ระบุตัวโรงงานและการเชื่อมต่อ:

| Field                                                              | Type                     | Meaning                                                                                                                                                                                                                                                   |
| ------------------------------------------------------------------ | ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `data[].id`                                                        | integer \| null          | ฟิลด์เดิมสำหรับ compatibility ซึ่งมีค่าเป็น `factories.id`; เป็น `null` ได้เมื่อยังไม่มี factory master และห้าม fallback ไปใช้ ID จากตารางอื่น                                                                                                            |
| `data[].eligibleFactoryId`                                         | integer                  | `eligible_factories.id` ของโรงงาน current/live ที่เชื่อมต่ออยู่ใน POMS                                                                                                                                                                                    |
| `data[].factoryId`                                                 | string                   | identifier หลักสำหรับหน้าและจุดตรวจวัด; eligible-only row ใช้เลขทะเบียนใหม่                                                                                                                                                                               |
| `data[].factoryName`                                               | string                   | ชื่อโรงงานจาก current/live POMS point ล่าสุด; fallback เป็น active `eligible_factories` แล้วจึง factory master                                                                                                                                            |
| `data[].industrialAreaType`                                        | enum | `INDUSTRIAL_ESTATE` เมื่อมีรหัส ชื่อ หรือประเภทพื้นที่ยืนยันว่าอยู่ในนิคม; เมื่อไม่มีหลักฐานดังกล่าวคง fallback เดิมเป็น `OUTSIDE_INDUSTRIAL_ESTATE` |
| `data[].industrialAreaTypeLabel`                                   | string | label ของประเภทพื้นที่เดียวกับ `industrialAreaType` |
| `data[].industrialEstateCode`                                      | string \| null | รหัสนิคมจากข้อมูลต้นทางหรือการจับคู่ master; เป็น `null` ได้แม้ทราบว่าอยู่ในนิคมแต่ยังจับคู่ไม่ได้ |
| `data[].industrialEstateName`                                      | string \| null | ชื่อนิคมที่ตรงกับรหัสเมื่อจับคู่ได้ หรือชื่อจากต้นทางเมื่อยังจับคู่ไม่ได้ |
| `data[].newRegistrationNo`                                         | string                   | เลขทะเบียนโรงงานใหม่จาก active `eligible_factories`                                                                                                                                                                                                       |
| `data[].isEligible`                                                | `true`                   | ทุก row บนหน้าหลักเป็นโรงงานเข้าข่ายที่มี active connected point                                                                                                                                                                                          |
| `data[].eligibilityStatus`                                         | `เข้าข่าย`               | label สำหรับ UI ซึ่งสอดคล้องกับ `isEligible: true`                                                                                                                                                                                                        |
| `data[].isFavorite`                                                | boolean                  | favorite ของผู้ใช้ปัจจุบัน                                                                                                                                                                                                                                |
| `data[].hasLatestHourlyMeasurement`                                | boolean                  | `true` เมื่อทุกจุดที่ผ่าน visibility/exemption มี `measurementPoints[].data` ของชั่วโมงก่อนหน้าตาม `Asia/Bangkok`; ถ้าจุดใดไม่มีข้อมูลของชั่วโมงเป้าหมายเป็น `false` ไม่ใช้ flag นี้แทนเปอร์เซ็นต์ส่งทันเวลา และไม่ใช้ซ่อนค่าล่าสุดที่เป็นข้อมูลเก่า |
| `data[].monitoringPointCountBySystem`                              | array                    | จำนวนจุดที่ผ่าน visibility/exemption แยก `CEMS` และ `WPMS` |
| `data[].measurementPoints`                                         | array                    | connected points ที่อ่านได้ตาม scope และผ่าน visibility/exemption; มีอย่างน้อยหนึ่งจุดต่อ factory row |
| `data[].measurementPoints[].parameters`                            | string[]                 | ชื่อพารามิเตอร์พร้อมหน่วย; `Flow` หน่วย `m3/hr` ใช้ชื่อมาตรฐาน `Flow Rate (m3/hr)` เพียงชื่อเดียว                                                                                                                                                         |
| `data[].measurementPoints[].monitoringPointStatus`                 | string \| null           | สถานะระดับจุด; จุดที่ `ได้รับการยกเว้นทั้งหมด` หรือ `อยู่ระหว่างขยายเวลา` ถูกกรองออกก่อนสร้าง response และสรุปจำนวนจุด |
| `data[].measurementPoints[].parameterStandards`                    | object[]                 | เกณฑ์มาตรฐานหนึ่งรายการต่อสมาชิกใน `parameters` และเรียงลำดับเดียวกัน                                                                                                                                                                                     |
| `data[].measurementPoints[].parameterStandards[].parameter`        | string                   | ชื่อพารามิเตอร์พร้อมหน่วย                                                                                                                                                                                                                                 |
| `data[].measurementPoints[].parameterStandards[].standardCriteria` | object \| null           | เกณฑ์ตามประกาศ อก. จาก connected-point instrument snapshot                                                                                                                                                                                                |
| `data[].measurementPoints[].parameterStandards[].eiaCriteria`      | object \| null           | เกณฑ์ตาม EIA จาก connected-point instrument snapshot                                                                                                                                                                                                      |
| `data[].measurementPoints[].data[].<parameter label>`              | number \| string \| null | ใช้ค่าตรวจวัดเมื่อ StatusCode เป็น `1`; ค่าตรวจวัดที่เป็นตัวเลขติดลบ (รวม numeric string) คืน `"ERROR"`; StatusCode อื่นใช้ชื่อสถานะ เช่น `Shut Down` หรือ `No Discharge` และมีลำดับความสำคัญเหนือการตรวจค่าติดลบ                                         |
| `data[].measurementPoints[].latestMeasurement`                     | object | ค่าจากชั่วโมงล่าสุดที่มีและจบแล้วของจุดนั้น; มี field นี้เสมอใน dashboard/map |
| `data[].measurementPoints[].latestMeasurement.date`                | string \| null | `cdate` จริงของข้อมูลที่เลือกตาม `Asia/Bangkok`; ไม่มีข้อมูลคืน `null` |
| `data[].measurementPoints[].latestMeasurement.time`                | string \| null | `ctime` จริงของแถวล่าสุดในชั่วโมงที่เลือก; ไม่มีข้อมูลคืน `null` |
| `data[].measurementPoints[].latestMeasurement.freshness` | enum | `current`, `stale` หรือ `noData` ตาม [กติกาข้อมูลล่าสุด](#latest-available-hour); แยกจากสถานะรายพารามิเตอร์ |
| `data[].measurementPoints[].latestMeasurement.values`              | object | key เป็นชื่อพารามิเตอร์พร้อมหน่วย มีทุกพารามิเตอร์ที่แสดงผลของจุด |
| `data[].measurementPoints[].latestMeasurement.values.<label>.value` | number \| null | ค่าตรวจวัดที่ใช้ประเมินได้; `null` เมื่อไม่มีข้อมูลหรือแสดงเป็นสถานะ |
| `data[].measurementPoints[].latestMeasurement.values.<label>.displayValue` | string | ค่าที่ format แล้ว ชื่อ operational status หรือ `-` เมื่อไม่มีค่าที่ใช้แสดง |
| `data[].measurementPoints[].latestMeasurement.values.<label>.status` | enum | `normal`, `lateData`, `warning`, `exceeded`, `insufficient`, `noData` หรือ `invalid`; เกณฑ์มลพิษใช้เฉพาะ อก. ไม่ใช้ EIA ตาม [กติกาค่าล่าสุด](#latest-hourly-criteria) ส่วนคุณภาพข้อมูล สถานะเครื่อง และส่งล่าช้าใช้กฎเดียวกับสถิติ |
| `data[].status`                                                    | `แสดง`                   | display status ของ row                                                                                                                                                                                                                                    |
| `meta.total`                                                       | integer                  | จำนวนโรงงานหลังใช้ query filters                                                                                                                                                                                                                          |

Minimal response (`200 OK`) สำหรับโรงงานที่เจ้าหน้าที่เชื่อมโดยยังไม่มี `factories` row:

```json
{
  "success": true,
  "data": [
    {
      "id": null,
      "eligibleFactoryId": 17,
      "factoryId": "40100007125560",
      "factoryName": "บริษัท ตัวอย่าง จำกัด",
      "newRegistrationNo": "40100007125560",
      "isEligible": true,
      "eligibilityStatus": "เข้าข่าย",
      "isFavorite": false,
      "hasLatestHourlyMeasurement": true,
      "monitoringPointCountBySystem": [
        {
          "systemType": "CEMS",
          "count": 1
        },
        {
          "systemType": "WPMS",
          "count": 0
        }
      ],
      "status": "แสดง",
      "measurementPoints": [
        {
          "stationId": "S4010",
          "pointName": "ปล่องหลัก",
          "pointCode": "S4010",
          "systemType": "CEMS",
          "monitoringPointStatus": "เชื่อมต่อครบแล้ว",
          "parameters": [
            "CO (ppm)"
          ],
          "parameterStandards": [
            {
              "parameter": "CO (ppm)",
              "standardCriteria": {
                "enabled": true,
                "standardValue": 0.5,
                "rows": []
              },
              "eiaCriteria": null
            }
          ],
          "data": [
            {
              "station_id": "S4010",
              "CO (ppm)": 0.1,
              "cdate": "2026-08-08",
              "ctime": "21:00:00"
            }
          ],
          "latestMeasurement": {
            "date": "2026-08-08",
            "time": "21:00:00",
            "freshness": "current",
            "values": {
              "CO (ppm)": {
                "value": 0.1,
                "displayValue": "0.10",
                "status": "normal"
              }
            }
          }
        }
      ]
    }
  ],
  "meta": {
    "total": 1
  }
}
```

Visibility and authorization:

- ทุก scope รวม `OWN_FACTORY`, `ALL`, `IN_REGION` และ `IN_PROVINCE` คืนเฉพาะโรงงานที่มี active POMS point ใน `cems_wpms_connected_measurement_points`; โรงงานที่มีเพียง factory master หรือยังไม่เชื่อมต่อจะไม่แสดงบนหน้าหลัก.
- `ALL`, `IN_REGION` และ `IN_PROVINCE` ใช้พื้นที่จาก active `eligible_factories`; ไม่ต้องมี `factories` row.
- ใช้ `eligibleFactoryId` เมื่อต้องอ้างอิง row ใน `eligible_factories`; อย่านำไปแทน `id` เพราะเป็น ID จากคนละตาราง. ใช้ `factoryId` สำหรับ path/query ที่รับ identifier ของโรงงาน.
- `OWN_FACTORY` ต้องมีทั้ง active connected point และสิทธิ์ ownership ที่ผ่าน `user_juristics` หรือ `user_factory_access` ซึ่งอ้างถึง `factories`; ระบบไม่อนุมาน ownership จากเลขทะเบียน.
- row ที่ `eligible_factories.deleted_at` หรือ connected point `deleted_at` ไม่เป็น `null` จะไม่แสดง.
- โรงงานที่มีหลาย active points แสดงเป็นหนึ่ง factory row และรวมเฉพาะ points/parameters ที่ผ่าน [กติกาข้อมูลหน้าหลัก](#กติกาข้อมูลหน้าหลัก) ใน `measurementPoints`; `monitoringPointCountBySystem` และ `hasLatestHourlyMeasurement` ใช้ชุดที่ผ่านการกรองเดียวกัน.
- ชื่อที่ลงทะเบียนเป็น `Flow`, `Flow (m3/hr)`, `Flow Rate (m3/hr)` หรือ `Flow Rate (m³/hr)` จะถูกรวมเป็น `Flow Rate (m3/hr)` และค่าใน `measurementPoints[].data` อ่านจาก source `flow_value`.
- `parameterStandards` มีเพียง `parameter`, `standardCriteria` และ `eiaCriteria`; เมื่อไม่มีเกณฑ์ที่บันทึกไว้ field เกณฑ์จะเป็น `null` และจะไม่ส่ง device/channel config อื่นใน array นี้.
- ค่าพารามิเตอร์ใน `measurementPoints[].data` ที่เป็นตัวเลขติดลบ ทั้งชนิด number และ numeric string จะถูกแทนด้วย `"ERROR"`. การแปลงนี้ไม่ใช้กับ `station_id`, `cdate`, `ctime`, พิกัด หรือค่าเกณฑ์ และหาก StatusCode ระบุ operational status เช่น `Maintenance` หรือ `Shut Down` ระบบจะคืนชื่อสถานะนั้นตามเดิม.
- Frontend ใช้ `hasLatestHourlyMeasurement` ได้โดยตรงและไม่ต้องวนเช็ค `measurementPoints[].data` ซ้ำ. ตัวอย่างเวลาปัจจุบัน `22:50` API จะเลือกข้อมูลรอบ `21:00` เพราะรอบ `22:00` ยังถือว่าคำนวณไม่เสร็จ และแถวที่ทำให้ flag เป็น `true` ต้องมีวันปัจจุบันพร้อม `ctime` ขึ้นต้นด้วย `21:` หรือ `21.` (ช่วง `21.00-21.59 น.`). หากเวลาปัจจุบันอยู่ในช่วง `00:00-00:59` จะเลือกข้อมูลรอบ `23:00` ของวันก่อนหน้า.

### `GET /api/v1/public/factory-map-points`

Query fields:

| Field        | Type             | Required | Rules                     |
| ------------ | ---------------- | -------- | ------------------------- |
| `systemType` | `CEMS` \| `WPMS` | No       | เลือกโรงงานที่มีจุดแสดงผลอย่างน้อยหนึ่งจุดในระบบที่ระบุ โรงงานที่ผ่านตัวกรองยังคืนจุดที่แสดงผลได้ทุกระบบ |

Request body: ไม่มี

Response ใช้ identity, location, `monitoringPointCountBySystem`, `status` และ `measurementPoints` รูปแบบเดียวกับ dashboard รวมถึง `measurementPoints[].data` สำหรับข้อมูลล่าสุดรายชั่วโมงของแต่ละจุดวัด และคืน `hasLatestHourlyMeasurement` ตามกติกาเดียวกับ authenticated dashboard. Public API ไม่คืน field เฉพาะผู้ใช้คือ `isFavorite`. `measurementPoints[].data` เป็น array ว่างเมื่อไม่มีประวัติรายชั่วโมงที่จบแล้วหรือตารางรายชั่วโมงของจุดนั้น.

Popup อ่าน `measurementPoints[].latestMeasurement` และ `measurementPoints[].data` จากชั่วโมงล่าสุดที่มีและจบแล้วของแต่ละจุด ตาม [กติกาข้อมูลล่าสุด](#latest-available-hour) พารามิเตอร์ที่ไม่มีค่าในชั่วโมงที่เลือกคืน `{ "value": null, "displayValue": "-", "status": "noData" }` โดยไม่ปะค่ารายพารามิเตอร์จากชั่วโมงอื่น

API แผนที่สาธารณะเตรียมค่าตรวจวัดรายชั่วโมงเบื้องหลังเมื่อเริ่มบริการและเมื่อขึ้นนาทีใหม่ ค่าที่ต้นทางเพิ่งส่งอาจปรากฏเมื่ออ่านรอบถัดไปสำเร็จ เมื่ออ่านต้นทางล้มเหลว ระบบใช้ชุดล่าสุดที่อ่านสำเร็จได้ภายใน 120 วินาทีจากเวลาเริ่มอ่านชุดนั้น หากไม่มีชุดที่ยังใช้ได้ คำขอรอรอบที่กำลังเตรียมข้อมูลได้สูงสุด 15 วินาที แล้วอ่านค่าจากต้นทางหากยังไม่มีชุดที่ใช้ได้ หากไม่พบข้อมูลที่ตรงกับจุดเชื่อมต่อและชุดพารามิเตอร์ปัจจุบัน ระบบอ่านค่าของจุดนั้นจากต้นทาง

ทุกคำขอยังตรวจการแสดงผลของโรงงาน จุดวัด และพารามิเตอร์ตามสถานะปัจจุบัน และคำนวณ `freshness` กับ `hasLatestHourlyMeasurement` จากเวลาตรวจวัดจริงเทียบกับชั่วโมงล่าสุดที่จบแล้วตาม `Asia/Bangkok`

ตัวอย่างต่อไปนี้สมมติว่าเรียก API วันที่ `2026-08-07` ในช่วงเวลา `22:00-22:59` ตาม `Asia/Bangkok` และได้ข้อมูลรอบ `21:00` ซึ่งคำนวณเสร็จแล้ว จึงได้ `hasLatestHourlyMeasurement: true`.

```json
{
  "success": true,
  "data": [
    {
      "id": null,
      "eligibleFactoryId": 17,
      "factoryId": "40100007125560",
      "factoryName": "บริษัท ตัวอย่าง จำกัด",
      "newRegistrationNo": "40100007125560",
      "hasLatestHourlyMeasurement": true,
      "monitoringPointCountBySystem": [
        {
          "systemType": "CEMS",
          "count": 1
        },
        {
          "systemType": "WPMS",
          "count": 0
        }
      ],
      "status": "แสดง",
      "measurementPoints": [
        {
          "stationId": "S4010",
          "pointName": "ปล่องหลัก",
          "pointCode": "S4010",
          "systemType": "CEMS",
          "parameters": [
            "CO (ppm)"
          ],
          "parameterStandards": [
            {
              "parameter": "CO (ppm)",
              "standardCriteria": {
                "enabled": true,
                "standardValue": 0.5,
                "rows": []
              },
              "eiaCriteria": null
            }
          ],
          "data": [
            {
              "station_id": "S4010",
              "CO (ppm)": "Shut Down",
              "cdate": "2026-08-07",
              "ctime": "21:00:00"
            }
          ],
          "latestMeasurement": {
            "date": "2026-08-07",
            "time": "21:00:00",
            "freshness": "current",
            "values": {
              "CO (ppm)": {
                "value": null,
                "displayValue": "Shut Down",
                "status": "invalid"
              }
            }
          }
        }
      ]
    }
  ],
  "meta": {
    "total": 1
  }
}
```

การแสดงค่าตรวจวัดใน `measurementPoints[].data` ใช้ [StatusCode contract](../connection-requests/parameter-values.md#statuscode-contract) เดียวกับ connection test. Backend ไม่คืน `*_status` ใน row สำหรับแสดงผล แต่ใช้ status ของพารามิเตอร์ตัดสินว่าจะคืนค่าตรวจวัดหรือชื่อสถานะ. เมื่อ status อนุญาตให้ใช้ค่าตรวจวัด แต่ค่าเป็นตัวเลขติดลบทั้งชนิด number หรือ numeric string ระบบจะคืน `"ERROR"` เช่นเดียวกับ authenticated dashboard.

### `GET /api/v1/cems-wpms-requests/factories/:factoryId/general`

`factoryId` เป็น identifier ที่ได้จาก dashboard และต้องอยู่ใน access scope ของผู้เรียก ระบบอ่าน factory master ก่อนและ fallback ไปยัง active connected POMS factory ที่ผูก `eligible_factories` เมื่อยังไม่มี `factories` row. ฟิลด์ที่มีเฉพาะใน master เช่น `juristicId`, `systemId` และ `authorizeStart` จะเป็น `null` ในกรณี fallback.

Request body: ไม่มี

```json
{
  "success": true,
  "data": {
    "id": null,
    "eligibleFactoryId": 17,
    "factoryId": "40100007125560",
    "factoryName": "บริษัท ตัวอย่าง จำกัด",
    "newRegistrationNo": "40100007125560",
    "juristicId": null,
    "systemId": null,
    "formDefaults": {
      "factoryId": "40100007125560",
      "factoryName": "บริษัท ตัวอย่าง จำกัด",
      "factoryRegistrationNo": "40100007125560"
    }
  }
}
```

### `PUT /api/v1/operator-factories/:factoryId/favorite`

Path and body fields:

| Field        | Location | Type    | Required | Rules                                                                                                                                        |
| ------------ | -------- | ------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `factoryId`  | path     | string  | Yes      | 1-64 characters และต้องอยู่ใน access scope ของผู้เรียก; รองรับ connected eligible factory ที่ยังไม่มี `factories` row สำหรับ scope ที่อนุญาต |
| `isFavorite` | body     | boolean | Yes      | `true` เพื่อติดดาว, `false` เพื่อยกเลิก                                                                                                      |

```json
{
  "isFavorite": true
}
```

Minimal response (`200 OK`):

```json
{
  "success": true,
  "data": {
    "factoryId": "40100007125560",
    "isFavorite": true
  }
}
```

Error responses ใช้ shared error envelope. Validation ผิดตอบ `400`; ไม่ผ่าน authentication ตอบ `401`; ไม่ผ่าน permission/scope ตอบ `403` หรือ `404` ตาม access check ของ endpoint.

`public_user` ใช้ endpoint นี้ได้เมื่อมี `dashboard.alerts:view`; backend ยังคงตรวจว่า `factoryId` อยู่ใน dashboard scope ของผู้ใช้ จึงไม่ต้องเพิ่ม `factories:view` เพียงเพื่อกด favorite

## Business Flow And Explanations

- [ขอเชื่อมต่อและ Direct Connection](../connection-requests/README.md)
- [โรงงานที่เข้าข่ายและข้อมูลที่ซิงก์](../eligible-factories/README.md)
- [แผนและหลักฐานตรวจรับ handoff หน้าหลัก](../../../evidence/home/home-handoff-2026-09-23.md)

## Backend Maintainer Map

| Concern      | Canonical source                                                                                                                                                                                                                                                                                                                               |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Routes       | [connection-requests.routes.ts](../../../../../backend/src/modules/connection-requests/connection-requests.routes.ts)                                                                                                                                                                                                                          |
| Validators   | [connection-requests.validator.ts](../../../../../backend/src/modules/connection-requests/connection-requests.validator.ts)                                                                                                                                                                                                                    |
| Repository   | [connection-requests.repository.ts](../../../../../backend/src/modules/connection-requests/connection-requests.repository.ts)                                                                                                                                                                                                                  |
| Public types | [connection-requests.types.ts](../../../../../backend/src/modules/connection-requests/connection-requests.types.ts)                                                                                                                                                                                                                            |
| Tests        | [connection-requests.repository.test.ts](../../../../../backend/tests/unit/connection-requests.repository.test.ts), [connection-requests.service.test.ts](../../../../../backend/tests/unit/connection-requests.service.test.ts), [parameter-values.repository.test.ts](../../../../../backend/tests/unit/parameter-values.repository.test.ts) |
| Evidence     | [Operator-owned factory overview TDD](../../../evidence/home/operator-owned-factory-overview.tdd.md), [Officer-connected dashboard TDD](../../../evidence/home/officer-direct-connected-dashboard.tdd.md), [Current/live POMS factory name TDD](../../../evidence/home/operator-dashboard-current-factory-name.tdd.md)                                                                                                                               |
