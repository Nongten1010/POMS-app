# ผู้ประกอบการยกเลิกคำขอเชื่อมต่อ

[กลับไปหน้าเมนู](./README.md)

## `POST /api/v1/cems-wpms-requests/:id/cancel`

ให้ผู้ประกอบการยกเลิกคำขอ `OPERATOR_FORM` ของโรงงานตนเองก่อนเชื่อมต่อสำเร็จ โดยระบบเก็บคำขอและข้อมูลประกอบไว้เป็นประวัติ เปลี่ยนสถานะเป็น `CANCELED` และเพิ่ม status history โดยไม่ลบข้อมูลเดิม.

### Authentication And Permission

- Authentication: required bearer access token.
- Permission: `cems_wpms_requests:edit`.
- Data scope: ใช้ scope ของ `cems_wpms_requests:edit` และ `regionalAccess`; `OWN_FACTORY` ต้องได้รับมอบหมายโรงงานผ่าน `user_juristics` หรือ `user_factory_access` ผู้ทำรายการไม่จำเป็นต้องตรงกับ `createdBy`.
- Submission source: รองรับเฉพาะ `OPERATOR_FORM`; ไม่ใช้กับ `OFFICER_DIRECT_API`.

### Request Fields

| Field | Location | Type | Required | Description |
| --- | --- | --- | --- | --- |
| `id` | path | integer | Yes | ID คำขอ ค่าต่ำสุด `1` |
| `reason` | body | string \| null | No | เหตุผลการยกเลิก; trim ก่อนบันทึก, ค่าว่างเป็น `null`, สูงสุด 1000 ตัวอักษร |

### Request Example

ไม่ส่งเหตุผล:

```json
{}
```

ส่งเหตุผล:

```json
{
  "reason": "ยุติโครงการติดตั้งระบบตรวจวัด"
}
```

### Success Response Fields

ตอบ `200 OK` ด้วย full connection-request DTO ตาม endpoint อ่านรายละเอียด โดย field สำคัญต่อการ refresh หน้าจอมีดังนี้:

| Field | Type | Nullable | Description |
| --- | --- | --- | --- |
| `success` | boolean | No | เป็น `true` |
| `data.id` | integer | No | ID คำขอ |
| `data.status` | string | No | เป็น `CANCELED` |
| `data.statusLabel` | string | No | เป็น `ยกเลิก` |
| `data.revisionReason` | string | Yes | เหตุผลที่ส่งมา หรือ `null` |
| `data.statusHistory[]` | array | No | ประวัติสถานะ รวม event `CANCELED` ของการยกเลิกครั้งแรก |

### Success Response Example

```json
{
  "success": true,
  "data": {
    "id": 101,
    "requestNo": "CEMS-0001/2569",
    "requestType": "NEW_CONNECTION",
    "submissionSource": "OPERATOR_FORM",
    "status": "CANCELED",
    "statusLabel": "ยกเลิก",
    "revisionReason": "ยุติโครงการติดตั้งระบบตรวจวัด",
    "statusHistory": [
      {
        "status": "CANCELED",
        "statusLabel": "ยกเลิก",
        "note": "ยุติโครงการติดตั้งระบบตรวจวัด",
        "changedById": 42,
        "changedAt": "2026-07-21T12:00:00.000Z",
        "isTerminal": true
      }
    ]
  }
}
```

### Validation And Business Rules

ผู้ประกอบการยกเลิกคำขอของตนเองได้ทุกขั้นตอน ยกเว้นสถานะปลายทาง `CONNECTED` และ `CANCELED`:

| `status` | `statusLabel` ปัจจุบัน | ยกเลิกได้ |
| --- | --- | --- |
| `PENDING_DESIGN_REVIEW` | รอพิจารณาแบบ | ได้ |
| `WAITING_FACTORY_REVISION` | รอโรงงานแก้ไข | ได้ |
| `REVISED_PENDING_DESIGN_REVIEW` | แก้ไขแล้ว/รอพิจารณาแบบ | ได้ |
| `WAITING_CONNECTION` | รอโรงงานตั้งค่าอุปกรณ์ | ได้ |
| `CONNECTION_CONFIRMED` | รอเชื่อมต่อ | ได้ |
| `CONNECTED` | เชื่อมต่อแล้ว | ไม่ได้ — `409 CONFLICT` |
| `CANCELED` | ยกเลิก | ไม่ได้ — `409 CONFLICT` |

