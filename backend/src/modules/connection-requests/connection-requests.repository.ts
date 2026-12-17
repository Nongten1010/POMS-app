import { randomUUID } from 'node:crypto';
import { connectedPointVisibility } from '../poms-factories/connected-point-visibility';
import { readPomsManagedStatuses } from '../poms-factories/poms-status-management.state';
import {
  approvedParameterLabel,
  preserveEligibleParameters,
} from '../poms-factories/poms-measurement-point-parameters';
import type { StoredFactoryStatus } from '../poms-factories/poms-status-management.types';
import type { Knex } from 'knex';
import {
  retireAlertParameterActivations,
  syncAlertParameterActivations,
} from '../alert-emails/alert-parameter-activations.repository';
import { normalizeAlertActivationStationIdentity } from '../alert-emails/alert-parameter-activations';
import { db } from '../../config/database';
import { loadInBatches, sqlBatches } from '../../shared/utils/sql-batches';
import { reclaimCanceledPointCode } from './reclaim-canceled-point-code';
import { retireRequestDeviceConfigs } from '../device-connections/retire-request-device-configs';
import { clearNewConnectionMeasurements } from './connection-measurement-cleanup';
import { clearAddedParameterMeasurements } from './added-parameter-measurement-cleanup';
import { env } from '../../config/env';
import {
  factoryProfileReadTable,
  isCanonicalFactoryProfilesEnabled,
} from '../factory-profiles/factory-profile-mode';
import { factorySourceDb } from '../../config/factory-source-database';
import {
  lockFactoryProfileInTransaction,
  updateFactoryProfileInTransaction,
  type FactoryProfileValues,
  type FactoryProfilePatch,
} from '../factory-profiles/factory-profiles.repository';
import type { PermissionScopeDetails } from '../auth/permissions';
import type { RegionalAccessDTO } from '../auth/regional-access';
import { resolveAssignedRegions } from '../auth/regional-access';
import {
  applyAssignedFactoryAccessFilter,
  factoryAccessReadTable,
} from '../../shared/utils/factory-access-query';
import { applyFactoryType88Filter } from '../../shared/utils/factory-type-scope';
import { buddhistCalendarYear } from '../../shared/utils/monitoring-point-code';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../shared/errors/AppError';
import { withProvinceInFactoryAddress } from '../eligible-factories/factory-address';
import { normalizeFactoryAreaNamesForWrite } from '../eligible-factories/factory-area-names';
import { removeUnconnectedRequestPoints } from './connection-request-point-cleanup';
import {
  deriveHasEiaFromAssessment,
  resolveStoredConnectionRequestEia,
} from './connection-request-eia';
import {
  buildConnectedFactoryProfilePatch,
  buildEligibleFactoryProfilePatch,
  type FactoryProfileSyncSource,
} from './connected-factory-profile';
import {
  HOME_POINT_GENERATION,
  CANCELLABLE_CONNECTION_REQUEST_STATUSES,
  CONNECTION_REQUEST_STATUS,
  CONNECTION_REQUEST_SUBMISSION_SOURCE,
  CONNECTION_REQUEST_TYPE,
  CONNECTION_REQUEST_TYPE_LABELS,
  CONNECTION_REQUEST_STATUS_LABELS,
  POINT_CODE_ASSIGNMENT_MODE,
  type ContactPersonInput,
  type ConnectionRequestDTO,
  type ConnectionRequestStatus,
  type ConnectionRequestType,
  type CreateConnectionRequestInput,
  type CurrentFactoryMeasurementPointDTO,
  type DirectConnectionRequestInput,
  type FactoryFavoriteDTO,
  type FactoryGeneralDTO,
  type FactorySummaryDTO,
  type HomeMeasurementPointVisibility,
  type MeasurementInstrumentsInput,
  type MeasurementPointDetailsInput,
  type ListConnectionRequestsQuery,
  type MeasurementPointDTO,
  type MeasurementPointInput,
  type OperatorFactoryEligibilityRequestDTO,
  type PointCodeAssignmentInput,
  type PointCodeAssignmentMode,
  type RequestDocumentImageInput,
  type StatusDurationSummaryDTO,
  type StatusHistoryDTO,
} from './connection-requests.types';

const FACTORY_TYPE_CODE_LENGTH = 5;
const POINT_CODE_INITIAL_SEQUENCE = 2000;
const POINT_CODE_MAX_SEQUENCE = 9999;
const RESUBMITTED_FORM_HISTORY_NOTE = 'โรงงานแก้ไขข้อมูลและส่งแบบฟอร์มอีกครั้ง';

