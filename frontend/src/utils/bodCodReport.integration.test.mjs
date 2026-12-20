import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { PDFDocument } from 'pdf-lib'
import { createServer } from 'vite'

test('BOD/COD UI, payload and PDF integration', async (t) => {
  const cacheDir = await mkdtemp(join(tmpdir(), 'poms-bod-cod-'))
  const originalFetch = globalThis.fetch
  const server = await createServer({
    cacheDir, optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false }, appType: 'custom',
    plugins: [{ name: 'bod-cod-test-exports', enforce: 'pre', transform(code, id) {
      if (id.endsWith('/src/pages/BodCodReportPage.jsx')) return `${code}\nexport { ReportActions, StatusChip, getReportColumns, mapBodCodReportRow, mapBodCodReportDetail, makeDraftReport, makeEditableReport, getBodCodFormValues, buildBodCodReportPayload, officerSubMenus, BodCodPaperDocument, ResultNoticePaperDocument, getBodCodRegionName, getDeviceValueError };`
      if (id.endsWith('/src/utils/bodCodReportPdf.js')) return `${code}\nexport { drawDocumentMetadata, drawMeasurementTable, drawSignature, drawResultNoticeSignature, BodCodPdfLayout };`
    } }],
  })
  try {
    const page = await server.ssrLoadModule('/src/pages/BodCodReportPage.jsx')
    const pdf = await server.ssrLoadModule('/src/utils/bodCodReportPdf.js')
    const criteria = await server.ssrLoadModule('/src/utils/bodCodDeviationCriteria.js')
    const permissions = { bod_cod_errors: { view: true, edit: true, approve: true } }
    const fixture = {
      id: 5, factoryId: 'F1', factoryName: 'โรงงานทดสอบ', factoryRegistration: 'F1',
      connectedMeasurementPointId: 10, pointCode: 'P0010', pointName: 'น้ำทิ้ง',
      reportRoundNo: 2, reportSequenceNo: 3, reportYear: 2569, reportNo: 'E-01-0010/2569',
      selectedParameterCode: 'COD', reporterName: 'ผู้รายงาน ทดสอบ', reporterPosition: 'ผู้จัดการ',
      submittedAt: '2026-09-19T18:00:00Z', statusCode: 'APPROVED',
      resultNotice: { inspectorName: 'ผู้ตรวจสอบ ทดสอบ', inspectorPosition: 'เจ้าหน้าที่', updatedAt: '2026-09-20T01:00:00Z' },
      steps: ['INSPECTOR', 'RESULT_NOTICE', 'REVIEWER', 'APPROVER'].map((roleCode, index) => ({
        roleCode, status: 'APPROVED', isCurrent: false, actorUserId: index + 1,
        actorName: ['ผู้ตรวจข้อมูล ทดสอบ', 'ผู้บันทึกแจ้งผล ทดสอบ', 'ผู้ทบทวน ทดสอบ', 'ผู้อนุมัติ ทดสอบ'][index],
        decidedAt: `2026-09-${17 + index}T01:00:00Z`,
      })),
    }
    await t.test('deviation criteria use the configured inclusive upper bounds and requested precision', () => {
      for (const [parameter, labValue, expected] of [
        ['BOD', 0, 7.0], ['BOD', 20, 7.0], ['BOD', 20.1, 7.9], ['BOD', 120, 41.1],
        ['COD', 0, 24], ['COD', 120, 24], ['COD', 120.1, 26], ['COD', 800, 158],
      ]) {
        assert.equal(criteria.getBodCodStandardDeviation(parameter, labValue), expected)
      }
      for (const [parameter, labValue] of [['BOD', 120.1], ['COD', 800.1], ['BOD', -1], ['COD', '']]) {
        assert.equal(criteria.getBodCodStandardDeviation(parameter, labValue), null)
        assert.equal(criteria.formatBodCodStandardDeviation(parameter, labValue), '')
      }
      assert.equal(criteria.formatBodCodStandardDeviation('BOD', 20), '± 7.0')
      assert.equal(criteria.formatBodCodStandardDeviation('COD', 120.1), '± 26')
      assert.equal(criteria.calculateBodCodErrorValue('BOD', 21.26, 20), '1.3')
      assert.equal(criteria.calculateBodCodErrorValue('COD', 122.6, 120), '3')
      assert.equal(criteria.calculateBodCodErrorValue('BOD', '', 20), '')
    })
    await t.test('corrected Thai digit nine values preserve exclusive lower and inclusive upper bounds', () => {
      for (const [lower, upper, previous, expected, next] of [
        [20, 25, 7.0, 7.9, 9.6],
        [25, 30, 7.9, 9.6, 11.4],
        [40, 45, 13.1, 14.9, 16.6],
        [60, 65, 20.1, 21.9, 23.6],
        [80, 85, 27.1, 28.9, 30.6],
        [100, 105, 34.1, 35.9, 37.6],
      ]) {
        assert.equal(criteria.getBodCodStandardDeviation('BOD', lower), previous)
        assert.equal(criteria.getBodCodStandardDeviation('BOD', lower + 0.1), expected)
        assert.equal(criteria.getBodCodStandardDeviation('BOD', upper), expected)
        assert.equal(criteria.getBodCodStandardDeviation('BOD', upper + 0.1), next)
        assert.equal(criteria.formatBodCodStandardDeviation('BOD', upper), `± ${expected.toFixed(1)}`)
      }
    })
    await t.test('preserves device precision across JSON, detail, PDF and resubmission', async () => {
      for (const invalid of ['', null, '4.1234', '1234567890', '1e3', '1.' + '0'.repeat(31)]) {
        assert.ok(page.getDeviceValueError(invalid))
      }
      for (const parameter of ['BOD', 'COD']) {
        for (const text of ['4', '4.0', '4.00', '4.50', '0.0', '4.1250', '-1.00', '+2.0']) {
          assert.equal(page.getDeviceValueError(text), '')
          const report = { ...fixture, selectedParameterCode: parameter, parameter,
            measurementRows: [{ deviceValue: ` ${text} `, labValue: '1.5' }] }
          const payload = JSON.parse(JSON.stringify(await page.buildBodCodReportPayload(report)))
          const [sent] = payload.measurements
          assert.equal(sent.deviceValueMgL, text)
          assert.equal(sent.labValueMgL, 1.5)
          assert.ok(!('deviceValueMgLText' in sent))
          const saved = page.mapBodCodReportDetail({ ...fixture, selectedParameterCode: parameter,
            measurements: [{ ...sent, deviceValueMgL: Number(text), deviceValueMgLText: text }] })
          assert.equal(saved.measurementRows[0].deviceValue, text)
          const cells = []
          pdf.drawMeasurementTable({
            margin: { left: 20, bottom: 20 }, contentWidth: 600, y: 700,
            ensureSpace() {}, drawRect() {}, wrapText: (value) => [value],
            textWidth: (value) => String(value).length * 4, drawText: (value) => cells.push(value),
          }, saved)
          assert.equal(cells.at(-4), text)
          const edit = page.makeEditableReport(saved)
          assert.equal((await page.buildBodCodReportPayload(edit)).measurements[0].deviceValueMgL, text)
          edit.measurementRows[0].deviceValue = '4.00'
          assert.equal((await page.buildBodCodReportPayload(edit)).measurements[0].deviceValueMgL, '4.00')
        }
      }
      const legacy = page.mapBodCodReportDetail({ ...fixture, measurements: [{ deviceValueMgL: 0 }] })
      assert.equal(legacy.measurementRows[0].deviceValue, '0')
    })
    await t.test('preview, payload and PDF derive deviation values instead of using saved manual values', async () => {
      const measurementRows = [{
        id: 'measurement-1', sampleDate: '08/10/2569', sampleTime: '10:00',
        deviceValue: '26.26', labValue: '25', errorValue: 'old', standardErrorValue: '999',
      }]
      const report = { ...fixture, parameter: 'BOD', selectedParameterCode: 'BOD', measurementRows }
      const previewHtml = renderToStaticMarkup(createElement(page.BodCodPaperDocument, { report }))
      assert.ok(previewHtml.includes('1.3'))
      assert.ok(previewHtml.includes('± 7.9'))
      assert.ok(!previewHtml.includes('999'))

      const payload = await page.buildBodCodReportPayload(report, 'test')
      assert.equal(payload.measurements[0].standardDeviationMgL, 7.9)

      const drawn = []
      const layout = {
        margin: { left: 20, bottom: 20 }, contentWidth: 600, y: 700,
        ensureSpace: () => {}, addPage: () => {}, drawRect: () => {},
        wrapText: (value) => [value], textWidth: (value) => String(value).length * 4,
        drawText: (value) => drawn.push(value),
      }
      pdf.drawMeasurementTable(layout, report)
      assert.ok(drawn.includes('1.3'))
      assert.ok(drawn.includes('± 7.9'))
      assert.ok(!drawn.includes('999'))
    })
    await t.test('status chips use the approved palette for both codes and Thai labels', () => {
      for (const [statusCode, value, color] of [
        ['REVISION_REQUESTED', 'รอโรงงานแก้ไข', '#f97316'],
        ['SUBMITTED', 'รอพิจารณา', '#2563eb'],
        ['REVISED_PENDING_REVIEW', 'แก้ไขแล้ว/รอพิจารณา', '#2563eb'],
        ['WAITING_RESULT_NOTICE', 'กรอกแบบแจ้งผล', '#2563eb'],
        ['WAITING_REVIEW', 'รอทบทวน', '#7c3aed'],
        ['WAITING_APPROVAL', 'รออนุมัติ', '#7c3aed'],
        ['APPROVED', 'ผ่านการพิจารณา', '#16a34a'],
        ['REJECTED', 'ไม่อนุมัติ', '#dc2626'],
        ['CANCELLED', 'ยกเลิก', '#dc2626'],
      ]) {
        for (const props of [{ statusCode, value }, { value }, { value: statusCode }]) {
          const chip = page.StatusChip(props)
          assert.equal(chip.props.variant, 'filled')
          assert.equal(chip.props.sx.bgcolor, color)
          assert.equal(chip.props.sx.borderColor, color)
          assert.equal(chip.props.sx.color, '#ffffff')
          assert.equal(chip.props.label, props.value)
          const html = renderToStaticMarkup(chip)
          assert.ok(html.includes(`background-color:${color}`))
          assert.ok(html.includes(props.value))
        }
      }
    })
    await t.test('operator pending labels retain actual workflow colors in the report grid', () => {
      for (const [statusCode, color] of [
        ['SUBMITTED', '#2563eb'], ['REVISED_PENDING_REVIEW', '#2563eb'],
        ['WAITING_RESULT_NOTICE', '#2563eb'], ['WAITING_REVIEW', '#7c3aed'], ['WAITING_APPROVAL', '#7c3aed'],
      ]) {
        const row = page.mapBodCodReportRow({ ...fixture, statusCode }, 0, { isOperatorView: true })
        assert.equal(row.status, 'รอพิจารณา')
        const column = page.getReportColumns('operator', {}).find((item) => item.field === 'status')
        const cell = column.renderCell({ row, value: row.status })
        const chip = page.StatusChip(cell.props)
        assert.equal(chip.props.label, 'รอพิจารณา')
        assert.equal(chip.props.sx.bgcolor, color)
      }
      assert.equal(page.StatusChip({ statusCode: 'REJECTED', value: 'รอพิจารณา' }).props.sx.bgcolor, '#dc2626')
    })
    await t.test('missing or unknown statuses keep neutral styling instead of implying a workflow action', () => {
      for (const value of ['', 'ยังไม่ยื่น', 'DRAFT', 'UNKNOWN']) {
        const chip = page.StatusChip({ value })
        assert.equal(chip.props.variant, 'outlined')
        assert.equal(chip.props.sx, undefined)
      }
      assert.equal(page.StatusChip({ statusCode: 'UNKNOWN', value: 'รอพิจารณา' }).props.variant, 'outlined')
      const blank = renderToStaticMarkup(page.StatusChip({ value: '-', statusCode: 'SUBMITTED' }))
      assert.ok(!blank.includes('MuiChip'))
    })
    await t.test('mapping keeps annual sequence separate; payload still sends half-year and no invented number', async () => {
      const row = page.mapBodCodReportRow(fixture)
      assert.equal(row.reportRound, 'ก.ค.-ธ.ค.')
      assert.equal(row.roundNo, '2')
      assert.equal(row.reportSequenceNo, 3)
      const detail = page.mapBodCodReportDetail(fixture)
      assert.equal(detail.monitoringPointId, 10)
      const payload = await page.buildBodCodReportPayload(detail, 'test')
      assert.equal(payload.reportRoundNo, 2)
      assert.equal(payload.reportYear, 2569)
      assert.equal(payload.selectedParameterCode, 'COD')
      assert.equal(payload.reportSequenceNo, undefined)
      const draft = page.makeDraftReport({ factoryId: 'F1' }, { id: 10, parameters: 'BOD, COD' }, 2)
      assert.equal(draft.roundNo, 2)
      assert.equal(draft.reportSequenceNo, undefined)
      assert.deepEqual(page.officerSubMenus.map((tab) => tab.value), ['factories', 'reports', 'statistics'])
    })
    await t.test('new reports prefill the login name, leave position blank and preserve manually edited values in payload', async () => {
      for (const role of ['ผู้ประกอบการ', 'เจ้าหน้าที่']) {
        const user = { name: '  ผู้ใช้งาน ทดสอบ  ', position: 'ตำแหน่งบัญชี', role }
        const draft = page.makeDraftReport({ factoryId: 'F1' }, { id: 10, parameters: 'COD' }, 2, user)
        assert.equal(draft.reporterName, 'ผู้ใช้งาน ทดสอบ')
        assert.equal(draft.reporterPosition, '')
        assert.equal(page.getBodCodFormValues(draft).reporterName, 'ผู้ใช้งาน ทดสอบ')
        const prefilledPayload = await page.buildBodCodReportPayload(draft, 'test')
        assert.equal(prefilledPayload.reporterName, 'ผู้ใช้งาน ทดสอบ')
        const editedPayload = await page.buildBodCodReportPayload({ ...draft, reporterName: 'ชื่อที่แก้ไข ทดสอบ' }, 'test')
        assert.equal(editedPayload.reporterName, 'ชื่อที่แก้ไข ทดสอบ')
      }
      for (const user of [null, undefined, {}, { name: '   ' }]) {
        assert.equal(page.makeDraftReport({}, { id: 10, parameters: 'COD' }, 2, user).reporterName, '')
      }
    })
    await t.test('existing reports keep their saved name and position, including deliberately empty names', () => {
      for (const reporterName of ['ผู้รายงานเดิม ทดสอบ', '']) {
        const detail = page.mapBodCodReportDetail({ ...fixture, reporterName })
        const editable = page.makeEditableReport(detail)
        assert.equal(editable.reporterName, reporterName)
        assert.equal(page.getBodCodFormValues(editable).reporterName, reporterName)
        assert.equal(editable.reporterPosition, fixture.reporterPosition)
      }
    })
    await t.test('resubmission payload retains old year, period, point and parameter without sending annual sequence', async () => {
      const original = page.mapBodCodReportDetail({ ...fixture, reportYear: 2568, reportRoundNo: 1, statusCode: 'REVISION_REQUESTED' })
      const edited = page.makeEditableReport(original)
      assert.equal(edited.mode, 'edit')
      assert.deepEqual(edited.allowedParameterCodes, ['COD'])
      const payload = await page.buildBodCodReportPayload(edited, 'test')
      assert.equal(payload.reportYear, 2568)
      assert.equal(payload.reportRoundNo, 1)
      assert.equal(payload.connectedMeasurementPointId, 10)
      assert.equal(payload.selectedParameterCode, 'COD')
      assert.equal(payload.reportSequenceNo, undefined)
      assert.equal(payload.originalIdentity, undefined)
      assert.equal(edited.reportNo, original.reportNo)
      await assert.rejects(page.buildBodCodReportPayload({ ...edited, parameter: 'BOD' }, 'test'), /ข้อมูลอ้างอิง/)
    })
    await t.test('factory parameter codes are authoritative and synthetic table IDs never enter the payload', async () => {
      const factory = { factoryId: 'F1' }
      const point = { id: 'point-0-0', code: 'P0010', parameterCodes: ['COD (mg/l)'], parameters: 'BOD, COD' }
      const draft = page.makeDraftReport(factory, point, 2)
      assert.deepEqual(draft.allowedParameterCodes, ['COD'])
      assert.equal(draft.parameter, 'COD')
      assert.equal(draft.monitoringPointId, null)
      const payload = await page.buildBodCodReportPayload(draft, 'test')
      assert.equal(payload.connectedMeasurementPointId, null)
      assert.equal(payload.pointCode, 'P0010')
      const noParameters = page.makeDraftReport(factory, { ...point, parameterCodes: [] }, 2)
      assert.equal(noParameters.parameter, '')
      assert.deepEqual(noParameters.allowedParameterCodes, [])
    })
    await t.test('authoritative detail null step and empty actions cannot inherit stale grants from the list', () => {
      const cached = { ...fixture, currentStep: { roleCode: 'INSPECTOR', status: 'PENDING', isCurrent: true }, allowedActions: ['APPROVE'] }
      const latest = page.mapBodCodReportDetail({ id: fixture.id, currentStep: null, allowedActions: [] }, cached)
      assert.equal(latest.currentStep, null)
      assert.deepEqual(latest.allowedActions, [])
      const incomplete = page.mapBodCodReportDetail({ id: fixture.id }, cached)
      assert.equal(incomplete.currentStep, null)
      assert.deepEqual(incomplete.allowedActions, [])
    })
    await t.test('officer edit button requires edit permission and a revision request to enable', () => {
      for (const [edit, statusCode] of [[false, 'REVISION_REQUESTED'], [true, 'REVISION_REQUESTED'], [true, 'SUBMITTED']]) {
        const html = renderToStaticMarkup(createElement(page.ReportActions, {
          row: { statusCode }, mode: 'officer',
          actionContext: { userType: 'officer', roleCode: 'admin', permissions: { bod_cod_errors: { view: true, edit } } },
        }))
        const button = html.match(/<button[^>]*>แก้ไข(?:<[^>]+>)*<\/button>/)?.[0]
        assert.equal(Boolean(button), edit)
        if (edit) assert.equal(button.includes('disabled=""'), statusCode !== 'REVISION_REQUESTED')
        assert.match(html, /ดำเนินการ/)
        assert.match(html, /กรอกแบบแจ้งผล/)
        assert.doesNotMatch(html, /ยกเลิกคำขอ/)
      }
    })
    await t.test('operator cancel stays visible/enabled for rejected but disabled for approved', () => {
      for (const statusCode of ['REJECTED', 'APPROVED']) {
        const html = renderToStaticMarkup(createElement(page.ReportActions, {
          row: { statusCode }, mode: 'operator', actionContext: { userType: 'operator', roleCode: 'factory_operator', permissions },
        }))
        const button = html.match(/<button[^>]*>ยกเลิกคำขอ(?:<[^>]+>)*<\/button>/)?.[0]
        assert.ok(button)
        assert.equal(button.includes('disabled=""'), statusCode === 'APPROVED')
      }
    })
    await t.test('operator result-notice button is enabled only for approved or rejected reports', () => {
      for (const statusCode of ['APPROVED', 'REJECTED', 'CANCELLED', 'DRAFT', 'SUBMITTED', 'REVISED_PENDING_REVIEW', 'REVISION_REQUESTED', 'WAITING_RESULT_NOTICE', 'WAITING_REVIEW', 'WAITING_APPROVAL']) {
        for (const view of [true, false]) {
          const html = renderToStaticMarkup(createElement(page.ReportActions, {
            row: { statusCode, currentStep: null, allowedActions: [] }, mode: 'operator',
            actionContext: { userType: 'operator', roleCode: 'factory_operator', permissions: { bod_cod_errors: { view } } },
          }))
          const button = html.match(/<button[^>]*>แบบแจ้งผล(?:<[^>]+>)*<\/button>/)?.[0]
          assert.ok(button)
          assert.equal(button.includes('disabled=""'), !(view && ['APPROVED', 'REJECTED'].includes(statusCode)), statusCode)
        }
      }
    })
    await t.test('regional inspector result-notice button allows testing server authorization', () => {
      const row = {
        statusCode: 'WAITING_RESULT_NOTICE',
        currentStep: { roleCode: 'RESULT_NOTICE', status: 'PENDING', isCurrent: true },
      }
      for (const allowed of [true, false]) {
        const html = renderToStaticMarkup(createElement(page.ReportActions, {
          row: { ...row, allowedActions: allowed ? ['APPROVE'] : [] }, mode: 'officer',
          actionContext: { userType: 'officer', roleCode: 'monitoring_5_centers', permissions },
        }))
        const button = html.match(/<button[^>]*>กรอกแบบแจ้งผล(?:<[^>]+>)*<\/button>/)?.[0]
        assert.ok(button)
        assert.equal(button.includes('disabled=""'), false)
      }
    })
    await t.test('PDF metadata has normalized bold final statuses and real Thai dates', () => {
      const output = []
      const layout = { margin: { left: 32, right: 32 }, width: 595, y: 800,
        textWidth: (value) => value.length * 4,
        drawText: (value, x, y, options) => output.push({ value, x, y, options }),
      }
      pdf.drawDocumentMetadata(layout, fixture)
      assert.ok(output.some((text) => text.value === 'ผ่านการพิจารณา' && text.options.bold))
      assert.ok(output.some((text) => text.value.includes('20/09/2569')))
      assert.ok(!output.some((text) => text.value.includes(fixture.reporterName)))
      output.length = 0
      pdf.drawDocumentMetadata(layout, { ...fixture, statusCode: 'WAITING_APPROVAL' })
      assert.ok(!output.some((text) => text.value === 'ผ่านการพิจารณา'))
      for (const [statusCode, expected] of [['REJECTED', 'ไม่ผ่านการพิจารณา'], ['CANCELLED', 'ยกเลิกคำขอ']]) {
        output.length = 0
        pdf.drawDocumentMetadata(layout, { ...fixture, statusCode })
        assert.ok(output.some((text) => text.value === expected && text.options.bold), statusCode)
      }
    })
    await t.test('reporter name and signature date are centered on their dotted lines', () => {
      for (const reporterName of ['ผู้รายงาน ทดสอบ', 'ชื่อผู้รายงานที่ยาวมาก '.repeat(5), '']) {
        const texts = []
        const lines = []
        const layout = {
          width: 595, margin: { right: 46, bottom: 42 }, y: 250,
          pdfDoc: { getPageCount: () => 1 },
          ensureSpace: () => {},
          textWidth: (text, size) => text.length * size / 2,
          drawText: (text, x, y, { size }) => texts.push({ text, x, y, size }),
          page: { drawLine: (line) => lines.push(line) },
        }
        pdf.drawSignature(layout, { ...fixture, reporterName })
        assert.equal(texts.find((item) => item.text === 'ผู้รายงานผลการทดสอบ').y, 178)
        for (const label of ['ผู้รายงานผลการทดสอบ', 'ลงวันที่']) {
          const labelText = texts.find((item) => item.text === label)
          const value = texts.find((item) => item.y === labelText.y && item !== labelText)
          const line = lines.find((item) => item.start.y === labelText.y - 4)
          const width = layout.textWidth(value.text, value.size)
          assert.ok(Math.abs(value.x + width / 2 - (line.start.x + line.end.x) / 2) < 0.001)
          assert.ok(value.x >= line.start.x && value.x + width <= line.end.x)
          assert.ok(value.size <= 13)
        }
      }
    })
    await t.test('inspector position follows the report track and region instead of saved position', () => {
      const central = { approvalTrack: 'CENTRAL', regionName: 'ภาคเหนือ', resultNotice: { inspectorPosition: 'ตำแหน่งเดิม' } }
      assert.equal(pdf.getBodCodInspectorPosition(central), 'เจ้าหน้าที่ กฝม.')
      assert.equal(pdf.getBodCodInspectorPosition({ regionName: 'ภาคกลาง' }), 'เจ้าหน้าที่ กฝม.')
      for (const regionName of ['ภาคกลาง', 'ภาคเหนือ', 'ภาคใต้', 'ภาคตะวันออก', 'ภาคตะวันตก', 'ภาคตะวันออกเฉียงเหนือ']) {
        assert.equal(pdf.getBodCodInspectorPosition({ ...central, approvalTrack: 'REGIONAL', regionName }), `เจ้าหน้าที่ กฝม. ${regionName}`)
      }
      assert.equal(pdf.getBodCodInspectorPosition({ approvalTrack: 'REGIONAL', regionCode: 'R1', provinceName: 'จังหวัดเชียงใหม่' }), 'เจ้าหน้าที่ กฝม. ภาคเหนือ')
      assert.equal(pdf.getBodCodInspectorPosition({ approvalTrack: 'REGIONAL', regionCode: 'unknown' }), 'เจ้าหน้าที่ กฝม. ภาค...')
    })
    await t.test('DIW province fallback is shared by the form and PDF without overriding API region or track', () => {
      const cases = {
        นครสวรรค์: 'ภาคเหนือ', ตาก: 'ภาคเหนือ', นครนายก: 'ภาคตะวันออก',
        นครปฐม: 'ภาคตะวันตก', สมุทรสาคร: 'ภาคตะวันตก', สมุทรสงคราม: 'ภาคตะวันตก', สุพรรณบุรี: 'ภาคตะวันตก',
        ชัยนาท: 'ภาคกลาง', อุทัยธานี: 'ภาคกลาง',
      }
      for (const [province, regionName] of Object.entries(cases)) {
        assert.equal(page.getBodCodRegionName({ province }), regionName)
        assert.equal(page.getBodCodRegionName({ provinceName: `จังหวัด${province}` }), regionName)
        if (regionName !== 'ภาคกลาง') {
          assert.equal(pdf.getBodCodInspectorPosition({ provinceName: province }), `เจ้าหน้าที่ กฝม. ${regionName}`)
        }
        assert.equal(pdf.getBodCodInspectorPosition({ provinceName: province, approvalTrack: 'CENTRAL' }), 'เจ้าหน้าที่ กฝม.')
        assert.equal(page.getBodCodRegionName({ province, regionName: 'ภาคใต้' }), 'ภาคใต้')
        assert.equal(pdf.getBodCodInspectorPosition({ provinceName: province, regionName: 'ภาคใต้', approvalTrack: 'REGIONAL' }), 'เจ้าหน้าที่ กฝม. ภาคใต้')
      }
    })
    await t.test('inspector position fits and is centered within its signature line', () => {
      const output = []
      const layout = { textWidth: (text, size) => text.length * size / 2,
        drawDottedLine: () => {}, drawText: (text, x, y, options) => output.push({ text, x, y, ...options }) }
      const position = 'เจ้าหน้าที่ กฝม. ภาคตะวันออกเฉียงเหนือ'
      pdf.drawResultNoticeSignature(layout, 100, 300, 'ผู้ตรวจสอบ', { position })
      const value = output.find((item) => item.text === position)
      const width = layout.textWidth(value.text, value.size)
      assert.ok(value.x >= 100 && value.x + width <= 260)
      assert.ok(Math.abs(value.x + width / 2 - 180) < 0.001)
    })
    await t.test('notice signatures use completed workflow actors and never form names or IDs', () => {
      const signers = pdf.getBodCodResultNoticeSigners(fixture)
      for (const roleCode of ['RESULT_NOTICE', 'REVIEWER', 'APPROVER']) {
        const step = fixture.steps.find((item) => item.roleCode === roleCode)
        assert.equal(signers[roleCode].name, step.actorName)
        assert.equal(signers[roleCode].fullName, step.actorName)
        assert.match(signers[roleCode].date, /^\d{2}\/\d{2}\/25\d{2}$/)
        for (const changes of [{ status: 'PENDING', isCurrent: true }, { status: 'WAITING' }, { status: 'REJECTED' }, { isCurrent: true }]) {
          const steps = fixture.steps.map((item) => item.roleCode === roleCode ? { ...item, ...changes } : item)
          const signer = pdf.getBodCodResultNoticeSigners({ ...fixture, steps })[roleCode]
          assert.equal(signer.name, '')
          assert.equal(signer.date, '')
        }
        const steps = fixture.steps.map((item) => item.roleCode === roleCode ? { ...item, actorName: null } : item)
        assert.equal(pdf.getBodCodResultNoticeSigners({ ...fixture, steps })[roleCode].name, '')
      }
      for (const steps of [undefined, null, []]) {
        assert.ok(Object.values(pdf.getBodCodResultNoticeSigners({ ...fixture, steps })).every((signer) => signer.name === ''))
      }
      for (const regionName of ['ภาคกลาง', 'ภาคเหนือ']) {
        const html = renderToStaticMarkup(createElement(page.ResultNoticePaperDocument, { report: { ...fixture, regionName } }))
        for (const roleCode of ['RESULT_NOTICE', 'REVIEWER', 'APPROVER']) {
          assert.equal(html.split(signers[roleCode].name).length - 1, roleCode === 'REVIEWER' && regionName !== 'ภาคกลาง' ? 0 : 2)
        }
        assert.ok(!html.includes(fixture.resultNotice.inspectorName))
        const pendingHtml = renderToStaticMarkup(createElement(page.ResultNoticePaperDocument, { report: { ...fixture, regionName, steps: [] } }))
        assert.ok(Object.values(signers).every((signer) => !pendingHtml.includes(signer.name)))
      }
    })
    await t.test('names fit and are centered on both signature and parenthesis lines', () => {
      for (const name of ['', 'ชื่อผู้ดำเนินการ ทดสอบ', 'ชื่อผู้ดำเนินการที่ยาวมาก '.repeat(4)]) {
        const output = []
        const layout = { textWidth: (text, size) => text.length * size / 2,
          drawDottedLine: () => {}, drawText: (text, x, y, options) => output.push({ text, x, y, ...options }) }
        pdf.drawResultNoticeSignature(layout, 100, 300, 'ผู้ตรวจสอบ', { name, fullName: name })
        const names = output.filter((item) => item.text === name)
        assert.equal(names.length, name ? 2 : 0)
        if (name) assert.deepEqual(names.map((item) => item.y), [302, 282])
        for (const item of names) {
          const width = layout.textWidth(item.text, item.size)
          assert.ok(item.x >= 100 && item.x + width <= 260)
          assert.ok(Math.abs(item.x + width / 2 - 180) < 0.001)
        }
      }
    })
    await t.test('central signatures distinguish new approval from completed historical review', () => {
      const modern = { approvalTrack: 'CENTRAL', steps: [{ roleCode: 'APPROVER', roleLabel: 'ผอ.กฝม. (อนุมัติ)', status: 'PENDING', isCurrent: true }] }
      assert.equal(pdf.getBodCodNoticeSignatureLayout(modern).legacy, false)
      assert.equal(pdf.getBodCodNoticeSignatureLayout(modern).approverPosition, 'ผอ.กฝม.')
      const old = { approvalTrack: 'CENTRAL', steps: [
        { roleCode: 'REVIEWER', status: 'APPROVED', roleLabel: 'ผอ.กฝม. (ทบทวน)' },
        { roleCode: 'APPROVER', status: 'APPROVED', roleLabel: 'ผอ.กวภ. (อนุมัติ)' },
      ] }
      assert.equal(pdf.getBodCodNoticeSignatureLayout(old).legacy, true)
      assert.equal(pdf.getBodCodNoticeSignatureLayout(old).approverPosition, 'ผอ.กวภ.')
    })
    await t.test('notice PDF and fallback use completed signatures and contact from detail', async () => {
      globalThis.fetch = async (url) => new Response(await readFile(new URL(`../assets/fonts/${String(url).includes('-Bold') ? 'THSarabunNew-Bold.ttf' : 'THSarabunNew.ttf'}`, import.meta.url)))
      const contact = { name: 'ศูนย์วิจัยและเตือนภัยมลพิษโรงงานภาคตะวันออกเฉียงเหนือ', phone: '02-430-6312', extension: '5301', email: 'neirw@diw.mail.go.th' }
      const inspector = { roleCode: 'RESULT_NOTICE', status: 'APPROVED', isCurrent: false, signatureName: 'สมชาย ใจดี', actorName: 'นาย สมชาย ใจดี', signaturePosition: 'วิศวกรปฏิบัติการ', decidedAt: '2026-11-17T18:00:00Z' }
      const approver = { ...inspector, roleCode: 'APPROVER', signatureName: 'สมหญิง มั่นคง', actorName: 'นางสาว สมหญิง มั่นคง', signaturePosition: 'นักวิทยาศาสตร์ชำนาญการพิเศษ' }
      const report = page.mapBodCodReportDetail({ ...fixture, approvalTrack: 'REGIONAL', resultNoticeContact: contact, steps: [inspector, approver] })
      const render = (report) => renderToStaticMarkup(createElement(page.ResultNoticePaperDocument, { report }))
      const html = render(report)
      const drawn = []
      const original = pdf.BodCodPdfLayout.prototype.drawText
      pdf.BodCodPdfLayout.prototype.drawText = function (value, ...args) {
        drawn.push(value)
        return original.call(this, value, ...args)
      }
      try {
        const bytes = await pdf.createBodCodResultNoticePdf(report)
        assert.equal((await PDFDocument.load(bytes)).getPageCount(), 1)
        if (process.env.BOD_COD_PDF_DIR) await writeFile(join(process.env.BOD_COD_PDF_DIR, 'notice-snapshot.pdf'), bytes)
      } finally { pdf.BodCodPdfLayout.prototype.drawText = original }
      for (const value of [inspector.signatureName, inspector.actorName, inspector.signaturePosition, approver.signatureName,
        approver.actorName, approver.signaturePosition, '18/11/2569', contact.name, 'หมายเลขโทรศัพท์ : 02-430-6312 ต่อ 5301', contact.email]) {
        assert.ok(html.includes(value), value)
        assert.ok(drawn.some((text) => text === value || (value === contact.email && text.includes(value))), value)
      }
      assert.doesNotMatch(html + drawn.join(' '), /ของแต่ละศูนย์|@iemcdiw|ผู้ทบทวน/)
      const pending = render({ ...report, steps: [inspector, { ...approver, isCurrent: true }] })
      assert.ok(pending.includes(inspector.actorName))
      assert.ok(!pending.includes(approver.signatureName) && !pending.includes(approver.signaturePosition))
      const empty = render(page.mapBodCodReportDetail({ resultNoticeContact: null, steps: [
        { ...inspector, signatureName: null, signaturePosition: null, decidedAt: null },
        { ...approver, isCurrent: undefined },
      ] }, report))
      for (const value of [contact.email, inspector.signatureName, inspector.signaturePosition, approver.signatureName, '18/11/2569', 'เจ้าหน้าที่ กฝม.', 'ผอ.ศวภ.']) {
        assert.ok(!empty.includes(value), value)
      }
      assert.match(render({ ...report, approvalTrack: 'CENTRAL', steps: [...report.steps, { ...inspector, roleCode: 'REVIEWER' }] }), /ผู้ทบทวน/)
    })
    await t.test('both PDFs generate with local fonts, including central/regional notice', async () => {
      globalThis.fetch = async (url) => new Response(await readFile(new URL(`../assets/fonts/${String(url).includes('-Bold') ? 'THSarabunNew-Bold.ttf' : 'THSarabunNew.ttf'}`, import.meta.url)))
      const report = page.mapBodCodReportDetail(fixture)
      for (const [name, generator, data] of [
        ['report', pdf.createBodCodReportPdf, report],
        ['notice-central', pdf.createBodCodResultNoticePdf, { ...report, approvalTrack: 'CENTRAL', regionCode: 'CENTRAL' }],
        ['notice-central-new', pdf.createBodCodResultNoticePdf, { ...report, approvalTrack: 'CENTRAL', steps: fixture.steps.filter((step) => step.roleCode !== 'REVIEWER').map((step) => step.roleCode === 'APPROVER' ? { ...step, roleLabel: 'ผอ.กฝม. (อนุมัติ)' } : step) }],
        ['notice-regional', pdf.createBodCodResultNoticePdf, { ...report, approvalTrack: 'REGIONAL', regionName: 'ภาคตะวันออกเฉียงเหนือ' }],
        ['notice-pending', pdf.createBodCodResultNoticePdf, { ...report, approvalTrack: 'REGIONAL', regionName: 'ภาคตะวันออกเฉียงเหนือ', steps: fixture.steps.map((step) => ({ ...step, status: 'PENDING', isCurrent: true })) }],
      ]) {
        const drawn = []
        const originalDrawText = pdf.BodCodPdfLayout.prototype.drawText
        pdf.BodCodPdfLayout.prototype.drawText = function (value, x, y, options) {
          drawn.push({ value, x, y })
          return originalDrawText.call(this, value, x, y, options)
        }
        let bytes
        try { bytes = await generator(data) } finally { pdf.BodCodPdfLayout.prototype.drawText = originalDrawText }
        if (name.startsWith('notice-')) {
          const expectedPosition = name.startsWith('notice-central') ? 'เจ้าหน้าที่ กฝม.' : 'เจ้าหน้าที่ กฝม. ภาคตะวันออกเฉียงเหนือ'
          assert.ok(drawn.some((item) => item.value === expectedPosition))
          assert.ok(!drawn.some((item) => item.value === fixture.resultNotice.inspectorPosition))
          assert.ok(!drawn.some((item) => item.value === fixture.resultNotice.inspectorName))
          for (const step of fixture.steps) {
            const expected = name === 'notice-pending' || step.roleCode === 'INSPECTOR' || (name !== 'notice-central' && step.roleCode === 'REVIEWER') ? 0 : 2
            assert.equal(drawn.filter((item) => item.value === step.actorName).length, expected, `${name}/${step.roleCode}`)
          }
          assert.ok(!drawn.some((item) => item.value === 'ผู้รายงาน :'))
          assert.ok(!drawn.some((item) => item.value === 'วันที่ :' && item.y === 47))
          assert.ok(drawn.some((item) => item.value === '(ลงชื่อ)'))
          assert.ok(drawn.some((item) => item.value === 'วันที่ยื่นคำขอ 20/09/2569'))
        }
        if (name === 'notice-central') {
          const lastNote = drawn.find((item) => item.value.startsWith('กรมโรงงานอุตสาหกรรมจะดำเนินการแจ้งผล'))
          const firstSignature = drawn.find((item) => item.value === '(ลงชื่อ)')
          assert.ok(lastNote.y > firstSignature.y + 16, 'note must not overlap signatures')
        }
        assert.ok((await PDFDocument.load(bytes)).getPageCount() > 0)
        if (process.env.BOD_COD_PDF_DIR) await writeFile(join(process.env.BOD_COD_PDF_DIR, `${name}.pdf`), bytes)
      }
    })
    await t.test('analysis method and brand wrap without overlapping following fields', async () => {
      globalThis.fetch = async (url) => new Response(await readFile(new URL(`../assets/fonts/${String(url).includes('-Bold') ? 'THSarabunNew-Bold.ttf' : 'THSarabunNew.ttf'}`, import.meta.url)))
      for (const repeats of [1, 30]) {
        const analysisMethod = 'Standard Methods for the Examination of Water and Wastewater, APHA, AWWA & WEF, 24th edition, 5220 D. '.repeat(repeats)
        const deviceBrand = 'เครื่องตรวจวัดคุณภาพน้ำ ยี่ห้อทดสอบ\nรุ่นสำหรับการวิเคราะห์ในห้องปฏิบัติการ'
        const drawn = []
        const originalDraw = pdf.BodCodPdfLayout.prototype.drawText
        pdf.BodCodPdfLayout.prototype.drawText = function (value, x, y, options = {}) {
          drawn.push({ value, y, page: this.pdfDoc.getPageCount(), right: x + this.textWidth(value, options.size, options.bold) })
          return originalDraw.call(this, value, x, y, options)
        }
        let bytes
        try {
          bytes = await pdf.createBodCodReportPdf({ ...page.mapBodCodReportDetail(fixture), analysisMethod, deviceBrand })
        } finally { pdf.BodCodPdfLayout.prototype.drawText = originalDraw }
        const start = drawn.findIndex((item) => item.value === 'วิธีวิเคราะห์ทดสอบในห้องปฏิบัติการ :')
        const brand = drawn.findIndex((item) => item.value === 'รายละเอียดของเครื่องมือหรือเครื่องอุปกรณ์พิเศษฯ ยี่ห้อ (Brand) :')
        const end = drawn.findIndex((item) => item.value === 'รุ่น (Model) :')
        for (const [from, to, expected] of [[start, brand, analysisMethod], [brand, end, deviceBrand]]) {
          const lines = drawn.slice(from + 1, to)
          assert.ok(lines.length > 1)
          assert.equal(lines.map((item) => item.value).join('').replace(/\s/g, ''), expected.replace(/\s/g, ''))
          assert.ok(lines.every((item) => item.right <= 595.28 - 46 && item.y >= 42))
          const last = lines.at(-1)
          assert.ok(drawn[to].page > last.page || drawn[to].y <= last.y - 18)
        }
        if (process.env.BOD_COD_PDF_DIR) await writeFile(join(process.env.BOD_COD_PDF_DIR, `analysis-${repeats}.pdf`), bytes)
      }
    })
    await t.test('business activity wraps without overlapping later fields, tables or signatures', async () => {
      globalThis.fetch = async (url) => new Response(await readFile(new URL(`../assets/fonts/${String(url).includes('-Bold') ? 'THSarabunNew-Bold.ttf' : 'THSarabunNew.ttf'}`, import.meta.url)))
      const longActivity = 'ผลิตสารเคมีสำหรับใช้ในอุตสาหกรรมและผลิตภัณฑ์พลาสติก รวมถึงการแปรรูปวัตถุดิบและการบำบัดน้ำเสียจากกระบวนการผลิต'
      for (const [name, businessActivity] of [
        ['short', 'ผลิตไฟฟ้า'], ['empty', ''], ['long', longActivity],
        ['newlines', 'ผลิตไฟฟ้า\nบำบัดน้ำเสีย'], ['overflow', longActivity.repeat(15)],
      ]) {
        const drawn = []
        const originalDrawText = pdf.BodCodPdfLayout.prototype.drawText
        pdf.BodCodPdfLayout.prototype.drawText = function (value, x, y, options = {}) {
          drawn.push({ value, x, y, page: this.pdfDoc.getPageCount(), right: x + this.textWidth(value, options.size, options.bold) })
          return originalDrawText.call(this, value, x, y, options)
        }
        let bytes
        try {
          bytes = await pdf.createBodCodReportPdf({ ...page.mapBodCodReportDetail(fixture), businessActivity })
        } finally {
          pdf.BodCodPdfLayout.prototype.drawText = originalDrawText
        }
        const start = drawn.findIndex((item) => item.value === 'ประกอบกิจการ :')
        const expectedRightColumnX = 46 + ((595.28 - 46 - 46) * 0.55) - 37.5 + 8
        for (const label of ['ประกอบกิจการ :', 'ทะเบียนเจ้าหน้าที่ :', 'เลขที่ใบรายงานผลวิเคราะห์ :', 'หมายเลขเครื่อง (Serial No.) :']) {
          assert.ok(Math.abs(drawn.find((item) => item.value === label).x - expectedRightColumnX) < 0.01, `${label} moves left by 37.5pt`)
        }
        const end = drawn.findIndex((item) => item.value === 'สถานที่ตั้ง :')
        const activityLines = drawn.slice(start + 1, end)
        assert.equal(activityLines.map((item) => item.value).join('').replace(/\s/g, ''), businessActivity.replace(/\s/g, ''), name)
        if (['long', 'newlines', 'overflow'].includes(name)) assert.ok(activityLines.length > 1, name)
        else assert.equal(activityLines.length, 1, name)
        for (const item of activityLines) {
          assert.ok(item.right <= 595.28 - 46, `${name}: activity must fit column`)
          assert.ok(item.y >= 42, `${name}: activity must fit page`)
        }
        const last = activityLines.at(-1)
        const address = drawn[end]
        assert.ok(address.page > last.page || address.y <= last.y - 18, `${name}: address must follow activity`)
        const signature = drawn.find((item) => item.value === 'ผู้รายงานผลการทดสอบ')
        const finalNote = drawn.find((item) => item.value === 'การปัดเศษ ให้เป็นไปตาม มอก.929-2533')
        assert.ok(signature.page > finalNote.page || signature.y <= finalNote.y - 28, `${name}: signature must follow notes`)
        if (signature.page > 1) {
          const expectedY = signature.page > finalNote.page ? 841.89 - 42 - 28 : finalNote.y - 14 - 28
          assert.ok(Math.abs(signature.y - expectedY) < 1, `${name}: signature must flow with content`)
        }
        assert.ok(drawn.every((item) => item.y >= 42), `${name}: all content must fit pages`)
        const doc = await PDFDocument.load(bytes)
        if (name === 'short' || name === 'empty') assert.equal(doc.getPageCount(), 1)
        if (name === 'overflow') assert.ok(doc.getPageCount() > 1)
        if (process.env.BOD_COD_PDF_DIR) await writeFile(join(process.env.BOD_COD_PDF_DIR, `activity-${name}.pdf`), bytes)
      }
    })
  } finally {
    globalThis.fetch = originalFetch
    await server.close()
    await rm(cacheDir, { recursive: true, force: true })
  }
})
