import type {
  PomsManagedStatusDTO,
  PomsDisplayStatus,
} from '../poms-factories/poms-status-management.types';
import type { ConnectionRequestEiaAssessment } from './connection-request-eia';
import type { MonitoringPointStatus } from '../monitoring-point-forms/monitoring-point-forms.types';
import type { MeasurementStatisticValueDTO } from '../parameter-values/parameter-values.types';

export const CONNECTION_REQUEST_STATUS = {
  PENDING_DESIGN_REVIEW: 'PENDING_DESIGN_REVIEW',
  WAITING_CONNECTION: 'WAITING_CONNECTION',
  WAITING_FACTORY_REVISION: 'WAITING_FACTORY_REVISION',
  REVISED_PENDING_DESIGN_REVIEW: 'REVISED_PENDING_DESIGN_REVIEW',
  CONNECTION_CONFIRMED: 'CONNECTION_CONFIRMED',
  CONNECTED: 'CONNECTED',
  CANCELED: 'CANCELED',
  REJECTED: 'REJECTED',
} as const;

export type ConnectionRequestStatus =
  (typeof CONNECTION_REQUEST_STATUS)[keyof typeof CONNECTION_REQUEST_STATUS];

export const CANCELLABLE_CONNECTION_REQUEST_STATUSES: readonly ConnectionRequestStatus[] = [
  CONNECTION_REQUEST_STATUS.PENDING_DESIGN_REVIEW,
  CONNECTION_REQUEST_STATUS.WAITING_FACTORY_REVISION,
  CONNECTION_REQUEST_STATUS.REVISED_PENDING_DESIGN_REVIEW,
  CONNECTION_REQUEST_STATUS.WAITING_CONNECTION,
  CONNECTION_REQUEST_STATUS.CONNECTION_CONFIRMED,
];

export const CONNECTION_REQUEST_TYPE = {
  NEW_CONNECTION: 'NEW_CONNECTION',
  ADD_MEASUREMENT_POINT: 'ADD_MEASUREMENT_POINT',
  ADD_PARAMETER: 'ADD_PARAMETER',
} as const;

export type ConnectionRequestType =
  (typeof CONNECTION_REQUEST_TYPE)[keyof typeof CONNECTION_REQUEST_TYPE];

export const CONNECTION_REQUEST_SUBMISSION_SOURCE = {
  OPERATOR_FORM: 'OPERATOR_FORM',
  OFFICER_DIRECT_API: 'OFFICER_DIRECT_API',
} as const;

export type ConnectionRequestSubmissionSource =
  (typeof CONNECTION_REQUEST_SUBMISSION_SOURCE)[keyof typeof CONNECTION_REQUEST_SUBMISSION_SOURCE];

export const CONNECTION_REQUEST_TYPE_LABELS: Record<ConnectionRequestType, string> = {
  [CONNECTION_REQUEST_TYPE.NEW_CONNECTION]: 'ขอเชื่อมต่อใหม่',
  [CONNECTION_REQUEST_TYPE.ADD_MEASUREMENT_POINT]: 'เพิ่มจุดตรวจวัด',
  [CONNECTION_REQUEST_TYPE.ADD_PARAMETER]: 'เพิ่มพารามิเตอร์',
};

export const CONNECTION_REQUEST_STATUS_LABELS: Record<ConnectionRequestStatus, string> = {
  [CONNECTION_REQUEST_STATUS.PENDING_DESIGN_REVIEW]: 'รอพิจารณาแบบ',
  [CONNECTION_REQUEST_STATUS.WAITING_CONNECTION]: 'รอโรงงานตั้งค่าอุปกรณ์',
  [CONNECTION_REQUEST_STATUS.WAITING_FACTORY_REVISION]: 'รอโรงงานแก้ไข',
  [CONNECTION_REQUEST_STATUS.REVISED_PENDING_DESIGN_REVIEW]: 'แก้ไขแล้ว/รอพิจารณาแบบ',
  [CONNECTION_REQUEST_STATUS.CONNECTION_CONFIRMED]: 'รอเชื่อมต่อ',
  [CONNECTION_REQUEST_STATUS.CONNECTED]: 'เชื่อมต่อแล้ว',
  [CONNECTION_REQUEST_STATUS.CANCELED]: 'ยกเลิก',
  [CONNECTION_REQUEST_STATUS.REJECTED]: 'ไม่อนุมัติ',
};