interface ConnectionRequestRow {
  source_factory_profile_revision?: number | string | null;
  id: number | string;
  eligible_factory_id: number | string | null;
  request_no: string;
  submission_source: 'OPERATOR_FORM' | 'OFFICER_DIRECT_API' | null;
  request_type: ConnectionRequestType;
  factory_id: string;
  factory_name: string;
  factory_registration_no: string;
  industry_main_order: string | null;
  industry_sub_order: string | null;
  business_activity: string | null;
  eia_assessment: string | null;
  eia_other: string | null;
  has_eia: boolean | number | null;
  project_name: string | null;
  address: string | null;
  latitude: number | string | null;
  longitude: number | string | null;
  system_type: 'CEMS' | 'WPMS';
  status: ConnectionRequestStatus;
  contact_name: string;
  contact_phone: string;
  contact_email: string | null;
  contact_persons_json: string | null;
  notification_emails_json: string | null;
  officer_notification_emails_json: string | null;
  information_provider_name: string | null;
  information_provider_position: string | null;
  remarks: string | null;
  revision_reason: string | null;
  officer_note: string | null;
  connection_due_at: Date | string | null;
  confirmed_at: Date | string | null;
  verified_at: Date | string | null;
  created_by: number | string;
  updated_by?: number | string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

interface RequestFactorySnapshotRow {
  request_id: number | string;
  region_code: string | null;
  region_name: string | null;
  province_code: string | null;
  province_name: string | null;
  district_code: string | null;
  district_name: string | null;
  subdistrict_code: string | null;
  subdistrict_name: string | null;
  industrial_estate_code: string | null;
  industrial_estate_name: string | null;
  factory_main_type_code: string | null;
  factory_main_type_label: string | null;
}

interface MeasurementPointRow {
  id: number | string;
  request_id: number | string;
  point_name: string;
  point_code: string | null;
  point_type: 'STACK' | 'WASTEWATER' | 'OTHER';
  latitude: number | string | null;
  longitude: number | string | null;
  parameters_json: string;
  description: string | null;
  monitoring_point_status: MeasurementPointInput['monitoringPointStatus'];
  details_json: string | null;
  documents_json: string | null;
  instruments_json: string | null;
  point_code_assignment_mode?: PointCodeAssignmentMode | null;
  point_code_assignment_reason?: string | null;
  point_code_assigned_by?: number | string | null;
  point_code_assigned_at?: Date | string | null;
}

interface ConnectedMeasurementPointRow {
  id: number | string;
  parameters_json: string;
  instruments_json: string | null;
}

interface AlertActivationConnectedPointRow extends ConnectedMeasurementPointRow {
  factory_id: string;
  eligible_factory_id: number | string | null;
  system_type: string;
  point_code: string | null;
  point_name: string;
}

interface AddParameterPointOwnerRow extends AlertActivationConnectedPointRow {
  eligible_factory_id: number | string | null;
  system_type: 'CEMS' | 'WPMS';
  point_code: string;
  details_json: string | null;
}

interface AddParameterPointOwnerInput {
  requestType?: ConnectionRequestType;
  eligibleFactoryId?: number | null;
  systemType: 'CEMS' | 'WPMS';
  measurementPoints: Array<{ pointCode?: string | null }>;
}

interface ConnectedFactoryProfileRow {
  factory_name?: string;
  factory_address?: string | null;
  factory_latitude: number | string | null;
  factory_longitude: number | string | null;
  factory_eia_assessment: string | null;
  factory_eia_other: string | null;
  factory_has_eia: boolean | number | null;
  factory_project_name: string | null;
  factory_front_photos_json: string | null;
  factory_logo_json: string | null;
}

interface CurrentFactoryMeasurementPointRow {
  management_state_json?: string | null;
  factory_is_active?: boolean | number | null;
  id: number | string;
  source_request_id: number | string;
  point_type: MeasurementPointInput['pointType'];
  details_json: string | null;
  source_measurement_point_id: number | string;
  factory_id: string;
  eligible_factory_id: number | string | null;
  point_name: string;
  point_code: string | null;
  system_type: 'CEMS' | 'WPMS';
  parameters_json: string;
  monitoring_point_status: MeasurementPointInput['monitoringPointStatus'];
  instruments_json: string | null;
  factory_front_photos_json: string | null;
  factory_logo_json: string | null;
  documents_json: string | null;
  point_generation?: string;
}

interface CurrentPomsFactoryNameRow {
  id: number | string;
  factory_id: string;
  eligible_factory_id: number | string | null;
  factory_name: string;
  updated_at: Date | string;
}

interface StatusHistoryRow {
  id: number | string;
  request_id: number | string;
  status: ConnectionRequestStatus;
  note: string | null;
  changed_by: number | string;
  changed_by_username: string | null;
  changed_by_prename_th: string | null;
  changed_by_first_name: string | null;
  changed_by_last_name: string | null;
  changed_at: Date | string;
}

interface ListAccess {
  actorUserId: number;
  scope: AccessScope;
  regionalAccess?: RegionalAccessDTO | null;
  useAssignedFactoryAccess?: boolean;
  includeRequestOwnerAccess?: boolean;
}

interface FactoryRow {
  id: number | string | null;
  fid: string;
  code: string;
  name: string;
  system_detail: string | null;
  province_id: string | null;
  province_region: string | null;
  province_name: string | null;
  industrial_estate_code: string | null;
  industrial_estate_name: string | null;
  is_active: boolean | number | null;
  factory_registration_no_old: string | null;
  source_factory_id?: string | null;
  source_system?: string | null;
  factory_registration_no_new?: string | null;
  factory_type_sequence: string | null;
  address: string | null;
  latitude: number | string | null;
  longitude: number | string | null;
  business_activity: string | null;
  eia_assessment: string | null;
  eia_other: string | null;
  has_eia: boolean | number | null;
  project_name: string | null;
  eligible_factory_id: number | string | null;
}

interface FactoryMainTypeLabelRow {
  CLASS: string | null;
  DISP_CLASS: string | null;
  DESCRIPT: string | null;
  FULL_DESCRIPTION: string | null;
}

interface FactoryGeneralRow {
  eia_assessment?: string | null;
  eia_other?: string | null;
  project_name?: string | null;
  id: number | string | null;
  fid: string;
  code: string;
  name: string;
  system_id: number | string | null;
  system_detail: string | null;
  verify_status: number | string | null;
  authorize_start: Date | string | null;
  authorize_end: Date | string | null;
  province_name: string | null;
  province_id: string | null;
  province_region: string | null;
  industrial_estate_code: string | null;
  industrial_estate_name: string | null;
  juristic_id: string | null;
  juristic_name: string | null;
  source_factory_id: string | null;
  source_system?: string | null;
  factory_registration_no_new?: string | null;
  factory_registration_no_old: string | null;
  factory_type_sequence: string | null;
  address: string | null;
  latitude: number | string | null;
  longitude: number | string | null;
  business_activity: string | null;
  operation_status: string | null;
  capital_amount: number | string | null;
  machinery_horsepower: number | string | null;
  production_capacity: string | null;
  wastewater_discharge_info: string | null;
  boiler_count: number | string | null;
  boiler_size_each: string | null;
  fuel_used: string | null;
  has_eia: boolean | number | null;
  eligible_factory_id: number | string | null;
}

interface FactorySnapshotSourceRow {
  province_id: string | null;
  province_name: string | null;
  province_region: string | null;
  industrial_estate_code: string | null;
  industrial_estate_name: string | null;
}

interface FactoryAccess {
  actorUserId: number;
  scope: AccessScope;
  regionalAccess?: RegionalAccessDTO | null;
  connectedPomsOnly?: boolean;
  homeDashboard?: boolean;
}

type AccessScope = string | null | undefined | PermissionScopeDetails;

interface StatusUpdate {
  revisionReason?: string | null;
  officerNote?: string | null;
  connectionDueAt?: string | null;
  confirmedAt?: string | null;
  verifiedAt?: string | null;
}

interface StatusUpdateOptions {
  approvalAccess?: Pick<ListAccess, 'scope' | 'regionalAccess'>;
  issueWaitingConnectionSideEffects?: boolean;
  activateFullyExemptedPoints?: boolean;
  pointCodeAssignments?: PointCodeAssignmentInput[];
}

interface CreateRequestOptions {
  revisionReason?: string | null;
  officerNote?: string | null;
  historyNote?: string;
}

interface CreateRequestOptions {
  revisionReason?: string | null;
  officerNote?: string | null;
  historyNote?: string;
}

interface PointCodeSequenceRow {
  system_type: 'CEMS' | 'WPMS';
  prefix: 'S' | 'P';
  last_sequence: number | string;
}

interface PointCodeRegistryRow {
  point_code: string;
  normalized_point_code: string;
  numeric_sequence: number | string | null;
}

interface FactoryFavoriteRow {
  id: number | string;
  factory_id: string;
  deleted_at: Date | string | null;
}

interface OpenEligibleFactoryAddRequestRow {
  id: number | string;
  factory_master_id: number | string;
  submitted_at: Date | string;
}

interface ProvinceRegionRow {
  name_th: string;
  region: string | null;
}

interface OfficerNotificationEmailRecipientRow {
  recipient_type: 'PROVINCE' | 'INDUSTRIAL_ESTATE';
  province_name: string | null;
  emails_json: string;
}

interface OfficerNotificationEmailLookupInput {
  factoryId: string;
  provinceName: string | null | undefined;
  industrialAreaType?: 'INDUSTRIAL_ESTATE' | 'OUTSIDE_INDUSTRIAL_ESTATE';
}

interface EligibleFactoryReferenceRow {
  id: number | string;
  source_factory_id: string | null;
  source_system?: string | null;
  factory_registration_no_new: string;
  factory_registration_no_old: string | null;
}

interface DirectConnectionFactoryRow {
  eligible_factory_id: number | string;
  factory_registration_no_new: string;
  factory_registration_no_old?: string | null;
  source_factory_id?: string | null;
  source_system?: string | null;
  factory_name: string;
}

interface EligibleFactoryProfileRow {
  id: number | string;
  latitude: number | string | null;
  longitude: number | string | null;
  eia_assessment: string | null;
  eia_other: string | null;
  has_eia: boolean | number | null;
  project_name: string | null;
}

const TEMPORARY_FACTORY_TEXT = 'ไม่ระบุ';
const TEMPORARY_EIA_LABEL = 'ไม่มี' as const;
const TERMINAL_CONNECTION_REQUEST_STATUSES: ConnectionRequestStatus[] = [
  'CONNECTED',
  'CANCELED',
  'REJECTED',
];
const CONNECTION_TIMEOUT_AUTO_CANCEL_NOTE =
  'ระบบยกเลิกคำขออัตโนมัติเนื่องจากครบกำหนดเชื่อมต่อ 30 วัน';

export const connectionRequestsRepository = {
  async findActiveEligibleFactoryReference(input: {
    factoryId: string;
    factoryRegistrationNo: string;
  }): Promise<{
    id: number;
    sourceFactoryId: string | null;
    factoryRegistrationNoNew: string;
    factoryRegistrationNoOld: string | null;
  } | null> {
    const row = await db<EligibleFactoryReferenceRow>('eligible_factories')
      .whereNull('deleted_at')
      .where((builder) => {
        builder
          .where('source_factory_id', input.factoryId)
          .orWhere('factory_registration_no_new', input.factoryId)
          .orWhere('factory_registration_no_new', input.factoryRegistrationNo)
          .orWhere('factory_registration_no_old', input.factoryRegistrationNo);
      })
      .where((builder) => {
        builder
          .where('source_factory_id', input.factoryId)
          .orWhere('factory_registration_no_new', input.factoryId)
          .orWhere('factory_registration_no_old', input.factoryId);
      })
      .select(
        'id',
        'source_factory_id',
        'source_system',
        'factory_registration_no_new',
        'factory_registration_no_old',
      )
      .first();

    if (!row) return null;
    const registration = resolveFactoryRegistrationIdentity(row);
    return {
      id: Number(row.id),
      sourceFactoryId: row.source_factory_id,
      factoryRegistrationNoNew: registration.newRegistrationNo,
      factoryRegistrationNoOld: registration.oldRegistrationNo,
    };
  },

  async findDirectConnectionFactory(
    input: { factoryId: string; factoryRegistrationNo: string },
    access: FactoryAccess,
  ): Promise<{
    eligibleFactoryId: number;
    factoryId: string;
    factoryName: string;
    newRegistrationNo: string;
    oldRegistrationNo?: string | null;
  } | null> {
    const row = await buildDirectConnectionFactoryQuery(input, access).first();
    if (!row) return null;

    const registration = resolveFactoryRegistrationIdentity(row);
    return {
      eligibleFactoryId: Number(row.eligible_factory_id),
      factoryId: registration.newRegistrationNo,
      factoryName: row.factory_name,
      ...registration,
    };
  },

  async hasTableRequestsInStatuses(
    statuses: readonly string[],
    access: ListAccess,
  ): Promise<boolean> {
    const row = await buildBaseQuery(
      {},
      {
        ...access,
        useAssignedFactoryAccess: true,
        includeRequestOwnerAccess: false,
      },
    )
      .clearSelect()
      .clearOrder()
      .select('id')
      .whereIn('status', [...statuses])
      .first();
    return Boolean(row);
  },

  async list(
    query: ListConnectionRequestsQuery,
    access: ListAccess,
  ): Promise<{ rows: ConnectionRequestDTO[]; total: number }> {
    const baseQuery = buildBaseQuery(query, access);
    const totalRow = await baseQuery
      .clone()
      .clearSelect()
      .clearOrder()
      .count<{ total: number | string }>('id as total')
      .first();
    const total = Number(totalRow?.total ?? 0);

    const rows = await baseQuery.clone().orderBy('created_at', 'desc').orderBy('id', 'desc');
    const data = await hydrateMany(rows);
    return { rows: data, total };
  },

  async listFactoriesForAccess(access: FactoryAccess): Promise<FactorySummaryDTO[]> {
    const builder = access.connectedPomsOnly
      ? buildConnectedFactoriesForAccessQuery(access)
      : buildFactoriesForAccessQuery(access);

    const rows = await builder;
    return rows.map((row) => toFactorySummaryDTO(row, true));
  },

  async listOpenEligibleFactoryAddRequestsForFactoryMasterIds(
    factoryMasterIds: number[],
  ): Promise<Map<number, OperatorFactoryEligibilityRequestDTO>> {
    const normalizedFactoryMasterIds = [
      ...new Set(factoryMasterIds.filter((id) => Number.isInteger(id) && id > 0)),
    ];
    if (normalizedFactoryMasterIds.length === 0) return new Map();

    const rows = await loadInBatches(normalizedFactoryMasterIds, (batch) =>
      db<OpenEligibleFactoryAddRequestRow>('eligible_factory_add_requests')
        .whereIn('factory_master_id', batch)
        .where('status', 'PENDING_REVIEW')
        .where('is_open', true)
        .whereNull('deleted_at')
        .orderBy('submitted_at', 'desc')
        .orderBy('id', 'desc')
        .select('id', 'factory_master_id', 'submitted_at'),
    );

    const requestsByFactoryMasterId = new Map<number, OperatorFactoryEligibilityRequestDTO>();
    rows.forEach((row) => {
      const factoryMasterId = Number(row.factory_master_id);
      if (requestsByFactoryMasterId.has(factoryMasterId)) return;
      requestsByFactoryMasterId.set(factoryMasterId, {
        id: Number(row.id),
        status: 'PENDING_REVIEW',
        statusLabel: 'รอพิจารณา',
        submittedAt: toIsoString(row.submitted_at),
      });
    });
    return requestsByFactoryMasterId;
  },

  async findFactorySummaryForAccess(
    factoryId: string,
    access: FactoryAccess,
  ): Promise<FactorySummaryDTO | null> {
    const row = await buildFactoriesForAccessQuery(access)
      .where((builder) => {
        builder
          .where('f.fid', factoryId)
          .orWhere('f.code', factoryId)
          .orWhere('ef.source_factory_id', factoryId)
          .orWhere('ef.factory_registration_no_new', factoryId)
          .orWhere('ef.factory_registration_no_old', factoryId);
      })
      .first();

    return row ? toFactorySummaryDTO(row) : null;
  },

  async listFactoryMainTypeLabels(codes: string[]): Promise<Map<string, string>> {
    const normalizedCodes = [...new Set(codes.map(normalizeFactoryMainTypeCode).filter(isString))];
    if (normalizedCodes.length === 0) return new Map();

    const rows = await factorySourceDb<FactoryMainTypeLabelRow>(`${env.FACTORY_DB_SCHEMA}.TCLASS`)
      .whereIn(
        'CLASS',
        normalizedCodes.map((code) => code.padStart(5, '0')),
      )
      .select('CLASS', 'DISP_CLASS', 'DESCRIPT', 'FULL_DESCRIPTION');

    return new Map(
      rows
        .map((row): [string, string] | null => {
          const code = normalizeFactoryMainTypeCode(row.CLASS);
          if (!code) return null;
          const displayClass = row.DISP_CLASS?.trim();
          const description = (row.FULL_DESCRIPTION ?? row.DESCRIPT)?.trim();
          if (!displayClass || !description) return null;
          return [code, `ประเภทโรงงานลำดับที่ ${displayClass}: ${description}`];
        })
        .filter(isTuple),
    );
  },

  async listProvinceRegions(provinceNames: string[]): Promise<Map<string, string>> {
    const normalizedProvinceNames = [...new Set(provinceNames.map((value) => value.trim()))].filter(
      Boolean,
    );
    if (normalizedProvinceNames.length === 0) return new Map();

    const rows = await db<ProvinceRegionRow>('provinces')
      .whereIn('name_th', normalizedProvinceNames)
      .select('name_th', 'region');

    return new Map(
      rows
        .filter((row) => row.name_th && row.region)
        .map((row) => [row.name_th, row.region as string]),
    );
  },

  async findFactoryGeneral(
    factoryId: string,
    access: FactoryAccess,
  ): Promise<FactoryGeneralDTO | null> {
    const canonical = isCanonicalFactoryProfilesEnabled();
    const builder = db<FactoryGeneralRow>(factoryAccessReadTable('f'))
      .leftJoin(
        factoryProfileReadTable('eligible_factories', 'ef'),
        function joinEligibleFactory() {
          this.on(function factoryIdentity() {
            this.on('f.code', '=', 'ef.factory_registration_no_new')
              .orOn('f.fid', '=', 'ef.factory_registration_no_new')
              .orOn('f.fid', '=', 'ef.source_factory_id')
              .orOn('f.code', '=', 'ef.source_factory_id');
          }).andOnNull('ef.deleted_at');
        },
      )
      .leftJoin(
        'provinces as p',
        canonical
          ? db.raw('p.name_th = ef.province_name OR (ef.id IS NULL AND p.id = f.province_id)')
          : db.raw('p.id = f.province_id'),
      )
      .leftJoin(
        'industrial_estates as ie',
        canonical
          ? db.raw(
              'ie.name_th = ef.industrial_estate_name OR (ef.id IS NULL AND ie.id = f.industrial_estate_id)',
            )
          : db.raw('ie.id = f.industrial_estate_id'),
      )
      .leftJoin('juristics as j', 'j.id', 'f.juristic_id')
      .whereNull('f.deleted_at')
      .where((whereBuilder) => {
        whereBuilder
          .where('f.fid', factoryId)
          .orWhere('f.code', factoryId)
          .orWhere('ef.source_factory_id', factoryId)
          .orWhere('ef.factory_registration_no_new', factoryId);
      })
      .select(
        'f.id',
        'f.fid',
        'f.code',
        canonical
          ? db.raw('CASE WHEN ef.id IS NOT NULL THEN ef.factory_name ELSE f.name END as name')
          : 'f.name',
        'f.system_id',
        'f.system_detail',
        'f.verify_status',
        'f.authorize_start',
        'f.authorize_end',
        canonical ? 'p.id as province_id' : 'f.province_id',
        'p.region as province_region',
        'ie.code as industrial_estate_code',
        canonical
          ? db.raw(
              'CASE WHEN ef.id IS NOT NULL THEN ef.province_name ELSE p.name_th END as province_name',
            )
          : 'p.name_th as province_name',
        canonical
          ? db.raw(
              'CASE WHEN ef.id IS NOT NULL THEN ef.industrial_estate_name ELSE ie.name_th END as industrial_estate_name',
            )
          : 'ie.name_th as industrial_estate_name',
        'j.juristic_id as juristic_id',
        'j.name_th as juristic_name',
        'ef.source_factory_id',
        'ef.source_system',
        'ef.factory_registration_no_new',
        'ef.factory_registration_no_old',
        'ef.factory_type_sequence',
        'ef.address',
        'ef.latitude',
        'ef.longitude',
        'ef.business_activity',
        'ef.operation_status',
        'ef.capital_amount',
        'ef.machinery_horsepower',
        'ef.production_capacity',
        'ef.wastewater_discharge_info',
        'ef.boiler_count',
        'ef.boiler_size_each',
        'ef.fuel_used',
        'ef.has_eia',
        'ef.eia_assessment',
        'ef.eia_other',
        'ef.project_name',
        'ef.id as eligible_factory_id',
      );

    if (requiresAssignedFactoryAccess(access.scope, access.regionalAccess)) {
      applyAssignedFactoryAccessFilter(builder, access.actorUserId);
    }
    applyFactoryPermissionLocationFilter(builder, access.scope, access.regionalAccess);
    applyFactoryRegionalAccessFilter(builder, access.scope, access.regionalAccess);

    const row = await builder.first();
    if (row) return toFactoryGeneralDTO(row);

    const connectedFactory = await buildConnectedFactoryGeneralForAccessQuery(
      factoryId,
      access,
    ).first();
    return connectedFactory ? toConnectedFactoryGeneralDTO(connectedFactory) : null;
  },

  async listFavoriteFactoryIds(actorUserId: number): Promise<string[]> {
    const rows = await db<FactoryFavoriteRow>('user_factory_favorites')
      .where('user_id', actorUserId)
      .whereNull('deleted_at')
      .select('factory_id')
      .orderBy('factory_id', 'asc');

    return rows.map((row) => row.factory_id);
  },

  async setFactoryFavorite(
    actorUserId: number,
    factoryId: string,
    isFavorite: boolean,
  ): Promise<FactoryFavoriteDTO> {
    const existing = await db<FactoryFavoriteRow>('user_factory_favorites')
      .where('user_id', actorUserId)
      .where('factory_id', factoryId)
      .first('id', 'factory_id', 'deleted_at');

    if (isFavorite) {
      if (existing) {
        await db('user_factory_favorites').where('id', existing.id).update({
          deleted_at: null,
          updated_by: actorUserId,
          updated_at: db.fn.now(),
        });
      } else {
        await db('user_factory_favorites').insert({
          user_id: actorUserId,
          factory_id: factoryId,
          created_by: actorUserId,
          updated_by: actorUserId,
        });
      }
    } else if (existing && existing.deleted_at === null) {
      await db('user_factory_favorites').where('id', existing.id).update({
        deleted_at: db.fn.now(),
        updated_by: actorUserId,
        updated_at: db.fn.now(),
      });
    }

    return { factoryId, isFavorite };
  },

  async findFactorySummariesForRequests(
    requests: ConnectionRequestDTO[],
  ): Promise<Map<string, FactorySummaryDTO>> {
    const map = new Map<string, FactorySummaryDTO>();
    for (const batch of sqlBatches(requests)) {
      const factoryIds = [...new Set(batch.map((request) => request.factoryId))];
      const registrationNos = [...new Set(batch.map((request) => request.factoryRegistrationNo))];

      const rows = await db<FactoryRow>(factoryAccessReadTable('f'))
        .leftJoin('provinces as p', 'p.id', 'f.province_id')
        .whereNull('f.deleted_at')
        .where((builder) => {
          builder.whereIn('f.fid', factoryIds).orWhereIn('f.code', registrationNos);
        })
        .select(
          'f.id',
          'f.fid',
          'f.code',
          'f.name',
          'f.system_detail',
          'f.is_active',
          'p.name_th as province_name',
        );

      for (const row of rows) {
        const dto = toFactorySummaryDTO(row);
        map.set(row.fid, dto);
        map.set(row.code, dto);
      }
    }
    return map;
  },

  async findCurrentPomsFactoryNamesForRequests(
    requests: ConnectionRequestDTO[],
  ): Promise<Map<string, string>> {
    const result = new Map<string, string>();
    for (const batch of sqlBatches(requests)) {
      const factoryIds = [
        ...new Set(
          batch
            .flatMap((request) => [request.factoryId, request.factoryRegistrationNo])
            .filter((factoryId) => factoryId.trim().length > 0),
        ),
      ];
      const eligibleFactoryIds = [
        ...new Set(
          batch
            .map((request) => request.eligibleFactoryId)
            .filter((id): id is number => id !== null && Number.isInteger(id)),
        ),
      ];
      if (factoryIds.length === 0 && eligibleFactoryIds.length === 0) continue;

      const rows = await buildCurrentPomsFactoryNamesQuery(factoryIds, eligibleFactoryIds);
      // Resolve aliases within this batch so a partial match cannot shadow a newer name in another batch.
      const namesByFactoryId = new Map<string, string>();
      const namesByEligibleFactoryId = new Map<number, string>();
      rows.forEach((row) => {
        const factoryName = row.factory_name.trim();
        if (!factoryName) return;
        if (!namesByFactoryId.has(row.factory_id)) {
          namesByFactoryId.set(row.factory_id, factoryName);
        }
        const eligibleFactoryId = toNullableNumber(row.eligible_factory_id);
        if (eligibleFactoryId !== null && !namesByEligibleFactoryId.has(eligibleFactoryId)) {
          namesByEligibleFactoryId.set(eligibleFactoryId, factoryName);
        }
      });

      batch.forEach((request) => {
        const eligibleFactoryId = request.eligibleFactoryId;
        const currentName =
          (typeof eligibleFactoryId === 'number'
            ? namesByEligibleFactoryId.get(eligibleFactoryId)
            : undefined) ??
          namesByFactoryId.get(request.factoryId) ??
          namesByFactoryId.get(request.factoryRegistrationNo);
        if (!currentName) return;
        result.set(request.factoryId, currentName);
        result.set(request.factoryRegistrationNo, currentName);
      });
    }
    return result;
  },

  async listRequestsForFactories(factoryIds: string[]): Promise<ConnectionRequestDTO[]> {
    if (factoryIds.length === 0) return [];

    const requests = db<ConnectionRequestRow>('cems_wpms_connection_requests')
      .whereNull('deleted_at')
      .select(
        'id',
        'request_no',
        'submission_source',
        'request_type',
        'eligible_factory_id',
        'factory_id',
        'factory_name',
        'factory_registration_no',
        'industry_main_order',
        'industry_sub_order',
        'business_activity',
        'eia_assessment',
        'eia_other',
        'has_eia',
        'project_name',
        'address',
        'latitude',
        'longitude',
        'system_type',
        'status',
        'contact_name',
        'contact_phone',
        'contact_email',
        'contact_persons_json',
        'notification_emails_json',
        'officer_notification_emails_json',
        'information_provider_name',
        'information_provider_position',
        'remarks',
        'revision_reason',
        'officer_note',
        'connection_due_at',
        'confirmed_at',
        'verified_at',
        'created_by',
        'created_at',
        'updated_at',
      );

    const rows = await loadInBatches([...new Set(factoryIds)], (batch) =>
      requests.clone().whereIn('factory_id', batch),
    );
    // Under case-insensitive collations, aliases in different batches can match the same request.
    const unique = [...new Map(rows.map((row) => [row.id, row])).values()];
    unique.sort(
      (a, b) =>
        new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime() ||
        Number(b.id) - Number(a.id),
    );
    return hydrateMany(unique);
  },

  async listOfficerNotificationEmailsForFactories(
    factories: OfficerNotificationEmailLookupInput[],
  ): Promise<Map<string, string[]>> {
    if (factories.length === 0) return new Map();

    const lookupInputs = factories.map((factory) => ({
      factoryId: factory.factoryId,
      recipientType:
        factory.industrialAreaType === 'INDUSTRIAL_ESTATE'
          ? ('INDUSTRIAL_ESTATE' as const)
          : ('PROVINCE' as const),
      provinceName: normalizeLookupText(factory.provinceName),
    }));
    const provinceNames = [
      ...new Set(
        lookupInputs
          .filter((factory) => factory.recipientType === 'PROVINCE')
          .map((factory) => factory.provinceName)
          .filter(isString),
      ),
    ];
    const recipientTypes = new Set<OfficerNotificationEmailRecipientRow['recipient_type']>(
      lookupInputs.map((factory) => factory.recipientType),
    );
    const emptyResult = new Map(lookupInputs.map((factory) => [factory.factoryId, []]));
    if (!recipientTypes.has('INDUSTRIAL_ESTATE') && provinceNames.length === 0) {
      return emptyResult;
    }

    const query = db<OfficerNotificationEmailRecipientRow>('officer_notification_email_recipients')
      .where('is_active', true)
      .whereNull('deleted_at')
      .where((builder) => {
        if (recipientTypes.has('INDUSTRIAL_ESTATE')) {
          builder.orWhere('recipient_type', 'INDUSTRIAL_ESTATE');
        }
        if (provinceNames.length > 0) {
          builder.orWhere((provinceBuilder) => {
            provinceBuilder
              .where('recipient_type', 'PROVINCE')
              .whereIn('province_name', provinceNames);
          });
        }
      })
      .select('recipient_type', 'province_name', 'emails_json');

    const rows = await query;
    const emailsByLookupKey = new Map<string, string[]>();
    rows.forEach((row) => {
      const key =
        row.recipient_type === 'INDUSTRIAL_ESTATE'
          ? 'INDUSTRIAL_ESTATE'
          : `PROVINCE:${normalizeLookupText(row.province_name) ?? ''}`;
      emailsByLookupKey.set(key, normalizeEmailList(parseJsonArray<string>(row.emails_json)));
    });

    return new Map(
      lookupInputs.map((factory) => {
        const key =
          factory.recipientType === 'INDUSTRIAL_ESTATE'
            ? 'INDUSTRIAL_ESTATE'
            : `PROVINCE:${factory.provinceName ?? ''}`;
        return [
          factory.factoryId,
          emailsByLookupKey.get(key) ?? emptyResult.get(factory.factoryId) ?? [],
        ];
      }),
    );
  },

  async listConnectedMeasurementPointsForFactories(
    factoryIds: string[],
    eligibleFactoryIds: number[] = [],
    options?: { includeHomeGeneration: boolean },
  ): Promise<CurrentFactoryMeasurementPointDTO[]> {
    const lookupKeys = [...new Set(factoryIds.filter((factoryId) => factoryId.trim().length > 0))];
    const eligibleLookupIds = [...new Set(eligibleFactoryIds.filter(Number.isInteger))];
    if (lookupKeys.length === 0 && eligibleLookupIds.length === 0) return [];

    const query = buildConnectedMeasurementPointsQuery(lookupKeys, eligibleLookupIds);
    if (options?.includeHomeGeneration) {
      const source = factoryProfileReadTable('cems_wpms_connected_measurement_points');
      query.select(
        db.raw('CONVERT(varchar(33), ??, 126) AS point_generation', [`${source}.updated_at`]),
      );
    }
    const rows = await query
      .select<
        CurrentFactoryMeasurementPointRow[]
      >(['id', 'source_measurement_point_id', 'source_request_id', 'point_type', 'details_json', 'factory_id', 'eligible_factory_id', 'point_name', 'point_code', 'system_type', 'parameters_json', 'monitoring_point_status', 'instruments_json', 'factory_front_photos_json', 'factory_logo_json', 'documents_json'])
      .orderBy('factory_id', 'asc')
      .orderBy('point_code', 'asc')
      .orderBy('point_name', 'asc');

    const statuses = currentPointStatuses(rows);
    return rows.map((row) => ({
      ...statuses.get(row)?.point,
      factoryStatus: statuses.get(row)?.factory.status,
      homeVisibility: homeMeasurementPointVisibility(row),
      connectedPointId: Number(row.id),
      ...(row.point_generation === undefined ? {} : { [HOME_POINT_GENERATION]: row.point_generation }),
      sourceMeasurementPointId: Number(row.source_measurement_point_id),
      sourceRequestId: Number(row.source_request_id),
      pointType: row.point_type,
      details: parseJsonObject<MeasurementPointDetailsInput>(row.details_json),
      factoryId: row.factory_id,
      eligibleFactoryId: toNullableNumber(row.eligible_factory_id),
      stationId: row.point_code ?? row.point_name,
      pointName: row.point_name,
      pointCode: row.point_code,
      systemType: row.system_type,
      parameters: parseParameters(row.parameters_json),
      monitoringPointStatus: row.monitoring_point_status ?? null,
      measurementInstruments: parseJsonObject<MeasurementInstrumentsInput>(row.instruments_json),
      factoryFrontPhotos: parseJsonArray<RequestDocumentImageInput>(row.factory_front_photos_json),
      factoryLogo: parseJsonObject<RequestDocumentImageInput>(row.factory_logo_json),
      documentsAndImages: parseJsonArray<RequestDocumentImageInput>(row.documents_json),
      data: [],
    }));
  },

  async listPublicConnectedMeasurementPointsForFactories(
    factoryIds: string[],
    eligibleFactoryIds: number[] = [],
  ): Promise<CurrentFactoryMeasurementPointDTO[]> {
    const lookupKeys = [...new Set(factoryIds.filter((factoryId) => factoryId.trim().length > 0))];
    const eligibleLookupIds = [...new Set(eligibleFactoryIds.filter(Number.isInteger))];
    if (lookupKeys.length === 0 && eligibleLookupIds.length === 0) return [];

    const query = buildConnectedMeasurementPointsQuery(lookupKeys, eligibleLookupIds);
    const rows = await query
      .select<
        CurrentFactoryMeasurementPointRow[]
      >(['id', 'factory_id', 'eligible_factory_id', 'point_name', 'point_code', 'system_type', 'parameters_json', 'monitoring_point_status', 'instruments_json', 'factory_logo_json', 'documents_json'])
      .orderBy('factory_id', 'asc')
      .orderBy('point_code', 'asc')
      .orderBy('point_name', 'asc');

    const statuses = currentPointStatuses(rows);
    return rows.map((row) => ({
      ...statuses.get(row)?.point,
      factoryStatus: statuses.get(row)?.factory.status,
      homeVisibility: homeMeasurementPointVisibility(row),
      connectedPointId: Number(row.id),
      factoryId: row.factory_id,
      eligibleFactoryId: toNullableNumber(row.eligible_factory_id),
      stationId: row.point_code ?? row.point_name,
      pointName: row.point_name,
      pointCode: row.point_code,
      systemType: row.system_type,
      parameters: parseParameters(row.parameters_json),
      monitoringPointStatus: row.monitoring_point_status ?? null,
      measurementInstruments: parseJsonObject<MeasurementInstrumentsInput>(row.instruments_json),
      factoryLogo: parseJsonObject<RequestDocumentImageInput>(row.factory_logo_json),
      documentsAndImages: parseJsonArray<RequestDocumentImageInput>(row.documents_json),
      data: [],
    }));
  },

  async getHomeMeasurementPointVisibility(
    stationId: string,
  ): Promise<HomeMeasurementPointVisibility | null> {
    const source = factoryProfileReadTable('cems_wpms_connected_measurement_points');
    const row = await db<CurrentFactoryMeasurementPointRow>(source)
      .whereNull('deleted_at')
      .where((query) => query.where('point_code', stationId).orWhere('point_name', stationId))
      .select('id', 'parameters_json', 'monitoring_point_status', 'instruments_json')
      .select(
        db('poms_factory_status_management as fsm')
          .select('fsm.state_json')
          .whereRaw('?? = ??', ['fsm.eligible_factory_id', `${source}.eligible_factory_id`])
          .as('management_state_json'),
        db(factoryAccessReadTable('f'))
          .select('f.is_active')
          .whereNull('f.deleted_at')
          .where((query) =>
            query
              .whereRaw('?? = ??', ['f.fid', `${source}.factory_id`])
              .orWhereRaw('?? = ??', ['f.code', `${source}.factory_id`]),
          )
          .orderBy('f.id', 'desc')
          .first()
          .as('factory_is_active'),
      )
      .orderBy('id', 'desc')
      .first();
    return row ? homeMeasurementPointVisibility(row) : null;
  },

  async create(
    input: CreateConnectionRequestInput,
    actorUserId: number,
    initialStatus: ConnectionRequestStatus,
    options?: CreateRequestOptions,
  ): Promise<ConnectionRequestDTO> {
    input = await normalizeRequestFactoryAreaNames(input);
    return db.transaction(async (trx) => {
      await requireActiveEligibleFactoryInTransaction(trx, input.eligibleFactoryId);
      input = await validateAndNormalizeAddParameterInput(trx, input);
      const profileRevisionPatch = await captureFactoryProfileRevision(
        trx,
        input.eligibleFactoryId,
      );
      const requestNo = await nextRequestNo(trx, input.systemType);
      const [{ id }] = await trx('cems_wpms_connection_requests')
        .insert({
          request_no: requestNo,
          request_type: input.requestType ?? CONNECTION_REQUEST_TYPE.NEW_CONNECTION,
          ...toRequestRow(input),
          ...profileRevisionPatch,
          status: initialStatus,
          revision_reason: options?.revisionReason ?? null,
          officer_note: options?.officerNote ?? null,
          created_by: actorUserId,
          updated_by: actorUserId,
        })
        .returning('id');

      const requestId = Number(id);
      await upsertFactorySnapshot(trx, requestId, input, actorUserId);
      await insertMeasurementPoints(trx, requestId, input.measurementPoints, actorUserId);
      await insertHistory(
        trx,
        requestId,
        initialStatus,
        actorUserId,
        options?.historyNote ?? 'ผู้ประกอบการส่งฟอร์ม',
      );

      const created = await findByIdInTransaction(trx, requestId);
      if (!created) throw new Error('Created connection request could not be loaded');
      return created;
    });
  },

  async createDirectConnection(
    input: DirectConnectionRequestInput,
    actorUserId: number,
  ): Promise<ConnectionRequestDTO> {
    const point = input.measurementPoints[0];
    const pointCode = point?.pointCode?.trim();
    if (input.measurementPoints.length !== 1 || !point || !pointCode) {
      throw new Error(
        'Direct connection repository requires exactly one measurement point with a code',
      );
    }

    input = await normalizeRequestFactoryAreaNames(input);

    try {
      return await db.transaction(async (trx) => {
        const activeEligibleFactory = await requireActiveEligibleFactoryInTransaction(
          trx,
          input.eligibleFactoryId,
        );
        const profileRevisionPatch = await captureFactoryProfileRevision(
          trx,
          input.eligibleFactoryId,
        );
        await ensureDirectPointCodeAvailable(trx, pointCode);
        const initialStatus = input.status ?? CONNECTION_REQUEST_STATUS.CONNECTED;
        const connectedImmediately = initialStatus === CONNECTION_REQUEST_STATUS.CONNECTED;
        const connectedAt = new Date();
        // Officer-direct connections share the operator request-number series.
        const requestNo = await nextRequestNo(trx, input.systemType);
        const [{ id }] = await trx('cems_wpms_connection_requests')
          .insert({
            request_no: requestNo,
            request_type: CONNECTION_REQUEST_TYPE.ADD_MEASUREMENT_POINT,
            submission_source: CONNECTION_REQUEST_SUBMISSION_SOURCE.OFFICER_DIRECT_API,
            ...toRequestRow(input),
            ...profileRevisionPatch,
            status: initialStatus,
            revision_reason: input.revisionReason ?? null,
            officer_note: input.officerNote ?? null,
            verified_at: connectedImmediately ? connectedAt : null,
            created_by: actorUserId,
            updated_by: actorUserId,
          })
          .returning('id');

        const requestId = Number(id);
        await upsertFactorySnapshot(trx, requestId, input, actorUserId);
        await reclaimCanceledPointCode(trx, pointCode, requestId, actorUserId);
        const pointId = await insertDirectMeasurementPoint(
          trx,
          requestId,
          { ...point, pointCode },
          actorUserId,
        );
        await reservePointCodeRegistryEntry(trx, {
          pointCode,
          systemType: input.systemType,
          assignmentMode: POINT_CODE_ASSIGNMENT_MODE.OFFICER_DIRECT,
          requestId,
          measurementPointId: pointId,
          reason: null,
          actorUserId,
          errorPath: 'measurementPoints.0.pointCode',
        });

        await insertHistory(
          trx,
          requestId,
          initialStatus,
          actorUserId,
          connectedImmediately
            ? 'เจ้าหน้าที่เพิ่มจุดตรวจวัดและเชื่อมต่อโดยตรงผ่าน API'
            : 'เจ้าหน้าที่เพิ่มจุดตรวจวัดและส่งกลับให้โรงงานแก้ไขผ่าน API',
        );
        if (connectedImmediately) {
          const factoryProfile = await syncFactoryProfileInTransaction(
            trx,
            activeEligibleFactory,
            input,
            actorUserId,
            requestId,
          );
          await clearNewConnectionMeasurements(trx, {
            requestId,
            requestType: CONNECTION_REQUEST_TYPE.ADD_MEASUREMENT_POINT,
            measurementPoints: [{ pointCode }],
            actorUserId,
          });
          await trx('cems_wpms_connected_measurement_points').insert({
            source_request_id: requestId,
            source_measurement_point_id: pointId,
            eligible_factory_id: Number(activeEligibleFactory.id),
            factory_id: input.factoryId,
            factory_name: input.factoryName,
            factory_registration_no: input.factoryRegistrationNo,
            factory_address:
              withProvinceInFactoryAddress(input.address, input.provinceName) ?? null,
            ...factoryProfile,
            system_type: input.systemType,
            point_name: point.pointName,
            point_code: pointCode,
            point_type: point.pointType,
            parameters_json: JSON.stringify(point.parameters ?? []),
            monitoring_point_status: point.monitoringPointStatus ?? null,
            details_json: point.details ? JSON.stringify(point.details) : null,
            documents_json:
              point.documentsAndImages && point.documentsAndImages.length > 0
                ? JSON.stringify(point.documentsAndImages)
                : null,
            instruments_json: point.measurementInstruments
              ? JSON.stringify(point.measurementInstruments)
              : null,
            connected_at: connectedAt,
            created_by: actorUserId,
            updated_by: actorUserId,
          });
          await syncAlertParameterActivations(trx, [pointCode]);
        }

        const created = await findByIdInTransaction(trx, requestId);
        if (!created) throw new Error('Created direct connection request could not be loaded');
        return created;
      });
    } catch (error) {
      if (error instanceof ConflictError) throw error;
      if (isActivePointCodeUniqueViolation(error)) throw directPointCodeConflict(pointCode);
      throw error;
    }
  },

  async findById(id: number): Promise<ConnectionRequestDTO | null> {
    const row = await db<ConnectionRequestRow>('cems_wpms_connection_requests')
      .where('id', id)
      .whereNull('deleted_at')
      .first();
    return row ? hydrate(row) : null;
  },

  async findByIdForReadAccess(
    id: number,
    access: Pick<ListAccess, 'actorUserId' | 'scope' | 'regionalAccess'>,
  ): Promise<ConnectionRequestDTO | null> {
    const scopeValue = getAccessScopeValue(access.scope);
    if (
      !['ALL', 'OWN_FACTORY', 'IN_REGION', 'IN_PROVINCE', 'IN_ESTATE', 'FACTORY_TYPE_88'].includes(
        scopeValue ?? '',
      )
    ) {
      return null;
    }

    const row = await buildBaseQuery(
      {},
      {
        ...access,
        useAssignedFactoryAccess: true,
        includeRequestOwnerAccess: true,
      },
    )
      .where('id', id)
      .first();
    return row ? hydrate(row) : null;
  },

  async canEditRequest(id: number, access: ListAccess): Promise<boolean> {
    return Boolean(await buildRequestEditAccessQuery(id, access).first());
  },

  async canApproveRequest(id: number, access: ListAccess): Promise<boolean> {
    return Boolean(await buildRequestApprovalAccessQuery(id, access).first());
  },

  async findPreviousRequestForReadAccess(
    factoryId: string,
    access: Pick<ListAccess, 'actorUserId' | 'scope' | 'regionalAccess'>,
  ): Promise<ConnectionRequestDTO | null> {
    const row = await buildPreviousRequestQuery(factoryId, access).first();
    return row ? hydrate(row) : null;
  },

  async replaceForm(
    id: number,
    input: CreateConnectionRequestInput,
    actorUserId: number,
    nextStatus: ConnectionRequestStatus,
    access: ListAccess & { expectedUpdatedAt: string },
  ): Promise<ConnectionRequestDTO> {
    input = await normalizeRequestFactoryAreaNames(input);
    return db.transaction(async (trx) => {
      const current = await trx<ConnectionRequestRow>('cems_wpms_connection_requests')
        .where('id', id)
        .whereNull('deleted_at')
        .forUpdate()
        .first();
      if (!current) throw new NotFoundError('Connection request not found');
      if (!(await buildRequestEditAccessQuery(id, { ...access, actorUserId }, trx).first())) {
        throw new ForbiddenError('You do not have permission to edit requests for this factory');
      }
      if (
        current.status !== CONNECTION_REQUEST_STATUS.WAITING_FACTORY_REVISION ||
        new Date(current.updated_at).getTime() !== new Date(access.expectedUpdatedAt).getTime()
      ) {
        throw new ConflictError(
          'Connection request has changed; reload the form before resubmitting',
          {
            reason: 'REQUEST_CHANGED',
          },
        );
      }
      if (
        input.factoryId !== current.factory_id ||
        input.factoryRegistrationNo !== current.factory_registration_no ||
        input.systemType !== current.system_type
      ) {
        throw new BadRequestError(
          'Factory identity and system type cannot be changed during resubmission',
        );
      }
      await requireActiveEligibleFactoryInTransaction(trx, input.eligibleFactoryId);
      input = await validateAndNormalizeAddParameterInput(trx, input);
      const profileRevisionPatch = await captureFactoryProfileRevision(
        trx,
        input.eligibleFactoryId,
      );
      const pointPlan = await planResubmittedMeasurementPoints(trx, id, input);
      await removeUnconnectedRequestPoints(
        trx,
        id,
        pointPlan.flatMap(({ existingId }) => (existingId === undefined ? [] : [existingId])),
      );
      await trx('cems_wpms_connection_requests')
        .where('id', id)
        .whereNull('deleted_at')
        .update({
          request_type: input.requestType ?? CONNECTION_REQUEST_TYPE.NEW_CONNECTION,
          ...toRequestRow(input),
          ...profileRevisionPatch,
          status: nextStatus,
          revision_reason: null,
          officer_note: null,
          updated_by: actorUserId,
          updated_at: trx.fn.now(),
        });

      await stageResubmittedPointNames(trx, id, pointPlan);

      for (const { point, existingId } of pointPlan) {
        if (existingId === undefined) {
          await insertMeasurementPoints(trx, id, [point], actorUserId);
        } else {
          // Keep the source ID, code, creator and assignment metadata owned by the server.
          const { request_id, point_code, created_by, ...editable } = toMeasurementPointInsertRow(
            id,
            point,
            actorUserId,
          );
          await trx('cems_wpms_measurement_points')
            .where('id', existingId)
            .where('request_id', id)
            .whereNull('deleted_at')
            .update({ ...editable, updated_at: trx.fn.now() });
        }
      }
      await upsertFactorySnapshot(trx, id, input, actorUserId);
      await insertHistory(trx, id, nextStatus, actorUserId, RESUBMITTED_FORM_HISTORY_NOTE);

      const updated = await findByIdInTransaction(trx, id);
      if (!updated) throw new Error('Updated connection request could not be loaded');
      return updated;
    });
  },

  async returnToFactoryRevisionAfterProfileChange(
    id: number,
    actorUserId: number,
    access: Pick<FactoryAccess, 'scope' | 'regionalAccess'>,
    update: { revisionReason: string; officerNote?: string | null },
  ): Promise<ConnectionRequestDTO> {
    if (!isCanonicalFactoryProfilesEnabled())
      throw new ConflictError('Factory profile recovery is not enabled');
    if (!update.revisionReason.trim()) throw new BadRequestError('Revision reason is required');
    return db.transaction(async (trx) => {
      const current = await trx<ConnectionRequestRow>('cems_wpms_connection_requests')
        .where('id', id)
        .whereNull('deleted_at')
        .forUpdate()
        .first();
      if (!current) throw new NotFoundError('Connection request not found');
      if (
        current.status !== CONNECTION_REQUEST_STATUS.WAITING_CONNECTION &&
        current.status !== CONNECTION_REQUEST_STATUS.CONNECTION_CONFIRMED
      ) {
        throw new ConflictError(
          'Connection request cannot return to factory revision from its current status',
          { currentStatus: current.status },
        );
      }
      const eligibleFactoryId = Number(current.eligible_factory_id);
      if (!Number.isSafeInteger(eligibleFactoryId) || eligibleFactoryId < 1) {
        throw new ConflictError('Connection request is not linked to an eligible factory');
      }
      const profile = await lockFactoryProfileInTransaction(trx, eligibleFactoryId);
      const points = await trx('cems_wpms_connected_measurement_points')
        .where('eligible_factory_id', eligibleFactoryId)
        .whereNull('deleted_at')
        .forUpdate()
        .select('id');
      const sourceRevision = Number(current.source_factory_profile_revision);
      if (points.length > 0 || sourceRevision === Number(profile?.revision)) {
        throw new ConflictError('Connection request has no first-connection profile conflict');
      }
      const accessible = await buildDirectConnectionFactoryQuery(
        {
          factoryId: current.factory_id,
          factoryRegistrationNo: current.factory_registration_no,
        },
        { ...access, actorUserId },
        trx,
        eligibleFactoryId,
      ).first();
      if (!accessible) throw new ForbiddenError('Current factory is outside the approval scope');
      const source = await hydrate(current, trx);
      if (Object.keys(buildConnectedFactoryProfilePatch(source)).length === 0) {
        throw new ConflictError('Connection request has no submitted general profile changes');
      }
      const updated = await trx('cems_wpms_connection_requests')
        .where('id', id)
        .where('status', current.status)
        .whereNull('deleted_at')
        .update({
          status: CONNECTION_REQUEST_STATUS.WAITING_FACTORY_REVISION,
          revision_reason: update.revisionReason.trim(),
          officer_note: update.officerNote ?? null,
          confirmed_at: null,
          verified_at: null,
          updated_by: actorUserId,
          updated_at: trx.fn.now(),
        });
      if (updated !== 1)
        throw new ConflictError('Connection request changed while returning it for revision');
      await insertHistory(
        trx,
        id,
        CONNECTION_REQUEST_STATUS.WAITING_FACTORY_REVISION,
        actorUserId,
        update.revisionReason.trim(),
      );
      const result = await findByIdInTransaction(trx, id);
      if (!result) throw new NotFoundError('Connection request not found');
      return result;
    });
  },

  async rejectRequest(
    id: number,
    actorUserId: number,
    access: Pick<ListAccess, 'scope' | 'regionalAccess'>,
    update: Pick<StatusUpdate, 'officerNote' | 'revisionReason'>,
  ): Promise<ConnectionRequestDTO> {
    return db.transaction(async (trx) => {
      const current = await trx<ConnectionRequestRow>('cems_wpms_connection_requests')
        .where('id', id)
        .whereNull('deleted_at')
        .forUpdate()
        .first();
      if (!current) throw new NotFoundError('Connection request not found');
      const accessible = await buildRequestApprovalAccessQuery(
        id,
        { ...access, actorUserId },
        trx,
      ).first();
      if (!accessible) throw new NotFoundError('Connection request not found');
      await trx('cems_wpms_connection_requests')
        .where('id', id)
        .whereNull('deleted_at')
        .update({
          status: CONNECTION_REQUEST_STATUS.REJECTED,
          revision_reason: update.revisionReason ?? null,
          officer_note: update.officerNote ?? null,
          updated_by: actorUserId,
          updated_at: trx.fn.now(),
        });
      await insertHistory(
        trx,
        id,
        CONNECTION_REQUEST_STATUS.REJECTED,
        actorUserId,
        buildStatusHistoryNote(update),
      );
      const rejected = await findByIdInTransaction(trx, id);
      if (!rejected) throw new NotFoundError('Connection request not found');
      return rejected;
    });
  },

  async updateStatus(
    id: number,
    status: ConnectionRequestStatus,
    actorUserId: number,
    update: StatusUpdate,
    options: StatusUpdateOptions = {},
  ): Promise<ConnectionRequestDTO> {
    return db.transaction(async (trx) => {
      const current = await trx<ConnectionRequestRow>('cems_wpms_connection_requests')
        .where('id', id)
        .whereNull('deleted_at')
        .forUpdate()
        .first('id', 'status');
      if (!current) throw new NotFoundError('Connection request not found');
      if (
        options.approvalAccess &&
        !(await buildRequestApprovalAccessQuery(
          id,
          { ...options.approvalAccess, actorUserId },
          trx,
        ).first())
      ) {
        throw new NotFoundError('Connection request not found');
      }
      if (
        current.status === CONNECTION_REQUEST_STATUS.REJECTED &&
        status !== CONNECTION_REQUEST_STATUS.REJECTED
      ) {
        throw new ConflictError(
          'Rejected connection request cannot be changed by a delayed workflow action',
          { currentStatus: current.status },
        );
      }
      if (
        status === CONNECTION_REQUEST_STATUS.WAITING_CONNECTION ||
        status === CONNECTION_REQUEST_STATUS.CONNECTION_CONFIRMED
      ) {
        const current = await trx<ConnectionRequestRow>('cems_wpms_connection_requests')
          .where('id', id)
          .whereNull('deleted_at')
          .forUpdate()
          .first();
        if (!current) throw new NotFoundError('Connection request not found');
        await validatePersistedAddParameterPoints(trx, current);
      }
      if (
        shouldIssueWaitingConnectionSideEffects(status, options) ||
        options.activateFullyExemptedPoints
      ) {
        await softDeleteDuplicateActiveMeasurementPoints(trx, id, actorUserId);
        await issuePointCodesForRequest(trx, id, actorUserId, options.pointCodeAssignments);
      }

      await trx('cems_wpms_connection_requests')
        .where('id', id)
        .whereNull('deleted_at')
        .update({
          status,
          revision_reason: update.revisionReason ?? null,
          officer_note: update.officerNote ?? null,
          ...(update.connectionDueAt !== undefined
            ? { connection_due_at: update.connectionDueAt }
            : {}),
          ...(update.confirmedAt !== undefined ? { confirmed_at: update.confirmedAt } : {}),
          ...(update.verifiedAt !== undefined ? { verified_at: update.verifiedAt } : {}),
          updated_by: actorUserId,
          updated_at: trx.fn.now(),
        });

      if (status === CONNECTION_REQUEST_STATUS.CANCELED) {
        await retireRequestDeviceConfigs(trx, id, actorUserId);
      }
      await insertHistory(trx, id, status, actorUserId, buildStatusHistoryNote(update));

      const updated = await findByIdInTransaction(trx, id);
      if (!updated) throw new Error('Updated connection request could not be loaded');
      if (options.activateFullyExemptedPoints) {
        const activeEligibleFactory = await requireActiveEligibleFactoryInTransaction(
          trx,
          updated.eligibleFactoryId ?? undefined,
        );
        await syncConnectedMeasurementPointsInTransaction(
          trx,
          updated,
          actorUserId,
          activeEligibleFactory,
          status === CONNECTION_REQUEST_STATUS.CONNECTED,
        );
      }
      return updated;
    });
  },

  async connect(
    id: number,
    actorUserId: number,
    update: Pick<StatusUpdate, 'verifiedAt' | 'officerNote'>,
    approvalAccess?: Pick<ListAccess, 'scope' | 'regionalAccess'>,
  ): Promise<ConnectionRequestDTO> {
    return db.transaction(async (trx) => {
      const current = await trx<ConnectionRequestRow>('cems_wpms_connection_requests')
        .where('id', id)
        .whereNull('deleted_at')
        .forUpdate()
        .first();

      if (!current) throw new NotFoundError('Connection request not found');
      if (
        approvalAccess &&
        !(await buildRequestApprovalAccessQuery(
          id,
          { ...approvalAccess, actorUserId },
          trx,
        ).first())
      ) {
        throw new NotFoundError('Connection request not found');
      }
      if (current.status !== CONNECTION_REQUEST_STATUS.CONNECTION_CONFIRMED) {
        throw new ConflictError('Connection request cannot be connected from its current status', {
          currentStatus: current.status,
          allowedStatuses: [CONNECTION_REQUEST_STATUS.CONNECTION_CONFIRMED],
        });
      }

      const eligibleFactoryId = Number(current.eligible_factory_id);
      if (!Number.isFinite(eligibleFactoryId)) {
        throw new ConflictError('Connection request is not linked to an eligible factory');
      }

      const activeEligibleFactory = await requireActiveEligibleFactoryInTransaction(
        trx,
        eligibleFactoryId,
      );
      await validatePersistedAddParameterPoints(trx, current);

      await trx('cems_wpms_connection_requests')
        .where('id', id)
        .whereNull('deleted_at')
        .update({
          status: CONNECTION_REQUEST_STATUS.CONNECTED,
          revision_reason: null,
          officer_note: update.officerNote ?? null,
          verified_at: update.verifiedAt ?? null,
          updated_by: actorUserId,
          updated_at: trx.fn.now(),
        });

      await insertHistory(
        trx,
        id,
        CONNECTION_REQUEST_STATUS.CONNECTED,
        actorUserId,
        buildStatusHistoryNote(update),
      );

      const connected = await findByIdInTransaction(trx, id);
      if (!connected) throw new Error('Connected request could not be loaded');
      await syncConnectedMeasurementPointsInTransaction(
        trx,
        connected,
        actorUserId,
        activeEligibleFactory,
        true,
      );
      return connected;
    });
  },

  async cancelOperatorRequest(
    id: number,
    actorUserId: number,
    reason: string | null,
    access: Pick<ListAccess, 'scope' | 'regionalAccess'>,
  ): Promise<ConnectionRequestDTO> {
    await db.transaction(async (trx) => {
      const current = await trx<ConnectionRequestRow>('cems_wpms_connection_requests')
        .where('id', id)
        .whereNull('deleted_at')
        .forUpdate()
        .first('id', 'status', 'submission_source', 'created_by');

      if (!current) throw new NotFoundError('Connection request not found');
      if (!(await buildRequestEditAccessQuery(id, { ...access, actorUserId }, trx).first())) {
        throw new ForbiddenError('You do not have permission to edit requests for this factory');
      }

      const submissionSource =
        current.submission_source ?? CONNECTION_REQUEST_SUBMISSION_SOURCE.OPERATOR_FORM;
      if (submissionSource !== CONNECTION_REQUEST_SUBMISSION_SOURCE.OPERATOR_FORM) {
        throw new ConflictError('Only operator-form connection requests can be canceled', {
          submissionSource,
        });
      }

      if (!CANCELLABLE_CONNECTION_REQUEST_STATUSES.includes(current.status)) {
        throw new ConflictError('Connection request cannot be canceled from its current status', {
          currentStatus: current.status,
          allowedStatuses: CANCELLABLE_CONNECTION_REQUEST_STATUSES,
        });
      }

      await trx('cems_wpms_connection_requests').where('id', id).whereNull('deleted_at').update({
        status: CONNECTION_REQUEST_STATUS.CANCELED,
        revision_reason: reason,
        officer_note: null,
        updated_by: actorUserId,
        updated_at: trx.fn.now(),
      });

      await retireRequestDeviceConfigs(trx, id, actorUserId);
      await insertHistory(trx, id, CONNECTION_REQUEST_STATUS.CANCELED, actorUserId, reason);
    });

    const updated = await this.findById(id);
    if (!updated) throw new NotFoundError('Connection request not found');
    return updated;
  },

  async autoCancelExpiredWaitingConnectionRequests(cutoffIso: string): Promise<number> {
    return db.transaction(async (trx) => {
      const expiredRows = await trx<ConnectionRequestRow>('cems_wpms_connection_requests')
        .whereNull('deleted_at')
        .where('status', CONNECTION_REQUEST_STATUS.WAITING_CONNECTION)
        .whereNotNull('connection_due_at')
        .where('connection_due_at', '<', cutoffIso)
        .orderBy('id')
        .forUpdate()
        .select('id', 'created_by', 'updated_by');

      const rowsWithActors = expiredRows.filter((row) => Number.isFinite(findAuditActorId(row)));
      if (rowsWithActors.length === 0) return 0;

      const requestIds = rowsWithActors.map((row) => Number(row.id));
      await trx('cems_wpms_connection_requests')
        .whereIn('id', requestIds)
        .where('status', CONNECTION_REQUEST_STATUS.WAITING_CONNECTION)
        .whereNull('deleted_at')
        .update({
          status: CONNECTION_REQUEST_STATUS.CANCELED,
          revision_reason: CONNECTION_TIMEOUT_AUTO_CANCEL_NOTE,
          officer_note: null,
          confirmed_at: null,
          updated_by: trx.raw('COALESCE(updated_by, created_by)'),
          updated_at: trx.fn.now(),
        });

      for (const row of rowsWithActors) {
        await retireRequestDeviceConfigs(trx, Number(row.id), findAuditActorId(row));
        await insertHistory(
          trx,
          Number(row.id),
          CONNECTION_REQUEST_STATUS.CANCELED,
          findAuditActorId(row),
          CONNECTION_TIMEOUT_AUTO_CANCEL_NOTE,
        );
      }

      return rowsWithActors.length;
    });
  },

  async syncConnectedMeasurementPoints(
    request: ConnectionRequestDTO,
    actorUserId: number,
  ): Promise<void> {
    await db.transaction(async (trx) => {
      const activeEligibleFactory = await requireActiveEligibleFactoryInTransaction(
        trx,
        request.eligibleFactoryId ?? undefined,
      );
      await syncConnectedMeasurementPointsInTransaction(
        trx,
        request,
        actorUserId,
        activeEligibleFactory,
      );
    });
  },
};

async function syncConnectedMeasurementPointsInTransaction(
  trx: Knex.Transaction,
  request: ConnectionRequestDTO,
  actorUserId: number,
  activeEligibleFactory: EligibleFactoryProfileRow,
  clearNewMeasurements = false,
): Promise<void> {
  // Check every target before changing either the factory profile or any live point.
  const owners = await lockAddParameterPointOwners(trx, request);
  const isAddParameter = request.requestType === CONNECTION_REQUEST_TYPE.ADD_PARAMETER;
  const factoryProfile = await syncFactoryProfileInTransaction(
    trx,
    activeEligibleFactory,
    request,
    actorUserId,
    request.id,
  );
  if (clearNewMeasurements) {
    await clearNewConnectionMeasurements(trx, {
      requestId: request.id,
      requestType: request.requestType,
      measurementPoints: request.measurementPoints,
      actorUserId,
    });
    if (isAddParameter) {
      await clearAddedParameterMeasurements({
        requestId: request.id,
        actorUserId,
        points: request.measurementPoints.map((point, index) => ({
          stationId: owners[index].point_code.trim(),
          requestedParameters: getConnectedMeasurementPointParameters(point),
          connectedParametersJson: owners[index].parameters_json,
        })),
      });
    }
  }
  for (const [index, point] of request.measurementPoints.entries()) {
    const owner = owners[index];
    const existing = isAddParameter
      ? owner
      : await findConnectedPointForMeasurementPoint(trx, point);
    const pointParameters = getConnectedMeasurementPointParameters(point);
    const parameters = uniqueParameters([
      ...(existing && (isAddParameter || pointParameters.length === 0)
        ? parseParameters(existing.parameters_json)
        : []),
      ...pointParameters,
    ]);
    const details = isAddParameter
      ? preserveEligibleParameters(parseJsonObject(owner.details_json), point.details)
      : point.details;
    const instruments = isAddParameter
      ? mergeAddedParameterInstruments(
          parseJsonObject<MeasurementInstrumentsInput>(existing?.instruments_json ?? null),
          point.measurementInstruments ?? null,
          parameters,
        )
      : point.measurementInstruments;

    if (isAddParameter) {
      const retiredCount = await trx('cems_wpms_connected_measurement_points')
        .where('id', owner.id)
        .where('eligible_factory_id', request.eligibleFactoryId)
        .where('system_type', request.systemType)
        .whereNull('deleted_at')
        .update({
          deleted_at: trx.fn.now(),
          updated_at: trx.fn.now(),
          updated_by: actorUserId,
        });
      if (retiredCount !== 1) throw addParameterPointOwnershipConflict(index);
    } else {
      await softDeleteConnectedPoint(trx, point, actorUserId);
    }
    await trx('cems_wpms_connected_measurement_points').insert({
      source_request_id: request.id,
      source_measurement_point_id: point.id,
      eligible_factory_id: Number(activeEligibleFactory.id),
      factory_id: request.factoryId,
      factory_name: request.factoryName,
      factory_registration_no: request.factoryRegistrationNo,
      factory_address: withProvinceInFactoryAddress(request.address, request.provinceName) ?? null,
      ...factoryProfile,
      system_type: request.systemType,
      point_name: point.pointName,
      point_code: isAddParameter ? owner.point_code : point.pointCode,
      point_type: point.pointType,
      parameters_json: JSON.stringify(parameters),
      monitoring_point_status: point.monitoringPointStatus ?? null,
      details_json: details ? JSON.stringify(details) : null,
      documents_json:
        point.documentsAndImages && point.documentsAndImages.length > 0
          ? JSON.stringify(point.documentsAndImages)
          : null,
      instruments_json: instruments ? JSON.stringify(instruments) : null,
      connected_at: request.verifiedAt,
      created_by: actorUserId,
      updated_by: actorUserId,
    });
    const stationId = point.pointCode?.trim() || point.pointName;
    const carriesContinuousParameters =
      isAddParameter &&
      existing !== null &&
      existing.factory_id === request.factoryId &&
      Number(existing.eligible_factory_id) === Number(activeEligibleFactory.id) &&
      existing.system_type === request.systemType &&
      normalizeAlertActivationStationIdentity(
        existing.point_code?.trim() || existing.point_name,
      ) === normalizeAlertActivationStationIdentity(stationId);
    if (carriesContinuousParameters) {
      await syncAlertParameterActivations(trx, [stationId], {
        carryFromPointId: Number(existing.id),
      });
    } else {
      await syncAlertParameterActivations(trx, [stationId]);
      if (existing) await retireAlertParameterActivations(trx, [Number(existing.id)]);
    }
  }
}

function addParameterPointOwnershipConflict(index: number): ConflictError {
  return new ConflictError(
    'Add parameter point must reference an active point owned by this factory and system',
    {
      path: `measurementPoints.${index}.pointCode`,
      reason: 'ADD_PARAMETER_POINT_OWNERSHIP_INVALID',
    },
  );
}

/** Call after locking the request (when persisted) and its active eligible factory. */
async function lockAddParameterPointOwners(
  trx: Knex.Transaction,
  input: AddParameterPointOwnerInput,
): Promise<AddParameterPointOwnerRow[]> {
  if (input.requestType !== CONNECTION_REQUEST_TYPE.ADD_PARAMETER) return [];
  const eligibleFactoryId = Number(input.eligibleFactoryId);
  if (
    !Number.isSafeInteger(eligibleFactoryId) ||
    eligibleFactoryId < 1 ||
    !input.measurementPoints.length
  ) {
    throw addParameterPointOwnershipConflict(0);
  }
  // Preserve the shared lock order used by profile and POMS approval writes.
  // This only locks the profile; no projection happens before ownership passes.
  await lockFactoryProfileInTransaction(trx, eligibleFactoryId);
  const seenCodes = new Set<string>();
  const owners: AddParameterPointOwnerRow[] = [];
  for (const [index, point] of input.measurementPoints.entries()) {
    const pointCode = normalizePointCode(point.pointCode ?? '');
    if (!pointCode || seenCodes.has(pointCode)) throw addParameterPointOwnershipConflict(index);
    seenCodes.add(pointCode);
    const matches = await trx<AddParameterPointOwnerRow>('cems_wpms_connected_measurement_points')
      .whereNull('deleted_at')
      .whereRaw('UPPER(LTRIM(RTRIM(point_code))) = ?', [pointCode])
      .forUpdate()
      .select(
        'id',
        'factory_id',
        'eligible_factory_id',
        'system_type',
        'point_code',
        'point_name',
        'parameters_json',
        'instruments_json',
        'details_json',
      );
    const owner = matches[0];
    // The stable eligible identity is authoritative. Legacy/null identity must be
    // repaired explicitly instead of guessing from names or reusable identifiers.
    if (
      matches.length !== 1 ||
      !Number.isSafeInteger(Number(owner?.eligible_factory_id)) ||
      Number(owner?.eligible_factory_id) !== eligibleFactoryId ||
      owner?.system_type !== input.systemType
    ) {
      throw addParameterPointOwnershipConflict(index);
    }
    owners.push(owner);
  }
  return owners;
}

async function validateAndNormalizeAddParameterInput(
  trx: Knex.Transaction,
  input: CreateConnectionRequestInput,
): Promise<CreateConnectionRequestInput> {
  const owners = await lockAddParameterPointOwners(trx, input);
  if (input.requestType !== CONNECTION_REQUEST_TYPE.ADD_PARAMETER) return input;
  return {
    ...input,
    measurementPoints: input.measurementPoints.map((point, index) => ({
      ...point,
      pointCode: owners[index].point_code,
    })),
  };
}

async function validatePersistedAddParameterPoints(
  trx: Knex.Transaction,
  request: ConnectionRequestRow,
): Promise<void> {
  if (request.request_type !== CONNECTION_REQUEST_TYPE.ADD_PARAMETER) return;
  const eligibleFactoryId = Number(request.eligible_factory_id);
  await requireActiveEligibleFactoryInTransaction(trx, eligibleFactoryId);
  const points = await trx<MeasurementPointRow>('cems_wpms_measurement_points')
    .where('request_id', request.id)
    .whereNull('deleted_at')
    .forUpdate()
    .orderBy('id', 'asc')
    .select('point_code');
  await lockAddParameterPointOwners(trx, {
    requestType: request.request_type,
    eligibleFactoryId,
    systemType: request.system_type,
    measurementPoints: points.map((point) => ({ pointCode: point.point_code })),
  });
}

async function captureFactoryProfileRevision(
  trx: Knex.Transaction,
  eligibleFactoryId: number | undefined,
): Promise<{ source_factory_profile_revision?: number }> {
  if (!isCanonicalFactoryProfilesEnabled()) return {};
  const profile = await lockFactoryProfileInTransaction(trx, eligibleFactoryId as number);
  const revision = Number(profile?.revision);
  if (!Number.isSafeInteger(revision) || revision < 1)
    throw new ConflictError('Factory profile revision is invalid');
  return { source_factory_profile_revision: revision };
}

async function requireActiveEligibleFactoryInTransaction(
  trx: Knex.Transaction,
  eligibleFactoryId: number | undefined,
): Promise<EligibleFactoryProfileRow> {
  if (!Number.isFinite(eligibleFactoryId)) {
    throw new ConflictError('Connection request is not linked to an eligible factory');
  }

  const activeEligibleFactory = await trx<EligibleFactoryProfileRow>('eligible_factories')
    .where('id', eligibleFactoryId as number)
    .whereNull('deleted_at')
    .forUpdate()
    .first('id', 'latitude', 'longitude', 'eia_assessment', 'eia_other', 'has_eia', 'project_name');
  if (!activeEligibleFactory) {
    throw new ConflictError('Eligible factory is no longer active', { eligibleFactoryId });
  }
  return activeEligibleFactory;
}

async function syncFactoryProfileInTransaction(
  trx: Knex.Transaction,
  activeEligibleFactory: EligibleFactoryProfileRow,
  source: FactoryProfileSyncSource,
  actorUserId: number,
  sourceRequestId: number,
): Promise<ConnectedFactoryProfileRow> {
  const eligibleFactoryId = Number(activeEligibleFactory.id);
  const canonicalProfile = await lockFactoryProfileInTransaction(trx, eligibleFactoryId);
  const existingProfiles = await trx<ConnectedFactoryProfileRow>(
    'cems_wpms_connected_measurement_points',
  )
    .where('eligible_factory_id', eligibleFactoryId)
    .whereNull('deleted_at')
    .forUpdate()
    .select(
      'factory_name',
      'factory_address',
      'factory_latitude',
      'factory_longitude',
      'factory_eia_assessment',
      'factory_eia_other',
      'factory_has_eia',
      'factory_project_name',
      'factory_front_photos_json',
      'factory_logo_json',
    );
  if (canonicalProfile) {
    if (existingProfiles.length > 0) return connectedProfileFromCanonical(canonicalProfile);

    const submittedPatch = Object.fromEntries(
      Object.entries(buildConnectedFactoryProfilePatch(source)).map(([key, value]) => [
        key.replace(/^factory_/, ''),
        value,
      ]),
    ) as FactoryProfilePatch;
    if (Object.keys(submittedPatch).length === 0)
      return connectedProfileFromCanonical(canonicalProfile);
    const sourceRequest = await trx('cems_wpms_connection_requests')
      .where('id', sourceRequestId)
      .whereNull('deleted_at')
      .first('source_factory_profile_revision');
    const sourceRevision = Number(sourceRequest?.source_factory_profile_revision);
    if (
      !Number.isSafeInteger(sourceRevision) ||
      sourceRevision < 1 ||
      sourceRevision !== Number(canonicalProfile.revision)
    ) {
      throw new ConflictError(
        'Factory profile changed after the request was submitted; resubmit the request',
        {
          eligibleFactoryId,
          reason: 'FACTORY_PROFILE_CHANGED',
        },
      );
    }
    await updateFactoryProfileInTransaction(
      trx,
      eligibleFactoryId,
      submittedPatch,
      actorUserId,
      'connection:first-connection',
      sourceRevision,
    );
    return connectedProfileFromCanonical({ ...canonicalProfile, ...submittedPatch });
  }

  // Connection requests are historical snapshots. Once a factory is live, a
  // subsequent connection must inherit its approved profile, including nulls.
  const existingProfile = existingProfiles[0];
  if (existingProfile) {
    const comparable = (profile: ConnectedFactoryProfileRow) =>
      JSON.stringify({
        ...profile,
        factory_latitude: toNullableNumber(profile.factory_latitude),
        factory_longitude: toNullableNumber(profile.factory_longitude),
        factory_has_eia:
          profile.factory_has_eia == null ? null : Boolean(Number(profile.factory_has_eia)),
      });
    if (existingProfiles.some((profile) => comparable(profile) !== comparable(existingProfile))) {
      throw new ConflictError(
        'Current factory profiles disagree; reconcile the factory before connecting',
        {
          eligibleFactoryId,
          reason: 'FACTORY_PROFILE_CONFLICT',
        },
      );
    }
    return existingProfile;
  }

  const connectedPatch = buildConnectedFactoryProfilePatch(source);
  const eligiblePatch = buildEligibleFactoryProfilePatch(source);

  if (Object.keys(eligiblePatch).length > 0) {
    await trx('eligible_factories')
      .where('id', eligibleFactoryId)
      .whereNull('deleted_at')
      .update({
        ...eligiblePatch,
        updated_by: actorUserId,
        updated_at: trx.fn.now(),
      });
  }

  return {
    factory_latitude: activeEligibleFactory.latitude,
    factory_longitude: activeEligibleFactory.longitude,
    factory_eia_assessment: activeEligibleFactory.eia_assessment,
    factory_eia_other: activeEligibleFactory.eia_other,
    factory_has_eia: activeEligibleFactory.has_eia,
    factory_project_name: activeEligibleFactory.project_name,
    factory_front_photos_json: null,
    factory_logo_json: null,
    ...connectedPatch,
  };
}

function connectedProfileFromCanonical(profile: FactoryProfileValues): ConnectedFactoryProfileRow {
  return {
    factory_name: profile.factory_name,
    factory_address: profile.address,
    factory_latitude: profile.latitude,
    factory_longitude: profile.longitude,
    factory_eia_assessment: profile.eia_assessment,
    factory_eia_other: profile.eia_other,
    factory_has_eia: profile.has_eia,
    factory_project_name: profile.project_name,
    factory_front_photos_json: profile.front_photos_json,
    factory_logo_json: profile.logo_json,
  };
}

export function buildBaseQueryForTests(
  query: ListConnectionRequestsQuery,
  access: ListAccess,
): Knex.QueryBuilder<ConnectionRequestRow, ConnectionRequestRow[]> {
  return buildBaseQuery(query, access);
}

export const buildPreviousRequestQueryForTests = buildPreviousRequestQuery;

export function buildFactoriesForAccessQueryForTests(
  access: FactoryAccess,
): Knex.QueryBuilder<FactoryRow, FactoryRow[]> {
  return buildFactoriesForAccessQuery(access);
}

export function buildCurrentPomsFactoryNamesQueryForTests(
  factoryIds: string[],
  eligibleFactoryIds: number[],
): Knex.QueryBuilder<CurrentPomsFactoryNameRow, CurrentPomsFactoryNameRow[]> {
  return buildCurrentPomsFactoryNamesQuery(factoryIds, eligibleFactoryIds);
}

export function buildConnectedFactoriesForAccessQueryForTests(
  access: FactoryAccess,
): Knex.QueryBuilder<FactoryRow, FactoryRow[]> {
  return buildConnectedFactoriesForAccessQuery(access);
}

export function buildConnectedFactoryGeneralForAccessQueryForTests(
  factoryId: string,
  access: FactoryAccess,
): Knex.QueryBuilder<FactoryRow, FactoryRow[]> {
  return buildConnectedFactoryGeneralForAccessQuery(factoryId, access);
}

export function buildConnectedMeasurementPointsQueryForTests(
  factoryIds: string[],
  eligibleFactoryIds: number[],
): Knex.QueryBuilder<CurrentFactoryMeasurementPointRow, CurrentFactoryMeasurementPointRow[]> {
  return buildConnectedMeasurementPointsQuery(factoryIds, eligibleFactoryIds);
}

export function buildDirectConnectionFactoryQueryForTests(
  input: { factoryId: string; factoryRegistrationNo: string },
  access: FactoryAccess,
): Knex.QueryBuilder<DirectConnectionFactoryRow, DirectConnectionFactoryRow[]> {
  return buildDirectConnectionFactoryQuery(input, access);
}

export function buildStatusHistoryTimelineForTests(historyRows: StatusHistoryRow[]): {
  statusHistory: StatusHistoryDTO[];
  statusDurationSummary: StatusDurationSummaryDTO;
} {
  return buildStatusHistoryTimeline(historyRows);
}

function buildFactoriesForAccessQuery(
  access: FactoryAccess,
): Knex.QueryBuilder<FactoryRow, FactoryRow[]> {
  const builder = db<FactoryRow>(factoryAccessReadTable('f'))
    .joinRaw(
      `
      OUTER APPLY (
        SELECT TOP (1) ef_source.*
        FROM ${factoryProfileReadTable('eligible_factories')} AS ef_source
        WHERE ef_source.deleted_at IS NULL
          AND (
            ef_source.factory_registration_no_new = f.code
            OR ef_source.factory_registration_no_new = f.fid
            OR ef_source.source_factory_id = f.fid
            OR ef_source.source_factory_id = f.code
          )
        ORDER BY CASE
          WHEN ef_source.factory_registration_no_new = f.code THEN 0
          WHEN ef_source.source_factory_id = f.fid THEN 1
          WHEN ef_source.factory_registration_no_new = f.fid THEN 2
          ELSE 3
        END, ef_source.id DESC
      ) AS ef
    `,
    )
    .joinRaw(
      `
      OUTER APPLY (
        SELECT TOP (1) p_source.*
        FROM provinces AS p_source
        WHERE p_source.name_th = ef.province_name
          OR (ef.id IS NULL AND p_source.id = f.province_id)
        ORDER BY p_source.id
      ) AS p
    `,
    )
    .joinRaw(
      `
      OUTER APPLY (
        SELECT TOP (1) ie_source.*
        FROM industrial_estates AS ie_source
        WHERE ${access.homeDashboard ? 'LTRIM(RTRIM(ie_source.name_th)) = LTRIM(RTRIM(ef.industrial_estate_name))' : 'ie_source.name_th = ef.industrial_estate_name'}
          OR (ef.id IS NULL AND ie_source.id = f.industrial_estate_id)
        ORDER BY ie_source.id
      ) AS ie
    `,
    )
    .whereNull('f.deleted_at')
    .select(
      'f.id',
      db.raw('COALESCE(ef.source_factory_id, ef.factory_registration_no_new, f.fid) as fid'),
      db.raw('COALESCE(ef.factory_registration_no_new, f.code) as code'),
      db.raw(`
        COALESCE(
          (
            SELECT TOP (1) cp_name.factory_name
            FROM ${factoryProfileReadTable('cems_wpms_connected_measurement_points')} AS cp_name
            WHERE cp_name.eligible_factory_id = ef.id
              AND cp_name.deleted_at IS NULL
            ORDER BY cp_name.updated_at DESC, cp_name.id DESC
          ),
          ef.factory_name,
          f.name
        ) as name
      `),
      'f.system_detail',
      db.raw('COALESCE(CAST(f.is_active AS INT), 1) as is_active'),
      'p.id as province_id',
      'p.region as province_region',
      db.raw('COALESCE(ef.province_name, p.name_th) as province_name'),
      'ie.code as industrial_estate_code',
      db.raw('COALESCE(ef.industrial_estate_name, ie.name_th) as industrial_estate_name'),
      'ef.factory_registration_no_old',
      'ef.source_factory_id',
      'ef.source_system',
      'ef.factory_registration_no_new',
      'ef.factory_type_sequence',
      'ef.address',
      'ef.latitude',
      'ef.longitude',
      'ef.business_activity',
      'ef.eia_assessment',
      'ef.eia_other',
      'ef.has_eia',
      'ef.project_name',
      'ef.id as eligible_factory_id',
    )
    .orderByRaw('COALESCE(ef.factory_name, f.name) asc')
    .orderBy('f.id', 'asc');

  if (requiresAssignedFactoryAccess(access.scope, access.regionalAccess)) {
    applyAssignedFactoryAccessFilter(builder, access.actorUserId);
  }
  applyFactoryPermissionLocationFilter(builder, access.scope, access.regionalAccess);
  applyFactoryRegionalAccessFilter(builder, access.scope, access.regionalAccess);

  return builder as unknown as Knex.QueryBuilder<FactoryRow, FactoryRow[]>;
}

function buildCurrentPomsFactoryNamesQuery(
  factoryIds: string[],
  eligibleFactoryIds: number[],
): Knex.QueryBuilder<CurrentPomsFactoryNameRow, CurrentPomsFactoryNameRow[]> {
  const query = db<CurrentPomsFactoryNameRow>(
    factoryProfileReadTable('cems_wpms_connected_measurement_points', 'cp_name'),
  )
    .whereNull('cp_name.deleted_at')
    .where((builder) => {
      if (factoryIds.length > 0) builder.whereIn('cp_name.factory_id', factoryIds);
      if (eligibleFactoryIds.length > 0) {
        if (factoryIds.length > 0) {
          builder.orWhereIn('cp_name.eligible_factory_id', eligibleFactoryIds);
        } else {
          builder.whereIn('cp_name.eligible_factory_id', eligibleFactoryIds);
        }
      }
    })
    .select(
      'cp_name.id',
      'cp_name.factory_id',
      'cp_name.eligible_factory_id',
      'cp_name.factory_name',
      'cp_name.updated_at',
    )
    .orderBy('cp_name.updated_at', 'desc')
    .orderBy('cp_name.id', 'desc');

  return query as unknown as Knex.QueryBuilder<
    CurrentPomsFactoryNameRow,
    CurrentPomsFactoryNameRow[]
  >;
}

function buildConnectedFactoriesForAccessQuery(
  access: FactoryAccess,
): Knex.QueryBuilder<FactoryRow, FactoryRow[]> {
  const builder = db<FactoryRow>(factoryProfileReadTable('eligible_factories', 'ef'))
    .leftJoin(factoryAccessReadTable('f'), function joinFactoryMaster() {
      this.on(function joinFactoryKeys() {
        this.on('f.code', '=', 'ef.factory_registration_no_new')
          .orOn('f.fid', '=', 'ef.factory_registration_no_new')
          .orOn('f.fid', '=', 'ef.source_factory_id')
          .orOn('f.code', '=', 'ef.source_factory_id');
      }).andOnNull('f.deleted_at');
    })
    .leftJoin('provinces as p', 'p.name_th', 'ef.province_name')
    .leftJoin(
      'industrial_estates as ie',
      access.homeDashboard
        ? db.raw('LTRIM(RTRIM(ie.name_th)) = LTRIM(RTRIM(ef.industrial_estate_name))')
        : isCanonicalFactoryProfilesEnabled()
          ? db.raw('ie.name_th = ef.industrial_estate_name')
          : db.raw('ie.id = f.industrial_estate_id'),
    )
    .whereNull('ef.deleted_at')
    .whereExists(function activeConnectedPomsPoint() {
      this.select(db.raw('1'))
        .from('cems_wpms_connected_measurement_points as cp')
        .whereRaw('cp.eligible_factory_id = ef.id')
        .whereNull('cp.deleted_at');
    })
    .select(
      'f.id',
      db.raw('COALESCE(ef.source_factory_id, f.fid, ef.factory_registration_no_new) as fid'),
      db.raw('COALESCE(f.code, ef.factory_registration_no_new) as code'),
      db.raw(`
        COALESCE(
          (
            SELECT TOP (1) cp_name.factory_name
            FROM ${factoryProfileReadTable('cems_wpms_connected_measurement_points')} AS cp_name
            WHERE cp_name.eligible_factory_id = ef.id
              AND cp_name.deleted_at IS NULL
            ORDER BY cp_name.updated_at DESC, cp_name.id DESC
          ),
          ef.factory_name,
          f.name
        ) as name
      `),
      'f.system_detail',
      db.raw('COALESCE(f.is_active, 1) as is_active'),
      'p.id as province_id',
      'p.region as province_region',
      isCanonicalFactoryProfilesEnabled()
        ? 'ef.province_name as province_name'
        : 'p.name_th as province_name',
      'ie.code as industrial_estate_code',
      isCanonicalFactoryProfilesEnabled() || access.homeDashboard
        ? 'ef.industrial_estate_name as industrial_estate_name'
        : db.raw('COALESCE(ie.name_th, ef.industrial_estate_name) as industrial_estate_name'),
      'ef.factory_registration_no_old',
      'ef.source_factory_id',
      'ef.source_system',
      'ef.factory_registration_no_new',
      'ef.factory_type_sequence',
      'ef.address',
      'ef.latitude',
      'ef.longitude',
      'ef.business_activity',
      'ef.eia_assessment',
      'ef.eia_other',
      'ef.has_eia',
      'ef.project_name',
      'ef.id as eligible_factory_id',
    )
    .orderBy('ef.factory_name', 'asc')
    .orderBy('ef.id', 'asc');

  if (requiresAssignedFactoryAccess(access.scope, access.regionalAccess)) {
    applyAssignedFactoryAccessFilter(builder, access.actorUserId);
  }
  applyFactoryPermissionLocationFilter(builder, access.scope, access.regionalAccess);
  applyFactoryRegionalAccessFilter(builder, access.scope, access.regionalAccess);

  return builder as unknown as Knex.QueryBuilder<FactoryRow, FactoryRow[]>;
}

function buildConnectedFactoryGeneralForAccessQuery(
  factoryId: string,
  access: FactoryAccess,
): Knex.QueryBuilder<FactoryRow, FactoryRow[]> {
  return buildConnectedFactoriesForAccessQuery(access).where((identifierBuilder) => {
    identifierBuilder
      .where('ef.source_factory_id', factoryId)
      .orWhere('ef.factory_registration_no_new', factoryId)
      .orWhere('ef.factory_registration_no_old', factoryId)
      .orWhere('f.fid', factoryId)
      .orWhere('f.code', factoryId);
  });
}

function buildDirectConnectionFactoryQuery(
  input: { factoryId: string; factoryRegistrationNo: string },
  access: FactoryAccess,
  connection: Knex | Knex.Transaction = db,
  eligibleFactoryId?: number,
): Knex.QueryBuilder<DirectConnectionFactoryRow, DirectConnectionFactoryRow[]> {
  const identifiers = [...new Set([input.factoryId, input.factoryRegistrationNo])]
    .map((value) => value.trim())
    .filter(Boolean);
  const builder = connection<DirectConnectionFactoryRow>(
    factoryProfileReadTable('eligible_factories', 'ef'),
  )
    .leftJoin('provinces as p', 'p.name_th', 'ef.province_name')
    .leftJoin('industrial_estates as ie', 'ie.name_th', 'ef.industrial_estate_name')
    .whereNull('ef.deleted_at')
    .where((identifierBuilder) => {
      // Recovery keeps its stable factory link even after a registration correction.
      if (eligibleFactoryId !== undefined) {
        identifierBuilder.where('ef.id', eligibleFactoryId);
        return;
      }
      identifierBuilder
        .whereIn('ef.source_factory_id', identifiers)
        .orWhereIn('ef.factory_registration_no_new', identifiers)
        .orWhereIn('ef.factory_registration_no_old', identifiers);
    })
    .select(
      'ef.id as eligible_factory_id',
      'ef.factory_registration_no_new',
      'ef.factory_registration_no_old',
      'ef.source_factory_id',
      'ef.source_system',
      'ef.factory_name',
    );

  if (eligibleFactoryId === undefined && input.factoryId.trim()) {
    // The display registration may be stale; it must never select another factory.
    builder.where((identifierBuilder) => {
      identifierBuilder
        .where('ef.source_factory_id', input.factoryId.trim())
        .orWhere('ef.factory_registration_no_new', input.factoryId.trim())
        .orWhere('ef.factory_registration_no_old', input.factoryId.trim());
    });
  }

  applyDirectConnectionFactoryAccessFilter(builder, access);
  return builder as unknown as Knex.QueryBuilder<
    DirectConnectionFactoryRow,
    DirectConnectionFactoryRow[]
  >;
}

function applyDirectConnectionFactoryAccessFilter(
  builder: Knex.QueryBuilder,
  access: FactoryAccess,
): void {
  const { scope, regionalAccess } = access;
  const scopeValue = getAccessScopeValue(scope);
  if (scopeValue === 'ALL') return;
  if (scopeValue === 'OWN_FACTORY') {
    builder.whereExists(function assignedEligibleFactoryAccess() {
      this.select(db.raw('1'))
        .from(factoryAccessReadTable('f'))
        .whereNull('f.deleted_at')
        .where(function eligibleFactoryIdentity() {
          this.whereRaw('f.fid = ef.source_factory_id')
            .orWhereRaw('f.code = ef.source_factory_id')
            .orWhereRaw('f.fid = ef.factory_registration_no_new')
            .orWhereRaw('f.code = ef.factory_registration_no_new');
        });
      applyAssignedFactoryAccessFilter(this, access.actorUserId);
    });
    return;
  }
  if (scopeValue === 'FACTORY_TYPE_88') {
    applyFactoryType88Filter(builder, 'ef.factory_type_sequence');
    return;
  }
  if (!scope || typeof scope !== 'object') {
    builder.whereRaw('1 = 0');
    return;
  }

  const regionValues = resolveEffectiveRegionValues(scope, regionalAccess);
  const province = normalizeLocationValue(scope.province);
  const estateCode = getScopeEstateCode(scope);
  if (scope.scope === 'IN_REGION') {
    if (regionValues.length === 0) {
      builder.whereRaw('1 = 0');
      return;
    }
    builder.whereIn('p.region', regionValues);
    return;
  }
  if (scope.scope === 'IN_PROVINCE' && province) {
    builder.where('ef.province_name', province);
    return;
  }
  if (scope.scope === 'IN_ESTATE' && estateCode) {
    builder.where((estateBuilder) => {
      estateBuilder
        .where('ie.code', estateCode)
        .orWhereRaw('CAST(ie.id as varchar(32)) = ?', [estateCode]);
    });
    return;
  }
  builder.whereRaw('1 = 0');
}

function buildPreviousRequestQuery(
  factoryId: string,
  access: Pick<ListAccess, 'actorUserId' | 'scope' | 'regionalAccess'>,
): Knex.QueryBuilder<ConnectionRequestRow, ConnectionRequestRow[]> {
  const builder = buildBaseQuery(
    { factoryId },
    {
      ...access,
      useAssignedFactoryAccess: true,
      includeRequestOwnerAccess: true,
    },
  );
  if (
    !['ALL', 'OWN_FACTORY', 'IN_REGION', 'IN_PROVINCE', 'IN_ESTATE', 'FACTORY_TYPE_88'].includes(
      getAccessScopeValue(access.scope) ?? '',
    )
  ) {
    builder.whereRaw('1 = 0');
  }
  return builder.orderBy('created_at', 'desc').orderBy('id', 'desc');
}

export function buildRequestEditAccessQuery(
  id: number,
  access: ListAccess,
  connection: Knex | Knex.Transaction = db,
): Knex.QueryBuilder<ConnectionRequestRow, ConnectionRequestRow[]> {
  const builder = buildBaseQuery(
    {},
    {
      ...access,
      useAssignedFactoryAccess: true,
      includeRequestOwnerAccess: false,
    },
    connection,
  ).where('id', id);
  if (
    !['ALL', 'OWN_FACTORY', 'IN_REGION', 'IN_PROVINCE', 'IN_ESTATE', 'FACTORY_TYPE_88'].includes(
      getAccessScopeValue(access.scope) ?? '',
    )
  ) {
    builder.whereRaw('1 = 0');
  }
  return builder;
}

function buildRequestApprovalAccessQuery(
  id: number,
  access: ListAccess,
  connection: Knex | Knex.Transaction = db,
): Knex.QueryBuilder<ConnectionRequestRow, ConnectionRequestRow[]> {
  return buildRequestEditAccessQuery(
    id,
    {
      ...access,
      // Explicit ownership grants use current assignments, independently of profile regions.
      regionalAccess:
        getAccessScopeValue(access.scope) === 'OWN_FACTORY' ? undefined : access.regionalAccess,
    },
    connection,
  )
    .clearSelect()
    .select('id');
}

function buildBaseQuery(
  query: ListConnectionRequestsQuery,
  access: ListAccess,
  connection: Knex | Knex.Transaction = db,
): Knex.QueryBuilder<ConnectionRequestRow, ConnectionRequestRow[]> {
  const builder = connection<ConnectionRequestRow>('cems_wpms_connection_requests').whereNull(
    'deleted_at',
  );

  if (query.status) builder.where('status', query.status);
  if (query.requestType) builder.where('request_type', query.requestType);
  if (query.factoryId) builder.where('factory_id', query.factoryId);
  applyFactorySnapshotFilters(builder, query);
  if (query.stationId) {
    const stationId = query.stationId;
    builder.whereExists(function stationFilter() {
      this.select(db.raw('1'))
        .from('cems_wpms_measurement_points as mp')
        .whereRaw('mp.request_id = cems_wpms_connection_requests.id')
        .whereNull('mp.deleted_at')
        .where((pointBuilder) => {
          pointBuilder
            .where('mp.point_code', stationId)
            .orWhere('mp.point_name', stationId)
            .orWhereExists(function connectedPointAliasFilter() {
              this.select(db.raw('1'))
                .from('cems_wpms_connected_measurement_points as cmp')
                .whereNull('cmp.deleted_at')
                .whereRaw('cmp.factory_id = cems_wpms_connection_requests.factory_id')
                .where((connectedPointBuilder) => {
                  connectedPointBuilder
                    .where('cmp.point_code', stationId)
                    .orWhere('cmp.point_name', stationId);
                })
                .where((aliasBuilder) => {
                  aliasBuilder
                    .whereRaw('mp.point_code = cmp.point_code')
                    .orWhereRaw('mp.id = cmp.source_measurement_point_id');
                });
            });
        });
    });
  }
  const scopeValue = getAccessScopeValue(access.scope);
  if (scopeValue === 'OWN_FACTORY' && access.useAssignedFactoryAccess) {
    if (access.includeRequestOwnerAccess) {
      builder.where(function requestOwnerOrAssignedFactoryAccess() {
        this.where('created_by', access.actorUserId).orWhere(function assignedFactoryAccess() {
          applyAssignedRequestFactoryAccessFilter(this, access.actorUserId);
        });
      });
    } else {
      applyAssignedRequestFactoryAccessFilter(builder, access.actorUserId);
    }
  } else if (requiresAssignedRequestAccess(access.scope, access.regionalAccess)) {
    builder.where('created_by', access.actorUserId);
  }
  applyRequestPermissionLocationFilter(builder, access.scope, access.regionalAccess);
  applyRequestRegionalAccessFilter(builder, access.scope, access.regionalAccess);

  return builder.select(
    'id',
    'request_no',
    'submission_source',
    'request_type',
    'eligible_factory_id',
    'factory_id',
    'factory_name',
    'factory_registration_no',
    'industry_main_order',
    'industry_sub_order',
    'business_activity',
    'eia_assessment',
    'eia_other',
    'has_eia',
    'project_name',
    'address',
    'latitude',
    'longitude',
    'system_type',
    'status',
    'contact_name',
    'contact_phone',
    'contact_email',
    'contact_persons_json',
    'notification_emails_json',
    'officer_notification_emails_json',
    'information_provider_name',
    'information_provider_position',
    'remarks',
    'revision_reason',
    'officer_note',
    'connection_due_at',
    'confirmed_at',
    'verified_at',
    'created_by',
    'created_at',
    'updated_at',
  );
}

function applyRequestRegionalAccessFilter(
  builder: Knex.QueryBuilder,
  scope: AccessScope,
  regionalAccess: RegionalAccessDTO | null | undefined,
): void {
  if (
    ['ALL', 'FACTORY_TYPE_88', 'IN_REGION', 'IN_PROVINCE', 'IN_ESTATE'].includes(
      getAccessScopeValue(scope) ?? '',
    )
  )
    return;
  const regionValues = getRegionalFilterValues(regionalAccess);
  if (regionValues.length === 0) return;

  builder.whereExists(function regionalAccessFilter() {
    this.select(db.raw('1'))
      .from('cems_wpms_request_factory_snapshots as fs')
      .whereRaw('fs.request_id = cems_wpms_connection_requests.id')
      .whereNull('fs.deleted_at')
      .where((regionBuilder) => {
        regionBuilder
          .whereIn('fs.region_name', regionValues)
          .orWhereIn('fs.region_code', regionValues);
      });
  });
}

function getAccessScopeValue(scope: AccessScope): string | null | undefined {
  return scope && typeof scope === 'object' ? scope.scope : scope;
}

function requiresAssignedFactoryAccess(
  scope: AccessScope,
  _regionalAccess?: RegionalAccessDTO | null,
): boolean {
  const scopeValue = getAccessScopeValue(scope);
  if (scopeValue === 'ALL') return false;
  if (scopeValue === 'OWN_FACTORY') return true;
  return !['IN_REGION', 'IN_PROVINCE', 'IN_ESTATE', 'FACTORY_TYPE_88'].includes(scopeValue ?? '');
}

function requiresAssignedRequestAccess(
  scope: AccessScope,
  _regionalAccess?: RegionalAccessDTO | null,
): boolean {
  const scopeValue = getAccessScopeValue(scope);
  if (scopeValue === 'ALL') return false;
  if (scopeValue === 'OWN_FACTORY') return true;
  return !['IN_REGION', 'IN_PROVINCE', 'IN_ESTATE', 'FACTORY_TYPE_88'].includes(scopeValue ?? '');
}

function applyAssignedRequestFactoryAccessFilter(
  builder: Knex.QueryBuilder,
  actorUserId: number,
): void {
  builder.whereExists(function assignedRequestFactoryAccess() {
    this.select(db.raw('1'))
      .from(factoryAccessReadTable('f'))
      .leftJoin('eligible_factories as ef', function joinEligibleFactory() {
        this.on(function joinFactoryIdentifiers() {
          this.on('f.code', '=', 'ef.factory_registration_no_new')
            .orOn('f.fid', '=', 'ef.factory_registration_no_new')
            .orOn('f.fid', '=', 'ef.source_factory_id')
            .orOn('f.code', '=', 'ef.source_factory_id');
        }).andOnNull('ef.deleted_at');
      })
      .whereNull('f.deleted_at')
      .where(function requestFactoryIdentifier() {
        this.whereRaw('f.fid = cems_wpms_connection_requests.factory_id')
          .orWhereRaw('f.code = cems_wpms_connection_requests.factory_id')
          .orWhereRaw('ef.id = cems_wpms_connection_requests.eligible_factory_id')
          .orWhereRaw('ef.source_factory_id = cems_wpms_connection_requests.factory_id')
          .orWhereRaw('ef.factory_registration_no_new = cems_wpms_connection_requests.factory_id')
          .orWhereRaw('ef.factory_registration_no_old = cems_wpms_connection_requests.factory_id');
      });
    applyAssignedFactoryAccessFilter(this, actorUserId);
  });
}

function applyFactoryRegionalAccessFilter(
  builder: Knex.QueryBuilder,
  scope: AccessScope,
  regionalAccess: RegionalAccessDTO | null | undefined,
): void {
  if (
    ['ALL', 'FACTORY_TYPE_88', 'IN_REGION', 'IN_PROVINCE', 'IN_ESTATE'].includes(
      getAccessScopeValue(scope) ?? '',
    )
  )
    return;
  const regionValues = getRegionalFilterValues(regionalAccess);
  if (regionValues.length === 0) return;
  builder.whereIn('p.region', regionValues);
}

function applyFactoryPermissionLocationFilter(
  builder: Knex.QueryBuilder,
  scope: AccessScope,
  regionalAccess?: RegionalAccessDTO | null,
): void {
  const scopeValue = getAccessScopeValue(scope);
  if (scopeValue === 'FACTORY_TYPE_88') {
    applyFactoryType88Filter(builder, 'ef.factory_type_sequence');
    return;
  }
  if (!scope || typeof scope !== 'object') {
    if (scopeValue === 'IN_REGION' || scopeValue === 'IN_PROVINCE' || scopeValue === 'IN_ESTATE') {
      builder.whereRaw('1 = 0');
    }
    return;
  }
  const regionValues = resolveEffectiveRegionValues(scope, regionalAccess);
  const province = normalizeLocationValue(scope.province);
  const estateCode = getScopeEstateCode(scope);

  if (scope.scope === 'IN_REGION') {
    if (regionValues.length === 0) {
      builder.whereRaw('1 = 0');
      return;
    }
    builder.whereIn('p.region', regionValues);
  }

  if (scope.scope === 'IN_PROVINCE') {
    if (!province) {
      builder.whereRaw('1 = 0');
      return;
    }
    builder.where('p.name_th', province);
  }

  if (scope.scope === 'IN_ESTATE') {
    if (!estateCode) {
      builder.whereRaw('1 = 0');
      return;
    }
    builder.where((estateBuilder) => {
      estateBuilder
        .where('ie.code', estateCode)
        .orWhereRaw('CAST(ie.id as varchar(32)) = ?', [estateCode]);
    });
  }
}

function applyRequestPermissionLocationFilter(
  builder: Knex.QueryBuilder,
  scope: AccessScope,
  regionalAccess?: RegionalAccessDTO | null,
): void {
  const scopeValue = getAccessScopeValue(scope);
  if (scopeValue === 'FACTORY_TYPE_88') {
    builder.whereExists(function factoryType88RequestScope() {
      this.select(db.raw('1'))
        .from('cems_wpms_request_factory_snapshots as fs')
        .whereRaw('fs.request_id = cems_wpms_connection_requests.id')
        .whereNull('fs.deleted_at');
      applyFactoryType88Filter(this, 'fs.factory_main_type_code');
    });
    return;
  }
  if (!scope || typeof scope !== 'object') {
    if (scopeValue === 'IN_REGION' || scopeValue === 'IN_PROVINCE' || scopeValue === 'IN_ESTATE') {
      builder.whereRaw('1 = 0');
    }
    return;
  }
  const regionValues = resolveEffectiveRegionValues(scope, regionalAccess);
  const province = normalizeLocationValue(scope.province);
  const estateCode = getScopeEstateCode(scope);
  if (scope.scope !== 'IN_REGION' && scope.scope !== 'IN_PROVINCE' && scope.scope !== 'IN_ESTATE') {
    return;
  }
  if (scope.scope === 'IN_REGION' && regionValues.length === 0) {
    builder.whereRaw('1 = 0');
    return;
  }
  if (scope.scope === 'IN_PROVINCE' && !province) {
    builder.whereRaw('1 = 0');
    return;
  }
  if (scope.scope === 'IN_ESTATE' && !estateCode) {
    builder.whereRaw('1 = 0');
    return;
  }

  builder.whereExists(function permissionLocationFilter() {
    this.select(db.raw('1'))
      .from('cems_wpms_request_factory_snapshots as fs')
      .whereRaw('fs.request_id = cems_wpms_connection_requests.id')
      .whereNull('fs.deleted_at');

    if (scope.scope === 'IN_REGION' && regionValues.length > 0) {
      this.where((regionBuilder) => {
        regionBuilder
          .whereIn('fs.region_name', regionValues)
          .orWhereIn('fs.region_code', regionValues);
      });
    }

    if (scope.scope === 'IN_PROVINCE' && province) {
      this.where((provinceBuilder) => {
        provinceBuilder.where('fs.province_name', province).orWhere('fs.province_code', province);
      });
    }

    if (scope.scope === 'IN_ESTATE' && estateCode) {
      this.where('fs.industrial_estate_code', estateCode);
    }
  });
}

function getRegionalFilterValues(regionalAccess: RegionalAccessDTO | null | undefined): string[] {
  const values = regionalAccess?.regions ?? [];
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}

function normalizeLocationValue(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim();
  return trimmed && trimmed.toLowerCase() !== 'all' ? trimmed : null;
}

function resolveEffectiveRegionValues(
  scope: AccessScope,
  regionalAccess?: RegionalAccessDTO | null,
): string[] {
  if (!scope || typeof scope !== 'object' || scope.scope !== 'IN_REGION') return [];
  return resolveAssignedRegions(scope.region, regionalAccess);
}

function getScopeEstateCode(scope: PermissionScopeDetails): string | null {
  const estateCode = Reflect.get(scope as unknown as Record<string, unknown>, 'estateCode');
  if (typeof estateCode === 'string') return normalizeLocationValue(estateCode);

  const legacyEstateCode = Reflect.get(
    scope as unknown as Record<string, unknown>,
    'industrialEstateCode',
  );
  if (typeof legacyEstateCode === 'string') return normalizeLocationValue(legacyEstateCode);

  const estate = Reflect.get(scope as unknown as Record<string, unknown>, 'estate');
  if (typeof estate === 'string') return normalizeLocationValue(estate);

  const estateId = Reflect.get(scope as unknown as Record<string, unknown>, 'estateId');
  if (typeof estateId === 'string') return normalizeLocationValue(estateId);
  if (typeof estateId === 'number' && Number.isFinite(estateId)) return String(estateId);

  const legacyEstateId = Reflect.get(
    scope as unknown as Record<string, unknown>,
    'industrialEstateId',
  );
  if (typeof legacyEstateId === 'string') return normalizeLocationValue(legacyEstateId);
  if (typeof legacyEstateId === 'number' && Number.isFinite(legacyEstateId)) {
    return String(legacyEstateId);
  }
  return null;
}

function applyFactorySnapshotFilters(
  builder: Knex.QueryBuilder<ConnectionRequestRow, ConnectionRequestRow[]>,
  query: ListConnectionRequestsQuery,
): void {
  const filters = {
    regionName: query.regionName,
    provinceName: query.provinceName,
    districtName: query.districtName,
    subdistrictName: query.subdistrictName,
    industrialEstateName: query.industrialEstateName,
    factoryMainTypeCode: query.factoryMainTypeCode,
  };
  const hasFilter = Object.values(filters).some((value) => Boolean(value));
  if (!hasFilter) return;

  builder.whereExists(function factorySnapshotFilter() {
    this.select(db.raw('1'))
      .from('cems_wpms_request_factory_snapshots as fs')
      .whereRaw('[fs].[request_id] = [cems_wpms_connection_requests].[id]')
      .whereNull('fs.deleted_at');

    if (filters.regionName) this.where('fs.region_name', filters.regionName);
    if (filters.provinceName) this.where('fs.province_name', filters.provinceName);
    if (filters.districtName) this.where('fs.district_name', filters.districtName);
    if (filters.subdistrictName) this.where('fs.subdistrict_name', filters.subdistrictName);
    if (filters.industrialEstateName) {
      this.where('fs.industrial_estate_name', filters.industrialEstateName);
    }
    if (filters.factoryMainTypeCode) {
      this.where('fs.factory_main_type_code', filters.factoryMainTypeCode);
    }
  });
}

function resolveFactoryRegistrationIdentity(row: {
  fid?: string;
  code?: string;
  source_system?: string | null;
  source_factory_id?: string | null;
  factory_registration_no_new?: string | null;
  factory_registration_no_old?: string | null;
}): { newRegistrationNo: string; oldRegistrationNo: string | null } {
  const sourceFactoryId = row.source_factory_id?.trim();
  const factoryId = row.fid?.trim();
  const storedNew = row.factory_registration_no_new?.trim();
  const masterRegistration = row.code?.trim();
  const newRegistrationNo =
    row.source_system === 'diw.fac_import' &&
    sourceFactoryId &&
    /^\d{14}$/.test(sourceFactoryId) &&
    (!storedNew || !/^\d{14}$/.test(storedNew))
      ? sourceFactoryId
      : storedNew ||
        (factoryId && /^\d{14}$/.test(factoryId) ? factoryId : masterRegistration) ||
        '';
  // Legacy direct selections put DISPFACREG in the new column. Retain it as display data.
  const legacyDisplay =
    row.source_system === 'diw.fac_import' && storedNew !== newRegistrationNo ? storedNew : null;
  const oldRegistrationNo =
    row.factory_registration_no_old?.trim() ||
    legacyDisplay ||
    (masterRegistration && masterRegistration !== newRegistrationNo ? masterRegistration : null);
  return { newRegistrationNo, oldRegistrationNo: oldRegistrationNo || null };
}

function toFactorySummaryDTO(
  row: FactoryRow,
  includeEiaOther = isCanonicalFactoryProfilesEnabled(),
): FactorySummaryDTO {
  const { factoryClass, factorySubclass } = splitFactoryTypeSequence(row.factory_type_sequence);
  const environmentalAssessment = resolveStoredConnectionRequestEia({
    eiaAssessment: row.eia_assessment,
    eiaOther: row.eia_other,
    hasEia: row.has_eia,
  });
  const hasEia = environmentalAssessment.hasEia;
  const isEligible = row.eligible_factory_id !== null && row.eligible_factory_id !== undefined;
  const industrialArea = toIndustrialArea(row.industrial_estate_code, row.industrial_estate_name);
  const registration = resolveFactoryRegistrationIdentity(row);
  return {
    id: row.id === null ? null : Number(row.id),
    eligibleFactoryId: toNullableNumber(row.eligible_factory_id),
    factoryId: row.source_system === 'diw.fac_import' ? registration.newRegistrationNo : row.fid,
    factoryName: row.name,
    ...registration,
    industryType: row.system_detail,
    industryMainOrder: factoryClass ?? TEMPORARY_FACTORY_TEXT,
    industrySubOrder: factorySubclass ?? TEMPORARY_FACTORY_TEXT,
    businessActivity: row.business_activity,
    eia: environmentalAssessment.eia,
    ...(includeEiaOther ? { eiaOther: environmentalAssessment.eiaOther } : {}),
    hasEia,
    projectName: row.project_name ?? null,
    address: row.address,
    latitude: nullableValueToString(row.latitude),
    longitude: nullableValueToString(row.longitude),
    regionCode: row.province_region,
    regionName: row.province_region,
    provinceCode: row.province_id,
    provinceName: row.province_name,
    province: row.province_name,
    districtCode: null,
    districtName: null,
    industrialAreaType: industrialArea.type,
    industrialAreaTypeLabel: industrialArea.label,
    industrialEstateCode: row.industrial_estate_code,
    industrialEstateName: row.industrial_estate_name,
    isEligible,
    eligibilityStatus: isEligible ? 'เข้าข่าย' : 'ไม่เข้าข่าย',
    isActive: toNullableBoolean(row.is_active) ?? false,
  };
}

function toIndustrialArea(
  industrialEstateCode: string | null,
  industrialEstateName: string | null,
): {
  type: 'INDUSTRIAL_ESTATE' | 'OUTSIDE_INDUSTRIAL_ESTATE';
  label: 'ในนิคมอุตสาหกรรม' | 'นอกนิคมอุตสาหกรรม';
} {
  return industrialEstateCode || industrialEstateName
    ? { type: 'INDUSTRIAL_ESTATE', label: 'ในนิคมอุตสาหกรรม' }
    : { type: 'OUTSIDE_INDUSTRIAL_ESTATE', label: 'นอกนิคมอุตสาหกรรม' };
}

function toFactoryGeneralDTO(row: FactoryGeneralRow): FactoryGeneralDTO {
  const { factoryClass, factorySubclass } = splitFactoryTypeSequence(row.factory_type_sequence);
  const registration = resolveFactoryRegistrationIdentity(row);
  return {
    id: row.id === null ? null : Number(row.id),
    factoryId: row.source_system === 'diw.fac_import' ? registration.newRegistrationNo : row.fid,
    factoryName: row.name,
    ...registration,
    industryType: row.system_detail,
    industryMainOrder: factoryClass ?? TEMPORARY_FACTORY_TEXT,
    industrySubOrder: factorySubclass ?? TEMPORARY_FACTORY_TEXT,
    businessActivity: row.business_activity,
    eia: isCanonicalFactoryProfilesEnabled()
      ? resolveStoredConnectionRequestEia({
          eiaAssessment: row.eia_assessment ?? null,
          eiaOther: row.eia_other ?? null,
          hasEia: row.has_eia,
        }).eia
      : toNullableBoolean(row.has_eia) === null
        ? TEMPORARY_EIA_LABEL
        : toNullableBoolean(row.has_eia)
          ? 'มี'
          : 'ไม่มี',
    ...(isCanonicalFactoryProfilesEnabled()
      ? { eiaOther: row.eia_assessment === 'อื่นๆ' ? (row.eia_other ?? null) : null }
      : {}),
    projectName: isCanonicalFactoryProfilesEnabled()
      ? (row.project_name ?? null)
      : TEMPORARY_FACTORY_TEXT,
    address: row.address,
    latitude: nullableValueToString(row.latitude),
    longitude: nullableValueToString(row.longitude),
    province: row.province_name,
    juristicId: row.juristic_id,
    juristicName: row.juristic_name,
    industrialEstateName: row.industrial_estate_name,
    systemId: toNullableNumber(row.system_id),
    systemDetail: row.system_detail,
    verifyStatus: toNullableNumber(row.verify_status),
    authorizeStart: toNullableDateString(row.authorize_start),
    authorizeEnd: toNullableDateString(row.authorize_end),
    operationStatus: row.operation_status,
    capitalAmount: toNullableNumber(row.capital_amount),
    machineryHorsepower: toNullableNumber(row.machinery_horsepower),
    productionCapacity: row.production_capacity,
    wastewaterDischargeInfo: row.wastewater_discharge_info,
    boilerCount: toNullableNumber(row.boiler_count),
    boilerSizeEach: row.boiler_size_each,
    fuelUsed: row.fuel_used,
    hasEia: toNullableBoolean(row.has_eia),
    isEligible: row.eligible_factory_id !== null && row.eligible_factory_id !== undefined,
    eligibleFactoryId: toNullableNumber(row.eligible_factory_id),
    formDefaults: {
      factoryId: row.source_system === 'diw.fac_import' ? registration.newRegistrationNo : row.fid,
      factoryName: row.name,
      factoryRegistrationNo: registration.oldRegistrationNo ?? registration.newRegistrationNo,
    },
  };
}

function toConnectedFactoryGeneralDTO(row: FactoryRow): FactoryGeneralDTO {
  const summary = toFactorySummaryDTO(row);
  return {
    ...summary,
    eligibleFactoryId: summary.eligibleFactoryId ?? null,
    juristicId: null,
    juristicName: null,
    industrialEstateName: summary.industrialEstateName ?? null,
    systemId: null,
    systemDetail: summary.industryType,
    verifyStatus: null,
    authorizeStart: null,
    authorizeEnd: null,
    operationStatus: null,
    capitalAmount: null,
    machineryHorsepower: null,
    productionCapacity: null,
    wastewaterDischargeInfo: null,
    boilerCount: null,
    boilerSizeEach: null,
    fuelUsed: null,
    hasEia: summary.hasEia ?? null,
    formDefaults: {
      factoryId: summary.factoryId,
      factoryName: summary.factoryName,
      factoryRegistrationNo: summary.oldRegistrationNo ?? summary.newRegistrationNo,
    },
  };
}

function splitFactoryTypeSequence(value: string | null): {
  factoryClass: string | null;
  factorySubclass: string | null;
} {
  if (!value) return { factoryClass: null, factorySubclass: null };
  const [factoryClass, factorySubclass] = value.split(' / ', 2);
  const normalizedFactoryClass = normalizeFactoryMainTypeCode(factoryClass);
  const normalizedFactorySubclass =
    factorySubclass
      ?.split(/[,\s/|;]+/)
      .map(normalizeFactoryMainTypeCode)
      .filter((code): code is string => Boolean(code && code !== normalizedFactoryClass))
      .join(',') || null;

  return {
    factoryClass: normalizedFactoryClass,
    factorySubclass: normalizedFactorySubclass,
  };
}

function normalizeFactoryMainTypeCode(value: string | null | undefined): string | null {
  const text = value?.trim();
  if (!text) return null;
  const digits = text.replace(/\D/g, '');
  if (!digits) {
    return text.length > FACTORY_TYPE_CODE_LENGTH
      ? text.slice(-FACTORY_TYPE_CODE_LENGTH)
      : text.padStart(FACTORY_TYPE_CODE_LENGTH, '0');
  }
  return digits.slice(-FACTORY_TYPE_CODE_LENGTH).padStart(FACTORY_TYPE_CODE_LENGTH, '0');
}

function isString(value: string | null): value is string {
  return value !== null;
}

function normalizeLookupText(value: string | null | undefined): string | null {
  const text = value?.trim();
  return text ? text : null;
}

function normalizeEmailList(values: string[]): string[] {
  const emails = new Set<string>();
  values.forEach((value) => {
    const email = value.trim();
    if (email) emails.add(email);
  });
  return [...emails];
}

function isTuple(value: [string, string] | null): value is [string, string] {
  return value !== null;
}

async function findByIdInTransaction(
  trx: Knex.Transaction,
  id: number,
): Promise<ConnectionRequestDTO | null> {
  const row = await trx<ConnectionRequestRow>('cems_wpms_connection_requests')
    .where('id', id)
    .whereNull('deleted_at')
    .first();
  return row ? hydrate(row, trx) : null;
}

async function hydrate(
  row: ConnectionRequestRow,
  trx?: Knex.Transaction,
): Promise<ConnectionRequestDTO> {
  const executor = trx ?? db;
  const requestId = Number(row.id);
  const pointQuery = executor<MeasurementPointRow>('cems_wpms_measurement_points')
    .where('request_id', requestId)
    .whereNull('deleted_at')
    .orderBy('id', 'asc');
  const historyQuery = executor<StatusHistoryRow>('cems_wpms_request_status_history')
    .leftJoin(
      'users as changed_by_user',
      'changed_by_user.id',
      'cems_wpms_request_status_history.changed_by',
    )
    .where('request_id', requestId)
    .select(
      'cems_wpms_request_status_history.id',
      'cems_wpms_request_status_history.request_id',
      'cems_wpms_request_status_history.status',
      'cems_wpms_request_status_history.note',
      'cems_wpms_request_status_history.changed_by',
      'cems_wpms_request_status_history.changed_at',
      'changed_by_user.username as changed_by_username',
      'changed_by_user.prename_th as changed_by_prename_th',
      'changed_by_user.first_name as changed_by_first_name',
      'changed_by_user.last_name as changed_by_last_name',
    )
    .orderBy('cems_wpms_request_status_history.changed_at', 'asc')
    .orderBy('cems_wpms_request_status_history.id', 'asc');
  const snapshotQuery = executor<RequestFactorySnapshotRow>('cems_wpms_request_factory_snapshots')
    .where('request_id', requestId)
    .whereNull('deleted_at')
    .first();
  // One MSSQL transaction shares one connection. Parallel reads can leave a
  // sibling request running when a failed read triggers rollback, leaking locks.
  const [pointRows, historyRows, snapshotRow] = trx
    ? ([await pointQuery, await historyQuery, await snapshotQuery] as const)
    : await Promise.all([pointQuery, historyQuery, snapshotQuery]);

  return toConnectionRequestDTO(row, pointRows, historyRows, snapshotRow ?? null);
}

function hydrateMany(rows: ConnectionRequestRow[]): Promise<ConnectionRequestDTO[]> {
  return loadInBatches(rows, hydrateRequestBatch);
}

async function hydrateRequestBatch(rows: ConnectionRequestRow[]): Promise<ConnectionRequestDTO[]> {
  const requestIds = rows.map((row) => Number(row.id));
  const [pointRows, historyRows, snapshotRows] = await Promise.all([
    db<MeasurementPointRow>('cems_wpms_measurement_points')
      .whereIn('request_id', requestIds)
      .whereNull('deleted_at')
      .orderBy('request_id', 'asc')
      .orderBy('id', 'asc'),
    db<StatusHistoryRow>('cems_wpms_request_status_history')
      .leftJoin(
        'users as changed_by_user',
        'changed_by_user.id',
        'cems_wpms_request_status_history.changed_by',
      )
      .whereIn('request_id', requestIds)
      .select(
        'cems_wpms_request_status_history.id',
        'cems_wpms_request_status_history.request_id',
        'cems_wpms_request_status_history.status',
        'cems_wpms_request_status_history.note',
        'cems_wpms_request_status_history.changed_by',
        'cems_wpms_request_status_history.changed_at',
        'changed_by_user.username as changed_by_username',
        'changed_by_user.prename_th as changed_by_prename_th',
        'changed_by_user.first_name as changed_by_first_name',
        'changed_by_user.last_name as changed_by_last_name',
      )
      .orderBy('cems_wpms_request_status_history.request_id', 'asc')
      .orderBy('cems_wpms_request_status_history.changed_at', 'asc')
      .orderBy('cems_wpms_request_status_history.id', 'asc'),
    db<RequestFactorySnapshotRow>('cems_wpms_request_factory_snapshots')
      .whereIn('request_id', requestIds)
      .whereNull('deleted_at'),
  ]);

  const pointsByRequestId = groupRowsByRequestId(pointRows);
  const historyByRequestId = groupRowsByRequestId(historyRows);
  const snapshotsByRequestId = new Map(
    snapshotRows.map((snapshot) => [Number(snapshot.request_id), snapshot]),
  );

  return rows.map((row) => {
    const requestId = Number(row.id);
    return toConnectionRequestDTO(
      row,
      pointsByRequestId.get(requestId) ?? [],
      historyByRequestId.get(requestId) ?? [],
      snapshotsByRequestId.get(requestId) ?? null,
    );
  });
}

function groupRowsByRequestId<T extends { request_id: number | string }>(
  rows: T[],
): Map<number, T[]> {
  const grouped = new Map<number, T[]>();
  rows.forEach((row) => {
    const requestId = Number(row.request_id);
    grouped.set(requestId, [...(grouped.get(requestId) ?? []), row]);
  });
  return grouped;
}

function toConnectionRequestDTO(
  row: ConnectionRequestRow,
  pointRows: MeasurementPointRow[],
  historyRows: StatusHistoryRow[],
  snapshotRow: RequestFactorySnapshotRow | null = null,
): ConnectionRequestDTO {
  const statusTimeline = buildStatusHistoryTimeline(historyRows);
  const environmentalAssessment = resolveStoredConnectionRequestEia({
    eiaAssessment: row.eia_assessment,
    eiaOther: row.eia_other,
    hasEia: row.has_eia,
  });
  return {
    id: Number(row.id),
    eligibleFactoryId: toNullableNumber(row.eligible_factory_id),
    requestNo: row.request_no,
    submissionSource: row.submission_source ?? CONNECTION_REQUEST_SUBMISSION_SOURCE.OPERATOR_FORM,
    requestType: row.request_type ?? CONNECTION_REQUEST_TYPE.NEW_CONNECTION,
    requestTypeLabel:
      CONNECTION_REQUEST_TYPE_LABELS[row.request_type ?? CONNECTION_REQUEST_TYPE.NEW_CONNECTION],
    factoryId: row.factory_id,
    factoryName: row.factory_name,
    factoryRegistrationNo: row.factory_registration_no,
    industryMainOrder: row.industry_main_order,
    industryMainOrderLabel: snapshotRow?.factory_main_type_label ?? null,
    industrySubOrder: row.industry_sub_order,
    businessActivity: row.business_activity,
    eia: environmentalAssessment.eia,
    eiaOther: environmentalAssessment.eiaOther,
    hasEia: environmentalAssessment.hasEia,
    projectName: row.project_name,
    address: row.address,
    regionCode: snapshotRow?.region_code ?? null,
    regionName: snapshotRow?.region_name ?? null,
    provinceCode: snapshotRow?.province_code ?? null,
    provinceName: snapshotRow?.province_name ?? null,
    districtCode: snapshotRow?.district_code ?? null,
    districtName: snapshotRow?.district_name ?? null,
    subdistrictCode: snapshotRow?.subdistrict_code ?? null,
    subdistrictName: snapshotRow?.subdistrict_name ?? null,
    industrialEstateCode: snapshotRow?.industrial_estate_code ?? null,
    industrialEstateName: snapshotRow?.industrial_estate_name ?? null,
    latitude: toNullableNumber(row.latitude),
    longitude: toNullableNumber(row.longitude),
    systemType: row.system_type,
    status: row.status,
    statusLabel: CONNECTION_REQUEST_STATUS_LABELS[row.status],
    contactName: row.contact_name,
    contactPhone: row.contact_phone,
    contactEmail: row.contact_email,
    contactPersons: toContactPersons(row),
    notificationEmails: toNotificationEmails(row),
    officerNotificationEmails: toOfficerNotificationEmails(row),
    informationProviderName: row.information_provider_name,
    informationProviderPosition: row.information_provider_position,
    remarks: row.remarks,
    revisionReason: row.revision_reason,
    officerNote: row.officer_note,
    connectionDueAt: toNullableIsoString(row.connection_due_at),
    confirmedAt: toNullableIsoString(row.confirmed_at),
    verifiedAt: toNullableIsoString(row.verified_at),
    measurementPoints: pointRows.map(toMeasurementPointDTO),
    statusHistory: statusTimeline.statusHistory,
    statusDurationSummary: statusTimeline.statusDurationSummary,
    createdBy: Number(row.created_by),
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  };
}

/** Snapshot columns exist even when clients omit the optional split-name input fields. */
async function normalizeRequestFactoryAreaNames<T extends CreateConnectionRequestInput>(
  input: T,
): Promise<T> {
  return normalizeFactoryAreaNamesForWrite({
    ...input,
    provinceName: input.provinceName ?? null,
    districtName: input.districtName ?? null,
    subdistrictName: input.subdistrictName ?? null,
  });
}

function toRequestRow(input: CreateConnectionRequestInput): Record<string, unknown> {
  const hasEia = input.eia ? deriveHasEiaFromAssessment(input.eia) : (input.hasEia ?? null);
  return {
    eligible_factory_id: input.eligibleFactoryId ?? null,
    factory_id: input.factoryId,
    factory_name: input.factoryName,
    factory_registration_no: input.factoryRegistrationNo,
    industry_main_order: input.industryMainOrder ?? null,
    industry_sub_order: input.industrySubOrder ?? null,
    business_activity: input.businessActivity ?? null,
    eia_assessment: input.eia ?? null,
    eia_other: input.eia === 'อื่นๆ' ? (input.eiaOther ?? null) : null,
    has_eia: hasEia,
    project_name: input.projectName ?? null,
    address: withProvinceInFactoryAddress(input.address, input.provinceName) ?? null,
    latitude: input.latitude ?? null,
    longitude: input.longitude ?? null,
    system_type: input.systemType,
    contact_name: input.contactName,
    contact_phone: input.contactPhone,
    contact_email: input.contactEmail ?? null,
    contact_persons_json:
      input.contactPersons && input.contactPersons.length > 0
        ? JSON.stringify(input.contactPersons)
        : null,
    notification_emails_json:
      input.notificationEmails && input.notificationEmails.length > 0
        ? JSON.stringify(input.notificationEmails)
        : null,
    officer_notification_emails_json:
      input.officerNotificationEmails && input.officerNotificationEmails.length > 0
        ? JSON.stringify(input.officerNotificationEmails)
        : null,
    information_provider_name: input.informationProviderName ?? null,
    information_provider_position: input.informationProviderPosition ?? null,
    remarks: input.remarks ?? null,
  };
}

export function toRequestRowForTests(input: CreateConnectionRequestInput): Record<string, unknown> {
  return toRequestRow(input);
}

async function upsertFactorySnapshot(
  trx: Knex.Transaction,
  requestId: number,
  input: CreateConnectionRequestInput,
  actorUserId: number,
): Promise<void> {
  const source = await findFactorySnapshotSource(trx, input);
  const snapshotRow = toFactorySnapshotInsertRow(requestId, input, source, actorUserId);

  await trx('cems_wpms_request_factory_snapshots')
    .where('request_id', requestId)
    .whereNull('deleted_at')
    .update({
      deleted_at: trx.fn.now(),
      updated_by: actorUserId,
      updated_at: trx.fn.now(),
    });

  await trx('cems_wpms_request_factory_snapshots').insert(snapshotRow);
}

async function findFactorySnapshotSource(
  trx: Knex.Transaction,
  input: CreateConnectionRequestInput,
): Promise<FactorySnapshotSourceRow | null> {
  return (
    (await trx<FactorySnapshotSourceRow>(factoryProfileReadTable('eligible_factories', 'ef'))
      .leftJoin('provinces as p', 'p.name_th', 'ef.province_name')
      .leftJoin('industrial_estates as ie', 'ie.name_th', 'ef.industrial_estate_name')
      .whereNull('ef.deleted_at')
      .where((builder) => {
        if (input.eligibleFactoryId !== undefined && input.eligibleFactoryId !== null) {
          builder.where('ef.id', input.eligibleFactoryId);
          return;
        }
        builder
          .where('ef.source_factory_id', input.factoryId)
          .orWhere('ef.factory_registration_no_new', input.factoryId)
          .orWhere('ef.factory_registration_no_old', input.factoryRegistrationNo)
          .orWhere('ef.factory_registration_no_new', input.factoryRegistrationNo);
      })
      .select(
        'p.id as province_id',
        'ef.province_name as province_name',
        'p.region as province_region',
        'ie.code as industrial_estate_code',
        'ef.industrial_estate_name as industrial_estate_name',
      )
      .first()) ?? null
  );
}

function toFactorySnapshotInsertRow(
  requestId: number,
  input: CreateConnectionRequestInput,
  source: FactorySnapshotSourceRow | null,
  actorUserId: number,
): Record<string, unknown> {
  const submittedProvince = normalizeLookupText(input.provinceName)?.replace(/^จังหวัด\s*/u, '');
  const sourceProvince = normalizeLookupText(source?.province_name)?.replace(/^จังหวัด\s*/u, '');
  const hasRecordedGeography =
    [
      input.provinceCode,
      input.districtCode,
      input.subdistrictCode,
      input.districtName,
      input.subdistrictName,
    ].some((value) => normalizeLookupText(value) != null) ||
    /(?:ตำบล|อำเภอ|แขวง|เขต|จังหวัด|กรุงเทพมหานคร|(?:^|\s)[ตอจ]\.)/u.test(input.address ?? '');
  // Supporting master geography must not replace a recorded but unresolved historical location.
  const sourceMatchesProvince = submittedProvince
    ? submittedProvince === sourceProvince
    : !hasRecordedGeography;
  const regionName =
    input.regionName ?? (sourceMatchesProvince ? (source?.province_region ?? null) : null);
  return {
    request_id: requestId,
    region_code: input.regionCode ?? regionName,
    region_name: regionName,
    province_code:
      input.provinceCode ?? (sourceMatchesProvince ? (source?.province_id ?? null) : null),
    province_name:
      normalizeLookupText(input.provinceName) ??
      (sourceMatchesProvince ? (source?.province_name ?? null) : null),
    district_code: input.districtCode ?? null,
    district_name: input.districtName ?? null,
    subdistrict_code: input.subdistrictCode ?? null,
    subdistrict_name: input.subdistrictName ?? null,
    industrial_estate_code: input.industrialEstateCode ?? source?.industrial_estate_code ?? null,
    industrial_estate_name: input.industrialEstateName ?? source?.industrial_estate_name ?? null,
    factory_main_type_code: input.industryMainOrder ?? null,
    factory_main_type_label: input.industryMainOrderLabel ?? null,
    created_by: actorUserId,
    updated_by: actorUserId,
  };
}

interface ResubmittedPointPlan {
  point: MeasurementPointInput;
  existingId?: number;
  existingName?: string;
}

/** Resolve read-only codes against persisted ownership while the request is locked. */
async function planResubmittedMeasurementPoints(
  trx: Knex.Transaction,
  requestId: number,
  input: CreateConnectionRequestInput,
): Promise<ResubmittedPointPlan[]> {
  if (input.requestType === CONNECTION_REQUEST_TYPE.ADD_PARAMETER) {
    return input.measurementPoints.map((point) => ({ point }));
  }
  const current = await trx<MeasurementPointRow>('cems_wpms_measurement_points')
    .where('request_id', requestId)
    .whereNull('deleted_at')
    .forUpdate()
    .select('id', 'point_name', 'point_code', 'point_code_assignment_mode');
  const assigned = current.filter((point) => point.point_code?.trim());
  if (assigned.length === 0) {
    return input.measurementPoints.map((point) => ({ point: { ...point, pointCode: null } }));
  }

  const usedIds = new Set<number>();
  const plan: ResubmittedPointPlan[] = [];
  for (const [index, point] of input.measurementPoints.entries()) {
    const code = normalizePointCode(point.pointCode ?? '');
    let matches = code
      ? assigned.filter((stored) => normalizePointCode(stored.point_code ?? '') === code)
      : assigned.filter(
          (stored) =>
            stored.point_name.trim().toLowerCase() === point.pointName.trim().toLowerCase(),
        );
    if (
      !code &&
      matches.length === 0 &&
      current.length === 1 &&
      input.measurementPoints.length === 1
    ) {
      matches = assigned;
    }
    if (
      (code && matches.length !== 1) ||
      matches.length > 1 ||
      (matches.length === 1 && usedIds.has(Number(matches[0].id)))
    ) {
      throw new BadRequestError(
        'Assigned measurement point codes cannot be changed during resubmission',
        {
          path: `measurementPoints.${index}.pointCode`,
          reason: 'POINT_CODE_READ_ONLY',
        },
      );
    }
    const stored = matches[0];
    if (!stored) {
      plan.push({ point: { ...point, pointCode: null } });
      continue;
    }
    const existingId = Number(stored.id);
    const storedCode = normalizePointCode(stored.point_code ?? '');
    const reservation = await trx('cems_wpms_point_code_registry')
      .where('normalized_point_code', storedCode)
      .forUpdate()
      .first('source_request_id', 'source_measurement_point_id', 'assignment_mode');
    if (
      !reservation ||
      Number(reservation.source_request_id) !== requestId ||
      Number(reservation.source_measurement_point_id) !== existingId ||
      (stored.point_code_assignment_mode &&
        reservation.assignment_mode !== stored.point_code_assignment_mode)
    ) {
      throw new ConflictError(
        'Measurement point code reservation does not match its source point',
        {
          path: `measurementPoints.${index}.pointCode`,
          reason: 'POINT_CODE_RESERVATION_MISMATCH',
          requestId,
          measurementPointId: existingId,
          pointCode: storedCode,
        },
      );
    }
    usedIds.add(existingId);
    plan.push({
      existingId,
      existingName: stored.point_name,
      point: { ...point, pointCode: stored.point_code },
    });
  }
  // Known unassigned points may remain while an assigned point is explicitly removed.
  // Only unmatched new names are ambiguous with a renamed assigned point.
  const hasUnidentifiedPoint = plan.some(
    ({ existingId, point }) =>
      existingId === undefined &&
      !current.some(
        (stored) =>
          !stored.point_code?.trim() &&
          stored.point_name.trim().toLowerCase() === point.pointName.trim().toLowerCase(),
      ),
  );
  if (usedIds.size < assigned.length && hasUnidentifiedPoint) {
    throw new BadRequestError(
      'Existing point codes are required to identify renamed measurement points',
      {
        path: 'measurementPoints',
        reason: 'POINT_CODE_IDENTITY_REQUIRED',
      },
    );
  }
  return plan;
}

/** Free renamed points' names before final writes can reuse them in any order. */
async function stageResubmittedPointNames(
  trx: Knex.Transaction,
  requestId: number,
  plan: ResubmittedPointPlan[],
): Promise<void> {
  const submittedNames = new Set(plan.map(({ point }) => point.pointName.trim().toLowerCase()));
  for (const { point, existingId, existingName } of plan) {
    if (existingId === undefined || point.pointName === existingName) continue;

    // SQL Server enforces the active-name unique index on each statement. Keep
    // temporary names within the locked transaction; IDs and reservations stay intact.
    let temporaryName: string;
    do {
      temporaryName = `__poms_resubmit_${randomUUID()}_${existingId}`;
    } while (
      submittedNames.has(temporaryName.toLowerCase()) ||
      (await trx('cems_wpms_measurement_points')
        .where('request_id', requestId)
        .where('point_name', temporaryName)
        .whereNull('deleted_at')
        .first('id'))
    );
    await trx('cems_wpms_measurement_points')
      .where('id', existingId)
      .where('request_id', requestId)
      .whereNull('deleted_at')
      .update({ point_name: temporaryName });
  }
}

async function insertMeasurementPoints(
  trx: Knex.Transaction,
  requestId: number,
  points: MeasurementPointInput[],
  actorUserId: number,
): Promise<void> {
  await trx('cems_wpms_measurement_points').insert(
    points.map((point) => toMeasurementPointInsertRow(requestId, point, actorUserId)),
  );
}

async function insertDirectMeasurementPoint(
  trx: Knex.Transaction,
  requestId: number,
  point: MeasurementPointInput,
  actorUserId: number,
): Promise<number> {
  const [{ id }] = await trx('cems_wpms_measurement_points')
    .insert({
      ...toMeasurementPointInsertRow(requestId, point, actorUserId),
      point_code_assignment_mode: POINT_CODE_ASSIGNMENT_MODE.OFFICER_DIRECT,
      point_code_assignment_reason: null,
      point_code_assigned_by: actorUserId,
      point_code_assigned_at: trx.fn.now(),
    })
    .returning('id');

  return Number(id);
}

function toMeasurementPointInsertRow(
  requestId: number,
  point: MeasurementPointInput,
  actorUserId: number,
): Record<string, unknown> {
  return {
    request_id: requestId,
    point_name: point.pointName,
    point_code: point.pointCode ?? null,
    point_type: point.pointType,
    latitude: point.latitude ?? null,
    longitude: point.longitude ?? null,
    parameters_json: JSON.stringify(point.parameters ?? []),
    description: point.description ?? null,
    monitoring_point_status: point.monitoringPointStatus ?? null,
    details_json: point.details ? JSON.stringify(point.details) : null,
    documents_json:
      point.documentsAndImages && point.documentsAndImages.length > 0
        ? JSON.stringify(point.documentsAndImages)
        : null,
    instruments_json: point.measurementInstruments
      ? JSON.stringify(point.measurementInstruments)
      : null,
    created_by: actorUserId,
    updated_by: actorUserId,
  };
}

function getConnectedMeasurementPointParameters(point: MeasurementPointDTO): string[] {
  const instrumentParameters =
    point.measurementInstruments?.parameters
      ?.map((parameter) => parameter.parameter)
      .filter((parameter): parameter is string => Boolean(parameter)) ?? [];
  return instrumentParameters.length > 0 ? instrumentParameters : point.parameters;
}

/** An add request may contain only new instruments; omitted live settings are retained. */
function mergeAddedParameterInstruments(
  current: MeasurementInstrumentsInput | null,
  incoming: MeasurementInstrumentsInput | null,
  parameters: string[],
): MeasurementInstrumentsInput | null {
  if (!current && !incoming) return null;
  const labels = new Map(
    parameters.map((parameter) => [parameter.trim().toLowerCase(), parameter]),
  );
  const instruments = new Map<string, MeasurementInstrumentsInput['parameters'][number]>();
  for (const instrument of [...(current?.parameters ?? []), ...(incoming?.parameters ?? [])]) {
    const key = instrument.parameter.trim().toLowerCase();
    const label = labels.get(key);
    // Do not resurrect settings for a parameter removed from the live point.
    if (!label) continue;
    instruments.set(key, { ...instruments.get(key), ...instrument, parameter: label });
  }
  return { ...current, ...incoming, parameters: [...instruments.values()] };
}

const SOFT_DELETE_DUPLICATE_ACTIVE_MEASUREMENT_POINTS_SQL = `
WITH ranked_points AS (
  SELECT
    id,
    ROW_NUMBER() OVER (
      PARTITION BY request_id, LOWER(LTRIM(RTRIM(point_name)))
      ORDER BY
        CASE WHEN NULLIF(LTRIM(RTRIM(point_code)), '') IS NULL THEN 1 ELSE 0 END,
        id ASC
    ) AS duplicate_rank
  FROM cems_wpms_measurement_points
  WHERE request_id = ?
    AND deleted_at IS NULL
)
UPDATE mp
SET
  deleted_at = SYSDATETIME(),
  updated_at = SYSDATETIME(),
  updated_by = ?
FROM cems_wpms_measurement_points AS mp
JOIN ranked_points AS ranked
  ON ranked.id = mp.id
WHERE ranked.duplicate_rank > 1;
`;

export function buildDuplicateActiveMeasurementPointCleanupSqlForTests(): string {
  return SOFT_DELETE_DUPLICATE_ACTIVE_MEASUREMENT_POINTS_SQL;
}

async function softDeleteDuplicateActiveMeasurementPoints(
  trx: Knex.Transaction,
  requestId: number,
  actorUserId: number,
): Promise<void> {
  await trx.raw(SOFT_DELETE_DUPLICATE_ACTIVE_MEASUREMENT_POINTS_SQL, [requestId, actorUserId]);
}

async function findConnectedPointForMeasurementPoint(
  trx: Knex.Transaction,
  point: MeasurementPointDTO,
): Promise<AlertActivationConnectedPointRow | null> {
  const query = trx<AlertActivationConnectedPointRow>('cems_wpms_connected_measurement_points')
    .whereNull('deleted_at')
    .forUpdate()
    .select(
      'id',
      'parameters_json',
      'instruments_json',
      'factory_id',
      'eligible_factory_id',
      'system_type',
      'point_code',
      'point_name',
    );

  if (point.pointCode) {
    query.where('point_code', point.pointCode);
  } else {
    query.where('source_measurement_point_id', point.id);
  }

  return (await query.first()) ?? null;
}

async function softDeleteConnectedPoint(
  trx: Knex.Transaction,
  point: MeasurementPointDTO,
  actorUserId: number,
): Promise<void> {
  const query = trx('cems_wpms_connected_measurement_points').whereNull('deleted_at');

  if (point.pointCode) {
    query.where('point_code', point.pointCode);
  } else {
    query.where('source_measurement_point_id', point.id);
  }

  await query.update({
    deleted_at: trx.fn.now(),
    updated_at: trx.fn.now(),
    updated_by: actorUserId,
  });
}

function uniqueParameters(values: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const value of values) {
    const normalized = value.trim();
    const key = normalized.toLowerCase();
    if (!normalized || seen.has(key)) continue;
    seen.add(key);
    result.push(normalized);
  }

