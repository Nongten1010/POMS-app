# Frontend handoff: ตัวเลือกคำนวณ O₂ 7%

## จุดประสงค์

เพิ่มตัวเลือกเปิด/ปิดการคำนวณ O₂ ที่ 7% แยกตามพารามิเตอร์ใน dialog ตั้งค่าอุปกรณ์ ส่วนการเชื่อมต่อพารามิเตอร์ ใช้ทั้ง CEMS และ WPMS โดยระบบปลายทางเป็นผู้คำนวณ ไม่ใช่ frontend

## สิ่งที่ปรับใน Frontend

- เพิ่มคอลัมน์ “คำนวณ O₂ 7%” ระหว่างค่า Offset และ Encoding data
- แต่ละแถวมี checkbox ค่าเริ่มต้นไม่เลือก และเลือกได้อิสระจากแถวอื่น
- ชื่อฟิลด์ที่เสนอคือ `oxygenCorrection7Percent` ชนิด boolean: เลือกเป็น `true` ไม่เลือกเป็น `false`
- ระยะนี้เป็น UI draft เท่านั้น ยังไม่อ่านหรือส่งฟิลด์ใหม่ผ่าน API และยังไม่บันทึกถาวร เมื่อโหลดข้อมูลใหม่ตัวเลือกกลับเป็นไม่เลือก
- มีข้อความแจ้งผู้ใช้ว่าตัวเลือกยังไม่บันทึกหรือส่งไปคำนวณ
- Payload ตั้งค่าอุปกรณ์เดิม รวมถึงการทดสอบและค่า Test Mode ไม่เปลี่ยนแปลง

## งานที่ขอให้ Backend รองรับ

- บันทึกและคืนตัวเลือกนี้เป็นรายพารามิเตอร์ ทั้ง CEMS และ WPMS รวมรูปแบบอุปกรณ์เดียวและหลายอุปกรณ์
- ตำแหน่งฟิลด์ที่เสนอสำหรับ payload คือ `channels[].oxygenCorrection7Percent` หรือ `config.channels[].oxygenCorrection7Percent` ตามรูปแบบเดิมของ endpoint
- ให้รายการเดิมที่ยังไม่มีค่าตัวเลือกนี้มีความหมายเทียบเท่า `false`
- รองรับ API ตั้งค่าอุปกรณ์ของคำขอ `/api/v1/cems-wpms-requests/:id/device-configs` และจุดตรวจวัดที่เชื่อมต่อแล้ว `/api/v1/connected-measurement-points/:stationId/device-configs` รวมเส้นทางที่ใช้ร่วมกันตามสัญญาปัจจุบัน
- ปรับ `GET /api/v1/integrations/device-configs/:stationId` ให้ส่งตัวเลือกที่บันทึกไว้คู่กับพารามิเตอร์ที่เกี่ยวข้องใน `parameterConfigs` เพื่อให้ระบบปลายทางนำไปคำนวณด้วย โดยขอใช้ชื่อ `oxygenCorrection7Percent` เช่นเดียวกัน
- ไม่ให้ frontend แปลงค่าตรวจวัดหรือคำนวณ O₂ เอง

## รอการยืนยันก่อนเปิดส่ง Payload

ขอ Markdown จาก backend ยืนยันชื่อฟิลด์ ตำแหน่งใน request/response การรองรับข้อมูลเก่า และความพร้อมของ Integration API ก่อน frontend เปิดอ่าน/ส่งค่าจริงและนำข้อความรอระบบรองรับออก

เอกสารนี้เป็นข้อเสนอและบันทึกงาน frontend ไม่ใช่สัญญา API ที่เปิดใช้งานแล้ว ให้ backend ยืนยันรายละเอียดในเอกสาร canonical และ OpenAPI ของระบบ

## เอกสารอ้างอิง

- [API ตั้งค่าอุปกรณ์](../../docs/backend/api/menus/connection-requests/device-configs.md)
- [Integration Device Config](../../docs/backend/api/integrations/device-configs/README.md)