export type ConnectionSystemType = 'CEMS' | 'WPMS';
export type MeasurementPointType = 'STACK' | 'WASTEWATER' | 'OTHER';

export const POINT_CODE_ASSIGNMENT_MODE = {
  AUTO: 'AUTO',
  MANUAL_LEGACY: 'MANUAL_LEGACY',
  OFFICER_DIRECT: 'OFFICER_DIRECT',
  LEGACY_IMPORTED: 'LEGACY_IMPORTED',
} as const;

export type PointCodeAssignmentMode =
  (typeof POINT_CODE_ASSIGNMENT_MODE)[keyof typeof POINT_CODE_ASSIGNMENT_MODE];

export type PointCodeAssignmentInput =
  | {
      measurementPointId: number;
      assignmentMode: typeof POINT_CODE_ASSIGNMENT_MODE.AUTO;
    }
  | {
      measurementPointId: number;
      assignmentMode: typeof POINT_CODE_ASSIGNMENT_MODE.MANUAL_LEGACY;
      pointCode: string;
      reason: string;
    };

export type MeasurementPointDetailsInput = Record<string, unknown>;

export const MAX_MEASUREMENT_POINT_PARAMETERS = 100;
export const MAX_MEASUREMENT_PARAMETER_NAME_LENGTH = 128;

export const CONNECTION_REQUEST_DOCUMENT_TITLE = {
  FACTORY_FRONT_PHOTO: 'ภาพถ่ายหน้าโรงงานหรือป้ายโรงงาน',
  FACTORY_LOGO: 'สัญลักษณ์ของโรงงานหรือโลโก้บริษัท',
  WPMS_OUTSIDE_FACTORY_DISCHARGE_POINT_PHOTO: 'ภาพถ่ายจุดระบายน้ำทิ้งออกนอกโรงงาน',
} as const;

export const MAX_WPMS_OUTSIDE_FACTORY_DISCHARGE_POINT_PHOTOS = 3;

export interface RequestDocumentImageInput {
  title: string;
  description?: string | null;
  link?: string | null;
  fileName?: string | null;
  fileUrl?: string | null;
  fileType?: string | null;
  fileSize?: number | null;
}

export interface MeasurementInstrumentParameterInput {
  parameter: string;
  technique?: string | null;
  range?: string | null;
  brand?: string | null;
  supplier?: string | null;
  eiaStandard?: string | null;
  standardCondition?: boolean | null;
  dryBasis?: boolean | null;
  oxygenOrExcessAir?: boolean | null;
  standardCriteria?: unknown;
  eiaCriteria?: unknown;
}

export interface MeasurementInstrumentsInput {
  converterBrand?: string | null;
  converterModel?: string | null;
  parameters: MeasurementInstrumentParameterInput[];
}

export interface ContactPersonInput {
  name: string;
  phone: string;
  email?: string | null;
  position?: string | null;
}

export interface MeasurementPointInput {
  pointName: string;
  pointCode?: string | null;
  pointType: MeasurementPointType;
  latitude?: number | null;
  longitude?: number | null;
  parameters?: string[];
  description?: string | null;
  monitoringPointStatus?: MonitoringPointStatus | null;
  details?: MeasurementPointDetailsInput | null;
  documentsAndImages?: RequestDocumentImageInput[];
  measurementInstruments?: MeasurementInstrumentsInput | null;
}

export interface CreateConnectionRequestInput {
  eligibleFactoryId?: number;
  requestType?: ConnectionRequestType;
  factoryId: string;
  factoryName: string;
  factoryRegistrationNo: string;
  industryMainOrder?: string | null;
  industryMainOrderLabel?: string | null;
  industrySubOrder?: string | null;
  businessActivity?: string | null;
  eia?: ConnectionRequestEiaAssessment | null;
  eiaOther?: string | null;
  hasEia?: boolean | null;
  projectName?: string | null;
  address?: string | null;
  regionCode?: string | null;
  regionName?: string | null;
  provinceCode?: string | null;
  provinceName?: string | null;
  districtCode?: string | null;
  districtName?: string | null;
  subdistrictCode?: string | null;
  subdistrictName?: string | null;
  industrialEstateCode?: string | null;
  industrialEstateName?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  systemType: ConnectionSystemType;
  contactName: string;
  contactPhone: string;
  contactEmail?: string | null;
  contactPersons?: ContactPersonInput[];
  notificationEmails?: string[];
  officerNotificationEmails?: string[];
  informationProviderName?: string | null;
  informationProviderPosition?: string | null;
  measurementPoints: MeasurementPointInput[];
  remarks?: string | null;
}