  return result;
}

async function issuePointCodesForRequest(
  trx: Knex.Transaction,
  requestId: number,
  actorUserId: number,
  assignments?: PointCodeAssignmentInput[],
): Promise<void> {
  const request = await trx<ConnectionRequestRow>('cems_wpms_connection_requests')
    .where('id', requestId)
    .whereNull('deleted_at')
    .forUpdate()
    .first('system_type', 'request_type', 'status');
  if (!request) throw new NotFoundError('Connection request not found');
  if (request.request_type === CONNECTION_REQUEST_TYPE.ADD_PARAMETER) {
    if (assignments?.length) {
      throw new BadRequestError('ADD_PARAMETER requests reuse an existing point code', {
        path: 'pointCodeAssignments',
        reason: 'POINT_CODE_ASSIGNMENT_NOT_ALLOWED',
      });
    }
    return;
  }

  const autoAssignmentIndexes = assignments?.length
    ? await applyPointCodeAssignments(trx, requestId, request.system_type, actorUserId, assignments)
    : new Map<number, number>();

  const points = await trx<MeasurementPointRow>('cems_wpms_measurement_points')
    .where('request_id', requestId)
    .whereNull('deleted_at')
    .where((builder) => builder.whereNull('point_code').orWhere('point_code', ''))
    .orderBy('id', 'asc')
    .select('id');
  if (points.length === 0) return;

  const pointCodes = await reservePointCodes(trx, request.system_type, points.length);
  for (const [index, point] of points.entries()) {
    const pointCode = pointCodes[index];
    if (!pointCode) throw new Error('Reserved point code could not be resolved');
    const measurementPointId = Number(point.id);
    const assignmentInputIndex = autoAssignmentIndexes.get(measurementPointId) ?? index;

    await reservePointCodeRegistryEntry(trx, {
      pointCode,
      systemType: request.system_type,
      assignmentMode: POINT_CODE_ASSIGNMENT_MODE.AUTO,
      requestId,
      measurementPointId,
      reason: null,
      actorUserId,
      errorPath: `pointCodeAssignments.${assignmentInputIndex}.pointCode`,
    });
    await trx('cems_wpms_measurement_points')
      .where('id', measurementPointId)
      .whereNull('deleted_at')
      .update({
        point_code: pointCodes[index],
        point_code_assignment_mode: POINT_CODE_ASSIGNMENT_MODE.AUTO,
        point_code_assignment_reason: null,
        point_code_assigned_by: actorUserId,
        point_code_assigned_at: trx.fn.now(),
        updated_by: actorUserId,
        updated_at: trx.fn.now(),
      });
  }
}

