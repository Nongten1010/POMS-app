# ส่งต่อ Frontend สำหรับตัวเลือกคำนวณ O₂ 7%

[กลับไปหน้าตั้งค่าอุปกรณ์](./README.md)

เชื่อม checkbox **คำนวณ O₂ 7%** ใน dialog ตั้งค่าอุปกรณ์กับฟิลด์ `oxygenCorrection7Percent` ชนิด boolean ใช้ได้ทั้ง CEMS และ WPMS ค่าแยกตามพารามิเตอร์ของแต่ละอุปกรณ์ Worker อ่านค่าที่บันทึกผ่าน `parameterConfigs[]` และคำนวณค่าตรวจวัด ส่วน Frontend อ่านและส่งตัวเลือกของผู้ใช้ [สัญญา Integration API](../../../api/integrations/device-configs/README.md#parameterconfigs)

## อ่านและบันทึกค่า

| หน้าที่เปิด dialog | อ่านค่า | บันทึกค่า |
| --- | --- | --- |
| คำขอเชื่อมต่อ | `GET /api/v1/cems-wpms-requests/:id/device-configs?stationId=:stationId` | `POST /api/v1/cems-wpms-requests/:id/device-configs` |
| จุดที่เชื่อมต่อแล้ว | `GET /api/v1/connected-measurement-points/:stationId/device-configs` | `POST /api/v1/connected-measurement-points/:stationId/device-configs` |

1. ใน `mapParameterMappingRows` เติมค่า checkbox จาก `data.parameterMappings[].oxygenCorrection7Percent` ด้วย `mapping.oxygenCorrection7Percent === true` แถวใหม่เริ่มที่ `false` ถ้าหน้าจอใช้ raw config ให้อ่านจาก `data.rawConfigs.channels[]` โดยจับคู่ `deviceCode` และชื่อพารามิเตอร์พร้อมหน่วย
2. ใน `buildDeviceConfigChannels` ส่ง `oxygenCorrection7Percent: row.oxygenCorrection7Percent === true` ทุกแถว รวมแถวที่เอาเครื่องหมายออก ส่งใน `channels[]` สำหรับ config เดี่ยว, `configs[].channels[]` สำหรับ batch และ `config.channels[]` สำหรับ form หลายอุปกรณ์ รูปแบบ form จับคู่ช่องวัดกับอุปกรณ์ด้วย `deviceCode`
3. ส่งอุปกรณ์และ config ที่ต้องการเก็บให้ครบตามกติกาแทนที่ของ API การละฟิลด์จะตั้งค่าแถวนั้นเป็น `false` แม้เคยบันทึก `true` ข้อมูลเก่าที่ไม่มีค่าจะอ่านเป็น `false`
4. เมื่อบันทึกสำเร็จ ให้เรียก GET ตามบริบทเดิมแล้วเติมค่าจาก response หากได้ `400 VALIDATION_ERROR` ให้เก็บค่าที่กรอกไว้และแสดงข้อผิดพลาดใน dialog ฟิลด์นี้รับเฉพาะ JSON boolean ส่วน `null` สตริง และตัวเลขจะถูกปฏิเสธในแถวที่นำไปบันทึก

[สัญญา API ตั้งค่าอุปกรณ์](../../../api/menus/connection-requests/device-configs.md) · [วิธีแสดงข้อผิดพลาด](./validation-and-errors.md)

## ตัวอย่าง WPMS หลายอุปกรณ์

`POST /api/v1/connected-measurement-points/P2002/device-configs`

```json
{
  "config": {
    "stationId": "P2002",
    "device": [
      { "deviceCode": "P2002/01", "protocol": "MODBUS_TCP" },
      { "deviceCode": "P2002/02", "protocol": "DCON_ASCII" }
    ],
    "channels": [
      { "deviceCode": "P2002/01", "dataType": "COD (mg/l)", "oxygenCorrection7Percent": true },
      { "deviceCode": "P2002/02", "dataType": "BOD (mg/l)", "oxygenCorrection7Percent": false }
    ],
    "statusManagement": { "schedules": [] }
  }
}
```

ส่วนที่ใช้เติม checkbox จากผล GET ของจุดเดียวกัน

```json
{
  "success": true,
  "data": {
    "parameterMappings": [
      { "deviceCode": "P2002/01", "parameter": "COD (mg/l)", "oxygenCorrection7Percent": true },
      { "deviceCode": "P2002/02", "parameter": "BOD (mg/l)", "oxygenCorrection7Percent": false }
    ]
  }
}
```

## ตรวจรับก่อนเปิดใช้

- เชื่อม checkbox กับ Backend รุ่นที่มีสัญญานี้และรัน migration `0163` แล้วในสภาพแวดล้อมเป้าหมาย เมื่อทดสอบว่าบันทึกและอ่านค่ากลับผ่าน API ได้ ให้เอาข้อความแจ้งว่า checkbox ยังเป็นฉบับร่างออก
- ทดสอบทั้ง dialog ของคำขอและจุดที่เชื่อมต่อแล้ว ให้ครอบคลุม CEMS อุปกรณ์เดียว, WPMS หลายอุปกรณ์ และข้อมูลเดิมที่ต้องแสดงเป็นไม่เลือก
- ทดสอบบันทึก `true` แล้วโหลดกลับ จากนั้นเอาเครื่องหมายออก บันทึก `false` และโหลดกลับ ยืนยันว่าแถวอื่นยังแสดงค่าของอุปกรณ์และพารามิเตอร์ที่จับคู่ไว้

[Migration 0163](../../../../../backend/src/db/migrations/0163_add_oxygen_correction_to_device_measurement_channels.ts) · [ชุดทดสอบ HTTP](../../../../../backend/tests/unit/device-config-oxygen-correction.api.test.ts)