export type ResubmitConnectionRequestInput = CreateConnectionRequestInput & {
  expectedUpdatedAt?: string;
};

export interface AddMeasurementPointRequestInput extends CreateConnectionRequestInput {
  requestType: typeof CONNECTION_REQUEST_TYPE.ADD_MEASUREMENT_POINT;
  submissionAction?: 'REQUEST_FACTORY_REVISION' | 'CONNECT';
  revisionReason?: string | null;
  officerNote?: string | null;
}

export interface DirectConnectionRequestInput extends AddMeasurementPointRequestInput {
  status?:
    | typeof CONNECTION_REQUEST_STATUS.CONNECTED
    | typeof CONNECTION_REQUEST_STATUS.WAITING_FACTORY_REVISION;
  revisionReason?: string | null;
  officerNote?: string | null;
  measurementPoints: MeasurementPointInput[];
}

export interface AddParameterRequestInput extends CreateConnectionRequestInput {
  requestType: typeof CONNECTION_REQUEST_TYPE.ADD_PARAMETER;
}

export interface ListConnectionRequestsQuery {
  status?: ConnectionRequestStatus;
  requestType?: ConnectionRequestType;
  factoryId?: string;
  stationId?: string;
  regionName?: string;
  provinceName?: string;
  districtName?: string;
  subdistrictName?: string;
  industrialEstateName?: string;
  factoryMainTypeCode?: string;
}

export interface ListConnectedMeasurementPointsQuery {
  factoryId?: string;
  stationId?: string;
}

export interface ListOperatorFactoriesQuery {
  systemType?: ConnectionSystemType;
  favoriteOnly?: boolean;
  connectedOnly?: boolean;
}

export const POMS_MEMBERSHIP_STATUS = {
  IN_POMS: 'IN_POMS',
  NOT_IN_POMS: 'NOT_IN_POMS',
} as const;

export type PomsMembershipStatus =
  (typeof POMS_MEMBERSHIP_STATUS)[keyof typeof POMS_MEMBERSHIP_STATUS];

export interface ListOperatorFactoryOverviewQuery {
  systemType?: ConnectionSystemType;
  favoriteOnly?: boolean;
  pomsMembershipStatus?: PomsMembershipStatus;
}

export interface ListPublicFactoryMapPointsQuery {
  systemType?: ConnectionSystemType;
  registrationNo?: string;
}

export interface ReviewConnectionRequestInput {
  decision: 'APPROVE_DESIGN' | 'REQUEST_REVISION' | 'REJECT';
  revisionReason?: string | null;
  officerNote?: string | null;
  pointCodeAssignments?: PointCodeAssignmentInput[];
}

export interface ChangeConnectionRequestStatusInput {
  action: 'APPROVE_FORM' | 'REQUEST_REVISION' | 'RETURN_TO_WAITING_CONNECTION' | 'REJECT';
  revisionReason?: string | null;
  officerNote?: string | null;
  pointCodeAssignments?: PointCodeAssignmentInput[];
}

export interface CancelConnectionRequestInput {
  reason?: string | null;
}

export interface ConfirmConnectionInput {
  action?: 'SAVE' | 'CONFIRM';
  confirmedAt?: string;
  note?: string | null;
}

export interface VerifyConnectionInput {
  verifiedAt?: string;
  note?: string | null;
}

export interface MeasurementPointDTO
  extends Omit<MeasurementPointInput, 'parameters'>, Partial<PomsManagedStatusDTO> {
  id: number;
  parameters: string[];
  pointCodeAssignmentMode?: PointCodeAssignmentMode | null;
}

export interface ConnectionRequestFormDTO extends Omit<
  CreateConnectionRequestInput,
  'eligibleFactoryId' | 'requestType'
> {
  requestType: ConnectionRequestType;
  expectedUpdatedAt?: string;
}

export const PREVIOUS_REQUEST_GENERAL_FIELDS = [
  'factoryId',
  'factoryName',
  'factoryRegistrationNo',
  'industryMainOrder',
  'industryMainOrderLabel',
  'industrySubOrder',
  'businessActivity',
  'eia',
  'eiaOther',
  'hasEia',
  'projectName',
  'address',
  'regionCode',
  'regionName',
  'provinceCode',
  'provinceName',
  'districtCode',
  'districtName',
  'subdistrictCode',
  'subdistrictName',
  'industrialEstateCode',
  'industrialEstateName',
  'latitude',
  'longitude',
] as const satisfies readonly (keyof ConnectionRequestDTO)[];

