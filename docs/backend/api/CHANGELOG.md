# API Breaking Changes

<a id="new-point-mixed-station-cleanup"></a>

## 2026-12-24 — อนุมัติจุดใหม่ได้เมื่อพบรหัสจุดอื่นในตารางทดสอบ

- **Affected canonical docs** [การล้างค่าทดสอบของจุดใหม่](./menus/connection-requests/measurement-cleanup.md)
- **Impact** สำหรับ `NEW_CONNECTION` และ `ADD_MEASUREMENT_POINT` รหัส `station_id` ต่างจุดที่ไม่ว่างเคยทำให้ระบบตอบ `503` ก่อนลบข้อมูล ขณะนี้ระบบล้างทุกแถวในตารางของจุดใหม่ที่ขอเชื่อมต่อ รวมถึงแถวต่างรหัส แล้วดำเนินการอนุมัติต่อ กติกา `ADD_PARAMETER` คงเดิม
- **Migration** ใช้คำขอเดิมได้โดยไม่ต้องเปลี่ยน payload หากต้องเก็บแถวต่างรหัส ให้แยกเก็บก่อนอนุมัติหรือลองใหม่
- **Breaking change:** yes

<a id="add-parameter-device-preservation"></a>

## 2026-12-23 — เก็บการตั้งค่าเดิมเมื่อเพิ่มพารามิเตอร์