async function applyPointCodeAssignments(
  trx: Knex.Transaction,
  requestId: number,
  systemType: 'CEMS' | 'WPMS',
  actorUserId: number,
  assignments: PointCodeAssignmentInput[],
): Promise<Map<number, number>> {
  const points = await trx<MeasurementPointRow>('cems_wpms_measurement_points')
    .where('request_id', requestId)
    .whereNull('deleted_at')
    .orderBy('id', 'asc')
    .select('id', 'point_code', 'point_code_assignment_mode');
  const pointById = new Map(points.map((point) => [Number(point.id), point]));
  const unassignedPointIds = points
    .filter((point) => !point.point_code?.trim())
    .map((point) => Number(point.id));
  const receivedPointIds = assignments.map((assignment) => Number(assignment.measurementPointId));
  const receivedPointIdSet = new Set(receivedPointIds);
  const assignmentsCoverUnassignedPoints =
    assignments.length === unassignedPointIds.length &&
    receivedPointIdSet.size === receivedPointIds.length &&
    unassignedPointIds.every((pointId) => receivedPointIdSet.has(pointId));

  if (unassignedPointIds.length === 0) {
    ensureRepeatedPointCodeAssignmentsMatch(pointById, assignments);
    return new Map();
  }
  if (!assignmentsCoverUnassignedPoints) {
    throw new BadRequestError(
      'pointCodeAssignments must cover every unassigned point exactly once',
      {
        path: 'pointCodeAssignments',
        reason: 'POINT_CODE_ASSIGNMENTS_MISMATCH',
        expectedMeasurementPointIds: unassignedPointIds,
        receivedMeasurementPointIds: receivedPointIds,
      },
    );
  }

  const seenManualCodes = new Set<string>();
  const autoAssignmentIndexes = new Map<number, number>();

  for (const [index, assignment] of assignments.entries()) {
    const pointId = Number(assignment.measurementPointId);
    if (!pointById.has(pointId)) {
      throw new BadRequestError('Measurement point does not belong to this request', {
        path: `pointCodeAssignments.${index}.measurementPointId`,
        reason: 'POINT_CODE_ASSIGNMENT_POINT_NOT_FOUND',
        measurementPointId: pointId,
      });
    }

    if (assignment.assignmentMode === POINT_CODE_ASSIGNMENT_MODE.AUTO) {
      autoAssignmentIndexes.set(pointId, index);
      continue;
    }

    const pointCode = normalizeManualLegacyPointCode(assignment.pointCode, systemType, index);
    const normalizedPointCode = normalizePointCode(pointCode);
    if (seenManualCodes.has(normalizedPointCode)) {
      throw new BadRequestError('Manual legacy point code is duplicated in this approval payload', {
        path: `pointCodeAssignments.${index}.pointCode`,
        reason: 'DUPLICATE_POINT_CODE_ASSIGNMENT',
        pointCode,
      });
    }
    seenManualCodes.add(normalizedPointCode);

    await reservePointCodeRegistryEntry(trx, {
      pointCode,
      systemType,
      assignmentMode: POINT_CODE_ASSIGNMENT_MODE.MANUAL_LEGACY,
      requestId,
      measurementPointId: pointId,
      reason: assignment.reason,
      actorUserId,
      errorPath: `pointCodeAssignments.${index}.pointCode`,
    });
    await trx('cems_wpms_measurement_points').where('id', pointId).whereNull('deleted_at').update({
      point_code: pointCode,
      point_code_assignment_mode: POINT_CODE_ASSIGNMENT_MODE.MANUAL_LEGACY,
      point_code_assignment_reason: assignment.reason,
      point_code_assigned_by: actorUserId,
      point_code_assigned_at: trx.fn.now(),
      updated_by: actorUserId,
      updated_at: trx.fn.now(),
    });
  }

  return autoAssignmentIndexes;
}

