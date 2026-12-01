import { isDeepStrictEqual } from 'node:util';
import { resolveEditRequestTargets } from './poms-edit-request-targets';
import { contactSnapshot, contactsChanged } from './poms-factory-contacts';
import type { PomsManagedStatusDTO } from './poms-status-management.types';
import { readPomsManagedStatuses } from './poms-status-management.state';
import type { Knex } from 'knex';
import {
  factoryProfileReadTable,
  isCanonicalFactoryProfilesEnabled,
} from '../factory-profiles/factory-profile-mode';
import {
  lockFactoryProfileInTransaction,
  updateFactoryProfileInTransaction,
} from '../factory-profiles/factory-profiles.repository';
import {
  requestedPointParameters,
  alignPointInstruments,
  preserveEligibleParameters,
} from './poms-measurement-point-parameters';
import { reconcileApprovedStationParameters } from '../device-connections/reconcile-approved-station-parameters';
import { db } from '../../config/database';
import {
  AppError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../shared/errors/AppError';
import {
  applyAssignedFactoryAccessFilter,
  factoryAccessReadTable,
} from '../../shared/utils/factory-access-query';
import { applyFactoryType88Filter } from '../../shared/utils/factory-type-scope';
import type { PermissionScopeDetails } from '../auth/permissions';
import type { RegionalAccessDTO } from '../auth/regional-access';
import { resolveAssignedRegions } from '../auth/regional-access';
import {
  deriveHasEiaFromAssessment,
  type ConnectionRequestEiaAssessment,
} from '../connection-requests/connection-request-eia';
import {
  CONNECTION_REQUEST_STATUS,
  type ConnectionSystemType,
  type ContactPersonInput,
  type MeasurementInstrumentsInput,
  type OperatorFactoryTableRowDTO,
  type MeasurementPointDetailsInput,
  type RequestDocumentImageInput,
} from '../connection-requests/connection-requests.types';
import { splitFactoryTypeSequence } from '../eligible-factories/factory-type-sequence';
import type {
  ListPomsFactoryEditRequestsQuery,
  PomsFactoryContactsSnapshot,
  PomsFactoryDetailDTO,
  PomsFactoryEditRequestAction,
  PomsFactoryFormContactsDTO,
  PomsFactoryEditRequestDTO,
  PomsFactoryEditRequestSummaryDTO,
  PomsFactoryEditRequestEventDTO,
  PomsFactoryEditRequestFormType,
  PomsFactoryEditRequestStatus,
  PomsFactoryProfileDTO,
  PomsMeasurementPointDTO,
  ReviewPomsFactoryEditRequestInput,
} from './poms-factories.types';
import {
  CANCELLABLE_POMS_FACTORY_EDIT_REQUEST_STATUSES,
  POMS_FACTORY_EDIT_REQUEST_ACTION,
  POMS_FACTORY_EDIT_REQUEST_FORM_TYPE,
  POMS_FACTORY_EDIT_REQUEST_STATUS,
  POMS_FACTORY_EDIT_REQUEST_STATUS_LABELS,
} from './poms-factories.types';
import { allocatePomsFactoryEditRequestNo } from './poms-factory-edit-request-number';

type AccessScope = string | null | undefined | PermissionScopeDetails;
type DbExecutor = Knex | Knex.Transaction;

interface FactoryAccess {
  actorUserId: number;
  scope: AccessScope;
  regionalAccess?: RegionalAccessDTO | null;
}

type EditableFactoryProfile = Pick<
  PomsFactoryProfileDTO,
  | 'latitude'
  | 'longitude'
  | 'eia'
  | 'eiaOther'
  | 'projectName'
  | 'factoryFrontPhotos'
  | 'factoryLogo'
>;

type LockedFactoryProfile = PomsFactoryDetailDTO &
  (
    | { connectedProfiles: EditableFactoryProfile[]; factoryProfileRevision?: never }
    | { connectedProfiles?: never; factoryProfileRevision: number }
  );

interface ConnectedFactoryRow {
  factory_profile_revision?: number | string;
  factory_profile_updated_at?: Date | string;
  management_state_json?: string | null;
  officer_notification_emails_json?: string | null;
  source_officer_notification_emails_json?: string | null;
  connected_point_id: number | string;
  source_measurement_point_id: number | string;
  eligible_factory_id: number | string;
  factory_id: string;
  factory_name: string;
  factory_registration_no: string;
  factory_address: string | null;
  factory_latitude: number | string | null;
  factory_longitude: number | string | null;
  factory_eia_assessment: ConnectionRequestEiaAssessment | null;
  factory_eia_other: string | null;
  factory_project_name: string | null;
  factory_front_photos_json: string | null;
  factory_logo_json: string | null;
  province_name: string | null;
  industrial_estate_name: string | null;
  factory_registration_no_new: string;
  factory_registration_no_old: string | null;
  business_activity: string | null;
  factory_type_sequence: string | null;
  system_type: 'CEMS' | 'WPMS';
  point_name: string;
  point_code: string | null;
  point_type: 'STACK' | 'WASTEWATER' | 'OTHER';
  parameters_json: string;
  monitoring_point_status: PomsMeasurementPointDTO['monitoringPointStatus'];
  details_json: string | null;
  documents_json: string | null;
  instruments_json: string | null;
  updated_at: Date | string;
}

interface FactoryFormContactRow {
  live_contact_persons_json?: string | null;
  live_notification_emails_json?: string | null;
  contact_name: string;
  contact_phone: string;
  contact_email: string | null;
  contact_persons_json: string | null;
  notification_emails_json: string | null;
  officer_notification_emails_json: string | null;
  information_provider_name: string | null;
  information_provider_position: string | null;
}

interface EditRequestRow {
  target_measurement_point_ids_json?: string | null;
  province_name?: string | null;
  current_contacts_json?: string | null;
  proposed_contacts_json?: string | null;
  id: number | string;
  request_no: string;
  eligible_factory_id: number | string;
  factory_id: string;
  factory_registration_no: string;
  factory_registration_no_new?: string | null;
  factory_registration_no_old?: string | null;
  factory_name: string;
  form_type: PomsFactoryEditRequestFormType;
  status: PomsFactoryEditRequestStatus;
  revision_no: number | string;
  is_open: boolean | number;
  current_factory_json: string;
  proposed_factory_json: string;
  current_measurement_points_json: string | null;
  proposed_measurement_points_json: string | null;
  source_profile_updated_at: Date | string;
  source_factory_profile_revision?: number | string | null;
  request_note: string | null;
  revision_reason: string | null;
  officer_note: string | null;
  submitted_by: number | string;
  reviewed_by: number | string | null;
  submitted_at: Date | string;
  reviewed_at: Date | string | null;
  approved_at: Date | string | null;
  created_by: number | string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

interface EditRequestEventRow {
  id: number | string;
  request_id: number | string;
  action: PomsFactoryEditRequestAction;
  from_status: PomsFactoryEditRequestStatus | null;
  to_status: PomsFactoryEditRequestStatus;
  event_note: string | null;
  actor_user_id: number | string;
  actor_first_name: string | null;
  actor_last_name: string | null;
  created_at: Date | string;
}

interface PendingCountRow {
  eligible_factory_id: number | string;
  form_type?: PomsFactoryEditRequestFormType;
  total: number | string;
}

interface EditRequestPayload {
  targetMeasurementPointIds?: number[];
  currentContacts?: PomsFactoryContactsSnapshot | null;
  proposedContacts?: PomsFactoryContactsSnapshot | null;
  currentFactory?: PomsFactoryDetailDTO;
  formType: PomsFactoryEditRequestFormType;
  proposedFactory: PomsFactoryProfileDTO;
  proposedMeasurementPoints: PomsMeasurementPointDTO[] | null;
}

const REVIEWABLE_STATUSES: PomsFactoryEditRequestStatus[] = [
  POMS_FACTORY_EDIT_REQUEST_STATUS.PENDING_REVIEW,
  POMS_FACTORY_EDIT_REQUEST_STATUS.REVISED_PENDING_REVIEW,
];

const PARAMETER_DISPLAY_LABELS: Record<string, string> = {
  bod: 'BOD (mg/L)',
  co: 'CO (ppm)',
  co2: 'CO2 (ppm)',
  cod: 'COD (mg/L)',
  flow: 'Flow Rate (m3/hr)',
  flowrate: 'Flow Rate (m3/hr)',
  no: 'NO (ppm)',
  nox: 'NOx (ppm)',
  o2: 'O2 (%)',
  so2: 'SO2 (ppm)',
  temp: 'Temp. (°C)',
  temperature: 'Temp. (°C)',
  tss: 'TSS (mg/L)',
};

export const pomsFactoriesRepository = {
  async hasEditRequestsInStatuses(
    statuses: readonly string[],
    access: FactoryAccess,
  ): Promise<boolean> {
    const row = await buildEditRequestsQuery(access)
      .clearSelect()
      .clearOrder()
      .select('req.id')
      .whereIn('req.status', [...statuses])
      .first();
    return Boolean(row);
  },

  async listFactories(
    access: FactoryAccess,
    search?: string,
  ): Promise<OperatorFactoryTableRowDTO[]> {
    const rows = await buildConnectedFactoryRowsQuery(access, search);
    return summarizeFactoriesForOperatorRows(rows);
  },

  async findFactoryDetail(
    factoryId: string,
    access: FactoryAccess,
  ): Promise<PomsFactoryDetailDTO | null> {
    const rows = await buildConnectedFactoryRowsQuery(access).where((builder) => {
      builder
        .where('cp.factory_id', factoryId)
        .orWhere('cp.factory_registration_no', factoryId)
        .orWhere('ef.source_factory_id', factoryId)
        .orWhere('ef.factory_registration_no_new', factoryId)
        .orWhere('ef.factory_registration_no_old', factoryId);
    });
    if (rows.length === 0) return null;
    const uniqueRows = uniqueConnectedPointRows(rows);
    return toFactoryDetail(
      uniqueRows,
      await pendingCountForFactory(uniqueRows[0].eligible_factory_id),
    );
  },

  async findFactoryFormContacts(
    eligibleFactoryId: number,
    systemType?: ConnectionSystemType,
  ): Promise<PomsFactoryFormContactsDTO | null> {
    const row = await buildFactoryFormContactsQuery(eligibleFactoryId, systemType).first();
    return row ? toPomsFactoryFormContacts(row) : null;
  },

  async findOpenEditRequestForFactory(
    eligibleFactoryId: number,
    formType?: PomsFactoryEditRequestFormType,
  ): Promise<PomsFactoryEditRequestDTO | null> {
    const query = buildStoredEditRequestQuery(db)
      .where('req.eligible_factory_id', eligibleFactoryId)
      .where('req.is_open', true)
      .whereNull('req.deleted_at')
      .orderBy('req.id', 'desc');
    if (formType) query.where('req.form_type', formType);
    const row = await query.first();
    return row ? hydrateEditRequest(row, db) : null;
  },

  async createEditRequest(
    current: PomsFactoryDetailDTO,
    payload: EditRequestPayload,
    requestNote: string | null,
    actorUserId: number,
  ): Promise<PomsFactoryEditRequestDTO> {
    try {
      return await db.transaction(async (trx) => {
        const requestNo = await allocatePomsFactoryEditRequestNo(trx, payload.formType);
        const live = await lockCurrentFactoryProfile(trx, current.eligibleFactoryId);
        ensurePreparedRequestStillCurrent(current, payload, live);
        await ensureContactSnapshotStillCurrent(
          trx,
          current.eligibleFactoryId,
          payload.currentContacts,
          live,
        );

        const openRequest = await trx<EditRequestRow>('poms_factory_edit_requests')
          .where('eligible_factory_id', current.eligibleFactoryId)
          .where('form_type', payload.formType)
          .where('is_open', true)
          .whereNull('deleted_at')
          .forUpdate()
          .first('id');
        if (openRequest) {
          throw new ConflictError('Factory already has an open POMS edit request', {
            requestId: Number(openRequest.id),
          });
        }

        const [created] = await trx('poms_factory_edit_requests')
          .insert({
            request_no: requestNo,
            eligible_factory_id: current.eligibleFactoryId,
            factory_id: current.factoryId,
            factory_registration_no: current.factoryRegistrationNo,
            factory_name:
              payload.formType === POMS_FACTORY_EDIT_REQUEST_FORM_TYPE.MEASUREMENT_POINTS
                ? current.factoryName
                : payload.proposedFactory.factoryName,
            form_type: payload.formType,
            status: POMS_FACTORY_EDIT_REQUEST_STATUS.PENDING_REVIEW,
            revision_no: 0,
            is_open: true,
            current_contacts_json: payload.currentContacts
              ? JSON.stringify(payload.currentContacts)
              : null,
            proposed_contacts_json: payload.proposedContacts
              ? JSON.stringify(payload.proposedContacts)
              : null,
            current_factory_json: JSON.stringify(toProfile(current)),
            proposed_factory_json: JSON.stringify(payload.proposedFactory),
            target_measurement_point_ids_json: serializeTargetIds(payload),
            current_measurement_points_json:
              payload.formType === POMS_FACTORY_EDIT_REQUEST_FORM_TYPE.MEASUREMENT_POINTS
                ? JSON.stringify(current.measurementPoints)
                : null,
            proposed_measurement_points_json:
              payload.proposedMeasurementPoints == null
                ? null
                : JSON.stringify(payload.proposedMeasurementPoints),
            source_profile_updated_at: toSqlDateTime2String(current.updatedAt),
            ...(isCanonicalFactoryProfilesEnabled()
              ? { source_factory_profile_revision: live.factoryProfileRevision }
              : {}),
            request_note: requestNote,
            revision_reason: null,
            officer_note: null,
            submitted_by: actorUserId,
            submitted_at: trx.fn.now(),
            created_by: actorUserId,
            updated_by: actorUserId,
          })
          .returning('id');
        const requestId = Number(created.id);
        await insertEvent(trx, {
          requestId,
          action: POMS_FACTORY_EDIT_REQUEST_ACTION.SUBMIT,
          fromStatus: null,
          toStatus: POMS_FACTORY_EDIT_REQUEST_STATUS.PENDING_REVIEW,
          note: requestNote,
          actorUserId,
          snapshot: buildEventSnapshot(payload),
        });
        return requireEditRequestInTransaction(trx, requestId);
      });
    } catch (error) {
      if (error instanceof ConflictError) throw error;
      if (isUniqueViolation(error)) {
        throw new ConflictError('Factory already has an open POMS edit request');
      }
      throw error;
    }
  },

  async listEditRequests(
    query: ListPomsFactoryEditRequestsQuery,
    access: FactoryAccess,
  ): Promise<PomsFactoryEditRequestSummaryDTO[]> {
    const builder = buildEditRequestsQuery(access);
    if (query.status) builder.where('req.status', query.status);
    if (query.factoryId) {
      builder.where((whereBuilder) => {
        whereBuilder
          .where('req.factory_id', query.factoryId as string)
          .orWhere('req.factory_registration_no', query.factoryId as string)
          .orWhere('ef.source_factory_id', query.factoryId as string)
          .orWhere('ef.factory_registration_no_new', query.factoryId as string)
          .orWhere('ef.factory_registration_no_old', query.factoryId as string);
      });
    }
    if (query.search) {
      const search = `%${query.search}%`;
      builder.where((whereBuilder) => {
        whereBuilder
          .where('req.request_no', 'like', search)
          .orWhere('req.factory_id', 'like', search)
          .orWhere('req.factory_registration_no', 'like', search)
          .orWhere('ef.factory_registration_no_new', 'like', search)
          .orWhere('ef.factory_registration_no_old', 'like', search)
          .orWhere('req.factory_name', 'like', search);
      });
    }
    const rows = (await builder
      .distinct(
        'req.id',
        'req.request_no',
        'req.eligible_factory_id',
        'req.factory_id',
        'req.factory_registration_no',
        'req.factory_name',
        'req.form_type',
        'req.status',
        'req.revision_no',
        'req.is_open',
        'req.submitted_by',
        'req.submitted_at',
        'req.created_at',
        'req.updated_at',
        'req.target_measurement_point_ids_json',
        'req.current_measurement_points_json',
        'req.proposed_measurement_points_json',
        'req.current_contacts_json',
        'req.proposed_contacts_json',
        'ef.province_name',
      )
      .orderBy('req.created_at', 'desc')
      .orderBy('req.id', 'desc')) as EditRequestRow[];
    return rows.map(toEditRequestSummary);
  },

  async findEditRequestById(
    id: number,
    access: FactoryAccess,
    pointScope: 'ALL' | 'REQUEST' = 'ALL',
  ): Promise<PomsFactoryEditRequestDTO | null> {
    const row = await buildEditRequestsQuery(access).where('req.id', id).select('req.*').first();
    if (!row) return null;
    const request = await hydrateEditRequest(row, db);
    if (
      pointScope === 'ALL' ||
      request.formType !== POMS_FACTORY_EDIT_REQUEST_FORM_TYPE.MEASUREMENT_POINTS
    )
      return request;

    // Resolve before detail enrichment changes parameter groups. Keep persisted snapshots intact.
    const targetIds = new Set(
      resolveEditRequestRowTargets(row).targetMeasurementPoints.map(
        (point) => point.connectedPointId,
      ),
    );
    return {
      ...request,
      currentMeasurementPoints:
        request.currentMeasurementPoints?.filter((point) =>
          targetIds.has(point.connectedPointId),
        ) ?? null,
      proposedMeasurementPoints:
        request.proposedMeasurementPoints?.filter((point) =>
          targetIds.has(point.connectedPointId),
        ) ?? null,
    };
  },

  async cancelEditRequest(
    id: number,
    actorUserId: number,
    access: Pick<FactoryAccess, 'scope' | 'regionalAccess'>,
  ): Promise<PomsFactoryEditRequestDTO> {
    return db.transaction(async (trx) => {
      const request = await trx<EditRequestRow>('poms_factory_edit_requests')
        .where('id', id)
        .whereNull('deleted_at')
        .forUpdate()
        .first();
      if (!request) throw new NotFoundError('POMS factory edit request not found');
      if (
        !(await buildEditRequestsQuery({ ...access, actorUserId }, trx)
          .where('req.id', id)
          .first())
      ) {
        throw new ForbiddenError('POMS factory edit request is outside the edit scope');
      }
      if (!CANCELLABLE_POMS_FACTORY_EDIT_REQUEST_STATUSES.includes(request.status)) {
        throw invalidCancellationTransition(id, request.status);
      }

      await trx('poms_factory_edit_requests').where('id', id).whereNull('deleted_at').update({
        status: POMS_FACTORY_EDIT_REQUEST_STATUS.CANCELLED,
        is_open: false,
        updated_by: actorUserId,
        updated_at: trx.fn.now(),
      });
      await insertEvent(trx, {
        requestId: id,
        action: POMS_FACTORY_EDIT_REQUEST_ACTION.CANCEL,
        fromStatus: request.status,
        toStatus: POMS_FACTORY_EDIT_REQUEST_STATUS.CANCELLED,
        note: null,
        actorUserId,
        snapshot: toStoredEventSnapshot(request),
      });
      return requireEditRequestInTransaction(trx, id);
    });
  },

  async resubmitEditRequest(
    id: number,
    payload: EditRequestPayload,
    requestNote: string | null,
    actorUserId: number,
  ): Promise<PomsFactoryEditRequestDTO> {
    return db.transaction(async (trx) => {
      const request = await trx<EditRequestRow>('poms_factory_edit_requests')
        .where('id', id)
        .whereNull('deleted_at')
        .forUpdate()
        .first();
      if (!request) throw new NotFoundError('POMS factory edit request not found');
      if (request.status !== POMS_FACTORY_EDIT_REQUEST_STATUS.REVISION_REQUESTED) {
        throw new ConflictError(
          'POMS factory edit request cannot be resubmitted from its current status',
          {
            currentStatus: request.status,
            allowedStatuses: [POMS_FACTORY_EDIT_REQUEST_STATUS.REVISION_REQUESTED],
          },
        );
      }
      if (Number(request.eligible_factory_id) !== payload.proposedFactory.eligibleFactoryId) {
        throw new ConflictError('POMS factory identity changed before resubmission');
      }
      if (request.form_type !== payload.formType) {
        throw new ConflictError(
          'POMS factory edit request form type cannot change on resubmission',
        );
      }

      const live = await lockCurrentFactoryProfile(trx, payload.proposedFactory.eligibleFactoryId);
      const baseline = isCanonicalFactoryProfilesEnabled() ? payload.currentFactory : undefined;
      if (baseline) ensurePreparedRequestStillCurrent(baseline, payload, live);
      else ensureSameProfileVersion(payload.proposedFactory.updatedAt, live.updatedAt);
      await ensureContactSnapshotStillCurrent(
        trx,
        live.eligibleFactoryId,
        payload.currentContacts,
        live,
      );
      await trx('poms_factory_edit_requests')
        .where('id', id)
        .update({
          factory_name:
            payload.formType === POMS_FACTORY_EDIT_REQUEST_FORM_TYPE.MEASUREMENT_POINTS
              ? live.factoryName
              : payload.proposedFactory.factoryName,
          form_type: payload.formType,
          status: POMS_FACTORY_EDIT_REQUEST_STATUS.REVISED_PENDING_REVIEW,
          revision_no: Number(request.revision_no) + 1,
          is_open: true,
          current_contacts_json: payload.currentContacts
            ? JSON.stringify(payload.currentContacts)
            : null,
          proposed_contacts_json: payload.proposedContacts
            ? JSON.stringify(payload.proposedContacts)
            : null,
          current_factory_json: JSON.stringify(toProfile(baseline ?? live)),
          proposed_factory_json: JSON.stringify(payload.proposedFactory),
          target_measurement_point_ids_json: serializeTargetIds(payload),
          current_measurement_points_json:
            payload.formType === POMS_FACTORY_EDIT_REQUEST_FORM_TYPE.MEASUREMENT_POINTS
              ? JSON.stringify((baseline ?? live).measurementPoints)
              : null,
          proposed_measurement_points_json:
            payload.proposedMeasurementPoints == null
              ? null
              : JSON.stringify(payload.proposedMeasurementPoints),
          source_profile_updated_at: toSqlDateTime2String(payload.proposedFactory.updatedAt),
          ...(isCanonicalFactoryProfilesEnabled()
            ? { source_factory_profile_revision: live.factoryProfileRevision }
            : {}),
          request_note: requestNote,
          revision_reason: null,
          officer_note: null,
          submitted_by: actorUserId,
          submitted_at: trx.fn.now(),
          reviewed_by: null,
          reviewed_at: null,
          approved_at: null,
          updated_by: actorUserId,
          updated_at: trx.fn.now(),
        });
      await insertEvent(trx, {
        requestId: id,
        action: POMS_FACTORY_EDIT_REQUEST_ACTION.RESUBMIT,
        fromStatus: request.status,
        toStatus: POMS_FACTORY_EDIT_REQUEST_STATUS.REVISED_PENDING_REVIEW,
        note: requestNote,
        actorUserId,
        snapshot: buildEventSnapshot(payload),
      });
      return requireEditRequestInTransaction(trx, id);
    });
  },

  async reviewEditRequest(
    id: number,
    input: ReviewPomsFactoryEditRequestInput,
    actorUserId: number,
    access?: Pick<FactoryAccess, 'scope' | 'regionalAccess'>,
  ): Promise<PomsFactoryEditRequestDTO> {
    return db.transaction(async (trx) => {
      const request = await trx<EditRequestRow>('poms_factory_edit_requests')
        .where('id', id)
        .whereNull('deleted_at')
        .forUpdate()
        .first();
      if (!request) throw new NotFoundError('POMS factory edit request not found');
      if (
        access &&
        !(await buildEditRequestsQuery({ ...access, actorUserId }, trx)
          .where('req.id', id)
          .select('req.id')
          .first())
      ) {
        throw new ForbiddenError('POMS factory edit request is outside the approval scope');
      }
      if (
        input.decision !== POMS_FACTORY_EDIT_REQUEST_ACTION.REJECT &&
        !REVIEWABLE_STATUSES.includes(request.status)
      ) {
        throw new ConflictError(
          'POMS factory edit request cannot be reviewed from its current status',
          {
            currentStatus: request.status,
            allowedStatuses: REVIEWABLE_STATUSES,
          },
        );
      }
      const transition = reviewTransition(input);
      if (transition.status === POMS_FACTORY_EDIT_REQUEST_STATUS.APPROVED) {
        await applyApprovedRequestInTransaction(trx, request, actorUserId);
      }
      const now = trx.fn.now();
      await trx('poms_factory_edit_requests')
        .where('id', id)
        .update({
          status: transition.status,
          is_open: transition.isOpen,
          revision_reason:
            input.decision === POMS_FACTORY_EDIT_REQUEST_ACTION.REQUEST_REVISION
              ? (input.revisionReason ?? null)
              : null,
          officer_note: input.officerNote ?? null,
          reviewed_by: actorUserId,
          reviewed_at: now,
          approved_at:
            transition.status === POMS_FACTORY_EDIT_REQUEST_STATUS.APPROVED
              ? now
              : request.approved_at,
          updated_by: actorUserId,
          updated_at: now,
        });
      await insertEvent(trx, {
        requestId: id,
        action: input.decision,
        fromStatus: request.status,
        toStatus: transition.status,
        note:
          input.decision === POMS_FACTORY_EDIT_REQUEST_ACTION.REQUEST_REVISION
            ? (input.revisionReason ?? null)
            : (input.officerNote ?? null),
        actorUserId,
        snapshot: toStoredEventSnapshot(request),
      });
      return requireEditRequestInTransaction(trx, id);
    });
  },
};

function invalidCancellationTransition(id: number, status: PomsFactoryEditRequestStatus): AppError {
  return new AppError('ไม่สามารถยกเลิกคำขอในสถานะปัจจุบันได้', 409, 'INVALID_STATUS_TRANSITION', {
    id,
    status,
    allowedStatuses: CANCELLABLE_POMS_FACTORY_EDIT_REQUEST_STATUSES,
  });
}

export function buildConnectedFactoryRowsQueryForTests(
  access: FactoryAccess,
  search?: string,
): Knex.QueryBuilder<ConnectedFactoryRow, ConnectedFactoryRow[]> {
  return buildConnectedFactoryRowsQuery(access, search);
}

export function buildFactoryFormContactsQueryForTests(
  eligibleFactoryId: number,
  systemType?: ConnectionSystemType,
  lockForUpdate = false,
): Knex.QueryBuilder<FactoryFormContactRow, FactoryFormContactRow[]> {
  return buildFactoryFormContactsQuery(eligibleFactoryId, systemType, db, lockForUpdate);
}

export function toPomsFactoryFormContactsForTests(
  row: FactoryFormContactRow,
): PomsFactoryFormContactsDTO {
  return toPomsFactoryFormContacts(row);
}

export function buildLockedCurrentFactoryProfileQueryForTests(
  executor: DbExecutor,
  eligibleFactoryId: number,
): Knex.QueryBuilder<ConnectedFactoryRow, ConnectedFactoryRow[]> {
  return buildLockedCurrentFactoryProfileQuery(executor, eligibleFactoryId);
}

export function buildEditRequestsQueryForTests(
  access: FactoryAccess,
): Knex.QueryBuilder<EditRequestRow, EditRequestRow[]> {
  return buildEditRequestsQuery(access);
}

export function buildApprovedPomsFactoryProfilePatchesForTests(proposed: PomsFactoryProfileDTO) {
  return buildApprovedPomsFactoryProfilePatches(proposed);
}

export function buildApprovedMeasurementPointWritePatchForTests(point: PomsMeasurementPointDTO) {
  return buildApprovedMeasurementPointWritePatch(point);
}

export function buildApprovedPomsMeasurementPointUpdatesForTests(
  current: PomsMeasurementPointDTO[],
  proposed: PomsMeasurementPointDTO[],
) {
  return buildApprovedPomsMeasurementPointUpdates(current, proposed);
}

export function buildPendingRequestCountsQueryForTests(ids: number[]) {
  return buildPendingRequestCountsQuery(ids).toSQL();
}

export function summarizeConnectedFactoryRowsForTests(
  rows: ConnectedFactoryRow[],
): OperatorFactoryTableRowDTO[] {
  return summarizeFactoriesForOperatorRows(rows);
}

export function toPomsFactoryDetailForTests(
  rows: ConnectedFactoryRow[],
  pendingEditRequestCount: number,
): PomsFactoryDetailDTO {
  return toFactoryDetail(rows, pendingEditRequestCount);
}

export function toPomsParameterDisplayNamesForTests(
  parameters: string[],
  instruments: MeasurementInstrumentsInput | null = null,
): string[] {
  return toPomsParameterDisplayNames(parameters, instruments);
}

async function applyApprovedRequestInTransaction(
  trx: Knex.Transaction,
  request: EditRequestRow,
  actorUserId: number,
): Promise<void> {
  const currentContacts = readContactSnapshot(request.current_contacts_json);
  const proposedContacts = readContactSnapshot(request.proposed_contacts_json);
  if (Boolean(currentContacts) !== Boolean(proposedContacts))
    throw new ConflictError('Stored contact snapshot pair is incomplete');
  const contactChanges = contactsChanged(currentContacts, proposedContacts);
  if (request.form_type === POMS_FACTORY_EDIT_REQUEST_FORM_TYPE.MEASUREMENT_POINTS) {
    const currentMeasurementPoints = requireMeasurementPointSnapshotArray(
      request.current_measurement_points_json,
    );
    const latestProfile = await lockCurrentFactoryProfile(trx, Number(request.eligible_factory_id));
    await ensureContactSnapshotStillCurrent(
      trx,
      latestProfile.eligibleFactoryId,
      currentContacts,
      latestProfile,
    );
    const currentLiveMeasurementPoints = latestProfile.measurementPoints;
    ensureSameMeasurementPointsVersion(currentMeasurementPoints, currentLiveMeasurementPoints);
    const proposedMeasurementPoints = requireMeasurementPointSnapshotArray(
      request.proposed_measurement_points_json,
    );
    const currentFactory = requireProfileSnapshot(request.current_factory_json);
    const proposedFactory = requireProfileSnapshot(request.proposed_factory_json);
    const profileChanged = latestProfile.connectedProfiles
      ? changedFactoryProfileGroups(currentFactory, proposedFactory).size > 0
      : JSON.stringify(buildApprovedPomsFactoryProfilePatches(currentFactory)) !==
        JSON.stringify(buildApprovedPomsFactoryProfilePatches(proposedFactory));
    const pointUpdates = buildApprovedPomsMeasurementPointUpdates(
      currentMeasurementPoints,
      proposedMeasurementPoints,
    );
    if (!profileChanged && pointUpdates.length === 0 && !contactChanges) {
      throw new ConflictError('POMS measurement-point edit request does not contain any changes');
    }
    if (profileChanged) {
      await applyApprovedFactoryProfileInTransaction(
        trx,
        request,
        prepareApprovedFactoryProfilePatches(
          request,
          latestProfile,
          currentFactory,
          proposedFactory,
        ),
        actorUserId,
        latestProfile.factoryProfileRevision,
      );
    }
    await applyApprovedContacts(trx, request, currentContacts, proposedContacts, actorUserId);
    await applyApprovedMeasurementPointsInTransaction(
      trx,
      Number(request.eligible_factory_id),
      pointUpdates,
      actorUserId,
    );
    return;
  }

  const latestProfile = await lockCurrentFactoryProfile(trx, Number(request.eligible_factory_id));
  const patches = prepareApprovedFactoryProfilePatches(
    request,
    latestProfile,
    requireProfileSnapshot(request.current_factory_json),
    requireProfileSnapshot(request.proposed_factory_json),
  );
  await ensureContactSnapshotStillCurrent(
    trx,
    latestProfile.eligibleFactoryId,
    currentContacts,
    latestProfile,
  );
  await applyApprovedContacts(trx, request, currentContacts, proposedContacts, actorUserId);
  await applyApprovedFactoryProfileInTransaction(
    trx,
    request,
    patches,
    actorUserId,
    latestProfile.factoryProfileRevision,
  );
}

async function applyApprovedFactoryProfileInTransaction(
  trx: Knex.Transaction,
  request: EditRequestRow,
  patches: ReturnType<typeof buildApprovedPomsFactoryProfilePatches>,
  actorUserId: number,
  expectedRevision?: number,
): Promise<void> {
  if (isCanonicalFactoryProfilesEnabled()) {
    await updateFactoryProfileInTransaction(
      trx,
      Number(request.eligible_factory_id),
      {
        ...patches.eligible,
        front_photos_json: patches.connected.factory_front_photos_json,
        logo_json: patches.connected.factory_logo_json,
      },
      actorUserId,
      'POMS_APPROVAL',
      expectedRevision,
    );
    return;
  }
  if (Object.keys(patches.connected).length === 0) return;

  const connectedPointUpdateCount = await trx('cems_wpms_connected_measurement_points')
    .where('eligible_factory_id', request.eligible_factory_id)
    .whereNull('deleted_at')
    .update({
      ...patches.connected,
      updated_by: actorUserId,
      updated_at: trx.fn.now(),
    });
  if (connectedPointUpdateCount === 0) {
    throw new ConflictError('Connected POMS factory is no longer active');
  }
  if (Object.keys(patches.eligible).length === 0) return;

  const eligibleFactoryUpdateCount = await trx('eligible_factories')
    .where('id', request.eligible_factory_id)
    .whereNull('deleted_at')
    .update({
      ...patches.eligible,
      updated_by: actorUserId,
      updated_at: trx.fn.now(),
    });
  if (eligibleFactoryUpdateCount === 0) {
    throw new ConflictError('Eligible factory is no longer active');
  }
}

async function applyApprovedMeasurementPointsInTransaction(
  trx: Knex.Transaction,
  eligibleFactoryId: number,
  updates: ReturnType<typeof buildApprovedPomsMeasurementPointUpdates>,
  actorUserId: number,
): Promise<void> {
  for (const update of updates) {
    const updatedCount = await trx('cems_wpms_connected_measurement_points')
      .where('id', update.connectedPointId)
      .where('eligible_factory_id', eligibleFactoryId)
      .whereNull('deleted_at')
      .update({
        ...update.patch,
        updated_by: actorUserId,
        updated_at: trx.fn.now(),
      });
    if (updatedCount !== 1) {
      throw new ConflictError('Connected POMS measurement point is no longer active', {
        connectedPointId: update.connectedPointId,
      });
    }
    if (update.parameterChange) {
      await reconcileApprovedStationParameters(
        trx,
        update.parameterChange.stationId,
        update.parameterChange.parameters,
        actorUserId,
      );
    }
  }
}

const FACTORY_PROFILE_GROUPS = [
  'coordinates',
  'eia',
  'projectName',
  'frontPhotos',
  'logo',
] as const;
type FactoryProfileGroup = (typeof FACTORY_PROFILE_GROUPS)[number];

function changedFactoryProfileGroups(
  before: EditableFactoryProfile,
  after: EditableFactoryProfile,
) {
  const changes: Record<FactoryProfileGroup, boolean> = {
    coordinates: before.latitude !== after.latitude || before.longitude !== after.longitude,
    eia: before.eia !== after.eia || (before.eia === 'อื่นๆ' && before.eiaOther !== after.eiaOther),
    projectName: before.projectName !== after.projectName,
    frontPhotos: !isDeepStrictEqual(before.factoryFrontPhotos, after.factoryFrontPhotos),
    logo: !isDeepStrictEqual(before.factoryLogo, after.factoryLogo),
  };
  return new Set(FACTORY_PROFILE_GROUPS.filter((group) => changes[group]));
}

function buildApprovedPomsFactoryProfilePatches(
  proposed: EditableFactoryProfile,
  groups?: ReadonlySet<FactoryProfileGroup>,
) {
  const includes = (group: FactoryProfileGroup) => groups?.has(group) ?? true;
  const hasEia = proposed.eia == null ? null : deriveHasEiaFromAssessment(proposed.eia);
  const eiaOther = proposed.eia === 'อื่นๆ' ? proposed.eiaOther : null;
  return {
    connected: {
      ...(includes('coordinates') && {
        factory_latitude: proposed.latitude,
        factory_longitude: proposed.longitude,
      }),
      ...(includes('eia') && {
        factory_eia_assessment: proposed.eia,
        factory_eia_other: eiaOther,
        factory_has_eia: hasEia,
      }),
      ...(includes('projectName') && { factory_project_name: proposed.projectName }),
      ...(includes('frontPhotos') && {
        factory_front_photos_json: proposed.factoryFrontPhotos.length
          ? JSON.stringify(proposed.factoryFrontPhotos)
          : null,
      }),
      ...(includes('logo') && {
        factory_logo_json: proposed.factoryLogo ? JSON.stringify(proposed.factoryLogo) : null,
      }),
    },
    eligible: {
      ...(includes('coordinates') && {
        latitude: proposed.latitude,
        longitude: proposed.longitude,
      }),
      ...(includes('eia') && {
        eia_assessment: proposed.eia,
        eia_other: eiaOther,
        has_eia: hasEia,
      }),
      ...(includes('projectName') && { project_name: proposed.projectName }),
    },
  };
}

export function buildApprovedMeasurementPointWritePatch(
  point: PomsMeasurementPointDTO,
  actorUserId?: number,
  updatedAt?: Knex.Raw | Date | string,
) {
  return {
    ...(point.officerNotificationEmails === undefined
      ? {}
      : {
          officer_notification_emails_json: JSON.stringify(point.officerNotificationEmails),
        }),
    point_name: point.pointName,
    monitoring_point_status: point.monitoringPointStatus ?? null,
    details_json: point.details ? JSON.stringify(point.details) : null,
    documents_json:
      point.documentsAndImages.length > 0 ? JSON.stringify(point.documentsAndImages) : null,
    instruments_json: point.measurementInstruments
      ? JSON.stringify(point.measurementInstruments)
      : null,
    ...(actorUserId == null ? {} : { updated_by: actorUserId }),
    ...(updatedAt == null ? {} : { updated_at: updatedAt }),
  };
}

export function buildApprovedPomsMeasurementPointUpdates(
  currentPoints: PomsMeasurementPointDTO[],
  proposedPoints: PomsMeasurementPointDTO[],
) {
  if (currentPoints.length !== proposedPoints.length) {
    throw new ConflictError('Stored POMS measurement-point proposal changed point identities');
  }

  const currentById = new Map(
    currentPoints.map((point) => [point.connectedPointId, point] as const),
  );

  return proposedPoints.flatMap((proposed) => {
    const current = currentById.get(proposed.connectedPointId);
    if (!current) {
      throw new ConflictError('Stored POMS measurement-point proposal changed point identities', {
        connectedPointId: proposed.connectedPointId,
      });
    }
    if (
      JSON.stringify(immutableMeasurementPointState(current)) !==
      JSON.stringify(immutableMeasurementPointState(proposed))
    ) {
      throw new ConflictError('Stored POMS measurement-point proposal changed immutable fields', {
        connectedPointId: proposed.connectedPointId,
      });
    }
    let requested: string[] | undefined;
    let previousRequested: string[] | undefined;
    try {
      // Existing connection snapshots may contain null for an unspecified list.
      // New edit submissions reject null at validation; old snapshots keep their parameters.
      requested =
        proposed.details?.requestedParameters == null
          ? undefined
          : requestedPointParameters(proposed.details);
      previousRequested =
        current.details?.requestedParameters == null
          ? undefined
          : requestedPointParameters(current.details);
    } catch {
      throw new ConflictError(
        'Stored POMS measurement-point proposal has invalid requested parameters',
      );
    }
    const snapshotParametersChanged =
      JSON.stringify(proposed.parameters) !== JSON.stringify(current.parameters);
    if (
      snapshotParametersChanged &&
      (requested === undefined || JSON.stringify(proposed.parameters) !== JSON.stringify(requested))
    ) {
      throw new ConflictError(
        'Stored POMS measurement-point proposal changed parameters without matching requestedParameters',
      );
    }
    // Support pending requests saved before parameters were derived into the proposal snapshot.
    const requestedChanged =
      requested !== undefined &&
      JSON.stringify(requested) !== JSON.stringify(previousRequested ?? current.parameters);
    const parameters =
      (snapshotParametersChanged || requestedChanged) && requested !== undefined
        ? requested
        : current.parameters;
    const parametersChanged = JSON.stringify(parameters) !== JSON.stringify(current.parameters);
    const effective = {
      ...proposed,
      parameters,
      // Pending proposals may predate eligibility preservation. The baseline is checked under lock.
      details: preserveEligibleParameters(current.details, proposed.details),
      measurementInstruments: parametersChanged
        ? alignPointInstruments(proposed.measurementInstruments, parameters)
        : proposed.measurementInstruments,
    };
    if (
      !parametersChanged &&
      JSON.stringify(editableMeasurementPointState(current)) ===
        JSON.stringify(editableMeasurementPointState(effective))
    ) {
      return [];
    }
    return [
      {
        connectedPointId: proposed.connectedPointId,
        patch: {
          ...buildApprovedMeasurementPointWritePatch(effective),
          ...(parametersChanged ? { parameters_json: JSON.stringify(parameters) } : {}),
        },
        parameterChange: parametersChanged
          ? { stationId: proposed.pointCode ?? proposed.pointName, parameters }
          : null,
      },
    ];
  });
}

function immutableMeasurementPointState(point: PomsMeasurementPointDTO) {
  return {
    connectedPointId: point.connectedPointId,
    sourceMeasurementPointId: point.sourceMeasurementPointId,
    eligibleFactoryId: point.eligibleFactoryId,
    factoryId: point.factoryId,
    factoryName: point.factoryName,
    systemType: point.systemType,
    pointCode: point.pointCode,
    pointType: point.pointType,
    updatedAt: point.updatedAt,
  };
}

function buildFactoryFormContactsQuery(
  eligibleFactoryId: number,
  systemType?: ConnectionSystemType,
  executor: DbExecutor = db,
  lockForUpdate = false,
): Knex.QueryBuilder<FactoryFormContactRow, FactoryFormContactRow[]> {
  // Knex MSSQL forUpdate() appends WITH after JOIN ON (invalid SQL Server syntax).
  // Lock each table at its reference, including the source contact row, until commit.
  const pointTable = lockForUpdate
    ? executor.raw('?? AS ?? WITH (UPDLOCK)', ['cems_wpms_connected_measurement_points', 'cp'])
    : 'cems_wpms_connected_measurement_points as cp';
  const sourceTable = lockForUpdate
    ? executor.raw('?? AS ?? WITH (UPDLOCK)', ['cems_wpms_connection_requests', 'req'])
    : 'cems_wpms_connection_requests as req';
  const query = executor<FactoryFormContactRow>(pointTable)
    .innerJoin(sourceTable, 'req.id', 'cp.source_request_id')
    .where('cp.eligible_factory_id', eligibleFactoryId)
    .whereNull('cp.deleted_at')
    .whereNull('req.deleted_at')
    .select(
      'cp.contact_persons_json as live_contact_persons_json',
      'cp.notification_emails_json as live_notification_emails_json',
      'req.contact_name',
      'req.contact_phone',
      'req.contact_email',
      'req.contact_persons_json',
      'req.notification_emails_json',
      'req.officer_notification_emails_json',
      'req.information_provider_name',
      'req.information_provider_position',
    )
    .orderBy('req.created_at', 'desc')
    .orderBy('req.id', 'desc') as unknown as Knex.QueryBuilder<
    FactoryFormContactRow,
    FactoryFormContactRow[]
  >;
  if (systemType) query.where('cp.system_type', systemType);
  return query;
}

function editableMeasurementPointState(point: PomsMeasurementPointDTO) {
  return {
    officerNotificationEmails: point.officerNotificationEmails,
    pointName: point.pointName,
    monitoringPointStatus: point.monitoringPointStatus,
    details: point.details,
    documentsAndImages: point.documentsAndImages,
    measurementInstruments: point.measurementInstruments,
  };
}

function buildConnectedFactoryRowsQuery(
  access: FactoryAccess,
  search?: string,
  executor: DbExecutor = db,
): Knex.QueryBuilder<ConnectedFactoryRow, ConnectedFactoryRow[]> {
  const builder = executor<ConnectedFactoryRow>(
    factoryProfileReadTable('cems_wpms_connected_measurement_points', 'cp'),
  )
    // Read point metadata from its live row in both legacy and canonical modes.
    .innerJoin(
      'cems_wpms_connected_measurement_points as cp_notifications',
      'cp_notifications.id',
      'cp.id',
    )
    .leftJoin('cems_wpms_connection_requests as email_source', function joinEmailSource() {
      this.on('email_source.id', '=', 'cp.source_request_id').andOnNull('email_source.deleted_at');
    })
    .innerJoin(factoryProfileReadTable('eligible_factories', 'ef'), function joinEligibleFactory() {
      this.on('ef.id', '=', 'cp.eligible_factory_id').andOnNull('ef.deleted_at');
    })
    .leftJoin(factoryAccessReadTable('f'), function joinFactory() {
      this.on(function joinFactoryKeys() {
        this.on('f.fid', '=', 'ef.source_factory_id')
          .orOn('f.code', '=', 'ef.source_factory_id')
          .orOn('f.fid', '=', 'ef.factory_registration_no_new')
          .orOn('f.code', '=', 'ef.factory_registration_no_new');
      }).andOnNull('f.deleted_at');
    })
    .leftJoin('provinces as p', 'p.name_th', 'ef.province_name')
    .leftJoin('industrial_estates as ie', 'ie.name_th', 'ef.industrial_estate_name')
    .leftJoin(
      'poms_factory_status_management as fsm',
      'fsm.eligible_factory_id',
      'cp.eligible_factory_id',
    )
    .whereNull('cp.deleted_at');

  if (search) {
    const keyword = `%${search.trim()}%`;
    builder.where((whereBuilder) => {
      whereBuilder
        .where('cp.factory_name', 'like', keyword)
        .orWhere('cp.factory_id', 'like', keyword)
        .orWhere('cp.factory_registration_no', 'like', keyword)
        .orWhere('ef.factory_registration_no_new', 'like', keyword)
        .orWhere('ef.factory_registration_no_old', 'like', keyword)
        .orWhere('cp.point_name', 'like', keyword)
        .orWhere('cp.point_code', 'like', keyword);
    });
  }
  applyFactoryAccess(builder, access);
  if (isCanonicalFactoryProfilesEnabled()) {
    builder.select('cp.factory_profile_revision', 'cp.factory_profile_updated_at');
  }
  return builder
    .select(
      'cp_notifications.officer_notification_emails_json',
      'email_source.officer_notification_emails_json as source_officer_notification_emails_json',
      'fsm.state_json as management_state_json',
      'cp.id as connected_point_id',
      'cp.source_measurement_point_id',
      'cp.eligible_factory_id',
      'cp.factory_id',
      'cp.factory_name',
      'cp.factory_registration_no',
      'cp.factory_address',
      'cp.factory_latitude',
      'cp.factory_longitude',
      'cp.factory_eia_assessment',
      'cp.factory_eia_other',
      'cp.factory_project_name',
      'cp.factory_front_photos_json',
      'cp.factory_logo_json',
      'ef.province_name as province_name',
      isCanonicalFactoryProfilesEnabled()
        ? 'ef.industrial_estate_name as industrial_estate_name'
        : 'ie.name_th as industrial_estate_name',
      'ef.factory_registration_no_new',
      'ef.factory_registration_no_old',
      'ef.business_activity',
      'ef.factory_type_sequence',
      'cp.system_type',
      'cp.point_name',
      'cp.point_code',
      'cp.point_type',
      'cp.parameters_json',
      'cp.monitoring_point_status',
      'cp.details_json',
      'cp.documents_json',
      'cp.instruments_json',
      'cp.updated_at',
    )
    .orderBy('cp.factory_name', 'asc')
    .orderBy('cp.factory_id', 'asc')
    .orderBy('cp.point_code', 'asc')
    .orderBy('cp.id', 'asc') as unknown as Knex.QueryBuilder<
    ConnectedFactoryRow,
    ConnectedFactoryRow[]
  >;
}

function buildEditRequestsQuery(
  access: FactoryAccess,
  connection: Knex | Knex.Transaction = db,
): Knex.QueryBuilder<EditRequestRow, EditRequestRow[]> {
  const builder = connection<EditRequestRow>('poms_factory_edit_requests as req')
    .innerJoin(factoryProfileReadTable('eligible_factories', 'ef'), function joinEligibleFactory() {
      this.on('ef.id', '=', 'req.eligible_factory_id').andOnNull('ef.deleted_at');
    })
    .leftJoin(factoryAccessReadTable('f'), function joinFactory() {
      this.on(function joinFactoryKeys() {
        this.on('f.fid', '=', 'ef.source_factory_id')
          .orOn('f.code', '=', 'ef.source_factory_id')
          .orOn('f.fid', '=', 'ef.factory_registration_no_new')
          .orOn('f.code', '=', 'ef.factory_registration_no_new');
      }).andOnNull('f.deleted_at');
    })
    .leftJoin('provinces as p', 'p.name_th', 'ef.province_name')
    .leftJoin('industrial_estates as ie', 'ie.name_th', 'ef.industrial_estate_name')
    .whereNull('req.deleted_at')
    .select('ef.factory_registration_no_new', 'ef.factory_registration_no_old');
  applyFactoryAccess(builder, access);
  return builder as unknown as Knex.QueryBuilder<EditRequestRow, EditRequestRow[]>;
}

function applyFactoryAccess(builder: Knex.QueryBuilder, access: FactoryAccess): void {
  if (requiresAssignedFactoryAccess(access.scope)) {
    applyAssignedFactoryAccessFilter(builder, access.actorUserId);
  }
  applyFactoryPermissionLocationFilter(builder, access.scope, access.regionalAccess);
  applyFactoryRegionalAccessFilter(builder, access.scope, access.regionalAccess);
  if (getAccessScopeValue(access.scope) === 'FACTORY_TYPE_88') {
    applyFactoryType88Filter(builder, 'ef.factory_type_sequence');
  }
}

function getAccessScopeValue(scope: AccessScope): string | null | undefined {
  return scope && typeof scope === 'object' ? scope.scope : scope;
}

function requiresAssignedFactoryAccess(scope: AccessScope): boolean {
  const scopeValue = getAccessScopeValue(scope);
  if (scopeValue === 'ALL') return false;
  if (scopeValue === 'OWN_FACTORY') return true;
  return !['IN_REGION', 'IN_PROVINCE', 'IN_ESTATE', 'FACTORY_TYPE_88'].includes(scopeValue ?? '');
}

function applyFactoryRegionalAccessFilter(
  builder: Knex.QueryBuilder,
  scope: AccessScope,
  regionalAccess?: RegionalAccessDTO | null,
): void {
  // Menu location scopes already apply their own explicit qualifier or profile default.
  if (
    ['ALL', 'FACTORY_TYPE_88', 'IN_REGION', 'IN_PROVINCE', 'IN_ESTATE'].includes(
      getAccessScopeValue(scope) ?? '',
    )
  )
    return;
  const regions = regionalAccess?.regions?.map((value) => value.trim()).filter(Boolean) ?? [];
  if (regions.length > 0) builder.whereIn('p.region', [...new Set(regions)]);
}

function applyFactoryPermissionLocationFilter(
  builder: Knex.QueryBuilder,
  scope: AccessScope,
  regionalAccess?: RegionalAccessDTO | null,
): void {
  const scopeValue = getAccessScopeValue(scope);
  if (!scope || typeof scope !== 'object') {
    if (scopeValue === 'IN_REGION' || scopeValue === 'IN_PROVINCE' || scopeValue === 'IN_ESTATE') {
      builder.whereRaw('1 = 0');
    }
    return;
  }
  if (scope.scope === 'IN_REGION') {
    const regions = resolveAssignedRegions(scope.region, regionalAccess);
    if (regions.length === 0) builder.whereRaw('1 = 0');
    else builder.whereIn('p.region', regions);
  }
  if (scope.scope === 'IN_PROVINCE') {
    const province = normalizeLocationValue(scope.province);
    if (!province) builder.whereRaw('1 = 0');
    else builder.where('ef.province_name', province);
  }
  if (scope.scope === 'IN_ESTATE') {
    const estate = getScopeEstateValue(scope);
    if (!estate) builder.whereRaw('1 = 0');
    else {
      builder.where((estateBuilder) => {
        estateBuilder
          .where('ie.code', estate)
          .orWhere('ie.name_th', estate)
          .orWhereRaw('CAST(ie.id as varchar(32)) = ?', [estate]);
      });
    }
  }
}

function getScopeEstateValue(scope: PermissionScopeDetails): string | null {
  const values = [
    Reflect.get(scope as unknown as Record<string, unknown>, 'estateCode'),
    Reflect.get(scope as unknown as Record<string, unknown>, 'estateName'),
    Reflect.get(scope as unknown as Record<string, unknown>, 'estate'),
    Reflect.get(scope as unknown as Record<string, unknown>, 'estateId'),
  ];
  for (const value of values) {
    if (typeof value === 'string') {
      const normalized = normalizeLocationValue(value);
      if (normalized) return normalized;
    }
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }
  return null;
}

function normalizeLocationValue(value: string | null | undefined): string | null {
  const normalized = value?.trim();
  return normalized && normalized.toLowerCase() !== 'all' ? normalized : null;
}

async function lockCurrentFactoryProfile(
  trx: Knex.Transaction,
  eligibleFactoryId: number,
): Promise<LockedFactoryProfile> {
  const profile = await lockFactoryProfileInTransaction(trx, eligibleFactoryId);
  const lockedRows = await buildLockedCurrentFactoryProfileQuery(trx, eligibleFactoryId);
  if (lockedRows.length === 0)
    throw new ConflictError('Connected POMS factory is no longer active');
  if (!isCanonicalFactoryProfilesEnabled()) {
    const points = uniqueConnectedPointRows(lockedRows);
    return {
      ...toFactoryDetail(points, 0),
      connectedProfiles: points.map(readConnectedFactoryProfile),
    };
  }
  if (!profile) throw new ConflictError('Current factory profile is not ready');
  const rows = await buildConnectedFactoryRowsQuery(
    { actorUserId: 0, scope: 'ALL' },
    undefined,
    trx,
  ).where('cp.eligible_factory_id', eligibleFactoryId);
  if (rows.length === 0) throw new ConflictError('Connected POMS factory is no longer active');
  return {
    ...toFactoryDetail(uniqueConnectedPointRows(rows), 0),
    factoryProfileRevision: Number(profile.revision),
  };
}

function buildLockedCurrentFactoryProfileQuery(
  executor: DbExecutor,
  eligibleFactoryId: number,
): Knex.QueryBuilder<ConnectedFactoryRow, ConnectedFactoryRow[]> {
  // Knex MSSQL forUpdate() puts the hint after JOINs; bind it to the live table instead.
  return executor<ConnectedFactoryRow>(
    executor.raw('?? AS ?? WITH (UPDLOCK)', ['cems_wpms_connected_measurement_points', 'cp']),
  )
    .innerJoin('eligible_factories as ef', function joinEligibleFactory() {
      this.on('ef.id', '=', 'cp.eligible_factory_id').andOnNull('ef.deleted_at');
    })
    .leftJoin('cems_wpms_connection_requests as email_source', function joinEmailSource() {
      this.on('email_source.id', '=', 'cp.source_request_id').andOnNull('email_source.deleted_at');
    })
    .leftJoin('provinces as p', 'p.name_th', 'ef.province_name')
    .leftJoin('industrial_estates as ie', 'ie.name_th', 'ef.industrial_estate_name')
    .where('cp.eligible_factory_id', eligibleFactoryId)
    .whereNull('cp.deleted_at')
    .select(
      'cp.officer_notification_emails_json',
      'email_source.officer_notification_emails_json as source_officer_notification_emails_json',
      'cp.id as connected_point_id',
      'cp.source_measurement_point_id',
      'cp.eligible_factory_id',
      'cp.factory_id',
      'cp.factory_name',
      'cp.factory_registration_no',
      'cp.factory_address',
      'cp.factory_latitude',
      'cp.factory_longitude',
      'cp.factory_eia_assessment',
      'cp.factory_eia_other',
      'cp.factory_project_name',
      'cp.factory_front_photos_json',
      'cp.factory_logo_json',
      isCanonicalFactoryProfilesEnabled()
        ? 'ef.province_name as province_name'
        : 'p.name_th as province_name',
      isCanonicalFactoryProfilesEnabled()
        ? 'ef.industrial_estate_name as industrial_estate_name'
        : 'ie.name_th as industrial_estate_name',
      'ef.business_activity',
      'ef.factory_type_sequence',
      'cp.system_type',
      'cp.point_name',
      'cp.point_code',
      'cp.point_type',
      'cp.parameters_json',
      'cp.monitoring_point_status',
      'cp.details_json',
      'cp.documents_json',
      'cp.instruments_json',
      'cp.updated_at',
    );
}

function summarizeFactoriesForOperatorRows(
  rows: ConnectedFactoryRow[],
): OperatorFactoryTableRowDTO[] {
  const grouped = new Map<number, ConnectedFactoryRow[]>();
  uniqueConnectedPointRows(rows).forEach((row) => {
    const id = Number(row.eligible_factory_id);
    grouped.set(id, [...(grouped.get(id) ?? []), row]);
  });
  return [...grouped.values()].map((factoryRows) => toOperatorFactoryTableRow(factoryRows));
}

function toFactoryDetail(
  rows: ConnectedFactoryRow[],
  pendingEditRequestCount: number,
): PomsFactoryDetailDTO {
  const sortedByProfileVersion = [...rows].sort(
    (left, right) => toTimestamp(right.updated_at) - toTimestamp(left.updated_at),
  );
  const first = sortedByProfileVersion[0];
  const { factoryClass, factorySubclass } = splitFactoryTypeSequence(first.factory_type_sequence);
  const statuses = readPomsManagedStatuses(first.management_state_json, currentStatusScopes(rows));
  return {
    ...statuses.factory,
    eligibleFactoryId: Number(first.eligible_factory_id),
    factoryId: first.factory_id,
    factoryRegistrationNo: displayFactoryRegistration(first),
    factoryName: first.factory_name,
    industryMainOrder: factoryClass,
    industryMainOrderLabel: factoryClass ? `ประเภทโรงงานลำดับที่ ${factoryClass}` : null,
    industrySubOrder: factorySubclass,
    businessActivity: first.business_activity,
    factoryAddress: first.factory_address,
    provinceName: first.province_name,
    industrialEstateName: first.industrial_estate_name,
    ...readConnectedFactoryProfile(first),
    updatedAt: toIsoStringRequired(
      isCanonicalFactoryProfilesEnabled()
        ? (first.factory_profile_updated_at ?? first.updated_at)
        : first.updated_at,
    ),
    systemTypes: [...new Set(rows.map((row) => row.system_type))].sort(),
    measurementPointCount: rows.length,
    pendingEditRequestCount,
    measurementPoints: rows.map((row) =>
      toMeasurementPointDTO(row, statuses.measurementPoints.get(Number(row.connected_point_id))),
    ),
  };
}

function readConnectedFactoryProfile(row: ConnectedFactoryRow): EditableFactoryProfile {
  return {
    latitude: toNullableNumber(row.factory_latitude),
    longitude: toNullableNumber(row.factory_longitude),
    eia: row.factory_eia_assessment,
    eiaOther: row.factory_eia_other,
    projectName: row.factory_project_name,
    factoryFrontPhotos: parseJsonArray<RequestDocumentImageInput>(row.factory_front_photos_json),
    factoryLogo: parseJsonObject<RequestDocumentImageInput>(row.factory_logo_json),
  };
}

function toPomsFactoryFormContacts(row: FactoryFormContactRow): PomsFactoryFormContactsDTO {
  const parsedContacts = parseJsonArray<ContactPersonInput>(row.contact_persons_json).filter(
    (contact) =>
      typeof contact?.name === 'string' &&
      contact.name.trim().length > 0 &&
      typeof contact.phone === 'string' &&
      contact.phone.trim().length > 0,
  );
  const contactPersons =
    parsedContacts.length > 0
      ? parsedContacts
      : row.contact_name.trim() && row.contact_phone.trim()
        ? [
            {
              name: row.contact_name,
              phone: row.contact_phone,
              email: row.contact_email,
              position: null,
            },
          ]
        : [];
  const notificationEmails = parseJsonArray<string>(row.notification_emails_json).filter(
    (email) => typeof email === 'string' && email.length > 0,
  );
  const liveContacts =
    row.live_contact_persons_json == null
      ? null
      : parseJsonArray<ContactPersonInput>(row.live_contact_persons_json);
  const liveEmails =
    row.live_notification_emails_json == null
      ? null
      : parseJsonArray<string>(row.live_notification_emails_json);
  return {
    contactName: liveContacts ? (liveContacts[0]?.name ?? '') : row.contact_name,
    contactPhone: liveContacts ? (liveContacts[0]?.phone ?? '') : row.contact_phone,
    contactEmail: liveContacts ? (liveContacts[0]?.email ?? null) : row.contact_email,
    informationProviderName: row.information_provider_name ?? null,
    informationProviderPosition: row.information_provider_position ?? null,
    contactPersons: liveContacts ?? contactPersons,
    notificationEmails:
      liveEmails ??
      (notificationEmails.length > 0
        ? notificationEmails
        : row.contact_email
          ? [row.contact_email]
          : []),
    officerNotificationEmails: parseJsonArray<string>(row.officer_notification_emails_json).filter(
      (email) => typeof email === 'string' && email.length > 0,
    ),
  };
}

function toOperatorFactoryTableRow(rows: ConnectedFactoryRow[]): OperatorFactoryTableRowDTO {
  const sortedByProfileVersion = [...rows].sort(
    (left, right) => toTimestamp(right.updated_at) - toTimestamp(left.updated_at),
  );
  const first = sortedByProfileVersion[0];
  const { factoryClass, factorySubclass } = splitFactoryTypeSequence(first.factory_type_sequence);

  const managed = readPomsManagedStatuses(
    first.management_state_json,
    currentStatusScopes(rows),
  ).factory;

  return {
    id: Number(first.eligible_factory_id),
    factoryId: first.factory_id,
    factoryName: first.factory_name,
    newRegistrationNo: first.factory_registration_no_new,
    oldRegistrationNo: first.factory_registration_no_old,
    industryType: first.business_activity,
    industryMainOrder: factoryClass,
    industrySubOrder: factorySubclass,
    businessActivity: first.business_activity,
    eia: first.factory_eia_assessment,
    projectName: first.factory_project_name,
    address: first.factory_address,
    latitude: toNullableString(first.factory_latitude),
    longitude: toNullableString(first.factory_longitude),
    province: first.province_name,
    officerNotificationEmails: [...new Set(rows.flatMap(currentPointOfficerEmails))],
    isEligible: true,
    eligibilityStatus: 'เข้าข่าย',
    monitoringPointCount: rows.length,
    requestStatusCode: CONNECTION_REQUEST_STATUS.CONNECTED,
    eligibilityRequest: null,
    canRequestEligibility: false,
    status: managed.status,
  };
}

function toProfile(factory: PomsFactoryProfileDTO): PomsFactoryProfileDTO {
  return {
    eligibleFactoryId: factory.eligibleFactoryId,
    factoryId: factory.factoryId,
    factoryRegistrationNo: factory.factoryRegistrationNo,
    factoryName: factory.factoryName,
    industryMainOrder: factory.industryMainOrder,
    industryMainOrderLabel: factory.industryMainOrderLabel,
    industrySubOrder: factory.industrySubOrder,
    businessActivity: factory.businessActivity,
    factoryAddress: factory.factoryAddress,
    provinceName: factory.provinceName,
    industrialEstateName: factory.industrialEstateName,
    latitude: factory.latitude,
    longitude: factory.longitude,
    eia: factory.eia,
    eiaOther: factory.eiaOther,
    projectName: factory.projectName,
    factoryFrontPhotos: factory.factoryFrontPhotos,
    factoryLogo: factory.factoryLogo,
    updatedAt: factory.updatedAt,
  };
}

function currentStatusScopes(rows: ConnectedFactoryRow[]) {
  return rows.map((row) => ({
    connectedPointId: Number(row.connected_point_id),
    parameters: parseJsonArray<string>(row.parameters_json),
  }));
}

function toMeasurementPointDTO(
  row: ConnectedFactoryRow,
  status: PomsManagedStatusDTO | undefined,
): PomsMeasurementPointDTO {
  const measurementInstruments = parseJsonObject<MeasurementInstrumentsInput>(row.instruments_json);
  return {
    ...status,
    officerNotificationEmails: currentPointOfficerEmails(row),
    connectedPointId: Number(row.connected_point_id),
    sourceMeasurementPointId: Number(row.source_measurement_point_id),
    eligibleFactoryId: Number(row.eligible_factory_id),
    factoryId: row.factory_id,
    factoryName: row.factory_name,
    systemType: row.system_type,
    pointName: row.point_name,
    pointCode: row.point_code,
    pointType: row.point_type,
    parameters: toPomsParameterDisplayNames(
      parseJsonArray<string>(row.parameters_json),
      measurementInstruments,
    ),
    monitoringPointStatus: row.monitoring_point_status ?? null,
    details: parseJsonObject<MeasurementPointDetailsInput>(row.details_json),
    documentsAndImages: parseJsonArray<RequestDocumentImageInput>(row.documents_json),
    measurementInstruments,
    updatedAt: toIsoStringRequired(row.updated_at),
  };
}

export function toPomsParameterDisplayNames(
  parameters: string[],
  instruments: MeasurementInstrumentsInput | null,
): string[] {
  const instrumentLabels = new Map<string, string>();
  for (const instrument of instruments?.parameters ?? []) {
    const label = instrument.parameter?.trim();
    if (!label || !hasParameterUnit(label)) continue;
    const key = parameterNameKey(label);
    if (key && !instrumentLabels.has(key)) instrumentLabels.set(key, label);
  }

  const labels = new Map<string, string>();
  for (const parameter of parameters) {
    const trimmed = parameter.trim();
    if (!trimmed) continue;
    const key = parameterNameKey(trimmed);
    const label = hasParameterUnit(trimmed)
      ? trimmed
      : (instrumentLabels.get(key) ?? PARAMETER_DISPLAY_LABELS[key] ?? trimmed);
    const uniqueKey = label.toLocaleLowerCase('en-US');
    if (!labels.has(uniqueKey)) labels.set(uniqueKey, label);
  }
  return [...labels.values()];
}

function hasParameterUnit(parameter: string): boolean {
  return /\([^)]*\)/u.test(parameter);
}

function parameterNameKey(parameter: string): string {
  return parameter
    .replace(/\([^)]*\)/gu, '')
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, '');
}