- **Affected canonical docs:** [ตั้งค่าอุปกรณ์](./menus/connection-requests/device-configs.md#add-parameter-device-configs), [ยกเลิกคำขอ](./menus/connection-requests/operator-cancel-request.md), [Worker](./integrations/device-configs/README.md)
- **Impact:** เฉพาะ `ADD_PARAMETER` ที่ `/cems-wpms-requests/:id/device-configs` การละอุปกรณ์หรือช่องเดิมจะไม่ลบค่าที่ใช้งานอยู่ การยกเลิกคืนชุดเดิมหากมีหลักฐานอ้างอิงและค่าปัจจุบันยังมาจากคำขอนั้น
- **Migration:** รัน `0167_add_parameter_device_baseline.ts` ก่อนใช้ Backend รุ่นนี้ โหลดฟอร์มใหม่ ส่งเฉพาะพารามิเตอร์ที่เพิ่มหรือทั้งชุดก็ได้ หากพบ `409 CONFLICT` ให้ตรวจเจ้าของจุดและคำขออื่นที่กำลังตั้งค่าจุดเดียวกัน การแก้หรือลบค่าปัจจุบันโดยตรงให้ใช้ `/connected-measurement-points/:stationId/device-configs` ค่าที่หายไปก่อนหน้านี้ต้องตรวจประวัติแยกต่างหาก
- **Old contract:** [แทนที่ทั้งจุด](#request-device-station-replacement) ทุกประเภทคำขอ
- **New contract:** แบบเพิ่มพารามิเตอร์แสดงค่าที่ตั้งไว้พร้อมแถวใหม่ บันทึกแล้วคืนชุดรวมให้ผู้ใช้และ Worker คำขอประเภทอื่นและการแก้ค่าปัจจุบันโดยตรงยังแทนที่ทั้งจุด
- **Breaking change:** yes — client ที่เคยลบช่องเดิมผ่านคำขอเพิ่มพารามิเตอร์โดยละช่องนั้นต้องเปลี่ยนไปใช้การแก้ค่าปัจจุบัน

<a id="bod-cod-province-approval-track"></a>

## 2026-12-03 — เลือกสายอนุมัติ BOD/COD ตามพื้นที่จังหวัด

- **Affected canonical docs:** [กติกาการยื่นรายงาน BOD/COD](./menus/bod-cod-deviation-reports/README.md#กติกาการยื่นรายงานและเลขครั้งรายปี), [ตรวจข้อมูลและเปิดใช้สายอนุมัติส่วนกลาง](./menus/bod-cod-deviation-reports/README.md#ตรวจข้อมูลและเปิดใช้สายอนุมัติส่วนกลาง), [การแบ่งจังหวัดตามพื้นที่รับผิดชอบ](./shared/regional-jurisdictions/README.md#รายชื่อจังหวัด)
- **Impact:** รายงาน BOD และ COD ของจังหวัดภาคกลาง เช่น สิงห์บุรี เข้าสาย `CENTRAL` และใช้สิทธิ์และผู้อนุมัติปลายทางของสายส่วนกลาง รายการและรายละเอียดแสดงสายงานที่บันทึกไว้ การ resubmit ที่ส่ง `provinceName` ต่างจากรายงานเดิมตอบ `409 CONFLICT` และระบุ `provinceName` ใน `error.details.fields` ทั้งสองสาย
- **Migration:** ใช้ migration `0162_align_open_bod_cod_central_approval_tracks.ts` เพื่อย้ายรายงานค้างของจังหวัดภาคกลางที่อยู่สาย `REGIONAL` รายงานที่สิ้นสุดแล้วคงผลและหลักฐานเดิม Client โหลดรายละเอียดล่าสุดเพื่อใช้ `approvalTrack`, `currentStep` และ `allowedActions` และส่ง `provinceName` จากรายละเอียดเดิมเมื่อ resubmit ตรวจคิวทั้งสองสายพร้อม `/api/v1/openapi.json` หลัง deploy ที่ได้รับอนุญาต
- **Old contract:** กำหนด `CENTRAL` เมื่อจังหวัดเป็นกรุงเทพมหานคร จังหวัดอื่นใช้ `REGIONAL` การ resubmit ของสาย `REGIONAL` รับจังหวัดที่เปลี่ยนจากเดิม
- **New contract:** กำหนด `CENTRAL` เมื่อ `provinces.region` ของจังหวัดโรงงานเป็น `ภาคกลาง` จังหวัดในภาคอื่นใช้ `REGIONAL` ทั้งสองสายคงจังหวัดเดิมเมื่อ resubmit
- **Breaking change:** yes — สายงานและผู้มีสิทธิ์เปลี่ยนสำหรับโรงงานที่เดิมเข้าคิวผิดสาย และการ resubmit ของสาย `REGIONAL` ต้องใช้จังหวัดเดิม

<a id="bod-cod-central-final-approval"></a>

## 2026-11-29 — ผอ.กฝม. อนุมัติรายงาน BOD/COD ส่วนกลาง

- **Affected canonical docs:** [โฟลวรายงาน BOD/COD](./menus/bod-cod-deviation-reports/README.md#สถานะและ-workflow), [สิทธิ์การพิจารณา](./menus/bod-cod-deviation-reports/README.md#สิทธิ์การพิจารณา), [Menu Badge](./shared/menu-badges/README.md#สถานะงานคำขอ)
- **Impact:** เมื่อส่งแบบแจ้งผลของ `CENTRAL` ที่บันทึกแล้ว `POST /:id/workflow-actions` คืน `WAITING_APPROVAL` และขั้น `APPROVER` ของ ผอ.กฝม. ขั้นสุดท้ายใช้ `kpm_director` และทั้ง `view`/`approve` scopes ผู้มี role `kwp_director` อ่านรายงานส่วนกลางตาม `view` scope และการเขียนรายงานส่วนกลางต้องผ่านข้อกำหนด role แม้มี custom grant การส่งฉบับแก้ไขส่วนกลางต้องใช้ `provinceName` เดิม ค่า Badge งานอนุมัติอ่านตาม role สายงาน และ scope
- **Migration:** ใช้ migration `0160_switch_bod_cod_central_final_approval.ts` พร้อม backend ใหม่ งานส่วนกลางค้างที่มีแบบแจ้งผลย้ายเข้าคิว ผอ.กฝม. งานที่ขาดแบบแจ้งผลกลับให้เจ้าหน้าที่บันทึก ประวัติการทบทวนที่เกิดขึ้นจริงและผลรายงานที่สิ้นสุดแล้วคงเดิม ประสาน Frontend ให้ใช้ `WAITING_APPROVAL`, `allowedActions`, `roleCode` และ `roleLabel` ที่อ่านจาก API และรองรับขั้นอนุมัติลำดับ 3 หรือ 4 ตรวจ `/api/v1/openapi.json` หลัง deploy ที่ได้รับอนุญาต
- **Breaking change:** yes — เปลี่ยนสถานะถัดไปและผู้มีสิทธิ์ของงานส่วนกลาง ลูกค้าที่รอ `WAITING_REVIEW` หรือเปิดขั้นอนุมัติให้ ผอ.กวภ. ต้องปรับก่อนเปิดใช้

<a id="connection-request-auto-cancel-pause"></a>

## 2026-11-20 — พักการยกเลิกอัตโนมัติเมื่อพ้นกำหนดเชื่อมต่อ

- **Affected canonical docs:** [กำหนดตั้งค่าและยืนยันการเชื่อมต่อ](./menus/connection-requests/README.md#connection-setup-deadline), [ย้อนกลับไปรอตั้งค่าอุปกรณ์](./menus/connection-requests/request-payloads-and-validation.md#post-apiv1cems-wpms-requestsidstatus)
- **Impact:** ค่าเริ่มต้นคงคำขอที่พ้นกำหนดไว้ใน `WAITING_CONNECTION` และคืนวันคงเหลือ `0` ในตาราง `RETURN_TO_WAITING_CONNECTION` ใช้กติกาเดียวกันและคง `connectionDueAt` เดิม เส้นตายของ `CONFIRM` ยังคง 30 วัน
- **Migration:** อ่านสถานะจาก API และแสดงวันคงเหลือ `0` ตามค่าที่ได้ ใช้ฐานข้อมูลเดิมได้ หากเปิด `CONNECTION_REQUEST_AUTO_CANCEL_ENABLED=true` แล้วเริ่ม Backend ใหม่ รอบตรวจจะยกเลิกคำขอที่รอและพ้นกำหนดอยู่แล้วด้วย
- **Old contract:** รอบตรวจยกเลิกคำขอ `WAITING_CONNECTION` ที่พ้นกำหนด และ `RETURN_TO_WAITING_CONNECTION` คืน `CANCELED` เมื่อพ้นกำหนดเดิม
- **New contract:** ค่าเริ่มต้นพักการเปลี่ยนเป็น `CANCELED` เพราะพ้นกำหนดทั้งสองทาง
- **Breaking change:** yes — สถานะจาก API หลังพ้นกำหนดและผลของ `RETURN_TO_WAITING_CONNECTION` เปลี่ยนตามค่าเริ่มต้นใหม่

<a id="preserve-poms-point-eligibility"></a>

## 2026-11-18 — คงพารามิเตอร์ที่เข้าข่ายเมื่ออัปเดตจุด POMS

- **Affected canonical docs:** [คำขอเพิ่มพารามิเตอร์](./menus/connection-requests/request-payloads-and-validation.md#post-apiv1cems-wpms-requestsparameters), [คำขอแก้ไขจุด POMS](./menus/master-data/factory-edit-requests.md#เปลี่ยนพารามิเตอร์หลังอนุมัติ)
- **Impact:** การเชื่อมต่อคำขอ `ADD_PARAMETER` และการสร้าง ส่งกลับหลังแก้ไข และอนุมัติคำขอแก้ไขจุด POMS คง `details.eligibleParameters` เดิมเมื่อไม่ได้ส่งฟิลด์นี้ รวมกรณี `details: null`
- **Migration:** หากต้องการเปลี่ยนรายการ ให้ส่ง `details.eligibleParameters` ใหม่ ใช้ `details: { "eligibleParameters": [] }` เมื่อต้องการล้างรายการที่เข้าข่าย ใช้ schema ฐานข้อมูลเดิมได้
- **Old contract:** การบันทึก `details` บางส่วนหรือเป็น `null` อาจล้างรายการที่เข้าข่ายเดิม
- **New contract:** คงรายการเดิมเมื่อไม่ได้ระบุ `eligibleParameters` และใช้ค่าที่ระบุเมื่อส่งฟิลด์นี้
- **Breaking change:** yes — `details: null` และออบเจ็กต์ที่ละ `eligibleParameters` มีผลต่อรายการที่เข้าข่ายต่างจากเดิม

<a id="kwp-poms-eligible-parameters"></a>

## 2026-11-18 — แบบ กวภ. ใช้พารามิเตอร์ที่เข้าข่ายของจุด POMS

- **Affected canonical docs:** [รายการจุดและพารามิเตอร์ กวภ.](./menus/kwp-forms/README.md#kwp-eligible-parameters), [การส่งแบบ กวภ.04](./menus/kwp-forms/kwp04-report-condition.md#สร้างและแก้ไขแบบ)
- **Impact:** `GET /api/v1/kwp-form-reports/factories/:factoryId/measurement-points` คืน `parameterDetails` จาก `details_json.eligibleParameters` ของจุด POMS ปัจจุบัน และ `POST`/`PATCH` กวภ.01–05 ตรวจพารามิเตอร์ด้วยรายการเดียวกัน
- **Migration:** โหลดรายการจุดและ `parameterDetails` ใหม่ก่อนสร้างหรือแก้ไขแบบ แล้วส่ง `connectedPointId` และป้ายพร้อมหน่วยจากจุดที่เลือก เมื่อได้ `400 BAD_REQUEST` ให้ใช้ `error.details.allowedParameters` ตรวจตัวเลือกอีกครั้ง ใช้ข้อมูลเดิมในฐานได้โดยไม่ต้อง migrate
- **Old contract:** ใช้รายการในแบบโรงงานที่เข้าข่ายเมื่อจับคู่ได้ รวมกรณีที่รายการว่าง
- **New contract:** ยึดรายการที่เข้าข่ายของจุด POMS ปัจจุบัน คืน `[]` เมื่อไม่มีรายการที่ใช้ได้สำหรับจุดนั้น
- **Breaking change:** yes — ตัวเลือกที่แสดงและรายการที่ API ยอมรับอาจเปลี่ยนเมื่อข้อมูลสองแหล่งต่างกัน

<a id="latest-hourly-diw-criteria-only"></a>

## 2026-11-13 — ค่ารายชั่วโมงล่าสุดใช้เฉพาะเกณฑ์ อก.

- **Affected canonical docs:** [ค่าล่าสุดหน้าหลัก](./menus/home/README.md#latest-hourly-criteria), [Integration dashboard](./integrations/factory-dashboard/README.md), [สถิติและปฏิทิน](./shared/connected-measurement-points/README.md#home-measurement-rules)
- **Impact:** `latestMeasurement.values.<label>.status` ใน `GET /api/v1/operator-factory-dashboard`, `GET /api/v1/public/factory-map-points`, `GET /integrations/lasthour/factories/:registrationNo` และ compatibility endpoint `GET /api/v1/integrations/factories/:registrationNo/dashboard` ประเมินมลพิษจาก `standardCriteria.rows` ตามประกาศ อก. เท่านั้น ไม่ใช้ `eiaCriteria` เป็นเกณฑ์สำรอง ทั้งข้อมูล `current` และ `stale`; หากไม่มีแถวเกณฑ์ อก. ส่วนประเมินมลพิษให้ `normal` ก่อนกฎคุณภาพข้อมูล สถานะเครื่อง และส่งล่าช้า
- **Migration:** client ใช้สถานะจาก `latestMeasurement.values` และเลิกคำนวณ EIA ซ้ำสำหรับค่าล่าสุด ยังคงรับ `parameterStandards[].eiaCriteria` ได้ตามเดิม ตารางสถิติและปฏิทินคงกติกาใช้เกณฑ์ อก. ก่อนแล้วใช้ EIA เมื่อไม่มีเกณฑ์ อก. ไม่ต้อง migrate ฐานข้อมูล หลัง deploy ที่ได้รับอนุญาตตรวจ `/api/v1/openapi.json` ให้ตรงกับสัญญานี้
- **Old contract:** ค่าล่าสุดใช้เกณฑ์ อก. ก่อน หากไม่มีแถวเกณฑ์ อก. จะใช้ EIA
- **New contract:** ค่าล่าสุดใช้เฉพาะเกณฑ์ อก.; รูปแบบ response ชื่อฟิลด์ หน่วยพารามิเตอร์ และสิทธิ์คงเดิม
- **Breaking change:** yes — สถานะค่าล่าสุดอาจเปลี่ยนจาก `warning`/`exceeded` เป็น `normal` หรือ `lateData` เมื่อเดิมอ้างอิง EIA

<a id="reporting-completeness-exclude-shutdown"></a>

## 2026-11-12 — ตัด SHUTDOWN ออกจากเปอร์เซ็นต์การส่งข้อมูล

- **Affected canonical docs:** [สถิติและปฏิทิน](./shared/connected-measurement-points/README.md#home-measurement-rules), [หน้าหลัก](./menus/home/README.md#กติกาข้อมูลหน้าหลัก)
- **Impact:** เปอร์เซ็นต์ส่งตรงเวลา/ส่งช้าใน summary, สรุปรายพารามิเตอร์, ปฏิทิน และแถวรายชั่วโมง รวม annual aliases ตัด `Shut Down` (code `6`) ออกจากทั้งตัวตั้งและตัวหาร แม้มีค่า `0`, ไม่มีค่าตัวเลข หรือส่งช้า ใช้สถานะล่าสุดของพารามิเตอร์ในชั่วโมงนั้นตามแถวที่เลือกแสดง; low-data และรายละเอียดใช้ฐานเดียวกัน ชั่วโมงขาดและสถานะอื่นยังอยู่ในตัวหาร
- **Migration:** client ใช้เปอร์เซ็นต์จาก API แทนสูตรเดิม และรองรับ `null` ของเปอร์เซ็นต์รายวันเมื่อทุก expected bucket เป็น SHUTDOWN; แถวรายชั่วโมงที่ไม่มีพารามิเตอร์ที่ต้องส่งยังคืน `0` ไม่มี database migration และไม่เปลี่ยน source data หรือข้อความแสดงสถานะ หลัง deploy ที่ได้รับอนุญาต ตรวจ `/api/v1/openapi.json` ให้ตรงกับสัญญานี้
- **Old contract:** SHUTDOWN ที่มีตัวเลขนับเป็นข้อมูลรับเข้า และทุกชั่วโมงยังอยู่ในตัวหาร; SHUTDOWN ที่ไม่มีค่าตัวเลขทำให้เปอร์เซ็นต์ต่ำลง
- **New contract:** เฉพาะ Normal/Ok ที่มีค่าตัวเลขตรงหน่วยนับเป็นข้อมูลรับเข้า โดยหัก SHUTDOWN ตามพารามิเตอร์ออกจากฐาน เช่น Normal ส่งตรงเวลา 5 ชั่วโมงกับ SHUTDOWN 8 ชั่วโมงจาก 13 ชั่วโมงที่จบแล้ว ได้ `5 / (13 - 8) = 100%`; วันที่จบแล้วเป็น SHUTDOWN ครบทุกชั่วโมงไม่เป็นวัน low-data และหยุดช่วงต่อเนื่อง
- **Breaking change:** yes — ความหมายของเปอร์เซ็นต์และ low-data เปลี่ยน แม้ชื่อ field, URL, permissions และสถานะแสดงผลเดิม

<a id="measurement-calendar-and-csv-matching"></a>

## 2026-11-11 — ตรวจวันที่จริงและจับคู่ค่าตรวจวัด CSV ตามหน่วย

- **Affected contracts:** [ค่าตรวจวัดดิบ](./menus/connection-requests/parameter-values.md), [สถิติและ CSV](./shared/connected-measurement-points/README.md)
- **Impact:** `GET /parameter-values` (`startDate`, `endDate`) และ `GET /connected-measurement-points/:stationId/measurement-statistics` (`date`) รวม annual path ปฏิเสธวันที่ไม่มีจริงหรือปี `0000` ด้วย `400 VALIDATION_ERROR`. CSV ไม่คัดลอก generic ที่ไม่มีหน่วยไปยังหลายหน่วยของชื่อเดียวกัน และรองรับ underscore/legacy family เดียวกับ API อื่น
- **Migration:** client ต้องส่งวันจริงตามปฏิทินคริสต์ศักราช ปี `0001`–`9999`; แก้ต้นทางให้ระบุหน่วยหรือใช้ dedicated column เมื่อชื่อเดียวลงทะเบียนหลายหน่วย. CSV cell ที่เคยเดาหน่วยจะว่างเมื่อกำกวม; ไม่ต้อง migrate ฐานข้อมูลและไม่มีการแปลงหน่วยอัตโนมัติ
- **Old contract:** วันที่บางค่าถูก `Date.parse` เลื่อนไปเดือนถัดไป; CSV อาจซ้ำค่าข้ามหน่วยหรือไม่พบคอลัมน์เช่น `pm2_5_value`
- **New contract:** ยืนยันวันที่จริงก่อนอ่านข้อมูล และ CSV เลือก value/status/completeness จาก physical family ที่ตรงกัน
- **Breaking change:** yes — validation เข้มขึ้นและ CSV ที่เคยมีค่าจากหน่วยกำกวมเปลี่ยนเป็นช่องว่าง

<a id="kwp04-report-condition"></a>

## 2026-11-10 — บังคับรายงานตามเงื่อนไขต่อรายการตรวจวัด กวภ.04

- **Affected menu:** [แจ้งแบบ กวภ.](./menus/kwp-forms/README.md), [รายงานตามเงื่อนไข กวภ.04](./menus/kwp-forms/kwp04-report-condition.md)
- **Impact:** `POST/PATCH /kwp-form-submissions/kwp04` บังคับ `measurementItems[].reportCondition` ทุกแถวเป็น string `4(1)`, `4(2)`, `11(3)` หรือ `16`; client เดิมที่ไม่ส่งได้ `400 VALIDATION_ERROR`. GET/PATCH detail คืนค่าต่อแถว; ข้อมูลเก่าเป็น `null`. resubmit ที่ยังไม่มีเงื่อนไขครบได้ `400 BAD_REQUEST` โดยไม่เปลี่ยนสถานะ
- **Migration:** รัน migration 0159 ก่อนเริ่ม backend ใหม่; ไม่มี default/backfill และไม่เปลี่ยนข้อมูล กวภ.02. client ต้องให้ผู้ใช้เลือกเงื่อนไขทุกแถวก่อน POST/PATCH แล้วจึงเรียก resubmit ด้วย payload เดิมที่รับเฉพาะ note; เปิดอ่านข้อมูลเก่าได้และไม่เดาค่าให้. rollback แอปให้เก็บคอลัมน์ไว้; หลัง deploy ตรวจ runtime OpenAPI ให้ตรงกับ canonical docs
- **Old contract:** กวภ.02/04 ใช้ request schema เดียวกันและไม่รับ/ไม่คืน `reportCondition`
- **New contract:** กวภ.04 ใช้ `Kwp04Request` และ `Kwp04SubmissionDetailResponse`; กวภ.02 คง contract เดิมและไม่รับ/ไม่คืนฟิลด์ใหม่
- **Breaking change:** yes — เพิ่มฟิลด์บังคับสำหรับการสร้าง/แก้ไข กวภ.04 และตรวจข้อมูลก่อนส่งซ้ำ

<a id="home-general-current-point-counts"></a>

## 2026-11-10 — หน้าแรกและข้อมูลทั่วไปนับจากจุดปัจจุบันที่ผ่านเกณฑ์เดียวกัน

- **Affected canonical docs:** [ข้อมูลทั่วไป](./menus/general-information/README.md#กติกาการนับและการคำนวณ), [หน้าแรก](./menus/home/README.md#กติกาข้อมูลหน้าหลัก), [สถิติ/ปฏิทิน](./shared/connected-measurement-points/README.md#home-measurement-rules)
- **Impact:** `GET /general-information` ไม่นับจุด/profile ที่ลบ โรงงาน inactive โรงงาน/จุดที่ซ่อนหรือยกเลิกเชื่อมต่อ จุดยกเว้นทั้งหมด และจุดขยายเวลา; `operator-factory-dashboard` และ `public/factory-map-points` ตัดจุดขยายเวลาเพิ่มเติม ทั้งกรณีมีและไม่มีพารามิเตอร์ เมื่อไม่เหลือจุดไม่นับโรงงาน ทั้ง 4 หัวข้อรายงานใช้ชุดจุดเดียวกัน และไม่นับพารามิเตอร์ที่ซ่อน
- **Migration:** ยกเลิกสมมติฐานว่าข้อมูลทั่วไปเป็นยอดประวัติที่เคยเชื่อมต่อ โหลด snapshot ใหม่หลัง release; เปรียบเทียบกับหน้าแรกเฉพาะระบบ พื้นที่และตัวกรองเดียวกัน ข้อมูลทั่วไปยังเป็นยอดทั่วประเทศ ไม่มี schema/database migration. การเรียกสถิติหรือปฏิทิน (รวม annual aliases) ของจุดขยายเวลาตอบ `404 NOT_FOUND` เช่นจุดที่ไม่แสดงอื่น ๆ. release `c6b13c06` ติดตั้งแล้วและ runtime OpenAPI ตรงกับ source; การเทียบยอดจริงกับข้อมูลทั่วไป/dashboard ยังรอ session เจ้าหน้าที่ที่ดูทั่วประเทศ ดู [หลักฐาน release](../evidence/general-information/http-api.tdd.md#ผลเผยแพร่กติกานับร่วมกับหน้าแรก)
- **Old contract:** ข้อมูลทั่วไปรวมประวัติ deleted/disconnected ที่ไม่ซ่อน ใช้ rollup ให้จุดแสดงเปิดโรงงานได้ และหน้าแรกยังแสดงจุดขยายเวลา
- **New contract:** ทั้งสองส่วนใช้จุดปัจจุบันและสถานะตามลำดับโรงงาน → จุด → พารามิเตอร์ โรงงานที่ซ่อนหรือยกเลิกเชื่อมต่อไม่เปิดกลับเพราะจุดภายในแสดง
- **Breaking change:** yes — เปลี่ยนขอบเขตยอดและการเข้าถึงจุดขยายเวลาจาก contract เดิม แม้ request/response schema และสิทธิ์เดิม

<a id="operator-factory-row-id"></a>

## 2026-11-10 — รายการโรงงานผู้ประกอบการคืนคีย์แถวสำหรับโรงงานที่ไม่มี master

- **Affected canonical docs:** [คำขอเชื่อมต่อ: คีย์แถวโรงงานผู้ประกอบการ](./menus/connection-requests/README.md#operator-factory-row-id)
- **Impact:** `GET /api/v1/cems-wpms-requests/operator-factories` คืน `data[].id` เป็น `number | string` ที่ไม่เป็น `null`. โรงงานผูกเพิ่มที่ไม่มี supporting master เคยได้ `null` จาก `factory_access_identities` และทำให้ตารางที่ใช้ `id` เป็นคีย์แถวแสดงไม่ได้; backend เปลี่ยนเฉพาะคีย์แถวของ response เป็น `factory-<factoryId>` โดยคง ID ตัวเลขของ master เดิม
- **Migration:** Consumer ที่ตรวจชนิด `id` เป็น `number | null` ต้องรองรับ `number | string` และถือเป็นคีย์รายการ ไม่ parse ข้อความเป็นตัวเลข ใช้ `factoryId` สำหรับ action/URL/scope ตามเดิม. คีย์คงเดิมเมื่อ `factoryId` และการมี master ไม่เปลี่ยน; หากจับคู่ master ได้ภายหลัง `id` จะเป็น ID ตัวเลขของ master. ไม่ต้อง migrate ฐานข้อมูลหรือสร้าง master เพิ่ม. หลัง deploy ที่ได้รับอนุญาต ตรวจ `/api/v1/openapi.json` ว่า endpoint อ้าง `OperatorFactoryListResponse` และทดสอบโรงงานเดิมกับโรงงานผูกเพิ่มจริง
- **Old contract:** `data[].id` เป็น `number | null`; โรงงานที่ไม่มี master คืน `null`
- **New contract:** มี master ใช้ `factories.id` เดิม; ไม่มี master ใช้ `factory-<factoryId>`. Endpoint และ schema ของรายการเจ้าหน้าที่ ข้อมูลพื้นฐาน หน้าแรก และแผนที่คงเดิม
- **Breaking change:** yes — consumer ที่รับ `id` เฉพาะตัวเลขหรือ `null` ต้องยอมรับข้อความแบบมี prefix

<a id="hourly-receipt-next-hour-deadline"></a>

## 2026-11-06 — ทุกอุปกรณ์ส่งข้อมูลรายชั่วโมงได้ถึงสิ้นสุดชั่วโมงถัดไป

- **Affected canonical docs:** [หน้าหลัก](./menus/home/README.md), [สถิติ](./menus/statistics/README.md), [กติกาเวลาร่วม](./shared/connected-measurement-points/README.md#home-measurement-rules), [อีเมลแจ้งเตือน](./menus/notifications/email-notifications.md), [คู่มืออีเมล](../guides/alert-email-operations.md)
- **Impact:** ทุกอุปกรณ์และทุก protocol ของ CEMS/WPMS ใช้เส้นตายส่งก่อนต้นรอบ `cdate`/`ctime` + 2 ชั่วโมง; รอบ 09:00 ส่งได้ถึง 10:59:59.999… และตั้งแต่ 11:00:00 เป็นย้อนหลัง ส่งผลต่อ `lateData`, เปอร์เซ็นต์ตรงเวลา/ย้อนหลัง, ปฏิทิน, low-data และอีเมลเฉพาะสูตร `ON_TIME` ข้อมูลวันเก่าที่อ่านใหม่ประเมินตามกติกาใหม่ โดยคง `warning`/`exceeded`, source operational status และเวลาต้นทางจริง
- **Migration:** ไม่ต้อง migrate หรือ backfill ฐานข้อมูล; clients ใช้สถานะและเปอร์เซ็นต์จาก API และเลิกคำนวณเส้นตายเดิมเอง รอบล่าสุดยังเป็นเวลาปัจจุบันลบ 1 ชั่วโมงตาม `Asia/Bangkok` และ `freshness` แยกจากการส่งทันเวลา โครงสร้าง response, URL, permissions และ error codes คงเดิม อีเมลที่จัดเก็บแล้วไม่ถูกสร้างหรือส่งใหม่จากการเปลี่ยนกติกานี้ หลัง deploy ที่ได้รับอนุญาตต้องตรวจ runtime OpenAPI ว่าตรงกับสัญญานี้
- **Old contract:** ส่งตั้งแต่ต้นชั่วโมงถัดจากรอบตรวจวัดถือว่าย้อนหลัง เช่นรอบ 09:00 ส่งเวลา 10:01 ถูกจัดเป็นย้อนหลัง
- **New contract:** ส่งได้ตลอดชั่วโมงถัดจากรอบตรวจวัด โดยเทียบวันและเวลาครบรวมข้ามวัน/เดือน/ปี ไม่เปลี่ยนเวลาต้นทางและไม่ชดเชย timezone ซ้ำ
- **Breaking change:** yes — เปลี่ยนความหมายเส้นตายที่เผยแพร่เดิม จึงเปลี่ยนสถานะและค่าความครบถ้วนที่ clients ได้รับ แม้ schema เดิม

<a id="officer-edit-approve-only-bypass"></a>

## 2026-11-05 — ยกเว้น edit/approve เจ้าหน้าที่ โดยคง view เดิม

- **Affected canonical docs:** [Authentication](./shared/authentication/README.md#ยกเว้นเฉพาะ-edit-และ-approve-สำหรับเจ้าหน้าที่), [สิทธิ์การใช้งาน](./menus/permissions/README.md)
- **Impact:** `OFFICER_WRITE_PERMISSION_CHECKS_ENABLED=false` (ค่าเริ่มต้น) ยกเว้นเฉพาะ `:edit`/`:approve` บน POST/PUT/PATCH/DELETE ของ officer/admin โดยใช้ action scope ALL หรือ binary null. GET/HEAD, view guards และพื้นที่ที่มองเห็นคงเดิม ไม่แก้ account context หรือสิทธิ์ที่ frontend ได้รับ
- **Migration:** ไม่เปลี่ยน schema หรือข้อมูลสิทธิ์; frontend ที่ใช้ flags edit/approve หรือ GET workflow allowedActions ควบคุมปุ่มต้องแยกนโยบาย action ตามความต้องการ คืนการตรวจด้วยสวิตช์ true และ restart; หลัง deploy ที่ได้รับอนุญาต ตรวจ runtime OpenAPI และเทียบ read operations ว่าคงเดิม
- **Old contract:** ตรวจ edit/approve ตามสิทธิ์และพื้นที่ที่บันทึกบนทุกคำขอ
- **New contract:** ยกเว้นสอง action นี้เฉพาะคำขอเขียนของเจ้าหน้าที่; permission อื่น, citizen/operator, Integration API, authentication และ workflow คงเดิม
- **Breaking change:** yes — เปิด action เขียนให้เจ้าหน้าที่แม้ไม่มี grant หรือมี deny โดยไม่ขยายสิทธิ์ดูข้อมูล

<a id="rollback-officer-permission-bypass"></a>

## 2026-11-05 — คืนการตรวจสิทธิ์เจ้าหน้าที่ตาม release เดิม

- **Affected canonical docs:** [Authentication](./shared/authentication/README.md), [สิทธิ์การใช้งาน](./menus/permissions/README.md)
- **Impact:** ยกเลิกการปิดตรวจ permission/data scope ของ officer/admin ใน commit `41e86f31`; backend กลับมาตรวจ grant, deny และพื้นที่ตามค่าปัจจุบันจากฐานข้อมูล รวมถึง `cems_wpms_requests:edit`
- **Migration:** ไม่เปลี่ยน schema หรือข้อมูลสิทธิ์ผู้ใช้; deploy backend ที่ย้อนกลับไปใช้ source เดียวกับ release `5206adbb` แล้วโหลดหน้าใหม่ ตรวจ health และ runtime OpenAPI หลัง deploy
- **Old contract:** เจ้าหน้าที่เรียก API ได้ทุก permission และพื้นที่ ALL ภายใต้นโยบาย bypass ชั่วคราว
- **New contract:** ใช้การตรวจสิทธิ์แบบเดิมทั้ง backend และ frontend; token และสิทธิ์รายคนเดิมยังใช้ได้ตาม grant/deny ที่บันทึก
- **Breaking change:** yes — สิทธิ์และพื้นที่ที่ถูกปฏิเสธกลับมาถูกบังคับใช้ตามเดิม

<a id="integration-alert-receipts-only"></a>

## 2026-11-03 — รับข้อมูลแจ้งเตือนภายนอกเพื่อเก็บประวัติเท่านั้น

- **Affected canonical docs:** [Integration Alert Events](./integrations/alert-events/README.md), [การแจ้งเตือน](./menus/notifications/README.md), [อีเมล](./menus/notifications/email-notifications.md)
- **Impact:** `POST /integrations/alert-events` เป็น `STORE_ONLY` เก็บ JSON batch ใน `integration_alert_receipts` โดยไม่สร้าง alert หรืออีเมลและไม่กันซ้ำกับตัวตรวจภายใน; ทุก business value รับเก็บได้ รวมไม่เกินเกณฑ์/ไม่รู้จักจุด/วันที่ไม่ถูกต้อง แต่ API key และ envelope 1–500 objects ยังคงตรวจ
- **Migration:** apply migration 0156 ก่อนเริ่ม backend รุ่นใหม่; producer ใช้ URL/key/envelope เดิมได้ แต่ต้องอ่าน `receiptId`, `stored` และ `mode` แทน `event.id`/`created`; `created/duplicate/failed=0` และ `results[].event=null` ส่งซ้ำได้ receipt ใหม่. คง detector Active/SMTP policy เดิมและไม่ลบ history/outbox เก่า. หลัง deploy ตรวจ runtime OpenAPI และยืนยัน receipt โดยไม่เพิ่ม alert/outbox
- **Old contract:** validate ค่าเกินและ connected station แล้วสร้างหรือคืน alert event
- **New contract:** ตอบ `200` หลังเก็บข้อมูลรับเข้าอย่างเดียว โดยตัวตรวจ POMS เป็นผู้สร้างแจ้งเตือนใหม่
- **Breaking change:** yes — พฤติกรรมและ response ของ integration เปลี่ยน; frontend GET/PATCH alert contract ไม่เปลี่ยน

<a id="abnormal-hourly-five-hours"></a>

## 2026-11-03 — แจ้งค่าผิดปกติรายชั่วโมงเมื่อครบ 5 ชั่วโมงจริง

- **Affected canonical docs:** [การแจ้งเตือน](./menus/notifications/README.md), [อีเมลแจ้งเตือน](./menus/notifications/email-notifications.md#เงื่อนไขค่าผิดปกติ-abnormal_value), [คู่มือปฏิบัติการ](../guides/alert-email-operations.md#ค่าผิดปกติรายชั่วโมง), [ชุดทดสอบในเครื่อง](../guides/alert-email-test.md)
- **Impact:** `ABNORMAL_VALUE` ใหม่ใช้ `cadence: "HOURLY"` และสร้างแจ้งเตือนในรอบที่ Normal hourly readings ผิดปกติต่อเนื่องอย่างน้อย 5 ชั่วโมงจริง โดยไม่รอ 09:00 น. หรือ delay ของค่าเกินมาตรฐาน จำกัด 1 ครั้งต่อพารามิเตอร์/หน่วย/จุด/วันตาม `Asia/Bangkok` รวมทุกประเภทและ episode; ลำดับข้ามวันนับต่อและใช้โควตาวันใหม่เมื่อมีค่าผิดปกติใหม่ของวันนั้น การนับรายงานครบและรายงานต่ำต่อเนื่องยังเป็นรายวัน 09:00 น.
- **Migration:** หยุด worker รุ่นเดิมก่อนเริ่มรุ่นใหม่ ไม่เปิด `ALERT_EMAIL_ENABLED` โดยอัตโนมัติ ตรวจนโยบายผู้รับและ migrations เดิมตามคู่มือ; `ALERT_EMAIL_ABNORMAL_MODE` และ `ALERT_EMAIL_ABNORMAL_READINGS` เดิมไม่จำเป็นและไม่มีผล override เกณฑ์แล้ว โหมดใช้งานเป็น `HOURLY` และ `abnormalHours: 5` โดยตัวตรวจความผิดปกติต้องมีอย่างน้อย 6 ค่ารายชั่วโมงเสมอ ไม่ต้องแก้ field คำขอ preview หรือสิทธิ์ ให้ client รองรับประวัติใหม่ของ ABNORMAL เป็น HOURLY และอ้างอิงเหตุการณ์ด้วย `id` เท่านั้น คิว ABNORMAL แบบ DAILY เดิมไม่ผ่าน eligibility ของรุ่นใหม่; ประวัติเดิมไม่ถูกเขียนทับ หลัง deploy ที่ได้รับอนุญาตตรวจ `/api/v1/openapi.json` ให้ตรงกับเอกสารนี้
- **Old contract:** ใช้ข้อมูลวันก่อนหน้า ส่งรอบ 09:00 น. จำนวนค่าต่อเนื่องตาม setting และอาจแจ้งหลาย episode ของพารามิเตอร์/จุด/วันเดียวกัน
- **New contract:** ตรวจรายชั่วโมง ครบระยะ 5 ชั่วโมงจริงจึงแจ้ง เช่น 08:00–13:00 น. จำนวน 6 ค่าต่อเนื่อง; timestamp ที่ยังห่างไม่ถึง 5 ชั่วโมงไม่ผ่านแม้ครบ 6 ชั่วโมงตรวจวัด และไม่แจ้งซ้ำตามโควตาวันไทย
- **Breaking change:** yes — รอบส่ง เกณฑ์ยืนยัน การกันซ้ำ และ cadence ของ delivery ใหม่เปลี่ยน; API payload และ permissions คงเดิม

<a id="kwp-current-region-authorization"></a>

## 2026-11-03 — กวภ.01–05 ใช้พื้นที่โรงงานปัจจุบันร่วมกันทุกเส้นทาง

- **Affected canonical docs:** [แบบ กวภ.](./menus/kwp-forms/README.md#เลขที่คำขอ-requestno), [พื้นที่รับผิดชอบ](./shared/regional-jurisdictions/README.md#ผลต่อข้อมูลปัจจุบันและเอกสารเดิม)
- **Impact:** รายการ รายละเอียด การแก้ไข ส่งกลับหลังแก้ไข และ workflow กวภ.01–05 ใช้ active connected point → eligible factory ปัจจุบัน → `provinces.region` เดียวกัน ทั้ง legacy/canonical mode; กรอง `view`, `edit`, `approve` ด้วย scope ของ action นั้น พื้นที่รายเมนูมีผลก่อน profile และขาดพื้นที่ต้อง fail closed. การสร้างคำขอและออกเลขใหม่ใช้พื้นที่ปัจจุบันเดียวกับรายการโรงงาน
- **Migration:** ไม่ต้องเปลี่ยน schema หรือ backfill แบบเดิม; คงเลขเอกสาร running และ snapshot ตอนออกเลขไว้ทั้งหมด Deploy backend และโหลดรายการ/รายละเอียดใหม่ บัญชีภาคเดิมอาจหมดสิทธิ์ ส่วนบัญชีภาคปัจจุบันอาจได้รับสิทธิ์ จึงต้องตรวจสิทธิ์ใน/นอกภาคและ runtime OpenAPI หลัง deploy ที่ได้รับอนุญาต
- **Old contract:** ตารางใช้ภาคปัจจุบัน แต่รายละเอียด การแก้ไข และ workflow ใช้ `COALESCE(submission_region_name, province.region)` และบางเส้นทางใช้จังหวัดจาก factory master ใน legacy mode จึงอาจเห็นรายการแต่เปิดไม่ได้
- **New contract:** ทุกเส้นทางใช้พื้นที่ปัจจุบันชุดเดียวกัน; snapshot ภาคใช้เฉพาะประวัติเลขเอกสาร นโยบายนี้แทนข้อยกเว้น กวภ. ในรายการปรับพื้นที่วันที่ 2026-10-16
- **Breaking change:** yes — ขอบเขตข้อมูลของแบบเดิมเปลี่ยนตามพื้นที่ปัจจุบันของโรงงาน โดยชื่อสิทธิ์ รูปแบบ payload สถานะ และ error codes คงเดิม

<a id="integration-device-config-serial-port"></a>

## 2026-10-29 — รักษาชื่อ COM port ใน config สำหรับ Worker

- **Affected canonical docs:** [Integration Device Config](./integrations/device-configs/README.md#deviceconfigs), [ตั้งค่าอุปกรณ์](./menus/connection-requests/device-configs.md)
- **Impact:** `GET /integrations/device-configs/:stationId` และ annual path คืน `deviceConfigs[].comPort` เป็น number/string/null ตามค่าที่บันทึก รวมชื่อพอร์ต `COM3` ของ `MODBUS_RTU`, `DCON_ASCII`, `SERIAL_ASCII`; เลขเดิมและ `null` ยังคงชนิดเดิม. เพิ่ม `readFunction` แบบ nullable และ Scale/Gain แบบ number/null พร้อมคง `valueFormat: "16bit"`; การเพิ่ม field เหล่านี้เป็น additive
- **Migration:** ปรับ Worker ที่รับ `comPort` เฉพาะ number/null ให้รองรับ string และใช้ชื่อพอร์ตตามที่บันทึก ก่อนโหลด serial config ใหม่; ไม่ cast ชื่อ `COM3` เป็นตัวเลข. โหลด config ใหม่หลัง deploy และรัน migrations ที่ยังค้างตามลำดับ รวม `0148_add_device_channel_scale_and_gain`; ตรวจ `/api/v1/openapi.json` และทั้งสองเส้นทาง config. Endpoint นี้ส่ง config และไม่เปลี่ยนวิธีส่งค่าตรวจวัดเข้า
- **Old contract:** `comPort` เป็น number/null; ชื่อพอร์ตแบบ string ที่ฟอร์มยอมรับถูกแปลงเป็น `null` ใน Worker response
- **New contract:** `comPort` เป็น number/string/null และรักษาชื่อพอร์ตที่บันทึก ไม่ทิ้งข้อมูลระหว่างส่งให้ Worker
- **Breaking change:** yes — consumer ที่ validate/parse `comPort` เป็น number/null เท่านั้นต้องรองรับ string

<a id="pdf-structure-upload-validation"></a>

## 2026-10-29 — ตรวจ PDF ตามโครงสร้างแทนการค้นคำในข้อมูลรูปภาพ

- **Affected canonical docs:** [นโยบายอัปโหลด PDF](./shared/file-uploads/README.md#การตรวจ-pdf), [FAQ](./menus/faqs/README.md#หลายไฟล์และหลาย-url)
- **Impact:** upload endpoints ที่ใช้นโยบายร่วมรับ PDF ปกติที่มีลำดับไบต์คล้าย `/JS` ในรูปภาพ/ข้อความ และบล็อก JavaScript/ไฟล์ฝังในโครงสร้างจริง รวมชื่อแบบ escape, compressed object streams และ JavaScript ของ 3D; PDF ที่เสีย เข้ารหัส มีฟอร์ม XFA หรืออ่านตรวจไม่ได้ถูกปฏิเสธด้วย `400` และข้อความ `Invalid, encrypted or unsupported PDF file` โดยคง error envelope ของแต่ละเมนู
- **Migration:** ใช้ PDF ที่เปิดอ่านโครงสร้างได้และไม่เข้ารหัส/ไม่มี active content หรือไฟล์ฝัง หากเป็น XFA ให้เจ้าของเอกสาร export เป็น PDF ปกติก่อนอัปโหลด; ฟอร์ม AcroForm ที่ไม่มีสคริปต์ยังรับได้ client ส่ง multipart, สิทธิ์, ขนาดและจำนวนไฟล์ตามเดิม ไม่ต้องย้ายฐานข้อมูล Backend ต้องติดตั้ง dependency ตาม lockfile และหลัง deploy ตรวจ `/api/v1/openapi.json` ว่ามีกติกา PDF และข้อความ error ตรงกับเอกสาร
- **Old contract:** ค้น marker ในไบต์ดิบทั้งไฟล์ จึงปฏิเสธ PDF ปกติบางไฟล์ และไม่สามารถตรวจชื่อ escape/ออบเจ็กต์บีบอัดได้ครบ
- **New contract:** ตรวจออบเจ็กต์ PDF ด้วย parser โดยไม่แก้ไฟล์ และปฏิเสธเมื่ออ่านตรวจไม่ได้; PDF ปกติไม่ถูกบล็อกเพราะ marker ในข้อมูลรูปภาพเพียงอย่างเดียว
- **Breaking change:** yes — PDF ที่เคยผ่านเพียงเพราะมี header แต่เสีย เข้ารหัส เป็น XFA หรือมี active content ที่ซ่อนไว้ จะไม่ผ่านการอัปโหลดอีก

<a id="auth-local-identity-precedence"></a>

## 2026-10-29 — ไป DIW เฉพาะเมื่อไม่พบบัญชี POMS

- **Affected canonical docs:** [การยืนยันตัวตน](./shared/authentication/README.md#การยืนยันตัวตนและ-provisioning)
- **Impact:** `POST /auth/login` ให้บัญชี `identity_provider = local` มีลำดับก่อนเสมอ รวม request ที่ส่ง `accountType: "api"` ถ้าพบบัญชีแต่รหัสผ่าน/สถานะ/persona ไม่ผ่าน คืน generic `401` โดยไม่เรียก DIW; บัญชี soft-deleted ยังถือว่าพบ local การซิงก์ `i_industry` เดิมไม่กันการเรียก DIW
- **Migration:** Client ใหม่ละ route hint ได้ และต้องไม่ใช้ `accountType: "api"` เพื่อข้ามบัญชี local หาก username ซ้ำระหว่างสองระบบ ให้ผู้ดูแลตรวจบัญชี POMS และแก้ความขัดแย้งตามขั้นตอนจัดการบัญชี ไม่แก้โดยเปลี่ยน hint ไม่มี schema migration รูปแบบ JSON และ error เดิมคงอยู่; เพิ่ม `X-Request-Id` สำหรับ `200`/`401` ที่ถึง login controller หลัง deploy ตรวจ `/api/v1/openapi.json` และทดสอบ local password ผิดว่าไม่เรียก DIW
- **Old contract:** เมื่อไม่ระบุ hint รหัสผ่าน local ผิดอาจไป DIW ต่อ; `accountType: "api"` ข้าม local lookup และบัญชี local ที่ถูกลบถูกมองว่าไม่พบ
- **New contract:** เรียก DIW เฉพาะเมื่อไม่มี local identity; local-only hints ยังคงไม่เรียก DIW การที่ NEXT เข้าได้แต่ DIW คืน `status: false` ยังต้องแก้กับผู้ดูแล DIW และไม่ได้รับการแก้จาก routing นี้
- **Breaking change:** yes — บัญชีที่เคยผ่านด้วย credential DIW ทั้งที่มี local identity ชื่อเดียวกันจะต้องผ่านบัญชี local ก่อน

<a id="request-device-station-replacement"></a>

## 2026-10-28 — บันทึกอุปกรณ์ในคำขอแทนที่ทั้งชุดของ station

- **Affected canonical docs:** [ตั้งค่าอุปกรณ์ในคำขอ](./menus/connection-requests/device-configs.md#request-station-replacement)
- **Impact:** `POST /cems-wpms-requests/:id/device-configs` แทนที่ configs/channels/status schedules ทั้งชุดของแต่ละ `stationId` ที่ส่งมา ทั้ง config เดี่ยว, `configs[]` และ `config.device[]` อุปกรณ์ที่ไม่ส่งมาจะถูก soft-delete ทั้ง snapshot ของคำขอนี้และ current settings ใน transaction เดียวกัน เช่น ส่งเฉพาะ `P0002/01` หลังเคยมี `/01` และ `/02` จะเหลือ `/01` และ Worker ไม่คืน current device ที่ลบไปแล้ว
- **Migration:** Client โหลดฟอร์มล่าสุดแล้วส่งอุปกรณ์/channels/schedules ที่ต้องการเก็บให้ครบต่อ station ใน request เดียว หยุดส่งทีละอุปกรณ์โดยคาดว่าจะเก็บอุปกรณ์อื่นไว้; ไม่ส่ง station อื่นเมื่อต้องการคงข้อมูลของ station นั้น ไม่ต้อง migrate ฐานข้อมูล Payload/response/auth/สถานะ `WAITING_CONNECTION` และ `201 Created` คงเดิม; arrays อุปกรณ์ว่างยังตอบ `400 VALIDATION_ERROR` และไม่ลบข้อมูล หลัง deploy ตรวจ `/api/v1/openapi.json` และทดสอบ POST → GET พร้อม Integration API ว่าอุปกรณ์ที่ลบไม่กลับมา
- **Old contract:** แทนที่เฉพาะ device identity ที่ส่งมา จึงเก็บอุปกรณ์อื่นแม้ลบออกจากฟอร์ม
- **New contract:** แทนที่รายการอุปกรณ์ทั้งหมดเฉพาะ station ที่ส่งมา พร้อมเก็บประวัติและ snapshot ของคำขออื่น; station ที่ไม่ได้ส่งมายังคงเดิม
- **Breaking change:** yes — client ที่ส่งอุปกรณ์บางส่วนของ station ต้องเปลี่ยนเป็นส่งรายการทั้งหมดที่ต้องการเก็บ

<a id="whole-stack-extension-approval"></a>

## 2026-10-28 — ขยายระยะเวลาทั้งปล่องใช้ flow อนุมัติเดียวกับยกเว้นทั้งหมด

- **Affected canonical docs:** [คำขอเชื่อมต่อ](./menus/connection-requests/README.md), [payload และผลอนุมัติสำหรับ Frontend](./menus/connection-requests/request-payloads-and-validation.md#whole-stack-options)
- **Impact:** `ADD_MEASUREMENT_POINT` ที่ทุกจุดยกเว้นทั้งหมด หรือเป็น `monitoringPointStatus = "อยู่ระหว่างขยายเวลา"` และไม่มีพารามิเตอร์ จะเปลี่ยนเป็น `CONNECTED` ทันทีเมื่อ `APPROVE_DESIGN`/`APPROVE_FORM` แทนการส่งจุดขยายเวลาไปรอ `WAITING_CONNECTION` พร้อมกำหนด 30 วัน สร้าง active point และคงสถานะขยายเวลา โดยข้าม device config, confirm และ verify กรณีขยายเวลาที่มีพารามิเตอร์จริงและ `ADD_PARAMETER` ใช้ flow เดิม
- **Migration:** Frontend map ชื่อบนหน้าจอ “อยู่ระหว่างขยายระยะเวลาทั้งปล่อง” เป็น enum เดิม `อยู่ระหว่างขยายเวลา` ส่ง `details.requestedParameters: []` และ `measurementInstruments.parameters: []` แล้วอ่านสถานะคำขอจาก response หลังอนุมัติ หยุดนำคำขอ `CONNECTED` ไปตั้งค่าอุปกรณ์หรือแสดง countdown และใช้ `monitoringPointStatus` แสดงเหตุผลของจุดที่ไม่มีพารามิเตอร์ ไม่ต้อง migrate schema หรือแปลงประวัติคำขอที่อนุมัติแล้ว

<a id="parameter-column-family-matching"></a>

## 2026-10-26 — จับคู่ค่ากับสถานะใน family เดียวกันและล้างครบทุกชุดที่ตรงหน่วย

- **Affected canonical docs:** [การจับคู่ค่า/สถานะกับหน่วย](./menus/connection-requests/parameter-values.md#การจับคู่ค่ากับสถานะและหน่วย), [การล้างเฉพาะพารามิเตอร์](./menus/connection-requests/measurement-cleanup.md#ขอเพิ่มพารามิเตอร์-ล้างเฉพาะคอลัมน์ของพารามิเตอร์ใหม่), [ตรวจ schema/receipt ก่อน release](../guides/parameter-measurement-cleanup-audit.md)
- **Impact:** `GET /parameter-values/connection-test` เลือก value/status จาก family เดียวกันรายแถว: dedicated ตรงหน่วยมี value หรือ status ให้ใช้คู่นั้นแม้อีกค่าเป็น `null`; fallback generic เมื่อ dedicated ไม่มีข้อมูลทั้งคู่และหน่วยตรงเท่านั้น. แยก `CO2 (ppm)`/`CO2 (%)`, รักษา `pm2_5_*` สำหรับ PM2.5, และรองรับ canonical `pH` ไร้มิติที่หน่วยว่าง/`NULL` โดยคง `0`, `null`, ชนิดข้อมูล และ label ที่ลงทะเบียน. generic ไม่ระบุหน่วยอ่านเพื่อ compatibility ได้เฉพาะหน่วยเดียวที่ชัดเจนและไม่มี dedicated ต่างหน่วยแข่งขันกัน
- **Migration:** ไม่เพิ่ม endpoint, payload หรือ response field และไม่เปลี่ยน identity hash ของ receipt. ใช้ migrations `0145`/`0146` ตามขั้นตอนเดิม แต่ก่อน release ต้องอ่าน metadata และ receipt ใน [คู่มือ audit](../guides/parameter-measurement-cleanup-audit.md) เพื่อตรวจว่ารุ่นเดิมเคยบันทึกสำเร็จทั้งที่ล้าง dedicated/generic ไม่ครบหรือไม่. ห้ามลบ receipt, เปลี่ยน hash หรือย้อนล้างข้อมูล `CONNECTED` อัตโนมัติ; recovery ของข้อมูลเดิมที่พิสูจน์ได้เป็นงานแยกซึ่งต้องได้รับอนุมัติ การแก้ code และ tests ยังไม่ยืนยันผลตรวจฐานจริง/ประวัติเดิม
- **Old contract:** การจับคู่คอลัมน์อาจข้าม underscore/หน่วย ผสม value กับ status คนละ family หรือใช้ค่า generic ซ้ำต่างหน่วย และการล้างอาจหยุดที่ dedicated ชุดแรกจน generic เดิมค้างแม้มี receipt
- **New contract:** เส้นทางอ่านคืนค่ากับสถานะจากชุดเดียวกัน ส่วน final `verify-connection` ของ `ADD_PARAMETER` ล้างทุก dedicated/generic family ที่ยืนยันว่าตรงหน่วย เช่นทั้ง `co2_ppm_*` และแถว generic หน่วย ppm โดยรักษา percent และพารามิเตอร์อื่น ตรวจผลทุกชุดก่อนเขียน receipt. การล้างพารามิเตอร์ที่ต้องมีหน่วยยังหยุดด้วย `503 MEASUREMENT_CLEANUP_FAILED` เมื่อหน่วยหาย/กำกวม; ไม่ใช้การผ่อนปรนของเส้นทางอ่านมาล้างข้อมูล ยกเว้น pH ไร้มิติที่ระบุได้ชัดเจน
- **Breaking change:** yes — ข้อมูลที่เคยจับคู่ผิดและผลยืนยันที่เคยรายงานสำเร็จโดยตรวจไม่ครบเปลี่ยนไป; รูปแบบ API และรหัส error เดิมยังคงอยู่

<a id="test-mode-retired"></a>

## 2026-10-26 — เลิกใช้ Test mode โดยคง field สำหรับ client เดิม

- **Affected canonical docs:** [ตั้งค่าอุปกรณ์](./menus/connection-requests/device-configs.md#เลิกใช้-test-mode), [Integration device config](./integrations/device-configs/README.md), [Alert operations](../guides/alert-email-operations.md)
- **Impact:** ทุก response ของ config คง `testMode` ตำแหน่งเดิมและคืน `false` เสมอ รวม `channels`, `parameterMappings`, `rawConfigs.channels`, config ที่ฝังในรายละเอียด/รายการ และ `parameterConfigs` สำหรับ Worker แม้ข้อมูลเก่าเป็น `true`; payload เดิมที่ส่ง JSON boolean `true`/`false`/`null` หรือไม่ส่งยังรับได้ แต่ค่าที่ใช้งานและบันทึกใหม่เป็น `false`. `status` และ `statusManagement` ใช้ตามเดิม
- **Migration:** หยุด backend และ Worker รุ่นเก่าที่อาจเขียน `true` ก่อนรัน `0146_retire_device_channel_test_mode.ts`; migration นี้เปลี่ยน flag เก่าเป็น `false` แบบ batch โดยไม่เขียนทับ audit timestamps และไม่ล้างค่าตรวจวัด. Current channel ที่เดิมเป็น Test mode และยังเป็นพารามิเตอร์/หน่วยที่อนุมัติจะมี activation ที่ขาดเริ่มที่เวลา UTC ที่ใหม่กว่าระหว่าง cutover กับ `connected_at` ของจุด จึงไม่เริ่มก่อน `connected_at` โดยรักษาช่วงเดิมที่มีอยู่ ไม่เดาประวัติย้อนหลัง. Worker ต้องทิ้ง cached config เดิมและโหลดใหม่ก่อนกลับมารับค่า; backend ที่คืน `false` ไม่สามารถหยุด writer ที่ยังใช้ config เก่าได้เอง หลัง deploy ตรวจ `/api/v1/openapi.json`, config endpoints และยืนยันฝั่ง Worker ว่าไม่มีค่าใหม่เข้า `_data_test`
- **Old contract:** `testMode: true` เปิดใช้งานจริงและ response สะท้อน flag ที่บันทึก; channel ในโหมดทดสอบถูกกันจาก Alert activation
- **New contract:** field คงไว้เพื่อ compatibility แต่มีผลเป็น `false` ทุกกรณี และ flag เก่าไม่กัน channel จากการใช้งาน/Alert อีก การอ่านทดสอบยังเลือก `real`/`1m` ตาม protocol
- **Breaking change:** yes — เลิกความสามารถเปิด Test mode แม้ payload เดิมยังผ่าน validation

<a id="connection-test-measured-values"></a>

## 2026-10-26 — ผลทดสอบส่งค่าตรวจวัดจริงคู่กับสถานะทุกครั้ง

- **Affected canonical docs:** [ค่าตรวจวัดและการทดสอบข้อมูล](./menus/connection-requests/parameter-values.md#get-apiv1parameter-valuesconnection-test)
- **Impact:** `GET /parameter-values/connection-test?stationId=...` คง `timestamp`, `values`, `statuses` และ metadata เดิม แต่ `values` คืนค่าตามต้นทางทุกสถานะ เช่น `NOx (ppm): "88.2"` แม้ `statuses` เป็น `Shut Down`; คงเลข `0` และชนิดข้อมูลเดิม ไม่มีค่า/คอลัมน์ให้เป็น `null` โดยมี key คู่สถานะเสมอ
- **Migration:** client แสดงค่าจาก `values` และอ่านสถานะจาก `statuses` แยกกัน หยุดอนุมานสถานะจากข้อความใน `values`; ไม่ต้องเปลี่ยน URL/query/auth และไม่ต้องย้ายฐานข้อมูล ยังคง protocol source `real`/`1m`, สูงสุด 10 แถว, ตารางว่าง `[]` และตารางไม่มี `404` ตามเดิม หลัง deploy ตรวจ `/api/v1/openapi.json` พร้อมกรณี `Maintenance`/`Shut Down` ที่ยังมีค่าจริง
- **Old contract:** สถานะนอก `Normal`/`Ok` แทนค่าใน `values` ด้วยชื่อสถานะ
- **New contract:** ค่าตรวจวัดกับสถานะแยกจากกันใน map เดิม; ไม่อ่าน `_data_test` ตาม `testMode` และไม่เปลี่ยนการจัดรูปแบบค่าของหน้าหลัก/สถิติ
- **Breaking change:** yes — เนื้อหาของ `values` เปลี่ยนสำหรับ operational statuses

<a id="add-parameter-measurement-cleanup"></a>

## 2026-10-26 — ยืนยันเพิ่มพารามิเตอร์แล้วล้างเฉพาะค่าของพารามิเตอร์ใหม่

- **Affected canonical docs:** [การล้างค่าระหว่างทดสอบ](./menus/connection-requests/measurement-cleanup.md#ขอเพิ่มพารามิเตอร์-ล้างเฉพาะคอลัมน์ของพารามิเตอร์ใหม่), [เมนูขอเชื่อมต่อ](./menus/connection-requests/README.md#main-flow)
- **Impact:** `POST /cems-wpms-requests/:id/verify-connection` ของ `ADD_PARAMETER` ตั้งเฉพาะ `*_value`/`*_status` ของพารามิเตอร์ที่เพิ่มใหม่เป็น `NULL` ก่อนยืนยัน `CONNECTED` ใน `real`, `1m`, `5m`, `60m`, `1day`, `test` ที่มีอยู่ โดยเก็บหน่วย ทุกแถว วันเวลา และพารามิเตอร์อื่น ห้ามลบทั้งแถว/ทั้งตาราง; ไม่ล้างตอนอนุมัติแบบผ่าน `review`/`status`
- **Migration:** รัน `0145_create_parameter_measurement_cleanup_receipts.ts` ก่อนเริ่ม backend และให้ runtime มีสิทธิ์ `UPDATE` ตารางค่าตรวจวัดรวมถึงอ่าน/เขียน receipt. Migration สร้างเฉพาะ receipt schema ไม่ล้างข้อมูลเก่า. client รองรับ `503 MEASUREMENT_CLEANUP_FAILED`/`retryable: true` โดยโหลดสถานะล่าสุดก่อนลองใหม่ และรองรับค่าพารามิเตอร์ใหม่ที่เป็น `null` จนมีข้อมูลเข้าใหม่; ไม่มี field ที่ต้องส่งเพิ่ม หลัง deploy ตรวจ `/api/v1/openapi.json` และยืนยันว่าพารามิเตอร์เดิมยังมีค่า
- **Old contract:** `ADD_PARAMETER` ไม่ล้างค่าตรวจวัดระหว่างการเชื่อมต่อ
- **New contract:** ล้างเฉพาะพารามิเตอร์ใหม่ตามชื่อพร้อมหน่วยในคำขอนั้น พร้อม lock/transaction และ request-scoped receipt ป้องกันล้างซ้ำเมื่อฐานค่าทำสำเร็จแล้วแต่ฐานคำขอยังไม่ commit. ตารางไม่มีข้ามได้ แต่metadata/baseline (รวม `parameters_json` ที่ผิดรูปแบบ)/การจับคู่คอลัมน์หรือหน่วยกำกวมหรือฐานค่าไม่พร้อมต้องตอบ `503` และยังไม่ยืนยันสำเร็จ; หาก current connected point หาย เปลี่ยนโรงงาน หรือ systemType ไม่ตรงก่อนยืนยัน ให้ตอบ `409 CONFLICT` ข้อความ `The connected point changed before parameter approval` ก่อนล้างค่า
- **Breaking change:** yes — เพิ่มผลต่อค่าตรวจวัดและกรณีล้มเหลวใน endpoint เดิม

<a id="device-config-request-status"></a>

## 2026-10-22 — Integration config อ่านก่อนเชื่อมต่อและไม่ใช้คำขอที่ยกเลิก

- **Affected canonical docs:** [Integration device config](./integrations/device-configs/README.md#สถานะคำขอและการเลือก-config)
- **Impact:** endpoint เดิมทั้ง legacy และ annual path อ่าน config ได้ทุกสถานะยกเว้น `CANCELED` รวม `REJECTED`; ตัด current copies, channels และ schedules จากคำขอที่ยกเลิก/ลบ โดย fallback ไป snapshot ที่ยังใช้ได้ของอุปกรณ์เดียวกัน อุปกรณ์ที่ถูกลบจาก current ไม่กลับมาจาก snapshot
- **Migration:** รัน `0144_track_device_config_request_source.ts` ก่อนเริ่ม backend เวอร์ชันใหม่ เก็บข้อมูลเก่าโดยไม่เดาต้นทาง; current config เก่าที่มีประวัติคำขอที่ยกเลิก/ลบของอุปกรณ์เดียวกันและไม่มี snapshot ที่ยืนยันได้ จะไม่ถูกส่งให้ worker ให้ตรวจสอบและบันทึก current config ใหม่หากต้องการใช้ต่อ Worker ต้องหยุดใช้ cached config เมื่อได้รับ `404` และเลิกใช้ device ที่ไม่มีใน response ล่าสุด หลัง deploy ตรวจทั้ง `/api/v1/openapi.json`, จุดรอเชื่อมต่อและจุดที่ยกเลิกก่อนปิด release
- **Old contract:** ต้องมี connected point ก่อน; การอ่าน current config ไม่ตรวจสถานะคำขอต้นทาง
- **New contract:** ใช้ connected/request point ที่ยังใช้ได้และกรอง config ตามต้นทาง; ไม่พบจุดหรือมีแต่คำขอที่ยกเลิกตอบ `404 NOT_FOUND` พร้อมข้อความ `Measurement point not found`; จุดที่ยังใช้ได้แต่ไม่มี config ตอบ `200` พร้อม arrays ว่าง Authentication และ response fields คงเดิม
- **Breaking change:** yes — บางชุด config ที่เคยอ่านได้จะไม่ถูกส่งอีก และข้อความ `404` เปลี่ยน

<a id="device-config-duplicate-parameters"></a>

## 2026-10-21 — ป้องกันพารามิเตอร์และอุปกรณ์ซ้ำในหน้าตั้งค่า

- **Affected canonical docs:** [ตั้งค่าอุปกรณ์: ป้องกันพารามิเตอร์ซ้ำ](./menus/connection-requests/device-configs.md#การป้องกันพารามิเตอร์ซ้ำ)
- **Impact:** config ที่มี `deviceCode` ใช้ `(stationId, deviceCode)` เป็น identity ภายในคำขอหรือชุดปัจจุบันเดียวกัน การเปลี่ยน protocol จะแทนที่ config เก่าของอุปกรณ์นั้น ไม่เก็บซ้อนกัน; batch ที่ส่ง identity ซ้ำตอบ `400 BAD_REQUEST` และ channel ที่ชื่อพร้อมหน่วยซ้ำในอุปกรณ์เดียวกันหลัง normalize ตอบ `400 VALIDATION_ERROR` การอ่านฟอร์มตัดข้อมูลเก่าที่ซ้ำอย่างสอดคล้องกันใน `connectionForms`, `deviceCodeOptions`, `parameterMappings` และ `rawConfigs`
- **Migration:** Client โหลดฟอร์มใหม่ก่อนบันทึก ส่งหนึ่ง config ต่ออุปกรณ์และหนึ่ง channel ต่อพารามิเตอร์พร้อมหน่วย หากเป็นคนละอุปกรณ์ให้ใช้ `deviceCode` ต่างกัน เมื่อเปลี่ยน protocol ต้องกรอกรหัสผ่านจริงหากไม่มี active config ของ protocol ใหม่ที่ตรงกันให้รักษารหัสเดิม ไม่ต้องรัน database migration; GET ไม่แก้ข้อมูลจริง และ integration raw config คงข้อมูลที่เก็บจนกว่าจะบันทึกใหม่ หลัง deploy ตรวจ `/api/v1/openapi.json` และฟอร์ม request/current ให้ตรงกับ contract
- **Old contract:** identity รวม `protocol` แม้ `deviceCode` เดิม; ยอมรับ channel ซ้ำและคืน mapping ทั้งหมดที่เก็บไว้
- **New contract:** `deviceCode` ที่ระบุไม่แยก identity ตาม protocol; `deviceCode: null` ยังคงแยกตาม protocol เพื่อรองรับ legacy และพารามิเตอร์ต่างหน่วย/ต่างอุปกรณ์ยังเป็นคนละ mapping ตาม [กติกาเลือกข้อมูลเดิม](./menus/connection-requests/device-configs.md#การป้องกันพารามิเตอร์ซ้ำ)
- **Breaking change:** yes — เปลี่ยน identity ของอุปกรณ์ที่มีรหัส เพิ่ม validation ปฏิเสธ payload ซ้ำ และเปลี่ยนจำนวนรายการในฟอร์มเมื่อข้อมูลเดิมซ้ำ

<a id="new-point-measurement-cleanup"></a>

## 2026-10-21 — ล้างค่าทดสอบก่อนจุดใหม่เชื่อมต่อสำเร็จ

- **Affected canonical docs:** [ล้างค่าทดสอบ](./menus/connection-requests/measurement-cleanup.md), [เมนูขอเชื่อมต่อ](./menus/connection-requests/README.md), [ค่าตรวจวัด](./menus/connection-requests/parameter-values.md)
- **Impact:** `NEW_CONNECTION` และ `ADD_MEASUREMENT_POINT` ทุกช่องทางที่ activate จุดใหม่ ล้างแถวที่มีอยู่ ณ จังหวะจับล็อกในทั้ง 6 ตารางของรหัสจุดนั้นก่อนยืนยัน `CONNECTED`; ไม่ล้าง `ADD_PARAMETER` หรือจุดที่เคยเชื่อมต่อแล้ว ไม่ย้อนล้างจุดเดิม
- **Migration:** รัน migration `0143_create_connection_measurement_cleanup_receipts` เพื่อสร้าง receipt ในฐานค่าก่อนเริ่ม application ให้ runtime มีสิทธิ์ metadata/read/delete ของตารางค่า และ read/insert ของ receipt ตาม [คู่มือใน contract](./menus/connection-requests/measurement-cleanup.md#ข้อมูลสำหรับ-backend-และผู้ดูแล). Client รองรับ `503 MEASUREMENT_CLEANUP_FAILED`, คงขั้นตอนเดิม และตรวจสถานะก่อนลองใหม่ หลังสำเร็จรองรับตารางค่าที่ว่างจนมีข้อมูลใหม่ หลัง deploy ตรวจ `/api/v1/openapi.json` กับ endpoint ที่เกี่ยวข้องก่อนปิด release
- **Old contract:** ข้อมูลทดสอบก่อนเชื่อมต่อยังอยู่หลังยืนยันสำเร็จ
- **New contract:** ล้างข้อมูลทดสอบพร้อม receipt ป้องกันล้างซ้ำ เก็บแถวที่เข้ามาภายหลังรวมข้อมูลย้อนหลัง หากล้างไม่สำเร็จยังไม่ยืนยันสำเร็จ หากล้าง commit แล้วแต่ฐานหลักล้มเหลว retry จะไม่ล้างใหม่
- **Breaking change:** yes — เปลี่ยนอายุข้อมูลทดสอบและเพิ่มเงื่อนไขก่อนยืนยัน `CONNECTED`

<a id="connection-test-protocol-source"></a>

## 2026-10-21 — ข้อมูลทดสอบเลือก realtime หรือรายนาทีตาม protocol

- **Affected canonical docs:** [ข้อมูลทดสอบเชื่อมต่อ](./menus/connection-requests/parameter-values.md#get-apiv1parameter-valuesconnection-test)
- **Impact:** `GET /parameter-values/connection-test?stationId=...` เปลี่ยนจากอ่าน `<stationId>_data_1m` เสมอ เป็นเลือกตาม saved active `device_connection_configs` ที่ผู้เรียกเข้าถึงได้: `MODBUS_RTU`, `MODBUS_TCP`, `DCON_ASCII` (`DCON`) อ่าน `<stationId>_data_real` และ `meta.interval=real`; protocol อื่นหรือไม่มี config อ่าน `<stationId>_data_1m` และ `meta.interval=1m` หากมีหลาย protocol และมี config ใช้ realtime ให้เลือก `real`
- **Migration:** client รองรับ `meta.interval` ทั้ง `real` และ `1m` รวมถึง `meta.tableName` ที่ตรงกัน; ใช้ URL, query `stationId`, auth และ scope เดิม ไม่มี query เลือก interval เพิ่มและไม่ต้อง migrate ฐานข้อมูล หากตารางที่เลือกไม่มีตอบ `404 NOT_FOUND` ให้ตรวจ source ของ protocol นั้น ไม่มี fallback ไปตารางอื่น หลัง deploy ตรวจ `https://d-poms.diw.go.th/api/v1/openapi.json` และผล API ให้ตรงกับ contract นี้
- **Old contract:** อ่าน `<stationId>_data_1m` และ `meta.interval=1m` ทุก protocol
- **New contract:** อ่านตารางตาม protocol ของ config ที่ active และอยู่ใน current connected point (`request_id IS NULL`) หรือ request snapshot ที่เข้าถึงได้; คงสูงสุด 10 แถวล่าสุด เรียง `cdate DESC, ctime DESC` ตารางว่างคืน `[]` และ `count=0` พร้อมการจัดรูปแบบค่า/สถานะเดิม
- **Breaking change:** yes — แหล่งข้อมูลและค่า metadata ของ endpoint เดิมเปลี่ยนสำหรับอุปกรณ์ realtime

<a id="connection-test-approval-access"></a>

## 2026-10-20 — เจ้าหน้าที่อ่านข้อมูลทดสอบด้วยสิทธิ์อนุมัติและขอบเขตคำขอ

- **Affected canonical docs:** [ข้อมูลทดสอบเชื่อมต่อ](./menus/connection-requests/parameter-values.md#get-apiv1parameter-valuesconnection-test), [เมนูขอเชื่อมต่อ](./menus/connection-requests/README.md), [รายการ endpoints](./ENDPOINTS.md)
- **Impact:** `GET /parameter-values/connection-test` สำหรับ `officer`/`admin` ต้องมี `cems_wpms_requests:approve` และใช้ขอบเขตของ `approve` เท่านั้น ไม่ fallback ไปใช้ `view` ที่กว้างกว่า; รองรับบัญชีมี `approve` โดยไม่มี `view` สำหรับ endpoint นี้ เพิ่มการอ่านจุดในคำขอ `CONNECTION_CONFIRMED` ก่อนเจ้าหน้าที่ยืนยันเชื่อมต่อ
- **Migration:** ผู้ดูแลตรวจและให้ `cems_wpms_requests:approve` พร้อมขอบเขตพื้นที่/ประเภทโรงงานตรงงานแก่เจ้าหน้าที่ที่จะตรวจข้อมูล Client ใช้สิทธิ์อนุมัติเพื่อแสดง action ตรวจข้อมูลสำหรับเจ้าหน้าที่ และรองรับ `403 FORBIDDEN` เมื่อขาดสิทธิ์หรืออยู่นอก scope; URL, query, response และค่าตรวจวัดรายนาทีสูงสุด 10 แถวคงเดิม ไม่ต้อง migrate ฐานข้อมูล หลัง deploy ตรวจ `https://d-poms.diw.go.th/api/v1/openapi.json` ให้ตรงกับ contract นี้ และตรวจทั้งเจ้าหน้าที่ใน/นอกขอบเขตกับผู้ประกอบการก่อนปิด release
- **Old contract:** ทุกผู้เรียกใช้ `cems_wpms_requests:view` และ scope ของ `view`; อ่าน current connected point หรือจุดในคำขอ `WAITING_CONNECTION` ที่เข้าถึงได้
- **New contract:** `operator` คง `view` และขอบเขตเดิม; `officer`/`admin` ใช้ `approve` อ่าน current connected point ในขอบเขตอนุมัติ หรือจุดในคำขอ `WAITING_CONNECTION` / `CONNECTION_CONFIRMED` ด้วยขอบเขตจาก request factory snapshot ตามการอนุมัติคำขอ; `citizen` และประเภทบัญชีอื่นเข้าไม่ได้ สิทธิ์แก้/ทดสอบ config และ raw/latest/tables endpoints คงเดิม
- **Breaking change:** yes — เจ้าหน้าที่ที่เคยมีแค่ `view` หรือใช้ scope ของ `view` กว้างกว่า `approve` อาจอ่านข้อมูลทดสอบไม่ได้จนกว่าจะจัดสิทธิ์ให้ตรงขอบเขตงาน

<a id="connection-test-latest-minute-rows"></a>

## 2026-10-19 — ทดสอบการเชื่อมต่อด้วยข้อมูลรายนาทีล่าสุด 10 แถว

- **Affected canonical docs:** [Parameter values: connection-test](./menus/connection-requests/parameter-values.md#get-apiv1parameter-valuesconnection-test)
- **Impact:** `GET /parameter-values/connection-test?stationId=...` เปลี่ยน source เป็น `<stationId>_data_1m` และคืนสูงสุด 10 แถวล่าสุด เรียง `cdate DESC, ctime DESC`; `meta.interval` เป็น `1m` และ `meta.tableName` เป็นตารางรายนาที
- **Migration:** client รองรับ `meta.interval=1m` และรายการได้ถึง 10 แถว; คงใช้วันเวลาจาก `data[].timestamp` และ `values`/`statuses` ตามชื่อพารามิเตอร์พร้อมหน่วย ไม่มี migration ฐานข้อมูล; ถ้าไม่มีตารางรายนาทีตอบ `404 NOT_FOUND` ให้ตรวจแหล่งข้อมูลรายนาที ไม่อ่านตาราง `test` แทน หลัง deploy ตรวจ `/api/v1/openapi.json` และผล API ให้ตรงกับ contract นี้
- **Old contract:** อ่าน `<stationId>_data_test` สูงสุด 5 แถว และ `meta.interval=test`
- **New contract:** อ่าน `<stationId>_data_1m` สูงสุด 10 แถวล่าสุดที่มี แม้ข้อมูลเก่า; ถ้ามีน้อยกว่า 10 แถวคืนเท่าที่มี ตารางว่างคืน `[]` และ `count=0`; URL, query, auth, scope และการจัดรูปแบบค่า/สถานะคงเดิม
- **Breaking change:** yes — เปลี่ยนแหล่งข้อมูล จำนวนแถวสูงสุด และค่า metadata ของ endpoint เดิม

<a id="home-latest-available-hour"></a>

## 2026-10-19 — หน้าหลักคืนข้อมูลรายชั่วโมงล่าสุดที่มีพร้อมอายุข้อมูล

- **Affected canonical docs:** [หน้าหลัก](./menus/home/README.md#latest-available-hour), [Integration dashboard](./integrations/factory-dashboard/README.md)
- **Impact:** dashboard/map และ integration dashboard คืนข้อมูลจากชั่วโมงล่าสุดที่มีและจบแล้ว แม้ชั่วโมงก่อนหน้าไม่มีแถว เพิ่ม `latestMeasurement.freshness` (`current`, `stale`, `noData`) และคืนวันเวลาจริง; เมื่อไม่มีแถวหรือตารางรายชั่วโมง `date`/`time` เป็น `null`
- **Migration:** client ใช้ `latestMeasurement.values` และวันเวลาจริง แสดงป้ายข้อมูลเก่าเมื่อ `freshness=stale` รองรับ `date/time=null` เมื่อ `noData` และห้ามใช้ `hasLatestHourlyMeasurement=false` ซ่อนค่าล่าสุด `hasLatestHourlyMeasurement` คงความหมายว่าทุกจุดมีแถวของชั่วโมงก่อนหน้า ไม่ต้อง migrate ฐานข้อมูล หลัง deploy ตรวจ `/api/v1/openapi.json` และ API ทั้งสองกลุ่มก่อนปิด release
- **Old contract:** อ่านเฉพาะชั่วโมงก่อนหน้า ไม่ย้อนใช้ค่าเก่า และ `latestMeasurement.date/time` แสดงชั่วโมงเป้าหมายแม้ไม่มีแถว
- **New contract:** เลือกชั่วโมงเดียวล่าสุดที่มีต่อจุด คงเวลาจริงและสถานะมลพิษ/คุณภาพเดิม ไม่ปะค่าข้ามชั่วโมง ไม่แทนรายชั่วโมงด้วยรายนาที สถิติ ปฏิทิน CSV และ `operator-factories` คง contract เดิม
- **Breaking change:** yes — `data` อาจมีข้อมูลเก่า และ `latestMeasurement.date/time` เป็นเวลาจริงหรือ `null` แทนชั่วโมงเป้าหมาย

<a id="chat-all-eligible-factories-connected-points"></a>

## 2026-10-19 — โรงงาน Chat ไม่แบ่งหน้าเมื่อไม่ส่ง query และเลือกเฉพาะจุดเชื่อมต่อ POMS

- **Affected canonical docs:** [รายการโรงงาน Chat](./menus/chat/README.md#get-chatfactories), [ตัวเลือกจุดตรวจวัด Chat](./menus/chat/README.md#get-chatfactoriesidmeasurement-points)
- **Impact:** `GET /chat/factories` เมื่อไม่ส่งทั้ง `page` และ `pageSize` คืนโรงงานเข้าข่ายทั้งหมดจาก active `eligible_factories` ตามสิทธิ์ `chat:view` และ `q` รวมโรงงานที่ยังไม่เชื่อมต่อหรือไม่มีจุด; `GET /chat/factories/:id/measurement-points` คืนเฉพาะ active connected POMS points ที่ผูกกับโรงงานนั้น โดยทุกแถวมี `kind=connected`
- **Migration:** client ที่ต้องการแบ่งหน้าเดิมให้ส่งอย่างน้อย `page` หรือ `pageSize`; ตัวที่ไม่ส่งใช้ `page=1` หรือ `pageSize=25` เมื่อเปิดแบ่งหน้าแล้ว หากโหลดโรงงานทั้งหมดให้ไม่ส่งทั้งคู่และไม่ต้องวนโหลดหน้า `pagination` ยังคงอยู่; โหมดไม่แบ่งหน้าใช้ `page=1`, `pageSize=total`, `totalPages=1` เมื่อมีข้อมูล หรือ `0` เมื่อว่าง ห้ามสมมติว่า `pageSize` ของรายการโรงงานมีเฉพาะ 25/50/100 ใช้ `kind` และ `id` จากรายการจุด ห้ามแปลง ID จุดเข้าข่ายเป็น ID จุดเชื่อมต่อ ไม่ต้อง migrate ฐานข้อมูล; หลัง deploy ตรวจ runtime OpenAPI เทียบ contract นี้
- **Old contract:** ไม่ส่ง query โรงงานได้หน้า 1 จำนวน 25 รายการ; ตัวเลือกจุดรวม `eligible` และ `connected`
- **New contract:** ไม่ส่ง query โรงงานได้ครบตามสิทธิ์และตัวกรอง; ตัวเลือกจุดมีเฉพาะ `connected` และคืน `[]` เมื่อไม่มีจุดเชื่อมต่อ; ยังเปิดเรื่องระดับโรงงานได้ Pagination ของ `GET /chat/tickets` และการรองรับ `eligible` ใน request เปิด Ticket/ประวัติเดิมคงเดิม
- **Breaking change:** yes — เปลี่ยนพฤติกรรมเริ่มต้นและช่วงค่า `pagination.pageSize` ของรายการโรงงาน พร้อมลดชนิดจุดในรายการตัวเลือก โดยคง URL, response envelope และสิทธิ์เดิม

<a id="chat-scoped-actions"></a>

## 2026-10-18 — แยกสิทธิ์และขอบเขต Chat พร้อมให้เจ้าหน้าที่เปิดเรื่อง

- **Affected canonical docs:** [Chat: สิทธิ์และขอบเขตข้อมูล](./menus/chat/README.md#chat-scoped-actions), [Permission Management editable contract](./menus/permissions/README.md#permission-management-editable-contract), [API แก้ไขผู้ใช้](./menus/permissions/user-management-api.md#update-managed-user)
- **Impact:** `chat:view` ใช้อ่านอย่างเดียว เปิดเรื่องต้องมี `chat:ask` เพิ่มและรองรับ `operator`/`officer`/`admin`; `citizen` เปิดไม่ได้ ตอบ/ปิดต้องมี `chat:answer` หรือมี `chat:ask` และเป็นผู้เปิดเรื่องเอง ทุก resource ใช้ scope ของ Chat อิสระจาก `eligible_factories:view` และทุก write ต้องผ่านทั้ง scope อ่านและ action ขาด action ตอบ `403`; resource นอก scope หรือผู้มีเพียง `ask` เขียนเรื่องที่ผู้อื่นเปิดตอบ `404`
- **Migration:** รัน `0142_scope_chat_permissions` ก่อนใช้งาน ย้ายเฉพาะ Chat grants เดิมที่ scope เป็น `null` ตาม `eligible_factories:view` ที่มีผลก่อนย้าย โดยรักษา custom/deny/qualifier; ไม่เพิ่ม `ALL` เมื่อไม่มีขอบเขตที่อนุญาต ไม่เพิ่ม Chat action ที่ขาดหรือถูก deny ผู้ดูแลตรวจ `view`/`ask`/`edit` และพื้นที่ให้ตรงงาน Client ที่บันทึก grouped Chat ต้องส่ง `data` พร้อม `region` หรือ `province` ตาม scope และใช้ `view`, `ask`, `edit`; payload binary เดิมที่ไม่มี `data` ตอบ `400 VALIDATION_ERROR` คง raw code `chat:answer` และ runtime response compatibility `answer` แต่ grouped request ไม่รับ `answer` หลังบันทึกโหลดสิทธิ์/options ใหม่ ใช้ `canCreate` และ capabilities ราย Ticket เพื่อแสดง actions และรับมือ `403`/`404` เมื่อสิทธิ์เปลี่ยน ตรวจ runtime OpenAPI หลัง deploy
- **Rollback:** migration สำรองทั้งตารางเป็น `dbo.chat_scope_20261018_role_permissions_backup` และ `dbo.chat_scope_20261018_user_permissions_backup` ภายใน transaction ก่อนแก้สิทธิ์ โดยล็อกต้นทาง ตรวจจำนวนแถวตรงกัน และหยุดหากชื่อตารางสำรองมีอยู่ก่อนโดยไม่เขียนทับ; `down` ปฏิเสธ rollback อัตโนมัติเพื่อไม่ทับการแก้สิทธิ์ภายหลัง ต้องตรวจ snapshot เดิมเทียบสิทธิ์ปัจจุบันก่อนกู้คืน ดู [รายละเอียดการสำรอง](./menus/chat/README.md#chat-scoped-actions)
- **Old contract:** เฉพาะ operator เปิดเรื่อง; อ่าน ตอบ และปิดใช้ `chat:view` พร้อม scope จาก `eligible_factories:view`; `ask`/`answer` ไม่ได้บังคับใช้และ Chat ใน permission editor เป็น binary `view`/`edit`
- **New contract:** scoped Chat editor รับ/คืน `data`, `region`, `province`, `view`, `ask`, `edit`; อ่านด้วย `view` เปิดเรื่องด้วย `ask` ตอบเรื่องในขอบเขตด้วย `answer` และติดตามเรื่องที่ตนเปิดด้วย `ask`; options/capabilities ใช้สิทธิ์และ scope ปัจจุบัน Payload/response ของ Ticket หัวข้อทั้ง 6 รหัสและ pagination คงเดิม
- **Breaking change:** yes — บังคับ action permissions และ scope ของ Chat; แทนที่นโยบาย [เปิด Ticket ได้เฉพาะผู้ประกอบการ](#chat-operator-only-creation) ด้านล่าง

<a id="chat-operator-only-creation"></a>

## 2026-10-18 — เปิด Ticket ได้เฉพาะผู้ประกอบการ

> ประวัตินโยบายเดิม: แทนที่ด้วย [สิทธิ์และขอบเขต Chat](#chat-scoped-actions) แล้ว ข้อความ Old/New ด้านล่างอธิบายรุ่นก่อนหน้า

- **Affected canonical docs:** [Chat: สิทธิ์และขอบเขตข้อมูล](./menus/chat/README.md#chat-operator-only-creation)
- **Impact:** `GET /api/v1/chat/options` คืน `canCreate=false` สำหรับ `officer`, `admin`, `citizen` รวมบัญชี custom ที่ไม่ใช่ `operator` แม้มี `chat:view`; การเรียก `POST /api/v1/chat/tickets` จากบัญชีเหล่านี้ตอบ `403 FORBIDDEN` รวมการส่งซ้ำ สิทธิ์อ่าน ตอบ และปิดเรื่องยังใช้ `chat:view` และขอบเขตโรงงานปัจจุบันตามเดิม
- **Migration:** client ใช้ `canCreate` จาก options เพื่อตัดสินการแสดง action เปิดเรื่อง โหลด options ใหม่เมื่อสิทธิ์เปลี่ยน และรับมือ `403` หากบัญชีหรือสิทธิ์เปลี่ยนระหว่าง session ให้ผู้ประกอบการเป็นผู้เริ่มเรื่อง ส่วนเจ้าหน้าที่ใช้รายการและรายละเอียดเดิมเพื่อตอบหรือปิดเรื่อง ไม่ต้อง migrate ฐานข้อมูลหรือเปลี่ยน payload, response fields, หัวข้อทั้ง 6 รหัส หรือ pagination; ตรวจ runtime OpenAPI หลัง deploy
- **Old contract:** ทุก persona ที่มี `chat:view` เปิด Ticket ได้ภายในขอบเขตโรงงานปัจจุบัน และ options คืน `canCreate=true`
- **New contract:** เฉพาะ `userType=operator` ที่มี `chat:view` เปิด Ticket ได้และ options คืน `canCreate=true`; ไม่ต้องมี `chat:ask` หรือ `chat:answer` เพิ่ม และ legacy permission codes ยังรับและคืนตามเดิม
- **Breaking change:** yes — จำกัด persona ที่เปิดเรื่องใหม่ได้ โดยคงสิทธิ์อ่าน ตอบ ปิดเรื่อง และประวัติเดิม

<a id="connection-request-revision-note-2000"></a>

## 2026-10-16 — จำกัดรายละเอียดแจ้งแก้ไขคำขอเชื่อมต่อเป็น 2,000 ตัวอักษร

- **Affected canonical docs:** [รายละเอียดและ validation การแจ้งแก้ไข](./menus/connection-requests/request-payloads-and-validation.md#review-payloads-ที่เกี่ยวข้องกับการส่งแบบแก้ไข)
- **Impact:** `revisionReason` และ `officerNote` ที่ส่งใหม่ผ่าน `REQUEST_REVISION` ของ `/review` และ `/status` รวมถึง `RETURN_TO_WAITING_CONNECTION` ต้องไม่เกิน field ละ 2,000 หน่วย UTF-16 หลัง trim; เกินกำหนดตอบ `400 VALIDATION_ERROR`
- **Migration:** client จำกัดข้อความใหม่เป็น 2,000 และตรวจความยาวก่อนส่ง; ข้อความเดิมที่เกิน 2,000 ยังอ่านได้ครบ เมื่อแก้ไขและส่งใหม่ต้องลดให้ไม่เกินกำหนด ไม่ต้องรัน migration ใหม่หรือ rollback `0140`; คงคอลัมน์และ response capacity เดิมเพื่อไม่ตัดข้อมูลเก่า ตรวจ runtime OpenAPI หลัง deploy ว่า request branches ทั้งสามเป็น `maxLength: 2000`
- **Old contract:** request รองรับ field ละ 5,000 หน่วย UTF-16
- **New contract:** request รองรับ field ละ 2,000 หน่วย UTF-16; response รองรับข้อมูลเดิม 5,000 และประวัติเดิม 10,001 หน่วยตามเดิม
- **Breaking change:** yes — ลดเพดาน validation ของข้อความใหม่

<a id="provincial-regional-jurisdictions"></a>

## 2026-10-16 — ปรับจังหวัดตามพื้นที่รับผิดชอบ 6 ภาค

- **Affected canonical docs:** [การแบ่งจังหวัดตามพื้นที่รับผิดชอบ](./shared/regional-jurisdictions/README.md)
- **Impact:** ค่า `region` / `regionName`, ตัวกรองภาค และข้อมูลที่บัญชี `IN_REGION` เข้าถึงเปลี่ยนตามจังหวัดใหม่ 8 จังหวัด รวมถึง snapshot คำขอเชื่อมต่อที่ยังใช้งานอยู่; แบบ กวภ. ที่บันทึกภาคตอนออกเลขแล้วยังคงใช้ภาคเดิม
- **Migration:** รัน `0139_update_provincial_regional_jurisdictions` ก่อนเปิด backend รุ่นนี้; client ล้าง cache จังหวัด/ภาคและโหลดรายการกับยอดสรุปใหม่ ไม่ต้องเปลี่ยน payload หรือชื่อสิทธิ์ ตรวจ runtime OpenAPI หลัง deploy ตามขั้นตอนใน canonical page
- **Old contract:** กลาง 18, ตะวันตก 5, ตะวันออก 7, เหนือ 13, ตะวันออกเฉียงเหนือ 20 และใต้ 14 จังหวัด
- **New contract:** กลาง 11, ตะวันตก 8, ตะวันออก 8, เหนือ 16, ตะวันออกเฉียงเหนือ 20 และใต้ 14 จังหวัด รวม 77 จังหวัด ตามรายชื่อที่ยืนยัน
- **Breaking change:** yes — ขอบเขตข้อมูลตามภาคของ 8 จังหวัดเปลี่ยน แม้ request/response fields, auth, statuses และ error codes เดิมคงอยู่

<a id="general-file-uploads"></a>

## 2026-10-12 — เปิดรับไฟล์ทั่วไปและกรองไฟล์เสี่ยงร่วมกัน

- **Affected canonical docs:** [นโยบายอัปโหลดไฟล์ทั่วไป](./shared/file-uploads/README.md) และเมนูที่ลิงก์จากหน้านั้น
- **Impact:** upload endpoints เดิมรับชนิดไฟล์เพิ่ม แต่บล็อกโปรแกรม สคริปต์ macro, Office รุ่นเก่า DOC/XLS/PPT/RTF และ archive ที่ตรวจไม่ได้; MIME response เป็น string กว้างขึ้น ขนาดไฟล์ จำนวนไฟล์ auth และ permissions เดิมคงอยู่
- **Migration:** รัน `0137_allow_general_attachment_file_types` ก่อนเปิด backend; client ยกเลิก MIME enum เดิมและใช้ metadata จาก response; ผู้ใช้ FAQ แปลง DOC/XLS เป็น DOCX/XLSX ที่ไม่มี macro หรือ PDF. รูป JPEG/PNG และ PDF เดิม preview ได้ ส่วนชนิดใหม่ดาวน์โหลดเป็น attachment; rollback ปฏิเสธเมื่อยังมีชนิดใหม่ในฐานข้อมูล. ตรวจ runtime OpenAPI หลัง deploy
- **Old contract:** หลายเมนูรับเฉพาะ JPEG/PNG/PDF; กฎหมายรับ PDF; FAQ รับ DOC/XLS โดยยังไม่มีการตรวจ macro
- **New contract:** ใช้ตัวกรองร่วม ตรวจเนื้อหา ZIP/Office และลายเซ็นเสี่ยง; ยังไม่มี antivirus และการผ่านตัวกรองไม่ใช่ผลรับรองว่าปลอดมัลแวร์
- **Breaking change:** yes — FAQ ไม่รับ DOC/XLS อีกต่อไป และไฟล์เสี่ยงที่เคยผ่าน signature อย่างเดียวอาจถูกปฏิเสธ; MIME enums ของผู้เรียกต้องรองรับชนิดใหม่

<a id="custom-user-permission-snapshots"></a>

## 2026-10-12 — ใช้สิทธิ์รายคนที่บันทึกโดยไม่ติดเพดาน role

- **Affected canonical docs:** [สิทธิ์การใช้งาน](./menus/permissions/README.md#approved-permission-model), [API ผู้ใช้และสิทธิ์รายคน](./menus/permissions/user-management-api.md), [Authentication](./shared/authentication/README.md#สิทธิ์ล่าสุดระหว่าง-session), [คำขอเชื่อมต่อ](./menus/connection-requests/README.md), [การตรวจ payload เชื่อมต่อ](./menus/connection-requests/request-payloads-and-validation.md), [คำขอแก้โรงงาน](./menus/master-data/factory-edit-requests.md), [จัดการสถานะโรงงาน](./menus/master-data/status-management.md), [BOD/COD](./menus/bod-cod-deviation-reports/README.md), [กวภ.](./menus/kwp-forms/README.md), [โรงงานของบัญชีผู้เรียก](./menus/home/README.md#get-apiv1operator-factories)
- **Impact:** เพิ่ม `permissionMode` ในข้อมูลผู้ใช้และ `GET/PUT /users/:id/permissions`; บัญชี `custom` ใช้ snapshot สิทธิ์ที่บันทึกทั้งชุดโดยไม่เติม role defaults และให้ action/scope เกิน role ได้ตาม code ที่รองรับ Raw PUT `[]` หมายถึง custom ไม่มีสิทธิ์ Grouped PATCH ปิด editable actions ที่ละไว้และคง hidden grants ที่มีผลก่อนบันทึก การเปลี่ยน role อย่างเดียวคง custom snapshot Token ที่ยังไม่หมดอายุอ่านสิทธิ์ล่าสุดตั้งแต่คำขอถัดไป
- **Migration:** รัน `0136_add_user_permission_mode` ก่อนเริ่ม backend รุ่นนี้ บัญชี managed officer/admin ที่ไม่มีรายการสิทธิ์รายคนใช้ `role_default`; บัญชี managed ที่มีรายการย้ายเป็น `custom` โดยใช้ `allow`/`deny`, พื้นที่และ audit ที่บันทึกไว้เหนือ role รวม action/scope ที่ role เดิมเคยกรองทิ้ง `deny` ปิดสิทธิ์เสมอ และ code ที่ไม่มีรายการบันทึกใช้ role defaults ตอนย้ายเพื่อสร้าง snapshot ทั้งชุด ผู้ที่มีค่าบันทึกไว้แล้วไม่ต้องกำหนดใหม่ Citizen/operator คง `role_default` และกติกา persona เดิม หาก preflight พบพื้นที่เริ่มต้นหลายภาคหรือ ownership/region intersection ที่ไม่มีรายการบันทึกมาแทนและ snapshot แบบ scalar เก็บให้ตรงเดิมไม่ได้ ต้องกำหนดพื้นที่รายเมนูให้ชัดเจนก่อน retry; รายการ saved `ALL` ใช้ `ALL` ได้โดยไม่ติด role เดิม Client ส่งสิทธิ์ที่ต้องการทั้งชุดและอ่าน `/auth/me` หลังแก้สิทธิ์ การคืนค่า default ใช้ PATCH `{ "permissionMode": "role_default" }` โดยไม่ส่ง permissions หลัง deploy ตรวจ runtime OpenAPI ว่าตรง contract
- **Old contract:** role เป็นเพดานของ permission/scope; raw `[]` ล้าง overrides แล้วกลับไป role defaults และ token เดิมคงสิทธิ์จน login ใหม่
- **New contract:** role เป็นค่าเริ่มต้น เมื่อบันทึก custom ให้ใช้ชุดที่เลือกจริงแม้ role ไม่มี action นั้น การคืนค่าเริ่มต้นเป็นคำสั่ง explicit และสิทธิ์ใหม่มีผลกับ session เดิม Grouped IN_ESTATE คืนและรับ `estateCode` รายเมนูหนึ่งแห่งเพื่อรักษา qualifier; grouped scope ที่แสดงรวมไม่ขยาย action ที่เคยมี scope แคบกว่าเมื่อบันทึกขอบเขตเดิม Legacy PATCH เพิ่ม optional raw `permissionOverrides` เพื่อกำหนด scope ราย code อย่างชัดเจนและคง internal grants ที่ไม่ได้ส่ง; raw PUT ยังแทนที่ทุก code ทั้งชุด
- **Breaking change:** yes — เปลี่ยนความหมายการแทนที่สิทธิ์และ empty payload รวมผลของ role changes และ token เดิม; URL และ response envelopes เดิมคงอยู่

<a id="low-data-completed-days"></a>

## 2026-10-08 — สรุปวันข้อมูลต่ำกว่า 80% เฉพาะวันที่จบแล้ว

- **Affected canonical docs:** [สถิติและปฏิทินจุดตรวจวัด](./shared/connected-measurement-points/README.md#home-measurement-rules), [ข้อมูลหน้าหลัก](./menus/home/README.md#กติกาข้อมูลหน้าหลัก)
- **Impact:** `measurement-statistics.summary.lowDataDays`, `calendar-status.summary.lowDataDays`, `monthlySummary[].lowDataDays` และ `calendar-status/details?summaryType=lowData` รวม annual aliases เริ่มนับช่วงต่อเนื่องจาก `min(วันสิ้นสุดที่เลือก, เมื่อวานตาม Asia/Bangkok)` โดยวันนี้ไม่เพิ่มวันและไม่ตัดช่วงของวันก่อนหน้า ทุกวันในรายละเอียดใช้ฐาน 24 ชั่วโมง
- **Migration:** ไม่ต้อง migrate ฐานข้อมูลหรือเปลี่ยน query/response fields; client ส่ง `endDate` เดียวกันให้ calendar และ details ใช้จำนวนวันจาก API และล้าง cache หลัง deploy `meta.endDate` ยังคงวันที่เลือก ส่วนเปอร์เซ็นต์การส่งข้อมูลวันนี้ ปฏิทิน และวันเกินมาตรฐานใช้วันเดิม ตรวจ runtime OpenAPI หลัง deploy
- **Old contract:** วันนี้ต่ำกว่า 80% ถูกนับเพิ่ม และวันนี้ถึง 80% อาจทำให้ช่วงต่ำกว่า 80% ของวันก่อนหน้ากลายเป็น 0
- **New contract:** เมื่อวาน 4.17% และวันนี้ 10% คืน 1 วันและรายละเอียดเฉพาะเมื่อวาน; วันนี้เปลี่ยนเป็น 80% หรือ 100% ยังคืน 1 วัน เมื่อผ่านเที่ยงคืนไทยจึงประเมินวันที่เพิ่งจบด้วยฐาน 24 ชั่วโมง
- **Breaking change:** yes — จำนวนและรายละเอียด low-data เปลี่ยนตามข้อกำหนดรอให้จบวัน โดยคง URL, fields, authentication, permissions และ error envelope

<a id="countable-measurement-statuses"></a>

## 2026-10-07 — นับการส่งข้อมูลเฉพาะ Normal/Ok และ SHTDWN

- **Affected canonical docs:** [สถิติและปฏิทินจุดตรวจวัด](./shared/connected-measurement-points/README.md#home-measurement-rules), [ข้อมูลหน้าหลัก](./menus/home/README.md#กติกาข้อมูลหน้าหลัก)
- **Impact:** `measurement-statistics`, `calendar-status`, `calendar-status/details` รวม annual aliases นับเฉพาะ parameter-hours ที่มีค่าตัวเลขตรงหน่วย สถานะต้นทาง Normal/Ok (code 1) หรือ Shut Down/SHTDWN (code 6) สถานะอื่นรวม Etc. และ NoData ไม่นับแม้มีค่า 0 ทั้งยอดส่งตรงเวลาและ `lateDataPercent` ใช้เงื่อนไขเดียวกัน รวม lowData/lowDataDays/details และเปอร์เซ็นต์รายชั่วโมง ค่าสถานะยังแสดงตามเดิม
- **Migration:** ไม่ต้อง migrate ฐานข้อมูล; client ใช้เปอร์เซ็นต์ API โดยตรงและล้าง cache หลัง deploy เกณฑ์มลพิษและสีไม่ใช่เกณฑ์นับการส่งข้อมูล ตรวจ runtime OpenAPI หลัง deploy
- **Old contract:** ตัวเลข 0 ของ Etc. หรือ NoData อาจถูกนับเป็นการส่งข้อมูล
- **New contract:** เวลา 23:15 มี Normal ส่งตรงเวลา BOD 4 ชั่วโมง, Watt 4 ชั่วโมง, Flow 1 ชั่วโมง ได้ 17.39%, 17.39%, 4.35% ตามลำดับ ยอดรวมจุด 13.04%; วันย้อนหลังยังใช้ฐาน 24 ชั่วโมง
- **Breaking change:** yes — เปอร์เซ็นต์และ low-data ลดลงเมื่อมีตัวเลขจากสถานะที่ไม่นับ; response fields และสถานะสีคงเดิม

<a id="calendar-visible-through-latest-day"></a>

## 2026-10-07 — ปฏิทินแสดงสถานะถึงวันนี้แยกจากวันที่เลือกดูสถิติ

- **Affected canonical docs:** [ปฏิทินและสถิติจุดตรวจวัด](./shared/connected-measurement-points/README.md#get-apiv1connected-measurement-pointsstationidcalendar-status)
- **Impact:** `GET /connected-measurement-points/:stationId/calendar-status` รวม annual alias คืน `calendar.days` ถึงวันนี้ตาม `Asia/Bangkok` หรือวันสุดท้ายของเดือนที่ถึงก่อน แม้ `endDate` เป็นวันย้อนหลัง เพิ่ม `data.metadata.calendarEndDate` และ `meta.calendarEndDate`; `meta.count` นับ source rows ที่โหลดถึง `calendarEndDate` ส่วน `summary`, `monthlySummary` และ `meta.endDate` ยังคำนวณตามวันที่เลือก ไม่รวมวันถัดไปในยอดสถิติ
- **Migration:** client แสดงสี/เส้นสถานะจาก `calendar.days` ทั้งชุด ไม่กรองหลัง `endDate`; ใช้ `calendarEndDate` สำหรับช่วงแสดงปฏิทิน และใช้ `endDate` เดิมส่งให้ `calendar-status/details` เพื่อให้ drill-down ตรงกับ counters ล้าง cache ปฏิทินหลัง deploy ไม่ต้อง migrate หรือแก้ข้อมูลในฐานข้อมูล ตรวจ runtime OpenAPI ก่อนถือว่า release เสร็จ
- **Old contract:** วันนี้คือ 7 ตุลาคม เลือก `endDate=2026-10-01` ปฏิทินหยุดวันที่ 1
- **New contract:** request เดิมคืนสถานะวันที่ 1–7 ตามวันเริ่มคาดหวังข้อมูล สถิติยังเป็นของวันที่ 1; เดือนที่จบแล้วคืนถึงวันสิ้นเดือนและเดือนอนาคตไม่สร้างวันอนาคต
- **Breaking change:** yes — ช่วง `calendar.days` และช่วงอ่านข้อมูลสำหรับ `meta.count` เปลี่ยนเมื่อเลือกวันย้อนหลัง; query, validation, permissions และรายละเอียดสถิติยังคงเดิม

<a id="on-time-delivery-and-operational-late-status"></a>

## 2026-10-07 — นับเฉพาะส่งตรงเวลาทุกวัน และแสดงสถานะเครื่องที่ส่งช้าเป็น lateData

- **Affected canonical docs:** [สถิติและปฏิทินจุดตรวจวัด](./shared/connected-measurement-points/README.md#home-measurement-rules), [ข้อมูลหน้าหลัก](./menus/home/README.md#กติกาข้อมูลหน้าหลัก)
- **Impact:** `measurement-statistics`, `calendar-status`, `calendar-status/details` รวม annual aliases เปลี่ยนเปอร์เซ็นต์หลักทั้งระดับจุด พารามิเตอร์ แถวสถิติ และปฏิทินเป็นจำนวน parameter-hours ส่งตรงเวลาเท่านั้นทุกวันทุกสถานะ รวม `Shut Down` ที่ส่งช้าไม่นับตรงเวลา; วันนี้ใช้ชั่วโมงที่จบแล้ว วันย้อนหลังใช้ 24 ชั่วโมง เกณฑ์ lowData/lowDataDays/details ใช้เปอร์เซ็นต์เดียวกัน ข้อความสถานะเครื่องที่ส่งช้าในสถิติและ popup หน้าหลักคืน `status: "lateData"` แทน `invalid` โดยคง `value: null` และชื่อสถานะเดิม
- **Migration:** ไม่ต้อง migrate ฐานข้อมูล; client ใช้ `lateData` ตาม enum เดิมเพื่อแสดงสีน้ำเงิน และล้าง cache สถิติ/ปฏิทินหลัง deploy; `lateDataPercent` แยกจากเปอร์เซ็นต์หลักทุกวัน บวกกันได้ยอดรับรวม ตรวจ runtime OpenAPI ก่อนถือว่า release เสร็จ
- **Old contract:** ข้อมูล SHTDWN ที่ส่งช้าคืน `invalid`; เปอร์เซ็นต์หลักรวมส่งช้า เช่นวันย้อนหลังรับ 23 ชั่วโมงและส่งช้า 1 ชั่วโมง แสดง 95.83%
- **New contract:** SHTDWN ที่ส่งช้าคืน `lateData`; วันย้อนหลังตัวอย่างเดียวกันส่งตรงเวลา 22/24 ชั่วโมง แสดง 91.67% และ `lateDataPercent: 4.17`; วันนี้ส่งตรงเวลา 12/22 ชั่วโมงแสดง 54.55% และส่งช้า 45.45%; แถวที่มีเฉพาะส่งช้าแสดงเปอร์เซ็นต์ 0 แต่ยังแสดงค่าหรือข้อความสถานะ
- **Breaking change:** yes — เปลี่ยนเปอร์เซ็นต์หลักและการนับ low-data ทุกวัน รวมสถานะสีของข้อความเครื่องที่ส่งช้า

<a id="current-day-completed-received-completeness"></a>

## 2026-10-07 — วันนี้นับข้อมูลที่ได้รับในชั่วโมงที่จบแล้วและซ่อนชั่วโมงที่ยังไม่จบ

- **Affected canonical docs:** [สถิติและปฏิทินจุดตรวจวัด](./shared/connected-measurement-points/README.md#home-measurement-rules), [หน้าหลัก](./menus/home/README.md#กติกาข้อมูลหน้าหลัก)
- **Impact:** `measurement-statistics`, `calendar-status` และ `calendar-status/details` รวม annual aliases นับข้อมูลตรงเวลาและส่งช้าในเปอร์เซ็นต์หลักของวันนี้เฉพาะชั่วโมงที่จบแล้ว รวม low-data summary/details; ตารางสถิติคง 24 แถว แต่ชั่วโมงที่ยังไม่จบและถัดไปคืน `value: null`, `displayValue: "-"`, `status: "noData"`, `dataCompletenessPercent: 0` แม้มีข้อมูลต้นทางแล้ว วันย้อนหลังยังใช้ฐาน 24 ชั่วโมง
- **Migration:** ไม่ต้อง migrate ฐานข้อมูล; client ใช้เปอร์เซ็นต์หลักโดยตรงและห้ามบวก `lateDataPercent` ซ้ำทั้งวันนี้และย้อนหลัง รองรับแถวชั่วโมงที่ยังไม่จบเป็น `noData` และล้าง cache สถิติ/ปฏิทินหลัง deploy ตรวจ runtime OpenAPI ก่อนถือว่า release เสร็จ
- **Old contract:** เวลา 22:15 รับครบชั่วโมง 00–21 แต่ส่งช้า 1 ชั่วโมง แสดง 95.45% และอาจแสดงข้อมูลชั่วโมง 22 แล้ว
- **New contract:** กรณีเดียวกันแสดง 100% และ `lateDataPercent: 4.55` โดยแสดงค่าถึงชั่วโมง 21 เท่านั้น หากขาดชั่วโมงที่จบแล้วจริงหนึ่งชั่วโมงจะเป็น 95.45%
- **Breaking change:** yes — เปลี่ยนการรวมข้อมูลส่งช้าของวันนี้และตัดค่าชั่วโมงที่ยังไม่จบออกจากตารางสถิติ

<a id="historical-received-completeness"></a>

## 2026-10-07 — เปอร์เซ็นต์วันย้อนหลังรวมข้อมูลที่ส่งช้า

- **Affected canonical docs:** [สถิติและปฏิทินจุดตรวจวัด](./shared/connected-measurement-points/README.md#home-measurement-rules)
- **Impact:** `measurement-statistics`, `calendar-status` และ `calendar-status/details` รวม annual aliases เปลี่ยนเปอร์เซ็นต์หลักของวันย้อนหลังเป็นจำนวน parameter-hours ที่รับแล้วทั้งตรงเวลาและส่งช้า หารด้วย 24 ชั่วโมงต่อพารามิเตอร์ รวมถึงเปอร์เซ็นต์รายชั่วโมง, `dataCompletenessStatus`, `lowDataDays` และ low-data details; วันนี้ยังใช้เฉพาะส่งตรงเวลาในชั่วโมงที่จบแล้วตาม `Asia/Bangkok`.
- **Migration:** ไม่ต้อง migrate ฐานข้อมูล; client ต้องใช้เปอร์เซ็นต์หลักของวันย้อนหลังโดยตรง ห้ามบวก `lateDataPercent` ซ้ำ เพราะเป็นส่วนย่อยที่รวมแล้ว ให้ล้าง cache ของเปอร์เซ็นต์/low-data summary เดิมหลัง deploy และตรวจ runtime OpenAPI ก่อนถือว่า release เสร็จ.
- **Old contract:** วันย้อนหลังนับเฉพาะข้อมูลส่งตรงเวลา เช่น P0446 รับ 23 ชั่วโมงแต่ส่งช้า 1 ชั่วโมง แสดง `91.67%`.
- **New contract:** ตัวอย่างเดียวกันแสดง `95.83%` และยังคืน `lateDataPercent: 4.17`; การจำแนก `lateData` และการประเมินมลพิษคงเดิม.

<a id="menu-location-assignments"></a>

## 2026-10-07 — มอบหมายพื้นที่รายเมนูแยกจากโปรไฟล์ผู้ใช้

- **Affected canonical docs:** [กติกาสิทธิ์และพื้นที่](./menus/permissions/README.md#region-and-location-rules), [API จัดการผู้ใช้](./menus/permissions/user-management-api.md), [คำขอเชื่อมต่อ](./menus/connection-requests/README.md)
- **Impact:** `PATCH /users/:id` และ `PUT /users/:id/permissions` รับภาค/จังหวัด/นิคมรายเมนูที่ต่างจากโปรไฟล์ได้ โดยยังคงเพดาน permission/action และชนิด scope ของ role; การเปิด editor, login/token และการกรองข้อมูลใช้พื้นที่เมนูก่อน profile default. PATCH ที่ส่ง overrides รวมชุดว่าง และ create ที่ส่ง overrides ไม่ว่าง ต้องมี `permissions:manage` เพิ่มจาก `users:edit` มิฉะนั้นตอบ `403 FORBIDDEN`.
- **Migration:** ไม่ต้อง migrate/backfill ฐานข้อมูล; ตรวจ overrides ที่เก็บไว้ก่อนเปิดใช้ เพราะพื้นที่ที่ต่างจากโปรไฟล์จะเริ่มมีผลจริง ให้ผู้ใช้ login ใหม่หลังปรับสิทธิ์; client ไม่ต้องเพิ่มพื้นที่โปรไฟล์เพื่อให้พื้นที่เมนูบันทึกผ่าน และบัญชีที่เคยมีเพียง `users:edit` ต้องได้รับ `permissions:manage` หากต้องจัดการ overrides. เมื่อไม่ระบุพื้นที่รายเมนูยังใช้ค่าเริ่มต้นจากโปรไฟล์; ถ้าไม่มีทั้งสองแหล่งให้ไม่คืนข้อมูล.
- **Breaking change:** yes — เปลี่ยนการตีความพื้นที่และเพิ่มข้อกำหนดสิทธิ์ของผู้แก้ overrides; ข้อจำกัดบทบาท/สถานะของ workflow และ factory ownership คงเดิม. ตรวจ runtime OpenAPI หลัง deploy ก่อนถือว่า release เสร็จ.

<a id="alert-email-pdf-letter-contract"></a>

## 2026-10-05 — ข้อความอีเมลทั้งหกแบบตรงแม่แบบ PDF

- **Affected endpoints:** `POST /api/v1/alert-email-previews`, `GET /api/v1/alert-email-deliveries/:id`; [สัญญาอีเมลแจ้งเตือน](./menus/notifications/email-notifications.md), [คู่มือปฏิบัติการ](../guides/alert-email-operations.md)
- **Impact:** `subject`, `text`, `html` ใช้จดหมายตามคอลัมน์อีเมลใน PDF ทั้ง 6 แบบ รวมจังหวัด ลำดับบริษัท/จุด ข้อความตรวจห้องปฏิบัติการและรายงาน กวภ.02 ในข้อ 4 และลายเซ็น/ข้อมูลติดต่อกรมโรงงานอุตสาหกรรม เรื่องใช้วันที่ข้อมูล `eventDate` แบบ `d-m-พ.ศ.` และรายชั่วโมงใช้เวลาเริ่มตรวจวัด `startedAt` แบบ `HH.mm` แทนรอบส่ง `scheduledAt`; จัดหน้าตาแบบการ์ดโดยคงข้อความเดิมตามที่ผู้ใช้ยืนยัน ตัด CTA และรายละเอียดที่ไม่มีในแม่แบบออก
- **Abnormal duration:** ระยะเวลารวมข้อ 6 ใช้ `firstAbnormalAt` ถึง `endedAt` ของค่าผิดปกติล่าสุด ส่วน `confirmedAbnormalAt` เป็นเวลาที่ครบเงื่อนไขยืนยันและไม่ใช้แทนเวลาสิ้นสุด หากไม่ได้บันทึก `endedAt` แสดงระยะเวลาไม่ระบุ; timestamp ผิดรูปแบบหรือเวลาสิ้นสุดก่อนเวลาเริ่ม/เวลายืนยันตอบ `400 BAD_REQUEST`
- **Validation:** preview ที่รวม `eventDate` ต่างกัน หรือเวลาเริ่มตรวจวัดรายชั่วโมงต่างกันตอบ `400 BAD_REQUEST`; แยกเป็นคำขอตามประเภท วัน และเวลาเริ่มตรวจวัดเดียวกัน
- **Migration:** ไม่มี database migration หรือ field request/response ใหม่ Client ใช้ชื่อฟิลด์เดิมและแสดงข้อความจาก API โดยไม่ประกอบเรื่องจาก `scheduledAt` เอง แม่แบบใหม่มีผลกับ preview และ batch ใหม่; snapshot ที่จัดคิวเดิมคงข้อความเดิมและไม่ re-render หรือส่งซ้ำอัตโนมัติ ผู้รับ/CC เกณฑ์ รอบส่ง นโยบายและสถานะส่งคงเดิม
- **Breaking change:** yes — client ที่คาดหวังเรื่อง/HTML แบบเดิมหรือรวม preview หลายวัน/เวลาเริ่มตรวจวัดต้องปรับตาม contract ใหม่ ตรวจตัวอย่างทั้งหกแบบด้วย [ชุดทดสอบในเครื่อง](../guides/alert-email-test.md)

<a id="alert-email-presend-activation"></a>

## 2026-10-05 — ตรวจเงื่อนไขก่อนส่งและรักษาประวัติพารามิเตอร์

- **Affected canonical docs:** [อีเมลแจ้งเตือน](./menus/notifications/email-notifications.md), [คู่มือปฏิบัติการ](../guides/alert-email-operations.md)
- **Impact:** Preview ของเหตุการณ์รายชั่วโมงเดิมที่ค่าไม่เป็น finite number หรือ `measuredValue <= thresholdValue` ตอบ `400 BAD_REQUEST`; worker ตรวจเงื่อนไขอีกครั้งก่อนส่งและข้าม delivery ทั้งชุดเมื่อมีเหตุการณ์ไม่ผ่าน โดยใช้ `SKIPPED` / `RECIPIENT_SCOPE_CHANGED` ซึ่งครอบคลุม event eligibility การแก้ config ที่ยังมีพารามิเตอร์และหน่วยเดิมไม่เลื่อนวันเริ่มนับอีกต่อไป การอนุมัติ `ADD_PARAMETER` รักษาประวัติของจุดเดิมที่ต่อเนื่องและกันเหตุการณ์รายวันซ้ำแม้ live point ID เปลี่ยน
- **Migration:** รัน `0128_create_alert_parameter_activations.ts` ก่อน backend รุ่นนี้ แม้ยังปิด worker และใช้ `0127` สำหรับ outbox ทวน baseline ในฐานข้อมูลทดสอบตามคู่มือก่อนเปิดใช้ ประวัติเก่าเติมจาก config ปัจจุบันอย่างระมัดระวัง ไม่มีการเดาย้อน audit วันลบ/Test Mode แล้วเพิ่มกลับเป็น activation ใหม่ หยุด worker รุ่นเก่าก่อนเริ่มรุ่นใหม่เพื่อไม่ให้เกิด race ข้ามรุ่น Daily key ใหม่เป็น opaque `DAILY_ALERT:v2:<SHA256>` และอ่านเหตุการณ์ v1 ที่ตรง identity เดิมได้โดยคง event ID และหลักฐานเดิม
- **Client action:** ใช้ event/delivery IDs อ้างอิงและไม่แยกองค์ประกอบ `idempotencyKey`; รองรับ preview ที่ตอบ `400` และแสดง `SKIPPED` เป็นเงื่อนไขส่งไม่ผ่าน ตรวจตัวอย่างครบหกแบบด้วย [ชุดทดสอบในเครื่อง](../guides/alert-email-test.md)
- **Breaking change:** yes — preview เดิมที่เคยยอมให้แสดงค่าไม่เกินเกณฑ์จะถูกปฏิเสธ และ client ที่ตีความรูปแบบ daily key ต้องปรับ ไม่มีการเปิด worker หรือส่งอีเมลจากการรันชุดจำลอง

<a id="alert-event-exceedance-validation"></a>

## 2026-10-05 — รับเหตุการณ์เฉพาะค่าที่เกินเกณฑ์จริง

- **Affected canonical docs:** [Integration Alert Events](./integrations/alert-events/README.md)
- **Impact:** `POST /api/v1/integrations/alert-events` รับเฉพาะ finite `measuredValue` และ `thresholdValue` ที่มี `measuredValue > thresholdValue` ทั้ง `STANDARD` และ `EIA`; numeric string ที่ไม่ว่างและแปลงเป็น finite number ได้ยังรับและแปลงเป็น number ส่วน `null`, boolean, empty/whitespace-only string, array และ object ถูกปฏิเสธ หากรายการใดไม่ผ่าน validation จะตอบ `400 VALIDATION_ERROR` และไม่เรียก service หรือบันทึกรายการใดใน batch; เงื่อนไขไม่เกินระบุ `error.issues[].pathString=events.<index>.measuredValue`
- **Migration:** ระบบต้นทางกรอง `measuredValue > thresholdValue` ก่อนสร้าง batch และส่งเฉพาะเหตุการณ์ค่าเกินเข้าช่องนี้ ค่าต่ำกว่าหรือเท่ากับเกณฑ์ส่งผ่าน ingestion เดิมสำหรับข้อมูลตรวจวัดปกติ ใช้ number หรือ numeric string ที่ถูกต้องและแก้ทั้ง batch ก่อน retry เมื่อได้ `400` ต้นทางยังเป็นผู้ตรวจข้อมูลรายชั่วโมงและเลือกเกณฑ์กับหน่วย; backend ตรวจความสัมพันธ์ตัวเลขที่ส่งมา แต่ยังไม่ได้ยืนยันเกณฑ์กับ registered config หรือทำ raw-measurement polling
- **ข้อมูลเดิม:** ไม่มี database migration, backfill หรือการแก้ไขเหตุการณ์ที่บันทึกไว้ก่อนหน้านี้
- **Breaking change:** yes — integration ที่เคยส่งค่าไม่เกินเกณฑ์หรือชนิดข้อมูลที่ถูก coercion เป็นตัวเลขโดยไม่ได้ตั้งใจต้องปรับก่อนใช้ backend รุ่นนี้

<a id="alert-event-identity-unit-aware"></a>

## 2026-10-05 — Identity เหตุการณ์แจ้งเตือนแยกตามหน่วย

- **Affected canonical docs:** [Integration Alert Events](./integrations/alert-events/README.md), [อีเมลแจ้งเตือน](./menus/notifications/email-notifications.md)
- **Impact:** `idempotencyKey` ของเหตุการณ์ใหม่เปลี่ยนจาก string ที่ประกอบข้อมูลเป็น opaque `v2:<SHA256>` และรวมหน่วย เพื่อแยก `CO (ppm)` กับ `CO (%)`; คำขอที่แข่ง insert เหตุการณ์เดียวกันคืนผล duplicate ข้อมูลเดิมยังคง key เดิมและอ่านได้
- **Migration:** Client ใช้ `event.id` อ้างอิงและปฏิบัติต่อ `idempotencyKey` เป็น opaque string หยุดแยกองค์ประกอบหรือสร้าง key เอง การส่งซ้ำใช้ payload เดิมพร้อม `unit`; backend รองรับ key เก่าเมื่อหน่วยตรงกัน ไม่มีการเขียน key ย้อนหลัง การเปิดคิวอีเมลต้องใช้ migration `0127_create_alert_email_outbox.ts` และเลือกนโยบายตาม [คู่มือเปิดใช้](../guides/alert-email-operations.md) ก่อนเปิด worker
- **Breaking change:** yes — client ที่พึ่งรูปแบบหรือองค์ประกอบ string ของ key ต้องปรับ; endpoint ใหม่สำหรับ preview/ผล SMTP เป็นส่วนเพิ่มและไม่เปิดส่งอัตโนมัติ

<a id="home-hourly-handoff-20260923"></a>

## 2026-09-23 — หน้าหลักใช้ชั่วโมงที่จบแล้วและแยกข้อมูลส่งช้า

- **Affected canonical docs:** [หน้าหลัก](./menus/home/README.md#กติกาข้อมูลหน้าหลัก), [สถิติและปฏิทินหน้าหลัก](./shared/connected-measurement-points/README.md#home-measurement-rules), [เมนูสถิติ](./menus/statistics/README.md)
- **Impact:** dashboard/public map และสถิติ/ปฏิทินทั้งสาม endpoint รวม annual aliases กรองรายการซ่อนและจุดที่ยกเว้นทั้งหมดก่อนคืนค่าและสรุปผล ใช้ `ctime` จัดชั่วโมงและ `utime` ตรวจส่งทันเวลา วันปัจจุบันไม่นับชั่วโมงที่ยังไม่จบ เพิ่ม `lateData` โดย `warning`/`exceeded` มีลำดับสูงกว่า `lowDataDays` เปลี่ยนเป็นช่วงต่อเนื่องล่าสุด และ `exceededDays` สะสมเฉพาะต้นปีถึงวันสิ้นสุดที่เลือก
- **Migration:** client รองรับ `lateData` และเปอร์เซ็นต์/สถานะความครบถ้วนที่เป็น `null` เมื่อยังไม่มีชั่วโมงที่จบแล้ว ใช้ `data.summary.exceededDays` เป็นจำนวนวันรวมของจุดแทนการบวก counters รายพารามิเตอร์ ส่ง `endDate` เดียวกันให้ calendar และ details เพื่อให้ drill-down ตรงกับจำนวนวันที่เลือก; ใช้ `latestMeasurement` สำหรับ popup และรองรับ `noData` รายพารามิเตอร์ ไม่ใช้ `parameters: []` อนุมานว่าจุดได้รับยกเว้นทั้งหมด และยอมรับว่าโรงงานที่ไม่เหลือจุดหลังกรองถูกตัดออก ใช้ `industrialAreaType` เป็นหลักและไม่ตีความรหัสนิคมว่างว่าอยู่นอกนิคม
- **Unchanged:** `operator-factories`, CSV export, API ขอเชื่อมต่อ/ข้อมูลพื้นฐาน/กวภ./BOD-COD/รายงาน และเมนูจัดการแสดง-ซ่อนยังใช้ contract เดิม ไม่มี endpoint ใหม่หรือการแก้ข้อมูลตรวจวัดย้อนหลัง
- **Breaking change:** yes — enum/nullability ผลเปอร์เซ็นต์ ช่วงนับวัน และรายการที่แสดงเปลี่ยนตาม requirement หน้าหลัก ต้องประสาน frontend ก่อน release และตรวจ runtime OpenAPI หลัง deploy; ผลตรวจใน repository ไม่ใช่หลักฐานว่า production ใช้กติกาใหม่แล้ว

<a id="bod-cod-annual-submission-policy"></a>

## 2026-09-20 — รอบยื่นรายงาน BOD/COD เลขครั้งรายปีและสิทธิ์พิจารณา

- **Affected canonical docs:** [รายงาน BOD/COD](./menus/bod-cod-deviation-reports/README.md)
- **Impact:** สร้างรายงานเฉพาะปี/ครึ่งปีปัจจุบันตามเวลาไทยและไม่มีคำขอค้างในจุด+พารามิเตอร์+ปีเดียวกัน ต้องระบุจุดที่มีพารามิเตอร์จริง ทุก mutation ต้องมี view ร่วมกับ edit/approve และผ่าน scope ทั้งสอง; เจ้าหน้าที่ทั่วไปสร้างไม่ได้ Admin เพียง role เดียวทบทวน/อนุมัติสุดท้ายไม่ได้ และแบบแจ้งผลจำกัด monitoring_kpm/admin
- **Migration:** รัน migration `0124_add_bod_cod_annual_report_sequence.ts` ก่อนเปิด backend รุ่นใหม่; client ส่งจุดที่ได้จาก factories API และโหลดปี/ครึ่งปีใหม่เมื่อ 409 `REPORT_PERIOD_CLOSED` โหลดคำขอเดิมเมื่อ `PENDING_REPORT_EXISTS`; ใช้ `reportSequenceNo` กับปีสำหรับครั้งที่ โดยรองรับ null ของข้อมูลเก่า และใช้ `POST /:id/cancel` สำหรับยกเลิก ไม่ส่งเลขครั้งเอง ไม่เปลี่ยน reportRoundNo เป็นเลขครั้ง
- **Legacy:** ไม่ backfill เลขครั้งรายงานเก่าและไม่แก้ reportNo; การจัดสรรใหม่ใช้จำนวน APPROVED เดิมและเลขครั้งสูงสุดที่อนุมัติแล้วเป็นฐาน คำขอเดิม resubmit ข้ามครึ่งปีได้โดยคง identity เดิม
- **Breaking change:** yes — validation/role/permission เข้มขึ้น; ก่อน deploy ประสาน frontend เชื่อม cancel API และตรวจ client ที่เคยให้ monitoring_5_centers บันทึกแบบแจ้งผล หลัง deploy ต้องตรวจ production OpenAPI และ flow บน SQL Server

<a id="poms-edit-request-detail-points"></a>

## 2026-09-19 — รายละเอียดคำขอแก้ไขโรงงาน POMS คืนเฉพาะจุดที่ทำคำขอ

- **Affected canonical docs:** [รายละเอียดคำขอและจุดเป้าหมาย](./menus/master-data/factory-edit-requests.md#edit-request-detail-points)
- **Impact:** `GET /api/v1/poms-factories/edit-requests/:id` กรอง `currentMeasurementPoints` และ `proposedMeasurementPoints` ของ `MEASUREMENT_POINTS` ตาม `connectedPointId` เป้าหมายเดียวกับ list แทนการคืนทุกจุดใน snapshot; ใช้ IDs ที่บันทึกจากการส่งรอบล่าสุดก่อน และเทียบ stored snapshots สำหรับคำขอเก่า เมื่อไม่มีหลักฐานเป้าหมายคืน `[]` สำหรับ snapshot ที่มีอยู่ และคง `null` เมื่อไม่มี snapshot
- **Migration:** client แสดงก่อน/หลังจาก arrays ที่ได้รับและจับคู่ด้วย `connectedPointId` รองรับ `[]`/`null`; ใช้ `targetMeasurementPointsSource` จาก list เมื่อต้องแสดงข้อจำกัดของหลักฐานคำขอเก่า หากต้องการทุกจุดปัจจุบันให้เรียก `GET /api/v1/poms-factories/:factoryId` ไม่มี migration/backfill เพิ่มเติมจาก migration `0123` ของ list summary
- **Unchanged:** URL, request, permission/data scope, status/error envelope, snapshot/events ที่จัดเก็บ, `/form` และ response ของ create/resubmission/review/cancel คงเดิม
- **Breaking change:** yes — arrays ของ GET detail มีเฉพาะจุดเป้าหมาย หลัง deploy ต้องตรวจ production OpenAPI และ authenticated GET ของคำขอ 48; ผลทดสอบในเครื่องไม่ใช่หลักฐาน deploy

<a id="poms-edit-request-list-summary"></a>

## 2026-09-18 — รายการคำขอแก้ไขโรงงาน POMS คืนข้อมูลสรุปและจุดเป้าหมาย

- **Affected canonical docs:** [List summary](./menus/master-data/factory-edit-requests.md#edit-request-list-summary)
- **Impact:** `GET /api/v1/poms-factories/edit-requests` เปลี่ยนเป็น `PomsFactoryEditRequestSummary` เพิ่ม `provinceName`, `targetMeasurementPoints` และ `targetMeasurementPointsSource`; ตัด factory/measurement/contact snapshots, contact arrays, metadata เอกสาร, รายละเอียดเครื่องมือ, `events` และ field รายละเอียดอื่นที่ไม่อยู่ในตาราง contract ของ list ออก
- **Migration:** รัน `0123_add_poms_edit_request_target_ids.ts` ก่อนเปิด backend เปลี่ยน frontend จาก `proposedMeasurementPoints[0]` เป็น `targetMeasurementPoints[]` และรองรับหลายจุด/รหัส null/สถานะไม่ทราบ ใช้ detail API เมื่อเปิดดูหรือดำเนินการ และ `/form` เมื่อแก้ไข ประสาน release กับ frontend ก่อน deploy backend เพราะ client เดิมอ่าน snapshot ใน list; อย่าใช้ commit ของ `/form` เป็นหลักฐานว่า client รองรับ list summary แล้ว
- **Legacy:** ไม่เติม ID ที่ไม่มีหลักฐานย้อนหลัง คำขอเก่าอนุมานเฉพาะจุดที่มี snapshot ต่างกันและระบุ `SNAPSHOT_DIFF`; ถ้าระบุไม่ได้คืน `UNKNOWN` และ `[]` การอนุมานอาจไม่ครบจุดที่ส่งค่าเดิม
- **Unchanged:** URL/query, permission/data scope, status/filter/sort, `{ success, data, meta.total }`, detail/form และ request body ของ create/resubmission คงเดิม
- **Breaking change:** yes — ต้องย้าย client ก่อนใช้ response ใหม่ หลัง deploy ตรวจ production OpenAPI และ authenticated list/detail/form; ผลทดสอบใน repository ไม่ใช่หลักฐาน deploy

<a id="kwp-measurement-attachment-types"></a>

## 2026-09-17 — ตรวจชนิดเอกสารแนบ กวภ.02/04 ให้ตรงกับชุดเอกสาร

- **Affected canonical docs:** [เอกสารแนบ กวภ.02/04](./menus/kwp-forms/README.md#kwp-handoff-fields)
- **Impact:** POST/PATCH กวภ.02/04 รับ `measurementItems[].attachments[].attachmentType` เฉพาะ `SAMPLING_PHOTO` และ `LAB_REPORT` หลัง trim; ชนิดอื่นตอบ HTTP 400 `VALIDATION_ERROR` แทนการบันทึกไฟล์ที่ไม่ถูกนับในเพดานชนิดละ 5 ไฟล์และไม่ตรงช่องเอกสารของ frontend
- **Migration:** client ส่งชนิดตรงกับชุดเอกสาร ห้ามส่ง `GENERAL` ใน กวภ.02/04; ถ้ามีไฟล์เก่าที่บันทึกด้วยชนิดอื่น ให้ผู้ใช้เลือกชุดที่ถูกต้องและอัปโหลดใหม่ก่อนแก้ไขคำขอ เนื่องจากไม่อนุญาตเปลี่ยนชนิด metadata ของไฟล์เดิม ไม่มีการเปลี่ยนข้อมูลเดิมหรือ migration ฐานข้อมูล และ GET ยังอ่านไฟล์เดิมได้
- **Breaking change:** yes — การบันทึกชนิดไฟล์นอก contract ที่เคยผ่าน validation จะถูกปฏิเสธ; กวภ.01/03/05 และ upload API ใช้ชนิดไฟล์ตาม contract เดิม

<a id="kwp-handoff-20260917"></a>

## 2026-09-17 — ฟิลด์ กวภ. และการตรวจสิทธิ์ไฟล์กับพารามิเตอร์

- **Affected canonical docs:** [กวภ.01–05](./menus/kwp-forms/README.md#kwp-handoff-fields)
- **Impact:** เพิ่มไฟล์/ลิงก์ กวภ.01/03 รอบ/ปีและลิงก์ กวภ.02/04 การยกเลิกโดยผู้ประกอบการ และ API prefill พารามิเตอร์ที่เข้าข่ายตามสิทธิ์ กวภ. การสร้าง/แก้ไขตรวจพารามิเตอร์ที่เข้าข่ายทั้งหมดและสิทธิ์พื้นที่ ไฟล์ใหม่ต้องเป็นไฟล์อัปโหลดของบัญชีผู้ส่งและ metadata ตรงกับไฟล์จริง ชุดทั่วไปจำกัด 5 ไฟล์; ชุดภาพ/ผลห้องปฏิบัติการจำกัดชนิดละ 5 ไฟล์รวมทุกแถว
- **Migration:** รัน migration `0121_add_kwp_submission_attachments_and_report_period.ts` ก่อนเปิด backend เปลี่ยน frontend prefill เป็น `GET /kwp-form-reports/factories/:factoryId/measurement-points` และโหลดรายการพารามิเตอร์ใหม่ ส่ง metadata ที่ upload API คืนจริง ไฟล์ที่อัปโหลดค้างก่อนรุ่นนี้และยังไม่เคยผูกคำขอต้องอัปโหลดใหม่ ไฟล์เดิมที่ผูกคำขอแล้วเก็บต่อได้โดยไม่เปลี่ยน metadata; ไม่มีการเติมปีปัจจุบันย้อนหลัง
- **Breaking change:** yes — ปฏิเสธพารามิเตอร์นอกชุดที่เข้าข่าย จำนวนไฟล์เกินเพดานใหม่ และไฟล์ที่ไม่ได้อัปโหลดโดยบัญชีผู้ส่งหรือยังไม่เคยผูกคำขอที่แก้ไข หลัง deploy ต้องตรวจ runtime OpenAPI และทดสอบ flow กับ SQL Server

<a id="law-document-types"></a>

## 2026-09-14 — แยกประเภทประกาศในเมนูกฎหมาย

- **Affected canonical docs:** [กฎหมายที่เกี่ยวข้อง](./menus/laws/README.md#type)
- **Impact:** `POST /api/v1/laws` และ `PUT /api/v1/laws/:id` รับ 5 ประเภทตามตาราง canonical โดยเพิ่ม `MINISTRY_ANNOUNCEMENT` และ `DEPARTMENT_ANNOUNCEMENT` และเลิกรับ `RULE_AND_ANNOUNCEMENT` (ตอบ `400 VALIDATION_ERROR` พร้อม `error.details.type`); `GET` ยังอ่านประเภทเดิมและ label เดิมได้ ส่วน `MINISTERIAL_REGULATION` ใช้ label `กฎกระทรวงอุตสาหกรรม`
- **Migration:** frontend ใช้ตัวเลือกและลำดับตาม canonical ส่ง `type` ใหม่ผ่าน multipart เดิม เมื่อแก้รายการประเภทเก่าให้ผู้ใช้เลือกประเภทใหม่ก่อนบันทึก ไม่จับคู่สองประกาศอัตโนมัติ; ใช้ migration `0120_expand_law_document_types.ts` ก่อนเปิดใช้ backend และตรวจ runtime OpenAPI หลัง deploy ไม่มีการย้ายประเภทข้อมูลเดิม; rollback หยุดหากยังมีแถวประเภทใหม่รวมถึง soft-delete
- **Breaking change:** yes — client ที่ส่ง `RULE_AND_ANNOUNCEMENT` ต้องเปลี่ยนก่อนบันทึก

<a id="eligible-factory-registration-numbers"></a>

## 2026-09-14 — แก้เลขทะเบียนเมื่อเลือกโรงงานเข้าข่าย

- **Affected canonical docs:** [เลขทะเบียนโรงงานเข้าข่าย](./menus/eligible-factories/README.md#selection-registration-numbers)
- **Impact:** POST เก็บ `factoryId` เป็น `factoryRegistrationNoNew` และ `factoryRegistrationNo` เป็น `factoryRegistrationNoOld`; GET คืน `factoryId` จาก source identifier สำหรับแถว legacy ของ `diw.fac_import` ที่เลขเดิมเป็น null แทนเลขเดิมที่เคยคืนผิด ตรวจโรงงานซ้ำครอบคลุม source identifier ของแถว legacy
- **Migration:** client ส่ง payload เดิมตาม candidate โดยไม่สลับเลขใหม่/เก่า ไม่ส่ง DTO ของ POST เป็น create payload; reload รายการและ cache ที่ผูกกับ `factoryId` หลัง deploy ใช้ `id` เดิมสำหรับแถวเข้าข่าย ไม่เปลี่ยน IDs ของเอกสารหรือ snapshots ตามค่าที่แสดง ไม่มีการซ่อมข้อมูลในฐานอัตโนมัติ; ตรวจด้วย SQL audit และตรวจรายการอ้างอิงก่อนอนุมัติซ่อมข้อมูลจริง
- **Breaking change:** yes — ค่าของฟิลด์เลขทะเบียนที่เคยตอบผิดถูกแก้ แม้ชื่อ fields และรูปแบบ request ไม่เปลี่ยน

<a id="request-actions-factory-scope"></a>

## 2026-09-13 — ทุก action ของคำขอใช้สิทธิ์โรงงานแทนผู้สร้าง

- **Affected canonical docs:** [ตั้งค่าและยืนยันอุปกรณ์](./menus/connection-requests/device-configs.md), [ยกเลิกคำขอเชื่อมต่อ](./menus/connection-requests/operator-cancel-request.md), [ยกเลิกคำขอแก้ไขโรงงาน](./menus/master-data/factory-edit-requests.md)
- **Impact:** เอาเงื่อนไขผู้ทำรายการต้องตรงกับ `createdBy` ออกจากการสร้าง config ในคำขอ ยืนยัน/บันทึกการเชื่อมต่อ ยกเลิกคำขอ และแทนที่ config ปัจจุบันทั้ง path ปกติและ annual path; `cems_wpms_requests:edit` หรือ `factories:edit` และ scope/assignment ยังจำเป็นตาม endpoint ผู้มีสิทธิ์ทำแทนกันได้ ส่วนสถานะ/source/สิทธิ์อนุมัติไม่เปลี่ยน
- **Breaking change:** yes — ผู้สร้างที่ไม่มีสิทธิ์โรงงาน/พื้นที่แล้วไม่สามารถใช้สิทธิ์จาก `createdBy` ผ่าน action เหล่านี้ได้
- **Migration:** ตรวจ permission และ assignment ปัจจุบันของผู้ทำรายการ (`user_juristics` หรือ `user_factory_access` สำหรับ `OWN_FACTORY`) ไม่ต้องเปลี่ยน payload และไม่มี database migration; คง `createdBy` เดิม บันทึก actor ที่ทำจริงในประวัติ/updated_by

<a id="connection-request-collaborative-resubmit"></a>

## 2026-09-13 — แก้และส่งคำขอกลับตามสิทธิ์โรงงาน

- **Affected endpoints:** `PUT /api/v1/cems-wpms-requests/:id/form`, `GET /api/v1/cems-wpms-requests/:id/form`; [สัญญา API](./menus/connection-requests/request-payloads-and-validation.md#put-apiv1cems-wpms-requestsidform)
- **Impact:** PUT ใช้ `cems_wpms_requests:edit` ตาม data scope; `OWN_FACTORY` ต้องมี assignment ผ่าน `user_juristics` หรือ `user_factory_access` แม้เป็นผู้สร้างเดิม รองรับผู้ร่วมงานและคำขอที่เจ้าหน้าที่สร้าง เจ้าหน้าที่ต้องผ่าน edit scope/region; ไม่เปลี่ยนสิทธิ์ยกเลิก อนุมัติ หรือตั้งค่าอุปกรณ์
- **Breaking change:** yes — ผู้สร้างที่ไม่มี assignment แล้วแก้ไม่ได้ และ PUT ปฏิเสธการเปลี่ยน `factoryId`, `factoryRegistrationNo`, `systemType`; ฟอร์มเก่าหรือการบันทึกชนกันอาจตอบ `409 CONFLICT` พร้อม `reason=REQUEST_CHANGED`
- **Migration:** ตรวจ assignment ของบัญชีผู้แก้ (รวมผู้สร้างเดิม) และ edit scope ของเจ้าหน้าที่ โหลด GET form ล่าสุดและส่ง `expectedUpdatedAt` กลับ เมื่อได้ `409` ให้ตรวจข้อมูลล่าสุดก่อนส่งใหม่ Field นี้ optional เพื่อรองรับ client เดิม แต่ client ที่ไม่ส่งจะป้องกันฟอร์มเก่าข้ามรอบแก้ไขไม่ได้ ไม่มี database migration

<a id="parameter-form-live-parameters"></a>

## 2026-09-13 — ฟอร์มเพิ่มพารามิเตอร์ใช้รายการที่เชื่อมต่อจริงเหมือนฟอร์มโรงงาน

- **Affected endpoint:** `GET /api/v1/connected-measurement-points/:stationId/parameter-form` รวม annual path; [สัญญา API](./menus/connection-requests/README.md#add-parameter-prefill)
- **Impact:** `connectedParameters` และ `requestedParameters` อิง `parameters_json` ของ active connected point; `pendingParameters` เป็น `eligibleParameters - connectedParameters` เหมือน [ฟอร์มโรงงาน POMS](./menus/master-data/factory-edit-requests.md) รวมการเทียบ Unicode/ตัวพิมพ์/ช่องว่าง และไม่หัก `exemptedParameters` เพิ่มเติม รูปแบบ field และ permission คงเดิม
- **Old contract:** ใช้ active device channels คำนวณ connected/pending และตัดรายการยกเว้นออกจาก pending; requested อาจคง snapshot เก่า ทำให้จุดที่เชื่อมต่อแล้วแต่ยังไม่มี channel แสดงเป็นรอเชื่อมต่อ
- **Migration:** client อ่านรายการจาก prefill ที่คำนวณใหม่ได้โดยตรง; หากต้องการตรวจการตั้งค่า channel ให้ใช้ [device-configs](./menus/connection-requests/device-configs.md) แทนการอนุมานจาก connected/pending ไม่ต้อง migrate ฐานข้อมูล

<a id="operator-cancel-terminal-statuses"></a>

## 2026-09-13 — ปฏิเสธการยกเลิกคำขอเชื่อมต่อที่ยกเลิกแล้ว

- **Affected menu:** [ผู้ประกอบการยกเลิกคำขอเชื่อมต่อ](./menus/connection-requests/operator-cancel-request.md)
- **Impact:** `POST /api/v1/cems-wpms-requests/:id/cancel` ตอบ `409 CONFLICT` เมื่อคำขอเป็น `CANCELED` รวมกรณีคำสั่งยกเลิกซ้อนกัน; ไม่มีการเขียนข้อมูลหรือประวัติซ้ำ
- **Migration:** client ซ่อนหรือปิดปุ่มยกเลิกเมื่อ `CONNECTED`/`CANCELED` และ refresh รายละเอียดเมื่อได้ `409`; หยุด retry อัตโนมัติ การเรียกซ้ำหลัง network timeout อาจได้ `409` หากครั้งแรกสำเร็จแล้ว ให้ยืนยันสถานะด้วย GET รายละเอียด ไม่ต้อง migrate ฐานข้อมูล
- **Old contract:** คำขอที่ `CANCELED` แล้วตอบ `200 OK` ด้วยข้อมูลเดิม
- **New contract:** คำขอที่ `CONNECTED` หรือ `CANCELED` ตอบ `409 CONFLICT` พร้อม `error.details.currentStatus` และ `allowedStatuses`; อีก 5 สถานะก่อนสิ้นสุดยกเลิกได้ตามเดิม โดยคง permission, owner และ `OPERATOR_FORM`

## 2026-09-12 — คงข้อมูลโรงงานทุกสถานะในรายการผู้ประกอบการ

- **Affected canonical docs:** [หน้าขอเชื่อมต่อ](./menus/connection-requests/README.md#operator-factory-list-source), [จัดการสถานะ](./menus/master-data/status-management.md)
- **Impact:** `GET /api/v1/cems-wpms-requests/operator-factories` คืนแถวและรายละเอียดโรงงานทุกสถานะที่ผู้ใช้มีสิทธิ์เข้าถึง รวม `ซ่อน` และ `ยกเลิกการเชื่อมต่อ`. `status` ใช้เป็นป้ายกำกับเท่านั้น และ `meta.total` นับทุกแถวที่คืน. ข้อนี้แทนกฎกรองรายการของ release ก่อนหน้าในวันเดียวกัน.
- **Migration:** client โหลดรายการใหม่และแสดง `status` ตามค่าที่ได้รับ โดยไม่กรองแถวออกเพราะป้ายสถานะ. `eligible-factories` ของเจ้าหน้าที่ยังคงคืนข้อมูลทุกสถานะตามเดิม. การแก้ EIA ชื่อโครงการ ประเภทกิจการ และรหัสลำดับจาก release ก่อนหน้ายังคงอยู่; ไม่มี database migration/backfill และไม่เปลี่ยน permission.
- **Breaking change:** yes — รายการผู้ประกอบการคืนสถานะ `ซ่อน`/`ยกเลิกการเชื่อมต่อ` พร้อมข้อมูล แทนการตัดแถวออก

## 2026-09-12 — แก้สถานะและข้อมูลโรงงานในหน้าขอเชื่อมต่อ

- **Affected canonical docs:** [หน้าขอเชื่อมต่อ](./menus/connection-requests/README.md#operator-factory-list-source), [จัดการสถานะ](./menus/master-data/status-management.md)
- **Impact:** `GET /api/v1/cems-wpms-requests/operator-factories` กรองโรงงานที่สถานะปัจจุบันเป็น `ซ่อน`/`ยกเลิกการเชื่อมต่อ` ออก แทนการกำหนดเป็น `แสดง` ทุกแถว; `meta.total` นับหลังกรอง. โรงงานที่ยังไม่มีจุดตรวจวัดและโรงงานไม่เข้าข่ายยังแสดงตามสิทธิ์เดิม.
- **ข้อมูลประกอบ:** operator list ใช้ `businessActivity` เป็น `industryType` และคืนรหัสลำดับหลัก/ย่อยที่ไม่มีข้อมูลเป็น `null` แทน `ไม่ระบุ`. ทั้งสอง list คงรายละเอียด `eiaOther` เมื่อแหล่งข้อมูลมี field นี้; officer `eligible-factories` คงค่า EIA และชื่อโครงการที่บันทึกไว้ แทนการย่อเป็น `มี`/`ไม่มี` และส่งชื่อโครงการเป็น `null`.
- **Migration:** client โหลดรายการใหม่หลังแก้สถานะ ใช้ `meta.total` จาก response และไม่ถือว่า owner list เป็นรายชื่อโรงงานทั้งหมด. หน้าจัดการเจ้าหน้าที่ใช้ `eligible-factories` ซึ่งยังคืนแถวที่ซ่อน/ยกเลิกพร้อมสถานะจริง. แสดง `eia` ตามค่าที่ได้รับและรองรับ nullable industry codes; ไม่เปลี่ยน URL, request, permission หรือ error envelope และไม่ต้อง database migration/backfill.
- **Breaking change:** yes — การกรองรายการและค่าบาง field ที่ client เคยได้รับเปลี่ยนไปจากพฤติกรรมเดิมที่ผิดพลาด


## 2026-09-11 — สรุปสถานะจากพารามิเตอร์ขึ้นสู่จุดตรวจวัดและโรงงาน

- Breaking change: yes — visibility ของแม่เป็นผลสรุปจากลูก current/live และ PATCH visibility ที่แม่เปลี่ยนลูกทั้งหมด แทนการเก็บ visibility แม่เป็นตัวบังคับโดยรักษาค่าลูกเดิม
- Client impact: หลังบันทึกให้ใช้ response/GET ใหม่; ไม่ต้องส่งสถานะแม่เมื่อเปลี่ยนพารามิเตอร์เดียว การตั้งแสดงที่แม่เปิดลูกทั้งหมด หากต้องการเปิดเพียงบางรายการให้ PATCH เฉพาะลูก
- GET status-management, GET รายชื่อ/รายละเอียดโรงงาน และ shared current point reads ใช้กฎเดียวกัน ข้อมูลเก่าคำนวณใหม่ขณะอ่านโดยไม่ต้อง migration; ไม่เปลี่ยน revision จาก GET
- คง auth, scope, expectedRevision, transaction/audit และ connectionStatus แยกต่างหาก; ไม่มีการแก้ Frontend ในชุดนี้
- Canonical docs: [จัดการสถานะ](./menus/master-data/status-management.md), [รายการจุดตรวจวัดปัจจุบัน](./shared/connected-measurement-points/README.md)

## สถานะบริหาร POMS ในรายการ current

- Breaking change: status ของรายการจุดตรวจวัดที่เชื่อมต่อเปลี่ยนจาก label คำขอเป็น `แสดง` / `ซ่อน` / `ยกเลิกการเชื่อมต่อ`; statusCode ยังคงเดิม
- factory.status ใน status-management ขยาย enum เป็นสามค่า โดยยกเลิกการเชื่อมต่อมีลำดับก่อนซ่อน
- GET รายละเอียดโรงงานและจุดใน dashboard เพิ่ม effective status fields; รายการโรงงาน dashboard ขยาย enum สถานะเป็นสามค่า
- Client migration: ใช้ status/effective fields แสดงสถานะบริหาร ใช้ statusCode สำหรับขั้นตอนคำขอ และไม่ส่ง read-only fields กลับเป็น payload แก้ข้อมูล
- [สัญญาสถานะ](./menus/master-data/status-management.md), [รายการจุดตรวจวัด](./shared/connected-measurement-points/README.md)


ไฟล์นี้บันทึกเฉพาะการเปลี่ยน API ที่ทำให้ client ต้องแก้ตาม การเปลี่ยนทั่วไปและประวัติรายละเอียดดูจาก Git history

## 2026-09-11 — เปิดใช้ข้อมูลทั่วไปโรงงานร่วมกันใน canonical mode

- **Breaking change:** มี เมื่อเปิด `FACTORY_PROFILE_MODE=canonical`; ค่าเริ่มต้นยังเป็น `legacy` และข้อกำหนดใหม่เฉพาะ canonical ด้านล่างยังไม่บังคับใน legacy mode
- **Affected canonical docs:** [โรงงานที่เข้าข่าย](./menus/eligible-factories/README.md), [คำขอเชื่อมต่อ](./menus/connection-requests/README.md), [คำขอแก้ไขโรงงาน POMS](./menus/master-data/factory-edit-requests.md)
- **Impact:** ข้อมูลทั่วไปปัจจุบันของโรงงานเข้าข่ายและ POMS ใช้แหล่งหลักร่วมกัน โดยทะเบียนต้นทาง Fac60k ยังคง read-only. ฟอร์มที่ผูกเข้าข่ายและการเลือกฟอร์มเข้าเป็นโรงงานเข้าข่ายรับ `factory.eiaInfo` เฉพาะหกค่าที่รองรับหรือ `null`; free-text อื่นที่ไม่ว่างตอบ `400 BAD_REQUEST`. `null`/ค่าว่างล้าง EIA และรายละเอียดร่วมกัน ส่วนการไม่ส่งคงค่าปัจจุบัน. การ `PUT` ฟอร์มที่ผูกเข้าข่ายแล้วโดยไม่ส่งเลขทะเบียนใหม่ หรือส่ง `null`/ค่าว่าง ตอบ `409 CONFLICT` พร้อม `error.details.field = "factory.factoryRegistrationNoNew"`.
- **Impact on pending requests:** การเชื่อมต่อครั้งแรกที่มีข้อมูลทั่วไปขอเปลี่ยนต้องมี source revision ที่ backend เก็บไว้ตรงกับข้อมูลหลักปัจจุบัน; คำขอค้างที่ไม่มี revision หรือ revision เก่าตอบ `409 CONFLICT` พร้อม `error.details.reason = "FACTORY_PROFILE_CHANGED"`. การเชื่อมต่อเพิ่มเมื่อมี active point แล้วใช้ข้อมูลทั่วไปปัจจุบัน และไม่ย้อน snapshot ของคำขอเก่ามาเขียนทับ. คำขอแก้ข้อมูลทั่วไปจาก POMS ตรวจ revision หรือ baseline ของคำขอเก่าก่อนอนุมัติและอาจตอบ `409` เช่นกัน
- **Migration:** ทำ audit, แก้ความขัดแย้ง, backfill และตรวจ readiness ตาม [คู่มือเปิดใช้](../guides/factory-profile-consistency-rollout.md) ก่อนเปิด canonical. Client ของ linked form ต้องเลือก EIA จาก `มี`, `ไม่มี`, `มี IEE`, `มี EIA`, `มี EHIA`, `อื่นๆ` หรือ `null` และส่งเลขทะเบียนที่ไม่ว่างเมื่อบันทึก. เมื่อคำขอเชื่อมต่อครั้งแรกมี revision หายหรือเก่า ผู้พิจารณาใช้ `POST /api/v1/cems-wpms-requests/:id/status` ด้วย `action: "REQUEST_REVISION"` จาก `WAITING_CONNECTION` หรือ `CONNECTION_CONFIRMED` กลับ `WAITING_FACTORY_REVISION` ได้เฉพาะกรณีดังกล่าวที่ยังไม่มี active point จากนั้นให้เจ้าของคำขอเดิม reload และ resubmit เพื่อเก็บ revision ใหม่ โดย `OFFICER_DIRECT_API` ยังคงเป็นเจ้าหน้าที่ผู้สร้างเดิมที่ส่งแบบใหม่ ไม่โอนเจ้าของคำขอ; สิทธิ์และกฎ transition อื่นคงเดิม
- **Public contract:** ไม่เพิ่ม field revision หรือ profile ID ที่ client ต้องส่ง; IDs เดิมและ snapshot ประวัติคงเดิม. `eiaOther` ใน general response เป็น optional nullable field. เวลา `data.updatedAt` ของข้อมูลทั่วไปแยกจาก `data.measurementPoints[].updatedAt`; การแก้เฉพาะจุดตรวจวัดใน POMS ไม่เปลี่ยนข้อมูลทั่วไปหรือข้อมูลเข้าข่าย. แบบร่างที่ยังไม่ผูกโรงงานยังรองรับ EIA free-text ตามเดิม

## 2026-09-10 — ถอด reason ออกจากการบันทึกสถานะโรงงาน POMS

- **Affected canonical docs:** [จัดการสถานะ](./menus/master-data/status-management.md#patch-บันทึกทั้งหน้าต่าง)
- **Impact:** `PATCH /api/v1/poms-factories/:factoryId/status-management` ไม่รับ `reason` อีกต่อไป; ส่งฟิลด์นี้จะตอบ `400 VALIDATION_ERROR` ตาม strict request schema
- **Migration:** client เอาช่องกรอกเหตุผลและ `reason` ออกจาก payload โดยยังส่ง `expectedRevision` และสถานะที่ต้องการแก้ไข; ไม่ต้องเพิ่ม database migration สำหรับการเปลี่ยนนี้ เพราะ audit ใช้ข้อความเหตุการณ์จากระบบในคอลัมน์เดิม
- **Old contract:** ต้องส่ง `reason` ที่ไม่ว่าง
- **New contract:** ส่ง `expectedRevision` พร้อม `factory` และ/หรือ `measurementPoints` โดยไม่ส่ง `reason`; สิทธิ์, revision และ transaction audit คงเดิม

## 2026-09-09 — พารามิเตอร์ปัจจุบันหลังอนุมัติคำขอแก้ไขจุดตรวจวัด

- **Affected canonical docs:** [คำขอแก้ไขโรงงาน](./menus/master-data/factory-edit-requests.md#เปลี่ยนพารามิเตอร์หลังอนุมัติ), [ตั้งค่าอุปกรณ์](./menus/connection-requests/device-configs.md#พารามิเตอร์หลังอนุมัติคำขอแก้ไขจุดตรวจวัด)
- **Impact:** `details.requestedParameters` เปลี่ยนพารามิเตอร์ live เมื่ออนุมัติ ฟอร์มอุปกรณ์ปัจจุบันใช้รายการที่อนุมัติล่าสุดและอาจมี mapping ใหม่ที่ address ว่าง/`configId = null`; การบันทึก channel ที่ถูกถอดออกตอบ 400 หรือ 409 หากเกิดการแข่งขันระหว่างบันทึก
- **Migration:** client ต้องรองรับ mapping ที่ยังไม่ได้เลือกอุปกรณ์และให้กรอก Address ID จริงก่อนใช้งาน; ห้ามคัดลอกค่าจากพารามิเตอร์ที่ถูกถอดออก. `requestedParameters` ต้องเป็น string[] ไม่ซ้ำ ใช้ [] แทนรายการว่าง ไม่ส่ง null/ตัวเลือกพิเศษ. คำขอที่อนุมัติแล้วต้องตรวจด้วย maintenance dry-run ก่อนซ่อมข้อมูลย้อนหลังตามคู่มือ ไม่มีการแก้ย้อนหลังอัตโนมัติเมื่อ deploy

## 2026-09-05 — จำกัด BASIC_INFO ให้แก้ได้เฉพาะ 7 fields

- **Affected canonical docs:** [คำขอแก้ไขข้อมูลทั่วไปโรงงานจาก POMS](./menus/master-data/factory-edit-requests.md#shared-basic-info-fields)
- **Impact:** `POST /api/v1/poms-factories/:factoryId/edit-requests` และ `PUT /api/v1/poms-factories/edit-requests/:id/resubmission` สำหรับ `BASIC_INFO` รับเฉพาะ optional `formType` กับ `eia`, `projectName`, `eiaOther`, `factoryFrontPhotos`, `factoryLogo`, `latitude` และ `longitude`; `factoryName`, `address`, `factoryAddress`, `remarks`, `note` และ field นอก allowlist ตอบ `400 VALIDATION_ERROR` แม้ส่งค่าเดิมหรือ `null`. ต้องส่งอย่างน้อยหนึ่ง editable field; body ว่างหรือมีเพียง `formType` ถูกปฏิเสธ.
- **Migration:** client ต้องเปิดแก้เฉพาะ 7 fields และหยุดส่งชื่อโรงงาน ที่อยู่ และหมายเหตุ รวมถึงเมื่อ resubmit คำขอเก่า; สร้าง write payload จาก allowlist แทนการส่ง prefill response ทั้ง object. ชื่อ ที่อยู่ และ identity fields ยังคงอยู่ใน response เพื่อแสดงข้อมูลอ่านอย่างเดียว. ไม่มี database migration หรือ backfill.
- **Old contract:** `BASIC_INFO` บังคับ `factoryName`, รับ `address`/`factoryAddress` และ `remarks`/`note`; approval อาจเปลี่ยนชื่อและที่อยู่โรงงาน.
- **New contract:** omission คงค่าจาก current/live snapshot, `null` ล้าง nullable field ตามเงื่อนไขของแต่ละ field และ `factoryFrontPhotos: []` ล้างรูปทั้งหมด; กฎพิกัดเป็นคู่คงเดิม. รายละเอียด `eiaOther` ต้องส่งพร้อม `eia = "อื่นๆ"`; การเปลี่ยน `eia` เป็นค่าอื่นหรือ `null` จะล้างรายละเอียด แต่ `eiaOther: null` เพียงอย่างเดียวไม่เปลี่ยนค่าเดิม. `BASIC_INFO` ที่สร้างหรือ resubmit ใหม่คงชื่อ/ที่อยู่และมี `requestNote: null`; approval เขียนเฉพาะ allowed fields และไม่เขียนชื่อ/ที่อยู่แม้เป็นคำขอเก่าที่ค้างพิจารณา. `MEASUREMENT_POINTS` ยังรับ `remarks`/`note` ตามเดิม.

## 2026-09-05 — แยกเลขคำขอแก้ไขข้อมูล POMS เป็น base และ point

- **Affected canonical docs:** [เลขคำขอแก้ไขข้อมูล POMS](./menus/master-data/factory-edit-requests.md#request-number-contract)
- **Impact:** `requestNo` ของคำขอใหม่ใช้ `base-NNNNN/YYYY` สำหรับ `BASIC_INFO` และ `point-NNNNN/YYYY` สำหรับ `MEASUREMENT_POINTS` โดยลำดับ 5 หลักแยกตามประเภทและปี พ.ศ. ตาม `Asia/Bangkok`
- **Migration:** client ที่ตรวจหรือแยกเลขรูปแบบ `PFE-*` ต้องรองรับเลขใหม่เป็น opaque string และใช้ `id` อ้างอิงคำขอ; คำขอเก่ายังคงเลขเดิม รวมถึงเมื่อ resubmit/review/cancel ไม่มี database migration หรือ backfill
- **Old contract:** ทั้งสองแบบฟอร์มใช้ `PFE-YYYYMMDD-XXXXXXXX`
- **New contract:** เช่น `base-00001/2569` และ `point-00001/2569`; แยกลำดับรวมทุกโรงงานตามประเภทและปี ไม่ใช้เลขของคำขอปิด/ยกเลิก/soft delete ซ้ำ และตอบ `409 CONFLICT` หากลำดับของประเภทและปีนั้นครบ `99999`

## 2026-09-02 — ปรับรายการโรงงาน POMS ให้ใช้ shared operator-factory row shape

- **Affected canonical docs:** [ข้อมูลพื้นฐาน](./menus/master-data/README.md), [`GET /api/v1/poms-factories`](./menus/master-data/factory-edit-requests.md#get-apiv1poms-factories), [Operator factory list source](./menus/connection-requests/README.md#operator-factory-list-source)
- **Impact:** `GET /api/v1/poms-factories` เปลี่ยน field ของ `data[]` ให้ตรงกับ `GET /api/v1/cems-wpms-requests/operator-factories`. รายการยังเป็น connected-only และใช้ active `cems_wpms_connected_measurement_points` เป็น authoritative current/live source; active `eligible_factories` ใช้เฉพาะ metadata identity/type/location ของ connected row และไม่ hydrate payload จาก connection-request snapshots หรือ `factories`. สำหรับทุก POMS row ค่า `officerNotificationEmails = []`, `isEligible = true`, `eligibilityStatus = "เข้าข่าย"`, `eligibilityRequest = null`, `canRequestEligibility = false`, `requestStatusCode = "CONNECTED"` และ `status = "แสดง"`.
- **Migration:** client ต้องเปลี่ยน `eligibleFactoryId` เป็น `id`, `factoryRegistrationNo` เป็น `newRegistrationNo` (และอ่าน `oldRegistrationNo` แยกเมื่อจำเป็น), `factoryAddress` เป็น `address`, `provinceName` เป็น `province`, `measurementPointCount` เป็น `monitoringPointCount` และรองรับ `latitude`/`longitude` จาก number เป็น nullable string. Field list เดิมที่ไม่มีใน shared row ได้แก่ `industrialEstateName`, `eiaOther`, `factoryFrontPhotos`, `factoryLogo`, `systemTypes`, `pendingEditRequestCount` และ `updatedAt` ถูกนำออกจาก list response. หากต้องใช้ rich current/live profile และ fields เดิม ให้เรียก `GET /api/v1/poms-factories/:factoryId` ซึ่งยังคง `PomsFactoryDetail` shape เดิม; ไม่มี database migration.
- **Old contract:** list คืน `PomsFactorySummary` ที่มี field เฉพาะ POMS เช่น `eligibleFactoryId`, `factoryRegistrationNo`, `factoryAddress`, `systemTypes`, `measurementPointCount` และ `pendingEditRequestCount`; พิกัดเป็น number.
- **New contract:** list คืน `OperatorFactoryTableResponse` โดยแต่ละ row ใช้ `OperatorFactoryTableRow` ชุดเดียวกับหน้าขอเชื่อมต่อ แต่คัดเฉพาะ active POMS factories และสร้างค่าจาก current/live connected data กับ eligible metadata ที่ผูกกัน; detail endpoint ไม่เปลี่ยน.

## 2026-09-01 — เพิ่ม 2 แบบฟอร์มคำขอแก้ไขข้อมูลพื้นฐานจาก POMS และจำกัดผู้อนุมัติเป็น admin

- **Affected canonical docs:** [ข้อมูลพื้นฐาน](./menus/master-data/README.md), [คำขอแก้ไขข้อมูลพื้นฐานโรงงานจาก POMS](./menus/master-data/factory-edit-requests.md)
- **Impact:** `POST /api/v1/poms-factories/:factoryId/edit-requests` และ `PUT /api/v1/poms-factories/edit-requests/:id/resubmission` เปลี่ยนจากรับเฉพาะ payload แก้ข้อมูลพื้นฐาน เป็นรับได้ 2 แบบฟอร์มผ่าน `formType`: `BASIC_INFO` และ `MEASUREMENT_POINTS`; `GET /api/v1/poms-factories/edit-requests/:id` เพิ่ม `formType`, `currentMeasurementPoints`, `proposedMeasurementPoints`; คำขอเปิดค้างถูกจำกัดเป็นหนึ่งคำขอต่อ `eligibleFactoryId + formType`; `pendingEditRequestCount` นับคำขอเปิดของทั้งสองฟอร์ม; และ `POST /api/v1/poms-factories/edit-requests/:id/review` ตอบ `403 FORBIDDEN` สำหรับผู้ใช้ที่มี permission `factories:approve` แต่ไม่ได้เป็น `admin`.
- **Migration:** deploy [`0106_extend_poms_factory_edit_requests_for_measurement_points.ts`](../../../backend/src/db/migrations/0106_extend_poms_factory_edit_requests_for_measurement_points.ts) และ [`0107_enforce_admin_only_factory_approval.ts`](../../../backend/src/db/migrations/0107_enforce_admin_only_factory_approval.ts). Frontend ต้องส่ง `formType = "MEASUREMENT_POINTS"` สำหรับฟอร์มจุดตรวจวัด (`BASIC_INFO` ยังละ `formType` ได้เพื่อรองรับ client เดิม), ใช้ snapshot จาก `currentMeasurementPoints`/`proposedMeasurementPoints`, ส่งเฉพาะ field ที่แก้ได้จริง (`pointName`, `monitoringPointStatus`, `details`, `documentsAndImages`, `measurementInstruments`) และซ่อน action review สำหรับผู้ใช้ที่ไม่ใช่ admin. หาก client เคยถือว่ามีได้เพียงคำขอเปิดค้างหนึ่งรายการต่อโรงงาน ต้องเปลี่ยนเป็นหนึ่งรายการต่อแบบฟอร์ม.
- **Old contract:** แก้ไขได้เฉพาะข้อมูลพื้นฐาน, รายละเอียดคำขอไม่มี measurement-point snapshots, จำกัดคำขอเปิดค้างเพียงหนึ่งรายการต่อโรงงาน, และผู้มี `factories:approve` สามารถ review ได้โดยไม่ต้องเป็น admin.
- **New contract:** รองรับทั้ง `BASIC_INFO` และ `MEASUREMENT_POINTS`, รายละเอียดคำขอคืน snapshot ของจุดตรวจวัด, เปิดคำขอค้างได้แยกตาม `formType`, และ review ได้เฉพาะผู้ใช้ที่เป็น `admin` เท่านั้น.

## 2026-09-01 — คืนคำขอเพิ่มโรงงานทุกสถานะและแยก review ออกจากการเพิ่มโรงงานเข้าข่าย

- **Affected canonical docs:** [โรงงานที่เข้าข่าย](./menus/eligible-factories/README.md#คำขอเพิ่มโรงงาน), [TDD evidence ของคำขอเพิ่มโรงงาน](../evidence/eligible-factories/eligible-factory-requests.tdd.md)
- **Impact:** `GET /api/v1/eligible-factories/add-requests` รับเฉพาะ optional `search`, คืนทุกสถานะโดยไม่แบ่งหน้า และเหลือ `meta.total`; strict validator ปฏิเสธ query เดิม `status`, `page`, `perPage` ด้วย `400 VALIDATION_ERROR`. `POST /api/v1/eligible-factories/add-requests/:id/review` เปลี่ยนเฉพาะ request state กับ audit fields และไม่สร้าง ไม่ restore และไม่แก้ไข `eligible_factories`; `REJECT` ยังบังคับ `officerNote` และคำขอที่ `APPROVE` ใหม่คืน `eligibleFactoryId: null` ขณะที่ข้อมูลประวัติเดิมอาจยังคืน integer id.
- **Migration:** deploy [`0105_allow_status_only_eligible_factory_add_request_approval.ts`](../../../backend/src/db/migrations/0105_allow_status_only_eligible_factory_add_request_approval.ts) เพื่ออนุญาตสถานะ `APPROVED` โดยไม่มี `eligible_factory_id`. Frontend ต้องหยุดส่ง `status`, `page`, `perPage`, หยุดอ่าน `meta.page`/`meta.perPage`/`meta.totalPages`, ใช้ `data` ทั้งชุดและกรองสถานะฝั่ง client หากจำเป็น และอย่าถือว่า review แบบ `APPROVE` เพิ่มโรงงานเข้า `eligible_factories` แล้ว. หากมีคำขอ `APPROVED` ใหม่ที่ `eligible_factory_id = null` ต้องวางแผนข้อมูลก่อน rollback; `down` จะไม่สร้างหรือ link eligible row และ transaction จะ fail ขณะคืน constraint เดิมแทนการแก้ข้อมูลอัตโนมัติ.
- **Old contract:** GET default เป็น `PENDING_REVIEW`, รองรับ status filter กับ pagination และคืน pagination meta; review แบบ `APPROVE` สร้างหรือ restore `eligible_factories`, link `eligibleFactoryId` และเปลี่ยนสถานะใน transaction เดียว.
- **New contract:** GET คืน `PENDING_REVIEW`, `APPROVED`, `REJECTED` ที่อยู่ใน scope ทั้งหมดพร้อม optional `search` และ `meta.total` เท่านั้น; review แบบ `APPROVE`/`REJECT` เปลี่ยนสถานะและบันทึก `reviewedBy`, `reviewedAt`, `reviewNote` เท่านั้นโดยไม่เขียน `eligible_factories`.

## 2026-08-29 — ตัด estate qualifiers ออกจาก Permission Management matrix

- **Affected canonical docs:** [สิทธิ์การใช้งาน](./menus/permissions/README.md), [User management API](./menus/permissions/user-management-api.md)
- **Impact:** scoped modules ใน `GET /api/v1/users/:id` ไม่คืน `estateCode` หรือ `estate` ภายใน grouped `permissions` และ grouped `permissions` ของ `POST /users/local-accounts` กับ `PATCH /users/:id` ปฏิเสธสอง field นี้ด้วย `400 VALIDATION_ERROR`.
- **Migration:** frontend ส่งและอ่านเฉพาะ `data`, `region`, `province` ตาม handoff. เมื่อ `data=IN_ESTATE` backend ใช้ estate assignment ระดับ user profile ภายใน; raw permission override API และ profile assignment ไม่เปลี่ยน.
- **Old contract:** scoped permission group รองรับ optional `estateCode`/`estate` compatibility fields.
- **New contract:** scoped permission group มี location fields เพียง `data`, `region`, `province`.

## 2026-08-29 — แยก Permission Management matrix ออกจาก internal RBAC actions

- **Affected canonical docs:** [สิทธิ์การใช้งาน](./menus/permissions/README.md), [User management API](./menus/permissions/user-management-api.md)
- **Impact:** `GET /api/v1/users/:id` คืน editable permission matrix แบบเต็มและไม่คืน internal actions เช่น `connection.direct_connect`, `notifications.view_status`, `permissions.manage`, `api_documentation.*`; binary modules `permissions`, `helpdesk`, `feedback`, `laws`, `faq`, `chat` ไม่มี `data`, `region`, `province`. Grouped `permissions` ของ `POST /users/local-accounts` และ `PATCH /users/:id` ปฏิเสธ module/action/field นอก editable matrix.
- **Migration:** frontend หน้า Permission Management ต้องส่งเฉพาะ [editable contract](./menus/permissions/README.md#permission-management-editable-contract), ใช้ boolean action สำหรับ binary modules และหยุดส่ง `data` ของ module เหล่านั้น. Runtime auth response, raw `PUT /users/:id/permissions`, route guards และ raw RBAC codes ไม่เปลี่ยน. API/IdP edit ส่ง provider-owned display values เดิมกลับมาได้โดย backend จะไม่เขียนทับ.
- **Old contract:** grouped user-management payload รับ module/action แบบเปิดกว้าง, binary modules ใช้ `data=ALL/null`, response อาจมีเฉพาะ action ที่เป็น true และรวม internal actions ที่หน้าแก้ไขไม่แสดง; grouped PATCH แทนที่ override ทุก code.
- **New contract:** grouped user-management payload ใช้ allowlist เดียวกับ Permission Management UI, response มีทุก editable action เป็น boolean, binary modules ไม่มี location fields และ grouped PATCH รักษา hidden/internal overrides ที่ยังใช้ได้กับ role ใหม่.

## 2026-08-28 — แยกสิทธิ์อนุมัติโรงงานที่เข้าข่ายออกจากสิทธิ์แก้ไข

- **Affected canonical docs:** [สิทธิ์การใช้งาน](./menus/permissions/README.md), [โรงงานที่เข้าข่าย](./menus/eligible-factories/README.md)
- **Impact:** `POST /api/v1/monitoring-point-forms/:id/select-eligible` เปลี่ยน route guard จาก `eligible_factories:edit` เป็น `eligible_factories:approve`; grouped permissions เพิ่ม `eligible_factories.approve`. Endpoint เพิ่ม/ลบ eligible factory ยังคงใช้ `eligible_factories:edit`.
- **Migration:** deploy `0103_add_erc_office_permissions`; ให้ role ที่ต้องเลือกฟอร์มเป็นโรงงานเข้าข่ายมี raw permission `eligible_factories:approve` และให้ client ตรวจ checkbox `permissions.eligible_factories.approve` แยกจาก `edit`.
- **Old contract:** ผู้มี `eligible_factories:edit` สามารถเรียก select-eligible ได้โดยไม่มี approve action แยก.
- **New contract:** select-eligible ต้องมี `eligible_factories:approve`; `edit` เพียงอย่างเดียวตอบ `403 FORBIDDEN`.

## 2026-08-27 — เปลี่ยน prefix เลขรายงาน BOD/COD จาก Error เป็น E

- **Affected canonical docs:** [รายงานค่าความคลาดเคลื่อน BOD/COD Online](./menus/bod-cod-deviation-reports/README.md#เลขที่รายงาน-reportno)
- **Impact:** `reportNo` ของรายงาน regional ทั้งรายการใหม่และข้อมูลเดิมเปลี่ยน prefix จาก `Error-` เป็น `E-`; ฟิลด์, running, รหัสภาค, ลำดับ และปีรายงานไม่เปลี่ยน
- **Migration:** deploy `0102_change_bod_cod_report_number_prefix_to_e`; migration ตรวจเลขปลายทางซ้ำก่อนแปลงข้อมูล `bod_cod_deviation_reports.report_no` ที่มี numbering snapshot และเปลี่ยน check constraint เพื่อกัน backend รุ่นเก่าสร้าง `Error-...` ระหว่าง rollout. Client ต้องถือ `reportNo` เป็น opaque string และ refresh cache/reference ที่เก็บเลขเดิม
- **Old contract:** เลข regional ใช้ `Error-RR-NNNN/YYYY` เช่น `Error-02-0001/2569`
- **New contract:** เลข regional ใช้ `E-RR-NNNN/YYYY` เช่น `E-02-0001/2569`; เลข legacy `BODCOD-YYYY-NNNN` ยังคงอ่านได้และไม่ถูก rewrite

## 2026-08-20 — เปลี่ยน prefix รหัสจุดตรวจวัด WPMS จาก W เป็น P

- **Affected canonical docs:** [เมนูขอเชื่อมต่อ](./menus/connection-requests/README.md), [Request payloads and validation](./menus/connection-requests/request-payloads-and-validation.md)
- **Impact:** รหัสจุดตรวจวัด WPMS ที่ออกใหม่แบบ `AUTO` และรหัส `MANUAL_LEGACY` เปลี่ยน prefix จาก `W` เป็น `P`; CEMS ยังคงใช้ `S` และรหัส `W...` ที่ออกไปแล้วไม่ถูก rewrite
- **Migration:** deploy `0098_change_wpms_point_code_prefix_to_p`; client และ integration ที่ตรวจรูปแบบรหัสต้องรองรับ `P2001`–`P9999` สำหรับรหัสใหม่ และยังต้องถือรหัส `W...` เดิมเป็น opaque identifier ที่ใช้งานได้
- **Old contract:** WPMS แบบ `AUTO` ใช้ `W2001`–`W9999` และ `MANUAL_LEGACY` ใช้ `W0001`–`W1999`
- **New contract:** WPMS แบบ `AUTO` ใช้ `P2001`–`P9999` และ `MANUAL_LEGACY` ใช้ `P0001`–`P1999`; CEMS คง `S2001`–`S9999` และ `S0001`–`S1999`

## 2026-08-19 — ลบรายละเอียดคำขอเชื่อมต่อล่าสุดออกจากรายการโรงงานหน้าแรก

- **Affected menu:** [หน้าหลัก](./menus/home/README.md#get-apiv1operator-factories)
- **Impact:** `GET /api/v1/operator-factories` ไม่คืน `data[].latestConnectionRequest` อีกต่อไป; `pomsMembershipStatus`, `pomsMembershipStatusLabel` และ `meta.summary.connectionInProgress` ยังมีรูปแบบและความหมายเดิม.
- **Migration:** frontend ต้องหยุดอ่านรายละเอียดคำขอจาก factory row, ใช้ `pomsMembershipStatus` เพื่อแสดงว่าโรงงานอยู่ใน POMS หรือไม่ และใช้ `meta.summary.connectionInProgress` เฉพาะยอดรวมกรณีต้องแสดงตัวนับ.
- **Old contract:** ทุก factory row มี `latestConnectionRequest` เป็น object ของคำขอ `NEW_CONNECTION` ล่าสุดหรือ `null`.
- **New contract:** factory row ไม่มี `latestConnectionRequest`; backend ยังคำนวณคำขอล่าสุดภายในเพื่อแบ่งยอด `connectionInProgress` กับ `notConnected` เท่านั้น.

## 2026-08-16 — เปลี่ยน prefix เลขที่คำขอ WPMS จาก WEMS เป็น WPMS

- **Affected menu:** [ขอเชื่อมต่อ](./menus/connection-requests/README.md#request-number-contract)
- **Impact:** `requestNo` ของคำขอ `systemType = WPMS` ทั้งคำขอใหม่และข้อมูลเดิมเปลี่ยน prefix จาก `WEMS-` เป็น `WPMS-`; รหัสจุดตรวจวัด `measurementPoints[].pointCode` และ `stationId` ไม่เปลี่ยน.
- **Migration:** deploy `0094_backfill_wpms_request_number_prefix`; migration แปลงเฉพาะ `cems_wpms_connection_requests.request_no` รูปแบบ `WEMS-NNNN/YYYY` ของแถว WPMS และหยุดก่อนแก้ข้อมูลหากเลข `WPMS-...` ปลายทางซ้ำ. Migration เพิ่ม check constraint เพื่อไม่ให้ backend รุ่นเก่าสร้างเลข annual `WEMS-...` แทรกหลัง backfill ระหว่างสลับเวอร์ชัน และตัวจัดสรรลำดับรุ่นใหม่นับทั้ง prefix เก่าและใหม่เพื่อไม่ให้สร้างเลขซ้ำ. Client ต้องถือ `requestNo` เป็น opaque string และ refresh cache/reference ที่เก็บเลขคำขอเดิม.
- **Old contract:** คำขอ WPMS ใช้ `WEMS-NNNN/YYYY` เช่น `WEMS-0001/2569`.
- **New contract:** คำขอ WPMS ใช้ `WPMS-NNNN/YYYY` เช่น `WPMS-0001/2569`; CEMS ยังคงใช้ `CEMS-NNNN/YYYY`.

## 2026-08-11 — CSV export เพิ่มเลขทะเบียนโรงงาน

- **Affected API:** [Measurement CSV export](./shared/connected-measurement-points/README.md#get-apiv1connected-measurement-pointsstationidmeasurement-exportcsv)
- **Impact:** `GET /api/v1/connected-measurement-points/:stationId/measurement-export.csv` เพิ่มคอลัมน์ `factory_registration_number` ต่อจาก `factory_name` ทำให้ตำแหน่ง `meas_code` และคอลัมน์พารามิเตอร์ทั้งหมดเลื่อนไปหนึ่งตำแหน่ง
- **Migration:** client ที่อ่าน CSV ด้วย index ต้องเพิ่มคอลัมน์ที่ตำแหน่ง 3; client ที่อ่านด้วยชื่อ header ให้ใช้ `factory_registration_number` ซึ่งตั้งใจไม่ใช้ชื่อ DB `factory_registration_no`
- **Old contract:** identity columns คือ `date_time`, `factory_name`, `meas_code`
- **New contract:** identity columns คือ `date_time`, `factory_name`, `factory_registration_number`, `meas_code`; ทุก data row มีเลขทะเบียนโรงงานจาก connected request

## 2026-08-11 — บังคับหนึ่งบทบาทและจำกัดข้อมูลด้วยพื้นที่ประจำตัว

- **Affected menus:** [สิทธิ์การใช้งาน](./menus/permissions/README.md), [โรงงานที่เข้าข่าย](./menus/eligible-factories/README.md), [ขอเชื่อมต่อ](./menus/connection-requests/README.md), [แจ้งแบบ กวภ. 01 - กวภ. 05](./menus/kwp-forms/README.md) และ [รายงานค่าความคลาดเคลื่อน BOD/COD Online](./menus/bod-cod-deviation-reports/README.md)
- **Impact:** บัญชีเจ้าหน้าที่หรือ Admin ที่มี role มากกว่าหนึ่งรายการจะเข้าใช้งานไม่ได้จนกว่าจะแก้ให้เหลือหนึ่ง role; endpoint ที่อ่านหรือแก้ข้อมูลโรงงานจะจำกัดผลลัพธ์ด้วยทั้ง scope ของ permission และพื้นที่ประจำตัว และจะไม่ fallback ไปยังข้อมูลที่ผู้ใช้สร้างหรือโรงงานของตนเมื่อข้อมูลพื้นที่หายหรือขัดกัน. เจ้าหน้าที่ กนอ. ที่ผูกหนึ่งนิคมเห็นโรงงานทั้งหมดในนิคมนั้น.
- **Migration:** deploy migration `0089_expand_auth_rbac_permission_scopes`; ตรวจและลด `user_roles` ของบัญชีเจ้าหน้าที่/Admin ให้เหลือหนึ่ง role; กำหนด region, province หรือ estate ให้ตรงกับ role ก่อนให้ผู้ใช้ login ใหม่. Frontend ต้องใช้ permission/action ที่ API ส่งกลับและรองรับผลลัพธ์ว่างหรือ `403` เมื่อไม่มีพื้นที่ที่ถูกต้อง.
- **Old contract:** บัญชีหนึ่งบัญชีอาจมีหลาย role, บาง endpoint ใช้ scope จาก permission โดยไม่ตัดกับพื้นที่ประจำตัว และบาง flow fallback ไปยัง factory ownership หรือ creator เมื่อ qualifier ของพื้นที่ไม่มีค่า.
- **New contract:** บัญชีเจ้าหน้าที่/Admin มีหนึ่ง system role; effective access เท่ากับ permission scope ตัดกับพื้นที่ประจำตัว และต้อง fail closed เมื่อ assignment หายหรือขัดกัน. Role แบบจังหวัดผูกหนึ่งจังหวัด, กนอ. ผูกหนึ่งนิคม, เจ้าหน้าที่ 5 ศูนย์/ผอ.ศูนย์ผูกหนึ่งภาค และ กฝม./ผอ.กฝม. ใช้ภาคกลาง.

## 2026-08-10 — Dashboard ใช้ค่ารายชั่วโมงที่คำนวณเสร็จแล้ว

- **Affected menu:** [หน้าหลัก](./menus/home/README.md#get-apiv1operator-factory-dashboard)
- **Impact:** `GET /api/v1/operator-factory-dashboard` และ `GET /api/v1/public/factory-map-points` เปลี่ยน `measurementPoints[].data` จาก timestamp ล่าสุดในตาราง `60m` เป็น timestamp ล่าสุดที่ไม่เกินชั่วโมงก่อนหน้าตาม `Asia/Bangkok`; `hasLatestHourlyMeasurement` เป็น `true` เมื่อทุก active point มีข้อมูลตรงกับชั่วโมงก่อนหน้า.
- **Migration:** Frontend ใช้ `measurementPoints[].data` และ `hasLatestHourlyMeasurement` ได้ตามเดิม แต่ต้องคาดหวังว่าเมื่อเรียกเวลา `21:00-21:59` จะแสดงรอบ `20:00` เพราะรอบ `21:00` ยังถือว่าคำนวณไม่เสร็จ; ช่วง `00:00-00:59` จะแสดงรอบ `23:00` ของวันก่อนหน้า.
- **Old contract:** API เลือก timestamp ล่าสุดโดยไม่จำกัด cutoff และตรวจ flag เทียบกับชั่วโมงปัจจุบัน ทำให้ข้อมูลของรอบที่ยังคำนวณไม่เสร็จอาจถูกแสดง.
- **New contract:** API เลือก timestamp ล่าสุดไม่เกินปลายชั่วโมงก่อนหน้า และตรวจ flag เทียบกับวันและชั่วโมงเดียวกันของรอบที่คำนวณเสร็จแล้วล่าสุด.

## 2026-08-10 — ลบฟอร์มข้อมูลจุดตรวจวัดพร้อมโรงงานที่ถูกถอดออกจากเข้าข่าย

- **Affected menu:** [โรงงานที่เข้าข่าย](./menus/eligible-factories/README.md#การถอดโรงงานออกจากเข้าข่าย)
- **Impact:** เมื่อ `DELETE /api/v1/eligible-factories/:id` สำเร็จด้วย `204 No Content`, linked monitoring-point form และ active monitoring points ของฟอร์มนั้นจะถูก soft-delete ไปพร้อมกับ eligible row; client จะใช้ form id เดิมต่อไม่ได้ แต่สามารถสร้างฟอร์มใหม่ของโรงงานเดิมด้วย `POST /api/v1/monitoring-point-forms` โดยไม่พบ duplicate conflict จากฟอร์มเดิม. เมื่อ deploy migration ฟอร์มตกค้างที่ผูกกับ eligible row ซึ่งถูกลบก่อนการเปลี่ยนนี้อาจถูก cleanup ด้วย แม้ไม่มี DELETE ใหม่.
- **Migration:** หลัง DELETE สำเร็จ ให้ล้าง form id และข้อมูลจุดตรวจวัดเดิมออกจาก client state; หากเลือกโรงงานกลับเป็นโรงงานเข้าข่ายอีกครั้ง ให้สร้างฟอร์มใหม่ด้วย `POST` แทนการแก้ form id เดิม. Deploy `0088_soft_delete_forms_for_removed_eligible_factories` เพื่อ soft-delete active orphaned forms/points ที่มีเฉพาะลิงก์จาก deleted eligible rows; migration จะข้ามฟอร์มที่มี active eligible link หรือ active POMS connected point และมี intentionally irreversible `down` ซึ่งไม่ restore ข้อมูลที่ cleanup แล้ว. Client ควร reload ข้อมูลหลัง deploy และยังต้องรองรับ `409 Conflict` ซึ่งไม่ลบ eligible row, form หรือ point ใด ๆ.
- **Old contract:** DELETE soft-delete เฉพาะ `eligible_factories`; linked `factory_monitoring_point_forms` และ `factory_monitoring_points` ยังคง active ทำให้การสร้างฟอร์มใหม่ของโรงงานเดิมอาจตอบ duplicate `409 Conflict`, และข้อมูล orphan ที่เกิดก่อน deploy ยังคงตกค้าง.
- **New contract:** DELETE ทำงานแบบ atomic; เมื่อไม่มี active connected point บน eligible row ปัจจุบันหรือ eligible row เดิมที่อ้าง form เดียวกัน และมี `monitoring_point_form_id` ระบบ soft-delete active points ของฟอร์ม, linked form และ eligible row ใน transaction เดียว. หากไม่มี linked form จะลบเฉพาะ eligible row; หากมี active connected point ตามเงื่อนไขดังกล่าวจะตอบ `409 Conflict` และไม่ลบข้อมูลใด ๆ. Migration `0088` ใช้ safety rules เดียวกันกับ orphan เดิม พร้อม skip ข้อมูลที่ยังมี active eligible link หรือ active connected point.

## 2026-08-10 — แยก citizen/operator persona สำหรับบัญชี i-Industry เดียวกัน

- **Affected API:** [Authentication](./shared/authentication/README.md)
- **Impact:** `POST /api/v1/auth/login` ใช้ credential i-Industry ชุดเดียวกันกับ `userType: "citizen"` หรือ `"operator"`; response และ JWT ใช้ role/permission ของ persona ที่เลือก. Operator request ที่ DIW ส่ง `juristics: []` เปลี่ยนเป็น `200 OK` citizen fallback แทน operator session หรือ `401`. `GET /api/v1/auth/me` รักษา persona จาก signed token แม้ stored user row เดียวกันรองรับทั้งสอง persona. Production access token ถูกจำกัดอายุสูงสุด `15` นาทีและ legacy token ที่ออกเกิน `15` นาทีแล้วจะถูกปฏิเสธหลัง deploy.
- **Migration:** frontend ต้องอ่าน effective `user.userType` และ `user.roleCodes` จาก response หลัง login ทุกครั้ง; เมื่อขอ operator แต่ได้ `userType: "citizen"` ให้พาเข้าหน้า/เมนูประชาชน และห้ามอนุมาน persona จากประเภทที่ผู้ใช้กดก่อนส่ง request. Operator UI ต้องรองรับ `ownedFactoryIds: []` เมื่อมีนิติบุคคลแต่ไม่มี factory ใน payload. เมื่อ API คืน `401` เพราะ access token หมดอายุ ให้ล้าง session และพากลับหน้า login; ผู้ใช้ที่ถือ legacy token อาจต้อง login ใหม่ทันทีหลัง deploy.
- **Old contract:** external citizen path ใช้ i-Industry account เดียวกับ operator ไม่ได้; operator request ได้ operator persona ตาม request และ `/auth/me` rebuild persona จาก stored `users.user_type`.
- **New contract:** citizen request ได้ `public_user`; operator request ได้ `factory_operator` เมื่อ `juristics.length > 0`; operator request ที่ไม่มีนิติบุคคลได้ `public_user` fallback. Persona permission ไม่รวม role อื่น, ยังเคารพ per-user deny/การจำกัด scope และ citizen/operator token ของ account เดียวกันทำงานพร้อมกันได้.

## 2026-08-10 — จำกัดรายการโรงงานทั้งหมดไว้เฉพาะหน้าขอเชื่อมต่อ

- **Affected menus:** [หน้าหลัก](./menus/home/README.md) และ [ขอเชื่อมต่อ](./menus/connection-requests/README.md)
- **Impact:** `GET /api/v1/operator-factory-dashboard` กลับมาคืนเฉพาะโรงงาน current/live ที่มี active `cems_wpms_connected_measurement_points` สำหรับทุก scope รวม `OWN_FACTORY`; `GET /api/v1/cems-wpms-requests/operator-factories` ยังคืนทุกโรงงานที่ owner เข้าถึงได้ พร้อมแถวข้อมูลขั้นต่ำสำหรับโรงงานไม่เข้าข่าย.
- **Migration:** หน้าแรกต้องใช้ `/api/v1/operator-factory-dashboard` และไม่คาดหวัง factory master ที่ยังไม่เชื่อมต่อ; หน้าขอเชื่อมต่อใช้ `/api/v1/cems-wpms-requests/operator-factories` เมื่อต้องแสดงโรงงานของ owner ครบทั้งหมดและแยก action ด้วย `isEligible`/`eligibilityStatus`.
- **Old contract ชั่วคราว:** `/api/v1/operator-factory-dashboard` scope `OWN_FACTORY` ถูกขยายให้คืน active factory master ทุกแห่งของ owner รวมโรงงานไม่เข้าข่ายหรือยังไม่มี connected point.
- **New contract:** dashboard เป็น connected/current-live only ทุก scope และทุก row มี `isEligible: true` กับ `eligibilityStatus: "เข้าข่าย"`; การคืน noneligible minimal row จำกัดอยู่ที่ endpoint หน้าขอเชื่อมต่อเท่านั้น.

## 2026-08-10 — คืนโรงงานทั้งหมดของ owner ในหน้าขอเชื่อมต่อ พร้อมแถวข้อมูลขั้นต่ำสำหรับโรงงานไม่เข้าข่าย

- **Affected menu:** [ขอเชื่อมต่อ](./menus/connection-requests/README.md)
- **Impact:** `GET /api/v1/cems-wpms-requests/operator-factories` คืนทุก active factory ที่ owner เข้าถึงได้ ไม่ตัดโรงงานที่ไม่มี active `eligible_factories`; โรงงานไม่เข้าข่ายส่ง `factoryId`, `factoryName`, `isEligible: false`, `eligibilityStatus: "ไม่เข้าข่าย"` และค่าโครงสร้างที่ปลอดภัย ส่วน descriptive fields เป็น `null`.
- **Migration:** frontend หน้าขอเชื่อมต่อต้องใช้ `isEligible`/`eligibilityStatus` แยก action เข้าข่ายกับไม่เข้าข่าย, รองรับ descriptive fields เป็น `null`, ใช้ `factoryId` เป็นเลขที่โรงงาน และรองรับ array ว่างกับ count `0`.
- **Old contract:** endpoint รายชื่อโรงงานหน้าขอเชื่อมต่ออาจตัดโรงงานไม่เข้าข่ายออก จึงเห็นเพียง 2 โรงงานที่จับคู่ active `eligible_factories` ในกรณีตัวอย่าง 7 โรงงาน.
- **New contract:** owner เห็นครบ 7 โรงงานในหน้าขอเชื่อมต่อ; 2 โรงงานเข้าข่ายได้รายละเอียดและข้อมูล current/live ตามเดิม ส่วน 5 โรงงานไม่เข้าข่ายได้แถวข้อมูลขั้นต่ำโดยไม่ผูก request หรือจุดตรวจวัดเข้ากับ response.

## 2026-08-09 — Calendar Status ใช้สรุปและรายละเอียดทั้งปีแบบหนึ่งแถวต่อวัน

- **Affected API:** [Calendar Status และ Calendar Status details](./shared/connected-measurement-points/README.md#get-apiv1connected-measurement-pointsstationidcalendar-status)
- **Impact:** `calendar-status.data.monthlySummary[].exceededDays` และ `lowDataDays` เปลี่ยนจากจำนวนของเดือนเป็นจำนวนของทั้งปีที่ระบุใน `month`; endpoint `/calendar-status/details` เปลี่ยน query จาก `month=YYYY-MM` เป็น `year=YYYY` และเปลี่ยน response จาก `data.days[]` แบบหลายเหตุการณ์ต่อวันเป็น `data.rows[]` สูงสุดหนึ่งแถวต่อวัน
- **Migration:** เมื่อผู้ใช้คลิก counter ให้ frontend ส่งปีจาก `calendar.year` เป็น `year`, ใช้ `data.rows` โดยตรง, แสดง `date`/`displayTime`/`value` สำหรับ `summaryType=exceeded` และแสดง `date`/`dataCompletenessPercent` สำหรับ `summaryType=lowData`; อย่าอ่าน `time` ใน low-data row และไม่ต้องส่ง pagination params
- **Old contract:** counters นับเฉพาะเดือน; details รับ `month`, คืน `data.metadata.month`, `meta.month`, `data.days[].exceededOccurrences[]`, `missingTimes`, `lowDataCauses`, `totalExceededOccurrences` และ `totalMissingHours`
- **New contract:** counters นับทั้งปีโดย `calendar.days` ยังเป็นเดือนที่ขอและ `todayDataCompletenessPercent` ยังคงใช้ daily summary ล่าสุดของเดือนที่ขอ; details รับ `year`, คืน `data.metadata.year`, `meta.year`, `summary.affectedDays` และ `data.rows[]` เรียงวันที่ โดย `exceeded` เลือกค่าแรกที่เกินตามเวลาและ `lowData` ไม่มี field เวลา

## 2026-08-09 — CSV export รวม operational status ไว้ในคอลัมน์พารามิเตอร์

- **Affected API:** [Measurement CSV export](./shared/connected-measurement-points/README.md#get-apiv1connected-measurement-pointsstationidmeasurement-exportcsv)
- **Impact:** `GET /api/v1/connected-measurement-points/:stationId/measurement-export.csv` ตัดคอลัมน์ `<Parameter> Status` ทุกคอลัมน์ออก และ parameter cell เปลี่ยนเป็น mixed value ระหว่าง decimal string กับ operational-status string
- **Migration:** frontend หรือผู้ใช้งานไฟล์ต้องอ่านหนึ่งคอลัมน์ต่อพารามิเตอร์; เมื่อ cell เป็นตัวเลขหมายถึงสถานะปกติ และเมื่อเป็นข้อความให้แสดงเป็น operational status โดยตรง เช่น `Calibration`, `NoData` หรือ `No Discharge`
- **Old contract:** แต่ละพารามิเตอร์มีสองคอลัมน์ `<Parameter>` และ `<Parameter> Status`; สถานะปกติส่ง `value,Normal`, `NoData` เป็นช่องว่าง และ `No Discharge` ถูก map เป็น `Etc.`
- **New contract:** แต่ละพารามิเตอร์มีหนึ่งคอลัมน์; `Normal`, `Ok`, StatusCode `1` หรือสถานะว่างพร้อม numeric value ส่งตัวเลขสองตำแหน่ง ส่วนสถานะอื่นส่งชื่อ operational status แทนตัวเลข; completeness ต่ำกว่า 80% ยังคงเป็นช่องว่าง

## 2026-08-06 — เปลี่ยนข้อกฎหมายยกเว้นพารามิเตอร์จาก array เป็นค่าเดียว

- **Affected menu:** [ขอเชื่อมต่อ](./menus/connection-requests/README.md)
- **Impact:** `POST /api/v1/cems-wpms-requests/measurement-points`, `POST /api/v1/cems-wpms-requests/direct-connections` และ `PUT /api/v1/cems-wpms-requests/:id/form` รับข้อกฎหมายยกเว้นเป็นค่าเดียว; legacy single-item array ยังรับได้ชั่วคราวและ normalize เป็น string แต่ array หลายค่าถูกปฏิเสธด้วย `400 VALIDATION_ERROR`
- **Migration:** เปลี่ยน form state เป็น single selection และส่ง `null` หรือ string ค่าเดียวใน `ไม่มี`, `4(1)`, `4(2)`, `11(3)`, `อื่นๆ` โดยไม่พึ่ง compatibility ของ single-item array; เมื่อเลือก `อื่นๆ` ต้องส่ง `exemptedParameterRegulationClauseOther` ที่ไม่ว่างและยาวไม่เกิน 500 ตัวอักษร และเมื่อเลือกค่าอื่น client ควรส่ง `null`
- **Old contract:** client เดิมอาจส่ง array หนึ่งหรือหลายค่า เช่น `exemptedParameterRegulationClauses: ["4(1)"]`
- **New contract:** canonical write ของ `exemptedParameterRegulationClauses` เป็น `string | null` แม้ชื่อ field เป็นพหูพจน์; backend รับ supported legacy single-item array แล้วเก็บเป็น string, ปฏิเสธ multi-item array และ normalize `exemptedParameterRegulationClauseOther` เป็น `null` เมื่อไม่ได้เลือก `อื่นๆ`; detail ของรายการที่สร้างหรือ resubmit แล้วคืน string ส่วน historical row ที่ยังไม่ถูกบันทึกซ้ำอาจยังคืน legacy array

## 2026-08-04 — Device status schedules รองรับหลายช่วงแบบ validated contract

- **Affected menu:** [ตั้งค่าอุปกรณ์ของจุดตรวจวัด](./menus/connection-requests/device-configs.md) และ [Integration Device Config](./integrations/device-configs/README.md)
- **Impact:** `statusManagement.schedules[]` บังคับ parameter, local datetime รูปแบบ `YYYY-MM-DD HH:mm:ss` โดยไม่มี timezone, status enum และไม่อนุญาตช่วงทับกันของพารามิเตอร์เดียวกัน; Integration API จะขยาย `ทั้งหมด` เป็นชื่อพารามิเตอร์จริงแทนการคืนคำว่า `ทั้งหมด`
- **Migration:** frontend ต้องเก็บทุกรายการที่กดเพิ่มไว้ใน `schedules`, จำกัดไม่เกิน 100 ช่วง และส่งเวลาเช่น `2026-08-05 08:00:00`; Worker ต้องอ่านเวลาแบบ local datetime ไม่มี timezone, อ่านรายการที่เรียงตาม `startAt` และไม่พึ่ง `parameter === "ทั้งหมด"`
- **Old contract:** schedule fields รับ string/null แบบไม่ตรวจ business rule, top-level fields จำเป็นแม้มี `schedules`, และ Integration API อาจคืน `parameter: "ทั้งหมด"`
- **New contract:** `schedules` ที่มีรายการเป็น source of truth และ legacy top-level fields จะถูกละเว้น; payload เดิมที่ใช้ `T`, `Z` หรือ timezone offset ยังรับได้เพื่อ compatibility แต่ backend normalize request, stored legacy data และทุก response เป็น `YYYY-MM-DD HH:mm:ss`; validation ผิดตอบ `400` และ Integration API คืนหนึ่งรายการต่อ configured parameter

## 2026-08-02 — Integration Alert Events รับเวลาเริ่มชั่วโมงเพียงค่าเดียว

- **Affected integration:** [Integration Alert Events](./integrations/alert-events/README.md)
- **Impact:** `POST /api/v1/integrations/alert-events` ไม่รับ `events[].startTime` และ `events[].endTime`; strict validation จะตอบ `400 VALIDATION_ERROR` หาก client ยังส่ง field เดิม
- **Migration:** เปลี่ยนเป็นส่ง `events[].time` รูปแบบ `HH:00` โดยใช้เวลาเริ่มของชั่วโมงที่พบค่าเกิน เช่น `20:00`; backend จะสร้างช่วง `20:00:00` ถึง `20:59:59` ใน timezone `+07:00` ให้เอง
- **Old contract:** แต่ละ event ต้องส่ง `eventDate`, `startTime` รูปแบบ `HH:mm` และ `endTime` รูปแบบ `HH:mm`
- **New contract:** แต่ละ event ต้องส่ง `eventDate` และ `time` รูปแบบต้นชั่วโมง `HH:00`; response ยังคงมี `startedAt`, `endedAt` และ `timeRange`

## 2026-07-31 — รักษารหัสฐานข้อมูลจริงเมื่อบันทึก Device Config จากค่า masked

- **Affected menu:** [ตั้งค่าอุปกรณ์ในเมนูขอเชื่อมต่อ](./menus/connection-requests/device-configs.md)
- **Impact:** POST Device Config จะไม่บันทึก `settings.dbPass = "********"` ทับรหัสจริงอีกต่อไป โดยรักษารหัสเดิมที่มี device key เดียวกัน หรือคืน `400 BAD_REQUEST` เมื่อไม่มีรหัสจริงให้รักษา
- **Migration:** client ใช้ `********` เป็น placeholder สำหรับ “ไม่เปลี่ยนรหัส” ได้ แต่ต้องให้ผู้ใช้กรอกรหัสจริงใหม่เมื่อได้รับ `400 BAD_REQUEST` จากข้อมูลเดิมที่เคยถูกเขียนทับ
- **Old contract:** backend ยอมรับ `********` เป็น password ใหม่และบันทึกลง `settings_json`
- **New contract:** backend รักษารหัสจริงเดิมเมื่อรับ `********`; password ค่าอื่นรวมถึงค่าที่ผู้ใช้กรอกใหม่จะถูกบันทึกตาม request

## 2026-07-31 — Integration Device Config ส่ง database password จริงให้ Worker

- **Affected integration:** [Integration Device Config](./integrations/device-configs/README.md)
- **Impact:** `GET /api/v1/integrations/device-configs/:stationId` เปลี่ยนความหมายของ `deviceConfigs[].dbPass` จาก masked placeholder เป็น database password จริงเมื่อมีการตั้งค่า จึงเป็นข้อมูลลับที่ห้าม cache หรือบันทึกลง log
- **Migration:** จำกัด `DEVICE_CONFIG_API_KEYS` เฉพาะ Worker ที่จำเป็น เรียกผ่าน HTTPS ตรวจว่า client ไม่ log header/response และใช้ค่าจาก `dbPass` เป็น credential จริง; response มี `Cache-Control: no-store`
- **Old contract:** `dbPass` เป็น `********` เมื่อมีค่า และเป็น `null` เมื่อไม่ได้ตั้ง
- **New contract:** `dbPass` เป็น password จริงเมื่อมีค่า และเป็น `null` เมื่อไม่ได้ตั้ง โดย endpoint อื่นยังคง mask password

## 2026-07-24 — คืนรหัสจุดตรวจวัดที่ออกหลังอนุมัติเป็น S/W เริ่มที่ 2001

- **Affected menu:** [ขอเชื่อมต่อ](./menus/connection-requests/README.md)
- **Impact:** `measurementPoints[].pointCode` ที่ backend ออกใหม่หลังอนุมัติแบบผู้ประกอบการเปลี่ยนกลับเป็น `S...`/`W...`; Direct Connection ยังคงใช้รหัสที่เจ้าหน้าที่กรอกเอง.
- **Migration:** client ต้องรับรหัสจุดเป็น opaque string และรองรับ `S2001`, `S2002`, ... สำหรับ CEMS กับ `W2001`, `W2002`, ... สำหรับ WPMS; การรองรับรหัสที่มี `/` เดิมยังคงไว้เพื่อ backward compatibility.
- **Old contract:** CEMS ออก `CEMS-NNNN/YYYY` และ WPMS ออก `WEMS-NNNN/YYYY` โดยเริ่ม sequence ใหม่ทุกปี พ.ศ.
- **New contract:** CEMS ออก `S2001`, `S2002`, ... และ WPMS ออก `W2001`, `W2002`, ... โดยแยก sequence ตามระบบและไม่เริ่มใหม่เมื่อเปลี่ยนปี.

## 2026-07-24 — เปลี่ยนรูปแบบเลขที่คำขอเชื่อมต่อเป็นลำดับ 4 หลักและปี พ.ศ. เต็ม

- **Affected menu:** [ขอเชื่อมต่อ](./menus/connection-requests/README.md)
- **Impact:** `requestNo` ของคำขอ CEMS/WPMS ที่สร้างใหม่เปลี่ยนรูปแบบทั้งคำขอผู้ประกอบการและ Direct Connection; ฟิลด์และกติกาของรหัสจุดตรวจวัดไม่เปลี่ยน.
- **Migration:** client ต้องรองรับ `/` ใน `requestNo`, แสดงค่าเป็น opaque string และไม่แยกปีหรือลำดับจากรูปแบบเดิม.
- **Old contract:** คำขอใหม่ใช้ `CEMS-YY-NNNNN` หรือ `WPMS-YY-NNNNN`.
- **New contract:** คำขอใหม่ใช้ `CEMS-NNNN/YYYY` หรือ `WEMS-NNNN/YYYY` เช่น `CEMS-0001/2569` และ `WEMS-0001/2569`; ลำดับแยกตามระบบและเริ่มใหม่ตามปี พ.ศ. โดยผู้ประกอบการกับเจ้าหน้าที่ใช้ลำดับร่วมกัน.

## 2026-07-24 — ใช้เลขที่คำขอชุดเดียวกันสำหรับ Direct Connection

- **Affected menu:** [ขอเชื่อมต่อ](./menus/connection-requests/README.md)
- **Impact:** `requestNo` ใน response ของ `POST /api/v1/cems-wpms-requests/direct-connections` เปลี่ยน prefix สำหรับรายการใหม่; สถานะ `CONNECTED`, `submissionSource=OFFICER_DIRECT_API` และรหัสจุดที่เจ้าหน้าที่กรอกเองไม่เปลี่ยน.
- **Migration:** client ต้องแยก Direct Connection ด้วย `submissionSource` แทนการตรวจ prefix `OLDC`/`OLDW` และต้องรองรับเลขชุดเดียวกับคำขอผู้ประกอบการ.
- **Old contract:** Direct Connection ใช้ `OLDC-YY-NNNNN` สำหรับ CEMS และ `OLDW-YY-NNNNN` สำหรับ WPMS โดยมี sequence แยก.
- **New contract ณ เวลาที่เปลี่ยน:** Direct Connection ใช้ลำดับร่วมกับคำขอผู้ประกอบการของระบบและปีเดียวกัน; รูปแบบ `CEMS-YY-NNNNN`/`WPMS-YY-NNNNN` ถูกแทนที่ภายหลังด้วยรายการ breaking change ด้านบน.

## 2026-07-24 — เปลี่ยนรูปแบบเลขรายงานความคลาดเคลื่อน BOD/COD และแยก running ตามภาคกับปี

- **Affected menu:** [รายงานค่าความคลาดเคลื่อน BOD/COD Online](./menus/bod-cod-deviation-reports/README.md)
- **Impact:** `reportNo` ของรายงานที่สร้างใหม่มี `/` และเปลี่ยนรูปแบบ; client ที่ validate, sort หรือแยกส่วนเลขตามรูปแบบเดิมต้องปรับให้ใช้เป็น opaque string
- **Migration:** รองรับ `BODCOD-YYYY-NNNN` สำหรับข้อมูลเดิมและ `Error-RR-NNNN/YYYY` สำหรับข้อมูลใหม่ ไม่ต้องส่ง `regionCode` เพิ่มเพราะ backend หา region จากข้อมูลโรงงาน และต้อง URL-encode หากนำเลขไปใช้เป็น path/query value
- **Old contract:** รายงานใหม่ใช้ running รวมรายปีรูปแบบ `BODCOD-2569-0001`
- **New contract:** รายงานใหม่ใช้ `Error-02-0001/2569` เป็นต้น โดย running แยกตาม `ภาค + ปีรายงาน พ.ศ.` ใช้ร่วมกันระหว่าง BOD/COD และรอบ 1-2 และจำกัดลำดับที่ `0001`-`9999`

## 2026-07-24 — เปลี่ยนรูปแบบเลขคำขอ กวภ. และแยก running ตามแบบ ภาค และปี

- **Affected menu:** [แจ้งแบบ กวภ. 01 - กวภ. 05](./menus/kwp-forms/README.md)
- **Impact:** ค่า `requestNo` ของคำขอที่สร้างใหม่มี `/` และเปลี่ยนรูปแบบ; client ที่ validate, sort หรือแยกส่วนเลขตามรูปแบบเดิมต้องปรับให้ใช้เป็น opaque string
- **Migration:** รองรับทั้ง `KWP-YY-NNNNN` สำหรับข้อมูลเดิมและ `FNN-RR-NNNN/YYYY` สำหรับข้อมูลใหม่ ไม่ต้องส่ง `regionCode` เพิ่มเพราะ backend หา region จากข้อมูลโรงงาน
- **Old contract:** กวภ.01-กวภ.05 ใช้ running รวมรายปีรูปแบบ `KWP-69-00001`
- **New contract:** ใช้ `F01-04-0001/2569` เป็นต้น โดย running แยกตาม `แบบ + ภาค + ปี พ.ศ.` และจำกัดลำดับที่ `0001`-`9999`

## 2026-07-24 — เปลี่ยนรหัสจุดตรวจวัดที่ออกใหม่เป็นลำดับรายปี

- **Affected menu:** [ขอเชื่อมต่อ](./menus/connection-requests/README.md)
- **Impact:** `measurementPoints[].pointCode` ที่ backend ออกใหม่หลังอนุมัติแบบเปลี่ยนรูปแบบ และมี `/` อยู่ใน identifier; client ที่ส่งรหัสผ่าน path parameter ต้อง URL-encode path segment.
- **Migration:** รองรับ `CEMS-NNNN/YYYY` และ `WEMS-NNNN/YYYY`, ใช้ `encodeURIComponent(pointCode)` เมื่อนำไปวางใน path และยังคงรับรหัสเดิมเป็น opaque identifier โดยไม่แปลงค่า.
- **Old contract:** CEMS ออก `S2001`, `S2002`, ... และ WPMS ออก `W2001`, `W2002`, ... โดยใช้ลำดับต่อเนื่องแยกตามระบบแต่ไม่แยกปี.
- **New contract ณ เวลาที่เปลี่ยน:** CEMS ออก `CEMS-0001/2569`, `CEMS-0002/2569`, ... และ WPMS ออก `WEMS-0001/2569`, `WEMS-0002/2569`, ...; contract นี้ถูกแทนที่ภายหลังด้วยรายการคืนรหัสเป็น `S2001`/`W2001` ด้านบน.

## 2026-07-22 — จำกัดรายชื่อโรงงานของผู้ประกอบการไว้ที่โรงงานเข้าข่าย (ยกเลิกแล้ว 2026-08-10)

- **Affected menu:** [ขอเชื่อมต่อ](./menus/connection-requests/README.md)
- **Impact ณ เวลาที่เปลี่ยน:** `GET /api/v1/cems-wpms-requests/operator-factories` หยุดส่งโรงงานที่ user เข้าถึงได้แต่ไม่มี active `eligible_factories`.
- **Migration ณ เวลาที่เปลี่ยน:** client ถูกกำหนดไม่ให้ใช้ endpoint นี้เป็นรายการโรงงานทั้งหมดของ user.
- **Old contract:** ใช้ `factories` เป็นฐานข้อมูลโรงงานและ left join `eligible_factories` เพื่อเสริมข้อมูล จึงส่งได้ทั้งโรงงานเข้าข่ายและไม่เข้าข่าย.
- **New contract ณ เวลาที่เปลี่ยน:** รับเฉพาะ active `eligible_factories`; contract นี้ถูกยกเลิกเมื่อ 2026-08-10 และ contract ปัจจุบันกลับมาคืนทุกโรงงานที่ owner เข้าถึงได้ พร้อม `isEligible` และ `eligibilityStatus`.

## 2026-07-21 — เปลี่ยน prefix รหัสจุดตรวจวัด WPMS ที่ออกใหม่

- **Affected menu:** [ขอเชื่อมต่อ](./menus/connection-requests/README.md)
- **Impact:** client หรือ integration ที่ตรวจรูปแบบรหัส WPMS ใหม่เป็น `P` ต้องรองรับ `W`; รหัส `Pxxxx` เดิมยังคงอยู่และยังใช้เป็น identifier เดิม
- **Migration:** ปรับ validation, regex, routing หรือ table-name mapping ที่อนุมาน prefix ให้รองรับรหัสใหม่ `W2001`, `W2002`, ... พร้อมคงการรองรับ `Pxxxx` เดิม
- **Old contract:** จุด WPMS ที่ backend ออกให้อัตโนมัติใช้ `P0001`, `P0002`, ...
- **New contract:** จุด WPMS ที่ backend ออกให้อัตโนมัติเริ่มขั้นต่ำที่ `W2001` และเรียงต่อไป; จุด CEMS เริ่มขั้นต่ำที่ `S2001`

## Entry Format

```md
## YYYY-MM-DD — <ชื่อการเปลี่ยน>

- **Affected menu:** [<ชื่อเมนู>](./menus/<menu-slug>/README.md)
- **Impact:** <สิ่งที่ client เดิมจะพบ>
- **Migration:** <ขั้นตอนที่ client ต้องทำ>
- **Old contract:** <field/path/behavior เดิม>
- **New contract:** <field/path/behavior ใหม่>
```

ห้ามใช้ไฟล์นี้แทนรายละเอียด contract ปัจจุบัน รายการทุกอันต้องลิงก์ไปยัง canonical page ที่อัปเดตแล้ว

## รายการโรงงานรองรับสถานะ Admin

`GET /api/v1/poms-factories` เปลี่ยน `status` จากค่าคงที่ `แสดง` เป็น `แสดง`, `ซ่อน` หรือ `ยกเลิกการเชื่อมต่อ` ตามค่าที่ Admin บันทึก ผู้เรียกที่สมมติว่า status มีค่าเดียวต้องรองรับ enum ทั้งสาม ค่าเริ่มต้นของข้อมูลเดิมยังเป็น `แสดง` ดู [สัญญาจัดการสถานะ](./menus/master-data/status-management.md) และใช้ GET/PATCH status-management สำหรับหน้าต่างจัดการสถานะ
