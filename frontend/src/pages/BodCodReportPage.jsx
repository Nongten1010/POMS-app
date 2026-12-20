import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Alert,
  Badge,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Drawer,
  Grid,
  IconButton,
  MenuItem,
  Paper,
  Popover,
  Snackbar,
  Stack,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Typography,
} from '@mui/material'
import CloseIcon from '@mui/icons-material/Close'
import DeleteIcon from '@mui/icons-material/Delete'
import DescriptionIcon from '@mui/icons-material/Description'
import HistoryIcon from '@mui/icons-material/History'
import LinkIcon from '@mui/icons-material/Link'
import WarningAmberIcon from '@mui/icons-material/WarningAmber'
import { DataGrid } from '@mui/x-data-grid'
import { DatePicker, LocalizationProvider, TimePicker } from '@mui/x-date-pickers'
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs'
import dayjs from 'dayjs'
import 'dayjs/locale/th'
import OfficerStatisticsPanel from '../components/OfficerStatisticsPanel'
import locationOptions from '../option/locationOptions.json'
import { calculateBodCodErrorValue, formatBodCodStandardDeviation, getBodCodStandardDeviation } from '../utils/bodCodDeviationCriteria'
import { createBodCodReportPdf, createBodCodResultNoticePdf, getBodCodNoticeContactLines, getBodCodResultNoticeSigners, getBodCodNoticeSignatureLayout } from '../utils/bodCodReportPdf'
import { formatFactoryAddress } from '../utils/factoryAddress.mjs'
import { countPendingBodCodReports, findPendingBodCodReport, getBodCodActions, getBodCodConflictAction, getBodCodIdentity, getBodCodParameters, getBodCodPeriod, getBodCodPeriodLabel, getBodCodSequenceLabel, getBodCodStatus, getBodCodSubmissionError, hasBodCodIdentityChanged } from '../utils/bodCodReportRules'
import { bodCodDeviationReportsApiBaseUrl, cancelBodCodReport, readBodCodApiResponse } from '../utils/bodCodReportApi'

dayjs.locale('th')

const appBarHeight = {
  xs: 64,
  md: 72,
}

const bodCodProvinceRegionMap = Object.fromEntries(
  locationOptions.provinces.flatMap((province) => [
    [province.value, province.region],
    [province.label, province.region],
  ]),
)

const operatorSubMenus = [
  { value: 'factories', label: 'รายชื่อโรงงาน' },
  { value: 'history', label: 'ประวัติการรายงาน' },
]

const officerSubMenus = [
  { value: 'factories', label: 'รายชื่อโรงงาน' },
  { value: 'reports', label: 'รายการส่งแบบรายงาน' },
  { value: 'statistics', label: 'สถิติข้อมูล' },
]

const currentBuddhistYear = getBodCodPeriod().year

const tableActionStackSx = {
  alignItems: 'center',
  flexWrap: 'nowrap',
  height: 'auto',
  '& .MuiButton-root': {
    alignSelf: 'center',
    minHeight: 30,
    height: 30,
    whiteSpace: 'nowrap',
  },
}

const borderedTableSx = {
  '& th, & td': {
    borderRight: 1,
    borderBottom: 1,
    borderColor: 'divider',
  },
  '& th:last-of-type, & td:last-of-type': {
    borderRight: 0,
  },
  '& tbody tr:last-of-type td': {
    borderBottom: 0,
  },
}

const statusChipColors = {
  REVISION_REQUESTED: '#f97316',
  SUBMITTED: '#2563eb',
  REVISED_PENDING_REVIEW: '#2563eb',
  WAITING_RESULT_NOTICE: '#2563eb',
  WAITING_REVIEW: '#7c3aed',
  WAITING_APPROVAL: '#7c3aed',
  APPROVED: '#16a34a',
  REJECTED: '#dc2626',
  CANCELLED: '#dc2626',
}

function StatusChip({ value, statusCode }) {
  if (value === '-') {
    return <Typography variant="body2">-</Typography>
  }

  const color = statusChipColors[getBodCodStatus({ statusCode, status: value })]
  return (
    <Chip
      size="small"
      label={value || '-'}
      variant={color ? 'filled' : 'outlined'}
      sx={color ? { bgcolor: color, borderColor: color, color: '#ffffff', fontWeight: 500 } : undefined}
    />
  )
}

function hasBodCodParameter(parameters = '') {
  return getBodCodParameters(parameters).length > 0
}


function toNumberOrNull(value) {
  if (value === '' || value === undefined || value === null) {
    return null
  }

  const numericValue = Number(value)
  return Number.isFinite(numericValue) ? numericValue : null
}

function formatThaiDateValue(value) {
  if (!value) return '-'

  if (typeof value === 'string' && /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(value)) {
    return value
  }

  const parsedDate = new Date(value)
  if (Number.isNaN(parsedDate.getTime())) {
    return value
  }

  const day = String(parsedDate.getDate()).padStart(2, '0')
  const month = String(parsedDate.getMonth() + 1).padStart(2, '0')
  const year = parsedDate.getFullYear() + 543

  return `${day}/${month}/${year}`
}