function normalizeManualLegacyPointCode(
  value: string,
  systemType: 'CEMS' | 'WPMS',
  assignmentIndex: number,
): string {
  const pointCode = normalizePointCode(value);
  const expectedPrefix = systemType === 'CEMS' ? 'S' : 'P';
  const match = pointCode.match(/^([SP])(\d{4})$/);
  const sequence = match ? Number(match[2]) : Number.NaN;
  if (!match || match[1] !== expectedPrefix || sequence < 1 || sequence > 1999) {
    throw new BadRequestError(
      `Manual legacy point code must use ${expectedPrefix}0001-${expectedPrefix}1999`,
      {
        path: `pointCodeAssignments.${assignmentIndex}.pointCode`,
        reason: 'INVALID_MANUAL_LEGACY_POINT_CODE',
        pointCode,
        systemType,
      },
    );
  }
  return pointCode;
}

function ensureRepeatedPointCodeAssignmentsMatch(
  pointById: Map<
    number,
    Pick<MeasurementPointRow, 'id' | 'point_code' | 'point_code_assignment_mode'>
  >,
  assignments: PointCodeAssignmentInput[],
): void {
  const assignmentsMatch = assignments.every((assignment) => {
    const point = pointById.get(Number(assignment.measurementPointId));
    if (!point || point.point_code_assignment_mode !== assignment.assignmentMode) return false;
    if (assignment.assignmentMode === POINT_CODE_ASSIGNMENT_MODE.AUTO) {
      return Boolean(point.point_code?.trim());
    }
    return normalizePointCode(point.point_code ?? '') === normalizePointCode(assignment.pointCode);
  });
  if (!assignmentsMatch) {
    throw new ConflictError('Connection request already has different point-code assignments', {
      path: 'pointCodeAssignments',
      reason: 'POINT_CODE_ASSIGNMENTS_ALREADY_FINALIZED',
    });
  }
}

