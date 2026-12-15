import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Autocomplete,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Drawer,
  FormControl,
  IconButton,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Slide,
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
  Tooltip,
  Typography,
} from '@mui/material'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import CloseIcon from '@mui/icons-material/Close'
import FileDownloadIcon from '@mui/icons-material/FileDownload'
import SearchIcon from '@mui/icons-material/Search'
import StarIcon from '@mui/icons-material/Star'
import StarBorderIcon from '@mui/icons-material/StarBorder'
import { DatePicker } from '@mui/x-date-pickers/DatePicker'
import { PickerDay } from '@mui/x-date-pickers/PickerDay'
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider'
import { AdapterDayjsBuddhist } from '@mui/x-date-pickers/AdapterDayjsBuddhist'
import { PickersLayoutContentWrapper, PickersLayoutRoot, usePickerLayout } from '@mui/x-date-pickers/PickersLayout'
import { ChartsReferenceLine } from '@mui/x-charts/ChartsReferenceLine'
import { LineChart } from '@mui/x-charts/LineChart'
import dayjs from 'dayjs'
import 'dayjs/locale/th'
import diwLogo from '../assets/diwLogo.png'
import locationOptions from '../option/locationOptions.json'
import measurementValueAbbreviationOptions from '../option/measurementValueAbbreviationOptions.json'
import MinuteMeasurementsDialog from '../components/MinuteMeasurementsDialog'
import { formatFactoryAddress } from '../utils/factoryAddress.mjs'
import { getMeasurementHour } from '../utils/minuteMeasurements.mjs'

const longdoMapKey = import.meta.env.VITE_LONGDO_MAP_KEY ?? ''
const longdoMapScriptId = 'longdo-map-script'
const fallbackFactoryLogoBg = '#f3f4f6'

const factoryTypes = [
  { value: 'all', label: 'ทั้งหมด' },
  { value: 'wpms', label: 'WPMS' },
  { value: 'cems', label: 'CEMS' },
]

const sortOptions = [
  { value: 'reference', label: 'จากพิกัดอ้างอิง' },
  { value: 'name', label: 'ชื่อโรงงาน' },
  { value: 'distance', label: 'ระยะทางใกล้สุด' },
]

const referencePoint = { lon: 100.574, lat: 13.91 }
const operatorFactoriesApiUrl = import.meta.env.DEV
  ? '/api-proxy/v1/operator-factory-dashboard'
  : 'https://d-poms.diw.go.th/api/v1/operator-factory-dashboard'
const publicFactoryMapPointsApiUrl = import.meta.env.DEV
  ? '/api-proxy/v1/public/factory-map-points'
  : 'https://d-poms.diw.go.th/api/v1/public/factory-map-points'
const connectedMeasurementPointsApiBaseUrl = import.meta.env.DEV
  ? '/api-proxy/v1/connected-measurement-points'
  : 'https://d-poms.diw.go.th/api/v1/connected-measurement-points'
const logoBackgrounds = ['#dbeafe', '#fef3c7', '#fee2e2', '#dcfce7', '#e0f2fe', '#ffedd5', '#ecfdf3']
const allLocationOption = { label: 'ทั้งหมด', value: 'all' }
const regionOptions = [
  allLocationOption,
  ...locationOptions.regions.filter((region) => region.value !== 'ทั้งหมด' && region.label !== 'ทั้งหมด'),
]
const locationProvinceItems = locationOptions.provinces
const provinceRegionMap = Object.fromEntries(locationProvinceItems.map((province) => [province.value, province.region]))
const datePickerStatusStyles = {
  lowData: { backgroundColor: '#e5e7eb' },
  highData: { backgroundColor: '#dbeafe' },
  normal: { borderColor: '#22c55e' },
  warning: { borderColor: '#f59e0b' },
  exceeded: { borderColor: '#ef4444' },
}
const statisticParameters = ['CO (ppm)', 'NOx (ppm)', 'Temp. (°C)', 'O2 (%)', 'Flow (m3/hr)']
const statisticStatusColors = {
  normal: '#46b529',
  lateData: '#2563eb',
  warning: '#f59e0b',
  exceeded: '#ef4444',
  unavailable: '#9ca3af',
  insufficient: '#9ca3af',
  noData: '#9ca3af',
  invalid: '#9ca3af',
}
const measurementTableNote = '* = ไม่มีการติดตั้ง, - = มีการติดตั้ง แต่ไม่ส่งข้อมูล, ERR = ค่าติดลบ'
const measurementValueStatusColors = {
  normal: '#46b529',
  warning: '#f59e0b',
  critical: '#ef4444',
  invalid: '#ef4444',
}
const latestMeasurementStatusColors = {
  normal: '#46b529',
  lateData: '#2563eb',
  warning: '#f59e0b',
  exceeded: '#ef4444',
  insufficient: '#9ca3af',
  noData: '#9ca3af',
  invalid: '#9ca3af',
}
const factorySystemChipStatusColors = {
  normal: {
    bgcolor: '#16a34a',
    hoverBgcolor: '#15803d',
    color: '#ffffff',
  },
  warning: {
    bgcolor: '#f97316',
    hoverBgcolor: '#ea580c',
    color: '#ffffff',
  },
  critical: {
    bgcolor: '#dc2626',
    hoverBgcolor: '#b91c1c',
    color: '#ffffff',
  },
  unavailable: {
    bgcolor: '#9ca3af',
    hoverBgcolor: '#6b7280',
    color: '#ffffff',
  },
}
function getPollutionTrendLegendItems(threshold) {
  const normalMax = toFiniteNumber(threshold?.normalMax)
  const warningMax = toFiniteNumber(threshold?.warningMax)

  return [
    {
      label: normalMax === null ? 'ปกติ' : `ปกติ ค่ามลพิษ ≤ ${normalMax.toLocaleString('th-TH')}`,
      color: statisticStatusColors.normal,
    },
    {
      label: warningMax === null ? 'เฝ้าระวัง' : `เฝ้าระวัง ค่ามลพิษ ≤ ${warningMax.toLocaleString('th-TH')}`,
      color: statisticStatusColors.warning,
    },
    {
      label: warningMax === null ? 'เกินมาตรฐาน' : `เกินมาตรฐาน ค่ามลพิษ > ${warningMax.toLocaleString('th-TH')}`,
      color: statisticStatusColors.exceeded,
    },
    { label: 'ข้อมูลไม่เพียงพอ', color: statisticStatusColors.unavailable },
  ]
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

function getOperatorFactoriesApiUrl(systemType) {
  const baseUrl =
    typeof window !== 'undefined' && window.location.hostname === 'd-poms.diw.go.th'
      ? '/api/v1/operator-factory-dashboard'
      : operatorFactoriesApiUrl
  const params = new URLSearchParams()

  if (systemType === 'CEMS' || systemType === 'WPMS') {
    params.set('systemType', systemType)
  }

  return params.toString() ? `${baseUrl}?${params.toString()}` : baseUrl
}

function getPublicFactoryMapPointsApiUrl(systemType) {
  const baseUrl =
    typeof window !== 'undefined' && window.location.hostname === 'd-poms.diw.go.th'
      ? '/api/v1/public/factory-map-points'
      : publicFactoryMapPointsApiUrl
  const params = new URLSearchParams()

  if (systemType === 'CEMS' || systemType === 'WPMS') {
    params.set('systemType', systemType)
  }

  return params.toString() ? `${baseUrl}?${params.toString()}` : baseUrl
}

function getOperatorFactoryFavoriteApiUrl(factoryId) {
  const encodedFactoryId = encodeURIComponent(factoryId)
  const baseUrl =
    typeof window !== 'undefined' && window.location.hostname === 'd-poms.diw.go.th'
      ? '/api/v1/operator-factories'
      : (import.meta.env.DEV ? '/api-proxy/v1/operator-factories' : 'https://d-poms.diw.go.th/api/v1/operator-factories')

  return `${baseUrl}/${encodedFactoryId}/favorite`
}

function getConnectedMeasurementPointApiUrl(stationId, resource, params = {}) {
  const baseUrl =
    typeof window !== 'undefined' && window.location.hostname === 'd-poms.diw.go.th'
      ? '/api/v1/connected-measurement-points'
      : connectedMeasurementPointsApiBaseUrl
  const searchParams = new URLSearchParams()

  Object.entries(params).forEach(([key, value]) => {
    if (value !== null && value !== undefined && value !== '') {
      searchParams.set(key, value)
    }
  })

  const path = `${baseUrl}/${encodeURIComponent(stationId)}/${resource}`
  return searchParams.toString() ? `${path}?${searchParams.toString()}` : path
}

function getConnectedMeasurementExportApiUrl(stationId, { frequency, startDate, endDate, parameters }) {
  const baseUrl =
    typeof window !== 'undefined' && window.location.hostname === 'd-poms.diw.go.th'
      ? '/api/v1/connected-measurement-points'
      : connectedMeasurementPointsApiBaseUrl
  const searchParams = new URLSearchParams()

  searchParams.set('frequency', frequency)
  searchParams.set('startDate', startDate)
  searchParams.set('endDate', endDate)
  parameters.forEach((parameter) => {
    searchParams.append('parameters', parameter)
  })

  return `${baseUrl}/${encodeURIComponent(stationId)}/measurement-export.csv?${searchParams.toString()}`
}

function getFilenameFromContentDisposition(contentDisposition, fallback) {
  const utf8Match = contentDisposition?.match(/filename\*=UTF-8''([^;]+)/i)
  const filenameMatch = contentDisposition?.match(/filename="?([^";]+)"?/i)
  const rawFilename = utf8Match?.[1] ?? filenameMatch?.[1]

  if (!rawFilename) {
    return fallback
  }

  try {
    return decodeURIComponent(rawFilename)
  } catch {
    return rawFilename
  }
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')

  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

function toFiniteNumber(value) {
  if (value === null || value === undefined || value === '') {
    return null
  }

  const nextValue = Number(value)
  return Number.isFinite(nextValue) ? nextValue : null
}

function normalizeStatus(status) {
  return ['normal', 'lateData', 'warning', 'exceeded'].includes(status) ? status : 'unavailable'
}

function getParameterLabelFromThreshold(threshold) {
  if (threshold?.parameterLabel) {
    return threshold.parameterLabel
  }

  if (threshold?.parameterName && threshold?.unit) {
    return `${threshold.parameterName} (${threshold.unit})`
  }

  return threshold?.parameterCode ?? ''
}

function getParameterLabelFromSummary(row) {
  if (row?.parameterLabel) {
    return row.parameterLabel
  }

  if (row?.parameterName && row?.unit) {
    return `${row.parameterName} (${row.unit})`
  }

  return row?.parameterCode ?? ''
}

function getMeasurementParameterValue(values, parameter) {
  if (!values || !parameter) {
    return null
  }

  return values[parameter.label] ?? values[parameter.code] ?? null
}

function mapCalendarSummaryRows(rows) {
  if (!Array.isArray(rows)) {
    return []
  }

  return rows.map((row) => ({
    parameter: getParameterLabelFromSummary(row),
    parameterCode: row?.parameterCode ?? '',
    parameterName: row?.parameterName ?? '',
    unit: row?.unit ?? '',
    exceededDays: `${Number(row.exceededDays ?? 0).toLocaleString('th-TH')} วัน`,
    lowDataDays: `${Number(row.lowDataDays ?? 0).toLocaleString('th-TH')} วัน`,
    todayPercent:
      row.todayDataCompletenessPercent === null || row.todayDataCompletenessPercent === undefined
        ? '-'
        : `${Number(row.todayDataCompletenessPercent).toLocaleString('th-TH')}%`,
  }))
}

function getCompletenessPercentColor(value) {
  const percent = toFiniteNumber(String(value).replace('%', '').replace(/,/g, ''))

  if (percent === null) {
    return 'inherit'
  }

  if (percent < 80) {
    return statisticStatusColors.exceeded
  }

  if (percent === 100) {
    return statisticStatusColors.normal
  }

  return 'inherit'
}

function formatBuddhistDate(value) {
  const parsedDate = dayjs(value)

  if (!parsedDate.isValid()) {
    return value || '-'
  }

  return `${parsedDate.format('DD/MM')}/${parsedDate.year() + 543}`
}

function mapCalendarStatusDetailRows(rows, summaryType) {
  if (!Array.isArray(rows)) {
    return []
  }

  return [...rows].sort((first, second) => {
    const firstDate = dayjs(first?.date)
    const secondDate = dayjs(second?.date)
    const firstDateValue = firstDate.isValid() ? firstDate.valueOf() : 0
    const secondDateValue = secondDate.isValid() ? secondDate.valueOf() : 0

    if (secondDateValue !== firstDateValue) {
      return secondDateValue - firstDateValue
    }

    return String(second?.displayTime ?? '').localeCompare(String(first?.displayTime ?? ''))
  }).map((row) => ({
    date: formatBuddhistDate(row.date),
    time: summaryType === 'lowData' ? '-' : row.displayTime || '-',
    metric:
      summaryType === 'lowData'
        ? `${Number(row.dataCompletenessPercent ?? 0).toLocaleString('th-TH')}%`
        : row.displayValue || '-',
  }))
}

function mapDatePickerStatusByDay(days) {
  if (!Array.isArray(days)) {
    return {}
  }

  return days.reduce((result, day) => {
    if (!day?.date) {
      return result
    }

    result[day.date] = {
      backgroundStatus: day.display?.backgroundStatus ?? day.dataCompletenessStatus ?? null,
      borderStatus: day.display?.borderStatus ?? day.pollutionStatus ?? null,
    }
    return result
  }, {})
}

function mapMeasurementStatistics(payload, selectedPoint) {
  const data = payload?.data ?? {}
  const thresholds = Array.isArray(data.thresholds) ? data.thresholds : []
  const parameterMap = thresholds
    .map((threshold) => ({
      code: threshold?.parameterCode,
      label: getParameterLabelFromThreshold(threshold),
      threshold,
    }))
    .filter((parameter) => parameter.code && parameter.label)
  const thresholdsByParameter = parameterMap.reduce((result, parameter) => {
    result[parameter.label] = parameter.threshold
    return result
  }, {})
  const fallbackParameters = Array.isArray(payload?.meta?.registeredParameters) ? payload.meta.registeredParameters : []
  const parameters = parameterMap.length > 0 ? parameterMap.map((parameter) => parameter.label) : fallbackParameters
  const pointRows = Array.isArray(data.measurementPoints) ? data.measurementPoints : []
  const selectedRows =
    pointRows.find((point) => [point?.stationId, point?.pointCode].includes(selectedPoint)) ?? pointRows[0] ?? {}
  const rows = Array.isArray(selectedRows.rows) ? selectedRows.rows : []

  return {
    parameters: parameters.length > 0 ? parameters : statisticParameters,
    thresholdsByParameter,
    rows: rows.map((row) => {
      const values = {}
      const chartValues = {}
      const statuses = {}

      if (parameterMap.length > 0) {
        parameterMap.forEach((parameter) => {
          const value = getMeasurementParameterValue(row.values, parameter)
          values[parameter.label] = value?.displayValue ?? value?.value ?? ''
          chartValues[parameter.label] = toFiniteNumber(value?.value)
          statuses[parameter.label] = normalizeStatus(value?.status)
        })
      } else {
        parameters.forEach((parameter) => {
          const value = row.values?.[parameter]
          values[parameter] = value?.displayValue ?? value?.value ?? ''
          chartValues[parameter] = toFiniteNumber(value?.value)
          statuses[parameter] = normalizeStatus(value?.status)
        })
      }

      return {
        date: selectedRows.date ?? payload?.meta?.date ?? '',
        stationId: selectedPoint,
        time: row.time ?? '',
        chartTime: row.chartTime ?? String(row.time ?? '').slice(0, 5).replace('.', ':'),
        values,
        chartValues,
        statuses,
      }
    }),
  }
}

function getApiErrorMessage(payload, fallback) {
  return payload?.message || payload?.error?.message || payload?.error || fallback
}

function canExportDashboardStatistics(permissions) {
  return (
    permissions?.dashboard?.stats?.export === true ||
    permissions?.dashboard?.export === true ||
    permissions?.['dashboard.stats']?.export === true ||
    permissions?.['dashboard.stats:export'] === true
  )
}

function hasFactoryCoordinate(factory) {
  return Number.isFinite(factory.lon) && Number.isFinite(factory.lat)
}

function getRegionByProvince(province) {
  return provinceRegionMap[province] ?? ''
}

function getProvinceOptionsByRegion(region) {
  const provinces = region === 'all'
    ? locationProvinceItems
    : locationProvinceItems.filter((province) => province.region === region)

  return [allLocationOption, ...provinces.map(({ label, value }) => ({ label, value }))]
}

function getDistrictOptionsByProvince(province) {
  if (province === 'all') {
    return [allLocationOption]
  }

  const selectedProvince = locationProvinceItems.find((item) => item.value === province)

  return selectedProvince?.districts
    ? [allLocationOption, ...selectedProvince.districts
        .filter((district) => district.value !== 'ทั้งหมด' && district.label !== 'ทั้งหมด')
        .map(({ label, value }) => ({ label, value }))]
    : [allLocationOption]
}

function getDistanceFromReference(lon, lat) {
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) {
    return null
  }

  const earthRadiusKm = 6371
  const toRadians = (degrees) => (degrees * Math.PI) / 180
  const deltaLat = toRadians(lat - referencePoint.lat)
  const deltaLon = toRadians(lon - referencePoint.lon)
  const firstLat = toRadians(referencePoint.lat)
  const secondLat = toRadians(lat)
  const haversine =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(firstLat) * Math.cos(secondLat) * Math.sin(deltaLon / 2) ** 2

  return earthRadiusKm * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine))
}