function formatApiDateValue(value) {
  if (!value) return null

  if (typeof value === 'string') {
    const thaiDateMatch = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
    if (thaiDateMatch) {
      const [, day, month, year] = thaiDateMatch
      const christianYear = Number(year) > 2400 ? Number(year) - 543 : Number(year)

      return `${christianYear}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    }

    const isoDateMatch = value.match(/^(\d{4})-(\d{2})-(\d{2})/)
    if (isoDateMatch) {
      return `${isoDateMatch[1]}-${isoDateMatch[2]}-${isoDateMatch[3]}`
    }
  }

  const parsedDate = new Date(value)
  if (Number.isNaN(parsedDate.getTime())) {
    return null
  }

  const year = parsedDate.getFullYear()
  const month = String(parsedDate.getMonth() + 1).padStart(2, '0')
  const day = String(parsedDate.getDate()).padStart(2, '0')

  return `${year}-${month}-${day}`
}

function getBodCodDatePickerValue(value) {
  if (!value) return null
  if (dayjs.isDayjs(value)) return value.isValid() ? value : null

  if (typeof value === 'string') {
    const thaiDateMatch = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
    if (thaiDateMatch) {
      const [, day, month, year] = thaiDateMatch
      const christianYear = Number(year) > 2400 ? Number(year) - 543 : Number(year)
      const parsedDate = dayjs(new Date(christianYear, Number(month) - 1, Number(day)))

      return parsedDate.isValid() ? parsedDate : null
    }
  }

  const parsedDate = dayjs(value)
  return parsedDate.isValid() ? parsedDate : null
}

function getBodCodTimePickerValue(value) {
  if (!value) return null
  if (dayjs.isDayjs(value)) return value.isValid() ? value : null

  const timeMatch = String(value).match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/)
  if (!timeMatch) return null

  const [, hour, minute] = timeMatch
  const parsedTime = dayjs(new Date(2000, 0, 1, Number(hour), Number(minute)))

  return parsedTime.isValid() ? parsedTime : null
}

function normalizeBodCodStatusHistory(detail = {}) {
  const history = detail.statusHistory ?? detail.history ?? detail.workflowHistory ?? detail.events

  if (Array.isArray(history)) {
    return history.map((item, index) => ({
      ...item,
      id: item.id ?? `${item.status ?? item.statusLabel ?? 'status'}-${index}`,
      status: item.status ?? '',
      statusLabel: item.statusLabel ?? item.status ?? '',
      note: item.note ?? null,
      changedAt: item.changedAt ?? item.date ?? null,
      changedDate: item.changedDate ?? null,
      changedBy: item.changedBy ?? item.changedByName ?? item.recorderName ?? null,
      changedById: item.changedById ?? null,
    }))
  }

  return []
}

function mapBodCodFactoryRow(row = {}, index = 0) {
  const measurementPoints = Array.isArray(row.measurementPoints)
    ? row.measurementPoints.map((point, pointIndex) => ({
        ...point,
        id: point.id ?? point.connectedMeasurementPointId ?? point.stationId ?? `point-${index}-${pointIndex}`,
        code: point.code ?? point.pointCode ?? point.stationId ?? '',
        name: point.name ?? point.pointName ?? '',
        type: point.type ?? point.systemType ?? point.pointType ?? '',
        parameters: point.parameters ?? (Array.isArray(point.parameterCodes) ? point.parameterCodes.join(', ') : ''),
        round1Status:
          point.round1Status ??
          point.reportSlots?.find((slot) => Number(slot.roundNo) === 1)?.statusLabel ??
          'ยังไม่ยื่น',
        round2Status:
          point.round2Status ??
          point.reportSlots?.find((slot) => Number(slot.roundNo) === 2)?.statusLabel ??
          'ยังไม่ยื่น',
      }))
    : []

  return {
    ...row,
    id: row.id ?? row.factoryId ?? row.newRegistrationNo ?? `factory-${index + 1}`,
    factoryId: row.factoryId ?? row.id ?? '',
    factoryName: row.factoryName ?? '',
    factoryRegistration: row.factoryRegistration ?? row.newRegistrationNo ?? '',
    newRegistrationNo: row.newRegistrationNo ?? row.factoryRegistration ?? '',
    oldRegistrationNo: row.oldRegistrationNo ?? '',
    industryType: row.industryType ?? '',
    province: row.province ?? row.provinceName ?? '',
    provinceName: row.provinceName ?? row.province ?? '',
    regionName: row.regionName ?? row.regionCode ?? row.region ?? '',
    regionCode: row.regionCode ?? row.regionName ?? row.region ?? '',
    monitoringPointCount: Number(row.monitoringPointCount ?? measurementPoints.length),
    measurementPoints,
  }
}

const operatorPendingStatusCodes = [
  'SUBMITTED',
  'REVISED_PENDING_REVIEW',
  'WAITING_RESULT_NOTICE',
  'WAITING_REVIEW',
  'WAITING_APPROVAL',
]

function getBodCodDisplayStatus(row = {}, { isOperatorView = false } = {}) {
  if (isOperatorView && operatorPendingStatusCodes.includes(row.statusCode)) {
    return 'รอพิจารณา'
  }

  return row.status ?? row.statusLabel ?? row.statusCode ?? ''
}

function mapBodCodReportRow(row = {}, index = 0, options = {}) {
  const reportRoundNo = row.reportRoundNo ?? row.roundNo
  const displayStatus = getBodCodDisplayStatus(row, options)

  return {
    ...row,
    id: row.id ?? row.reportId ?? `report-${index + 1}`,
    factoryName: row.factoryName ?? '',
    factoryRegistration: row.factoryRegistration ?? row.factoryRegistrationNo ?? row.newRegistrationNo ?? '',
    province: row.province ?? row.provinceName ?? '',
    provinceName: row.provinceName ?? row.province ?? '',
    regionName: row.regionName ?? row.regionCode ?? row.region ?? '',
    regionCode: row.regionCode ?? row.regionName ?? row.region ?? '',
    monitoringPointCode: row.monitoringPointCode ?? row.pointCode ?? '',
    monitoringPointName: row.monitoringPointName ?? row.pointName ?? '',
    reportRound: getBodCodPeriodLabel(reportRoundNo),
    roundNo: String(reportRoundNo ?? '').trim(),
    year: row.year ?? row.reportYear ?? currentBuddhistYear,
    reportNo: row.reportNo ?? '-',
    submittedDate: row.submittedDate ?? formatThaiDateValue(row.submittedAt),
    reviewedDate: row.reviewedDate ?? formatThaiDateValue(row.reviewedAt),
    status: displayStatus,
    statusCode: row.statusCode ?? '',
    statusLabel: displayStatus || row.statusLabel || row.status || '',
    statusHistory: normalizeBodCodStatusHistory(row),
    revisionNote: row.revisionNote ?? row.officerNote ?? row.revisionReason ?? '',
  }
}

function mapBodCodReportDetail(detail = {}, row = {}, options = {}) {
  const mappedRow = mapBodCodReportRow({ ...row, ...detail }, 0, options)
  const parameter = detail.selectedParameterCode ?? row.selectedParameterCode ?? row.parameter ?? ''
  const measurements = Array.isArray(detail.measurements) ? detail.measurements : []
  const measurementRows = measurements.map((measurement, index) => ({
    id: measurement.id ?? `measurement-${index + 1}`,
    sampleDate: formatThaiDateValue(measurement.sampleDate),
    sampleTime: measurement.sampleTime ?? '',
    deviceValue: measurement.deviceValueMgLText ?? String(measurement.deviceValueMgL ?? ''),
    labValue: measurement.labValueMgL ?? '',
    errorValue: calculateBodCodErrorValue(parameter, measurement.deviceValueMgL, measurement.labValueMgL),
    standardErrorValue: getBodCodStandardDeviation(parameter, measurement.labValueMgL) ?? '',
  }))

  return {
    ...mappedRow,
    factoryId: detail.factoryId ?? row.factoryId ?? '',
    monitoringPointId: detail.monitoringPointId ?? detail.connectedMeasurementPointId ?? row.monitoringPointId ?? row.connectedMeasurementPointId,
    businessActivity: detail.businessActivity ?? row.businessActivity ?? '',
    factoryAddress: detail.factoryAddress ?? row.factoryAddress ?? '',
    wastewaterFlow: detail.wastewaterFlowM3PerHour ?? row.wastewaterFlow ?? '',
    samplerName: detail.samplerName ?? row.samplerName ?? '',
    officerRegistration: detail.officerRegistrationNo ?? row.officerRegistration ?? '',
    laboratoryName: detail.laboratoryName ?? row.laboratoryName ?? '',
    laboratoryRegistration: detail.laboratoryRegistrationNo ?? row.laboratoryRegistration ?? '',
    labReportNo: detail.labReportNo ?? row.labReportNo ?? '',
    analysisMethod: detail.analysisMethod ?? row.analysisMethod ?? '',
    deviceBrand: detail.deviceBrand ?? row.deviceBrand ?? '',
    deviceModel: detail.deviceModel ?? row.deviceModel ?? '',
    serialNo: detail.deviceSerialNo ?? row.serialNo ?? '',
    parameter,
    reporterName: detail.reporterName ?? row.reporterName ?? '',
    reporterPosition: detail.reporterPosition ?? row.reporterPosition ?? '',
    measurementRows,
    measurements,
    attachments: Array.isArray(detail.attachments) ? detail.attachments : [],
    statusHistory: normalizeBodCodStatusHistory(detail).length ? normalizeBodCodStatusHistory(detail) : mappedRow.statusHistory,
    allowedActions: Array.isArray(detail.allowedActions) ? detail.allowedActions : [],
    currentStep: detail.currentStep ?? null,
    steps: Array.isArray(detail.steps) ? detail.steps : [],
    resultNoticeContact: detail.resultNoticeContact,
    resultNotice: detail.resultNotice ?? row.resultNotice ?? null,
  }
}

function isBodCodLocalFile(file) {
  return typeof File !== 'undefined' && file instanceof File
}

async function uploadBodCodAttachmentFile(file, accessToken) {
  const formData = new FormData()
  formData.append('file', file)

  const result = await fetch(`${bodCodDeviationReportsApiBaseUrl}/attachments`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: formData,
  })
  const response = await readBodCodApiResponse(result, 'อัปโหลดไฟล์แนบไม่สำเร็จ')

  return response?.data ?? {}
}

async function buildBodCodAttachmentMetadata(files = [], attachmentType, accessToken) {
  const metadataList = await Promise.all(
    files.map(async (file) => (isBodCodLocalFile(file) ? uploadBodCodAttachmentFile(file, accessToken) : file)),
  )

  return metadataList.map((file) => ({
    attachmentType,
    originalFileName: file.originalFileName ?? file.name ?? '',
    storedFileName: file.storedFileName ?? null,
    mimeType: file.mimeType ?? file.type ?? null,
    fileSize: file.fileSize ?? file.size ?? null,
    storagePath: file.storagePath ?? null,
  }))
}

async function buildBodCodReportPayload(report = {}, accessToken = '') {
  if (report.mode === 'edit' && hasBodCodIdentityChanged(report, report.originalIdentity)) {
    throw new Error('ไม่สามารถเปลี่ยนข้อมูลอ้างอิงของคำขอเดิมได้')
  }
  const measurementRows = Array.isArray(report.measurementRows) ? report.measurementRows : []
  const attachmentFiles = report.attachmentFiles ?? {}
  const attachments = [
    ...(await buildBodCodAttachmentMetadata(attachmentFiles.samplePhotos ?? [], 'SAMPLE_PHOTO', accessToken)),
    ...(await buildBodCodAttachmentMetadata(attachmentFiles.devicePhotos ?? [], 'DEVICE_PHOTO', accessToken)),
    ...(await buildBodCodAttachmentMetadata(attachmentFiles.labReports ?? [], 'LAB_REPORT', accessToken)),
  ]
  const selectedParameterCode = report.parameter ?? report.selectedParameterCode ?? ''

  return {
    reportRoundNo: Number(report.roundNo ?? report.reportRoundNo ?? String(report.reportRound ?? '').replace('ครั้งที่ ', '')) || null,
    reportYear: Number(report.year ?? report.reportYear) || currentBuddhistYear,
    factoryId: report.factoryId ?? report.id ?? '',
    factoryName: report.factoryName ?? '',
    factoryRegistrationNo: report.factoryRegistration ?? report.factoryRegistrationNo ?? '',
    businessActivity: report.businessActivity ?? null,
    factoryAddress: report.factoryAddress ?? null,
    provinceName: report.province ?? report.provinceName ?? null,
    connectedMeasurementPointId: report.monitoringPointId ?? report.connectedMeasurementPointId ?? report.pointId ?? null,
    pointCode: report.monitoringPointCode ?? report.pointCode ?? '',
    pointName: report.monitoringPointName ?? report.pointName ?? '',
    wastewaterFlowM3PerHour: toNumberOrNull(report.wastewaterFlow),
    samplerName: report.samplerName ?? null,
    officerRegistrationNo: report.officerRegistration ?? null,
    laboratoryName: report.laboratoryName ?? null,
    laboratoryRegistrationNo: report.laboratoryRegistration ?? null,
    labReportNo: report.labReportNo ?? null,
    analysisMethod: report.analysisMethod ?? null,
    deviceBrand: report.deviceBrand ?? null,
    deviceModel: report.deviceModel ?? null,
    deviceSerialNo: report.serialNo ?? null,
    selectedParameterCode,
    reporterName: report.reporterName ?? null,
    reporterPosition: report.reporterPosition ?? null,
    revisionNote: report.revisionNote ?? undefined,
    measurements: measurementRows.map((measurement) => ({
      sampleDate: formatApiDateValue(measurement.sampleDate),
      sampleTime: measurement.sampleTime || null,
      deviceValueMgL: String(measurement.deviceValue ?? '').trim(),
      labValueMgL: toNumberOrNull(measurement.labValue),
      standardDeviationMgL: getBodCodStandardDeviation(selectedParameterCode, measurement.labValue),
    })),
    attachments,
  }
}

function buildBodCodResultNoticePayload(noticeForm = {}) {
  const checkedParameters = Array.isArray(noticeForm.checkedParameters)
    ? noticeForm.checkedParameters
    : [noticeForm.checkedParameters]
  const uniqueCheckedParameters = [...new Set(checkedParameters.map((value) => String(value ?? '').trim()).filter(Boolean))]

  return {
    reportCorrectness: noticeForm.reportCorrectness ?? '',
    checkedParameters: uniqueCheckedParameters,
    reviewResult: noticeForm.reviewResult ?? '',
    comment: String(noticeForm.comment ?? '').trim() || null,
    inspectorName: String(noticeForm.inspectorName ?? '').trim(),
    inspectorPosition: String(noticeForm.inspectorPosition ?? '').trim(),
  }
}

function PaperLine({ children, minWidth = 160 }) {
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-block',
        minWidth,
        borderBottom: '1px dotted #222',
        px: 0.5,
        minHeight: 20,
      }}
    >
      {children}
    </Box>
  )
}

function getBodCodAttachmentUrl(file = {}) {
  const rawUrl =
    file.url ??
    file.downloadUrl ??
    file.fileUrl ??
    file.publicUrl ??
    file.signedUrl ??
    file.storageUrl ??
    file.storagePath ??
    file.filePath ??
    file.path ??
    ''

  if (!rawUrl) {
    return ''
  }

  if (/^https?:\/\//i.test(rawUrl)) {
    return rawUrl
  }

  const normalizedPath = rawUrl.startsWith('/') ? rawUrl : `/${rawUrl}`

  return import.meta.env.DEV ? normalizedPath : `https://d-poms.diw.go.th${normalizedPath}`
}

function buildBodCodPaperAttachmentFile(file = {}, index = 0) {
  return {
    id: file.id ?? `${getAttachmentFileName(file)}-${index}`,
    name: getAttachmentFileName(file),
    url: getBodCodAttachmentUrl(file),
  }
}

const bodCodAttachmentGroupDefinitions = [
  { key: 'samplePhotos', title: 'ภาพถ่ายขณะเก็บตัวอย่าง' },
  { key: 'devicePhotos', title: 'ภาพหน้าเครื่องมือตรวจวัดที่แสดง ณ เวลาที่เก็บตัวอย่าง' },
  { key: 'labReports', title: 'รายงานผลจากห้องปฏิบัติการ' },
]

function isBodCodImageAttachment(file = {}) {
  const type = file.type ?? file.fileType ?? file.mimeType ?? ''
  const name = getAttachmentFileName(file)
  const url = getBodCodAttachmentUrl(file)

  return type.startsWith('image/') || /\.(png|jpe?g|webp)(\?.*)?$/i.test(`${name} ${url}`)
}

function getBodCodAttachmentPanelGroups(report = {}) {
  const attachmentFiles = getBodCodAttachmentFiles(report)

  return bodCodAttachmentGroupDefinitions
    .map((group) => ({
      title: group.title,
      items: (attachmentFiles[group.key] ?? [])
        .filter((file) => !isBodCodImageAttachment(file))
        .map((file, index) => {
          const url = getBodCodAttachmentUrl(file)
          const name = getAttachmentFileName(file)

          return {
            id: file.id ?? `${group.key}-${name || url || index}`,
            label: name || url || '-',
            url,
            file,
            type: url && !name ? 'link' : 'file',
          }
        })
        .filter((item) => item.label && item.label !== '-'),
    }))
    .filter((group) => group.items.length)
}

function openBodCodAttachmentItem(item = {}) {
  let url = item.url
  let shouldRevoke = false

  if (!url && typeof File !== 'undefined' && item.file instanceof File) {
    url = URL.createObjectURL(item.file)
    shouldRevoke = true
  }

  if (!url) {
    return
  }

  window.open(url, '_blank', 'noopener,noreferrer')

  if (shouldRevoke) {
    window.setTimeout(() => URL.revokeObjectURL(url), 30000)
  }
}

function BodCodPaperShell({ children }) {
  return (
    <Paper
      elevation={0}
      sx={{
        width: 794,
        minHeight: 1123,
        mx: 'auto',
        p: '42px 56px',
        color: '#000',
        bgcolor: '#fff',
        fontFamily: 'Kanit, sans-serif',
        fontSize: 14,
        lineHeight: 1.8,
      }}
    >
      {children}
    </Paper>
  )
}

function BodCodAttachmentPreviewFile({ file }) {
  if (!file?.name) {
    return <Typography sx={{ fontSize: 13 }}>-</Typography>
  }

  return file.url ? (
    <Typography
      component="a"
      href={file.url}
      download={file.name}
      target="_blank"
      rel="noreferrer"
      sx={{
        color: 'primary.main',
        cursor: 'pointer',
        fontSize: 13,
        textDecoration: 'underline',
        overflowWrap: 'anywhere',
      }}
    >
      {file.name}
    </Typography>
  ) : (
    <Typography sx={{ fontSize: 13 }}>{file.name}</Typography>
  )
}

function BodCodAttachmentPreviewTable({ title, files }) {
  return (
    <TableContainer sx={{ border: '1px solid #555' }}>
      <Table
        size="small"
        sx={{
          '& th, & td': {
            border: '1px solid #555',
            p: 1,
            fontSize: 13,
            color: '#000',
            verticalAlign: 'top',
          },
          '& th': {
            fontWeight: 700,
          },
        }}
      >
        <TableHead>
          <TableRow>
            <TableCell sx={{ width: 64 }}>ลำดับ</TableCell>
            <TableCell>{title}</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {files.length > 0 ? (
            files.map((file, index) => (
              <TableRow key={file.id}>
                <TableCell>{index + 1}</TableCell>
                <TableCell>
                  <BodCodAttachmentPreviewFile file={file} />
                </TableCell>
              </TableRow>
            ))
          ) : (
            <TableRow>
              <TableCell colSpan={2}>-</TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </TableContainer>
  )
}

function parseReportHistoryDate(value) {
  if (!value) return null

  if (typeof value === 'string') {
    const thaiDateMatch = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
    if (thaiDateMatch) {
      const [, day, month, year] = thaiDateMatch
      const christianYear = Number(year) > 2400 ? Number(year) - 543 : Number(year)

      return new Date(christianYear, Number(month) - 1, Number(day))
    }

    const isoDateMatch = value.match(/^(\d{4})-(\d{2})-(\d{2})/)
    if (isoDateMatch) {
      const [, year, month, day] = isoDateMatch

      return new Date(Number(year), Number(month) - 1, Number(day))
    }
  }

  const date = new Date(value)

  return Number.isNaN(date.getTime()) ? null : date
}

function formatReportHistoryDate(value) {
  const parsedDate = parseReportHistoryDate(value)
  if (!parsedDate) return '-'

  const day = String(parsedDate.getDate()).padStart(2, '0')
  const month = String(parsedDate.getMonth() + 1).padStart(2, '0')
  const year = parsedDate.getFullYear() + 543

  return `${day}/${month}/${year}`
}

function formatReportHistoryDuration(startValue, endValue, fallbackValue) {
  if (fallbackValue) return fallbackValue

  const startDate = parseReportHistoryDate(startValue)
  const endDate = parseReportHistoryDate(endValue)
  if (!startDate || !endDate) return ''

  const diffMs = Math.max(0, endDate.getTime() - startDate.getTime())
  const totalDays = Math.max(1, Math.ceil(diffMs / 86_400_000))

  return `${totalDays} วัน`
}

function getReportStatusHistoryItems(history = []) {
  return history
    .filter(Boolean)
    .map((item, index) => ({
      ...item,
      __index: index,
      __date: item.changedAt ?? item.changedDate ?? item.date ?? null,
    }))
    .sort((a, b) => {
      const dateA = parseReportHistoryDate(a.__date)?.getTime() ?? 0
      const dateB = parseReportHistoryDate(b.__date)?.getTime() ?? 0

      if (dateA !== dateB) {
        return dateA - dateB
      }

      return a.__index - b.__index
    })
}

function buildFallbackReportStatusHistory(report = {}) {
  const safeReport = report ?? {}

  if (Array.isArray(safeReport.statusHistory) && safeReport.statusHistory.length > 0) {
    return safeReport.statusHistory
  }

  return []
}

function getLatestReportRevisionMessage(report = {}) {
  const safeReport = report ?? {}

  if (safeReport.revisionNote || safeReport.officerNote) {
    return safeReport.revisionNote ?? safeReport.officerNote
  }

  const history = Array.isArray(safeReport.statusHistory) ? safeReport.statusHistory : []
  const revisionItem = [...history].reverse().find((item) => item.statusLabel === 'รอโรงงานแก้ไข')

  return revisionItem?.note ?? ''
}

function ReportStatusHistoryContent({ history = [] }) {
  const items = useMemo(() => getReportStatusHistoryItems(history), [history])

  return (
    items.length ? (
      <Stack spacing={0}>
        {items.map((item, index) => {
          const nextItem = items[index + 1]
          const duration = formatReportHistoryDuration(
            item.__date,
            nextItem?.__date,
            item.durationLabel ?? item.durationText ?? item.duration,
          )
          const note = item.revisionReason ?? item.officerNote ?? item.note ?? ''
          const title = `${item.statusLabel ?? item.status ?? '-'}${duration ? ` (${duration})` : ''}`

          return (
            <Box
              key={item.id ?? `${item.statusLabel ?? 'status'}-${index}`}
              sx={{
                display: 'grid',
                gridTemplateColumns: '24px minmax(0, 1fr)',
                columnGap: 1.5,
              }}
            >
              <Box sx={{ position: 'relative', display: 'flex', justifyContent: 'center' }}>
                <Box
                  sx={{
                    width: 12,
                    height: 12,
                    mt: 0.75,
                    borderRadius: '50%',
                    bgcolor: 'primary.main',
                    border: 2,
                    borderColor: 'background.paper',
                    boxShadow: '0 0 0 1px',
                    color: 'primary.main',
                    zIndex: 1,
                  }}
                />
                {index < items.length - 1 ? (
                  <Box
                    sx={{
                      position: 'absolute',
                      top: 22,
                      bottom: 0,
                      width: 2,
                      bgcolor: 'divider',
                    }}
                  />
                ) : null}
              </Box>
              <Box sx={{ pb: index < items.length - 1 ? 2.5 : 0 }}>
                <Typography sx={{ fontWeight: 600 }}>{title}</Typography>
                {note ? (
                  <Typography variant="body2" sx={{ mt: 0.75, whiteSpace: 'pre-line' }}>
                    หมายเหตุ: {note}
                  </Typography>
                ) : null}
                <Stack spacing={0.25} sx={{ mt: note ? 1.5 : 0.75 }}>
                  <Typography variant="body2" color="text.secondary">
                    วันที่: {item.changedDate ?? formatReportHistoryDate(item.__date)}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    ผู้บันทึก: {item.changedByName ?? item.changedBy ?? item.recorderName ?? '-'}
                  </Typography>
                </Stack>
              </Box>
            </Box>
          )
        })}
      </Stack>
    ) : (
      <Typography variant="body2" color="text.secondary">
        ไม่มีประวัติสถานะ
      </Typography>
    )
  )
}

function BodCodPaperDocument({ report }) {
  const rowsForPaper = report.measurementRows?.length
    ? report.measurementRows
    : [{ id: 'empty-1' }]
  const sequenceLabel = getBodCodSequenceLabel(report)
  const selectedParameters = Array.isArray(report.parameter) ? report.parameter : [report.parameter].filter(Boolean)
  const attachmentFiles = getBodCodAttachmentFiles(report)
  const attachmentSections = [
    {
      key: 'samplePhotos',
      title: 'ภาพถ่ายขณะเก็บตัวอย่าง',
      files: attachmentFiles.samplePhotos.map(buildBodCodPaperAttachmentFile),
    },
    {
      key: 'devicePhotos',
      title: 'ภาพหน้าเครื่องมือตรวจวัดที่แสดง ณ เวลาที่เก็บตัวอย่าง',
      files: attachmentFiles.devicePhotos.map(buildBodCodPaperAttachmentFile),
    },
    {
      key: 'labReports',
      title: 'รายงานผลจากห้องปฏิบัติการ',
      files: attachmentFiles.labReports.map(buildBodCodPaperAttachmentFile),
    },
  ]

  return (
    <Stack spacing={2} sx={{ alignItems: 'center' }}>
      <BodCodPaperShell>
        <Stack spacing={1.6}>
          <Box sx={{ textAlign: 'center' }}>
            <Typography sx={{ fontWeight: 700, fontSize: 14 }}>
              แบบรายงานผลการตรวจสอบความคลาดเคลื่อนของเครื่องมือหรือเครื่องอุปกรณ์พิเศษ
            </Typography>
            <Typography sx={{ fontWeight: 700, fontSize: 14 }}>
              และเครื่องมือหรือเครื่องอุปกรณ์เพิ่มเติม
            </Typography>
            <Typography sx={{ fontWeight: 700, fontSize: 14 }}>
              ครั้งที่ <PaperLine minWidth={160}>{sequenceLabel}</PaperLine>
            </Typography>
          </Box>

          <Box>
            ชื่อบริษัท : <PaperLine minWidth={330}>{report.factoryName}</PaperLine>
          </Box>
          <Box>
            เลขทะเบียนโรงงาน : <PaperLine minWidth={170}>{report.factoryRegistration}</PaperLine>
            ประกอบกิจการ : <PaperLine minWidth={220}>{report.businessActivity}</PaperLine>
          </Box>
          <Box>
            สถานที่ตั้ง : <PaperLine minWidth={520}>{formatFactoryAddress(report.factoryAddress)}</PaperLine>
          </Box>
          <Box>
            ปริมาณการระบายน้ำทิ้งขณะเก็บตัวอย่าง : <PaperLine minWidth={260}>{report.wastewaterFlow}</PaperLine> ลบ.ม./ชั่วโมง
          </Box>
          <Box>
            ผู้เก็บตัวอย่าง : <PaperLine minWidth={245}>{report.samplerName}</PaperLine>
            ทะเบียนเจ้าหน้าที่ : <PaperLine minWidth={180}>{report.officerRegistration}</PaperLine>
          </Box>
          <Box>
            หน่วยงาน/ชื่อห้องปฏิบัติการ : <PaperLine minWidth={420}>{report.laboratoryName}</PaperLine>
          </Box>
          <Box>
            ทะเบียนห้องปฏิบัติการ : <PaperLine minWidth={170}>{report.laboratoryRegistration}</PaperLine>
            เลขที่ใบรายงานผลวิเคราะห์ : <PaperLine minWidth={170}>{report.labReportNo}</PaperLine>
          </Box>
          <Box>
            วิธีวิเคราะห์ทดสอบในห้องปฏิบัติการ : <PaperLine minWidth={420}>{report.analysisMethod}</PaperLine>
          </Box>
          <Box>
            รายละเอียดของเครื่องมือหรือเครื่องอุปกรณ์พิเศษฯ : ยี่ห้อ (Brand) : <PaperLine minWidth={210}>{report.deviceBrand}</PaperLine>
          </Box>
          <Box>
            รุ่น (Model) : <PaperLine minWidth={210}>{report.deviceModel}</PaperLine>
            หมายเลขเครื่อง (Serial No.) : <PaperLine minWidth={200}>{report.serialNo}</PaperLine>
          </Box>
          <Box>
            รายการที่ตรวจสอบค่าความคลาดเคลื่อน :{' '}
            <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75, mr: 2 }}>
              <Box component="span" sx={{ width: 16, height: 16, border: '1px solid #333' }}>{selectedParameters.includes('BOD') ? '/' : ''}</Box>
              BOD
            </Box>
            <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75 }}>
              <Box component="span" sx={{ width: 16, height: 16, border: '1px solid #333' }}>{selectedParameters.includes('COD') ? '/' : ''}</Box>
              COD
            </Box>
          </Box>

          <TableContainer>
            <Table
              size="small"
              sx={{
                border: '1px solid #555',
                '& th, & td': {
                  border: '1px solid #555',
                  p: 0.65,
                  fontSize: 13,
                  color: '#000',
                  textAlign: 'center',
                  verticalAlign: 'middle',
                },
                '& th': {
                  bgcolor: '#c9c9c9',
                  fontWeight: 700,
                },
              }}
            >
              <TableHead>
                <TableRow>
                  {[
                    'วันที่เก็บตัวอย่าง',
                    'เวลาที่เก็บตัวอย่าง',
                    'ค่าที่เครื่องมือตรวจวัดได้ (มก./ลิตร) (M)',
                    'ค่าที่ห้องปฏิบัติการวิเคราะห์ได้ (มก./ลิตร) (T)',
                    'ค่าความคลาดเคลื่อน (มก./ลิตร) (E)',
                    'ค่าความคลาดเคลื่อนตามประกาศฯ (มก./ลิตร)',
                  ].map((column) => (
                    <TableCell key={column}>{column}</TableCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {rowsForPaper.map((row) => (
                  <TableRow key={row.id} sx={{ height: 88 }}>
                    <TableCell>{row.sampleDate}</TableCell>
                    <TableCell>{row.sampleTime}</TableCell>
                    <TableCell>{row.deviceValue}</TableCell>
                    <TableCell>{row.labValue}</TableCell>
                    <TableCell>{calculateBodCodErrorValue(report.parameter, row.deviceValue, row.labValue)}</TableCell>
                    <TableCell>{formatBodCodStandardDeviation(report.parameter, row.labValue)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>

          <Box sx={{ fontSize: 13 }}>
            <Box sx={{ fontWeight: 700 }}>หมายเหตุ</Box>
            <Box>1. คำนวณค่าความคลาดเคลื่อน โดยใช้สูตร E = M - T</Box>
            <Box>
              โดย E = ค่าความคลาดเคลื่อนของเครื่องตรวจวัดค่า BOD หรือเครื่องตรวจวัดค่า COD (มิลลิกรัมต่อลิตร)
            </Box>
            <Box>
              M = ผลการตรวจวัดค่า BOD หรือ COD ที่ได้จากเครื่องมือหรือเครื่องอุปกรณ์พิเศษขณะเก็บตัวอย่างน้ำ
            </Box>
            <Box>
              T = ผลการตรวจวัดค่า BOD หรือ COD ที่ได้จากห้องปฏิบัติการ (มิลลิกรัมต่อลิตร)
            </Box>
            <Box>2. ในกรณีที่ผลตรวจวัดค่า BOD หรือ COD น้อยกว่าขีดจำกัดในการวิเคราะห์ของห้องปฏิบัติการให้ใช้ค่าจริงที่วิเคราะห์ได้ในการคำนวณ</Box>
            <Box>3. การปัดเศษ ให้เป็นไปตาม มอก.929-2533</Box>
          </Box>

          <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 2 }}>
            <Box sx={{ width: 360, fontSize: 13, lineHeight: 1.8 }}>
              <Box>ผู้รายงานผลการทดสอบ <PaperLine minWidth={180}>{report.reporterName}</PaperLine></Box>
              <Box sx={{ textAlign: 'center' }}>(<PaperLine minWidth={250} />)</Box>
              <Box>ตำแหน่ง <PaperLine minWidth={250}>{report.reporterPosition}</PaperLine></Box>
              <Box>ลงวันที่ <PaperLine minWidth={230} /></Box>
            </Box>
          </Box>
        </Stack>
      </BodCodPaperShell>
      <BodCodPaperShell>
        <Stack spacing={2}>
          <Typography sx={{ textAlign: 'right', fontWeight: 700, fontSize: 14 }}>
            เอกสารแนบ
          </Typography>
          <Stack spacing={2}>
            {attachmentSections.map((section) => (
              <Box key={section.key}>
                <BodCodAttachmentPreviewTable title={section.title} files={section.files} />
              </Box>
            ))}
          </Stack>
        </Stack>
      </BodCodPaperShell>
    </Stack>
  )
}

function ReportPreviewDialog({
  open,
  report,
  mode = 'view',
  submitting = false,
  submitError = '',
  onClose,
  onSubmit,
  onRequestRevision,
  onReject,
  onApprove,
  actionContext,
}) {
  const actions = getBodCodActions(report ?? {}, actionContext)
  const [statusHistoryAnchorEl, setStatusHistoryAnchorEl] = useState(null)
  const [revisionDialogOpen, setRevisionDialogOpen] = useState(false)
  const [revisionOfficerNote, setRevisionOfficerNote] = useState('')
  const [revisionSubmitting, setRevisionSubmitting] = useState(false)
  const [revisionError, setRevisionError] = useState('')
  const [rejectConfirmOpen, setRejectConfirmOpen] = useState(false)
  const [pdfUrl, setPdfUrl] = useState('')
  const [pdfLoading, setPdfLoading] = useState(false)
  const [pdfError, setPdfError] = useState('')
  const [attachmentAnchorEl, setAttachmentAnchorEl] = useState(null)
  const statusHistory = report ? buildFallbackReportStatusHistory(report) : []
  const attachmentGroups = report ? getBodCodAttachmentPanelGroups(report) : []
  const attachmentCount = attachmentGroups.reduce((sum, group) => sum + group.items.length, 0)
  const attachmentPopoverOpen = Boolean(attachmentAnchorEl)
  const statusHistoryPopoverOpen = Boolean(statusHistoryAnchorEl)
  const reportStatusValues = [report?.status, report?.statusCode, report?.statusLabel].filter(Boolean)
  const isWaitingApproval = reportStatusValues.some((status) => ['WAITING_APPROVAL', 'รออนุมัติ'].includes(status))
  const isReadonlyViewDialog = mode === 'view'

  useEffect(() => {
    if (!open || !report) {
      return undefined
    }

    let active = true
    let nextUrl = ''

    Promise.resolve()
      .then(async () => {
        if (!active) return
        setPdfLoading(true)
        setPdfError('')
        const pdfBytes = await createBodCodReportPdf(report)
        if (!active) return
        nextUrl = URL.createObjectURL(new Blob([pdfBytes], { type: 'application/pdf' }))
        setPdfUrl((currentUrl) => {
          if (currentUrl) URL.revokeObjectURL(currentUrl)
          return nextUrl
        })
      })
      .catch((error) => {
        if (!active) return
        setPdfError(error instanceof Error ? error.message : 'สร้าง PDF ไม่สำเร็จ')
        setPdfUrl((currentUrl) => {
          if (currentUrl) URL.revokeObjectURL(currentUrl)
          return ''
        })
      })
      .finally(() => {
        if (active) setPdfLoading(false)
      })

    return () => {
      active = false
      if (nextUrl) URL.revokeObjectURL(nextUrl)
    }
  }, [open, report])

  const closePreviewDialog = () => {
    setRejectConfirmOpen(false)
    setStatusHistoryAnchorEl(null)
    setAttachmentAnchorEl(null)
    setPdfLoading(false)
    setPdfError('')
    setPdfUrl((currentUrl) => {
      if (currentUrl) URL.revokeObjectURL(currentUrl)
      return ''
    })
    onClose?.()
  }
  const closeRevisionDialog = () => {
    if (revisionSubmitting) {
      return
    }

    setRevisionDialogOpen(false)
    setRevisionOfficerNote('')
    setRevisionError('')
  }
  const requestRevisionReport = async () => {
    const officerNote = revisionOfficerNote.trim()

    if (!officerNote) {
      setRevisionError('กรุณาระบุรายละเอียดการแจ้งแก้ไข')
      return
    }

    setRevisionSubmitting(true)
    setRevisionError('')

    try {
      await onRequestRevision?.(report, officerNote)
      setRevisionSubmitting(false)
      setRevisionDialogOpen(false)
      setRevisionOfficerNote('')
      setRevisionError('')
    } catch (error) {
      setRevisionSubmitting(false)
      setRevisionError(error instanceof Error ? error.message : 'แจ้งแก้ไขไม่สำเร็จ')
    }
  }

  return (
    <>
      <Dialog open={open} onClose={closePreviewDialog} fullWidth maxWidth="lg">
        <DialogTitle
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 2,
            pr: 3,
          }}
        >
          <Typography component="span" variant="h6" sx={{ minWidth: 0 }}>
            แบบฟอร์มรายงานค่าความคลาดเคลื่อน BOD/COD
          </Typography>
          <Stack direction="row" spacing={1} sx={{ flexShrink: 0 }}>
            <Button
              variant="outlined"
              size="small"
              startIcon={<DescriptionIcon />}
              disabled={!report || attachmentCount === 0}
              onClick={(event) => setAttachmentAnchorEl(event.currentTarget)}
            >
              เอกสารแนบ{attachmentCount ? ` (${attachmentCount})` : ''}
            </Button>
            <Button
              variant="outlined"
              size="small"
              startIcon={<HistoryIcon />}
              disabled={!report}
              onClick={(event) => setStatusHistoryAnchorEl(event.currentTarget)}
            >
              ประวัติสถานะ
            </Button>
            {isReadonlyViewDialog ? (
              <IconButton aria-label="ปิด" onClick={closePreviewDialog} size="small">
                <CloseIcon />
              </IconButton>
            ) : null}
          </Stack>
        </DialogTitle>
        <Popover
          open={attachmentPopoverOpen}
          anchorEl={attachmentAnchorEl}
          onClose={() => setAttachmentAnchorEl(null)}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
          transformOrigin={{ vertical: 'top', horizontal: 'right' }}
          slotProps={{
            paper: {
              sx: {
                width: 380,
                maxWidth: 'calc(100vw - 32px)',
                maxHeight: 520,
                overflowY: 'auto',
                p: 2,
                borderRadius: 2,
                boxShadow: '0 18px 48px rgba(15, 23, 42, 0.18)',
              },
            },
          }}
        >
          <Stack spacing={1.5}>
            {attachmentGroups.length ? (
              attachmentGroups.map((group) => (
                <Box key={group.title}>
                  <Typography variant="subtitle2" sx={{ mb: 0.75, fontWeight: 700 }}>
                    {group.title}
                  </Typography>
                  <Stack spacing={0.5}>
                    {group.items.map((item) => (
                      <Button
                        key={item.id}
                        variant="text"
                        disabled={!item.url && !(typeof File !== 'undefined' && item.file instanceof File)}
                        onClick={() => {
                          openBodCodAttachmentItem(item)
                          setAttachmentAnchorEl(null)
                        }}
                        sx={{
                          justifyContent: 'flex-start',
                          minHeight: 44,
                          px: 1,
                          py: 0.75,
                          color: 'text.primary',
                          textAlign: 'left',
                          textTransform: 'none',
                          borderRadius: 1.5,
                        }}
                      >
                        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', minWidth: 0 }}>
                          <Box
                            sx={{
                              width: 32,
                              height: 32,
                              borderRadius: 1.25,
                              bgcolor: item.type === 'link' ? '#eff6ff' : 'grey.100',
                              border: '1px solid',
                              borderColor: item.type === 'link' ? '#bfdbfe' : 'grey.200',
                              color: item.type === 'link' ? 'primary.main' : 'text.secondary',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                            }}
                          >
                            {item.type === 'link' ? <LinkIcon fontSize="small" /> : <DescriptionIcon fontSize="small" />}
                          </Box>
                          <Box sx={{ minWidth: 0 }}>
                            <Typography variant="body2" noWrap>
                              {item.label}
                            </Typography>
                            <Typography variant="caption" color="text.secondary">
                              {item.type === 'link' ? 'Link' : 'File'}
                            </Typography>
                          </Box>
                        </Stack>
                      </Button>
                    ))}
                  </Stack>
                </Box>
              ))
            ) : (
              <Typography variant="body2" color="text.secondary">
                ไม่มีเอกสารแนบ
              </Typography>
            )}
          </Stack>
        </Popover>
        <Popover
          open={statusHistoryPopoverOpen}
          anchorEl={statusHistoryAnchorEl}
          onClose={() => setStatusHistoryAnchorEl(null)}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
          transformOrigin={{ vertical: 'top', horizontal: 'right' }}
          slotProps={{
            paper: {
              sx: {
                width: 420,
                maxWidth: 'calc(100vw - 32px)',
                maxHeight: 520,
                overflowY: 'auto',
                p: 2,
                borderRadius: 2,
                boxShadow: '0 18px 48px rgba(15, 23, 42, 0.18)',
              },
            },
          }}
        >
          <ReportStatusHistoryContent history={statusHistory} />
        </Popover>
        <DialogContent
          dividers
          sx={{
            bgcolor: 'neutral.100',
            display: 'flex',
            minHeight: { xs: '70vh', md: '78vh' },
            overflow: 'hidden',
            p: 2,
          }}
        >
          {pdfLoading ? (
            <Stack spacing={2} sx={{ alignItems: 'center', justifyContent: 'center', flex: 1, minHeight: 360 }}>
              <CircularProgress size={32} />
              <Typography variant="body2" color="text.secondary">
                กำลังสร้าง PDF
              </Typography>
            </Stack>
          ) : pdfUrl ? (
            <Box
              component="iframe"
              title="ตัวอย่างแบบรายงานผล BOD/COD"
              src={pdfUrl}
              sx={{
                display: 'block',
                width: '100%',
                height: { xs: '70vh', md: '78vh' },
                minHeight: 0,
                border: 0,
                bgcolor: '#fff',
              }}
            />
          ) : pdfError ? (
            <Stack spacing={2} sx={{ width: '100%' }}>
              <Alert severity="error">{pdfError}</Alert>
              {report ? <BodCodPaperDocument report={report} /> : null}
            </Stack>
          ) : null}
        </DialogContent>
        {submitError ? (
          <Alert severity="error" sx={{ borderRadius: 0 }}>
            {submitError}
          </Alert>
        ) : null}
        {mode === 'view' ? null : (
          <DialogActions sx={{ justifyContent: 'center' }}>
            {mode === 'review' ? (
              <>
                <Button variant="outlined" color="inherit" disabled={submitting} onClick={closePreviewDialog}>
                  ยกเลิก
                </Button>
                <Button variant="outlined" color="warning" disabled={submitting || !report || !actions.requestRevision} onClick={() => setRevisionDialogOpen(true)}>
                  แจ้งแก้ไข
                </Button>
                <Button variant="outlined" color="error" disabled={submitting || !report || !actions.reject || typeof onReject !== 'function'} onClick={() => setRejectConfirmOpen(true)}>
                  ไม่อนุมัติ
                </Button>
                <Button variant="contained" disabled={submitting || !report || !actions.approve} onClick={() => onApprove?.(report)}>
                  {submitting
                    ? isWaitingApproval
                      ? 'กำลังอนุมัติ'
                      : 'กำลังผ่านการพิจารณา'
                    : isWaitingApproval
                      ? 'อนุมัติ'
                      : 'ผ่านการพิจารณา'}
                </Button>
              </>
            ) : mode === 'submit' ? (
              <>
                <Button variant="outlined" color="inherit" disabled={submitting} onClick={closePreviewDialog}>
                  ยกเลิก
                </Button>
                <Button variant="contained" disabled={submitting || !report || !actions.create} onClick={() => onSubmit?.(report)}>
                  {submitting ? 'กำลังส่งแบบฟอร์ม' : 'ยืนยันการส่งแบบฟอร์ม'}
                </Button>
              </>
            ) : mode === 'edit' ? (
              <>
                <Button variant="outlined" color="inherit" disabled={submitting} onClick={closePreviewDialog}>
                  ยกเลิก
                </Button>
                <Button variant="contained" disabled={submitting || !report || !actions.edit} onClick={() => onSubmit?.(report)}>
                  {submitting ? 'กำลังบันทึกการแก้ไข' : 'บันทึกการแก้ไข'}
                </Button>
              </>
            ) : null}
          </DialogActions>
        )}
      </Dialog>
      <Dialog open={rejectConfirmOpen} onClose={submitting ? undefined : () => setRejectConfirmOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>ยืนยันการไม่อนุมัติ</DialogTitle>
        <DialogContent dividers>
          <Typography>ยืนยันไม่อนุมัติรายงาน{report?.reportNo ? ` เลขที่ ${report.reportNo}` : ''} ใช่หรือไม่?</Typography>
        </DialogContent>
        <DialogActions sx={{ justifyContent: 'center' }}>
          <Button color="inherit" disabled={submitting} onClick={() => setRejectConfirmOpen(false)}>
            ยกเลิก
          </Button>
          <Button
            variant="contained"
            color="error"
            disabled={submitting || !report || !actions.reject}
            onClick={() => {
              setRejectConfirmOpen(false)
              onReject?.(report)
            }}
          >
            {submitting ? 'กำลังบันทึก' : 'ยืนยันไม่อนุมัติ'}
          </Button>
        </DialogActions>
      </Dialog>
      <Dialog open={revisionDialogOpen} onClose={closeRevisionDialog} fullWidth maxWidth="sm">
        <DialogTitle>แจ้งแก้ไขรายงาน</DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2}>
            <Typography variant="body2" color="text.secondary">
              ระบุหมายเหตุเจ้าหน้าที่สำหรับแจ้งให้ผู้ประกอบการแก้ไขรายงานค่าความคลาดเคลื่อน BOD/COD
            </Typography>
            <TextField
              label="รายละเอียด"
              value={revisionOfficerNote}
              onChange={(event) => {
                setRevisionOfficerNote(event.target.value)
                setRevisionError('')
              }}
              multiline
              minRows={4}
              fullWidth
              autoFocus
            />
            {revisionError ? (
              <Typography color="error" variant="body2">
                {revisionError}
              </Typography>
            ) : null}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ justifyContent: 'center' }}>
          <Button color="inherit" disabled={revisionSubmitting} onClick={closeRevisionDialog}>
            ยกเลิก
          </Button>
          <Button variant="contained" disabled={revisionSubmitting} onClick={requestRevisionReport}>
            {revisionSubmitting ? 'กำลังแจ้งแก้ไข' : 'ยืนยันแจ้งแก้ไข'}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  )
}

function normalizeBodCodProvinceName(province = '') {
  return String(province ?? '').trim().replace(/^จังหวัด/u, '')
}

function getBodCodRegionName(report = {}) {
  const explicitRegion = report.regionName ?? report.regionCode ?? report.region
  if (explicitRegion) return explicitRegion

  const province = normalizeBodCodProvinceName(report.province ?? report.provinceName)
  return bodCodProvinceRegionMap[province] ?? ''
}

function getBodCodReportWithRegion(report = {}) {
  return {
    ...report,
    regionName: getBodCodRegionName(report),
  }
}

function isCentralRegionReport(report = {}) {
  if (report.approvalTrack === 'CENTRAL') return true
  if (report.approvalTrack === 'REGIONAL') return false
  return getBodCodRegionName(report) === 'ภาคกลาง'
}

function NoticeBoldText({ children }) {
  return (
    <Box component="span" sx={{ fontWeight: 700 }}>
      {children}
    </Box>
  )
}

function ResultNoticePaperDocument({ report }) {
  const isCentral = isCentralRegionReport(report)
  const signatureLayout = getBodCodNoticeSignatureLayout(report)
  const signers = getBodCodResultNoticeSigners(report, signatureLayout)
  const contactLines = getBodCodNoticeContactLines(report)
  const noticeForm = getResultNoticeFormValues(report)
  const checkedParameters = Array.isArray(report?.resultNotice?.checkedParameters)
    ? report.resultNotice.checkedParameters
    : [noticeForm.checkedParameters]
  const hasCheckedParameter = (parameter) => checkedParameters.includes(parameter)
  const isCorrectReport = noticeForm.reportCorrectness === 'ถูกต้องครบถ้วน'
  const isIncorrectReport = noticeForm.reportCorrectness === 'ไม่ถูกต้องครบถ้วน'
  const shouldNotifyResult = noticeForm.reviewResult === 'เห็นควรแจ้งผลการตรวจสอบ'
  const shouldRequestCorrection = noticeForm.reviewResult === 'เห็นควรให้แก้ไขเพิ่มเติม'
  const noticeTitle = `แบบแจ้งผลการตรวจสอบ (${isCentral ? 'ส่วนกลาง' : 'ส่วนภูมิภาค'})`
  const checkboxSx = {
    width: 16,
    height: 16,
    border: '2px solid #111',
    display: 'inline-block',
    flex: '0 0 auto',
    mt: 0.45,
  }
  const checkboxMark = (checked) => (
    <Box component="span" sx={{ ...checkboxSx, textAlign: 'center', lineHeight: '12px', fontSize: 13, fontWeight: 700 }}>
      {checked ? '✓' : ''}
    </Box>
  )
  const signatureBlock = (role, { name, fullName, position, date }) => (
    <Box sx={{ width: 250, textAlign: 'center', fontSize: 14, lineHeight: 1.55, overflowWrap: 'anywhere' }}>
      <Box sx={{ borderBottom: '1px dotted #111', minHeight: 22 }}>{name}</Box>
      <Box sx={{ display: 'flex' }}>(
        <Box component="span" sx={{ flex: 1, borderBottom: '1px dotted #111' }}>{fullName}</Box>
        )
      </Box>
      <Box sx={{ display: 'flex', gap: 1 }}>
        ตำแหน่ง
        <Box component="span" sx={{ flex: 1, borderBottom: '1px dotted #111' }}>{position}</Box>
      </Box>
      <Box>{role}</Box>
      <Box sx={{ minHeight: 22 }}>{date}</Box>
    </Box>
  )

  return (
    <Paper
      elevation={0}
      sx={{
        width: 794,
        minHeight: 1123,
        mx: 'auto',
        p: '24px 26px',
        color: '#000',
        bgcolor: '#fff',
        fontFamily: 'Kanit, sans-serif',
        fontSize: 14.5,
        lineHeight: 1.5,
      }}
    >
      <Stack
        spacing={1.65}
        sx={{
          minHeight: 1075,
          border: '1px solid #333',
          px: 2.25,
          py: 2.75,
        }}
      >
        <Box sx={{ textAlign: 'center', textDecoration: 'underline', mb: 2.5 }}>
          <Typography sx={{ fontWeight: 700, fontSize: 15.5 }}>{noticeTitle}</Typography>
          <Typography sx={{ fontWeight: 700, fontSize: 15, maxWidth: 690, mx: 'auto' }}>
            การรายงานค่าความคลาดเคลื่อนของเครื่องมือหรือเครื่องอุปกรณ์พิเศษและเครื่องมือหรือเครื่องอุปกรณ์เพิ่มเติมสำหรับตรวจวัด
          </Typography>
        </Box>

        <Box>
          <Box>
            สำหรับโรงงาน : <PaperLine minWidth={245}>{report.factoryName}</PaperLine>
            การรายงานครั้งที่ <PaperLine minWidth={245}>{getBodCodSequenceLabel(report)}</PaperLine>
          </Box>
          <Box>
            ทะเบียนโรงงานเลขที่ : <PaperLine minWidth={215}>{report.factoryRegistration}</PaperLine>
            อ้างอิงรายงานวันที่ : <PaperLine minWidth={230}>{report.submittedDate}</PaperLine>
          </Box>
        </Box>

        <Box sx={{ fontWeight: 700 }}>
          1. ความถูกต้องของแบบรายงาน{' '}
          <Box component="span" sx={{ mx: 0.75, verticalAlign: 'middle' }}>{checkboxMark(hasCheckedParameter('BOD'))}</Box> BOD{' '}
          <Box component="span" sx={{ mx: 0.75, verticalAlign: 'middle' }}>{checkboxMark(hasCheckedParameter('COD'))}</Box> COD
        </Box>
        <Stack spacing={0.8} sx={{ pl: 3.5, mt: -1 }}>
          <Stack direction="row" spacing={1.35}>
            {checkboxMark(isCorrectReport)}
            <Box>
              แบบรายงาน<NoticeBoldText>ถูกต้องครบถ้วน</NoticeBoldText>ตามประกาศกรมโรงงานอุตสาหกรรม เรื่อง หลักเกณฑ์การให้ความเห็นชอบให้โรงงานที่ต้องมีระบบบำบัดน้ำเสียต้องติดตั้งเครื่องมือหรือเครื่องอุปกรณ์พิเศษและเครื่องมือหรือเครื่องอุปกรณ์เพิ่มเติม (ฉบับที่ 2) พ.ศ. 2565
            </Box>
          </Stack>
          <Stack direction="row" spacing={1.35}>
            {checkboxMark(isIncorrectReport)}
            <Box>
              แบบรายงาน<NoticeBoldText>ไม่ถูกต้องครบถ้วน</NoticeBoldText>ตามประกาศกรมโรงงานอุตสาหกรรม เรื่อง หลักเกณฑ์การให้ความเห็นชอบให้โรงงานที่ต้องมีระบบบำบัดน้ำเสียต้องติดตั้งเครื่องมือหรือเครื่องอุปกรณ์พิเศษและเครื่องมือหรือเครื่องอุปกรณ์เพิ่มเติม (ฉบับที่ 2) พ.ศ. 2565 เนื่องจาก <PaperLine minWidth={260}>{isIncorrectReport ? noticeForm.comment : ''}</PaperLine>
              <Box sx={{ borderBottom: '1px dotted #111', minHeight: 20 }} />
              <Box sx={{ borderBottom: '1px dotted #111', minHeight: 20 }} />
            </Box>
          </Stack>
        </Stack>

        <Box sx={{ fontWeight: 700 }}>
          2.ค่าความคลาดเคลื่อน{' '}
          <Box component="span" sx={{ mx: 0.75, verticalAlign: 'middle' }}>{checkboxMark(hasCheckedParameter('BOD'))}</Box> BOD{' '}
          <Box component="span" sx={{ mx: 0.75, verticalAlign: 'middle' }}>{checkboxMark(hasCheckedParameter('COD'))}</Box> COD
        </Box>
        <Stack spacing={0.8} sx={{ pl: 3.5, mt: -1 }}>
          <Stack direction="row" spacing={1.35}>
            {checkboxMark(shouldNotifyResult)}
            <Box>
              <NoticeBoldText>เป็นไปตามประกาศ</NoticeBoldText>กรมโรงงานอุตสาหกรรม เรื่อง หลักเกณฑ์การให้ความเห็นชอบให้โรงงานที่ต้องมีระบบบำบัดน้ำเสียต้องติดตั้งเครื่องมือหรือเครื่องอุปกรณ์พิเศษและเครื่องมือหรือเครื่องอุปกรณ์เพิ่มเติม พ.ศ. 2550
            </Box>
          </Stack>
          <Stack direction="row" spacing={1.35}>
            {checkboxMark(shouldRequestCorrection)}
            <Box>
              <NoticeBoldText>ไม่เป็นตามประกาศ</NoticeBoldText>กรมโรงงานอุตสาหกรรม เรื่อง หลักเกณฑ์การให้ความเห็นชอบให้โรงงานที่ต้องมีระบบบำบัดน้ำเสียต้องติดตั้งเครื่องมือหรือเครื่องอุปกรณ์พิเศษและเครื่องมือหรือเครื่องอุปกรณ์เพิ่มเติม พ.ศ. 2550
            </Box>
          </Stack>
        </Stack>

        <Box sx={{ mt: 3.5 }}>
          <NoticeBoldText>หมายเหตุ</NoticeBoldText> : ในกรณีที่การบันทึกข้อมูลในแบบรายงานไม่ถูกต้องและหรือค่าความเคลื่อนไม่เป็นไปตามประกาศฯ
          <Box sx={{ pl: 7 }}>กรมโรงงานอุตสาหกรรมจะดำเนินการแจ้งผลการตรวจสอบไปยังหน่วยงานกำกับ</Box>
        </Box>

        <Box sx={{ flex: 1 }} />

        {signatureLayout.legacy ? (
          <Stack spacing={4} sx={{ alignItems: 'center' }}>
            <Stack direction="row" spacing={10} sx={{ justifyContent: 'center' }}>
              {signatureBlock('ผู้ตรวจสอบ', signers.RESULT_NOTICE)}
              {signatureBlock('ผู้ทบทวน', signers.REVIEWER)}
            </Stack>
            {signatureBlock('ผู้อนุมัติ', signers.APPROVER)}
          </Stack>
        ) : (
          <Stack direction="row" spacing={10} sx={{ justifyContent: 'center' }}>
            {signatureBlock('ผู้ตรวจสอบ', signers.RESULT_NOTICE)}
            {signatureBlock('ผู้อนุมัติ', signers.APPROVER)}
          </Stack>
        )}

        <Box sx={{ flex: 0.75 }} />

        <Box sx={{ fontSize: 14, overflowWrap: 'anywhere' }}>
          {contactLines !== null ? (
            <>
              <NoticeBoldText>สอบถามข้อมูลเพิ่มเติมได้ที่</NoticeBoldText>
              {contactLines.map((line) => <Box key={line}>{line}</Box>)}
            </>
          ) : isCentral ? (
            <>
              <Box>
                <NoticeBoldText>สอบถามข้อมูลเพิ่มเติมได้ที่</NoticeBoldText> : ศูนย์เฝ้าระวังสิ่งแวดล้อมอุตสาหกรรม กลุ่มเฝ้าระวังและเตือนภัยมลพิษโรงงาน
              </Box>
              <Box sx={{ pl: 24 }}>โทรศัพท์ : 02-4306312 ต่อ 2109&nbsp;&nbsp; Line : @iemcdiw</Box>
              <Box sx={{ pl: 24 }}>
                ไปรษณีย์อิเล็กทรอนิกส์ : <Box component="span" sx={{ color: '#0645ad', textDecoration: 'underline' }}>poms.support@diw.mail.go.th</Box>
              </Box>
            </>
          ) : (
            <>
              <Box>
                <NoticeBoldText>สอบถามข้อมูลเพิ่มเติมได้ที่</NoticeBoldText> : ศูนย์วิจัยและเตือนภัยมลพิษโรงงานภาค <PaperLine minWidth={190} />
              </Box>
              <Box sx={{ pl: 24 }}>โทรศัพท์ : 02-4306312 ต่อ <PaperLine minWidth={130} /></Box>
              <Box sx={{ pl: 24 }}>ไปรษณีย์อิเล็กทรอนิกส์ : <PaperLine minWidth={220} />(ของแต่ละศูนย์)</Box>
            </>
          )}
        </Box>
      </Stack>
    </Paper>
  )
}

const defaultResultNoticeForm = {
  reportCorrectness: '',
  checkedParameters: '',
  reviewResult: '',
  comment: '',
  inspectorName: '',
  inspectorPosition: '',
}

function getResultNoticeFormValues(report = {}) {
  const resultNotice = report?.resultNotice ?? {}
  const checkedParameters = Array.isArray(resultNotice.checkedParameters)
    ? resultNotice.checkedParameters
    : [resultNotice.checkedParameters]
  const firstCheckedParameter = checkedParameters.find((value) => value) ?? report?.parameter ?? defaultResultNoticeForm.checkedParameters

  return {
    reportCorrectness: resultNotice.reportCorrectness ?? defaultResultNoticeForm.reportCorrectness,
    checkedParameters: firstCheckedParameter,
    reviewResult: resultNotice.reviewResult ?? defaultResultNoticeForm.reviewResult,
    comment: resultNotice.comment ?? defaultResultNoticeForm.comment,
    inspectorName: resultNotice.inspectorName ?? defaultResultNoticeForm.inspectorName,
    inspectorPosition: resultNotice.inspectorPosition ?? defaultResultNoticeForm.inspectorPosition,
  }
}

function ResultNoticeDialog({ open, report, mode = 'view', submitting = false, submitError = '', onClose, onConfirm }) {
  const [noticeForm, setNoticeForm] = useState(() => getResultNoticeFormValues(report))
  const [pdfUrl, setPdfUrl] = useState('')
  const [pdfLoading, setPdfLoading] = useState(false)
  const [pdfError, setPdfError] = useState('')
  const reportWithRegion = useMemo(() => (report ? getBodCodReportWithRegion(report) : null), [report])
  const title = reportWithRegion && isCentralRegionReport(reportWithRegion)
    ? 'แบบแจ้งผล (ส่วนกลาง)'
    : 'แบบแจ้งผล (ส่วนภูมิภาค)'
  const isEditMode = mode === 'edit'
  const updateNoticeForm = (field, value) => {
    setNoticeForm((current) => ({ ...current, [field]: value }))
  }

  useEffect(() => {
    if (!open || !reportWithRegion || isEditMode) {
      return undefined
    }

    let active = true
    let nextUrl = ''

    Promise.resolve()
      .then(async () => {
        if (!active) return
        setPdfLoading(true)
        setPdfError('')
        const pdfBytes = await createBodCodResultNoticePdf(reportWithRegion)
        if (!active) return
        nextUrl = URL.createObjectURL(new Blob([pdfBytes], { type: 'application/pdf' }))
        setPdfUrl((currentUrl) => {
          if (currentUrl) URL.revokeObjectURL(currentUrl)
          return nextUrl
        })
      })
      .catch((error) => {
        if (!active) return
        setPdfError(error instanceof Error ? error.message : 'สร้าง PDF ไม่สำเร็จ')
        setPdfUrl((currentUrl) => {
          if (currentUrl) URL.revokeObjectURL(currentUrl)
          return ''
        })
      })
      .finally(() => {
        if (active) setPdfLoading(false)
      })

    return () => {
      active = false
      if (nextUrl) URL.revokeObjectURL(nextUrl)
    }
  }, [open, reportWithRegion, isEditMode])

  const closeDialog = () => {
    setPdfLoading(false)
    setPdfError('')
    setPdfUrl((currentUrl) => {
      if (currentUrl) URL.revokeObjectURL(currentUrl)
      return ''
    })
    onClose?.()
  }

  return (
    <>
      <Dialog open={open} onClose={closeDialog} fullWidth maxWidth="lg">
        <DialogTitle
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 2,
            pr: 3,
          }}
        >
          <Typography component="span" variant="h6" sx={{ minWidth: 0 }}>
            {title}
          </Typography>
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexShrink: 0 }}>
            <IconButton aria-label="ปิด" onClick={closeDialog} size="small">
              <CloseIcon />
            </IconButton>
          </Stack>
        </DialogTitle>
        <DialogContent
          dividers
          sx={{
            bgcolor: isEditMode ? 'background.default' : 'neutral.100',
            display: isEditMode ? 'block' : 'flex',
            minHeight: isEditMode ? undefined : { xs: '70vh', md: '78vh' },
            overflow: isEditMode ? undefined : 'hidden',
            p: isEditMode ? undefined : 2,
          }}
        >
          {report && isEditMode ? (
            <Stack spacing={2}>
              <SectionPaper title="ข้อมูลรายงาน">
                <Grid container spacing={2}>
                  <Grid size={{ xs: 12, md: 6 }}>
                    <ReadOnlyField label="ชื่อโรงงาน" value={report.factoryName} />
                  </Grid>
                  <Grid size={{ xs: 12, md: 3 }}>
                    <ReadOnlyField label="เลขทะเบียนโรงงาน" value={report.factoryRegistration} />
                  </Grid>
                  <Grid size={{ xs: 12, md: 3 }}>
                    <ReadOnlyField label="รอบรายงาน" value={`${report.reportRound}/${report.year}`} />
                  </Grid>
                  <Grid size={{ xs: 12, md: 3 }}>
                    <ReadOnlyField label="รหัสจุดตรวจวัด" value={report.monitoringPointCode} />
                  </Grid>
                  <Grid size={{ xs: 12, md: 3 }}>
                    <ReadOnlyField label="วันที่ยื่นรายงาน" value={report.submittedDate} />
                  </Grid>
                </Grid>
              </SectionPaper>

              <SectionPaper title="ผลการตรวจสอบแบบรายงาน">
                <Grid container spacing={2}>
                  <Grid size={{ xs: 12, md: 4 }}>
                    <TextField
                      select
                      label="ความถูกต้องของแบบรายงาน"
                      size="small"
                      value={noticeForm.reportCorrectness}
                      onChange={(event) => updateNoticeForm('reportCorrectness', event.target.value)}
                      fullWidth
                    >
                      <MenuItem value="ถูกต้องครบถ้วน">ถูกต้องครบถ้วน</MenuItem>
                      <MenuItem value="ไม่ถูกต้องครบถ้วน">ไม่ถูกต้องครบถ้วน</MenuItem>
                    </TextField>
                  </Grid>
                  <Grid size={{ xs: 12, md: 4 }}>
                    <TextField
                      select
                      label="รายการที่ตรวจสอบ"
                      size="small"
                      value={noticeForm.checkedParameters}
                      onChange={(event) => updateNoticeForm('checkedParameters', event.target.value)}
                      fullWidth
                    >
                      <MenuItem value="BOD">BOD</MenuItem>
                      <MenuItem value="COD">COD</MenuItem>
                    </TextField>
                  </Grid>
                  <Grid size={{ xs: 12, md: 4 }}>
                    <TextField
                      select
                      label="ผลการพิจารณา"
                      size="small"
                      value={noticeForm.reviewResult}
                      onChange={(event) => updateNoticeForm('reviewResult', event.target.value)}
                      fullWidth
                    >
                      <MenuItem value="เห็นควรแจ้งผลการตรวจสอบ">เห็นควรแจ้งผลการตรวจสอบ</MenuItem>
                      <MenuItem value="เห็นควรให้แก้ไขเพิ่มเติม">เห็นควรให้แก้ไขเพิ่มเติม</MenuItem>
                    </TextField>
                  </Grid>
                  <Grid size={{ xs: 12 }}>
                    <TextField
                      label="หมายเหตุ / รายละเอียดเพิ่มเติม"
                      size="small"
                      value={noticeForm.comment}
                      onChange={(event) => updateNoticeForm('comment', event.target.value)}
                      multiline
                      minRows={3}
                      fullWidth
                    />
                  </Grid>
                </Grid>
              </SectionPaper>
            </Stack>
          ) : null}
          {report && !isEditMode ? (
            pdfLoading ? (
              <Stack spacing={2} sx={{ alignItems: 'center', justifyContent: 'center', flex: 1, minHeight: 360 }}>
                <CircularProgress size={32} />
                <Typography variant="body2" color="text.secondary">
                  กำลังสร้าง PDF
                </Typography>
              </Stack>
            ) : pdfUrl ? (
              <Box
                component="iframe"
                title="ตัวอย่างแบบแจ้งผล BOD/COD"
                src={pdfUrl}
                sx={{
                  display: 'block',
                  width: '100%',
                  height: { xs: '70vh', md: '78vh' },
                  minHeight: 0,
                  border: 0,
                  bgcolor: '#fff',
                }}
              />
            ) : pdfError ? (
              <Stack spacing={2} sx={{ width: '100%' }}>
                <Alert severity="error">{pdfError}</Alert>
                <ResultNoticePaperDocument report={reportWithRegion} />
              </Stack>
            ) : null
          ) : null}
        </DialogContent>
        {submitError ? (
          <Alert severity="error" sx={{ borderRadius: 0 }}>
            {submitError}
          </Alert>
        ) : null}
        {isEditMode ? (
          <DialogActions sx={{ justifyContent: 'center' }}>
            <Button variant="outlined" color="inherit" disabled={submitting} onClick={closeDialog}>
              ยกเลิก
            </Button>
            <Button variant="contained" loading={submitting} onClick={() => onConfirm?.(report, noticeForm)}>
              ส่งอนุมัติ
            </Button>
          </DialogActions>
        ) : null}
      </Dialog>
    </>
  )
}