export type PreviousRequestFormData = Pick<
  ConnectionRequestDTO,
  | (typeof PREVIOUS_REQUEST_GENERAL_FIELDS)[number]
  | 'contactName'
  | 'contactPhone'
  | 'contactEmail'
  | 'contactPersons'
  | 'notificationEmails'
> & {
  factoryFrontPhotos: RequestDocumentImageInput[];
  factoryLogo: RequestDocumentImageInput | null;
};

export type PreviousConnectionRequestDTO =
  | {
      hasPreviousRequest: true;
      sourceRequestId: number;
      formData: PreviousRequestFormData;
      message: string;
    }
  | {
      hasPreviousRequest: false;
      sourceRequestId: null;
      formData: null;
      message: string;
    };

export interface StatusHistoryDTO {
  id: number;
  status: ConnectionRequestStatus;
  statusLabel: string;
  note: string | null;
  changedById: number;
  changedBy: string;
  changedAt: string;
  endedAt: string | null;
  durationDays: number | null;
  durationText: string | null;
  isTerminal: boolean;
}

export interface StatusDurationSummaryDTO {
  startedAt: string | null;
  startDate: string | null;
  startStatus: ConnectionRequestStatus | null;
  startStatusLabel: string | null;
  endedAt: string | null;
  endDate: string | null;
  endStatus: ConnectionRequestStatus | null;
  endStatusLabel: string | null;
  isTerminal: boolean;
  terminalStatuses: ConnectionRequestStatus[];
  totalDurationDays: number | null;
  totalDurationText: string | null;
}

export interface ConnectionRequestDTO {
  id: number;
  eligibleFactoryId?: number | null;
  requestNo: string;
  submissionSource: ConnectionRequestSubmissionSource;
  requestType: ConnectionRequestType;
  requestTypeLabel: string;
  factoryId: string;
  factoryName: string;
  factoryRegistrationNo: string;
  industryMainOrder: string | null;
  industryMainOrderLabel: string | null;
  industrySubOrder: string | null;
  businessActivity: string | null;
  eia: ConnectionRequestEiaAssessment | null;
  eiaOther: string | null;
  hasEia: boolean | null;
  projectName: string | null;
  address: string | null;
  regionCode: string | null;
  regionName: string | null;
  provinceCode: string | null;
  provinceName: string | null;
  districtCode: string | null;
  districtName: string | null;
  subdistrictCode: string | null;
  subdistrictName: string | null;
  industrialEstateCode: string | null;
  industrialEstateName: string | null;
  latitude: number | null;
  longitude: number | null;
  systemType: ConnectionSystemType;
  status: ConnectionRequestStatus;
  statusLabel: string;
  contactName: string;
  contactPhone: string;
  contactEmail: string | null;
  contactPersons: ContactPersonInput[];
  notificationEmails: string[];
  officerNotificationEmails: string[];
  informationProviderName: string | null;
  informationProviderPosition: string | null;
  remarks: string | null;
  revisionReason: string | null;
  officerNote: string | null;
  connectionDueAt: string | null;
  confirmedAt: string | null;
  verifiedAt: string | null;
  measurementPoints: MeasurementPointDTO[];
  statusHistory: StatusHistoryDTO[];
  statusDurationSummary: StatusDurationSummaryDTO;
  createdBy: number;
  createdAt: string;
  updatedAt: string;
}

export interface PaginatedConnectionRequestsDTO {
  data: ConnectionRequestDTO[];
  meta: {
    total: number;
  };
}