function normalizePointCode(pointCode: string): string {
  return pointCode.trim().toUpperCase();
}

async function reservePointCodeRegistryEntry(
  trx: Knex.Transaction,
  input: {
    pointCode: string;
    systemType: 'CEMS' | 'WPMS';
    assignmentMode: PointCodeAssignmentMode;
    requestId: number;
    measurementPointId: number;
    reason: string | null;
    actorUserId: number;
    errorPath: string;
  },
): Promise<void> {
  const normalizedPointCode = normalizePointCode(input.pointCode);
  const numericMatch = normalizedPointCode.match(/^([SP])(\d{4})$/);

  if (input.assignmentMode === POINT_CODE_ASSIGNMENT_MODE.MANUAL_LEGACY) {
    await reclaimCanceledPointCode(
      trx,
      normalizedPointCode,
      input.requestId,
      input.actorUserId,
      input.errorPath,
    );
  }

  try {
    await trx('cems_wpms_point_code_registry').insert({
      point_code: input.pointCode.trim(),
      normalized_point_code: normalizedPointCode,
      system_type: input.systemType,
      prefix: numericMatch?.[1] ?? null,
      numeric_sequence: numericMatch ? Number(numericMatch[2]) : null,
      assignment_mode: input.assignmentMode,
      source_request_id: input.requestId,
      source_measurement_point_id: input.measurementPointId,
      reason: input.reason,
      assigned_by: input.actorUserId,
      assigned_at: trx.fn.now(),
    });
  } catch (error) {
    if (!isPointCodeRegistryUniqueViolation(error)) throw error;
    throw new ConflictError('Measurement point code is already assigned', {
      path: input.errorPath,
      reason: 'POINT_CODE_ALREADY_ASSIGNED',
      pointCode: input.pointCode,
    });
  }
}