function MonitoringPointDialog({ factory, open, onClose, onOpenReport, canCreate = false }) {
  const rows = Array.isArray(factory?.measurementPoints) ? factory.measurementPoints : []
  const period = getBodCodPeriod()

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="lg">
      <DialogTitle
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 2,
          pr: 1.5,
        }}
      >
        <Typography component="span" variant="h6" sx={{ fontWeight: 700, minWidth: 0 }}>
          {factory?.factoryName ? `รายการจุดตรวจวัด - ${factory.factoryName}` : 'รายการจุดตรวจวัด'}
        </Typography>
        <IconButton aria-label="ปิด" onClick={onClose}>
          <CloseIcon />
        </IconButton>
      </DialogTitle>
      <DialogContent dividers>
        <TableContainer sx={{ border: 1, borderColor: 'divider', overflowX: 'auto' }}>
          <Table size="small" sx={{ minWidth: 1180, ...borderedTableSx }}>
            <TableHead>
              <TableRow>
                {[
                  'รหัสจุดตรวจวัด',
                  'ชื่อจุดตรวจวัด',
                  'ประเภทจุดตรวจวัด',
                  'พารามิเตอร์',
                  `ม.ค.-มิ.ย. ${period.year}`,
                  `ก.ค.-ธ.ค. ${period.year}`,
                  'จัดการ',
                ].map((column) => (
                  <TableCell key={column} sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>
                    {column}
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((row) => {
                const canReportParameter = hasBodCodParameter(row.parameterCodes ?? row.parameters)
                const round1Status = canReportParameter ? row.round1Status : '-'
                const round2Status = canReportParameter ? row.round2Status : '-'
                const canReportRound1 = canCreate && canReportParameter && period.roundNo === 1
                const canReportRound2 = canCreate && canReportParameter && period.roundNo === 2

                return (
                  <TableRow key={row.id}>
                    <TableCell>{row.code}</TableCell>
                    <TableCell>{row.name}</TableCell>
                    <TableCell>{row.type}</TableCell>
                    <TableCell>{row.parameters}</TableCell>
                    <TableCell><StatusChip value={round1Status} statusCode={row.round1StatusCode} /></TableCell>
                    <TableCell><StatusChip value={round2Status} statusCode={row.round2StatusCode} /></TableCell>
                    <TableCell>
                      <Stack direction="row" spacing={1} sx={tableActionStackSx}>
                        <Button
                          size="small"
                          variant="outlined"
                          disabled={!canReportRound1}
                          onClick={() => onOpenReport?.(factory, row, 1)}
                        >
                          ม.ค.-มิ.ย.
                        </Button>
                        <Button
                          size="small"
                          variant="outlined"
                          disabled={!canReportRound2}
                          onClick={() => onOpenReport?.(factory, row, 2)}
                        >
                          ก.ค.-ธ.ค.
                        </Button>
                      </Stack>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </TableContainer>
      </DialogContent>
    </Dialog>
  )
}

function makeDraftReport(factory, point, roundNo, currentUser = null) {
  const reportRound = getBodCodPeriodLabel(roundNo)
  const allowedParameterCodes = getBodCodParameters(point.parameterCodes ?? point.parameters)
  const parameter = allowedParameterCodes[0] ?? ''
  const pointId = point.connectedMeasurementPointId ?? point.id

  return {
    id: `draft-${point.id}-${roundNo}-${getBodCodPeriod().year}`,
    factoryId: factory.factoryId ?? factory.id ?? '',
    factoryName: factory.factoryName,
    factoryRegistration: factory.factoryRegistration ?? factory.newRegistrationNo,
    province: factory.province,
    businessActivity: factory.industryType,
    factoryAddress: factory.address ?? '',
    monitoringPointId: Number.isSafeInteger(Number(pointId)) && Number(pointId) > 0 ? Number(pointId) : null,
    monitoringPointCode: point.code,
    monitoringPointName: point.name,
    pointCode: point.code,
    pointName: point.name,
    reportRound,
    roundNo,
    year: getBodCodPeriod().year,
    reportNo: '-',
    submittedDate: '-',
    reviewedDate: '-',
    status: 'ยังไม่ยื่น',
    wastewaterFlow: '',
    samplerName: '',
    officerRegistration: '',
    laboratoryName: '',
    laboratoryRegistration: '',
    labReportNo: '',
    analysisMethod: '',
    deviceBrand: '',
    deviceModel: '',
    serialNo: '',
    parameter,
    allowedParameterCodes,
    reporterName: String(currentUser?.name ?? '').trim(),
    reporterPosition: '',
    measurementRows: [],
    attachmentFiles: {
      samplePhotos: [],
      devicePhotos: [],
      labReports: [],
    },
  }
}

function makeEditableReport(row) {
  return {
    ...row,
    mode: 'edit',
    originalIdentity: getBodCodIdentity(row),
    allowedParameterCodes: getBodCodParameters(row.parameter ?? row.selectedParameterCode),
    roundNo: row.roundNo ?? row.reportRoundNo ?? row.reportRound?.replace('ครั้งที่ ', '') ?? '',
    businessActivity: row.businessActivity ?? '',
    factoryAddress: row.factoryAddress ?? '',
    latestRevisionMessage: getLatestReportRevisionMessage(row),
    statusHistory: buildFallbackReportStatusHistory(row),
  }
}

function ReadOnlyField({ label, value = '', multiline = false }) {
  return (
    <TextField
      label={label}
      value={value}
      size="small"
      fullWidth
      multiline={multiline}
      minRows={multiline ? 2 : undefined}
      slotProps={{
        input: {
          readOnly: true,
        },
      }}
    />
  )
}

function SectionPaper({ title, children }) {
  return (
    <Paper elevation={0} sx={{ p: 2, border: 1, borderColor: 'divider' }}>
      <Stack spacing={2}>
        <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
          {title}
        </Typography>
        {children}
      </Stack>
    </Paper>
  )
}

const emptyMeasurementResult = {
  sampleDate: '',
  sampleTime: '',
  deviceValue: '',
  labValue: '',
  standardErrorValue: '',
}

const attachmentTypeFieldMap = {
  SAMPLE_PHOTO: 'samplePhotos',
  DEVICE_PHOTO: 'devicePhotos',
  LAB_REPORT: 'labReports',
}

function getAttachmentFileName(file = {}) {
  return file.originalFileName ?? file.name ?? file.storedFileName ?? ''
}

function getBodCodFormValues(report = {}) {
  const safeReport = report ?? {}

  return {
    wastewaterFlow: safeReport.wastewaterFlow ?? '',
    samplerName: safeReport.samplerName ?? '',
    officerRegistration: safeReport.officerRegistration ?? '',
    laboratoryName: safeReport.laboratoryName ?? '',
    laboratoryRegistration: safeReport.laboratoryRegistration ?? '',
    labReportNo: safeReport.labReportNo ?? '',
    analysisMethod: safeReport.analysisMethod ?? '',
    deviceBrand: safeReport.deviceBrand ?? '',
    deviceModel: safeReport.deviceModel ?? '',
    serialNo: safeReport.serialNo ?? '',
    parameter: safeReport.parameter ?? '',
    reporterName: safeReport.reporterName ?? '',
    reporterPosition: safeReport.reporterPosition ?? '',
  }
}

function getBodCodMeasurementResult(report = {}) {
  return (report ?? {}).measurementRows?.[0] ?? emptyMeasurementResult
}

function getBodCodAttachmentFiles(report = {}) {
  const safeReport = report ?? {}
  const files = {
    samplePhotos: [],
    devicePhotos: [],
    labReports: [],
  }

  if (safeReport.attachmentFiles) {
    files.samplePhotos = safeReport.attachmentFiles.samplePhotos ?? []
    files.devicePhotos = safeReport.attachmentFiles.devicePhotos ?? []
    files.labReports = safeReport.attachmentFiles.labReports ?? []

    return files
  }

  if (!Array.isArray(safeReport.attachments)) {
    return files
  }

  safeReport.attachments.forEach((attachment) => {
    const field = attachmentTypeFieldMap[attachment.attachmentType]
    if (field) {
      files[field].push(attachment)
    }
  })

  return files
}

function AttachmentFileInput({ label, files, onChange }) {
  const safeFiles = Array.isArray(files) ? files : []
  const removeFile = (removeIndex) => {
    onChange(safeFiles.filter((_, index) => index !== removeIndex))
  }

  return (
    <Stack spacing={1}>
      <Stack spacing={0.75}>
        <Button component="label" variant="outlined" fullWidth>
          แนบไฟล์
          <input
            hidden
            type="file"
            accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
            onChange={(event) => {
              const selectedFile = event.target.files?.[0] ?? null
              event.target.value = ''
              if (!selectedFile) return
              onChange([...safeFiles, selectedFile])
            }}
          />
        </Button>
        <Typography variant="caption" color="text.secondary">
          {label}
        </Typography>
      </Stack>
      <TableContainer sx={{ border: 1, borderColor: 'divider' }}>
        <Table size="small" sx={borderedTableSx}>
          <TableHead>
            <TableRow>
              <TableCell sx={{ width: 72 }}>ลำดับ</TableCell>
              <TableCell>{label}</TableCell>
              <TableCell sx={{ width: 56 }} />
            </TableRow>
          </TableHead>
          <TableBody>
            {safeFiles.length > 0 ? (
              safeFiles.map((file, index) => (
                <TableRow key={`${getAttachmentFileName(file)}-${file.lastModified ?? file.id ?? index}`}>
                  <TableCell>{index + 1}</TableCell>
                  <TableCell>{getAttachmentFileName(file)}</TableCell>
                  <TableCell align="center">
                    <IconButton size="small" color="error" onClick={() => removeFile(index)}>
                      <DeleteIcon fontSize="small" />
                    </IconButton>
                  </TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={3} align="center">
                  <Typography variant="body2" color="text.secondary">
                    ยังไม่มีไฟล์แนบ
                  </Typography>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </TableContainer>
    </Stack>
  )
}

function getDeviceValueError(value) {
  const text = String(value ?? '').trim()
  if (!text) return 'กรุณากรอกค่าที่เครื่องมือตรวจวัดได้ (M)'
  if (text.length > 32) return 'กรอกได้ไม่เกิน 32 ตัวอักษร'
  if (!/^[+-]?\d{1,9}(?:\.\d{1,3}0*)?$/.test(text)) {
    return 'กรุณากรอกตัวเลขหน้าจุด 1–9 หลัก ทศนิยมหลังตำแหน่งที่ 3 ต้องเป็นศูนย์เท่านั้น'
  }
  return ''
}

function BodCodReportFormSheet({ open, report, onClose, onPreview, validationError = '', validating = false }) {
  const [deviceValueError, setDeviceValueError] = useState('')
  const [form, setForm] = useState(() => getBodCodFormValues(report))
  const [measurementResult, setMeasurementResult] = useState(() => getBodCodMeasurementResult(report))
  const [attachmentFiles, setAttachmentFiles] = useState(() => getBodCodAttachmentFiles(report))
  const latestRevisionMessage = getLatestReportRevisionMessage(report)
  const isEditMode = report?.mode === 'edit'
  const measurementErrorValue = calculateBodCodErrorValue(form.parameter, measurementResult.deviceValue, measurementResult.labValue)
  const standardErrorValue = getBodCodStandardDeviation(form.parameter, measurementResult.labValue)
  const standardErrorDisplay = formatBodCodStandardDeviation(form.parameter, measurementResult.labValue)

  if (!report) {
    return null
  }

  const updateForm = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }))
  }
  const updateMeasurementResult = (field, value) => {
    setMeasurementResult((current) => ({ ...current, [field]: value }))
  }
  const updateAttachmentFiles = (field, value) => {
    setAttachmentFiles((current) => ({ ...current, [field]: value }))
  }
  const handlePreview = () => {
    if (validating) return
    const error = getDeviceValueError(measurementResult.deviceValue)
    setDeviceValueError(error)
    if (error) return
    const hasMeasurementResult = Object.values(measurementResult).some((value) => String(value ?? '').trim())

    onPreview?.({
      ...report,
      ...form,
      attachmentFiles,
      measurementRows: hasMeasurementResult
        ? [{
            ...measurementResult,
            id: 'measurement-1',
            errorValue: measurementErrorValue,
            standardErrorValue: standardErrorValue ?? '',
          }]
        : [],
    })
  }

  return (
    <LocalizationProvider dateAdapter={AdapterDayjs} adapterLocale="th">
      <Drawer
        anchor="bottom"
        open={open}
        onClose={onClose}
        transitionDuration={{ enter: 280, exit: 220 }}
        slotProps={{
          paper: {
            sx: {
              height: {
                xs: `calc(100dvh - ${appBarHeight.xs}px)`,
                md: `calc(100dvh - ${appBarHeight.md}px)`,
              },
              bgcolor: 'background.default',
              borderTopLeftRadius: 2,
              borderTopRightRadius: 2,
            },
          },
        }}
      >
      <Stack sx={{ height: '100%', minHeight: 0 }}>
        <Stack
          direction="row"
          sx={{
            px: { xs: 2, md: 3 },
            py: 1.5,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Typography variant="h6" component="h2" fontWeight={700} sx={{ textAlign: 'center' }}>
            แบบรายงานผลการตรวจสอบความคลาดเคลื่อนของเครื่องมือหรือเครื่องอุปกรณ์พิเศษ
          </Typography>
        </Stack>
        <Divider />
        <Box sx={{ flex: 1, minHeight: 0, overflow: 'auto', p: { xs: 2, md: 3 } }}>
          <Stack spacing={2}>
            {latestRevisionMessage ? (
              <Paper
                elevation={0}
                sx={{
                  p: 2,
                  border: 1,
                  borderColor: 'warning.main',
                  bgcolor: 'warning.50',
                  color: 'text.primary',
                }}
              >
                <Stack direction="row" spacing={1.5} sx={{ alignItems: 'flex-start' }}>
                  <WarningAmberIcon color="warning" fontSize="small" sx={{ mt: 0.25 }} />
                  <Stack spacing={0.75}>
                    <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                      รายละเอียดการแก้ไข
                    </Typography>
                    <Typography variant="body2">{latestRevisionMessage}</Typography>
                  </Stack>
                </Stack>
              </Paper>
            ) : null}
            <SectionPaper title="ข้อมูลทั่วไป">
              {validationError && <Alert severity="error">{validationError}</Alert>}
              <Grid container spacing={2}>
                <Grid size={{ xs: 12, md: 6 }}>
                  <ReadOnlyField label="ชื่อบริษัท" value={report.factoryName} />
                </Grid>
                <Grid size={{ xs: 12, md: 3 }}>
                  <ReadOnlyField label="เลขทะเบียนโรงงาน" value={report.factoryRegistration} />
                </Grid>
                <Grid size={{ xs: 12, md: 3 }}>
                  <ReadOnlyField label="ประกอบกิจการ" value={report.businessActivity} />
                </Grid>
                <Grid size={{ xs: 12 }}>
                  <ReadOnlyField label="สถานที่ตั้ง" value={formatFactoryAddress(report.factoryAddress)} multiline />
                </Grid>
                <Grid size={{ xs: 12, md: 3 }}>
                  <ReadOnlyField label="รอบรายงาน" value={getBodCodPeriodLabel(report.roundNo)} />
                </Grid>
                <Grid size={{ xs: 12, md: 3 }}>
                  <ReadOnlyField label="ครั้งที่รายงาน" value={getBodCodSequenceLabel(report)} />
                </Grid>
                <Grid size={{ xs: 12, md: 3 }}>
                  <ReadOnlyField label="ปี" value={String(report.year)} />
                </Grid>
                <Grid size={{ xs: 12, md: 3 }}>
                  <TextField
                    label="ปริมาณการระบายน้ำทิ้งขณะเก็บตัวอย่าง (ลบ.ม./ชั่วโมง)"
                    size="small"
                    value={form.wastewaterFlow}
                    onChange={(event) => updateForm('wastewaterFlow', event.target.value)}
                    fullWidth
                  />
                </Grid>
              </Grid>
            </SectionPaper>

            <SectionPaper title="ข้อมูลผู้เก็บตัวอย่างและห้องปฏิบัติการ">
              <Grid container spacing={2}>
                <Grid size={{ xs: 12, md: 3 }}>
                  <TextField label="ผู้เก็บตัวอย่าง" size="small" value={form.samplerName} onChange={(event) => updateForm('samplerName', event.target.value)} fullWidth />
                </Grid>
                <Grid size={{ xs: 12, md: 3 }}>
                  <TextField label="ทะเบียนเจ้าหน้าที่" size="small" value={form.officerRegistration} onChange={(event) => updateForm('officerRegistration', event.target.value)} fullWidth />
                </Grid>
                <Grid size={{ xs: 12, md: 3 }}>
                  <TextField label="หน่วยงาน/ชื่อห้องปฏิบัติการ" size="small" value={form.laboratoryName} onChange={(event) => updateForm('laboratoryName', event.target.value)} fullWidth />
                </Grid>
                <Grid size={{ xs: 12, md: 3 }}>
                  <TextField label="ทะเบียนห้องปฏิบัติการ" size="small" value={form.laboratoryRegistration} onChange={(event) => updateForm('laboratoryRegistration', event.target.value)} fullWidth />
                </Grid>
                <Grid size={{ xs: 12, md: 3 }}>
                  <TextField label="เลขที่ใบรายงานผลวิเคราะห์" size="small" value={form.labReportNo} onChange={(event) => updateForm('labReportNo', event.target.value)} fullWidth />
                </Grid>
                <Grid size={{ xs: 12, md: 3 }}>
                  <TextField label="วิธีวิเคราะห์ทดสอบในห้องปฏิบัติการ" size="small" value={form.analysisMethod} onChange={(event) => updateForm('analysisMethod', event.target.value)} fullWidth />
                </Grid>
              </Grid>
            </SectionPaper>

            <SectionPaper title="รายละเอียดเครื่องมือและรายการตรวจสอบ">
              <Grid container spacing={2}>
                <Grid size={{ xs: 12, md: 3 }}>
                  <TextField label="ยี่ห้อ (Brand)" size="small" value={form.deviceBrand} onChange={(event) => updateForm('deviceBrand', event.target.value)} fullWidth />
                </Grid>
                <Grid size={{ xs: 12, md: 3 }}>
                  <TextField label="รุ่น (Model)" size="small" value={form.deviceModel} onChange={(event) => updateForm('deviceModel', event.target.value)} fullWidth />
                </Grid>
                <Grid size={{ xs: 12, md: 3 }}>
                  <TextField label="หมายเลขเครื่อง (Serial No.)" size="small" value={form.serialNo} onChange={(event) => updateForm('serialNo', event.target.value)} fullWidth />
                </Grid>
                <Grid size={{ xs: 12, md: 3 }}>
                  <TextField
                    select
                    label="รายการที่ตรวจสอบค่าความคลาดเคลื่อน"
                    size="small"
                    value={form.parameter}
                    disabled={isEditMode}
                    onChange={(event) => updateForm('parameter', event.target.value)}
                    fullWidth
                  >
                    {getBodCodParameters(report.allowedParameterCodes).map((parameter) => (
                      <MenuItem key={parameter} value={parameter}>{parameter}</MenuItem>
                    ))}
                  </TextField>
                </Grid>
              </Grid>
            </SectionPaper>

            <SectionPaper title="ผลการตรวจสอบความคลาดเคลื่อน">
              <Grid container spacing={2}>
                <Grid size={{ xs: 12, md: 3 }}>
                  <DatePicker
                    label="วันที่เก็บตัวอย่าง"
                    value={getBodCodDatePickerValue(measurementResult.sampleDate)}
                    onChange={(nextValue) => {
                      updateMeasurementResult('sampleDate', nextValue?.isValid?.() ? formatThaiDateValue(nextValue.toDate()) : '')
                    }}
                    format="DD/MM/YYYY"
                    slotProps={{
                      textField: {
                        size: 'small',
                        fullWidth: true,
                      },
                    }}
                  />
                </Grid>
                <Grid size={{ xs: 12, md: 3 }}>
                  <TimePicker
                    label="เวลาที่เก็บตัวอย่าง"
                    value={getBodCodTimePickerValue(measurementResult.sampleTime)}
                    onChange={(nextValue) => {
                      updateMeasurementResult('sampleTime', nextValue?.isValid?.() ? nextValue.format('HH:mm') : '')
                    }}
                    ampm={false}
                    format="HH:mm"
                    slotProps={{
                      textField: {
                        size: 'small',
                        fullWidth: true,
                      },
                    }}
                  />
                </Grid>
                <Grid size={{ xs: 12 }} sx={{ display: { xs: 'none', md: 'block' } }} />
                <Grid size={{ xs: 12, md: 3 }}>
                  <TextField
                    label="ค่าที่เครื่องมือตรวจวัดได้ (M)"
                    size="small"
                    value={measurementResult.deviceValue}
                    error={Boolean(deviceValueError)}
                    helperText={deviceValueError}
                    onChange={(event) => {
                      setDeviceValueError('')
                      updateMeasurementResult('deviceValue', event.target.value)
                    }}
                    fullWidth
                  />
                </Grid>
                <Grid size={{ xs: 12, md: 3 }}>
                  <TextField
                    label="ค่าที่ห้องปฏิบัติการวิเคราะห์ได้ (T)"
                    size="small"
                    value={measurementResult.labValue}
                    onChange={(event) => updateMeasurementResult('labValue', event.target.value)}
                    fullWidth
                  />
                </Grid>
                <Grid size={{ xs: 12, md: 3 }}>
                  <ReadOnlyField label="ค่าความคลาดเคลื่อน (E)" value={measurementErrorValue} />
                </Grid>
                <Grid size={{ xs: 12, md: 3 }}>
                  <ReadOnlyField label="ค่าความคลาดเคลื่อนตามประกาศฯ" value={standardErrorDisplay} />
                </Grid>
              </Grid>
            </SectionPaper>

            <SectionPaper title="เอกสารแนบ (JPG / PNG / PDF) (ขนาดไม่เกิน 2 Mb)*">
              <Grid container spacing={2}>
                {[
                  ['samplePhotos', 'ภาพถ่ายขณะเก็บตัวอย่าง'],
                  ['devicePhotos', 'ภาพหน้าเครื่องมือตรวจวัดที่แสดง ณ เวลาที่เก็บตัวอย่าง'],
                  ['labReports', 'รายงานผลจากห้องปฏิบัติการ'],
                ].map(([field, label]) => (
                  <Grid key={field} size={{ xs: 12, md: 4 }}>
                    <AttachmentFileInput
                      label={label}
                      files={attachmentFiles[field]}
                      onChange={(nextFiles) => updateAttachmentFiles(field, nextFiles)}
                    />
                  </Grid>
                ))}
              </Grid>
            </SectionPaper>

            <SectionPaper title="ผู้รายงานผลการทดสอบ">
              <Grid container spacing={2}>
                <Grid size={{ xs: 12, md: 3 }}>
                  <TextField label="ชื่อ-นามสกุล" size="small" value={form.reporterName} onChange={(event) => updateForm('reporterName', event.target.value)} fullWidth />
                </Grid>
                <Grid size={{ xs: 12, md: 3 }}>
                  <TextField label="ตำแหน่ง" size="small" value={form.reporterPosition} onChange={(event) => updateForm('reporterPosition', event.target.value)} fullWidth />
                </Grid>
              </Grid>
            </SectionPaper>
          </Stack>
        </Box>
        <Divider />
        <Stack
          direction="row"
          spacing={1.5}
          sx={{
            px: { xs: 2, md: 3 },
            py: 1.5,
            justifyContent: 'center',
            bgcolor: 'background.paper',
          }}
        >
          <Button variant="outlined" color="inherit" onClick={onClose}>
            ยกเลิก
          </Button>
          <Button variant="contained" disabled={validating} onClick={handlePreview}>
            {isEditMode ? 'บันทึกการแก้ไข' : 'บันทึกแบบฟอร์ม'}
          </Button>
        </Stack>
      </Stack>
      </Drawer>
    </LocalizationProvider>
  )
}

function FactoryActions({ row, onOpenMonitoringPoints }) {
  return (
    <Stack direction="row" spacing={1} sx={tableActionStackSx}>
      <Button size="small" variant="outlined" onClick={() => onOpenMonitoringPoints?.(row)}>
        รายละเอียดจุดตรวจวัด
      </Button>
    </Stack>
  )
}

function ReportActions({ row, mode, actionContext, onOpenReport, onOpenResultNotice }) {
  const actions = getBodCodActions(row, actionContext)
  const { edit: canEdit, process: canProcess, viewNotice: canOpenResultNotice, fillNotice: canFillResultNotice } = actions
  return (
    <Stack direction="row" spacing={1} sx={tableActionStackSx}>
      <Button size="small" variant="outlined" disabled={!actions.view} onClick={() => onOpenReport?.(row, 'view')}>
        แบบรายงานผล
      </Button>
      <Button size="small" variant="outlined" disabled={!canOpenResultNotice} onClick={() => onOpenResultNotice?.(row)}>
        แบบแจ้งผล
      </Button>
      {actions.showEdit && (
        <Button size="small" variant="contained" disabled={!canEdit} onClick={() => onOpenReport?.(row, 'edit')}>
          แก้ไข
        </Button>
      )}
      {mode === 'operator' ? (
        <Button size="small" variant="outlined" color="error" disabled={!actions.cancel} onClick={() => onOpenReport?.(row, 'cancel')}>
          ยกเลิกคำขอ
        </Button>
      ) : (
        <>
          <Button size="small" variant="contained" disabled={!canFillResultNotice} onClick={() => onOpenResultNotice?.(row, 'edit')}>
            กรอกแบบแจ้งผล
          </Button>
          <Button size="small" variant="contained" disabled={!canProcess} onClick={() => onOpenReport?.(row, 'review')}>
            ดำเนินการ
          </Button>
        </>
      )}
    </Stack>
  )
}

function getFactoryColumns(onOpenMonitoringPoints) {
  return [
    { field: 'factoryName', headerName: 'ชื่อโรงงาน/บริษัท', width: 240 },
    { field: 'newRegistrationNo', headerName: 'เลขทะเบียนโรงงาน (ใหม่)', width: 190 },
    { field: 'oldRegistrationNo', headerName: 'เลขทะเบียนโรงงาน (เก่า)', width: 190 },
    { field: 'industryType', headerName: 'ประเภทอุตสาหกรรม', width: 170 },
    { field: 'province', headerName: 'จังหวัด', width: 130 },
    { field: 'monitoringPointCount', headerName: 'จำนวนจุดตรวจวัด', width: 150, type: 'number' },
    {
      field: 'actions',
      headerName: 'จัดการ',
      width: 190,
      sortable: false,
      filterable: false,
      renderCell: (params) => (
        <FactoryActions row={params.row} onOpenMonitoringPoints={onOpenMonitoringPoints} />
      ),
    },
  ]
}

function getReportColumns(mode, actionContext, onOpenReport, onOpenResultNotice) {
  return [
    { field: 'factoryName', headerName: 'ชื่อโรงงาน/บริษัท', width: 260 },
    { field: 'factoryRegistration', headerName: 'เลขทะเบียนโรงงาน', width: 190 },
    { field: 'province', headerName: 'จังหวัด', width: 130 },
    { field: 'monitoringPointCode', headerName: 'รหัสจุดตรวจวัด', width: 130 },
    { field: 'monitoringPointName', headerName: 'ชื่อจุดตรวจวัด', width: 190 },
    { field: 'reportRound', headerName: 'รอบรายงาน', width: 140 },
    { field: 'reportSequenceNo', headerName: 'ครั้งที่รายงาน', width: 140, valueGetter: (_, row) => getBodCodSequenceLabel(row) },
    { field: 'year', headerName: 'ปี พ.ศ.', width: 120 },
    { field: 'reportNo', headerName: 'เลขที่รายงาน', width: 170 },
    { field: 'submittedDate', headerName: 'วันที่ยื่นรายงาน', width: 160 },
    { field: 'reviewedDate', headerName: 'วันที่พิจารณา', width: 160 },
    {
      field: 'status',
      headerName: 'สถานะ',
      width: 180,
      renderCell: (params) => <StatusChip value={params.value} statusCode={params.row.statusCode} />,
    },
    {
      field: 'actions',
      headerName: 'จัดการ',
      width: mode === 'operator' ? 390 : 620,
      sortable: false,
      filterable: false,
      renderCell: (params) => (
        <ReportActions
          row={params.row}
          mode={mode}
          actionContext={actionContext}
          onOpenReport={onOpenReport}
          onOpenResultNotice={onOpenResultNotice}
        />
      ),
    },
  ]
}

const dataGridLocaleText = {
  noRowsLabel: 'ไม่มีข้อมูล',
  columnMenuSortAsc: 'เรียงจากน้อยไปมาก',
  columnMenuSortDesc: 'เรียงจากมากไปน้อย',
  columnMenuFilter: 'ตัวกรอง',
  columnMenuHideColumn: 'ซ่อนคอลัมน์',
  columnMenuManageColumns: 'จัดการคอลัมน์',
  footerRowSelected: (count) => `เลือก ${count.toLocaleString('th-TH')} รายการ`,
}

const dataGridSx = {
  border: 0,
  '& .MuiDataGrid-columnHeaders': {
    borderTop: 1,
    borderBottom: 1,
    borderColor: 'divider',
  },
  '& .MuiDataGrid-columnHeaderTitle': {
    fontWeight: 600,
  },
  '& .MuiDataGrid-cell': {
    alignItems: 'center',
    borderColor: 'divider',
  },
  '& .MuiDataGrid-cell--textLeft': {
    display: 'flex',
    alignItems: 'center',
  },
  '& .MuiDataGrid-row--lastVisible .MuiDataGrid-cell': {
    borderBottom: 1,
    borderColor: 'divider',
  },
  '& .MuiDataGrid-toolbarLabel': {
    fontWeight: 600,
  },
}

function BodCodReportPage({ userType = '', accessToken = '', roleCode = '', roleCodes = [], currentUser = null, permissions }) {
  const isOfficer = userType === 'officer'
  const actionContext = useMemo(() => ({ userType, roleCode, roleCodes, permissions }), [userType, roleCode, roleCodes, permissions])
  const pageActions = getBodCodActions({}, actionContext)
  const [cancelReport, setCancelReport] = useState(null)
  const [cancelError, setCancelError] = useState('')
  const [cancelSubmitting, setCancelSubmitting] = useState(false)
  const [cancelNeedsReload, setCancelNeedsReload] = useState(false)
  const cancelInFlight = useRef(false)
  const [successMessage, setSuccessMessage] = useState('')
  const availableSubMenus = isOfficer ? officerSubMenus : operatorSubMenus
  const [factoryTableRows, setFactoryTableRows] = useState([])
  const [reportTableRows, setReportTableRows] = useState([])
  const pendingReportCount = accessToken ? countPendingBodCodReports(reportTableRows, actionContext) : 0
  const [tableLoading, setTableLoading] = useState(false)
  const [tableError, setTableError] = useState('')
  const [previewSubmitting, setPreviewSubmitting] = useState(false)
  const [previewSubmitError, setPreviewSubmitError] = useState('')
  const [selectedSubMenu, setSelectedSubMenu] = useState(() => (isOfficer ? 'reports' : 'factories'))
  const [monitoringPointFactory, setMonitoringPointFactory] = useState(null)
  const [reportForm, setReportForm] = useState(null)
  const [formError, setFormError] = useState('')
  const [formValidating, setFormValidating] = useState(false)
  const [previewReport, setPreviewReport] = useState(null)
  const [previewMode, setPreviewMode] = useState('view')
  const [resultNoticeReport, setResultNoticeReport] = useState(null)
  const [resultNoticeMode, setResultNoticeMode] = useState('view')
  const [resultNoticeSubmitting, setResultNoticeSubmitting] = useState(false)
  const [resultNoticeSubmitError, setResultNoticeSubmitError] = useState('')
  const effectiveSubMenu = availableSubMenus.some((menu) => menu.value === selectedSubMenu)
    ? selectedSubMenu
    : availableSubMenus[0].value
  const fetchFactoryRows = useCallback(async ({ signal } = {}) => {
    if (!accessToken) {
      return []
    }

    const result = await fetch(`${bodCodDeviationReportsApiBaseUrl}/factories`, {
      signal,
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    })
    const response = await readBodCodApiResponse(result, 'โหลดรายชื่อโรงงานไม่สำเร็จ')

    return Array.isArray(response?.data) ? response.data.map(mapBodCodFactoryRow) : []
  }, [accessToken])
  const fetchReportRows = useCallback(async ({ signal } = {}) => {
    if (!accessToken) {
      return []
    }

    const result = await fetch(bodCodDeviationReportsApiBaseUrl, {
      signal,
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    })
    const response = await readBodCodApiResponse(result, 'โหลดรายการรายงานไม่สำเร็จ')

    if (!Array.isArray(response?.data)) throw new Error('รูปแบบข้อมูลรายการรายงานไม่ถูกต้อง')
    return response.data.map((row, index) => mapBodCodReportRow(row, index, { isOperatorView: !isOfficer }))
  }, [accessToken, isOfficer])
  const fetchReportDetail = useCallback(async (row) => {
    if (!accessToken) {
      throw new Error('กรุณาเข้าสู่ระบบเพื่อโหลดรายละเอียดรายงาน')
    }

    if (!Number.isSafeInteger(Number(row?.id)) || Number(row.id) <= 0) {
      throw new Error('ไม่พบรหัสรายงาน')
    }

    const result = await fetch(`${bodCodDeviationReportsApiBaseUrl}/${row.id}`, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    })
    const response = await readBodCodApiResponse(result, 'โหลดรายละเอียดรายงานไม่สำเร็จ')
    if (!response.data || Number(response.data.id) !== Number(row.id)) throw new Error('ข้อมูลตอบกลับไม่ตรงกับคำขอที่เลือก')
    return mapBodCodReportDetail(response.data, row, { isOperatorView: !isOfficer })
  }, [accessToken, isOfficer])
  const loadFactoryRows = useCallback(async (options) => {
    const rows = await fetchFactoryRows(options)
    setFactoryTableRows(rows)
    return rows
  }, [fetchFactoryRows])
  const loadReportRows = useCallback(async (options) => {
    const rows = await fetchReportRows(options)
    setReportTableRows(rows)
    return rows
  }, [fetchReportRows])
  const reloadCurrentTable = useCallback(async () => {
    if (effectiveSubMenu !== 'factories') {
      await loadReportRows()
      return
    }

    await loadFactoryRows()
  }, [effectiveSubMenu, loadFactoryRows, loadReportRows])
  useEffect(() => {
    if (effectiveSubMenu !== 'factories') {
      return
    }

    const controller = new AbortController()
    fetchFactoryRows({ signal: controller.signal })
      .then((rows) => {
        setFactoryTableRows(rows)
        setTableError('')
      })
      .catch((error) => {
        if (error.name !== 'AbortError') {
          setFactoryTableRows([])
          setTableError(error instanceof Error ? error.message : 'โหลดรายชื่อโรงงานไม่สำเร็จ')
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setTableLoading(false)
        }
      })

    return () => controller.abort()
  }, [effectiveSubMenu, fetchFactoryRows, isOfficer])
  useEffect(() => {
    const controller = new AbortController()
    fetchReportRows({ signal: controller.signal })
      .then((rows) => {
        if (controller.signal.aborted) return
        setReportTableRows(rows)
        if (effectiveSubMenu !== 'factories') setTableError('')
      })
      .catch((error) => {
        if (error.name !== 'AbortError') {
          setReportTableRows([])
          if (effectiveSubMenu !== 'factories') setTableError(error instanceof Error ? error.message : 'โหลดรายการรายงานไม่สำเร็จ')
        }
      })
      .finally(() => {
        if (!controller.signal.aborted && effectiveSubMenu !== 'factories') {
          setTableLoading(false)
        }
      })

    return () => controller.abort()
  }, [effectiveSubMenu, fetchReportRows, isOfficer])
  const factoryColumns = useMemo(() => getFactoryColumns(setMonitoringPointFactory), [])
  const reportColumns = useMemo(
    () => getReportColumns(isOfficer ? 'officer' : 'operator', actionContext, (row, mode) => {
      setTableError('')
      fetchReportDetail(row)
        .then((detail) => {
          const actions = getBodCodActions(detail, actionContext)
          const action = ({ review: 'process', edit: 'edit', cancel: 'cancel' })[mode] ?? 'view'
          if (!actions[action]) throw new Error('สิทธิ์หรือสถานะปัจจุบันไม่อนุญาตให้ดำเนินการ')
          if (mode === 'cancel') {
            setCancelError('')
            setCancelNeedsReload(false)
            setCancelReport(detail)
            return
          }
          if (mode === 'edit') {
            setFormError('')
            setReportForm(makeEditableReport(detail))
            return
          }

          setPreviewMode(mode ?? 'view')
          setPreviewReport(detail)
        })
        .catch((error) => {
          setTableError(error instanceof Error ? error.message : 'โหลดรายละเอียดรายงานไม่สำเร็จ')
        })
    }, (row, mode = 'view') => {
      setTableError('')
      setResultNoticeSubmitError('')
      fetchReportDetail(row)
        .then((detail) => {
          const actions = getBodCodActions(detail, actionContext)
          if (!(mode === 'edit' ? actions.fillNotice : actions.viewNotice)) throw new Error('สิทธิ์หรือสถานะปัจจุบันไม่อนุญาตให้ดำเนินการ')
          setResultNoticeMode(mode)
          setResultNoticeReport(detail)
        })
        .catch((error) => {
          setResultNoticeReport(null)
          setTableError(error instanceof Error ? error.message : 'โหลดรายละเอียดรายงานไม่สำเร็จ')
        })
    }),
    [fetchReportDetail, isOfficer, actionContext],
  )
  const refreshTablesAfterMutation = async () => {
    try {
      await loadReportRows()
      await loadFactoryRows()
    } catch (error) {
      setTableError(`ดำเนินการสำเร็จแล้ว แต่โหลดข้อมูลล่าสุดไม่สำเร็จ: ${error.message}`)
    }
  }
  const confirmCancelReport = async () => {
    if (cancelInFlight.current || !cancelReport || cancelNeedsReload) return
    cancelInFlight.current = true
    setCancelSubmitting(true)
    setCancelError('')
    const report = cancelReport
    try {
      const latest = await fetchReportDetail(report)
      setCancelReport(latest)
      if (!getBodCodActions(latest, actionContext).cancel) throw new Error('สิทธิ์หรือสถานะล่าสุดไม่อนุญาตให้ยกเลิกคำขอ')
      const cancelled = await cancelBodCodReport(latest.id, accessToken)
      setReportTableRows((rows) => rows.map((row) => String(row.id) === String(cancelled.id)
        ? { ...row, ...cancelled, status: 'ยกเลิก', statusLabel: 'ยกเลิก' } : row))
      setCancelReport(null)
      setSuccessMessage(`ยกเลิกคำขอเลขที่ ${latest.reportNo} แล้ว`)
      await refreshTablesAfterMutation()
    } catch (error) {
      setCancelError(error instanceof Error ? error.message : 'ยกเลิกคำขอไม่สำเร็จ')
      // A timeout may follow a successful mutation. Read state, never retry the POST automatically.
      setCancelNeedsReload(true)
      try {
        const latest = await fetchReportDetail(report)
        setCancelReport(latest)
        setCancelNeedsReload(false)
        if (latest.statusCode === 'CANCELLED') setCancelError('สถานะล่าสุด: คำขอนี้ถูกยกเลิกแล้ว')
        await loadReportRows()
        await loadFactoryRows()
      } catch {
        setCancelNeedsReload(true)
        setCancelError(`${error.message} กรุณาปิดหน้าต่างและโหลดข้อมูลใหม่ก่อนดำเนินการอีกครั้ง`)
      }
    } finally {
      cancelInFlight.current = false
      setCancelSubmitting(false)
    }
  }
  const recoverSubmissionConflict = async (error, report) => {
    const action = getBodCodConflictAction(error, report)
    if (!action) return false
    if (action === 'reload-period') {
      const factories = await loadFactoryRows()
      const factory = factories.find((item) => String(item.factoryId) === String(report.factoryId))
      const points = factory?.measurementPoints ?? []
      const matches = points.filter((point) => report.monitoringPointId != null
        ? String(point.connectedMeasurementPointId ?? point.id) === String(report.monitoringPointId)
        : point.code === report.monitoringPointCode)
      if (!factory || matches.length !== 1) throw new Error('โหลดโรงงานล่าสุดแล้ว แต่ไม่พบจุดตรวจวัดเดิม กรุณาเลือกจุดตรวจวัดใหม่')
      const fresh = makeDraftReport(factory, matches[0], getBodCodPeriod().roundNo, currentUser)
      setReportForm({
        ...report, id: fresh.id, year: fresh.year, roundNo: fresh.roundNo, reportRound: fresh.reportRound,
        allowedParameterCodes: fresh.allowedParameterCodes,
        parameter: fresh.allowedParameterCodes.includes(report.parameter) ? report.parameter : '',
        monitoringPointId: fresh.monitoringPointId, monitoringPointCode: fresh.monitoringPointCode,
        pointCode: fresh.pointCode, monitoringPointName: fresh.monitoringPointName, pointName: fresh.pointName,
        factoryName: fresh.factoryName, factoryRegistration: fresh.factoryRegistration,
        province: fresh.province, factoryAddress: fresh.factoryAddress, businessActivity: fresh.businessActivity,
      })
      setFormError('รอบรายงานเดิมปิดแล้ว โหลดรอบปัจจุบันให้แล้ว กรุณาตรวจสอบข้อมูลก่อนส่งอีกครั้ง')
      setPreviewReport(null)
      setPreviewMode('view')
      return true
    }
    const rows = await loadReportRows()
    const target = action === 'open-pending' ? findPendingBodCodReport(report, rows) : report.mode === 'edit' ? report : null
    if (!target) return false
    const latest = await fetchReportDetail(target)
    setPreviewReport(latest)
    setPreviewMode('view')
    setPreviewSubmitError(action === 'open-pending' ? 'มีคำขอค้างของจุดตรวจวัดและพารามิเตอร์นี้ เปิดคำขอเดิมให้แล้ว' : error.message)
    return true
  }
  const refreshWorkflowConflict = async (error, report, notice = false) => {
    if (![403, 409].includes(error?.status)) return
    try {
      const latest = await fetchReportDetail(report)
      const actions = getBodCodActions(latest, actionContext)
      if (notice) {
        if (error.details?.reason !== 'RESULT_NOTICE_REQUIRED') setResultNoticeReport(latest)
        setResultNoticeMode(actions.fillNotice ? 'edit' : 'view')
      } else {
        setPreviewReport(latest)
        setPreviewMode(actions.process ? 'review' : 'view')
      }
      await loadReportRows()
    } catch {
      if (notice) setResultNoticeMode('view')
      else setPreviewMode('view')
      setTableError('โหลดสถานะล่าสุดไม่สำเร็จ กรุณาโหลดรายการใหม่ก่อนดำเนินการต่อ')
    }
  }
  const confirmResultNotice = async (report, noticeForm) => {
    if (!report) return
    if (!getBodCodActions(report, actionContext).fillNotice) {
      setResultNoticeSubmitError('สิทธิ์หรือสถานะปัจจุบันไม่อนุญาตให้บันทึกแบบแจ้งผล')
      return
    }

    if (!accessToken) {
      setResultNoticeSubmitError('กรุณาเข้าสู่ระบบเจ้าหน้าที่เพื่อบันทึกแบบแจ้งผล')
      return
    }

    setResultNoticeSubmitting(true)
    setResultNoticeSubmitError('')

    try {
      const latest = await fetchReportDetail(report)
      if (!getBodCodActions(latest, actionContext).fillNotice) {
        throw Object.assign(new Error('สิทธิ์หรือขั้นตอนล่าสุดไม่อนุญาตให้บันทึกแบบแจ้งผล'), { status: 409 })
      }
      const result = await fetch(`${bodCodDeviationReportsApiBaseUrl}/${report.id}/result-notice`, {
        method: latest.resultNotice ? 'PUT' : 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify(buildBodCodResultNoticePayload(noticeForm)),
      })
      const saved = await readBodCodApiResponse(result, 'บันทึกแบบแจ้งผลไม่สำเร็จ')
      await submitWorkflowAction({ ...latest, ...saved.data }, 'APPROVE', 'บันทึกแบบแจ้งผลและส่งอนุมัติ', true)
      setResultNoticeReport(null)
      setResultNoticeMode('view')
      await loadReportRows()
    } catch (error) {
      await refreshWorkflowConflict(error, report, true)
      setResultNoticeSubmitError(error.details?.reason === 'RESULT_NOTICE_REQUIRED'
        ? 'กรุณาบันทึกแบบแจ้งผลก่อนส่งอนุมัติ'
        : error instanceof Error ? error.message : 'ส่งอนุมัติไม่สำเร็จ')
    } finally {
      setResultNoticeSubmitting(false)
    }
  }
  const submitPreviewReport = async (report) => {
    if (!accessToken) {
      setPreviewSubmitError('กรุณาเข้าสู่ระบบเพื่อส่งแบบฟอร์ม')
      return
    }

    setPreviewSubmitting(true)
    setPreviewSubmitError('')

    try {
      const isEditMode = previewMode === 'edit' || report?.mode === 'edit'
      const actions = getBodCodActions(report, actionContext)
      if (!(isEditMode ? actions.edit : actions.create)) throw new Error('ไม่มีสิทธิ์ส่งแบบฟอร์ม')
      if (isEditMode) {
        const latest = await fetchReportDetail(report)
        if (!getBodCodActions(latest, actionContext).edit || hasBodCodIdentityChanged(report, getBodCodIdentity(latest))) {
          throw Object.assign(new Error('สถานะหรือข้อมูลอ้างอิงของคำขอเปลี่ยนไป กรุณาเปิดข้อมูลล่าสุด'), { status: 409 })
        }
      }
      const currentReports = isEditMode ? [] : await fetchReportRows()
      const submissionError = getBodCodSubmissionError(report, currentReports)
      if (submissionError) throw new Error(submissionError)
      const payload = await buildBodCodReportPayload(report, accessToken)
      const result = await fetch(
        isEditMode
          ? `${bodCodDeviationReportsApiBaseUrl}/${report.id}/resubmission`
          : bodCodDeviationReportsApiBaseUrl,
        {
          method: isEditMode ? 'PUT' : 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify(payload),
        },
      )
      await readBodCodApiResponse(result, isEditMode ? 'บันทึกการแก้ไขไม่สำเร็จ' : 'ส่งแบบฟอร์มไม่สำเร็จ')
      setPreviewReport(null)
      setPreviewMode('view')
      await reloadCurrentTable()
    } catch (error) {
      try {
        if (await recoverSubmissionConflict(error, report)) return
      } catch (recoveryError) {
        setPreviewSubmitError(`${error.message} โหลดข้อมูลล่าสุดไม่สำเร็จ: ${recoveryError.message}`)
        return
      }
      setPreviewSubmitError(error instanceof Error ? error.message : 'ส่งแบบฟอร์มไม่สำเร็จ')
    } finally {
      setPreviewSubmitting(false)
    }
  }
  const submitWorkflowAction = async (report, action, officerNote = '', notice = false) => {
    const latest = await fetchReportDetail(report)
    if (report.currentStep?.roleCode !== latest.currentStep?.roleCode) {
      throw Object.assign(new Error('ขั้นตอนของคำขอเปลี่ยนไป กรุณาตรวจสอบข้อมูลล่าสุด'), { status: 409 })
    }
    const actions = getBodCodActions(latest, actionContext)
    const allowed = action === 'REQUEST_REVISION'
      ? actions.requestRevision
      : action === 'REJECT'
        ? actions.reject
        : notice
          ? actions.fillNotice
          : actions.approve
    if (!allowed) throw Object.assign(new Error('สิทธิ์หรือสถานะล่าสุดไม่อนุญาตให้ดำเนินการ'), { status: 409 })
    if (!accessToken) {
      throw new Error('กรุณาเข้าสู่ระบบเจ้าหน้าที่เพื่อดำเนินการ')
    }

    if (!report?.id) {
      throw new Error('ไม่พบรหัสรายงานสำหรับดำเนินการ')
    }

    const note = String(officerNote ?? '').trim()
    const payload = { action }

    if (note || action === 'APPROVE') {
      payload.officerNote = note || 'ข้อมูลถูกต้อง ส่งต่อผู้อนุมัติ'
    }

    if (action === 'REQUEST_REVISION') {
      payload.revisionReason = note
    }

    const result = await fetch(`${bodCodDeviationReportsApiBaseUrl}/${report.id}/workflow-actions`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(payload),
    })
    await readBodCodApiResponse(
      result,
      action === 'REQUEST_REVISION'
        ? 'แจ้งแก้ไขไม่สำเร็จ'
        : action === 'REJECT'
          ? 'ไม่อนุมัติรายงานไม่สำเร็จ'
          : 'ผ่านการพิจารณาไม่สำเร็จ',
    )
  }
  const requestReportRevision = async (report, officerNote) => {
    setPreviewSubmitError('')
    try {
      await submitWorkflowAction(report, 'REQUEST_REVISION', officerNote)
    } catch (error) {
      await refreshWorkflowConflict(error, report)
      throw error
    }
    setPreviewReport(null)
    setPreviewMode('view')
    await loadReportRows()
  }
  const approveReport = async (report) => {
    setPreviewSubmitting(true)
    setPreviewSubmitError('')

    try {
      await submitWorkflowAction(report, 'APPROVE', report.currentStep?.roleCode === 'APPROVER' ? 'อนุมัติรายงาน' : 'ตรวจสอบข้อมูลถูกต้องแล้ว')
      setPreviewReport(null)
      setPreviewMode('view')
      await loadReportRows()
    } catch (error) {
      await refreshWorkflowConflict(error, report)
      setPreviewSubmitError(error instanceof Error ? error.message : 'ผ่านการพิจารณาไม่สำเร็จ')
    } finally {
      setPreviewSubmitting(false)
    }
  }
  const rejectReport = async (report) => {
    setPreviewSubmitting(true)
    setPreviewSubmitError('')

    try {
      await submitWorkflowAction(report, 'REJECT')
      setPreviewReport(null)
      setPreviewMode('view')
      await loadReportRows()
    } catch (error) {
      await refreshWorkflowConflict(error, report)
      setPreviewSubmitError(error instanceof Error ? error.message : 'ไม่อนุมัติรายงานไม่สำเร็จ')
    } finally {
      setPreviewSubmitting(false)
    }
  }
  const table = useMemo(() => {
    if (effectiveSubMenu === 'factories') {
      return {
        title: 'รายชื่อโรงงาน',
        rows: factoryTableRows,
        columns: factoryColumns,
      }
    }

    return {
      title: isOfficer ? 'รายการส่งแบบรายงาน' : 'ประวัติการรายงาน',
      rows: reportTableRows,
      columns: reportColumns,
    }
  }, [effectiveSubMenu, factoryColumns, factoryTableRows, isOfficer, reportColumns, reportTableRows])
  const isStatisticsSubMenu = effectiveSubMenu === 'statistics'

  return (
    <>
      <Stack spacing={2} sx={{ height: '100%', minHeight: 0 }}>
        <Paper elevation={0} sx={{ border: 1, borderColor: 'divider' }}>
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={2}
            sx={{
              px: { xs: 2, md: 3 },
              py: { xs: 1.5, md: 2 },
              alignItems: { xs: 'stretch', sm: 'center' },
              justifyContent: 'space-between',
            }}
          >
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="h5" component="h1" fontWeight={700}>
                รายงานค่าความคลาดเคลื่อน BOD/COD Online
              </Typography>
            </Box>
            <Tabs
              value={effectiveSubMenu}
              onChange={(_, value) => setSelectedSubMenu(value)}
              variant="scrollable"
              scrollButtons="auto"
              aria-label="เมนูย่อยรายงานค่าความคลาดเคลื่อน BOD/COD"
              sx={{
                minHeight: 40,
                '& .MuiTab-root': {
                  minHeight: 40,
                },
              }}
            >
              {availableSubMenus.map((menu) => (
                <Tab
                  key={menu.value}
                  value={menu.value}
                  label={menu.value === 'reports' && pendingReportCount > 0 ? (
                    <Badge
                      badgeContent={pendingReportCount}
                      color="error"
                      sx={{ pr: 1.75, '& .MuiBadge-badge': { minWidth: 18, height: 18, px: 0.6, fontSize: 10, fontWeight: 700 } }}
                    >
                      <Box component="span">{menu.label}</Box>
                    </Badge>
                  ) : menu.label}
                />
              ))}
            </Tabs>
          </Stack>
        </Paper>

        {isStatisticsSubMenu ? (
          <Box sx={{ flex: 1, minHeight: 0 }}>
            <OfficerStatisticsPanel title="สถิติข้อมูลรายงานค่าความคลาดเคลื่อน BOD/COD Online" showRoundFilter />
          </Box>
        ) : (
          <Paper
            elevation={0}
            sx={{
              flex: 1,
              minHeight: 0,
              border: 1,
              borderColor: 'divider',
              overflow: 'hidden',
            }}
          >
            {tableError ? (
              <Alert severity="error" sx={{ borderRadius: 0 }}>
                {tableError}
              </Alert>
            ) : null}
            <DataGrid
              rows={table.rows}
              columns={table.columns}
              loading={tableLoading}
              disableRowSelectionOnClick
              showToolbar
              showCellVerticalBorder
              showColumnVerticalBorder
              label={table.title}
              pageSizeOptions={[25, 50, 100]}
              initialState={{
                pagination: {
                  paginationModel: { page: 0, pageSize: 25 },
                },
              }}
              localeText={dataGridLocaleText}
              sx={dataGridSx}
            />
          </Paper>
        )}
      </Stack>
      <MonitoringPointDialog
        open={Boolean(monitoringPointFactory)}
        factory={monitoringPointFactory}
        canCreate={pageActions.create}
        onClose={() => setMonitoringPointFactory(null)}
        onOpenReport={(factory, point, reportRound) => {
          if (!pageActions.create || Number(reportRound) !== getBodCodPeriod().roundNo) return
          setFormError('')
          setReportForm(makeDraftReport(factory, point, reportRound, currentUser))
          setMonitoringPointFactory(null)
        }}
      />
      <Dialog open={Boolean(cancelReport)} onClose={() => { if (!cancelInFlight.current) setCancelReport(null) }} fullWidth maxWidth="xs">
        <DialogTitle>ยืนยันการยกเลิกคำขอ</DialogTitle>
        <DialogContent dividers>
          <Typography>ยืนยันยกเลิกคำขอเลขที่ {cancelReport?.reportNo} หรือไม่?</Typography>
          {cancelError && <Alert severity="warning" sx={{ mt: 2 }}>{cancelError}</Alert>}
        </DialogContent>
        <DialogActions>
          <Button disabled={cancelSubmitting} onClick={() => setCancelReport(null)}>กลับ</Button>
          <Button color="error" variant="contained"
            disabled={cancelSubmitting || cancelNeedsReload || !getBodCodActions(cancelReport ?? {}, actionContext).cancel}
            onClick={confirmCancelReport}>
            {cancelSubmitting ? 'กำลังยกเลิกคำขอ' : 'ยืนยันยกเลิกคำขอ'}
          </Button>
        </DialogActions>
      </Dialog>
      <BodCodReportFormSheet
        key={reportForm?.id ?? 'bod-cod-report-form'}
        open={Boolean(reportForm)}
        report={reportForm}
        validationError={formError}
        validating={formValidating}
        onClose={() => { if (!formValidating) setReportForm(null) }}
        onPreview={async (report) => {
          if (formValidating) return
          setFormValidating(true)
          setFormError('')
          try {
            const rows = report.mode === 'edit' ? [] : await fetchReportRows()
            const error = getBodCodSubmissionError(report, rows)
            if (error) throw new Error(error)
            setPreviewMode(report?.mode === 'edit' ? 'edit' : 'submit')
            setPreviewSubmitError('')
            setPreviewReport(report)
            setReportForm(null)
          } catch (error) {
            setFormError(error instanceof Error ? error.message : 'ตรวจสอบคำขอเดิมไม่สำเร็จ')
          } finally {
            setFormValidating(false)
          }
        }}
      />
      <ReportPreviewDialog
        open={Boolean(previewReport)}
        report={previewReport}
        mode={previewMode}
        submitting={previewSubmitting}
        submitError={previewSubmitError}
        onClose={() => {
          setPreviewReport(null)
          setPreviewMode('view')
          setPreviewSubmitError('')
        }}
        onSubmit={submitPreviewReport}
        onRequestRevision={requestReportRevision}
        onReject={rejectReport}
        onApprove={approveReport}
        actionContext={actionContext}
      />
      <ResultNoticeDialog
        key={resultNoticeReport ? `${resultNoticeReport.id}-${resultNoticeMode}-${resultNoticeReport.resultNotice?.updatedAt ?? 'new'}` : 'result-notice-dialog'}
        open={Boolean(resultNoticeReport)}
        report={resultNoticeReport}
        mode={resultNoticeMode}
        onClose={() => {
          setResultNoticeReport(null)
          setResultNoticeMode('view')
          setResultNoticeSubmitError('')
        }}
        submitting={resultNoticeSubmitting}
        submitError={resultNoticeSubmitError}
        onConfirm={confirmResultNotice}
      />
      <Snackbar open={Boolean(successMessage)} autoHideDuration={6000} onClose={() => setSuccessMessage('')}>
        <Alert severity="success" onClose={() => setSuccessMessage('')}>{successMessage}</Alert>
      </Snackbar>
    </>
  )
}

export default BodCodReportPage