ข้อกำหนดที่เรียกสถานะปลายทางว่า “ผ่านการพิจารณา” ใช้รหัส `CONNECTED` ใน API นี้ โดย `statusLabel` ยังคงเป็น `เชื่อมต่อแล้ว`; การอนุมัติแบบที่คำขอยังอยู่ `WAITING_CONNECTION` ยังยกเลิกได้ ให้ client ใช้รหัสสถานะตัดสิน action แทนข้อความบนหน้าจอ

สำหรับปุ่มยกเลิก ให้ตรวจ permission, `createdBy`, `submissionSource = OPERATOR_FORM` และสถานะที่ยกเลิกได้ตามตาราง ทั้งหน้ารายการและรายละเอียด เมื่อสำเร็จใช้ DTO ที่ตอบกลับเพื่อ refresh สถานะ และเมื่อได้ `409` ให้อ่านรายละเอียดล่าสุดเพื่อปรับ action ตามสถานะปัจจุบัน

กติกาเพิ่มเติม:

- `CONNECTED` ยกเลิกไม่ได้; การเลิกใช้จุดที่เชื่อมต่อแล้วเป็นคนละ workflow.
- หากคำขอเป็น `CANCELED` อยู่แล้ว endpoint ตอบ `409 CONFLICT` และไม่แก้เหตุผล, เวลา, actor หรือเพิ่ม history ซ้ำ รวมกรณีมีการยกเลิกอีกคำสั่งก่อน lock แถวสำเร็จ.
- Backend lock แถวคำขอใน transaction ก่อนตรวจสถานะและเขียน history เพื่อไม่ให้ cancel แข่งกับ action อื่นแล้วสำเร็จทั้งคู่.
- เก็บ request, factory snapshot, measurement points, documents และ point codes เป็นประวัติ.
- ค่าเริ่มต้นพักการยกเลิกอัตโนมัติเมื่อพ้นกำหนด การยกเลิกโดยผู้ประกอบการยังใช้ endpoint นี้ได้ตามสถานะที่อนุญาต ดู [กำหนดตั้งค่าและยืนยันการเชื่อมต่อ](./README.md#connection-setup-deadline)
- ปิดใช้งาน device configs ของคำขอ (`request_id`) และสำเนา current ที่ `source_request_id` ตรงคำขอ พร้อม `device_measurement_channels` ด้วย soft delete (`deleted_at`, `updated_at`, `updated_by`) ใน transaction เดียวกับสถานะและ history; ไม่ลบแถวหรือค่าตั้งค่าเดิมถาวร และไม่แตะ config ของคำขออื่นหรือ config อิสระ แม้ใช้ station เดียวกัน. การยกเลิกโดยเจ้าหน้าที่และหมดเวลาอัตโนมัติใช้กติกาเดียวกัน หากปิด config ไม่สำเร็จให้ rollback การยกเลิกทั้งหมด.
- เมื่อยกเลิก [`ADD_PARAMETER`](./device-configs.md#add-parameter-device-configs) ระบบคืนชุดเดิมก่อนบันทึกครั้งแรกเมื่อมีหลักฐานอ้างอิงและ `source_request_id` ของชุดปัจจุบันยังตรงคำขอนี้ หากมีผู้บันทึกค่าปัจจุบันแยกภายหลัง ระบบคงค่าที่บันทึกภายหลังไว้ กติกานี้ใช้กับการยกเลิกโดยผู้ประกอบการ เจ้าหน้าที่ และการยกเลิกอัตโนมัติ
- การบันทึก config ล็อกคำขอและตรวจ `WAITING_CONNECTION` ซ้ำใน transaction; คำสั่งที่มาถึงหลังยกเลิกตอบ `409 CONFLICT` แทนการสร้าง config กลับมา ดู [การบันทึก config](./device-configs.md#validation-and-business-rules).
- แม้เก็บ device configs เป็นประวัติ [Integration device config](../../integrations/device-configs/README.md#สถานะคำขอและการเลือก-config) จะไม่ใช้ config ของคำขอ `CANCELED` รวมสำเนา current; ตรวจสถานะต้นทางทุกครั้งทั้งการยกเลิกโดยผู้ใช้และอัตโนมัติ
- รหัสจากคำขอ `CANCELED` ที่ยังไม่เคยเชื่อมต่อ เช่น `P0267` สามารถนำไปใช้กับคำขอใหม่ของโรงงานเดิมและ `systemType` เดิมได้ รวมคำขอที่ยกเลิกไว้ก่อน deploy การยกเลิกยังเก็บการจองเดิมไว้; backend ตรวจและเปลี่ยนเจ้าของการจองอย่างปลอดภัยใน transaction ตอน [กำหนดรหัสให้คำขอใหม่](./request-payloads-and-validation.md#business-rules) หรือสร้าง direct connection โดยคงคำขอและจุดเก่าเป็นประวัติ รหัสที่เคยเชื่อมต่อแม้เลิกใช้งานแล้ว หรือยังมีจุดอื่น/live device config ใช้งานอยู่ ไม่เข้าเงื่อนไขนำกลับมาใช้
- ถ้าคำขอที่ยกเลิกในระบบรุ่นเก่ายังมี config ค้าง เช่น `P0212` backend จะตรวจเจ้าของการจอง คำขอ โรงงาน และระบบก่อน แล้ว soft delete config ของคำขอเก่าและ current config ที่ `source_request_id` ตรงกัน พร้อม channels ใน transaction เดียวกับการนำรหัสกลับมาใช้ โดยบันทึก `updated_by` เป็นผู้อนุมัติคำขอใหม่. ต้องไม่มีประวัติจุดที่เชื่อมต่อจากคำขอเก่า รวมถึงรหัส/alias ที่ยังถูกป้องกัน. Config อิสระหรือของคำขออื่นยังขวางการใช้รหัสและตอบ `409 CONFLICT` ตามเดิม; หากการอนุมัติหรือการจองใหม่ล้มเหลว การปิด config และ channels จะ rollback ด้วย ไม่ต้องเรียกยกเลิกคำขอเก่าซ้ำ.
- เวอร์ชันนี้ไม่ส่ง email, push notification หรือ notification อื่น.

### Errors

ใช้ [shared error envelope](../../shared/README.md):

| HTTP status | Code | Condition | Client action |
| --- | --- | --- | --- |
| `400` | `VALIDATION_ERROR` | `id` ไม่ถูกต้อง, `reason` เกิน 1000 ตัวอักษร หรือมี field ที่ contract ไม่รองรับ | แสดง validation message และไม่ retry จนกว่าจะแก้ payload |
| `401` | `UNAUTHORIZED` | ไม่มีหรือใช้ bearer token ไม่ถูกต้อง | ให้ผู้ใช้เข้าสู่ระบบใหม่ |
| `403` | `FORBIDDEN` | ไม่มี edit permission หรืออยู่นอก scope/assignment | ซ่อน action และแจ้งว่าไม่มีสิทธิ์ |
| `404` | `NOT_FOUND` | ไม่พบคำขอ | refresh รายการและปิดหน้ารายละเอียดเดิม |
| `409` | `CONFLICT` | เป็น `CONNECTED`, `CANCELED`, `OFFICER_DIRECT_API` หรือมี action อื่นเปลี่ยนเป็นสถานะที่ยกเลิกไม่ได้ก่อน | refresh ด้วยข้อมูลล่าสุดและไม่ retry อัตโนมัติ |
| `409` | `CONFLICT` | คำขอ `ADD_PARAMETER` มีรหัสอ้างอิงการตั้งค่าเดิมแต่ตรวจสอบจุด อุปกรณ์ หรือช่องเดิมไม่ได้ ระบบย้อนกลับทั้งการยกเลิกและการตั้งค่า | ให้ผู้ดูแลตรวจประวัติก่อนยกเลิกอีกครั้ง |

กรณีสถานะไม่อนุญาต `error.details.currentStatus` คือสถานะที่ตรวจพบ และ `error.details.allowedStatuses` คือรหัสสถานะที่ยกเลิกได้ทั้ง 5 ค่า; กรณี source ไม่อนุญาตใช้ `error.details.submissionSource` แทน ตรวจ edit scope/assignment ก่อนส่งรายละเอียดเหล่านี้ และตรวจซ้ำหลังล็อกคำขอใน transaction

การเรียกยกเลิกซ้ำเปลี่ยนจาก `200` เป็น `409` ดู [ผลกระทบและการปรับ client](../../CHANGELOG.md#operator-cancel-terminal-statuses)

## Backend Maintainer Links

- การนำรหัสจากคำขอยกเลิกกลับมาใช้: [`reclaim-canceled-point-code.ts`](../../../../../backend/src/modules/connection-requests/reclaim-canceled-point-code.ts), [`0138_allow_canceled_point_code_reuse.ts`](../../../../../backend/src/db/migrations/0138_allow_canceled_point_code_reuse.ts), [regression tests](../../../../../backend/tests/unit/connection-requests.current-factory-profile.repository.test.ts)
- การปิด config พร้อมการยกเลิก: [`retire-request-device-configs.ts`](../../../../../backend/src/modules/device-connections/retire-request-device-configs.ts), [transaction และ delayed-write tests](../../../../../backend/tests/unit/canceled-request-device-configs.repository.test.ts)
- การป้องกันรหัสค้างหลังยกเลิก: [API regression tests](../../../../../backend/tests/unit/canceled-point-code-reuse.api.test.ts) ครอบคลุม `P0212`, การยกเลิกโดยผู้ประกอบการ/เจ้าหน้าที่/หมดเวลา, การคงประวัติ, สิทธิ์อนุมัติ, live config ของแหล่งอื่น และ transaction rollback.
- Workflow: [`workflows/operator-cancel-connection-request.md`](../../../../../workflows/operator-cancel-connection-request.md)
- Route: [`connection-requests.routes.ts`](../../../../../backend/src/modules/connection-requests/connection-requests.routes.ts)
- Controller: [`connection-requests.controller.ts`](../../../../../backend/src/modules/connection-requests/connection-requests.controller.ts)
- Validator: [`connection-requests.validator.ts`](../../../../../backend/src/modules/connection-requests/connection-requests.validator.ts)
- Types: [`connection-requests.types.ts`](../../../../../backend/src/modules/connection-requests/connection-requests.types.ts)
- Service: [`connection-requests.service.ts`](../../../../../backend/src/modules/connection-requests/connection-requests.service.ts)
- Repository: [`connection-requests.repository.ts`](../../../../../backend/src/modules/connection-requests/connection-requests.repository.ts)
- Tests: [`connection-requests.cancel.route.test.ts`](../../../../../backend/tests/unit/connection-requests.cancel.route.test.ts), [`connection-requests.cancel.service.test.ts`](../../../../../backend/tests/unit/connection-requests.cancel.service.test.ts), [`connection-requests.cancel.repository.test.ts`](../../../../../backend/tests/unit/connection-requests.cancel.repository.test.ts)
- HTTP status matrix: [`connection-requests.cancel-state.route.test.ts`](../../../../../backend/tests/unit/connection-requests.cancel-state.route.test.ts) ใช้ service จริงและจำลองเฉพาะ repository
- Runtime OpenAPI: [`connection-requests.openapi.ts`](../../../../../backend/src/modules/api-docs/connection-requests.openapi.ts), [`contract test`](../../../../../backend/tests/unit/connection-requests.cancel.openapi.test.ts)
- Evidence: [`operator-cancel-connection-request.tdd.md`](../../../../../docs/testing/operator-cancel-connection-request.tdd.md)