export interface FactorySummaryDTO {
  id: number | null;
  eligibleFactoryId?: number | null;
  factoryId: string;
  factoryName: string;
  newRegistrationNo: string;
  oldRegistrationNo: string | null;
  industryType: string | null;
  industryMainOrder: string | null;
  industryMainOrderLabel?: string | null;
  industrySubOrder: string | null;
  businessActivity: string | null;
  eia: ConnectionRequestEiaAssessment | null;
  hasEia?: boolean | null;
  eiaOther?: string | null;
  projectName: string | null;
  address: string | null;
  latitude: string | null;
  longitude: string | null;
  regionCode?: string | null;
  regionName?: string | null;
  provinceCode?: string | null;
  provinceName?: string | null;
  province: string | null;
  districtCode?: string | null;
  districtName?: string | null;
  industrialAreaType?: 'INDUSTRIAL_ESTATE' | 'OUTSIDE_INDUSTRIAL_ESTATE';
  industrialAreaTypeLabel?: 'ในนิคมอุตสาหกรรม' | 'นอกนิคมอุตสาหกรรม';
  industrialEstateCode?: string | null;
  industrialEstateName?: string | null;
  isEligible?: boolean;
  eligibilityStatus?: 'เข้าข่าย' | 'ไม่เข้าข่าย';
  isActive?: boolean;
}

export interface FactoryGeneralDTO extends FactorySummaryDTO {
  eligibleFactoryId: number | null;
  juristicId: string | null;
  juristicName: string | null;
  industrialEstateName: string | null;
  systemId: number | null;
  systemDetail: string | null;
  verifyStatus: number | null;
  authorizeStart: string | null;
  authorizeEnd: string | null;
  operationStatus: string | null;
  capitalAmount: number | null;
  machineryHorsepower: number | null;
  productionCapacity: string | null;
  wastewaterDischargeInfo: string | null;
  boilerCount: number | null;
  boilerSizeEach: string | null;
  fuelUsed: string | null;
  hasEia: boolean | null;
  formDefaults: {
    factoryId: string;
    factoryName: string;
    factoryRegistrationNo: string;
  };
}

export interface ConnectionRequestTableRowDTO {
  id: number;
  factoryId: string;
  factoryName: string;
  industryType: string | null;
  province: string | null;
  type: ConnectionSystemType;
  requestNo: string;
  submittedAt: string;
  submittedDate: string;
  monitoringPointCode: string | null;
  monitoringPointName: string | null;
  codeIssuedAt: string | null;
  codeIssuedDate: string | null;
  connectionDueAt: string | null;
  waitingConnectionDaysRemaining: number | null;
  waitingConnectionText: string | null;
  form: string;
  status: string;
  statusCode: ConnectionRequestStatus;
  requestType: ConnectionRequestType;
}

export interface OperatorFactoryEligibilityRequestDTO {
  id: number;
  status: 'PENDING_REVIEW';
  statusLabel: 'รอพิจารณา';
  submittedAt: string;
}

export interface OperatorFactoryTableRowDTO {
  id: number | null;
  factoryId: string;
  factoryName: string;
  newRegistrationNo: string | null;
  oldRegistrationNo: string | null;
  industryType: string | null;
  industryMainOrder: string | null;
  industrySubOrder: string | null;
  businessActivity: string | null;
  eia: ConnectionRequestEiaAssessment | null;
  projectName: string | null;
  address: string | null;
  latitude: string | null;
  longitude: string | null;
  province: string | null;
  officerNotificationEmails: string[];
  isEligible: boolean;
  eligibilityStatus: 'เข้าข่าย' | 'ไม่เข้าข่าย';
  monitoringPointCount: number;
  requestStatusCode: ConnectionRequestStatus | null;
  eligibilityRequest: OperatorFactoryEligibilityRequestDTO | null;
  canRequestEligibility: boolean;
  status: 'แสดง' | 'ซ่อน' | 'ยกเลิกการเชื่อมต่อ';
}

export interface ConnectionRequestFactoryTableRowDTO extends OperatorFactoryTableRowDTO {
  industrialEstateName: string | null;
}

export interface OperatorFactoryListRowDTO extends Omit<ConnectionRequestFactoryTableRowDTO, 'id'> {
  id: number | string;
}