async function reservePointCodes(
  trx: Knex.Transaction,
  systemType: 'CEMS' | 'WPMS',
  quantity: number,
): Promise<string[]> {
  if (quantity === 0) return [];
  const prefix = systemType === 'CEMS' ? 'S' : 'P';
  let sequence = await trx<PointCodeSequenceRow>('cems_wpms_point_code_sequences')
    .where('system_type', systemType)
    .forUpdate()
    .first();

  if (!sequence) {
    await trx('cems_wpms_point_code_sequences').insert({
      system_type: systemType,
      prefix,
      last_sequence: POINT_CODE_INITIAL_SEQUENCE,
    });
    sequence = await trx<PointCodeSequenceRow>('cems_wpms_point_code_sequences')
      .where('system_type', systemType)
      .forUpdate()
      .first();
  }

  const currentSequence = Math.max(
    Number(sequence?.last_sequence ?? 0),
    POINT_CODE_INITIAL_SEQUENCE,
  );
  const existingMaxSequence = await findMaxExistingPointCodeSequence(trx, prefix);
  const firstSequence = Math.max(currentSequence, existingMaxSequence) + 1;
  const lastSequence = firstSequence + quantity - 1;

  if (lastSequence > POINT_CODE_MAX_SEQUENCE) {
    throw new ConflictError('No four-digit automatic measurement point codes remain', {
      reason: 'POINT_CODE_SEQUENCE_EXHAUSTED',
      systemType,
      maximumSequence: POINT_CODE_MAX_SEQUENCE,
      requestedQuantity: quantity,
    });
  }

  await trx('cems_wpms_point_code_sequences').where('system_type', systemType).update({
    last_sequence: lastSequence,
    updated_at: trx.fn.now(),
  });

  return Array.from(
    { length: quantity },
    (_, index) => `${prefix}${String(firstSequence + index).padStart(4, '0')}`,
  );
}