function getFactorySystems(row) {
  const systemsFromCounts = Array.isArray(row.monitoringPointCountBySystem)
    ? row.monitoringPointCountBySystem
        .filter((item) => Number(item?.count ?? 0) > 0 && item?.systemType)
        .map((item) => item.systemType)
    : []
  const systemsFromPoints = Array.isArray(row.measurementPoints)
    ? row.measurementPoints.map((point) => point?.systemType).filter(Boolean)
    : []

  return Array.from(new Set([...systemsFromCounts, ...systemsFromPoints]))
}

function getUniqueOptions(rows, getValue, getLabel = getValue) {
  const optionMap = new Map()

  rows.forEach((row) => {
    const value = String(getValue(row) ?? '').trim()

    if (!value || optionMap.has(value)) {
      return
    }

    const label = String(getLabel(row) ?? '').trim() || value
    optionMap.set(value, { value, label })
  })

  return [allLocationOption, ...Array.from(optionMap.values()).sort((first, second) => first.label.localeCompare(second.label, 'th'))]
}

function getFactoryLogoText(factoryName, registrationNo) {
  const source = String(factoryName || registrationNo || '').trim()
  return source.slice(0, 2).toUpperCase() || 'DP'
}

function normalizeUploadUrl(url) {
  const value = String(url ?? '').trim()

  if (!value) {
    return ''
  }

  try {
    const parsedUrl = new URL(value)

    if (parsedUrl.pathname.startsWith('/uploads/')) {
      return `${parsedUrl.pathname}${parsedUrl.search}${parsedUrl.hash}`
    }

    return value
  } catch {
    if (value.startsWith('/uploads/')) {
      return value
    }

    if (value.startsWith('uploads/')) {
      return `/${value}`
    }

    if (value.startsWith('/')) {
      return value
    }

    return value
  }
}

function getAbsoluteAssetUrl(url) {
  const value = String(url ?? '').trim()

  if (!value || /^https?:\/\//i.test(value) || value.startsWith('data:')) {
    return value
  }

  if (typeof window === 'undefined') {
    return value
  }

  return new URL(value.startsWith('/') ? value : `/${value}`, window.location.origin).toString()
}

function mapOperatorFactory(row, index) {
  const lon = toFiniteNumber(row.longitude)
  const lat = toFiniteNumber(row.latitude)
  const systems = getFactorySystems(row)
  const industrialEstateCode = row.industrialEstateCode ?? ''
  const industrialEstateName = row.industrialEstateName ?? ''
  const industrialAreaType =
    row.industrialAreaType ??
    (industrialEstateCode || industrialEstateName ? 'INDUSTRIAL_ESTATE' : 'OUTSIDE_INDUSTRIAL_ESTATE')

  return {
    id: row.factoryId ?? row.id ?? row.newRegistrationNo ?? `factory-${index}`,
    sourceId: row.id ?? null,
    factoryId: row.factoryId ?? row.id ?? '',
    name: row.factoryName ?? '',
    newRegistrationNo: row.newRegistrationNo ?? '',
    oldRegistrationNo: row.oldRegistrationNo ?? row.factoryRegistrationNo ?? '',
    address: row.address ?? '',
    province: row.province ?? '',
    industrialAreaType,
    industrialEstateCode,
    industrialEstateName,
    industryMainOrder: row.industryMainOrder ?? '',
    industryMainOrderLabel: row.industryMainOrderLabel ?? '',
    systems,
    isEligible: row.isEligible === true,
    eligibilityStatus: row.eligibilityStatus ?? '',
    pomsMembershipStatus: row.pomsMembershipStatus ?? '',
    pomsMembershipStatusLabel: row.pomsMembershipStatusLabel ?? '',
    latestConnectionRequest: row.latestConnectionRequest ?? null,
    distance: getDistanceFromReference(lon, lat),
    lon,
    lat,
    logoText: getFactoryLogoText(row.factoryName, row.newRegistrationNo),
    logoBg: logoBackgrounds[index % logoBackgrounds.length],
    logoUrl: row.pomsMembershipStatus === 'NOT_IN_POMS' ? '' : normalizeUploadUrl(row.factoryLogoUrl ?? row.logoUrl),
    isFavorite: row.isFavorite === true,
    hasLatestHourlyMeasurement: row.hasLatestHourlyMeasurement,
    measurementPoints: Array.isArray(row.measurementPoints) ? row.measurementPoints : [],
  }
}

function isSameFactory(firstFactory, secondFactory) {
  if (!firstFactory || !secondFactory) {
    return false
  }

  const identityPairs = [
    [firstFactory.factoryId, secondFactory.factoryId],
    [firstFactory.newRegistrationNo, secondFactory.newRegistrationNo],
    [firstFactory.id, secondFactory.id],
    [firstFactory.sourceId, secondFactory.sourceId],
  ]

  return identityPairs.some(([firstValue, secondValue]) => Boolean(firstValue) && Boolean(secondValue) && firstValue === secondValue)
}

function getFactoryIdentity(factory) {
  return String(
    factory?.factoryId ??
      factory?.newRegistrationNo ??
      factory?.sourceId ??
      factory?.id ??
      '',
  )
}

function isNotInPomsFactory(factory) {
  return factory?.pomsMembershipStatus === 'NOT_IN_POMS'
}

function loadLongdoMapScript() {
  if (!longdoMapKey) {
    return Promise.reject(new Error('missing-map-key'))
  }

  if (window.longdo) {
    return Promise.resolve(window.longdo)
  }

  const existingScript = document.getElementById(longdoMapScriptId)
  if (existingScript) {
    return new Promise((resolve, reject) => {
      existingScript.addEventListener('load', () => resolve(window.longdo), { once: true })
      existingScript.addEventListener('error', reject, { once: true })
    })
  }

  return new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.id = longdoMapScriptId
    script.src = `https://api.longdo.com/map/?key=${encodeURIComponent(longdoMapKey)}`
    script.async = true
    script.onload = () => resolve(window.longdo)
    script.onerror = reject
    document.head.appendChild(script)
  })
}