export interface OperatorFactoryDashboardRowDTO {
  id: number | null;
  eligibleFactoryId: number | null;
  factoryId: string;
  factoryName: string;
  newRegistrationNo: string | null;
  oldRegistrationNo: string | null;
  factoryLogoUrl: string | null;
  industryMainOrder: string | null;
  industryMainOrderLabel: string | null;
  industrySubOrder: string | null;
  eia: ConnectionRequestEiaAssessment | null;
  hasEia: boolean | null;
  regionCode: string | null;
  regionName: string | null;
  provinceCode: string | null;
  provinceName: string | null;
  province: string | null;
  address: string | null;
  latitude: string | null;
  longitude: string | null;
  districtCode: string | null;
  districtName: string | null;
  industrialAreaType: 'INDUSTRIAL_ESTATE' | 'OUTSIDE_INDUSTRIAL_ESTATE' | null;
  industrialAreaTypeLabel: 'ในนิคมอุตสาหกรรม' | 'นอกนิคมอุตสาหกรรม' | null;
  industrialEstateCode: string | null;
  industrialEstateName: string | null;
  isEligible: boolean;
  eligibilityStatus: 'เข้าข่าย' | 'ไม่เข้าข่าย';
  isFavorite: boolean;
  hasLatestHourlyMeasurement: boolean;
  monitoringPointCountBySystem: OperatorFactorySystemPointCountDTO[];
  status: PomsDisplayStatus;
  measurementPoints: OperatorFactoryMeasurementPointDTO[];
}

export interface OperatorFactoryOverviewRowDTO extends OperatorFactoryDashboardRowDTO {
  pomsMembershipStatus: PomsMembershipStatus;
  pomsMembershipStatusLabel: 'อยู่ในระบบ POMS' | 'ยังไม่อยู่ในระบบ POMS';
}

export interface OperatorFactoryOverviewResultDTO {
  data: OperatorFactoryOverviewRowDTO[];
  meta: {
    total: number;
    summary: {
      all: number;
      inPoms: number;
      connectionInProgress: number;
      notConnected: number;
    };
  };
}

export interface OperatorFactorySystemPointCountDTO {
  systemType: ConnectionSystemType;
  count: number;
}

export interface OperatorFactoryMeasurementPointDTO extends Partial<PomsManagedStatusDTO> {
  stationId: string | null;
  pointName: string;
  pointCode: string | null;
  systemType: ConnectionSystemType;
  parameters: string[];
  monitoringPointStatus?: MonitoringPointStatus | null;
  parameterStandards: OperatorFactoryParameterStandardDTO[];
  data: Record<string, unknown>[];
  latestMeasurement?: {
    date: string | null;
    time: string | null;
    freshness: 'current' | 'stale' | 'noData';
    values: Record<string, MeasurementStatisticValueDTO>;
  };
}

export interface OperatorFactoryParameterStandardDTO {
  parameter: string;
  standardCriteria: OperatorFactoryMeasurementCriteriaDTO | null;
  eiaCriteria: OperatorFactoryMeasurementCriteriaDTO | null;
}

export interface OperatorFactoryMeasurementCriteriaDTO {
  enabled: boolean;
  standardValue: string | number | null;
  rows: OperatorFactoryMeasurementCriteriaRowDTO[];
}

export interface OperatorFactoryMeasurementCriteriaRowDTO {
  level: 'normal' | 'warning' | 'critical';
  min: number | null;
  max: number | null;
}

export type PublicFactoryMapPointDTO = Omit<OperatorFactoryDashboardRowDTO, 'isFavorite'>;

/** Internal home projection; management menus retain the complete connected point. */
export interface HomeMeasurementPointVisibility {
  factoryVisible: boolean;
  pointVisible: boolean;
  fullyExempt: boolean;
  parameters: string[];
  measurementInstruments: MeasurementInstrumentsInput | null;
}

export const HOME_POINT_GENERATION = Symbol('homePointGeneration');

export interface CurrentFactoryMeasurementPointDTO extends Omit<
  OperatorFactoryMeasurementPointDTO,
  'parameterStandards'
> {
  factoryStatus?: PomsDisplayStatus;
  homeVisibility?: HomeMeasurementPointVisibility;
  connectedPointId?: number;
  [HOME_POINT_GENERATION]?: string;
  sourceMeasurementPointId?: number;
  sourceRequestId?: number;
  pointType?: MeasurementPointInput['pointType'];
  details?: MeasurementPointDetailsInput | null;
  factoryId: string;
  eligibleFactoryId?: number | null;
  factoryFrontPhotos?: RequestDocumentImageInput[];
  factoryLogo?: RequestDocumentImageInput | null;
  documentsAndImages?: RequestDocumentImageInput[];
  measurementInstruments?: MeasurementInstrumentsInput | null;
}

export interface FactoryFavoriteDTO {
  factoryId: string;
  isFavorite: boolean;
}

export interface DeviceConfigFormStatusManagementDTO {
  selectedParameters: string[];
  startAt: string | null;
  endAt: string | null;
  status: string;
  schedules: Array<{
    selectedParameters: string[];
    startAt: string | null;
    endAt: string | null;
    status: string;
  }>;
}