async function findMaxExistingPointCodeSequence(
  trx: Knex.Transaction,
  prefix: 'S' | 'P',
): Promise<number> {
  const rows = await trx<PointCodeRegistryRow>('cems_wpms_point_code_registry')
    .where('normalized_point_code', 'like', `${prefix}%`)
    .select('point_code');

  return rows.reduce((maxSequence, row) => {
    const match = normalizePointCode(row.point_code).match(new RegExp(`^${prefix}(\\d{4})$`));
    if (!match) return maxSequence;
    return Math.max(maxSequence, Number(match[1]));
  }, 0);
}

async function insertHistory(
  trx: Knex.Transaction,
  requestId: number,
  status: ConnectionRequestStatus,
  actorUserId: number,
  note: string | null,
): Promise<void> {
  await trx('cems_wpms_request_status_history').insert({
    request_id: requestId,
    status,
    note,
    changed_by: actorUserId,
  });
}

function buildStatusHistoryNote(update: StatusUpdate): string | null {
  const notes = [
    ...new Set(
      [update.revisionReason, update.officerNote]
        .map((value) => value?.trim())
        .filter((value): value is string => Boolean(value)),
    ),
  ];
  return notes.length > 0 ? notes.join('\n') : null;
}

function toReadableStatusHistoryNote(row: StatusHistoryRow): string | null {
  if (
    row.status === CONNECTION_REQUEST_STATUS.REVISED_PENDING_DESIGN_REVIEW &&
    row.note?.startsWith('แก้ไขและส่งฟอร์มอีกครั้ง; fields: ')
  ) {
    return RESUBMITTED_FORM_HISTORY_NOTE;
  }
  if (row.status === CONNECTION_REQUEST_STATUS.WAITING_FACTORY_REVISION && row.note) {
    // Older clients sent the same multiline reason in both fields. Only collapse
    // two identical whole blocks in the response; leave the stored note intact.
    const lines = row.note.split('\n');
    if (lines.length % 2 === 0) {
      const half = lines.length / 2;
      const reason = lines.slice(0, half).join('\n');
      if (reason === lines.slice(half).join('\n')) return reason;
    }
  }
  return row.note;
}

export function shouldIssueWaitingConnectionSideEffectsForTests(
  status: ConnectionRequestStatus,
  options: StatusUpdateOptions = {},
): boolean {
  return shouldIssueWaitingConnectionSideEffects(status, options);
}

export function buildStatusHistoryNoteForTests(update: StatusUpdate): string | null {
  return buildStatusHistoryNote(update);
}

function shouldIssueWaitingConnectionSideEffects(
  status: ConnectionRequestStatus,
  options: StatusUpdateOptions,
): boolean {
  return status === 'WAITING_CONNECTION' && (options.issueWaitingConnectionSideEffects ?? true);
}

function findAuditActorId(row: Pick<ConnectionRequestRow, 'created_by' | 'updated_by'>): number {
  return Number(row.updated_by ?? row.created_by);
}

async function ensureDirectPointCodeAvailable(
  trx: Knex.Transaction,
  pointCode: string,
): Promise<void> {
  await ensurePointCodeAvailableForAssignment(trx, pointCode, 'measurementPoints.0.pointCode');
}

async function ensurePointCodeAvailableForAssignment(
  trx: Knex.Transaction,
  pointCode: string,
  path: string,
): Promise<void> {
  const existing = await trx('cems_wpms_connected_measurement_points')
    .whereNull('deleted_at')
    .whereRaw('LOWER(LTRIM(RTRIM(point_code))) = LOWER(LTRIM(RTRIM(?)))', [pointCode])
    .first('id');
  if (existing) throw pointCodeConflict(pointCode, path);
}

function directPointCodeConflict(pointCode: string): ConflictError {
  return pointCodeConflict(pointCode, 'measurementPoints.0.pointCode');
}

function pointCodeConflict(pointCode: string, path: string): ConflictError {
  return new ConflictError('Measurement point code is already connected', {
    path,
    pointCode,
  });
}

function isActivePointCodeUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as {
    number?: number;
    code?: number | string;
    message?: string;
    originalError?: { info?: { number?: number; message?: string }; message?: string };
  };
  const number = Number(
    candidate.number ?? candidate.code ?? candidate.originalError?.info?.number,
  );
  if (number !== 2601 && number !== 2627) return false;
  const message = [
    candidate.message,
    candidate.originalError?.message,
    candidate.originalError?.info?.message,
  ]
    .filter((value): value is string => Boolean(value))
    .join(' ')
    .toLowerCase();
  return message.includes('uq_connected_points_point_code');
}

function isPointCodeRegistryUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as {
    number?: number;
    code?: number | string;
    message?: string;
    originalError?: { info?: { number?: number; message?: string }; message?: string };
  };
  const number = Number(
    candidate.number ?? candidate.code ?? candidate.originalError?.info?.number,
  );
  if (number !== 2601 && number !== 2627) return false;
  const message = [
    candidate.message,
    candidate.originalError?.message,
    candidate.originalError?.info?.message,
  ]
    .filter((value): value is string => Boolean(value))
    .join(' ')
    .toLowerCase();
  return message.includes('uq_cems_wpms_point_code_registry_normalized');
}

async function nextRequestNo(
  trx: Knex.Transaction,
  systemType: 'CEMS' | 'WPMS',
  date = new Date(),
): Promise<string> {
  const buddhistYear = buddhistCalendarYear(date);
  const requestNoPatterns = requestNoPrefixes(systemType).map(
    (prefix) => `${prefix}-%/${buddhistYear}`,
  );
  // Hold the matching number range until the request insert commits, including
  // the empty range at the start of a year. Purged rows must not shift the next
  // number back onto an existing request; closed/soft-deleted rows still count.
  const sequenceRow = await trx(
    trx.raw('?? WITH (UPDLOCK, HOLDLOCK)', ['cems_wpms_connection_requests']),
  )
    .where((query) => {
      requestNoPatterns.forEach((pattern, index) => {
        if (index === 0) {
          query.where('request_no', 'like', pattern);
          return;
        }
        query.orWhere('request_no', 'like', pattern);
      });
    })
    .whereRaw(
      "SUBSTRING(??, 6, CASE WHEN LEN(??) >= 14 THEN LEN(??) - 10 ELSE 0 END) COLLATE Latin1_General_100_BIN2 NOT LIKE '%[^0-9]%' AND LEN(??) >= 14",
      ['request_no', 'request_no', 'request_no', 'request_no'],
    )
    .select(
      trx.raw(
        'MAX(TRY_CONVERT(BIGINT, SUBSTRING(??, 6, CASE WHEN LEN(??) >= 14 THEN LEN(??) - 10 ELSE 0 END))) AS ??',
        ['request_no', 'request_no', 'request_no', 'last_sequence'],
      ),
    )
    .first<{ last_sequence: number | string | null }>();
  const sequence = Number(sequenceRow?.last_sequence ?? 0) + 1;
  return buildRequestNo(systemType, sequence, date);
}

function buildRequestNo(systemType: 'CEMS' | 'WPMS', sequence: number, date = new Date()): string {
  if (!Number.isSafeInteger(sequence) || sequence < 1) {
    throw new RangeError('Connection request sequence must be a positive integer');
  }
  return `${requestNoPrefix(systemType)}-${String(sequence).padStart(4, '0')}/${buddhistCalendarYear(date)}`;
}

function requestNoPrefix(systemType: 'CEMS' | 'WPMS'): 'CEMS' | 'WPMS' {
  return systemType;
}

function requestNoPrefixes(systemType: 'CEMS' | 'WPMS'): readonly ('CEMS' | 'WPMS' | 'WEMS')[] {
  return systemType === 'WPMS' ? ['WPMS', 'WEMS'] : ['CEMS'];
}

export function buildRequestNoForTests(
  systemType: 'CEMS' | 'WPMS',
  sequence: number,
  date = new Date(),
): string {
  return buildRequestNo(systemType, sequence, date);
}

export function nextRequestNoForTests(
  trx: Knex.Transaction,
  systemType: 'CEMS' | 'WPMS',
  date = new Date(),
): Promise<string> {
  return nextRequestNo(trx, systemType, date);
}

export function buildRequestNoLikePatternsForTests(
  systemType: 'CEMS' | 'WPMS',
  date = new Date(),
): string[] {
  const buddhistYear = buddhistCalendarYear(date);
  return requestNoPrefixes(systemType).map((prefix) => `${prefix}-%/${buddhistYear}`);
}

function toMeasurementPointDTO(row: MeasurementPointRow): MeasurementPointDTO {
  return {
    id: Number(row.id),
    pointName: row.point_name,
    pointCode: row.point_code,
    pointType: row.point_type,
    latitude: toNullableNumber(row.latitude),
    longitude: toNullableNumber(row.longitude),
    parameters: parseParameters(row.parameters_json),
    description: row.description,
    monitoringPointStatus: row.monitoring_point_status ?? null,
    details: parseJsonObject(row.details_json),
    documentsAndImages: parseJsonArray<RequestDocumentImageInput>(row.documents_json),
    measurementInstruments: parseJsonObject<MeasurementInstrumentsInput>(row.instruments_json),
    pointCodeAssignmentMode: row.point_code_assignment_mode ?? null,
  };
}

function buildStatusHistoryTimeline(historyRows: StatusHistoryRow[]): {
  statusHistory: StatusHistoryDTO[];
  statusDurationSummary: StatusDurationSummaryDTO;
} {
  const statusHistory = historyRows.map((row, index) =>
    toStatusHistoryDTO(row, historyRows[index + 1] ?? null),
  );

  return {
    statusHistory,
    statusDurationSummary: toStatusDurationSummary(statusHistory),
  };
}

function toStatusHistoryDTO(
  row: StatusHistoryRow,
  nextRow: StatusHistoryRow | null,
): StatusHistoryDTO {
  const changedAt = toIsoString(row.changed_at);
  const nextChangedAt = nextRow ? toIsoString(nextRow.changed_at) : null;
  const isTerminal = TERMINAL_CONNECTION_REQUEST_STATUSES.includes(row.status);
  const endedAt = nextChangedAt ?? (isTerminal ? changedAt : null);
  const durationDays = endedAt ? countInclusiveDateDays(changedAt, endedAt) : null;
  return {
    id: Number(row.id),
    status: row.status,
    statusLabel: CONNECTION_REQUEST_STATUS_LABELS[row.status],
    note: toReadableStatusHistoryNote(row),
    changedById: Number(row.changed_by),
    changedBy: toChangedByName(row),
    changedAt,
    endedAt,
    durationDays,
    durationText: durationDays === null ? null : `${durationDays} วัน`,
    isTerminal,
  };
}

function toStatusDurationSummary(statusHistory: StatusHistoryDTO[]): StatusDurationSummaryDTO {
  const first = statusHistory[0] ?? null;
  const last = statusHistory[statusHistory.length - 1] ?? null;
  const canCloseSummary = Boolean(first && last?.isTerminal);
  const totalDurationDays =
    canCloseSummary && first && last
      ? countInclusiveDateDays(first.changedAt, last.changedAt)
      : null;

  return {
    startedAt: first?.changedAt ?? null,
    startDate: first ? toDatePart(first.changedAt) : null,
    startStatus: first?.status ?? null,
    startStatusLabel: first?.statusLabel ?? null,
    endedAt: canCloseSummary ? (last?.changedAt ?? null) : null,
    endDate: canCloseSummary && last ? toDatePart(last.changedAt) : null,
    endStatus: last?.status ?? null,
    endStatusLabel: last?.statusLabel ?? null,
    isTerminal: Boolean(last?.isTerminal),
    terminalStatuses: [...TERMINAL_CONNECTION_REQUEST_STATUSES],
    totalDurationDays,
    totalDurationText: totalDurationDays === null ? null : `${totalDurationDays} วัน`,
  };
}

function toChangedByName(row: StatusHistoryRow): string {
  const firstNameWithPrefix = [row.changed_by_prename_th, row.changed_by_first_name]
    .filter((part): part is string => Boolean(part?.trim()))
    .join('');
  const fullName = [firstNameWithPrefix, row.changed_by_last_name]
    .filter((part): part is string => Boolean(part?.trim()))
    .join(' ')
    .trim();

  if (fullName) return fullName;
  if (row.changed_by_username?.trim()) return row.changed_by_username.trim();
  return `User #${Number(row.changed_by)}`;
}

function countInclusiveDateDays(startAt: string, endAt: string): number {
  const start = toUtcDateStart(toDatePart(startAt));
  const end = toUtcDateStart(toDatePart(endAt));
  return Math.max(1, Math.floor((end.getTime() - start.getTime()) / 86_400_000) + 1);
}

function toUtcDateStart(datePart: string): Date {
  const [year, month, day] = datePart.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function toDatePart(value: string): string {
  return value.slice(0, 10);
}

function toContactPersons(row: ConnectionRequestRow): ContactPersonInput[] {
  const contacts = parseJsonArray<ContactPersonInput>(row.contact_persons_json).filter(
    (contact) => contact.name && contact.phone,
  );
  if (contacts.length > 0) return contacts;
  return [
    {
      name: row.contact_name,
      phone: row.contact_phone,
      email: row.contact_email,
      position: null,
    },
  ];
}

function toNotificationEmails(row: ConnectionRequestRow): string[] {
  const emails = parseJsonArray<string>(row.notification_emails_json).filter(
    (email) => typeof email === 'string' && email.length > 0,
  );
  if (emails.length > 0) return emails;
  return row.contact_email ? [row.contact_email] : [];
}

function toOfficerNotificationEmails(row: ConnectionRequestRow): string[] {
  return parseJsonArray<string>(row.officer_notification_emails_json).filter(
    (email) => typeof email === 'string' && email.length > 0,
  );
}

function parseParameters(value: string): string[] {
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string')
      : [];
  } catch {
    return [];
  }
}

function applyConnectedFactoryLookup(
  query: Knex.QueryBuilder,
  factoryIds: string[],
  eligibleFactoryIds: number[],
): void {
  // Pack large sets into scalar JSON parameters so the entire lookup retains SQL ordering.
  const pack = factoryIds.length + eligibleFactoryIds.length > 2_000;
  query.where((lookupBuilder) => {
    if (pack) {
      if (factoryIds.length > 0) {
        const factoryKeys = db.select('lookup_id').from(
          db.raw("OPENJSON(?) WITH (lookup_id nvarchar(4000) '$')", [JSON.stringify(factoryIds)]),
        );
        lookupBuilder.whereIn('factory_id', factoryKeys);
      }
      if (eligibleFactoryIds.length > 0) {
        const eligibleKeys = db.select('lookup_id').from(
          db.raw("OPENJSON(?) WITH (lookup_id bigint '$')", [JSON.stringify(eligibleFactoryIds)]),
        );
        if (factoryIds.length > 0) {
          lookupBuilder.orWhereIn('eligible_factory_id', eligibleKeys);
        } else {
          lookupBuilder.whereIn('eligible_factory_id', eligibleKeys);
        }
      }
      return;
    }
    if (factoryIds.length > 0) lookupBuilder.whereIn('factory_id', factoryIds);
    if (eligibleFactoryIds.length > 0) {
      if (factoryIds.length > 0) {
        lookupBuilder.orWhereIn('eligible_factory_id', eligibleFactoryIds);
      } else {
        lookupBuilder.whereIn('eligible_factory_id', eligibleFactoryIds);
      }
    }
  });
}

function currentPointStatuses(rows: CurrentFactoryMeasurementPointRow[]) {
  const groups = new Map<string, CurrentFactoryMeasurementPointRow[]>();
  for (const row of rows) {
    const key =
      row.eligible_factory_id == null
        ? `factory:${row.factory_id}`
        : `eligible:${row.eligible_factory_id}`;
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  const result = new Map<
    CurrentFactoryMeasurementPointRow,
    {
      factory: ReturnType<typeof readPomsManagedStatuses>['factory'];
      point: ReturnType<typeof readPomsManagedStatuses>['factory'] | undefined;
    }
  >();
  for (const group of groups.values()) {
    const statuses = readPomsManagedStatuses(
      group[0].management_state_json,
      group.map((row) => ({
        connectedPointId: Number(row.id),
        parameters: parseParameters(row.parameters_json),
      })),
    );
    for (const row of group)
      result.set(row, {
        factory: statuses.factory,
        point: statuses.measurementPoints.get(Number(row.id)),
      });
  }
  return result;
}

function homeMeasurementPointVisibility(
  row: Pick<
    CurrentFactoryMeasurementPointRow,
    | 'id'
    | 'parameters_json'
    | 'instruments_json'
    | 'monitoring_point_status'
    | 'management_state_json'
    | 'factory_is_active'
  >,
): HomeMeasurementPointVisibility {
  const instruments = parseJsonObject<MeasurementInstrumentsInput>(row.instruments_json);
  const instrumentLabels = (instruments?.parameters ?? []).map((item) => item.parameter);
  const visibility = connectedPointVisibility({
    connectedPointId: row.id,
    parameters: parseParameters(row.parameters_json),
    managementState: parseJsonObject<StoredFactoryStatus>(row.management_state_json ?? null),
    monitoringPointStatus: row.monitoring_point_status,
    factoryIsActive: row.factory_is_active,
  });
  return {
    ...visibility,
    parameters: visibility.parameters.map((parameter) =>
      /\([^)]*\)/u.test(parameter)
        ? parameter
        : (approvedParameterLabel(parameter, instrumentLabels) ?? parameter),
    ),
    measurementInstruments: instruments,
  };
}

function buildConnectedMeasurementPointsQuery(
  factoryIds: string[],
  eligibleFactoryIds: number[],
): Knex.QueryBuilder<CurrentFactoryMeasurementPointRow, CurrentFactoryMeasurementPointRow[]> {
  const query = db<CurrentFactoryMeasurementPointRow>(
    factoryProfileReadTable('cems_wpms_connected_measurement_points'),
  ).whereNull('deleted_at');
  const source = factoryProfileReadTable('cems_wpms_connected_measurement_points');
  query.select(
    db('poms_factory_status_management as fsm')
      .select('fsm.state_json')
      .whereRaw('?? = ??', ['fsm.eligible_factory_id', `${source}.eligible_factory_id`])
      .as('management_state_json'),
  );
  applyConnectedFactoryLookup(query, factoryIds, eligibleFactoryIds);
  return query;
}

function parseJsonObject<T extends object = MeasurementPointDetailsInput>(
  value: string | null,
): T | null {
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as T;
    }
  } catch {
    return null;
  }
  return null;
}

function parseJsonArray<T>(value: string | null): T[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function toNullableNumber(value: number | string | null): number | null {
  if (value === null) return null;
  return Number(value);
}

function toNullableBoolean(value: boolean | number | null): boolean | null {
  if (value === null) return null;
  return Boolean(value);
}

function nullableValueToString(value: number | string | null): string | null {
  if (value === null) return null;
  return String(value);
}

function toNullableDateString(value: Date | string | null): string | null {
  if (value === null) return null;
  return value instanceof Date ? value.toISOString().slice(0, 10) : value.slice(0, 10);
}

function toNullableIsoString(value: Date | string | null): string | null {
  if (value === null) return null;
  return toIsoString(value);
}

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}
