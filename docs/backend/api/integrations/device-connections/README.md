# การเชื่อมต่ออุปกรณ์

> Owner: Backend

## Overview

กลุ่มนี้ครอบ API สำหรับจัดการ connection configuration ที่ใช้ทั้งในงานขอเชื่อมต่อและใน flow ทดสอบการเชื่อมต่ออุปกรณ์

## Endpoints

| งาน                          | Method | Path                                         | Auth   | Permission                |
| ---------------------------- | ------ | -------------------------------------------- | ------ | ------------------------- |
| รายการ connection configs    | `GET`  | `/api/v1/device-connections`                 | Bearer | `cems_wpms_requests:view` |
| รายละเอียด connection config | `GET`  | `/api/v1/device-connections/:id`             | Bearer | `cems_wpms_requests:view` |
| สร้าง connection config      | `POST` | `/api/v1/device-connections`                 | Bearer | `cems_wpms_requests:edit` |
| ทดสอบ connection             | `POST` | `/api/v1/device-connections/test-connection` | Bearer | `cems_wpms_requests:edit` |

## Request Contract

`POST /device-connections` และ `POST /device-connections/test-connection` รับ config เดี่ยวผ่าน schema เดียวกัน สำหรับ batch หรือ form wrapper ให้ใช้ [API ตั้งค่าอุปกรณ์ของคำขอหรือจุดที่เชื่อมต่อแล้ว](../../menus/connection-requests/device-configs.md)

ตัวอย่าง payload:

```json
{
  "stationId": "CEMS-0001/2569",
  "protocol": "MODBUS_TCP",
  "deviceCode": "PLC-01",
  "settings": {
    "hostIp": "10.0.0.10",
    "port": 502,
    "slaveId": 1
  },
  "channels": [
    {
      "dataType": "CO (ppm)",
      "addressId": 1,
      "oxygenCorrection7Percent": true
    }
  ]
}
```

Validation หลัก:

- `stationId`: required string 1-64
- `protocol`: required enum `POMS_BOX | MODBUS_RTU | MODBUS_TCP | MSSQL | MYSQL`
- `channels`: optional array ไม่เกิน 200
- `channels[].oxygenCorrection7Percent` รับ JSON boolean เท่านั้น ละฟิลด์ใช้ `false` และค่าผิดชนิดตอบ `400 VALIDATION_ERROR`
- `statusManagement` รองรับ schedule หลายช่วง แต่ช่วงเวลาซ้อนกันของพารามิเตอร์เดียวกันจะถูก reject

ผล POST และ GET สำหรับ config จะคืน `channels[].oxygenCorrection7Percent` เป็น boolean โดยข้อมูลเดิมที่ไม่มีค่าเป็น `false` ส่วน endpoint ทดสอบตรวจ payload และสิทธิ์แบบเดิม ผลทดสอบเป็น `MOCK` ดู [รายละเอียดตัวเลือก O₂ 7%](../../menus/connection-requests/device-configs.md)

## Maintainer Links

- Routes: `backend/src/modules/device-connections/device-connections.routes.ts`
- Controller: `backend/src/modules/device-connections/device-connections.controller.ts`
- Validator: `backend/src/modules/device-connections/device-connections.validator.ts`
- OpenAPI: `backend/src/modules/api-docs/poms.openapi.ts`