export interface DeviceConfigPayloadDTO {
  stationId: string;
  device: Array<{
    deviceCode: string;
    protocol: string;
    settings: Record<string, unknown>;
  }>;
  channels: Array<{
    deviceCode: string;
    addressId: number | null;
    dataType: string;
    testMode: boolean;
    valueRange?: { min: number | null; max: number | null } | null;
    alertLow?: number | null;
    alertHigh?: number | null;
    valueFormat?: string | null;
    offset: number | null;
    oxygenCorrection7Percent: boolean;
    encoding?: string | null;
    status?: string | null;
  }>;
  statusManagement: DeviceConfigFormStatusManagementDTO;
}

export type DeviceConfigPayloadResponseDTO = DeviceConfigPayloadDTO | DeviceConfigPayloadDTO[];

export interface ConnectionRequestDetailDTO extends ConnectionRequestDTO {
  factory: FactorySummaryDTO | null;
  deviceConfigs: DeviceConfigPayloadDTO[];
}

export interface ConnectedMeasurementPointDetailDTO {
  id: number;
  requestId: number;
  requestNo: string;
  factory: FactorySummaryDTO | null;
  type: ConnectionSystemType;
  status: string;
  statusCode: ConnectionRequestStatus;
  connectedAt: string | null;
  point: MeasurementPointDTO;
  deviceConfigs: DeviceConfigPayloadDTO[];
}

export interface ConnectedMeasurementPointParameterInstrumentDetailDTO {
  parameter: string;
  cemsModel: string | null;
}

export interface ConnectedMeasurementPointModalDetailDTO {
  connectedPointId: number | null;
  pointCode: string | null;
  pointName: string;
  pointType: ConnectionSystemType;
  parameterDetails: string[];
  parameterInstrumentDetails: ConnectedMeasurementPointParameterInstrumentDetailDTO[];
  primaryFuel: string | null;
  secondaryFuel: string | null;
  productionStack: string | null;
  combustionSystem: 'ระบบปิด' | 'ระบบเปิด' | null;
  productionCapacity: string | null;
  productionCapacityUnit: string | null;
  cemsModel: string | null;
  instruments?: string[];
  measurementTimes?: string[];
  wastewaterSource?: string | null;
  receivingSource?: string | null;
  treatmentSystemType?: string | null;
  dischargePoint?: string | null;
  averageDischarge?: number | string | null;
  minimumDischarge?: number | string | null;
  maximumDischarge?: number | string | null;
}

export interface DeviceConfigFormConnectionDTO {
  id: number;
  configId: number;
  type:
    | 'POMS Box'
    | 'Modbus RTU'
    | 'DCON'
    | 'Serial ASCII'
    | 'Modbus TCP'
    | 'Microsoft SQL'
    | 'MySQL';
  protocol: string;
  deviceCode: string;
  values: Record<string, string>;
}

export interface DeviceConfigFormParameterMappingDTO {
  configId: number | null;
  deviceCode: string;
  addressId: string;
  parameter: string;
  testMode: boolean;
  min: string;
  max: string;
  alertLow: string;
  alertHigh: string;
  valueFormat: string;
  scaleMin: string;
  scaleMax: string;
  gain: string;
  offset: string;
  oxygenCorrection7Percent: boolean;
  encodingData: string;
  status: string;
}

export interface DeviceConfigFormDetailDTO {
  requestId: number;
  requestNo: string;
  stationId: string;
  monitoringPoint: MeasurementPointDTO | null;
  parameterOptions: string[];
  deviceCodeOptions: string[];
  connectionForms: DeviceConfigFormConnectionDTO[];
  statusManagement: DeviceConfigFormStatusManagementDTO;
  parameterMappings: DeviceConfigFormParameterMappingDTO[];
  testResults: unknown[];
  rawConfigs: DeviceConfigPayloadDTO;
}

export interface AddParameterFormDetailDTO {
  requestType: typeof CONNECTION_REQUEST_TYPE.ADD_PARAMETER;
  sourceRequestId: number;
  sourceRequestNo: string;
  stationId: string;
  formDefaults: AddParameterRequestInput & {
    newRegistrationNo: string;
    oldRegistrationNo: string | null;
  };
}

export interface PaginatedTableRowsDTO<T> {
  data: T[];
  meta: {
    total: number;
  };
}