function HomePage({ accessToken = '', userType = '', permissions }) {
  const [factoryType, setFactoryType] = useState('all')
  const [sortBy, setSortBy] = useState('reference')
  const [searchValue, setSearchValue] = useState('')
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [selectedFactory, setSelectedFactory] = useState(null)
  const [focusedFactory, setFocusedFactory] = useState(null)
  const [isMobileListExpanded, setIsMobileListExpanded] = useState(false)
  const [factoryOrderFilter, setFactoryOrderFilter] = useState('all')
  const [industrialEstateFilter, setIndustrialEstateFilter] = useState('all')
  const canUseFavorite = permissions?.dashboard?.favorite === true
  const canViewDetails = Boolean(accessToken) && userType !== 'citizen'
  const canUseSearch = permissions?.dashboard?.search === true
  const canUseAdvancedSearch = permissions?.dashboard?.advanced_search === true
  const [industrialEstateNameFilter, setIndustrialEstateNameFilter] = useState('all')
  const [regionFilter, setRegionFilter] = useState('all')
  const [provinceFilter, setProvinceFilter] = useState('all')
  const [districtFilter, setDistrictFilter] = useState('all')
  const [latestInspectionResultFilter, setLatestInspectionResultFilter] = useState('all')
  const [monitoringFilter, setMonitoringFilter] = useState('all')
  const [draftFactoryOrderFilter, setDraftFactoryOrderFilter] = useState('all')
  const [draftIndustrialEstateFilter, setDraftIndustrialEstateFilter] = useState('all')
  const [draftIndustrialEstateNameFilter, setDraftIndustrialEstateNameFilter] = useState('all')
  const [draftRegionFilter, setDraftRegionFilter] = useState('all')
  const [draftProvinceFilter, setDraftProvinceFilter] = useState('all')
  const [draftDistrictFilter, setDraftDistrictFilter] = useState('all')
  const [draftLatestInspectionResultFilter, setDraftLatestInspectionResultFilter] = useState('all')
  const [draftMonitoringFilter, setDraftMonitoringFilter] = useState('all')
  const [filtersApplying, setFiltersApplying] = useState(false)
  const [factories, setFactories] = useState([])
  const [factoriesLoading, setFactoriesLoading] = useState(false)
  const [factoriesError, setFactoriesError] = useState('')
  const [favoriteUpdatingFactoryId, setFavoriteUpdatingFactoryId] = useState('')
  const [favoriteError, setFavoriteError] = useState('')
  const apiSystemType = factoryType === 'cems' ? 'CEMS' : factoryType === 'wpms' ? 'WPMS' : ''
  const effectiveFactories = factories
  const effectiveFactoriesError = factoriesError
  const industryMainOrderOptions = useMemo(
    () => getUniqueOptions(
      effectiveFactories,
      (factory) => factory.industryMainOrder,
      (factory) => [factory.industryMainOrder, factory.industryMainOrderLabel].filter(Boolean).join(' '),
    ),
    [effectiveFactories],
  )
  const industrialEstateNameOptions = useMemo(
    () => getUniqueOptions(effectiveFactories, (factory) => factory.industrialEstateName),
    [effectiveFactories],
  )
  const handleAdvancedOpen = () => {
    setDraftFactoryOrderFilter(factoryOrderFilter)
    setDraftIndustrialEstateFilter(industrialEstateFilter)
    setDraftIndustrialEstateNameFilter(industrialEstateNameFilter)
    setDraftRegionFilter(regionFilter)
    setDraftProvinceFilter(provinceFilter)
    setDraftDistrictFilter(districtFilter)
    setDraftLatestInspectionResultFilter(latestInspectionResultFilter)
    setDraftMonitoringFilter(monitoringFilter)
    setAdvancedOpen(true)
  }
  const handleAdvancedSearch = () => {
    setFiltersApplying(true)
    requestAnimationFrame(() => {
      setFactoryOrderFilter(draftFactoryOrderFilter)
      setIndustrialEstateFilter(draftIndustrialEstateFilter)
      setIndustrialEstateNameFilter(
        draftIndustrialEstateFilter === 'industrial-estate' ? draftIndustrialEstateNameFilter : 'all',
      )
      setRegionFilter(draftRegionFilter)
      setProvinceFilter(draftProvinceFilter)
      setDistrictFilter(draftDistrictFilter)
      setLatestInspectionResultFilter(draftLatestInspectionResultFilter)
      setMonitoringFilter(draftMonitoringFilter)
      setAdvancedOpen(false)
      window.setTimeout(() => {
        setFiltersApplying(false)
      }, 160)
    })
  }
  const handleAdvancedReset = () => {
    setDraftFactoryOrderFilter('all')
    setDraftIndustrialEstateFilter('all')
    setDraftIndustrialEstateNameFilter('all')
    setDraftRegionFilter('all')
    setDraftProvinceFilter('all')
    setDraftDistrictFilter('all')
    setDraftLatestInspectionResultFilter('all')
    setDraftMonitoringFilter('all')
  }
  useEffect(() => {
    let isActive = true
    const requestUrl = accessToken
      ? getOperatorFactoriesApiUrl(apiSystemType)
      : getPublicFactoryMapPointsApiUrl(apiSystemType)
    const requestOptions = accessToken
      ? {
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        }
      : undefined

    queueMicrotask(() => {
      if (!isActive) {
        return
      }

      setFactoriesLoading(true)
      setFactoriesError('')

      fetch(requestUrl, requestOptions)
        .then(async (result) => {
          const payload = await result.json().catch(() => null)

          if (!result.ok) {
            throw new Error(payload?.message || `โหลดรายชื่อโรงงานไม่สำเร็จ (${result.status} ${result.statusText})`)
          }

          if (isActive) {
            const rows = Array.isArray(payload?.data) ? payload.data.map(mapOperatorFactory) : []
            setFactories(rows)
            setFactoriesError('')
          }
        })
        .catch((error) => {
          if (isActive) {
            setFactories([])
            setFactoriesError(error instanceof Error ? error.message : 'โหลดรายชื่อโรงงานไม่สำเร็จ')
          }
        })
        .finally(() => {
          if (isActive) {
            setFactoriesLoading(false)
          }
        })
    })

    return () => {
      isActive = false
    }
  }, [accessToken, apiSystemType])

  const filteredFactories = useMemo(() => {
    const keyword = canUseSearch ? searchValue.trim().toLowerCase() : ''
    const filtered = effectiveFactories.filter((factory) => {
      const matchesType =
        factoryType === 'all' || factory.systems.some((system) => system.toLowerCase() === factoryType)
      const matchesFactoryOrder =
        factoryOrderFilter === 'all' || factory.industryMainOrder === factoryOrderFilter
      const isIndustrialEstate =
        factory.industrialAreaType === 'INDUSTRIAL_ESTATE' ||
        (factory.industrialAreaType !== 'OUTSIDE_INDUSTRIAL_ESTATE' &&
          Boolean(factory.industrialEstateCode || factory.industrialEstateName))
      const matchesIndustrialEstate =
        industrialEstateFilter === 'all' ||
        (industrialEstateFilter === 'industrial-estate' && isIndustrialEstate) ||
        (industrialEstateFilter === 'outside-industrial-estate' && !isIndustrialEstate)
      const matchesIndustrialEstateName =
        industrialEstateNameFilter === 'all' || factory.industrialEstateName === industrialEstateNameFilter
      const matchesRegion = regionFilter === 'all' || getRegionByProvince(factory.province) === regionFilter
      const matchesProvince = provinceFilter === 'all' || factory.province === provinceFilter
      const matchesDistrict =
        districtFilter === 'all' || factory.address.toLowerCase().includes(districtFilter.toLowerCase())
      const matchesLatestInspectionResult =
        latestInspectionResultFilter === 'all' ||
        (latestInspectionResultFilter === 'has-result' && factory.hasLatestHourlyMeasurement === true) ||
        (latestInspectionResultFilter === 'no-result' && factory.hasLatestHourlyMeasurement === false)
      const monitoringStatus = getFactoryMonitoringStatus(factory)
      const measurementStatuses = getFactoryMeasurementStatuses(factory)
      const matchesMonitoring =
        monitoringFilter === 'all' ||
        (monitoringFilter === 'normal' && monitoringStatus === 'normal') ||
        (monitoringFilter === 'watch' && measurementStatuses.includes('warning')) ||
        (monitoringFilter === 'exceeded' && measurementStatuses.includes('critical'))
      const matchesKeyword =
        !keyword ||
        [factory.name, factory.newRegistrationNo, factory.oldRegistrationNo, factory.address, factory.province]
          .join(' ')
          .toLowerCase()
          .includes(keyword)

      return (
        matchesType &&
        matchesFactoryOrder &&
        matchesIndustrialEstate &&
        matchesIndustrialEstateName &&
        matchesRegion &&
        matchesProvince &&
        matchesDistrict &&
        matchesLatestInspectionResult &&
        matchesMonitoring &&
        matchesKeyword
      )
    })

    return filtered.toSorted((first, second) => {
      const firstNotInPoms = isNotInPomsFactory(first)
      const secondNotInPoms = isNotInPomsFactory(second)

      if (firstNotInPoms !== secondNotInPoms) {
        return firstNotInPoms ? 1 : -1
      }

      if (accessToken && first.isFavorite !== second.isFavorite) {
        return first.isFavorite ? -1 : 1
      }

      if (sortBy === 'name') {
        return first.name.localeCompare(second.name, 'th')
      }

      return (first.distance ?? Number.POSITIVE_INFINITY) - (second.distance ?? Number.POSITIVE_INFINITY)
    })
  }, [
    districtFilter,
    effectiveFactories,
    factoryOrderFilter,
    factoryType,
    industrialEstateNameFilter,
    industrialEstateFilter,
    latestInspectionResultFilter,
    monitoringFilter,
    provinceFilter,
    regionFilter,
    searchValue,
    sortBy,
    accessToken,
    canUseSearch,
  ])
  const handleFavoriteToggle = async (factory) => {
    const favoriteIdentifiers = [
      factory?.factoryId,
      factory?.newRegistrationNo,
      factory?.sourceId,
    ].filter((value, index, list) => value && list.indexOf(value) === index)

    if (!accessToken || favoriteIdentifiers.length === 0) {
      return
    }

    const nextFavorite = !factory.isFavorite
    setFavoriteUpdatingFactoryId(factory.factoryId || factory.id)
    setFavoriteError('')

    try {
      let favoritePayload = null
      let favoriteError = null

      for (const identifier of favoriteIdentifiers) {
        const result = await fetch(getOperatorFactoryFavoriteApiUrl(identifier), {
          method: 'PUT',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({ isFavorite: nextFavorite }),
        })
        const payload = await result.json().catch(() => null)

        if (result.ok && payload?.success !== false) {
          favoritePayload = payload
          break
        }

        favoriteError = new Error(payload?.message ?? payload?.error?.message ?? `อัปเดตรายการติดตามไม่สำเร็จ (${result.status} ${result.statusText})`)
        if (payload?.error?.code !== 'NOT_FOUND') {
          break
        }
      }

      if (!favoritePayload) {
        throw favoriteError ?? new Error('อัปเดตรายการติดตามไม่สำเร็จ')
      }

      const updatedFavorite = favoritePayload?.data?.isFavorite ?? nextFavorite
      const updateFactoryFavorite = (currentFactory) =>
        isSameFactory(currentFactory, factory)
          ? { ...currentFactory, isFavorite: updatedFavorite }
          : currentFactory

      setFactories((current) => current.map(updateFactoryFavorite))
      setSelectedFactory((current) => (current ? updateFactoryFavorite(current) : current))
    } catch (error) {
      setFavoriteError(error instanceof Error ? error.message : 'อัปเดตรายการติดตามไม่สำเร็จ')
    } finally {
      setFavoriteUpdatingFactoryId('')
    }
  }

  return (
    <Box
      sx={{
        height: '100%',
        display: 'grid',
        gridTemplateRows: 'auto 1fr',
        overflow: 'hidden',
        bgcolor: 'background.default',
      }}
    >
      <HomeFilters
        factoryType={factoryType}
        sortBy={sortBy}
        searchValue={searchValue}
        canUseSearch={canUseSearch}
        canUseAdvancedSearch={canUseAdvancedSearch}
        onFactoryTypeChange={setFactoryType}
        onSortByChange={setSortBy}
        onSearchValueChange={setSearchValue}
        onAdvancedOpen={handleAdvancedOpen}
      />

      <Box
        sx={{
          minHeight: 0,
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', md: 'minmax(360px, 40%) minmax(0, 1fr)' },
          gridTemplateRows: '1fr',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        <FactoryList
          factories={filteredFactories}
          loading={factoriesLoading || filtersApplying}
          loadingLabel={filtersApplying ? 'กำลังกรองข้อมูลโรงงาน...' : 'กำลังโหลดรายชื่อโรงงาน...'}
          error={favoriteError || effectiveFactoriesError}
          isMobileExpanded={isMobileListExpanded}
          canUseFavorite={canUseFavorite}
          canViewDetails={canViewDetails}
          favoriteUpdatingFactoryId={favoriteUpdatingFactoryId}
          onMobileToggle={() => setIsMobileListExpanded((current) => !current)}
          onFactorySelect={setSelectedFactory}
          onFactoryFocus={setFocusedFactory}
          onFavoriteToggle={handleFavoriteToggle}
        />
        <FactoryMap
          factories={filteredFactories}
          focusedFactory={focusedFactory}
          canViewDetails={canViewDetails}
          onFactorySelect={setSelectedFactory}
        />
      </Box>

      <AdvancedSearchDialog
        open={advancedOpen}
        factoryOrderFilter={draftFactoryOrderFilter}
        factoryOrderOptions={industryMainOrderOptions}
        industrialEstateFilter={draftIndustrialEstateFilter}
        industrialEstateNameFilter={draftIndustrialEstateNameFilter}
        industrialEstateNameOptions={industrialEstateNameOptions}
        regionFilter={draftRegionFilter}
        provinceFilter={draftProvinceFilter}
        districtFilter={draftDistrictFilter}
        provinceOptions={getProvinceOptionsByRegion(draftRegionFilter)}
        districtOptions={getDistrictOptionsByProvince(draftProvinceFilter)}
        latestInspectionResultFilter={draftLatestInspectionResultFilter}
        monitoringFilter={draftMonitoringFilter}
        onFactoryOrderFilterChange={setDraftFactoryOrderFilter}
        onIndustrialEstateFilterChange={(nextValue) => {
          setDraftIndustrialEstateFilter(nextValue)
          if (nextValue !== 'industrial-estate') {
            setDraftIndustrialEstateNameFilter('all')
          }
        }}
        onIndustrialEstateNameFilterChange={setDraftIndustrialEstateNameFilter}
        onRegionFilterChange={(nextValue) => {
          setDraftRegionFilter(nextValue)
          setDraftProvinceFilter('all')
          setDraftDistrictFilter('all')
        }}
        onProvinceFilterChange={(nextValue) => {
          setDraftProvinceFilter(nextValue)
          setDraftDistrictFilter('all')
        }}
        onDistrictFilterChange={setDraftDistrictFilter}
        onLatestInspectionResultFilterChange={setDraftLatestInspectionResultFilter}
        onMonitoringFilterChange={setDraftMonitoringFilter}
        onClose={() => setAdvancedOpen(false)}
        onReset={handleAdvancedReset}
        onSearch={handleAdvancedSearch}
        searching={filtersApplying}
      />
      <FactoryBottomSheet
        factory={selectedFactory}
        accessToken={accessToken}
        permissions={permissions}
        open={Boolean(selectedFactory)}
        onClose={() => setSelectedFactory(null)}
      />
    </Box>
  )
}

function HomeFilters({
  factoryType,
  sortBy,
  searchValue,
  canUseSearch = false,
  canUseAdvancedSearch = false,
  onFactoryTypeChange,
  onSortByChange,
  onSearchValueChange,
  onAdvancedOpen,
}) {
  return (
    <Paper
      elevation={0}
      square
      sx={{
        borderBottom: 1,
        borderColor: 'divider',
        p: { xs: 1.5, sm: 2 },
      }}
    >
      <Stack
        direction={{ xs: 'column', md: 'row' }}
        spacing={{ xs: 1.25, md: 2 }}
        sx={{ alignItems: { xs: 'stretch', md: 'flex-end' } }}
      >
        <Stack direction="row" spacing={1} sx={{ flex: { md: '0 0 auto' } }}>
          <FormControl size="small" sx={{ minWidth: { xs: 0, sm: 150, md: 180 }, flex: 1 }}>
            <InputLabel id="factory-type-label">ประเภท</InputLabel>
            <Select
              labelId="factory-type-label"
              value={factoryType}
              label="ประเภท"
              onChange={(event) => onFactoryTypeChange(event.target.value)}
            >
              {factoryTypes.map((option) => (
                <MenuItem key={option.value} value={option.value}>
                  {option.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <FormControl size="small" sx={{ minWidth: { xs: 0, sm: 170, md: 220 }, flex: 1 }}>
            <InputLabel id="factory-sort-label">จัดเรียงตาม</InputLabel>
            <Select
              labelId="factory-sort-label"
              value={sortBy}
              label="จัดเรียงตาม"
              onChange={(event) => onSortByChange(event.target.value)}
            >
              {sortOptions.map((option) => (
                <MenuItem key={option.value} value={option.value}>
                  {option.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </Stack>

        {canUseSearch || canUseAdvancedSearch ? (
          <Stack
            direction="row"
            spacing={1}
            sx={{
              flex: 1,
              justifyContent: { md: 'flex-end' },
            }}
          >
            {canUseSearch ? (
              <TextField
                size="small"
                value={searchValue}
                placeholder="ค้นหาชื่อโรงงาน"
                onChange={(event) => onSearchValueChange(event.target.value)}
                sx={{
                  flex: 1,
                  maxWidth: { md: 360 },
                  '& .MuiInputBase-root': {
                    bgcolor: 'background.paper',
                  },
                }}
                slotProps={{
                  input: {
                    startAdornment: <SearchIcon sx={{ mr: 1, color: 'text.secondary', fontSize: 20 }} />,
                  },
                }}
              />
            ) : null}
            {canUseAdvancedSearch ? (
              <Button
                variant="contained"
                onClick={onAdvancedOpen}
                sx={{
                  minWidth: { xs: 140, sm: 170 },
                  background: 'linear-gradient(90deg, #1f6feb 0%, #7c3aed 100%)',
                  '&:hover': {
                    background: 'linear-gradient(90deg, #185abc 0%, #6d28d9 100%)',
                  },
                }}
              >
                ค้นหาขั้นสูง
              </Button>
            ) : null}
          </Stack>
        ) : null}
      </Stack>
    </Paper>
  )
}

function FactoryList({
  factories,
  loading,
  loadingLabel = 'กำลังโหลดรายชื่อโรงงาน...',
  error,
  isMobileExpanded,
  canUseFavorite = false,
  canViewDetails = false,
  favoriteUpdatingFactoryId = '',
  onMobileToggle,
  onFactorySelect,
  onFactoryFocus,
  onFavoriteToggle,
}) {
  return (
    <Box
      sx={{
        minHeight: 0,
        order: { md: 1 },
        display: 'grid',
        gridTemplateRows: { xs: 'auto minmax(0, 1fr)', md: '1fr' },
        overflow: 'hidden',
        position: { xs: 'absolute', md: 'static' },
        top: { xs: isMobileExpanded ? 0 : '44%', md: 'auto' },
        right: { xs: 0, md: 'auto' },
        bottom: { xs: 0, md: 'auto' },
        left: { xs: 0, md: 'auto' },
        zIndex: { xs: 2, md: 'auto' },
        borderRight: { md: 1 },
        borderColor: 'divider',
        bgcolor: '#fbfdff',
        transition: { xs: 'top 180ms ease', md: 'none' },
      }}
    >
      <IconButton
        aria-label={isMobileExpanded ? 'ย่อรายชื่อโรงงาน' : 'ขยายรายชื่อโรงงาน'}
        onClick={onMobileToggle}
        sx={{
          display: { xs: 'flex', md: 'none' },
          width: 72,
          height: 28,
          mx: 'auto',
          my: 0.75,
          borderRadius: 999,
          color: 'neutral.500',
          '&::before': {
            content: '""',
            position: 'absolute',
            top: 5,
            width: 48,
            height: 4,
            borderRadius: 999,
            bgcolor: 'neutral.300',
          },
        }}
      >
      </IconButton>

      <Stack spacing={1.5} sx={{ minHeight: 0, overflow: 'auto', px: { xs: 1.5, md: 2 }, pb: { xs: 1.5, md: 2 }, pt: { md: 2 } }}>
        {loading ? (
          <Paper
            elevation={0}
            sx={{
              p: 2,
              textAlign: 'center',
              border: 1,
              borderColor: 'divider',
            }}
          >
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'center' }}>
              <CircularProgress size={18} />
              <Typography variant="body2" color="text.secondary">
                {loadingLabel}
              </Typography>
            </Stack>
          </Paper>
        ) : null}

        {error ? (
          <Paper
            elevation={0}
            sx={{
              p: 2,
              textAlign: 'center',
              border: 1,
              borderColor: 'divider',
            }}
          >
            <Typography variant="body2" color="error">
              {error}
            </Typography>
          </Paper>
        ) : null}

        {factories.map((factory) => (
          <FactoryCard
            key={factory.id}
            factory={factory}
            canUseFavorite={canUseFavorite}
            canViewDetails={canViewDetails}
            favoriteUpdating={favoriteUpdatingFactoryId === factory.factoryId}
            onSelect={() => onFactorySelect(factory)}
            onFocus={() => onFactoryFocus?.(factory)}
            onFavoriteToggle={() => onFavoriteToggle?.(factory)}
          />
        ))}

        {!loading && !error && factories.length === 0 ? (
          <Paper
            elevation={0}
            sx={{
              p: 3,
              textAlign: 'center',
              border: 1,
              borderColor: 'divider',
            }}
          >
            <Typography variant="body2" color="text.secondary">
              ไม่มีโรงงานที่เชื่อมต่อกับระบบ กรุณาเพิ่มจุดตรวจวัดที่เมนูขอเชื่อมต่อ
            </Typography>
          </Paper>
        ) : null}
      </Stack>
    </Box>
  )
}

function FactoryCard({
  factory,
  canUseFavorite = false,
  canViewDetails = false,
  favoriteUpdating = false,
  onSelect,
  onFocus,
  onFavoriteToggle,
}) {
  const [activeSystem, setActiveSystem] = useState(null)
  const isNotInPoms = isNotInPomsFactory(factory)
  const activeMeasurementTable = activeSystem ? getMeasurementTable(factory, activeSystem) : null
  const canFocusFactory = hasFactoryCoordinate(factory)
  const cardTextColor = isNotInPoms ? 'rgba(0, 0, 0, 0.5)' : 'text.secondary'

  return (
    <Paper
      elevation={0}
      sx={{
        width: '100%',
        p: { xs: 1.25, sm: 1.5 },
        border: 1,
        borderColor: 'divider',
        borderRadius: 2,
        bgcolor: 'background.paper',
        textAlign: 'left',
      }}
    >
      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', minWidth: 0 }}>
        <Box
          component="button"
          type="button"
          disabled={!canFocusFactory}
          onClick={() => {
            if (canFocusFactory) {
              onFocus?.()
            }
          }}
          sx={{
            width: { xs: 64, sm: 72 },
            height: { xs: 64, sm: 72 },
            flex: '0 0 auto',
            display: 'grid',
            placeItems: 'center',
            border: 1,
            borderColor: 'divider',
            borderRadius: 1.25,
            bgcolor: factory.logoUrl ? factory.logoBg : fallbackFactoryLogoBg,
            color: 'primary.900',
            fontWeight: 600,
            fontSize: 20,
            overflow: 'hidden',
            p: 0,
            cursor: canFocusFactory ? 'pointer' : 'default',
            appearance: 'none',
            '&:disabled': {
              cursor: 'default',
            },
          }}
        >
          {factory.logoUrl ? (
            <Box
              component="img"
              src={factory.logoUrl}
              alt={factory.name || 'factory logo'}
              sx={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
            />
          ) : (
            <Box
              component="img"
              src={diwLogo}
              alt="Department of Industrial Works logo"
              sx={{ width: '86%', height: '86%', objectFit: 'contain', display: 'block' }}
            />
          )}
        </Box>

        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Tooltip title={canFocusFactory ? 'โฟกัสบนแผนที่' : 'ไม่มีพิกัดโรงงาน'}>
            <Typography
              component="button"
              type="button"
              disabled={!canFocusFactory}
              variant="subtitle2"
              onClick={() => {
                if (canFocusFactory) {
                  onFocus?.()
                }
              }}
              sx={{
                width: '100%',
                p: 0,
                border: 0,
                bgcolor: 'transparent',
                font: 'inherit',
                textAlign: 'left',
                fontWeight: 600,
                color: isNotInPoms ? cardTextColor : 'primary.900',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                cursor: canFocusFactory ? 'pointer' : 'default',
                '&:hover': {
                  textDecoration: canFocusFactory ? 'underline' : 'none',
                },
                '&:disabled': {
                  cursor: 'default',
                },
              }}
            >
              {factory.name}
            </Typography>
          </Tooltip>
          <Typography
            variant="body2"
            color={cardTextColor}
            sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
          >
            {[factory.factoryId, factory.oldRegistrationNo ? `(${factory.oldRegistrationNo})` : ''].filter(Boolean).join(' ')}
          </Typography>
          <Typography
            variant="body2"
            color={cardTextColor}
            sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
          >
            {formatFactoryAddress(factory.address)}
          </Typography>
          <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', mt: 0.5 }}>
            {isNotInPoms ? (
              <Chip
                size="small"
                label="ยังไม่เชื่อมต่อ"
                sx={{
                  height: 22,
                  bgcolor: '#ffffff',
                  color: cardTextColor,
                  border: 1,
                  borderColor: 'divider',
                  fontWeight: 600,
                  '& .MuiChip-label': { px: 1 },
                }}
              />
            ) : (
              factory.systems.map((system) => (
                <FactorySystemChip
                  key={system}
                  factory={factory}
                  system={system}
                  active={activeSystem === system}
                  onClick={() => setActiveSystem((current) => (current === system ? null : system))}
                />
              ))
            )}
            <Typography
              variant="caption"
              color={cardTextColor}
              sx={{ flex: 1, textAlign: 'right', minWidth: 54 }}
            >
              {factory.distance === null ? '-' : `${factory.distance.toFixed(1)} กม.`}
            </Typography>
          </Stack>
        </Box>

        <Stack spacing={0.75} sx={{ flex: '0 0 auto', alignItems: 'center' }}>
          {canUseFavorite && !isNotInPoms ? (
            <Tooltip title={factory.isFavorite ? 'ยกเลิกติดตาม' : 'ติดตาม'}>
              <IconButton
                size="small"
                aria-label={factory.isFavorite ? 'ยกเลิกติดตาม' : 'ติดตาม'}
                disabled={favoriteUpdating}
                onClick={onFavoriteToggle}
                sx={{
                  width: 38,
                  height: 38,
                  border: 1,
                  borderColor: factory.isFavorite ? '#facc15' : 'divider',
                  bgcolor: factory.isFavorite ? '#fef9c3' : 'transparent',
                  color: factory.isFavorite ? '#eab308' : 'inherit',
                  '&:hover': {
                    bgcolor: factory.isFavorite ? '#fef08a' : 'action.hover',
                  },
                }}
              >
                {factory.isFavorite ? <StarIcon fontSize="small" /> : <StarBorderIcon fontSize="small" />}
              </IconButton>
            </Tooltip>
          ) : null}
          {canViewDetails && !isNotInPoms ? (
            <Tooltip title="ดูรายละเอียด">
              <IconButton
                size="small"
                aria-label={`ดูรายละเอียด ${factory.name}`}
                onClick={onSelect}
                sx={{ width: 38, height: 38, color: 'neutral.400' }}
              >
                <ChevronRightIcon />
              </IconButton>
            </Tooltip>
          ) : null}
        </Stack>
      </Stack>

      {activeMeasurementTable ? (
        <MeasurementTable table={activeMeasurementTable} sx={{ mt: 1.25 }} />
      ) : null}
    </Paper>
  )
}

function FactorySystemChip({ factory, system, active, onClick }) {
  const status = getFactorySystemChipStatus(factory, system)
  const colors = factorySystemChipStatusColors[status] ?? factorySystemChipStatusColors.normal

  return (
    <Chip
      size="small"
      label={system}
      clickable
      aria-expanded={active}
      onClick={onClick}
      sx={{
        height: 22,
        bgcolor: colors.bgcolor,
        color: colors.color,
        fontWeight: 600,
        outline: active ? '2px solid' : 'none',
        outlineColor: active ? 'primary.200' : 'transparent',
        outlineOffset: 1,
        '& .MuiChip-label': { px: 1 },
        '&:hover': {
          bgcolor: colors.hoverBgcolor,
        },
      }}
    />
  )
}

function getFactorySystemChipStatus(factory, systemType) {
  if (factory?.hasLatestHourlyMeasurement === false) {
    return 'unavailable'
  }

  const statuses = getFactoryMeasurementStatuses(factory, systemType)

  if (statuses.includes('critical')) {
    return 'critical'
  }

  if (statuses.includes('warning')) {
    return 'warning'
  }

  if (statuses.length > 0 && statuses.every((status) => status === 'normal')) {
    return 'normal'
  }

  return 'normal'
}

function getFactoryMeasurementStatuses(factory, systemType = '') {
  const measurementPoints = Array.isArray(factory?.measurementPoints)
    ? factory.measurementPoints.filter((point) => !systemType || point?.systemType === systemType)
    : []

  return measurementPoints.flatMap((point) => {
    const parameters = getMeasurementPointParameters(point)
    const dataRows = Array.isArray(point?.data) ? point.data : []

    return dataRows.flatMap((row) =>
      parameters.map((parameter) => getNumericMeasurementStatus(row?.[parameter], point, parameter)).filter(Boolean),
    )
  })
}

function getFactoryMonitoringStatus(factory) {
  const statuses = Array.isArray(factory?.systems)
    ? factory.systems.map((system) => getFactorySystemChipStatus(factory, system))
    : []

  if (statuses.includes('critical')) {
    return 'critical'
  }

  if (statuses.includes('warning')) {
    return 'warning'
  }

  return 'normal'
}

function getMeasurementPointParameters(point) {
  if (Array.isArray(point?.parameters) && point.parameters.length > 0) {
    return point.parameters
  }

  const dataRows = Array.isArray(point?.data) ? point.data : []
  return Array.from(
    new Set(
      dataRows.flatMap((row) =>
        Object.keys(row ?? {}).filter((key) => !['station_id', 'cdate', 'ctime'].includes(key)),
      ),
    ),
  )
}

function getMeasurementTable(factory, systemType) {
  const measurementPoints = factory.measurementPoints.filter((point) => point?.systemType === systemType)
  const parameters = Array.from(
    new Set(
      measurementPoints.flatMap((point) => {
        return getMeasurementPointParameters(point)
      }),
    ),
  )
  const rows = measurementPoints.flatMap((point) => {
    const pointParameters = getMeasurementPointParameters(point)
    const shouldUsePointParameterMembership = Array.isArray(point?.parameters)
    const dataRows = Array.isArray(point?.data) ? point.data : []
    return dataRows.map((row, dataRowIndex) => ({
      key: `${point.stationId ?? point.pointCode ?? 'point'}-${row.cdate ?? ''}-${row.ctime ?? ''}-${dataRowIndex}`,
      cells: [
        createMeasurementCell(point.pointName ?? row.station_id ?? point.pointCode ?? point.stationId ?? ''),
        createMeasurementCell(row.cdate ?? ''),
        createMeasurementCell(row.ctime ?? ''),
        ...parameters.map((parameter) =>
          createMeasurementValueCell(row[parameter], point, parameter, pointParameters, shouldUsePointParameterMembership),
        ),
      ],
    }))
  })

  return {
    columns: ['จุดตรวจวัด', 'วันที่', 'เวลา', ...parameters],
    rows,
  }
}

function createMeasurementCell(value) {
  return {
    displayValue: value,
    color: 'text.primary',
  }
}

function createMeasurementValueCell(value, point, parameter, pointParameters = [], shouldUsePointParameterMembership = false) {
  if (shouldUsePointParameterMembership && !pointParameters.includes(parameter)) {
    return {
      displayValue: '*',
      color: statisticStatusColors.unavailable,
    }
  }

  const numericValue = toFiniteNumber(value)
  const hasNumericValue = numericValue !== null

  if (!hasNumericValue) {
    return {
      displayValue: formatMeasurementValue(value),
      color: statisticStatusColors.unavailable,
    }
  }

  const criteriaStatus = getNumericMeasurementStatus(value, point, parameter)

  return {
    displayValue: formatMeasurementValue(value),
    color: criteriaStatus ? measurementValueStatusColors[criteriaStatus] : measurementValueStatusColors.normal,
  }
}

function getNumericMeasurementStatus(value, point, parameter) {
  const numericValue = toFiniteNumber(value)

  if (numericValue === null) {
    return null
  }

  return getMeasurementValueCriteriaStatus(numericValue, point, parameter) ?? 'normal'
}

function getMeasurementValueCriteriaStatus(value, point, parameter) {
  const parameterStandard = Array.isArray(point?.parameterStandards)
    ? point.parameterStandards.find((item) => item?.parameter === parameter)
    : null
  const activeCriteria = [parameterStandard?.standardCriteria]
    .map((criteria) => getSingleCriteriaStatus(value, criteria))
    .filter(Boolean)

  if (activeCriteria.length === 0) {
    return null
  }

  if (activeCriteria.includes('critical')) {
    return 'critical'
  }

  if (activeCriteria.includes('warning')) {
    return 'warning'
  }

  if (activeCriteria.every((status) => status === 'normal')) {
    return 'normal'
  }

  return null
}

function getSingleCriteriaStatus(value, criteria) {
  if (criteria?.enabled !== true || !Array.isArray(criteria.rows) || criteria.rows.length === 0) {
    return null
  }

  const normalRow = criteria.rows.find((row) => row?.level === 'normal')
  const warningRow = criteria.rows.find((row) => row?.level === 'warning')
  const criticalRow = criteria.rows.find((row) => row?.level === 'critical')
  const normalMax = toFiniteNumber(normalRow?.max)
  const warningMin = toFiniteNumber(warningRow?.min)
  const warningMax = toFiniteNumber(warningRow?.max)
  const criticalMin = toFiniteNumber(criticalRow?.min)

  if (criticalMin !== null && value > criticalMin) {
    return 'critical'
  }

  if (warningMin !== null && warningMax !== null && value > warningMin && value <= warningMax) {
    return 'warning'
  }

  if (normalMax !== null && value <= normalMax) {
    return 'normal'
  }

  return 'critical'
}

function getMeasurementValueAbbreviation(value) {
  const text = String(value ?? '').trim()

  if (!text) {
    return ''
  }

  if (measurementValueAbbreviationOptions[text]) {
    return measurementValueAbbreviationOptions[text]
  }

  const matchedKey = Object.keys(measurementValueAbbreviationOptions).find(
    (key) => key.toLowerCase() === text.toLowerCase(),
  )

  return matchedKey ? measurementValueAbbreviationOptions[matchedKey] : text
}

function isNegativeMeasurement(value) {
  const number = toFiniteNumber(typeof value === 'string' ? value.replaceAll(',', '') : value)
  return number !== null && number < 0
}

function formatMeasurementValue(value, rawValue) {
  if (isNegativeMeasurement(rawValue) || isNegativeMeasurement(value)) return 'ERR'

  if (value === null || value === undefined || value === '') {
    return '-'
  }

  if (typeof value === 'number') {
    return value.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  }

  const numericValue = Number(value)
  if (Number.isFinite(numericValue) && String(value).trim() !== '') {
    return numericValue.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  }

  return getMeasurementValueAbbreviation(value)
}

function MeasurementTable({ table, sx }) {
  const valueStartIndex = 3

  return (
    <Box sx={sx}>
      <TableContainer
        sx={{
          border: 1,
          borderColor: 'divider',
          overflowX: 'auto',
        }}
      >
        <Table size="small" sx={{ minWidth: 620, ...borderedTableSx }}>
          <TableHead>
            <TableRow>
              {table.columns.map((column) => (
                <TableCell
                  key={column}
                  sx={{
                    fontWeight: 700,
                    bgcolor: 'neutral.50',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {column}
                </TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {table.rows.length > 0 ? (
              table.rows.map((row, rowIndex) => (
                <TableRow key={row.key || rowIndex}>
                  {row.cells.map((cell, index) => (
                    <TableCell
                      key={`${cell.displayValue}-${index}`}
                      sx={{
                        fontWeight: 300,
                        color: index < valueStartIndex ? 'text.primary' : cell.color,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {cell.displayValue}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={table.columns.length} align="center" sx={{ fontWeight: 300 }}>
                  <Typography variant="body2" color="text.secondary">
                    ไม่มีข้อมูลค่าการตรวจวัด
                  </Typography>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </TableContainer>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
        {measurementTableNote}
      </Typography>
    </Box>
  )
}

function getLatestMeasurementTable(factory, systemType) {
  const measurementPoints = Array.isArray(factory?.measurementPoints)
    ? factory.measurementPoints.filter((point) => point?.systemType === systemType)
    : []
  const parameters = Array.from(
    new Set(
      measurementPoints.flatMap((point) => {
        const latestValues = point?.latestMeasurement?.values

        if (latestValues && typeof latestValues === 'object') {
          return Object.keys(latestValues)
        }

        return getMeasurementPointParameters(point)
      }),
    ),
  )
  const rows = measurementPoints.map((point, pointIndex) => {
    const latestMeasurement = point?.latestMeasurement
    const latestValues = latestMeasurement?.values
    const fallbackRow = Array.isArray(point?.data) ? point.data[0] : null

    return {
      key: `${point.stationId ?? point.pointCode ?? 'point'}-${latestMeasurement?.date ?? fallbackRow?.cdate ?? pointIndex}`,
      cells: [
        createMeasurementCell(point.pointName ?? point.pointCode ?? point.stationId ?? fallbackRow?.station_id ?? '-'),
        createMeasurementCell(latestMeasurement?.date ?? fallbackRow?.cdate ?? '-'),
        createMeasurementCell(latestMeasurement?.time ?? fallbackRow?.ctime ?? '-'),
        ...parameters.map((parameter) => {
          const latestValue = latestValues?.[parameter]

          if (latestValue && typeof latestValue === 'object') {
            return {
              displayValue: isNegativeMeasurement(latestValue.value) || isNegativeMeasurement(latestValue.displayValue)
                ? 'ERR'
                : latestValue.displayValue ?? formatMeasurementValue(latestValue.value),
              color: latestMeasurementStatusColors[latestValue.status] ?? statisticStatusColors.unavailable,
            }
          }

          return createMeasurementValueCell(fallbackRow?.[parameter], point, parameter)
        }),
      ],
    }
  })

  return {
    columns: ['จุดตรวจวัด', 'วันที่', 'เวลา', ...parameters],
    rows,
  }
}

function FactoryMapResultCard({ factory, canViewDetails = false, onSelect, onClose }) {
  const systems = Array.isArray(factory?.systems) ? factory.systems : []
  const [activeSystem, setActiveSystem] = useState(() => systems[0] ?? '')
  const selectedSystem = systems.includes(activeSystem) ? activeSystem : systems[0] ?? ''
  const measurementTable = getLatestMeasurementTable(factory, selectedSystem)

  return (
    <Paper
      elevation={6}
      sx={{
        width: '100%',
        maxHeight: { xs: '70vh', md: '55vh' },
        overflowY: 'auto',
        p: 1.25,
        border: 1,
        borderColor: 'divider',
        borderRadius: 1,
        bgcolor: 'background.paper',
      }}
    >
      <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center', minWidth: 0 }}>
        <Box
          sx={{
            width: 56,
            height: 56,
            flex: '0 0 auto',
            display: 'grid',
            placeItems: 'center',
            border: 1,
            borderColor: 'divider',
            borderRadius: 1,
            bgcolor: factory.logoUrl ? factory.logoBg : fallbackFactoryLogoBg,
            overflow: 'hidden',
          }}
        >
          <Box
            component="img"
            src={factory.logoUrl || diwLogo}
            alt={factory.name || 'factory logo'}
            sx={{
              width: factory.logoUrl ? '100%' : '86%',
              height: factory.logoUrl ? '100%' : '86%',
              objectFit: factory.logoUrl ? 'cover' : 'contain',
              display: 'block',
            }}
          />
        </Box>

        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography
            variant="subtitle2"
            sx={{ fontWeight: 700, color: 'primary.900', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
          >
            {factory.name}
          </Typography>
          <Typography variant="body2" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {[factory.factoryId, factory.oldRegistrationNo ? `(${factory.oldRegistrationNo})` : ''].filter(Boolean).join(' ')}
          </Typography>
          <Typography variant="body2" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {formatFactoryAddress(factory.address)}
          </Typography>
          <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', mt: 0.5 }}>
            {systems.map((system) => (
              <FactorySystemChip
                key={system}
                factory={factory}
                system={system}
                active={selectedSystem === system}
                onClick={() => setActiveSystem(system)}
              />
            ))}
            <Typography variant="caption" color="text.secondary" sx={{ flex: 1, minWidth: 54, textAlign: 'right' }}>
              {factory.distance === null ? '-' : `${factory.distance.toFixed(1)} กม.`}
            </Typography>
          </Stack>
        </Box>

        <Stack spacing={0.5} sx={{ flex: '0 0 auto', alignItems: 'center' }}>
          <Tooltip title="ปิดการ์ด">
            <IconButton
              size="small"
              aria-label="ปิดข้อมูลโรงงานบนแผนที่"
              onClick={onClose}
              sx={{ width: 36, height: 36, border: 1, borderColor: 'divider' }}
            >
              <CloseIcon fontSize="small" />
            </IconButton>
          </Tooltip>
          {canViewDetails ? (
            <Tooltip title="ดูรายละเอียด">
              <IconButton
                size="small"
                aria-label={`ดูรายละเอียด ${factory.name}`}
                onClick={onSelect}
                sx={{ width: 36, height: 36, color: 'neutral.400' }}
              >
                <ChevronRightIcon />
              </IconButton>
            </Tooltip>
          ) : null}
        </Stack>
      </Stack>

      <MeasurementTable table={measurementTable} sx={{ mt: 1 }} />
    </Paper>
  )
}

function getFactoryMapMarkerIcon(factory) {
  if (factory.logoUrl) {
    return getAbsoluteAssetUrl(factory.logoUrl)
  }

  return getAbsoluteAssetUrl(diwLogo)
}

function FactoryMap({ factories, focusedFactory = null, canViewDetails = false, onFactorySelect }) {
  const placeholderRef = useRef(null)
  const mapRef = useRef(null)
  const [mapError, setMapError] = useState('')
  const [selectedFactoryIdentity, setSelectedFactoryIdentity] = useState('')
  const [mapCardOpen, setMapCardOpen] = useState(false)
  const selectedMapFactory = factories.find(
    (factory) => getFactoryIdentity(factory) === selectedFactoryIdentity,
  )

  useEffect(() => {
    let cancelled = false

    loadLongdoMapScript()
      .then((longdo) => {
        if (cancelled || !placeholderRef.current || mapRef.current) {
          return
        }

        mapRef.current = new longdo.Map({
          placeholder: placeholderRef.current,
          language: 'th',
          location: referencePoint,
          zoom: 10,
          ui: longdo.UiComponent.Mobile,
        })
      })
      .catch(() => {
        if (!cancelled) {
          setMapError('กรุณาตั้งค่า VITE_LONGDO_MAP_KEY เพื่อแสดง Longdo Map')
        }
      })

    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const longdo = window.longdo
    const map = mapRef.current

    if (!longdo || !map) {
      return
    }

    map.Overlays.clear()
    const factoriesWithCoordinates = factories.filter(hasFactoryCoordinate)
    const markerFactoryMap = new Map()

    factoriesWithCoordinates.forEach((factory) => {
      const marker = new longdo.Marker(
        { lon: factory.lon, lat: factory.lat },
        {
          icon: {
            url: getFactoryMapMarkerIcon(factory),
            offset: { x: 24, y: 24 },
            size: { width: 48, height: 48 },
          },
          weight: longdo.OverlayWeight.Top,
        },
      )
      markerFactoryMap.set(marker, factory)
      map.Overlays.add(marker)
    })

    const handleOverlayClick = (overlay) => {
      const factory = markerFactoryMap.get(overlay)

      if (!factory) {
        return true
      }

      setSelectedFactoryIdentity(getFactoryIdentity(factory))
      setMapCardOpen(true)
      return false
    }

    map.Event.bind('overlayClick', handleOverlayClick)

    if (factoriesWithCoordinates.length > 0) {
      const firstFactory = factoriesWithCoordinates[0]
      map.location({ lon: firstFactory.lon, lat: firstFactory.lat }, true)
      map.zoom(factoriesWithCoordinates.length === 1 ? 13 : 10, true)
    }

    return () => {
      map.Event.unbind('overlayClick', handleOverlayClick)
    }
  }, [factories])

  useEffect(() => {
    const map = mapRef.current

    if (!map || !hasFactoryCoordinate(focusedFactory)) {
      return
    }

    map.location({ lon: focusedFactory.lon, lat: focusedFactory.lat }, true)
    map.zoom(13, true)
  }, [focusedFactory])

  return (
    <Box
      sx={{
        minHeight: 0,
        order: { md: 2 },
        position: { xs: 'absolute', md: 'relative' },
        inset: { xs: 0, md: 'auto' },
        overflow: 'hidden',
        bgcolor: '#eaf6fb',
      }}
    >
      <Box ref={placeholderRef} sx={{ width: '100%', height: '100%' }} />
      {selectedMapFactory ? (
        <Box
          sx={{
            position: 'absolute',
            right: 0,
            bottom: { xs: 12, md: 16 },
            left: 0,
            zIndex: 4,
            display: 'flex',
            justifyContent: 'center',
            px: { xs: 1.5, sm: 2 },
            pointerEvents: 'none',
          }}
        >
          <Slide
            direction="up"
            in={mapCardOpen}
            mountOnEnter
            unmountOnExit
            timeout={220}
            onExited={() => setSelectedFactoryIdentity('')}
          >
            <Box sx={{ width: '100%', maxWidth: 640, pointerEvents: 'auto' }}>
              <FactoryMapResultCard
                key={selectedFactoryIdentity}
                factory={selectedMapFactory}
                canViewDetails={canViewDetails}
                onSelect={() => {
                  setMapCardOpen(false)
                  onFactorySelect?.(selectedMapFactory)
                }}
                onClose={() => setMapCardOpen(false)}
              />
            </Box>
          </Slide>
        </Box>
      ) : null}
      {mapError ? (
        <Box
          sx={{
            position: 'absolute',
            inset: 0,
            display: 'grid',
            placeItems: 'center',
            p: 3,
            background:
              'linear-gradient(135deg, rgba(239, 246, 255, 0.92), rgba(236, 253, 243, 0.92))',
          }}
        >
          <Paper
            elevation={0}
            sx={{ maxWidth: 360, p: 2.5, border: 1, borderColor: 'divider', textAlign: 'center' }}
          >
            <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
              Longdo Map
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {mapError}
            </Typography>
          </Paper>
        </Box>
      ) : null}
    </Box>
  )
}

function FactoryBottomSheet({ factory, accessToken = '', permissions, open, onClose }) {
  const [minuteContext, setMinuteContext] = useState(null)
  const closeFactory = () => { setMinuteContext(null); onClose() }
  const [selectedDate, setSelectedDate] = useState(() => dayjs())
  const [selectedCalendarMonth, setSelectedCalendarMonth] = useState(() => dayjs())
  const [selectedStatisticSystem, setSelectedStatisticSystem] = useState('')
  const [selectedStatisticPoint, setSelectedStatisticPoint] = useState('')
  const [selectedTrendParameter, setSelectedTrendParameter] = useState(statisticParameters[0])
  const [exportDialogOpen, setExportDialogOpen] = useState(false)
  const [datePickerStatusByDay, setDatePickerStatusByDay] = useState({})
  const [calendarSummary, setCalendarSummary] = useState([])
  const [calendarError, setCalendarError] = useState('')
  const [measurementStatisticParameters, setMeasurementStatisticParameters] = useState(statisticParameters)
  const [measurementStatisticThresholds, setMeasurementStatisticThresholds] = useState({})
  const [measurementStatisticRows, setMeasurementStatisticRows] = useState([])
  const [measurementStatisticError, setMeasurementStatisticError] = useState('')
  const [measurementStatisticLoading, setMeasurementStatisticLoading] = useState(false)
  const canExportStatistics = canExportDashboardStatistics(permissions)
  const statisticSystemOptions = useMemo(() => getStatisticSystemOptions(factory), [factory])
  const activeStatisticSystem = statisticSystemOptions.includes(selectedStatisticSystem)
    ? selectedStatisticSystem
    : statisticSystemOptions[0] ?? ''
  const statisticPoints = useMemo(
    () => getStatisticPointsBySystem(factory, activeStatisticSystem),
    [activeStatisticSystem, factory],
  )
  const activeStatisticPoint = statisticPoints.some((point) => point.value === selectedStatisticPoint)
    ? selectedStatisticPoint
    : statisticPoints[0]?.value
  const activeStatisticPointLabel =
    statisticPoints.find((point) => point.value === activeStatisticPoint)?.label ?? activeStatisticPoint ?? '-'
  const statisticRows = measurementStatisticRows
  const activeStatisticParameters =
    measurementStatisticParameters.length > 0 ? measurementStatisticParameters : statisticParameters
  const activeCalendarSummaryRows = calendarSummary
  const activeTrendParameter = activeStatisticParameters.includes(selectedTrendParameter)
    ? selectedTrendParameter
    : activeStatisticParameters[0] ?? statisticParameters[0]
  const exportDialogKey = [
    factory?.id,
    activeStatisticSystem,
    statisticPoints.map((point) => point.value).join(','),
    activeStatisticParameters.join(','),
    selectedDate?.format?.('YYYY-MM-DD'),
  ].join('|')

  useEffect(() => {
    if (!open || !accessToken || !activeStatisticPoint) {
      return
    }

    let isActive = true
    const month = selectedCalendarMonth.format('YYYY-MM')
    const endDate = selectedDate.isSame(selectedCalendarMonth, 'month')
      ? selectedDate.format('YYYY-MM-DD')
      : undefined

    fetch(getConnectedMeasurementPointApiUrl(activeStatisticPoint, 'calendar-status', { month, endDate }), {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    })
      .then(async (result) => {
        const payload = await result.json().catch(() => null)

        if (!result.ok) {
          throw new Error(getApiErrorMessage(payload, `โหลดข้อมูล calendar ไม่สำเร็จ (${result.status} ${result.statusText})`))
        }

        if (isActive) {
          setDatePickerStatusByDay(mapDatePickerStatusByDay(payload?.data?.calendar?.days))
          setCalendarSummary(mapCalendarSummaryRows(payload?.data?.monthlySummary))
          setCalendarError('')
        }
      })
      .catch((error) => {
        if (isActive) {
          setDatePickerStatusByDay({})
          setCalendarSummary([])
          setCalendarError(error instanceof Error ? error.message : 'โหลดข้อมูล calendar ไม่สำเร็จ')
        }
      })

    return () => {
      isActive = false
    }
  }, [accessToken, activeStatisticPoint, open, selectedCalendarMonth, selectedDate])

  useEffect(() => {
    if (!open || !accessToken || !activeStatisticPoint) {
      return
    }

    let isActive = true
    const date = selectedDate.format('YYYY-MM-DD')

    queueMicrotask(() => {
      if (isActive) {
        setMeasurementStatisticLoading(true)
        setMeasurementStatisticError('')
      }
    })
    fetch(getConnectedMeasurementPointApiUrl(activeStatisticPoint, 'measurement-statistics', { date }), {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    })
      .then(async (result) => {
        const payload = await result.json().catch(() => null)

        if (!result.ok) {
          throw new Error(getApiErrorMessage(payload, `โหลดสถิติข้อมูลไม่สำเร็จ (${result.status} ${result.statusText})`))
        }

        if (isActive) {
          const mapped = mapMeasurementStatistics(payload, activeStatisticPoint)
          setMeasurementStatisticParameters(mapped.parameters)
          setMeasurementStatisticThresholds(mapped.thresholdsByParameter)
          setMeasurementStatisticRows(mapped.rows)
          setMeasurementStatisticError('')
        }
      })
      .catch((error) => {
        if (isActive) {
          setMeasurementStatisticParameters(statisticParameters)
          setMeasurementStatisticThresholds({})
          setMeasurementStatisticRows([])
          setMeasurementStatisticError(error instanceof Error ? error.message : 'โหลดสถิติข้อมูลไม่สำเร็จ')
        }
      })
      .finally(() => {
        if (isActive) setMeasurementStatisticLoading(false)
      })

    return () => {
      isActive = false
    }
  }, [accessToken, activeStatisticPoint, open, selectedDate])

  return (
    <Drawer
      anchor="bottom"
      open={open}
      onClose={closeFactory}
      ModalProps={{ keepMounted: true }}
      sx={{
        '& .MuiDrawer-paper': {
          height: { xs: 'calc(100dvh - 64px)', md: 'calc(100dvh - 72px)' },
          maxHeight: { xs: 'calc(100dvh - 64px)', md: 'calc(100dvh - 72px)' },
          borderTopLeftRadius: 16,
          borderTopRightRadius: 16,
          overflow: 'hidden',
        },
      }}
    >
      <Box
        sx={{
          width: 56,
          height: 4,
          borderRadius: 999,
          bgcolor: 'neutral.300',
          mx: 'auto',
          mt: 1.5,
          mb: 1,
          flex: '0 0 auto',
        }}
      />

      {factory ? (
        <Box sx={{ overflow: 'auto', px: { xs: 2, md: 3 }, pb: { xs: 2, md: 3 } }}>
          <Stack
            direction="row"
            spacing={2}
            sx={{
              alignItems: 'flex-start',
              borderBottom: 1,
              borderColor: 'divider',
              pb: 2,
            }}
          >
            <Box
              aria-label="รูปภาพโรงงาน"
              sx={{
                width: { xs: 64, sm: 80, md: 96 },
                height: { xs: 64, sm: 80, md: 96 },
                flex: '0 0 auto',
                display: 'grid',
                placeItems: 'center',
                border: 1,
                borderColor: 'divider',
                borderRadius: 1.5,
                bgcolor: factory.logoUrl ? factory.logoBg : fallbackFactoryLogoBg,
                color: 'primary.900',
                fontSize: { xs: 20, md: 28 },
                fontWeight: 600,
              }}
            >
              {factory.logoUrl ? (
                <Box
                  component="img"
                  src={factory.logoUrl}
                  alt={factory.name || 'factory logo'}
                  sx={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                />
              ) : (
                <Box
                  component="img"
                  src={diwLogo}
                  alt="Department of Industrial Works logo"
                  sx={{ width: '86%', height: '86%', objectFit: 'contain', display: 'block' }}
                />
              )}
            </Box>

            <Box sx={{ minWidth: 0, flex: 1 }}>
              <Stack
                direction="row"
                spacing={1}
                sx={{ alignItems: 'flex-start', justifyContent: 'space-between', gap: 1 }}
              >
                <Box sx={{ minWidth: 0 }}>
                  <Typography
                    variant="h6"
                    sx={{
                      color: 'primary.900',
                      fontWeight: 600,
                      lineHeight: 1.35,
                      wordBreak: 'break-word',
                    }}
                  >
                    {factory.name}
                  </Typography>
                </Box>

                <Tooltip title="ปิด">
                  <IconButton aria-label="ปิด" onClick={closeFactory} sx={{ flex: '0 0 auto' }}>
                    <CloseIcon />
                  </IconButton>
                </Tooltip>
              </Stack>

              <Stack spacing={0.5} sx={{ mt: 0.75 }}>
                <FactoryMeta label="เลขทะเบียนโรงงาน" value={factory.factoryId || '-'} hideLabel valueSx={{ fontWeight: 400 }} />
                <FactoryMeta label="ที่อยู่" value={formatFactoryAddress(factory.address)} hideLabel valueSx={{ fontWeight: 400 }} />
              </Stack>
            </Box>
          </Stack>

          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 1fr) minmax(0, 1fr)' },
              gap: { xs: 2, md: 3 },
              borderBottom: 1,
              borderColor: 'divider',
              pt: { xs: 2, md: 3 },
              pb: { xs: 2, md: 3 },
            }}
          >
            <FactoryStatisticPanel
              selectedDate={selectedDate}
              onDateChange={(nextDate) => {
                setSelectedDate(nextDate)
                setSelectedCalendarMonth(nextDate)
              }}
              statusByDay={datePickerStatusByDay}
              onMonthChange={setSelectedCalendarMonth}
              systemOptions={statisticSystemOptions}
              selectedSystem={activeStatisticSystem}
              onSystemChange={(nextSystem) => {
                setSelectedStatisticSystem(nextSystem)
                setSelectedStatisticPoint('')
              }}
              points={statisticPoints}
              selectedPoint={activeStatisticPoint}
              onPointChange={setSelectedStatisticPoint}
              rows={statisticRows}
              parameters={activeStatisticParameters}
              error={measurementStatisticError}
              loading={measurementStatisticLoading}
              canExport={canExportStatistics}
              onExport={() => setExportDialogOpen(true)}
              onViewMinutes={(row) => setMinuteContext({
                stationId: row.stationId ?? activeStatisticPoint,
                pointName: statisticPoints.find((point) => point.value === (row.stationId ?? activeStatisticPoint))?.label ?? row.stationId ?? activeStatisticPointLabel,
                date: row.date || selectedDate.format('YYYY-MM-DD'),
                hour: getMeasurementHour(row.chartTime || row.time),
                parameters: [...activeStatisticParameters],
              })}
            />
            <Stack spacing={2} sx={{ minWidth: 0 }}>
              <PollutionTrendPanel
                rows={statisticRows}
                parameters={activeStatisticParameters}
                selectedDate={selectedDate}
                selectedPointLabel={activeStatisticPointLabel}
                selectedParameter={activeTrendParameter}
                thresholdsByParameter={measurementStatisticThresholds}
                onParameterChange={setSelectedTrendParameter}
              />
              <CalendarSummaryPanel
                rows={activeCalendarSummaryRows}
                error={calendarError}
                stationId={activeStatisticPoint}
                selectedYear={selectedCalendarMonth.format('YYYY')}
                accessToken={accessToken}
              />
            </Stack>
          </Box>
          {open && minuteContext && <MinuteMeasurementsDialog
            key={`${minuteContext.stationId}-${minuteContext.date}-${minuteContext.hour}`}
            context={minuteContext} onClose={() => setMinuteContext(null)}
            accessToken={accessToken}
            url={getConnectedMeasurementPointApiUrl(minuteContext.stationId, 'measurement-minutes', {
              date: minuteContext.date, hour: String(minuteContext.hour).padStart(2, '0'),
            })}
          />}
          <ExportReportDialog
            key={exportDialogKey}
            open={exportDialogOpen}
            factory={factory}
            systemOptions={statisticSystemOptions}
            selectedSystem={activeStatisticSystem}
            points={statisticPoints}
            parameters={activeStatisticParameters}
            selectedDate={selectedDate}
            accessToken={accessToken}
            onClose={() => setExportDialogOpen(false)}
          />
        </Box>
      ) : null}
    </Drawer>
  )
}

function getStatisticSystemOptions(factory) {
  const points = Array.isArray(factory?.measurementPoints) ? factory.measurementPoints : []
  const pointSystems = points.map((point) => point?.systemType).filter(Boolean)
  const factorySystems = Array.isArray(factory?.systems) ? factory.systems.filter(Boolean) : []

  return Array.from(new Set([...pointSystems, ...factorySystems]))
}

function getStatisticPointsBySystem(factory, selectedSystem = '') {
  const points = Array.isArray(factory?.measurementPoints) ? factory.measurementPoints : []
  const filteredPoints = selectedSystem ? points.filter((point) => point?.systemType === selectedSystem) : points
  const mappedPoints = filteredPoints.map((point, index) => {
    const label = point.pointName ?? point.pointCode ?? point.stationId ?? `จุดที่ ${index + 1}`
    return {
      value: point.stationId ?? point.pointCode ?? label,
      label,
    }
  })

  if (points.length > 0) {
    return mappedPoints
  }

  return mappedPoints.length > 0
    ? mappedPoints
    : [
        { value: 'WP-01', label: 'WP-01' },
        { value: 'WP-02', label: 'WP-02' },
      ]
}

function CalendarSummaryPanel({ rows, error = '', stationId = '', selectedYear = '', accessToken = '' }) {
  const [detailDialog, setDetailDialog] = useState({
    open: false,
    title: '',
    parameter: '',
    metricLabel: '',
    summaryType: '',
  })
  const [detailRows, setDetailRows] = useState([])
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState('')
  const openDetailDialog = async (row, type) => {
    const summaryType = type === 'exceeded' ? 'exceeded' : 'lowData'
    const metricLabel = summaryType === 'exceeded' ? 'ค่าตรวจวัด' : 'การส่งข้อมูล (%)'

    setDetailDialog({
      open: true,
      title: summaryType === 'exceeded' ? 'เกินมาตรฐาน' : 'ข้อมูลไม่ถึงร้อยละ 80 ต่อวัน',
      parameter: row.parameter,
      metricLabel,
      summaryType,
    })
    setDetailRows([])
    setDetailError('')

    if (!stationId || !selectedYear || !accessToken) {
      setDetailError('ไม่สามารถโหลดข้อมูลรายละเอียดได้')
      return
    }

    setDetailLoading(true)

    try {
      const detailsUrl = getConnectedMeasurementPointApiUrl(stationId, 'calendar-status/details', {
        year: selectedYear,
        summaryType,
        parameterCode: row.parameterCode || row.parameterName || row.parameter,
        unit: row.unit,
      })
      const result = await fetch(detailsUrl, {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: 'application/json',
        },
      })
      const payload = await result.json().catch(() => null)

      if (!result.ok) {
        throw new Error(getApiErrorMessage(payload, `โหลดข้อมูลรายละเอียดไม่สำเร็จ (${result.status} ${result.statusText})`))
      }

      setDetailRows(mapCalendarStatusDetailRows(payload?.data?.rows, summaryType))
    } catch (fetchError) {
      setDetailRows([])
      setDetailError(fetchError instanceof Error ? fetchError.message : 'โหลดข้อมูลรายละเอียดไม่สำเร็จ')
    } finally {
      setDetailLoading(false)
    }
  }
  const closeDetailDialog = () => {
    setDetailDialog((current) => ({ ...current, open: false }))
  }
  const renderSummaryDetailButton = (row, type) => {
    const value = type === 'exceeded' ? row.exceededDays : row.lowDataDays
    const isZeroDays = String(value).trim() === '0 วัน'

    if (isZeroDays) {
      return '-'
    }

    return (
      <Button
        type="button"
        size="small"
        variant="text"
        onClick={() => openDetailDialog(row, type)}
        sx={{
          minWidth: 0,
          p: 0,
          color: 'text.primary',
          fontSize: 'inherit',
          fontWeight: 400,
          textDecoration: 'none',
          textUnderlineOffset: 3,
          '&:hover': {
            bgcolor: 'transparent',
            color: 'text.primary',
            textDecoration: 'underline',
          },
        }}
      >
        {value}
      </Button>
    )
  }

  return (
    <Box
      sx={{
        minWidth: 0,
        border: 1,
        borderColor: 'divider',
        borderRadius: 1,
        bgcolor: 'background.paper',
        overflow: 'hidden',
        p: 1.5,
      }}
    >
      <Typography variant="subtitle1" sx={{ mb: 1, fontWeight: 700 }}>
        สรุปผลการตรวจวัด
      </Typography>
      <TableContainer
        sx={{
          minWidth: 0,
          border: 1,
          borderColor: 'divider',
        }}
      >
        <Table
          size="small"
          sx={{
            width: '100%',
            tableLayout: 'fixed',
            '& .MuiTableCell-root': {
              fontSize: '11px !important',
              lineHeight: 1.35,
              px: 0.75,
              py: 0.75,
              wordBreak: 'break-word',
            },
            '& .MuiTableCell-root:last-of-type': {
              borderRight: 0,
            },
            '& .MuiTableBody-root .MuiTableRow-root:last-of-type .MuiTableCell-root': {
              borderBottom: 0,
            },
            ...borderedTableSx,
          }}
        >
          <TableHead>
            <TableRow>
              <TableCell sx={{ width: '27%', bgcolor: '#f3f4f6', color: '#475569', fontWeight: 700 }}>
                พารามิเตอร์
              </TableCell>
              <TableCell align="center" sx={{ width: '20%', bgcolor: '#ef4444', color: '#fff', fontWeight: 700 }}>
                เกินมาตรฐาน
                <br />
                (วัน)
              </TableCell>
              <TableCell align="center" sx={{ width: '29%', bgcolor: '#f97316', color: '#fff', fontWeight: 700 }}>
                ข้อมูลไม่ถึง
                <br />
                ร้อยละ 80 ต่อวัน (วัน)
              </TableCell>
              <TableCell align="center" sx={{ width: '24%', bgcolor: '#2f9d4a', color: '#fff', fontWeight: 700 }}>
                การส่งข้อมูล
                <br />
                วันนี้ (%)
              </TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.parameter}>
                <TableCell sx={{ fontWeight: 700 }}>{row.parameter}</TableCell>
                <TableCell align="center" sx={{ fontWeight: 400 }}>
                  {renderSummaryDetailButton(row, 'exceeded')}
                </TableCell>
                <TableCell align="center" sx={{ fontWeight: 400 }}>
                  {renderSummaryDetailButton(row, 'lowData')}
                </TableCell>
                <TableCell align="center" sx={{ fontWeight: 700 }}>
                  <Box component="span" sx={{ color: getCompletenessPercentColor(row.todayPercent) }}>
                    {row.todayPercent}
                  </Box>
                </TableCell>
              </TableRow>
            ))}
            {rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={4} align="center" sx={{ fontWeight: 400, color: 'text.secondary' }}>
                  {error || 'ไม่มีข้อมูลสรุปรายเดือน'}
                </TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        </Table>
      </TableContainer>
      <Dialog open={detailDialog.open} onClose={closeDetailDialog} fullWidth maxWidth="xs">
        <DialogTitle
          sx={{
            fontWeight: 700,
            borderBottom: 1,
            borderColor: 'divider',
            pr: 6,
          }}
        >
          {detailDialog.title}
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            {detailDialog.parameter}
          </Typography>
          <IconButton
            aria-label="ปิด"
            onClick={closeDetailDialog}
            sx={{ position: 'absolute', right: 12, top: 12, color: 'text.secondary' }}
          >
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent sx={{ pt: '16px !important' }}>
          <TableContainer sx={{ border: 1, borderColor: 'divider', maxHeight: 420 }}>
            <Table size="small" stickyHeader sx={{ tableLayout: 'fixed', ...borderedTableSx }}>
              <TableHead>
                <TableRow>
                  <TableCell sx={{ width: 120, bgcolor: 'neutral.50', fontWeight: 700 }}>วันที่</TableCell>
                  <TableCell sx={{ width: 132, bgcolor: 'neutral.50', fontWeight: 700 }}>เวลา</TableCell>
                  <TableCell align="right" sx={{ bgcolor: 'neutral.50', fontWeight: 700 }}>
                    {detailDialog.metricLabel}
                  </TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {detailLoading ? (
                  <TableRow>
                    <TableCell colSpan={3} align="center" sx={{ color: 'text.secondary', fontWeight: 400 }}>
                      <CircularProgress size={18} sx={{ mr: 1, verticalAlign: 'middle' }} />
                      กำลังโหลดข้อมูล
                    </TableCell>
                  </TableRow>
                ) : null}
                {!detailLoading && detailError ? (
                  <TableRow>
                    <TableCell colSpan={3} align="center" sx={{ color: 'error.main', fontWeight: 400 }}>
                      {detailError}
                    </TableCell>
                  </TableRow>
                ) : null}
                {!detailLoading && !detailError && detailRows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={3} align="center" sx={{ color: 'text.secondary', fontWeight: 400 }}>
                      ไม่มีข้อมูลรายละเอียด
                    </TableCell>
                  </TableRow>
                ) : null}
                {!detailLoading && !detailError
                  ? detailRows.map((detailRow, index) => (
                      <TableRow key={`${detailRow.date}-${detailRow.time}-${index}`}>
                        <TableCell>{detailRow.date}</TableCell>
                        <TableCell>{detailRow.time}</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 700 }}>
                          {detailRow.metric}
                        </TableCell>
                      </TableRow>
                    ))
                  : null}
              </TableBody>
            </Table>
          </TableContainer>
        </DialogContent>
      </Dialog>
    </Box>
  )
}

function PollutionTrendPanel({
  rows,
  parameters,
  selectedDate,
  selectedPointLabel,
  selectedParameter,
  thresholdsByParameter = {},
  onParameterChange,
}) {
  const selectedDateLabel = selectedDate?.format?.('D MMMM BBBB') ?? ''
  const selectedThreshold = thresholdsByParameter[selectedParameter]
  const normalMax = toFiniteNumber(selectedThreshold?.normalMax)
  const warningMax = toFiniteNumber(selectedThreshold?.warningMax)
  const legendItems = getPollutionTrendLegendItems(selectedThreshold)
  const chartData = useMemo(
    () =>
      rows.map((row, index) => ({
        hour: Number(row.chartTime?.slice(0, 2)) || index,
        time: row.chartTime || row.time.slice(0, 5).replace('.', ':'),
        value: row.chartValues?.[selectedParameter] ?? toFiniteNumber(row.values[selectedParameter]),
        color: statisticStatusColors[row.statuses?.[selectedParameter]] ?? statisticStatusColors.unavailable,
      })),
    [rows, selectedParameter],
  )
  const chartMaxValue = useMemo(() => {
    const maxValue = Math.max(
      0,
      ...chartData.map((item) => item.value).filter((value) => Number.isFinite(value)),
      normalMax ?? 0,
      warningMax ?? 0,
    )

    return maxValue > 0 ? Math.ceil(maxValue * 1.1) : undefined
  }, [chartData, normalMax, warningMax])
  const ColoredChartMark = useMemo(
    () =>
      function ColoredChartMark({ dataIndex, hidden, x, y }) {
        const color = chartData[dataIndex]?.color ?? statisticStatusColors.unavailable

        if (hidden || !Number.isFinite(x) || !Number.isFinite(y)) {
          return null
        }

        return <circle cx={x} cy={y} r={4} fill={color} stroke={color} strokeWidth={2} />
      },
    [chartData],
  )

  return (
    <Box
      sx={{
        minWidth: 0,
        border: 1,
        borderColor: 'divider',
        borderRadius: 1,
        bgcolor: 'background.paper',
        overflow: 'hidden',
      }}
    >
      <Typography variant="subtitle1" sx={{ px: 1.25, py: 0.75, fontWeight: 700 }}>
        ค่าแนวโน้มสถานการณ์มลพิษ{' '}
        <Box component="span" sx={{ color: 'primary.main' }}>
          {selectedParameter} {selectedDateLabel} ({selectedPointLabel})
        </Box>
      </Typography>

      <Tabs
        value={selectedParameter}
        onChange={(_, nextValue) => onParameterChange(nextValue)}
        variant="scrollable"
        scrollButtons="auto"
	        sx={{
	          minHeight: 34,
	          borderBottom: 1,
	          borderColor: 'divider',
	          '& .MuiTab-root': {
	            minHeight: 34,
	            px: 1.25,
	            fontWeight: 700,
	          },
	        }}
      >
        {parameters.map((parameter) => (
          <Tab key={parameter} value={parameter} label={parameter} />
        ))}
      </Tabs>

      <Box sx={{ height: 320, px: 0.25, pt: 0.5, pb: 0 }}>
        <LineChart
          dataset={chartData}
          xAxis={[
            {
              dataKey: 'hour',
              scaleType: 'linear',
              min: 0,
              max: Math.max(23, chartData.length - 1),
              height: 56,
              tickInterval: chartData.map((item) => item.hour),
              tickLabelInterval: () => true,
              tickLabelMinGap: 0,
              valueFormatter: (value) => `${String(value).padStart(2, '0')}:00`,
              tickLabelStyle: {
                angle: -35,
                textAnchor: 'end',
                fontSize: 11,
              },
            },
          ]}
          yAxis={[
            {
              min: 0,
              max: chartMaxValue,
              label: `ระดับค่ามลพิษ ${selectedParameter}`,
            },
          ]}
          series={[
            {
              dataKey: 'value',
              color: statisticStatusColors.normal,
              showMark: true,
              curve: 'linear',
            },
          ]}
          slots={{ mark: ColoredChartMark }}
          grid={{ horizontal: true, vertical: true }}
          margin={{ top: 20, right: 10, bottom: 10, left: 10 }}
          height={320}
          sx={{ width: '100%' }}
        >
          {normalMax !== null ? (
            <ChartsReferenceLine
              y={normalMax}
              label="ค่าเฝ้าระวัง"
              labelAlign="end"
              lineStyle={{ stroke: statisticStatusColors.warning, strokeDasharray: '6 4', strokeWidth: 1.5 }}
              labelStyle={{ fill: statisticStatusColors.warning, fontSize: 11, fontWeight: 700 }}
            />
          ) : null}
          {warningMax !== null ? (
            <ChartsReferenceLine
              y={warningMax}
              label="ค่าเกินมาตรฐาน"
              labelAlign="end"
              lineStyle={{ stroke: statisticStatusColors.exceeded, strokeDasharray: '6 4', strokeWidth: 1.5 }}
              labelStyle={{ fill: statisticStatusColors.exceeded, fontSize: 11, fontWeight: 700 }}
            />
          ) : null}
        </LineChart>
      </Box>
    <Stack
      direction="row"
      spacing={1.5}
      useFlexGap
      sx={{ px: 1.25, pb: 1.25, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center' }}
    >
      {legendItems.map((item) => (
        <Stack key={item.label} direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
          <Box
            sx={{
              width: 10,
              height: 10,
              borderRadius: 999,
              bgcolor: item.color,
              flex: '0 0 auto',
            }}
          />
          <Typography variant="caption" sx={{ color: 'text.primary', fontWeight: 600 }}>
            {item.label}
          </Typography>
        </Stack>
      ))}
    </Stack>
    </Box>
  )
}

function DatePickerStatusDay({ day, outsideCurrentMonth, statusByDay = {}, sx, ...other }) {
  const status = outsideCurrentMonth ? null : statusByDay[day.format('YYYY-MM-DD')]
  const backgroundColor = status?.backgroundStatus
    ? datePickerStatusStyles[status.backgroundStatus]?.backgroundColor
    : undefined
  const borderColor = status?.borderStatus ? datePickerStatusStyles[status.borderStatus]?.borderColor : undefined

  return (
    <PickerDay
      day={day}
      outsideCurrentMonth={outsideCurrentMonth}
      sx={{
        position: 'relative',
        bgcolor: backgroundColor,
        '&:hover': {
          bgcolor: backgroundColor ?? 'action.hover',
        },
        '&.Mui-selected': {
          bgcolor: 'primary.main',
          color: 'primary.contrastText',
        },
        '&.Mui-selected:hover': {
          bgcolor: 'primary.dark',
        },
        ...(borderColor
          ? {
              '&::after': {
                content: '""',
                position: 'absolute',
                left: 8,
                right: 8,
                bottom: 5,
                height: 3,
                borderRadius: 999,
                bgcolor: borderColor,
              },
            }
          : null),
        ...sx,
      }}
      {...other}
    />
  )
}

function CalendarStatusLegendItem({ label, color, variant = 'box' }) {
  return (
    <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', minWidth: 0 }}>
      <Box
        sx={{
          width: variant === 'line' ? 16 : 14,
          height: variant === 'line' ? 3 : 14,
          borderRadius: variant === 'line' ? 999 : 0.75,
          bgcolor: color,
          flex: '0 0 auto',
        }}
      />
      <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 500, whiteSpace: 'nowrap' }}>
        {label}
      </Typography>
    </Stack>
  )
}

function CalendarStatusPickerLayout(props) {
  const { toolbar, content, tabs, actionBar, shortcuts, ownerState } = usePickerLayout(props)

  return (
    <PickersLayoutRoot ownerState={ownerState} sx={props.sx}>
      {toolbar}
      {shortcuts}
      <PickersLayoutContentWrapper ownerState={ownerState}>
        {tabs}
        {content}
        <Stack
          direction="row"
          spacing={1.5}
          useFlexGap
          sx={{
            px: 2,
            pb: 1.5,
            pt: 0.25,
            flexWrap: 'wrap',
            alignItems: 'center',
            maxWidth: 320,
          }}
        >
          <CalendarStatusLegendItem label="ส่งข้อมูลน้อยกว่า 80%" color={datePickerStatusStyles.lowData.backgroundColor} />
          <CalendarStatusLegendItem label="ส่งข้อมูลมากกว่า 80%" color={datePickerStatusStyles.highData.backgroundColor} />
          <CalendarStatusLegendItem label="ปกติทั้งวัน" color={datePickerStatusStyles.normal.borderColor} variant="line" />
          <CalendarStatusLegendItem label="เฝ้าระวัง" color={datePickerStatusStyles.warning.borderColor} variant="line" />
          <CalendarStatusLegendItem label="เกินมาตรฐาน" color={datePickerStatusStyles.exceeded.borderColor} variant="line" />
        </Stack>
      </PickersLayoutContentWrapper>
      {actionBar}
    </PickersLayoutRoot>
  )
}

function FactoryStatisticPanel({
  loading = false,
  onViewMinutes,
  selectedDate,
  onDateChange,
  statusByDay,
  onMonthChange,
  systemOptions,
  selectedSystem,
  onSystemChange,
  points,
  selectedPoint,
  onPointChange,
  rows,
  parameters,
  error,
  canExport = false,
  onExport,
}) {
  return (
    <Box
      sx={{
        minWidth: 0,
        border: 1,
        borderColor: 'divider',
        borderRadius: 1,
        bgcolor: 'background.paper',
        overflow: 'hidden',
      }}
    >
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={1.25}
        sx={{ px: 1.5, py: 1.25, alignItems: { xs: 'stretch', sm: 'center' }, justifyContent: 'space-between' }}
      >
        <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
          สถิติข้อมูล
        </Typography>
        <Stack
          direction="row"
          spacing={1}
          sx={{ justifyContent: { xs: 'flex-start', sm: 'flex-end' }, flexWrap: 'wrap', rowGap: 1 }}
        >
          {canExport ? (
            <Button
              size="small"
              variant="contained"
              startIcon={<FileDownloadIcon fontSize="small" />}
              onClick={onExport}
              sx={{ minWidth: 92, fontWeight: 700 }}
            >
              Export
            </Button>
          ) : null}
          <FormControl size="small" sx={{ width: 150 }}>
            <Select value={selectedSystem ?? ''} onChange={(event) => onSystemChange(event.target.value)} displayEmpty>
              {systemOptions.length === 0 ? <MenuItem value="">--เลือก--</MenuItem> : null}
              {systemOptions.map((system) => (
                <MenuItem key={system} value={system}>
                  {system}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
          <LocalizationProvider dateAdapter={AdapterDayjsBuddhist} adapterLocale="th">
            <DatePicker
              value={selectedDate}
              format="DD-MM-YYYY"
              disableFuture
              onChange={(nextDate) => {
                if (nextDate) {
                  onDateChange(nextDate)
                }
              }}
              onMonthChange={onMonthChange}
              slotProps={{
                day: {
                  statusByDay,
                },
                textField: {
                  size: 'small',
                  sx: { width: 154 },
                },
              }}
              slots={{ day: DatePickerStatusDay, layout: CalendarStatusPickerLayout }}
            />
          </LocalizationProvider>
        </Stack>
      </Stack>
      <Tabs
        value={selectedPoint ?? false}
        onChange={(_, nextValue) => onPointChange(nextValue)}
        variant="scrollable"
        scrollButtons="auto"
        sx={{
          minHeight: 40,
          borderBottom: 1,
          borderColor: 'divider',
          '& .MuiTab-root': {
            minHeight: 40,
            px: 2,
            fontWeight: 700,
          },
        }}
      >
        {points.map((point) => (
          <Tab key={point.value} value={point.value} label={point.label} />
        ))}
      </Tabs>

      <TableContainer sx={{ overflowX: 'auto' }} aria-busy={loading}>
        <Table size="small" sx={{ minWidth: 760, ...borderedTableSx }}>
          <TableHead>
            <TableRow>
              <TableCell
                sx={{
                  width: 140,
                  minWidth: 140,
                  position: 'sticky',
                  left: 0,
                  zIndex: 3,
                  fontWeight: 700,
                  bgcolor: 'neutral.50',
                }}
              >
                เวลา
              </TableCell>
              {parameters.map((parameter) => (
                <TableCell key={parameter} sx={{ minWidth: 104, fontWeight: 700, bgcolor: 'neutral.50' }}>
                  {parameter}
                </TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={parameters.length + 1} align="center" sx={{ height: 180 }}>
                  <CircularProgress size={32} aria-label="กำลังโหลดข้อมูลสถิติ" />
                </TableCell>
              </TableRow>
            ) : rows.length > 0 ? rows.map((row) => (
              <TableRow key={`${row.date}-${row.time}`}>
                <TableCell
                  sx={{
                    minWidth: 140,
                    position: 'sticky',
                    left: 0,
                    zIndex: 2,
                    bgcolor: 'background.paper',
                    fontWeight: 600,
                    whiteSpace: 'nowrap',
                  }}
                >
                  <Button size="small" variant="text" color="inherit" onClick={() => onViewMinutes?.(row)}
                    disabled={!onViewMinutes || getMeasurementHour(row.chartTime || row.time) === null}
                    aria-label={`ดูข้อมูลรายนาที ${row.time}`}
                    sx={{ p: 0, minWidth: 0, fontWeight: 600 }}>
                    {row.time}
                  </Button>
                </TableCell>
                {parameters.map((parameter) => (
                  <TableCell
                    key={parameter}
                    sx={{
                      fontWeight: 500,
                      whiteSpace: 'nowrap',
                      color: statisticStatusColors[row.statuses[parameter]] ?? statisticStatusColors.unavailable,
                    }}
                  >
                    {formatMeasurementValue(row.values[parameter], row.chartValues?.[parameter])}
                  </TableCell>
                ))}
              </TableRow>
            )) : (
              <TableRow>
                <TableCell colSpan={parameters.length + 1} align="center" sx={{ fontWeight: 400 }}>
                  <Typography variant="body2" color="text.secondary">
                    {error || 'ไม่มีข้อมูลสถิติ'}
                  </Typography>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </TableContainer>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', px: 1.5, pt: 0.5, pb: 1 }}>
        {measurementTableNote}
      </Typography>
    </Box>
  )
}

function ExportReportDialog({
  open,
  factory,
  systemOptions,
  selectedSystem,
  points,
  parameters,
  selectedDate,
  accessToken = '',
  onClose,
}) {
  const defaultPoint = points[0]?.value ?? ''
  const [reportType, setReportType] = useState(() => selectedSystem)
  const [measurementPoint, setMeasurementPoint] = useState(defaultPoint)
  const [selectedParameters, setSelectedParameters] = useState(['all'])
  const [frequency, setFrequency] = useState('hourly')
  const [startDate, setStartDate] = useState(selectedDate)
  const [endDate, setEndDate] = useState(selectedDate)
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState('')
  const handleParameterChange = (event) => {
    const nextValue = typeof event.target.value === 'string' ? event.target.value.split(',') : event.target.value
    const currentValues = Array.isArray(nextValue) ? nextValue : []
    const previousIncludesAll = selectedParameters.includes('all')
    const nextIncludesAll = currentValues.includes('all')

    if (nextIncludesAll && !previousIncludesAll) {
      setSelectedParameters(['all'])
      return
    }

    const explicitParameters = currentValues.filter((item) => item !== 'all')
    setSelectedParameters(explicitParameters.length > 0 ? explicitParameters : ['all'])
  }
  const resetExportForm = () => {
    setReportType(selectedSystem)
    setMeasurementPoint(defaultPoint)
    setSelectedParameters(['all'])
    setFrequency('hourly')
    setStartDate(selectedDate)
    setEndDate(selectedDate)
    setExportError('')
  }
  const handleExport = async () => {
    if (!accessToken) {
      setExportError('กรุณาเข้าสู่ระบบอีกครั้ง')
      return
    }

    if (!measurementPoint) {
      setExportError('กรุณาเลือกจุดตรวจวัด')
      return
    }

    if (!frequency) {
      setExportError('กรุณาเลือกความถี่')
      return
    }

    if (!startDate || !endDate) {
      setExportError('กรุณาเลือกช่วงวันที่')
      return
    }

    const normalizedStartDate = startDate.format('YYYY-MM-DD')
    const normalizedEndDate = endDate.format('YYYY-MM-DD')

    if (dayjs(normalizedEndDate).isBefore(dayjs(normalizedStartDate), 'day')) {
      setExportError('วันที่สิ้นสุดต้องไม่น้อยกว่าวันที่เริ่ม')
      return
    }

    const exportParameters = selectedParameters.includes('all') ? ['all'] : selectedParameters
    const exportUrl = getConnectedMeasurementExportApiUrl(measurementPoint, {
      frequency,
      startDate: normalizedStartDate,
      endDate: normalizedEndDate,
      parameters: exportParameters,
    })

    setExporting(true)
    setExportError('')

    try {
      const response = await fetch(exportUrl, {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: 'text/csv, application/json',
        },
      })
      const contentType = response.headers.get('content-type') ?? ''

      if (!response.ok) {
        const payload = contentType.includes('application/json') ? await response.json().catch(() => null) : null
        if (payload?.error?.code === 'NO_EXPORT_DATA') {
          throw new Error('ไม่มีข้อมูลในช่วงวันที่ที่เลือก')
        }

        throw new Error(getApiErrorMessage(payload, response.status === 404 ? 'ไม่มีข้อมูลในช่วงวันที่ที่เลือก' : 'ส่งออก CSV ไม่สำเร็จ'))
      }

      if (contentType.includes('application/json')) {
        const payload = await response.json().catch(() => null)
        throw new Error(getApiErrorMessage(payload, 'ส่งออก CSV ไม่สำเร็จ'))
      }

      const blob = await response.blob()
      const fallbackFilename = `measurement-${measurementPoint}-${frequency}-${normalizedStartDate}-${normalizedEndDate}.csv`
      const filename = getFilenameFromContentDisposition(response.headers.get('content-disposition'), fallbackFilename)

      downloadBlob(blob, filename)
      onClose()
    } catch (error) {
      setExportError(error instanceof Error ? error.message : 'ส่งออก CSV ไม่สำเร็จ')
    } finally {
      setExporting(false)
    }
  }

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle
        sx={{
          color: 'text.primary',
          fontWeight: 700,
          borderBottom: 1,
          borderColor: 'divider',
          pr: 6,
        }}
      >
        ส่งออกรายงาน
        <IconButton
          aria-label="ปิด"
          onClick={onClose}
          sx={{ position: 'absolute', right: 12, top: 12, color: 'text.secondary' }}
        >
          <CloseIcon />
        </IconButton>
      </DialogTitle>
      <DialogContent sx={{ pt: '24px !important' }}>
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
            gap: 2,
          }}
        >
          <TextField
            size="small"
            label="ชื่อโรงงาน"
            value={factory?.name ?? ''}
            InputProps={{ readOnly: true }}
            fullWidth
          />

          <TextField
            size="small"
            label="เลขทะเบียนโรงงาน"
            value={factory?.factoryId ?? ''}
            InputProps={{ readOnly: true }}
            fullWidth
          />

          <FormControl size="small" fullWidth>
            <InputLabel id="export-report-type-label">ประเภท</InputLabel>
            <Select
              labelId="export-report-type-label"
              value={reportType}
              label="ประเภท"
              onChange={(event) => setReportType(event.target.value)}
              displayEmpty
            >
              <MenuItem value="">--เลือก--</MenuItem>
              {systemOptions.map((system) => (
                <MenuItem key={system} value={system}>
                  {system}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <FormControl size="small" fullWidth>
            <InputLabel id="export-measurement-point-label">จุดตรวจวัด</InputLabel>
            <Select
              labelId="export-measurement-point-label"
              value={measurementPoint}
              label="จุดตรวจวัด"
              onChange={(event) => setMeasurementPoint(event.target.value)}
              displayEmpty
            >
              <MenuItem value="">--เลือก--</MenuItem>
              {points.map((point) => (
                <MenuItem key={point.value} value={point.value}>
                  {point.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <FormControl size="small" fullWidth>
            <InputLabel id="export-parameter-label">พารามิเตอร์</InputLabel>
            <Select
              labelId="export-parameter-label"
              value={selectedParameters}
              label="พารามิเตอร์"
              onChange={handleParameterChange}
              multiple
              renderValue={(selected) => (
                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                  {(selected.includes('all') ? ['ทั้งหมด'] : selected).map((item) => (
                    <Chip key={item} label={item} size="small" />
                  ))}
                </Box>
              )}
            >
              <MenuItem value="all">ทั้งหมด</MenuItem>
              {parameters.map((item) => (
                <MenuItem key={item} value={item}>
                  {item}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <FormControl size="small" fullWidth>
            <InputLabel id="export-frequency-label" shrink>
              ความถี่
            </InputLabel>
            <Select
              labelId="export-frequency-label"
              value={frequency}
              label="ความถี่"
              notched
              onChange={(event) => setFrequency(event.target.value)}
              displayEmpty
            >
              <MenuItem value="">--เลือก--</MenuItem>
              <MenuItem value="hourly">รายชั่วโมง</MenuItem>
              <MenuItem value="daily">รายวัน</MenuItem>
            </Select>
          </FormControl>

          <LocalizationProvider dateAdapter={AdapterDayjsBuddhist} adapterLocale="th">
            <DatePicker
              value={startDate}
              label="วันที่เริ่ม"
              format="DD-MM-YYYY"
              onChange={(nextDate) => {
                if (nextDate) {
                  setStartDate(nextDate)
                }
              }}
              slotProps={{ textField: { size: 'small', fullWidth: true, placeholder: '--เลือก--' } }}
            />
          </LocalizationProvider>
          <LocalizationProvider dateAdapter={AdapterDayjsBuddhist} adapterLocale="th">
            <DatePicker
              value={endDate}
              label="วันที่สิ้นสุด"
              format="DD-MM-YYYY"
              onChange={(nextDate) => {
                if (nextDate) {
                  setEndDate(nextDate)
                }
              }}
              slotProps={{ textField: { size: 'small', fullWidth: true, placeholder: '--เลือก--' } }}
            />
          </LocalizationProvider>
        </Box>
        {exportError ? (
          <Typography variant="body2" color="error" sx={{ mt: 2 }}>
            {exportError}
          </Typography>
        ) : null}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2, gap: 1 }}>
        <Button variant="outlined" color="inherit" onClick={resetExportForm} disabled={exporting}>
          ค่าเริ่มต้น
        </Button>
        <Button
          variant="contained"
          onClick={handleExport}
          disabled={exporting}
          startIcon={exporting ? <CircularProgress size={16} color="inherit" /> : null}
          sx={{ fontWeight: 700 }}
        >
          {exporting ? 'กำลังส่งออก' : 'ส่งออก CSV'}
        </Button>
      </DialogActions>
    </Dialog>
  )
}

function FactoryMeta({ label, value, sx, valueSx, hideLabel = false }) {
  return (
    <Box sx={{ minWidth: 0, ...sx }}>
      {hideLabel ? null : (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
          {label}
        </Typography>
      )}
      <Typography
        variant="body2"
        sx={{
          color: 'text.primary',
          fontWeight: 600,
          lineHeight: 1.5,
          overflowWrap: 'anywhere',
          ...valueSx,
        }}
      >
        {value}
      </Typography>
    </Box>
  )
}

function AdvancedSearchDialog({
  open,
  factoryOrderFilter,
  factoryOrderOptions,
  industrialEstateFilter,
  industrialEstateNameFilter,
  industrialEstateNameOptions,
  regionFilter,
  provinceFilter,
  districtFilter,
  provinceOptions,
  districtOptions,
  latestInspectionResultFilter,
  monitoringFilter,
  onFactoryOrderFilterChange,
  onIndustrialEstateFilterChange,
  onIndustrialEstateNameFilterChange,
  onRegionFilterChange,
  onProvinceFilterChange,
  onDistrictFilterChange,
  onLatestInspectionResultFilterChange,
  onMonitoringFilterChange,
  onClose,
  onReset,
  onSearch,
  searching = false,
}) {
  const selectedFactoryOrderOption =
    factoryOrderOptions.find((option) => option.value === factoryOrderFilter) ?? allLocationOption
  const selectedIndustrialEstateNameOption =
    industrialEstateNameOptions.find((option) => option.value === industrialEstateNameFilter) ?? allLocationOption

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth={false}
      slotProps={{
        paper: {
          sx: {
            width: 'min(692px, calc(100vw - 24px))',
            maxWidth: 'min(692px, calc(100vw - 24px))',
            borderRadius: 1.25,
          },
        },
      }}
    >
      <DialogTitle
        sx={{
          pr: 6,
          color: 'primary.main',
          fontWeight: 700,
          borderBottom: 1,
          borderColor: 'divider',
        }}
      >
        ค้นหาขั้นสูง
        <IconButton
          aria-label="ปิด"
          onClick={onClose}
          sx={{ position: 'absolute', right: 12, top: 12, color: 'text.secondary' }}
        >
          <CloseIcon />
        </IconButton>
      </DialogTitle>
      <DialogContent sx={{ px: 2.5, pt: '24px !important', pb: 2 }}>
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr 1fr' },
            gap: 2,
          }}
        >
          <Autocomplete
            size="small"
            options={factoryOrderOptions}
            value={selectedFactoryOrderOption}
            getOptionLabel={(option) => option?.label ?? ''}
            isOptionEqualToValue={(option, value) => option.value === value.value}
            filterOptions={(options, state) => {
              const keyword = state.inputValue.trim().toLowerCase()

              if (!keyword) {
                return options
              }

              return options.filter((option) => option.value === 'all' || option.value.toLowerCase().includes(keyword))
            }}
            onChange={(_, option) => onFactoryOrderFilterChange(option?.value ?? 'all')}
            renderInput={(params) => (
              <TextField {...params} label="ลำดับประเภทโรงงาน" placeholder="ค้นหาลำดับประเภทโรงงาน" />
            )}
            sx={{ gridColumn: '1 / -1' }}
          />

          <FormControl size="small" fullWidth>
            <InputLabel id="advanced-industrial-estate-filter-label">พื้นที่ประกอบกิจการ</InputLabel>
            <Select
              labelId="advanced-industrial-estate-filter-label"
              value={industrialEstateFilter}
              label="พื้นที่ประกอบกิจการ"
              onChange={(event) => onIndustrialEstateFilterChange(event.target.value)}
            >
              <MenuItem value="all">ทั้งหมด</MenuItem>
              <MenuItem value="industrial-estate">ในนิคมอุตสาหกรรม</MenuItem>
              <MenuItem value="outside-industrial-estate">นอกนิคมอุตสาหกรรม</MenuItem>
            </Select>
          </FormControl>

          {industrialEstateFilter === 'industrial-estate' ? (
            <Autocomplete
              size="small"
              options={industrialEstateNameOptions}
              value={selectedIndustrialEstateNameOption}
              getOptionLabel={(option) => option?.label ?? ''}
              isOptionEqualToValue={(option, value) => option.value === value.value}
              onChange={(_, option) => onIndustrialEstateNameFilterChange(option?.value ?? 'all')}
              renderInput={(params) => (
                <TextField {...params} label="นิคมอุตสาหกรรม" placeholder="ค้นหานิคมอุตสาหกรรม" />
              )}
              sx={{ gridColumn: { xs: '1 / -1', sm: 'span 2' } }}
            />
          ) : null}

          <FormControl size="small" fullWidth sx={{ gridColumn: { xs: '1 / -1', sm: '1' } }}>
            <InputLabel id="advanced-region-label">ภาค</InputLabel>
            <Select
              labelId="advanced-region-label"
              value={regionFilter}
              label="ภาค"
              onChange={(event) => onRegionFilterChange(event.target.value)}
            >
              {regionOptions.map((option) => (
                <MenuItem key={option.value} value={option.value}>
                  {option.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <FormControl size="small" fullWidth>
            <InputLabel id="advanced-province-label">จังหวัด</InputLabel>
            <Select
              labelId="advanced-province-label"
              value={provinceFilter}
              label="จังหวัด"
              onChange={(event) => onProvinceFilterChange(event.target.value)}
            >
              {provinceOptions.map((option) => (
                <MenuItem key={option.value} value={option.value}>
                  {option.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <FormControl size="small" fullWidth>
            <InputLabel id="advanced-district-label">เขต/อำเภอ</InputLabel>
            <Select
              labelId="advanced-district-label"
              value={districtFilter}
              label="เขต/อำเภอ"
              onChange={(event) => onDistrictFilterChange(event.target.value)}
            >
              {districtOptions.map((option) => (
                <MenuItem key={option.value} value={option.value}>
                  {option.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <FormControl size="small" fullWidth sx={{ gridColumn: { xs: '1 / -1', sm: '1' } }}>
            <InputLabel id="advanced-latest-result-label">มีผลการตรวจวัดชั่วโมงล่าสุด</InputLabel>
            <Select
              labelId="advanced-latest-result-label"
              value={latestInspectionResultFilter}
              label="มีผลการตรวจวัดชั่วโมงล่าสุด"
              onChange={(event) => onLatestInspectionResultFilterChange(event.target.value)}
            >
              <MenuItem value="all">ทั้งหมด</MenuItem>
              <MenuItem value="has-result">มีผลการตรวจวัด</MenuItem>
              <MenuItem value="no-result">ไม่มีผลการตรวจวัด</MenuItem>
            </Select>
          </FormControl>

          <FormControl size="small" fullWidth>
            <InputLabel id="advanced-monitoring-label">การเฝ้าระวัง</InputLabel>
            <Select
              labelId="advanced-monitoring-label"
              value={monitoringFilter}
              label="การเฝ้าระวัง"
              onChange={(event) => onMonitoringFilterChange(event.target.value)}
            >
              <MenuItem value="all">ทั้งหมด</MenuItem>
              <MenuItem value="normal">ปกติ</MenuItem>
              <MenuItem value="watch">เฝ้าระวัง</MenuItem>
              <MenuItem value="exceeded">เกินมาตรฐาน</MenuItem>
            </Select>
          </FormControl>
        </Box>
      </DialogContent>
      <DialogActions sx={{ px: 2, pb: 1.75, pt: 1, gap: 0.75 }}>
        <Button variant="outlined" color="inherit" size="small" onClick={onReset} disabled={searching} sx={{ minWidth: 78, height: 34 }}>
          ค่าเริ่มต้น
        </Button>
        <Button
          variant="contained"
          size="small"
          onClick={onSearch}
          disabled={searching}
          startIcon={searching ? <CircularProgress size={16} color="inherit" /> : null}
          sx={{ minWidth: 74, height: 34, fontWeight: 700 }}
        >
          {searching ? 'กำลังค้นหา' : 'ค้นหา'}
        </Button>
      </DialogActions>
    </Dialog>
  )
}

export default HomePage