function uniqueConnectedPointRows(rows: ConnectedFactoryRow[]): ConnectedFactoryRow[] {
  const seen = new Set<number>();
  return rows.filter((row) => {
    const id = Number(row.connected_point_id);
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

async function listPendingRequestCounts(ids: number[]): Promise<Map<number, number>> {
  if (ids.length === 0) return new Map();
  const rows = (await buildPendingRequestCountsQuery(ids)) as PendingCountRow[];
  return new Map(rows.map((row) => [Number(row.eligible_factory_id), Number(row.total)]));
}

async function pendingCountForFactory(eligibleFactoryId: number | string): Promise<number> {
  return (
    (await listPendingRequestCounts([Number(eligibleFactoryId)])).get(Number(eligibleFactoryId)) ??
    0
  );
}

function buildPendingRequestCountsQuery(ids: number[]) {
  return db('poms_factory_edit_requests')
    .whereIn('eligible_factory_id', ids)
    .where('is_open', true)
    .whereNull('deleted_at')
    .groupBy('eligible_factory_id')
    .select('eligible_factory_id')
    .count({ total: 'id' });
}

async function hydrateEditRequests(
  rows: EditRequestRow[],
  executor: DbExecutor,
): Promise<PomsFactoryEditRequestDTO[]> {
  if (rows.length === 0) return [];
  const events = await listEvents(
    executor,
    rows.map((row) => Number(row.id)),
  );
  return rows.map((row) => toEditRequestDTO(row, events.get(Number(row.id)) ?? []));
}

async function hydrateEditRequest(
  row: EditRequestRow,
  executor: DbExecutor,
): Promise<PomsFactoryEditRequestDTO> {
  const [result] = await hydrateEditRequests([row], executor);
  return result;
}

async function requireEditRequestInTransaction(
  trx: Knex.Transaction,
  id: number,
): Promise<PomsFactoryEditRequestDTO> {
  const row = await buildStoredEditRequestQuery(trx)
    .where('req.id', id)
    .whereNull('req.deleted_at')
    .first();
  if (!row) throw new Error('POMS factory edit request could not be reloaded');
  return hydrateEditRequest(row, trx);
}

function buildStoredEditRequestQuery(executor: DbExecutor) {
  return executor<EditRequestRow>('poms_factory_edit_requests as req')
    .leftJoin(factoryProfileReadTable('eligible_factories', 'ef'), function joinEligibleFactory() {
      this.on('ef.id', '=', 'req.eligible_factory_id').andOnNull('ef.deleted_at');
    })
    .select('req.*', 'ef.factory_registration_no_new', 'ef.factory_registration_no_old');
}

function displayFactoryRegistration(row: {
  factory_registration_no: string;
  factory_registration_no_new?: string | null;
  factory_registration_no_old?: string | null;
}): string {
  return (
    row.factory_registration_no_old?.trim() ||
    row.factory_registration_no_new?.trim() ||
    row.factory_registration_no
  );
}

function serializeTargetIds(payload: EditRequestPayload): string | null {
  if (payload.formType === POMS_FACTORY_EDIT_REQUEST_FORM_TYPE.BASIC_INFO) return '[]';
  return payload.targetMeasurementPointIds
    ? JSON.stringify(payload.targetMeasurementPointIds)
    : null;
}

function toEditRequestSummary(row: EditRequestRow): PomsFactoryEditRequestSummaryDTO {
  return {
    id: Number(row.id),
    requestNo: row.request_no,
    eligibleFactoryId: Number(row.eligible_factory_id),
    factoryId: row.factory_id,
    factoryRegistrationNo: displayFactoryRegistration(row),
    factoryName: row.factory_name,
    provinceName: row.province_name ?? null,
    formType: row.form_type,
    status: row.status,
    statusLabel: POMS_FACTORY_EDIT_REQUEST_STATUS_LABELS[row.status],
    revisionNo: Number(row.revision_no),
    isOpen: Boolean(row.is_open),
    submittedBy: Number(row.submitted_by),
    submittedAt: toIsoStringRequired(row.submitted_at),
    createdAt: toIsoStringRequired(row.created_at),
    updatedAt: toIsoStringRequired(row.updated_at),
    ...resolveEditRequestRowTargets(row),
  };
}

function resolveEditRequestRowTargets(row: EditRequestRow) {
  return resolveEditRequestTargets({
    formType: row.form_type,
    submittedIds: row.target_measurement_point_ids_json,
    currentPoints: row.current_measurement_points_json,
    proposedPoints: row.proposed_measurement_points_json,
    currentContacts: row.current_contacts_json,
    proposedContacts: row.proposed_contacts_json,
  });
}

function toEditRequestDTO(
  row: EditRequestRow,
  events: PomsFactoryEditRequestEventDTO[],
): PomsFactoryEditRequestDTO {
  const proposed = requireProfileSnapshot(row.proposed_factory_json);
  // Registration is read-only display metadata; never rewrite persisted snapshots.
  const registrationNo = displayFactoryRegistration(row);
  const currentMeasurementPoints =
    row.current_measurement_points_json == null
      ? null
      : requireMeasurementPointSnapshotArray(row.current_measurement_points_json);
  const proposedMeasurementPoints =
    row.proposed_measurement_points_json == null
      ? null
      : requireMeasurementPointSnapshotArray(row.proposed_measurement_points_json);
  return {
    id: Number(row.id),
    requestNo: row.request_no,
    eligibleFactoryId: Number(row.eligible_factory_id),
    factoryId: row.factory_id,
    factoryRegistrationNo: registrationNo,
    currentContacts: readContactSnapshot(row.current_contacts_json),
    proposedContacts: readContactSnapshot(row.proposed_contacts_json),
    factoryName: proposed.factoryName,
    formType: row.form_type,
    status: row.status,
    statusLabel: POMS_FACTORY_EDIT_REQUEST_STATUS_LABELS[row.status],
    revisionNo: Number(row.revision_no),
    isOpen: Boolean(row.is_open),
    requestNote: row.request_note,
    revisionReason: row.revision_reason,
    officerNote: row.officer_note,
    currentFactory: {
      ...requireProfileSnapshot(row.current_factory_json),
      factoryRegistrationNo: registrationNo,
    },
    proposedFactory: { ...proposed, factoryRegistrationNo: registrationNo },
    currentMeasurementPoints,
    proposedMeasurementPoints,
    submittedBy: Number(row.submitted_by),
    reviewedBy: toNullableNumber(row.reviewed_by),
    submittedAt: toIsoStringRequired(row.submitted_at),
    reviewedAt: toNullableIsoString(row.reviewed_at),
    approvedAt: toNullableIsoString(row.approved_at),
    createdBy: Number(row.created_by),
    createdAt: toIsoStringRequired(row.created_at),
    updatedAt: toIsoStringRequired(row.updated_at),
    events,
  };
}

async function listEvents(
  executor: DbExecutor,
  requestIds: number[],
): Promise<Map<number, PomsFactoryEditRequestEventDTO[]>> {
  const rows = await executor<EditRequestEventRow>('poms_factory_edit_request_events')
    .leftJoin('users as actor', 'actor.id', 'poms_factory_edit_request_events.actor_user_id')
    .select(
      'poms_factory_edit_request_events.*',
      'actor.first_name as actor_first_name',
      'actor.last_name as actor_last_name',
    )
    .whereIn('poms_factory_edit_request_events.request_id', requestIds)
    .whereNull('poms_factory_edit_request_events.deleted_at')
    .orderBy('poms_factory_edit_request_events.created_at', 'asc')
    .orderBy('poms_factory_edit_request_events.id', 'asc');
  const map = new Map<number, PomsFactoryEditRequestEventDTO[]>();
  rows.forEach((row) => {
    const requestId = Number(row.request_id);
    map.set(requestId, [
      ...(map.get(requestId) ?? []),
      {
        id: Number(row.id),
        action: row.action,
        fromStatus: row.from_status,
        toStatus: row.to_status,
        note: row.event_note,
        actorUserId: Number(row.actor_user_id),
        actorName:
          [row.actor_first_name, row.actor_last_name]
            .map((part) => part?.trim())
            .filter(Boolean)
            .join(' ') || null,
        createdAt: toIsoStringRequired(row.created_at),
      },
    ]);
  });
  return map;
}

async function insertEvent(
  trx: Knex.Transaction,
  input: {
    requestId: number;
    action: PomsFactoryEditRequestAction;
    fromStatus: PomsFactoryEditRequestStatus | null;
    toStatus: PomsFactoryEditRequestStatus;
    note: string | null;
    actorUserId: number;
    snapshot: Record<string, unknown> | PomsFactoryProfileDTO;
  },
): Promise<void> {
  await trx('poms_factory_edit_request_events').insert({
    request_id: input.requestId,
    action: input.action,
    from_status: input.fromStatus,
    to_status: input.toStatus,
    event_note: input.note,
    factory_snapshot_json: JSON.stringify(input.snapshot),
    actor_user_id: input.actorUserId,
    created_by: input.actorUserId,
    updated_by: input.actorUserId,
  });
}

function reviewTransition(input: ReviewPomsFactoryEditRequestInput): {
  status: PomsFactoryEditRequestStatus;
  isOpen: boolean;
} {
  switch (input.decision) {
    case POMS_FACTORY_EDIT_REQUEST_ACTION.APPROVE:
      return { status: POMS_FACTORY_EDIT_REQUEST_STATUS.APPROVED, isOpen: false };
    case POMS_FACTORY_EDIT_REQUEST_ACTION.REQUEST_REVISION:
      return { status: POMS_FACTORY_EDIT_REQUEST_STATUS.REVISION_REQUESTED, isOpen: true };
    case POMS_FACTORY_EDIT_REQUEST_ACTION.REJECT:
      return { status: POMS_FACTORY_EDIT_REQUEST_STATUS.REJECTED, isOpen: false };
  }
}

function ensurePreparedRequestStillCurrent(
  baseline: PomsFactoryDetailDTO,
  payload: EditRequestPayload,
  live: LockedFactoryProfile,
): void {
  if (
    isCanonicalFactoryProfilesEnabled() &&
    payload.formType === POMS_FACTORY_EDIT_REQUEST_FORM_TYPE.MEASUREMENT_POINTS
  ) {
    ensureSameMeasurementPointsVersion(baseline.measurementPoints, live.measurementPoints);
    const profileChanged =
      JSON.stringify(buildApprovedPomsFactoryProfilePatches(baseline)) !==
      JSON.stringify(buildApprovedPomsFactoryProfilePatches(payload.proposedFactory));
    if (!profileChanged) return;
  }
  ensureSameProfileVersion(baseline.updatedAt, live.updatedAt);
}

function prepareApprovedFactoryProfilePatches(
  request: EditRequestRow,
  current: LockedFactoryProfile,
  baseline: PomsFactoryProfileDTO,
  proposed: PomsFactoryProfileDTO,
): ReturnType<typeof buildApprovedPomsFactoryProfilePatches> {
  if (current.connectedProfiles) {
    const groups = changedFactoryProfileGroups(baseline, proposed);
    const hasConflict =
      groups.size > 0 &&
      current.connectedProfiles.some((live) => {
        const liveChanges = changedFactoryProfileGroups(baseline, live);
        return [...groups].some((group) => liveChanges.has(group));
      });
    if (hasConflict) {
      throw profileVersionConflict(
        legacySourceProfileVersion(request, baseline),
        current.updatedAt,
      );
    }
    return buildApprovedPomsFactoryProfilePatches(proposed, groups);
  }

  ensureCanonicalPendingProfileStillCurrent(request, current, baseline);
  return buildApprovedPomsFactoryProfilePatches(proposed);
}

function ensureCanonicalPendingProfileStillCurrent(
  request: EditRequestRow,
  current: LockedFactoryProfile,
  baseline: PomsFactoryProfileDTO,
): void {
  if (request.source_factory_profile_revision != null) {
    if (Number(request.source_factory_profile_revision) !== current.factoryProfileRevision) {
      throw new ConflictError('POMS factory profile changed while the request was pending');
    }
    return;
  }
  // Pre-migration requests have no revision. Compare their editable baseline before
  // authorizing a write; the former point timestamp cannot identify a profile revision.
  if (
    JSON.stringify(buildApprovedPomsFactoryProfilePatches(baseline)) !==
    JSON.stringify(buildApprovedPomsFactoryProfilePatches(current))
  ) {
    throw new ConflictError('POMS factory profile changed while the request was pending');
  }
}

function legacySourceProfileVersion(
  request: EditRequestRow,
  baseline: PomsFactoryProfileDTO,
): string {
  const stored = toIsoStringRequired(request.source_profile_updated_at);
  const snapshot = baseline.updatedAt;
  if (typeof snapshot !== 'string' || !Number.isFinite(Date.parse(snapshot))) return stored;

  const exact = new Date(snapshot);
  const storedMs = Date.parse(stored);
  const exactMs = exact.getTime();
  // Older writes bound a JS Date as SQL DATETIME (1/300-second ticks), even
  // though the target column is DATETIME2. SQL compatibility levels retain
  // either the fractional tick or rounded milliseconds when converting it.
  const roundedMs = (Math.round(exact.getUTCMilliseconds() * 0.3) * 1_000) / 300;
  const secondStart = exactMs - exact.getUTCMilliseconds();
  if (
    storedMs === exactMs ||
    storedMs === secondStart + Math.floor(roundedMs) ||
    storedMs === secondStart + Math.round(roundedMs)
  ) {
    // Report the original snapshot time when the stored timestamp was rounded.
    return exact.toISOString();
  }
  return stored;
}

function ensureSameProfileVersion(expected: string, current: string): void {
  if (toIsoStringRequired(expected) !== toIsoStringRequired(current)) {
    throw profileVersionConflict(expected, current);
  }
}

function profileVersionConflict(
  expectedUpdatedAt: string,
  currentUpdatedAt: string,
): ConflictError {
  return new ConflictError('POMS factory profile changed after the edit request was prepared', {
    expectedUpdatedAt,
    currentUpdatedAt,
  });
}

function requireProfileSnapshot(value: string): PomsFactoryProfileDTO {
  const parsed = parseJsonObject<PomsFactoryProfileDTO>(value);
  if (
    !parsed ||
    typeof parsed.factoryName !== 'string' ||
    !Number.isInteger(parsed.eligibleFactoryId) ||
    typeof parsed.factoryId !== 'string'
  ) {
    throw new ConflictError('Stored POMS factory profile snapshot is invalid');
  }
  return {
    ...parsed,
    industryMainOrder: parsed.industryMainOrder ?? null,
    industryMainOrderLabel: parsed.industryMainOrderLabel ?? null,
    industrySubOrder: parsed.industrySubOrder ?? null,
    businessActivity: parsed.businessActivity ?? null,
  };
}

function requireMeasurementPointSnapshotArray(value: string | null): PomsMeasurementPointDTO[] {
  if (value == null) {
    throw new ConflictError('Stored POMS measurement-point snapshot is missing');
  }
  const parsed = parseJsonArray<PomsMeasurementPointDTO>(value);
  if (
    parsed.length === 0 ||
    !parsed.every(
      (point) =>
        Number.isInteger(point?.connectedPointId) &&
        typeof point?.pointName === 'string' &&
        Array.isArray(point?.parameters),
    )
  ) {
    throw new ConflictError('Stored POMS measurement-point snapshot is invalid');
  }
  if (new Set(parsed.map((point) => point.connectedPointId)).size !== parsed.length) {
    throw new ConflictError('Stored POMS measurement-point snapshot contains duplicate points');
  }
  return parsed;
}

function ensureSameMeasurementPointsVersion(
  expected: PomsMeasurementPointDTO[],
  current: PomsMeasurementPointDTO[],
): void {
  if (expected.length !== current.length) {
    throw new ConflictError(
      'POMS factory measurement points changed after the edit request was prepared',
    );
  }

  const emailSnapshotIds = new Set(
    expected
      .filter((point) => point.officerNotificationEmails !== undefined)
      .map((point) => point.connectedPointId),
  );
  const normalize = (points: PomsMeasurementPointDTO[]) =>
    [...points]
      .sort((left, right) => left.connectedPointId - right.connectedPointId)
      .map((point) => ({
        connectedPointId: point.connectedPointId,
        ...(emailSnapshotIds.has(point.connectedPointId)
          ? { officerNotificationEmails: point.officerNotificationEmails }
          : {}),
        pointName: point.pointName,
        pointCode: point.pointCode,
        pointType: point.pointType,
        parameters: point.parameters,
        monitoringPointStatus: point.monitoringPointStatus,
        details: point.details,
        documentsAndImages: point.documentsAndImages,
        measurementInstruments: point.measurementInstruments,
        updatedAt: point.updatedAt,
      }));

  if (JSON.stringify(normalize(expected)) !== JSON.stringify(normalize(current))) {
    throw new ConflictError(
      'POMS factory measurement points changed after the edit request was prepared',
    );
  }
}

function buildEventSnapshot(
  payload: EditRequestPayload,
): Record<string, unknown> | PomsFactoryProfileDTO {
  if (payload.currentContacts && payload.proposedContacts)
    return {
      formType: payload.formType,
      targetMeasurementPointIds: payload.targetMeasurementPointIds ?? null,
      proposedFactory: payload.proposedFactory,
      proposedMeasurementPoints: payload.proposedMeasurementPoints,
      currentContacts: payload.currentContacts,
      proposedContacts: payload.proposedContacts,
    };
  return payload.formType === POMS_FACTORY_EDIT_REQUEST_FORM_TYPE.MEASUREMENT_POINTS
    ? {
        formType: payload.formType,
        targetMeasurementPointIds: payload.targetMeasurementPointIds ?? null,
        proposedFactory: payload.proposedFactory,
        proposedMeasurementPoints: payload.proposedMeasurementPoints ?? [],
      }
    : payload.proposedFactory;
}

function toStoredEventSnapshot(
  request: EditRequestRow,
): Record<string, unknown> | PomsFactoryProfileDTO {
  if (request.current_contacts_json && request.proposed_contacts_json)
    return {
      formType: request.form_type,
      proposedFactory: requireProfileSnapshot(request.proposed_factory_json),
      proposedMeasurementPoints:
        request.proposed_measurement_points_json == null
          ? null
          : requireMeasurementPointSnapshotArray(request.proposed_measurement_points_json),
      currentContacts: readContactSnapshot(request.current_contacts_json),
      proposedContacts: readContactSnapshot(request.proposed_contacts_json),
    };
  if (request.form_type === POMS_FACTORY_EDIT_REQUEST_FORM_TYPE.MEASUREMENT_POINTS) {
    return {
      formType: request.form_type,
      proposedFactory: requireProfileSnapshot(request.proposed_factory_json),
      proposedMeasurementPoints: requireMeasurementPointSnapshotArray(
        request.proposed_measurement_points_json,
      ),
    };
  }
  return requireProfileSnapshot(request.proposed_factory_json);
}

function parseJsonArray<T>(value: string | null | undefined): T[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function parseJsonObject<T>(value: string | null | undefined): T | null {
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as T)
      : null;
  } catch {
    return null;
  }
}

function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const number = Reflect.get(error, 'number') ?? Reflect.get(error, 'code');
  return Number(number) === 2601 || Number(number) === 2627;
}

function toNullableNumber(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function toNullableString(value: number | string | null | undefined): string | null {
  if (value === null || value === undefined || value === '') return null;
  return String(value);
}

function toTimestamp(value: Date | string): number {
  return value instanceof Date ? value.getTime() : new Date(value).getTime();
}

function toIsoStringRequired(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) throw new ConflictError('Stored timestamp is invalid');
  return date.toISOString();
}

function toSqlDateTime2String(value: Date | string): string {
  // Knex binds Date as DATETIME, which loses milliseconds. Bind ISO UTC text
  // without an offset so SQL converts it directly to the DATETIME2 column.
  return toIsoStringRequired(value).slice(0, -1);
}

function toNullableIsoString(value: Date | string | null): string | null {
  return value == null ? null : toIsoStringRequired(value);
}

function currentPointOfficerEmails(row: ConnectedFactoryRow): string[] {
  return [
    ...new Set(
      parseJsonArray<string>(
        row.officer_notification_emails_json ?? row.source_officer_notification_emails_json ?? null,
      )
        .filter((email) => typeof email === 'string' && email.trim().length > 0)
        .map((email) => email.trim().toLowerCase()),
    ),
  ];
}

function readContactSnapshot(value: string | null | undefined): PomsFactoryContactsSnapshot | null {
  if (value == null) return null;
  const parsed = parseJsonObject<PomsFactoryContactsSnapshot>(value);
  if (
    !parsed ||
    ![null, 'CEMS', 'WPMS'].includes(parsed.systemType) ||
    !Array.isArray(parsed.contactPersons) ||
    !Array.isArray(parsed.notificationEmails) ||
    !Array.isArray(parsed.officerNotificationEmails) ||
    !parsed.notificationEmails.every((email) => typeof email === 'string') ||
    !parsed.officerNotificationEmails.every((email) => typeof email === 'string') ||
    !parsed.contactPersons.every(
      (contact) => contact && typeof contact.name === 'string' && typeof contact.phone === 'string',
    )
  ) {
    throw new ConflictError('Stored POMS contact snapshot is invalid');
  }
  return parsed;
}

async function ensureContactSnapshotStillCurrent(
  trx: Knex.Transaction,
  eligibleFactoryId: number,
  before: PomsFactoryContactsSnapshot | null | undefined,
  live: PomsFactoryDetailDTO,
): Promise<void> {
  if (!before) return;
  const source = await buildFactoryFormContactsQuery(
    eligibleFactoryId,
    before.systemType ?? undefined,
    trx,
    true,
  ).first();
  const latest = contactSnapshot(
    source ? toPomsFactoryFormContacts(source) : null,
    live.measurementPoints,
    before.systemType,
  );
  if (contactsChanged(before, latest))
    throw new ConflictError('POMS factory contacts changed after the edit request was prepared');
}

async function applyApprovedContacts(
  trx: Knex.Transaction,
  request: EditRequestRow,
  before: PomsFactoryContactsSnapshot | null,
  after: PomsFactoryContactsSnapshot | null,
  actorUserId: number,
): Promise<void> {
  if (!before || !after) return;
  if (before.systemType !== after.systemType)
    throw new ConflictError('Stored contact scope changed');
  const patch: Record<string, unknown> = {};
  if (JSON.stringify(before.contactPersons) !== JSON.stringify(after.contactPersons))
    patch.contact_persons_json = JSON.stringify(after.contactPersons);
  if (JSON.stringify(before.notificationEmails) !== JSON.stringify(after.notificationEmails))
    patch.notification_emails_json = JSON.stringify(after.notificationEmails);
  // Measurement-point requests write officer recipients per point, preserving distinct lists.
  if (
    request.form_type === POMS_FACTORY_EDIT_REQUEST_FORM_TYPE.BASIC_INFO &&
    JSON.stringify(before.officerNotificationEmails) !==
      JSON.stringify(after.officerNotificationEmails)
  )
    patch.officer_notification_emails_json = JSON.stringify(after.officerNotificationEmails);
  if (Object.keys(patch).length === 0) return;
  const query = trx('cems_wpms_connected_measurement_points')
    .where('eligible_factory_id', request.eligible_factory_id)
    .whereNull('deleted_at');
  if (after.systemType) query.where('system_type', after.systemType);
  const count = await query.update({ ...patch, updated_by: actorUserId, updated_at: trx.fn.now() });
  if (count === 0) throw new ConflictError('Connected POMS factory is no longer active');
}
