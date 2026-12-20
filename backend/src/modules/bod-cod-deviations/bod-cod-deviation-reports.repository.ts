import {
  factoryProfileReadTable,
  isCanonicalFactoryProfilesEnabled,
} from '../factory-profiles/factory-profile-mode';
import type { Knex } from 'knex';
import { db } from '../../config/database';
import {
  resultNoticeContact,
  officerSignature,
  legacySignature,
  type NoticeOfficerRow,
} from './bod-cod-result-notice';
import { loadInBatches } from '../../shared/utils/sql-batches';
import {
  applyAssignedFactoryAccessFilter,
  factoryAccessReadTable,
} from '../../shared/utils/factory-access-query';
import { applyFactoryType88Filter } from '../../shared/utils/factory-type-scope';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../shared/errors/AppError';
import { hasValidPermissionDataScope, type PermissionScopeDetails } from '../auth/permissions';
import { resolveAssignedRegions } from '../auth/regional-access';
import { buildPublicFileUrl } from '../kwp-form-submissions/kwp-form-attachments.service';
import {
  buildBodCodNumberingFactoryQueryForTests,
  reserveBodCodDeviationReportNumber,
  resolveBodCodCreateNumberingContext,
} from './bod-cod-deviation-report-numbering.repository';
import type {
  BodCodApprovalTrack,
  BodCodApprovalRoleCode,
  BodCodApprovalStepStatus,
  BodCodAllowedAction,
  BodCodDeviationAccess,
  BodCodDeviationAttachmentDTO,
  BodCodDeviationAttachmentInput,
  BodCodConnectedMeasurementPointDTO,
  BodCodDeviationFactoryTableRowDTO,
  BodCodDeviationMeasurementDTO,
  BodCodDeviationReportStatus,
  BodCodReportSlotDTO,
  BodCodStatusHistoryDTO,
  BodCodWorkflowStepDTO,
  BodCodDeviationReportTableRowDTO,
  BodCodParameterCode,
  BodCodResultNoticeDTO,
  BodCodWorkflowAction,
  CreateBodCodDeviationReportAccess,
  CreateBodCodDeviationReportDTO,
  CreatedBodCodDeviationReportDTO,
  BodCodDeviationReportDetailDTO,
  ChangeBodCodWorkflowStatusDTO,
  ListBodCodDeviationReportsQuery,
  ResubmitBodCodDeviationReportDTO,
  UpsertBodCodResultNoticeDTO,
  UpsertedBodCodResultNoticeResponseDTO,
} from './bod-cod-deviation-reports.types';

import {
  assertBodCodCreator,
  assertCurrentBodCodPeriod,
  currentBodCodPeriod,
  isBodCodOperator,
  nextBodCodReportSequence,
  supportsBodCodParameter,
  type BodCodAnnualReport,
} from './bod-cod-report-submission-policy';

type BodCodApprovalEventAction = BodCodWorkflowAction | 'RESUBMIT_REVISION' | 'CANCEL';
type BodCodWorkflowNextStepRole = BodCodApprovalRoleCode | null;
const CENTRAL_INSPECTOR_LABEL = 'เจ้าหน้าที่กฝม. (ตรวจสอบความถูกต้อง)';
const CENTRAL_NOTICE_LABEL = 'เจ้าหน้าที่กฝม. (บันทึก/แก้ไขแบบแจ้งผล)';
const CENTRAL_APPROVER_LABEL = 'ผอ.กฝม. (อนุมัติ)';

interface FactoryTableRow {
  connected_point_id: number | string;
  source_request_id: number | string;
  source_measurement_point_id: number | string;
  factory_id: string;
  factory_name: string;
  factory_registration_no: string;
  factory_registration_no_new: string;
  factory_address: string | null;
  point_code: string | null;
  point_name: string;
  point_type: string;
  system_type: string;
  parameters_json: string;
  connected_at: Date | string | null;
  poms_factory_id: number | string | null;
  factory_fid: string | null;
  factory_code: string | null;
  factory_system_detail: string | null;
  province_name: string | null;
  province_region: string | null;
  industrial_estate_name: string | null;
  factory_registration_no_old: string | null;
  address: string | null;
  business_activity: string | null;
  eligible_factory_id: number | string | null;
}

interface ReportTableRow {
  id: number | string;
  report_no: string;
  report_sequence_no: number | string | null;
  report_round: number | string;
  report_year: number | string;
  factory_id: number | string | null;
  connected_measurement_point_id: number | string | null;
  point_code: string | null;
  point_name: string | null;
  factory_fid: string | null;
  factory_name: string;
  factory_registration_no: string;
  province_name: string;
  approval_track: BodCodApprovalTrack;
  selected_parameter_code: BodCodParameterCode;
  status: BodCodDeviationReportStatus;
  submitted_at: Date | string | null;
  created_by: number | string | null;
  created_by_username: string | null;
  created_by_prename_th: string | null;
  created_by_first_name: string | null;
  created_by_last_name: string | null;
  created_at: Date | string;
  updated_at: Date | string;
  measurement_count: number | string | null;
}

interface ReportDetailRow extends ReportTableRow {
  province_region: string | null;
  business_activity: string | null;
  address: string | null;
  wastewater_flow_m3_per_hour: number | string | null;
  sampler_name: string | null;
  officer_registration_no: string | null;
  laboratory_name: string | null;
  laboratory_registration_no: string | null;
  lab_report_no: string | null;
  analysis_method: string | null;
  device_brand: string | null;
  device_model: string | null;
  device_serial_no: string | null;
  reporter_name: string | null;
  reporter_position: string | null;
}

interface EditableReportRow extends ReportDetailRow {
  current_step_id: number | string | null;
  current_step_no: number | string | null;
  current_step_role_code: BodCodApprovalRoleCode | null;
  current_step_role_label: string | null;
  current_step_status: BodCodApprovalStepStatus | null;
}

interface ResultNoticeRow {
  id: number | string;
  report_id: number | string;
  report_correctness: UpsertBodCodResultNoticeDTO['reportCorrectness'];
  checked_parameters_json: string;
  review_result: UpsertBodCodResultNoticeDTO['reviewResult'];
  comment: string | null;
  inspector_name: string;
  inspector_position: string;
  updated_by: number | string | null;
  updated_at: Date | string;
}

interface MeasurementRow {
  id: number | string;
  parameter_code: BodCodParameterCode;
  sample_date: Date | string;
  sample_time: Date | string;
  device_value_mg_l: number | string;
  device_value_mg_l_text: string | null;
  lab_value_mg_l: number | string;
  deviation_value_mg_l: number | string;
  standard_deviation_mg_l: number | string | null;
  is_within_standard: boolean | number | null;
  sort_order: number | string;
}

interface AttachmentRow {
  id: number | string;
  attachment_type: BodCodDeviationAttachmentInput['attachmentType'];
  original_file_name: string;
  stored_file_name: string | null;
  mime_type: string | null;
  file_size: number | string | null;
  storage_path: string | null;
}

interface ApprovalStepRow extends NoticeOfficerRow {
  id: number | string;
  step_no: number | string;
  track: BodCodApprovalTrack;
  role_code: BodCodApprovalRoleCode;
  role_label: string;
  status: BodCodApprovalStepStatus;
  actor_user_id: number | string | null;
  actor_name: string | null;
  actor_username: string | null;
  actor_position: string | null;
  signature_name: string | null;
  signature_prename: string | null;
  decision: string | null;
  comment: string | null;
  decided_at: Date | string | null;
  is_current: boolean | number;
}

interface StatusHistoryReportRow {
  id: number | string;
  approval_track: BodCodApprovalTrack;
  status: BodCodDeviationReportStatus;
  submitted_at: Date | string | null;
  created_at?: Date | string;
  created_by: number | string | null;
  created_by_username: string | null;
  created_by_prename_th: string | null;
  created_by_first_name: string | null;
  created_by_last_name: string | null;
}

interface ApprovalEventRow {
  id: number | string;
  report_id: number | string;
  action: BodCodApprovalEventAction;
  note: string | null;
  actor_user_id: number | string | null;
  actor_username: string | null;
  actor_prename_th: string | null;
  actor_first_name: string | null;
  actor_last_name: string | null;
  created_at: Date | string;
}

export interface LatestReportRow {
  factory_id: number | string | null;
  connected_measurement_point_id: number | string | null;
  point_code: string | null;
  factory_registration_no: string;
  report_round: number | string;
  report_year: number | string;
  report_id: number | string;
  report_no: string;
  status: BodCodDeviationReportStatus;
}

export const bodCodDeviationReportsRepository = {
  async hasReportsInStatuses(
    statuses: readonly string[],
    access: BodCodDeviationAccess,
    approvalTrack?: BodCodApprovalTrack,
  ): Promise<boolean> {
    if (approvalTrack && scopeValue(access.approveScope) == null) return false;
    const reports = buildReportAccessQuery(
      approvalTrack ? { ...access, viewScope: access.approveScope } : access,
    ).whereIn('r.status', statuses);
    if (approvalTrack) {
      reports.where('r.approval_track', approvalTrack).whereExists(function () {
        this.select('s.id')
          .from('bod_cod_approval_steps as s')
          .whereRaw('?? = ??', ['s.report_id', 'r.id'])
          .where('s.role_code', 'APPROVER')
          .where('s.status', 'PENDING')
          .where('s.is_current', true)
          .whereNull('s.deleted_at');
        if (approvalTrack === 'CENTRAL') this.where('s.role_label', CENTRAL_APPROVER_LABEL);
      });
    }
    const row = await reports.first('r.id');
    return Boolean(row);
  },

  async listFactories(
    access: BodCodDeviationAccess,
  ): Promise<{ rows: BodCodDeviationFactoryTableRowDTO[]; total: number }> {
    const rows = await buildFactoryQuery(access);
    const currentYear = currentBuddhistYear();
    const reports = await listCurrentYearReportsForConnectedPoints(rows, currentYear);
    const reportBySlotKey = buildLatestReportSlotMap(reports);
    const data = toConnectedFactoryDTOs(rows, reportBySlotKey, currentYear, access.scope);

    return { rows: data, total: data.length };
  },

  async listReports(
    query: ListBodCodDeviationReportsQuery,
    access: BodCodDeviationAccess,
  ): Promise<{ rows: BodCodDeviationReportTableRowDTO[]; total: number }> {
    const baseQuery = buildReportQuery(query, access);
    const totalRow = await baseQuery
      .clone()
      .clearSelect()
      .clearOrder()
      .count<{ total: number | string }>('r.id as total')
      .first();
    const total = Number(totalRow?.total ?? 0);

    const rows = await baseQuery.clone().orderBy('r.created_at', 'desc').orderBy('r.id', 'desc');
    const historyByReportId = await listStatusHistoryForReports(rows, access.scope);
    return {
      rows: rows.map((row) =>
        toReportDTO(row, access.scope, historyByReportId.get(Number(row.id)) ?? []),
      ),
      total,
    };
  },

  async createReport(
    input: CreateBodCodDeviationReportDTO,
    access: CreateBodCodDeviationReportAccess,
  ): Promise<CreatedBodCodDeviationReportDTO> {
    access = { ...access, scope: access.editScope };
    return db.transaction(async (trx) => {
      assertBodCodCreator(access);
      const point = await resolveSubmissionPoint(input, access, trx);
      const numberingContext = await resolveBodCodCreateNumberingContext(
        {
          ...input,
          factoryId: point.factory_fid ?? point.factory_id,
          factoryRegistrationNo: point.factory_registration_no_new,
          eligibleFactoryId: point.eligible_factory_id ?? undefined,
          factoryInternalId: point.poms_factory_id,
        },
        access,
        trx,
      );
      const approvalTrack = numberingContext.regionName === 'ภาคกลาง' ? 'CENTRAL' : 'REGIONAL';
      assertCentralReportWriter(approvalTrack, access);
      const reportSequenceNo = await reserveAnnualSequence(input, point, trx);
      const numbering = await reserveBodCodDeviationReportNumber(
        trx,
        numberingContext.regionCode,
        input.reportYear,
      );
      const now = new Date();
      assertCurrentBodCodPeriod(input, now);
      const inserted = await trx('bod_cod_deviation_reports')
        .insert({
          report_no: numbering.reportNo,
          report_sequence_no: reportSequenceNo,
          report_round: input.reportRoundNo,
          report_year: input.reportYear,
          numbering_region_code: numbering.regionCode,
          numbering_sequence: numbering.sequence,
          factory_id: numberingContext.factoryInternalId,
          connected_measurement_point_id: Number(point.connected_point_id),
          point_code: point.point_code,
          point_name: point.point_name,
          factory_name: input.factoryName,
          factory_registration_no: input.factoryRegistrationNo,
          business_activity: input.businessActivity ?? null,
          address: input.factoryAddress ?? null,
          province_name: input.provinceName,
          approval_track: approvalTrack,
          selected_parameter_code: input.selectedParameterCode,
          wastewater_flow_m3_per_hour: input.wastewaterFlowM3PerHour ?? null,
          sampler_name: input.samplerName ?? null,
          officer_registration_no: input.officerRegistrationNo ?? null,
          laboratory_name: input.laboratoryName ?? null,
          laboratory_registration_no: input.laboratoryRegistrationNo ?? null,
          lab_report_no: input.labReportNo ?? null,
          analysis_method: input.analysisMethod ?? null,
          device_brand: input.deviceBrand ?? null,
          device_model: input.deviceModel ?? null,
          device_serial_no: input.deviceSerialNo ?? null,
          reporter_name: input.reporterName ?? null,
          reporter_position: input.reporterPosition ?? null,
          status: 'SUBMITTED',
          submitted_at: now,
          created_by: access.actorUserId,
          updated_by: access.actorUserId,
          created_at: now,
          updated_at: now,
        })
        .returning('id');
      const reportId = Number(inserted[0]?.id);

      await insertMeasurements(reportId, input, now, trx);

      if (input.attachments.length > 0) {
        await trx('bod_cod_deviation_attachments').insert(
          input.attachments.map((attachment) => ({
            report_id: reportId,
            attachment_type: attachment.attachmentType,
            original_file_name: attachment.originalFileName,
            stored_file_name: attachment.storedFileName ?? null,
            mime_type: attachment.mimeType ?? null,
            file_size: attachment.fileSize ?? null,
            storage_path: attachment.storagePath ?? null,
            uploaded_by: access.actorUserId,
            uploaded_at: now,
            created_at: now,
            updated_at: now,
          })),
        );
      }

      const steps = approvalStepsForTrack(approvalTrack);
      await trx('bod_cod_approval_steps').insert(
        steps.map((step, index) => ({
          report_id: reportId,
          track: approvalTrack,
          step_no: step.stepNo,
          role_code: step.roleCode,
          role_label: step.roleLabel,
          status: index === 0 ? 'PENDING' : 'WAITING',
          revision_no: 1,
          is_current: index === 0,
          created_at: now,
          updated_at: now,
        })),
      );

      const savedSteps = await listApprovalSteps(reportId, trx);
      const currentStep = currentWorkflowStep(savedSteps);
      return {
        id: reportId,
        reportNo: numbering.reportNo,
        reportSequenceNo,
        statusCode: 'SUBMITTED',
        approvalTrack,
        currentStep,
        steps: savedSteps,
        allowedActions: allowedActionsFor('SUBMITTED', currentStep, access.scope, 'edit'),
      };
    });
  },

  async resubmitReport(
    id: number,
    input: ResubmitBodCodDeviationReportDTO,
    access: CreateBodCodDeviationReportAccess,
  ): Promise<CreatedBodCodDeviationReportDTO> {
    access = { ...access, scope: access.editScope };
    return db.transaction(async (trx) => {
      const now = new Date();
      const report = await assertCanResubmitReport(id, input, access, trx);
      const approvalTrack = report.approval_track;

      await trx('bod_cod_deviation_reports')
        .where('id', id)
        .update({
          factory_name: input.factoryName,
          business_activity: input.businessActivity ?? null,
          address: input.factoryAddress ?? null,
          wastewater_flow_m3_per_hour: input.wastewaterFlowM3PerHour ?? null,
          sampler_name: input.samplerName ?? null,
          officer_registration_no: input.officerRegistrationNo ?? null,
          laboratory_name: input.laboratoryName ?? null,
          laboratory_registration_no: input.laboratoryRegistrationNo ?? null,
          lab_report_no: input.labReportNo ?? null,
          analysis_method: input.analysisMethod ?? null,
          device_brand: input.deviceBrand ?? null,
          device_model: input.deviceModel ?? null,
          device_serial_no: input.deviceSerialNo ?? null,
          reporter_name: input.reporterName ?? null,
          reporter_position: input.reporterPosition ?? null,
          status: 'REVISED_PENDING_REVIEW',
          submitted_at: now,
          updated_by: access.actorUserId,
          updated_at: now,
        });

      await softReplaceMeasurements(id, input, now, trx);
      await softReplaceAttachments(id, input, access.actorUserId, now, trx);
      await resetApprovalStepsForResubmission(id, now, trx, approvalTrack);
      await insertApprovalEvent(
        id,
        'RESUBMIT_REVISION',
        access.actorUserId,
        input.revisionNote,
        now,
        trx,
      );

      const savedSteps = await listApprovalSteps(id, trx);
      const currentStep = currentWorkflowStep(savedSteps);
      return {
        id,
        reportNo: report.report_no,
        reportSequenceNo: toNumberOrNull(report.report_sequence_no),
        statusCode: 'REVISED_PENDING_REVIEW',
        approvalTrack,
        currentStep,
        steps: savedSteps,
        allowedActions: allowedActionsFor(
          'REVISED_PENDING_REVIEW',
          currentStep,
          access.scope,
          'edit',
        ),
      };
    });
  },

  async cancelReport(
    id: number,
    access: BodCodDeviationAccess,
  ): Promise<CreatedBodCodDeviationReportDTO> {
    access = { ...access, scope: access.editScope };
    if (!isBodCodOperator(access)) {
      throw new ForbiddenError('BOD/COD cancellation requires own-factory edit permission');
    }
    return db.transaction(async (trx) => {
      await lockBodCodReport(id, trx);
      const report = await buildEditableReportQuery(id, access, trx).first();
      if (!report) throw new NotFoundError('BOD/COD deviation report not found');
      assertCentralReportWriter(report.approval_track, access);
      if (report.status === 'APPROVED' || report.status === 'CANCELLED') {
        throw new ConflictError('BOD/COD report cannot be cancelled', {
          currentStatus: report.status,
        });
      }
      const now = new Date();
      await trx('bod_cod_deviation_reports').where('id', id).update({
        status: 'CANCELLED',
        updated_by: access.actorUserId,
        updated_at: now,
      });
      await trx('bod_cod_approval_steps')
        .where('report_id', id)
        .whereNull('deleted_at')
        .update({ is_current: false, updated_at: now });
      await insertApprovalEvent(id, 'CANCEL', access.actorUserId, null, now, trx);
      return {
        id,
        reportNo: report.report_no,
        reportSequenceNo: toNumberOrNull(report.report_sequence_no),
        statusCode: 'CANCELLED',
        approvalTrack: report.approval_track,
        currentStep: null,
        steps: await listApprovalSteps(id, trx),
        allowedActions: [],
      };
    });
  },

  async changeWorkflowStatus(
    id: number,
    input: ChangeBodCodWorkflowStatusDTO,
    access: BodCodDeviationAccess,
  ): Promise<CreatedBodCodDeviationReportDTO> {
    return db.transaction(async (trx) => {
      const now = new Date();
      const report = await assertCanChangeWorkflowStatus(id, input, access, trx);
      const currentStepId = toNumberOrNull(report.current_step_id);
      const nextStep =
        input.action === 'APPROVE'
          ? await findNextApprovalStep(
              id,
              Number(report.current_step_no),
              trx,
              report.approval_track,
            )
          : null;
      if (input.action === 'APPROVE' && report.approval_track === 'CENTRAL') {
        assertCentralNextStep(report, nextStep);
      }
      const nextState = nextWorkflowState(
        input.action,
        nextStep?.role_code ?? null,
        report.current_step_role_code,
      );
      const note = workflowActionNote(input);

      if (nextState.resetToFirstStep) {
        await resetApprovalStepsForResubmission(id, now, trx, report.approval_track);
      } else if (
        input.action === 'REJECT' &&
        currentStepId !== null &&
        (report.current_step_status === 'APPROVED' || report.current_step_status === 'REJECTED')
      ) {
        await trx('bod_cod_approval_steps').where('id', currentStepId).update({
          is_current: false,
          updated_at: now,
        });
      } else if (currentStepId !== null) {
        await updateCurrentApprovalStep(
          currentStepId,
          nextState.currentStepStatus,
          note,
          access,
          now,
          trx,
          report.current_step_role_code,
        );
      }

      if (!nextState.resetToFirstStep && nextStep !== null && nextState.nextStepStatus !== null) {
        await markNextApprovalStepCurrent(Number(nextStep.id), nextState.nextStepStatus, now, trx);
      }

      await trx('bod_cod_deviation_reports').where('id', id).update({
        status: nextState.reportStatus,
        updated_by: access.actorUserId,
        updated_at: now,
      });

      await insertApprovalEvent(id, input.action, access.actorUserId, note, now, trx);

      const savedSteps = await listApprovalSteps(id, trx);
      const currentStep = currentWorkflowStep(savedSteps);
      const allowedActions = approvalActionsFor(
        report.approval_track,
        nextState.reportStatus,
        currentStep,
        access,
      );
      const shouldCheckAssignedScope =
        allowedActions.length > 0 &&
        isCentralFinalApproval(report.approval_track, nextState.reportStatus);
      return {
        id,
        reportNo: report.report_no,
        reportSequenceNo: toNumberOrNull(report.report_sequence_no),
        statusCode: nextState.reportStatus,
        approvalTrack: report.approval_track,
        currentStep,
        steps: savedSteps,
        allowedActions:
          shouldCheckAssignedScope && !(await canAccessAssignedCentralApproval(id, access, trx))
            ? []
            : allowedActions,
      };
    });
  },

  async upsertResultNotice(
    id: number,
    input: UpsertBodCodResultNoticeDTO,
    access: BodCodDeviationAccess,
  ): Promise<UpsertedBodCodResultNoticeResponseDTO> {
    return db.transaction(async (trx) => {
      const now = new Date();
      const report = await assertCanUpsertResultNotice(id, access, trx);
      const resultNotice = await saveResultNotice(id, input, access.actorUserId, now, trx);
      const savedSteps = await listApprovalSteps(id, trx);
      const currentStep = currentWorkflowStep(savedSteps);

      return {
        id,
        reportNo: report.report_no,
        reportSequenceNo: toNumberOrNull(report.report_sequence_no),
        statusCode: report.status,
        approvalTrack: report.approval_track,
        currentStep,
        steps: savedSteps,
        allowedActions: approvalActionsFor(
          report.approval_track,
          report.status,
          currentStep,
          access,
        ),
        resultNotice,
      };
    });
  },

  async getReportById(
    id: number,
    access: BodCodDeviationAccess,
  ): Promise<BodCodDeviationReportDetailDTO> {
    const report = await buildReportDetailQuery(id, access).first();
    if (!report) throw new NotFoundError('BOD/COD deviation report not found');

    const [measurements, attachments, steps, historyByReportId, resultNotice] = await Promise.all([
      listMeasurements(id),
      listAttachments(id, access),
      listApprovalSteps(id),
      listStatusHistoryForReports([report], access.scope),
      getResultNotice(id),
    ]);
    const detail = toReportDetailDTO(
      report,
      measurements,
      attachments,
      steps,
      historyByReportId.get(Number(report.id)) ?? [],
      resultNotice,
      access.scope,
    );
    // Viewing a report alone must never advertise authority to mutate it.
    if (isCentralReadOnly(report.approval_track, access)) return detail;
    for (const action of ['edit', 'approve'] as const) {
      const actionScope = action === 'edit' ? access.editScope : access.approveScope;
      const actions =
        action === 'edit'
          ? allowedActionsFor(report.status, detail.currentStep, actionScope, action)
          : approvalActionsFor(report.approval_track, report.status, detail.currentStep, access);
      if (actions.length === 0) continue;
      const writable = await buildEditableReportQuery(id, {
        ...access,
        scope: actionScope,
        viewScope: access.scope,
      }).first();
      if (writable) detail.allowedActions.push(...actions);
    }
    return detail;
  },
};

async function lockBodCodReport(id: number, trx: Knex.Transaction): Promise<void> {
  // All report mutations take this same SQL Server update lock before inspecting status.
  await trx.raw('SELECT id FROM bod_cod_deviation_reports WITH (UPDLOCK, HOLDLOCK) WHERE id = ?', [
    id,
  ]);
}

async function resolveSubmissionPoint(
  input: CreateBodCodDeviationReportDTO,
  access: BodCodDeviationAccess,
  trx: Knex.Transaction,
): Promise<FactoryTableRow> {
  if (!input.connectedMeasurementPointId && !input.pointCode) {
    throw new BadRequestError('A connected measurement point id or code is required');
  }
  const readPoint = () => {
    const query = buildFactoryQuery(access, trx).where(
      'ef.factory_registration_no_new',
      input.factoryRegistrationNo,
    );
    if (input.connectedMeasurementPointId) query.where('cp.id', input.connectedMeasurementPointId);
    if (input.pointCode) query.where('cp.point_code', input.pointCode);
    return query;
  };
  const rows = await readPoint();
  if (new Set(rows.map((row) => Number(row.connected_point_id))).size !== 1) {
    throw new BadRequestError('Connected measurement point is unavailable or ambiguous');
  }
  const id = Number(rows[0]!.connected_point_id);
  // Serialize all creates for this point, including requests using its code instead of id.
  await trx.raw(
    'SELECT id FROM cems_wpms_connected_measurement_points WITH (UPDLOCK, HOLDLOCK) WHERE id = ?',
    [id],
  );
  const point = (await readPoint()).find((row) => Number(row.connected_point_id) === id);
  if (
    !point ||
    !supportsBodCodParameter(parseParameters(point.parameters_json), input.selectedParameterCode)
  ) {
    throw new BadRequestError('Selected parameter is unavailable at this connected point');
  }
  if (
    input.factoryId &&
    ![
      point.factory_id,
      point.factory_fid,
      point.factory_code,
      String(point.poms_factory_id),
    ].includes(input.factoryId)
  ) {
    throw new BadRequestError('Factory and connected measurement point do not match');
  }
  return point;
}

async function reserveAnnualSequence(
  input: CreateBodCodDeviationReportDTO,
  point: FactoryTableRow,
  trx: Knex.Transaction,
): Promise<number> {
  const reports = await trx<BodCodAnnualReport>('bod_cod_deviation_reports')
    .whereNull('deleted_at')
    .where('report_year', input.reportYear)
    .where('selected_parameter_code', input.selectedParameterCode)
    .where((builder) => {
      builder.where('connected_measurement_point_id', point.connected_point_id);
      if (point.point_code) {
        builder.orWhere((legacy) =>
          legacy
            .whereNull('connected_measurement_point_id')
            .where('point_code', point.point_code)
            .where('factory_registration_no', point.factory_registration_no),
        );
      }
    })
    .select('id', 'status', 'report_sequence_no');
  return nextBodCodReportSequence(reports);
}

export function buildBodCodDeviationFactoryQueryForTests(access: BodCodDeviationAccess) {
  return buildFactoryQuery(access);
}

export function buildBodCodDeviationReportQueryForTests(
  query: ListBodCodDeviationReportsQuery,
  access: BodCodDeviationAccess,
) {
  return buildReportQuery(query, access);
}

export function buildBodCodDeviationLatestReportSlotMapForTests(reports: LatestReportRow[]) {
  return buildLatestReportSlotMap(reports);
}

export function buildBodCodDeviationReportDetailQueryForTests(
  id: number,
  access: BodCodDeviationAccess,
) {
  return buildReportDetailQuery(id, access);
}

export function buildBodCodApprovalStepsForTests(approvalTrack: BodCodApprovalTrack) {
  return approvalStepsForTrack(approvalTrack);
}

export function buildBodCodCreateAccessQueryForTests(
  input: Pick<CreateBodCodDeviationReportDTO, 'factoryId' | 'factoryRegistrationNo'>,
  access: CreateBodCodDeviationReportAccess,
) {
  return buildBodCodNumberingFactoryQueryForTests(input, access);
}

export function buildBodCodFactoryInternalIdQueryForTests(
  input: Pick<CreateBodCodDeviationReportDTO, 'factoryId' | 'factoryRegistrationNo'>,
  access: CreateBodCodDeviationReportAccess,
) {
  return buildBodCodNumberingFactoryQueryForTests(input, access);
}

export function buildBodCodResubmissionAccessQueryForTests(
  id: number,
  access: CreateBodCodDeviationReportAccess,
) {
  return buildEditableReportQuery(id, access);
}

export function buildBodCodResultNoticeAccessQueryForTests(
  id: number,
  access: BodCodDeviationAccess,
) {
  return buildEditableReportQuery(id, access);
}

export function buildBodCodReportStatusLabelForTests(
  status: BodCodDeviationReportStatus,
  scope?: BodCodDeviationAccess['scope'],
) {
  return reportStatusLabel(status, scope);
}

export function buildBodCodStatusHistoryForTests(
  reportRows: StatusHistoryReportRow[],
  eventRows: ApprovalEventRow[],
  scope?: BodCodDeviationAccess['scope'],
) {
  return buildStatusHistoryByReportId(reportRows, eventRows, scope);
}

export function buildBodCodAllowedActionsForTests(
  status: BodCodDeviationReportStatus,
  currentStep: BodCodWorkflowStepDTO | null,
  scope?: BodCodDeviationAccess['scope'],
  _roles: string[] = [],
  action: 'edit' | 'approve' = 'approve',
) {
  return allowedActionsFor(status, currentStep, scope, action);
}

export function buildBodCodNextWorkflowStateForTests(
  action: BodCodWorkflowAction,
  nextStepRole: BodCodWorkflowNextStepRole,
  currentStepRole?: BodCodApprovalRoleCode | null,
) {
  return nextWorkflowState(action, nextStepRole, currentStepRole);
}

export function buildBodCodResubmissionWorkflowResetQueriesForTests(reportId: number, now: Date) {
  return {
    resetAllSteps: buildResetApprovalStepsForResubmissionQuery(reportId, now),
    restartFirstStep: buildRestartFirstApprovalStepForResubmissionQuery(reportId, now),
  };
}

function buildFactoryQuery(
  access: BodCodDeviationAccess,
  connection: Knex | Knex.Transaction = db,
): Knex.QueryBuilder<FactoryTableRow, FactoryTableRow[]> {
  const builder = connection<FactoryTableRow>(
    factoryProfileReadTable('cems_wpms_connected_measurement_points', 'cp'),
  )
    .leftJoin(factoryAccessReadTable('f'), function joinPomsFactory() {
      this.on('f.fid', '=', 'cp.factory_id')
        .orOn('f.code', '=', 'cp.factory_id')
        .orOn('f.code', '=', 'cp.factory_registration_no');
    })
    .innerJoin(factoryProfileReadTable('eligible_factories', 'ef'), function joinEligibleFactory() {
      this.on('ef.id', '=', 'cp.eligible_factory_id').andOnNull('ef.deleted_at');
    })
    .leftJoin('provinces as p', 'p.name_th', 'ef.province_name')
    .modify((builder) => {
      if (!isCanonicalFactoryProfilesEnabled()) {
        builder.leftJoin('industrial_estates as ie', 'ie.id', 'f.industrial_estate_id');
        return;
      }
      builder.leftJoin('industrial_estates as ie', function currentEstate() {
        this.on('ie.name_th', '=', 'ef.industrial_estate_name').orOn(function masterFallback() {
          this.onNull('ef.id').andOn('ie.id', '=', 'f.industrial_estate_id');
        });
      });
    })
    .whereNull('cp.deleted_at')
    .select(
      'cp.id as connected_point_id',
      'cp.source_request_id',
      'cp.source_measurement_point_id',
      'cp.factory_id',
      'cp.factory_name',
      'cp.factory_registration_no',
      'cp.factory_address',
      'cp.point_code',
      'cp.point_name',
      'cp.point_type',
      'cp.system_type',
      'cp.parameters_json',
      'cp.connected_at',
      'f.id as poms_factory_id',
      'f.fid as factory_fid',
      'f.code as factory_code',
      'f.system_detail as factory_system_detail',
      'ef.province_name as province_name',
      'p.region as province_region',
      'ie.name_th as industrial_estate_name',
      'ef.factory_registration_no_old',
      'ef.factory_registration_no_new',
      'ef.address',
      'ef.business_activity',
      'ef.id as eligible_factory_id',
    )
    .orderBy('cp.factory_name', 'asc')
    .orderBy('cp.factory_id', 'asc')
    .orderBy('cp.point_code', 'asc')
    .orderBy('cp.point_name', 'asc');

  applyFactoryAccessFilter(builder, access);
  applyLocationScopeFilter(builder, access.scope);
  applyRegionalAccessFilter(builder, access.scope, access.regionalAccess);
  if (access.viewScope !== undefined) {
    applyReportAccessFilter(builder, { ...access, scope: access.viewScope });
    applyLocationScopeFilter(builder, access.viewScope);
    applyRegionalAccessFilter(builder, access.viewScope, access.regionalAccess);
  }

  return builder as unknown as Knex.QueryBuilder<FactoryTableRow, FactoryTableRow[]>;
}

function buildReportAccessQuery(
  access: BodCodDeviationAccess,
): Knex.QueryBuilder<ReportTableRow, ReportTableRow[]> {
  const builder = db<ReportTableRow>('bod_cod_deviation_reports as r')
    .leftJoin(factoryAccessReadTable('f'), function joinReportFactory() {
      this.on('f.id', '=', 'r.factory_id').orOn(function legacyFactoryIdentity() {
        this.onNull('r.factory_id').andOn(function registrationIdentity() {
          this.on('f.fid', '=', 'r.factory_registration_no').orOn(
            'f.code',
            '=',
            'r.factory_registration_no',
          );
        });
      });
    })
    .leftJoin('provinces as p', 'p.name_th', 'r.province_name')
    .leftJoin('industrial_estates as ie', 'ie.id', 'f.industrial_estate_id')
    .leftJoin(factoryProfileReadTable('eligible_factories', 'ef'), function joinEligibleFactory() {
      this.on(function joinFactoryIdentifiers() {
        this.on('ef.factory_registration_no_new', '=', 'r.factory_registration_no')
          .orOn('ef.factory_registration_no_new', '=', 'f.code')
          .orOn('ef.source_factory_id', '=', 'f.fid')
          .orOn('ef.source_factory_id', '=', 'f.code');
      }).andOnNull('ef.deleted_at');
    })
    .whereNull('r.deleted_at');

  applyReportAccessFilter(builder, access);
  applyLocationScopeFilter(builder, access.scope);
  applyRegionalAccessFilter(builder, access.scope, access.regionalAccess);
  if (access.viewScope !== undefined) {
    applyReportAccessFilter(builder, { ...access, scope: access.viewScope });
    applyLocationScopeFilter(builder, access.viewScope);
    applyRegionalAccessFilter(builder, access.viewScope, access.regionalAccess);
  }

  return builder as unknown as Knex.QueryBuilder<ReportTableRow, ReportTableRow[]>;
}

function buildReportQuery(
  query: ListBodCodDeviationReportsQuery,
  access: BodCodDeviationAccess,
): Knex.QueryBuilder<ReportTableRow, ReportTableRow[]> {
  const measurementCounts = db('bod_cod_deviation_measurements')
    .whereNull('deleted_at')
    .select('report_id')
    .count<{ report_id: number | string; measurement_count: number | string }[]>({
      measurement_count: '*',
    })
    .groupBy('report_id')
    .as('m');

  const builder = buildReportAccessQuery(access)
    .leftJoin('users as cu', 'cu.id', 'r.created_by')
    .leftJoin(measurementCounts, 'm.report_id', 'r.id')
    .select(
      'r.id',
      'r.report_no',
      'r.report_sequence_no',
      'r.report_round',
      'r.report_year',
      'r.factory_id',
      'r.connected_measurement_point_id',
      'r.point_code',
      'r.point_name',
      'f.fid as factory_fid',
      'r.factory_name',
      'r.factory_registration_no',
      'r.province_name',
      'r.approval_track',
      'r.selected_parameter_code',
      'r.status',
      'r.submitted_at',
      'r.created_by',
      'cu.username as created_by_username',
      'cu.prename_th as created_by_prename_th',
      'cu.first_name as created_by_first_name',
      'cu.last_name as created_by_last_name',
      'r.created_at',
      'r.updated_at',
      'm.measurement_count',
    );

  if (query.status) builder.where('r.status', query.status);
  if (query.parameterCode) builder.where('r.selected_parameter_code', query.parameterCode);
  if (query.factoryId) {
    const factoryId = query.factoryId;
    builder.where((factoryBuilder) => {
      factoryBuilder
        .where('r.factory_id', factoryId)
        .orWhere('f.fid', factoryId)
        .orWhere('f.code', factoryId)
        .orWhere('r.factory_registration_no', factoryId);
    });
  }

  return builder as unknown as Knex.QueryBuilder<ReportTableRow, ReportTableRow[]>;
}

function buildReportDetailQuery(
  id: number,
  access: BodCodDeviationAccess,
): Knex.QueryBuilder<ReportDetailRow, ReportDetailRow[]> {
  const builder = buildReportQuery({}, access)
    .where('r.id', id)
    .select(
      'p.region as province_region',
      'r.business_activity',
      'r.address',
      'r.wastewater_flow_m3_per_hour',
      'r.sampler_name',
      'r.officer_registration_no',
      'r.laboratory_name',
      'r.laboratory_registration_no',
      'r.lab_report_no',
      'r.analysis_method',
      'r.device_brand',
      'r.device_model',
      'r.device_serial_no',
      'r.reporter_name',
      'r.reporter_position',
    );

  return builder as unknown as Knex.QueryBuilder<ReportDetailRow, ReportDetailRow[]>;
}

function hasResubmissionScope(scope: BodCodDeviationAccess['scope']): boolean {
  // IN_REGION can also use the account's assigned regions. The query denies an empty list.
  if (scopeValue(scope) === 'IN_REGION') return true;
  if (typeof scope === 'string') {
    return scope === 'ALL' || scope === 'OWN_FACTORY' || scope === 'FACTORY_TYPE_88';
  }
  return !!scope && hasValidPermissionDataScope(scope);
}

async function assertCanResubmitReport(
  id: number,
  input: ResubmitBodCodDeviationReportDTO,
  access: CreateBodCodDeviationReportAccess,
  trx: Knex.Transaction,
): Promise<EditableReportRow> {
  const staff = access.actorUserType === 'officer' || access.actorUserType === 'admin';
  const canResubmit = staff
    ? hasResubmissionScope(access.editScope) && hasResubmissionScope(access.viewScope)
    : isBodCodOperator(access);
  if (!canResubmit) {
    throw new ForbiddenError('BOD/COD resubmission requires assigned view and edit permissions');
  }

  await lockBodCodReport(id, trx);
  const row = await buildEditableReportQuery(id, access, trx).first();
  if (!row) throw new NotFoundError('BOD/COD deviation report not found');
  assertCentralReportWriter(row.approval_track, access);
  if (row.status !== 'REVISION_REQUESTED') {
    throw new ConflictError(
      'BOD/COD deviation report can be resubmitted only after revision is requested',
      {
        currentStatus: row.status,
        requiredStatus: 'REVISION_REQUESTED',
      },
    );
  }
  if (row.current_step_status !== 'REVISION_REQUESTED' || row.current_step_id === null) {
    throw new ConflictError('BOD/COD deviation report does not have a current revision step');
  }
  assertResubmissionIdentityMatches(row, input);
  return row;
}

async function assertCanChangeWorkflowStatus(
  id: number,
  input: ChangeBodCodWorkflowStatusDTO,
  access: BodCodDeviationAccess,
  trx: Knex.Transaction,
): Promise<EditableReportRow> {
  if (scopeValue(access.approveScope) == null) {
    throw new ForbiddenError('BOD/COD approval permission is required');
  }
  await lockBodCodReport(id, trx);
  const row = await buildEditableReportQuery(
    id,
    { ...access, scope: access.approveScope },
    trx,
  ).first();
  if (!row) throw new NotFoundError('BOD/COD deviation report not found');

  assertCentralReportWriter(row.approval_track, access);
  if (isCentralFinalApproval(row.approval_track, row.status)) {
    if (!access.roles?.includes('kpm_director')) {
      throw new ForbiddenError('BOD/COD central final decision requires the KPM director');
    }
    if (access.assignedCentralApproveScope === null) {
      throw new ForbiddenError('BOD/COD central final decision requires approval permission');
    }
    if (!(await canAccessAssignedCentralApproval(id, access, trx))) {
      throw new NotFoundError('BOD/COD deviation report not found');
    }
  }

  const currentStep = editableCurrentStep(row);
  const allowedActions = approvalActionsFor(row.approval_track, row.status, currentStep, access);
  if (!allowedActions.includes(input.action)) {
    throw new ConflictError('BOD/COD workflow action is not allowed for current status', {
      currentStatus: row.status,
      currentStepStatus: row.current_step_status,
      allowedActions,
    });
  }

  if (input.action !== 'REJECT' && (row.current_step_id === null || row.current_step_no === null)) {
    throw new ConflictError('BOD/COD deviation report does not have a current approval step', {
      currentStatus: row.status,
      allowedActions,
    });
  }

  if (
    row.approval_track === 'CENTRAL' &&
    row.status === 'WAITING_RESULT_NOTICE' &&
    input.action === 'APPROVE' &&
    !(await getResultNotice(id, trx))
  ) {
    throw new ConflictError('Save the BOD/COD result notice before submitting for approval', {
      reason: 'RESULT_NOTICE_REQUIRED',
      currentStatus: row.status,
    });
  }

  return row;
}

async function canAccessAssignedCentralApproval(
  id: number,
  access: BodCodDeviationAccess,
  trx: Knex.Transaction,
): Promise<boolean> {
  const scope = access.assignedCentralApproveScope;
  if (scope === undefined) return true;
  if (scopeValue(scope) == null) return false;
  const report = await buildEditableReportQuery(id, { ...access, scope }, trx).first();
  return Boolean(report);
}

async function assertCanUpsertResultNotice(
  id: number,
  access: BodCodDeviationAccess,
  trx: Knex.Transaction,
): Promise<EditableReportRow> {
  if (scopeValue(access.approveScope) == null) {
    throw new ForbiddenError('BOD/COD approval permission is required to save result notices');
  }

  await lockBodCodReport(id, trx);
  const row = await buildEditableReportQuery(
    id,
    { ...access, scope: access.approveScope },
    trx,
  ).first();
  if (!row) throw new NotFoundError('BOD/COD deviation report not found');
  assertCentralReportWriter(row.approval_track, access);

  if (
    row.status !== 'WAITING_RESULT_NOTICE' ||
    row.current_step_role_code !== 'RESULT_NOTICE' ||
    row.current_step_status !== 'PENDING'
  ) {
    throw new ConflictError('BOD/COD result notice can be saved only at the result notice step', {
      currentStatus: row.status,
      currentStepRole: row.current_step_role_code,
      currentStepStatus: row.current_step_status,
      requiredStatus: 'WAITING_RESULT_NOTICE',
      requiredStepRole: 'RESULT_NOTICE',
    });
  }

  return row;
}

function editableCurrentStep(row: EditableReportRow): BodCodWorkflowStepDTO | null {
  if (
    row.current_step_no === null ||
    row.current_step_role_code === null ||
    row.current_step_status === null
  ) {
    return null;
  }
  const currentStepId = toNumberOrNull(row.current_step_id);
  return {
    ...(currentStepId === null ? {} : { id: currentStepId }),
    stepNo: Number(row.current_step_no),
    roleCode: row.current_step_role_code,
    roleLabel: row.current_step_role_label ?? '',
    status: row.current_step_status,
    isCurrent: true,
  };
}

function buildEditableReportQuery(
  id: number,
  access: CreateBodCodDeviationReportAccess,
  connection: Knex | Knex.Transaction = db,
): Knex.QueryBuilder<EditableReportRow, EditableReportRow[]> {
  const builder = connection<EditableReportRow>('bod_cod_deviation_reports as r')
    .leftJoin(factoryAccessReadTable('f'), function joinReportFactory() {
      this.on('f.id', '=', 'r.factory_id').orOn(function legacyFactoryIdentity() {
        this.onNull('r.factory_id').andOn(function registrationIdentity() {
          this.on('f.fid', '=', 'r.factory_registration_no').orOn(
            'f.code',
            '=',
            'r.factory_registration_no',
          );
        });
      });
    })
    .leftJoin('provinces as p', 'p.name_th', 'r.province_name')
    .leftJoin('industrial_estates as ie', 'ie.id', 'f.industrial_estate_id')
    .leftJoin(factoryProfileReadTable('eligible_factories', 'ef'), function joinEligibleFactory() {
      this.on(function joinFactoryIdentifiers() {
        this.on('ef.factory_registration_no_new', '=', 'r.factory_registration_no')
          .orOn('ef.factory_registration_no_new', '=', 'f.code')
          .orOn('ef.source_factory_id', '=', 'f.fid')
          .orOn('ef.source_factory_id', '=', 'f.code');
      }).andOnNull('ef.deleted_at');
    })
    .leftJoin('bod_cod_approval_steps as s', function joinCurrentStep() {
      this.on('s.report_id', '=', 'r.id')
        .andOn('s.is_current', '=', db.raw('?', [true]))
        .andOnNull('s.deleted_at');
    })
    .where('r.id', id)
    .whereNull('r.deleted_at')
    .select(
      'r.id',
      'r.report_no',
      'r.report_sequence_no',
      'r.report_round',
      'r.report_year',
      'r.factory_id',
      'r.connected_measurement_point_id',
      'r.point_code',
      'r.point_name',
      'f.fid as factory_fid',
      'r.factory_name',
      'r.factory_registration_no',
      'r.province_name',
      'r.approval_track',
      'r.selected_parameter_code',
      'r.status',
      'r.submitted_at',
      'r.created_at',
      'r.updated_at',
      'r.business_activity',
      'r.address',
      'r.wastewater_flow_m3_per_hour',
      'r.sampler_name',
      'r.officer_registration_no',
      'r.laboratory_name',
      'r.laboratory_registration_no',
      'r.lab_report_no',
      'r.analysis_method',
      'r.device_brand',
      'r.device_model',
      'r.device_serial_no',
      'r.reporter_name',
      'r.reporter_position',
      's.id as current_step_id',
      's.step_no as current_step_no',
      's.role_code as current_step_role_code',
      's.role_label as current_step_role_label',
      's.status as current_step_status',
    );

  applyReportAccessFilter(builder, access);
  applyLocationScopeFilter(builder, access.scope);
  applyRegionalAccessFilter(builder, access.scope, access.regionalAccess);
  if (access.viewScope !== undefined) {
    applyReportAccessFilter(builder, { ...access, scope: access.viewScope });
    applyLocationScopeFilter(builder, access.viewScope);
    applyRegionalAccessFilter(builder, access.viewScope, access.regionalAccess);
  }

  return builder as unknown as Knex.QueryBuilder<EditableReportRow, EditableReportRow[]>;
}

function assertResubmissionIdentityMatches(
  row: EditableReportRow,
  input: ResubmitBodCodDeviationReportDTO,
): void {
  const mismatches = [
    [Number(row.report_round) !== input.reportRoundNo, 'reportRoundNo'],
    [Number(row.report_year) !== input.reportYear, 'reportYear'],
    [row.factory_registration_no !== input.factoryRegistrationNo, 'factoryRegistrationNo'],
    [
      toNumberOrNull(row.connected_measurement_point_id) !==
        (input.connectedMeasurementPointId ?? null),
      'connectedMeasurementPointId',
    ],
    [(row.point_code ?? null) !== (input.pointCode ?? null), 'pointCode'],
    [row.selected_parameter_code !== input.selectedParameterCode, 'selectedParameterCode'],
    [row.province_name.trim() !== input.provinceName.trim(), 'provinceName'],
  ]
    .filter(([isMismatch]) => isMismatch)
    .map(([, field]) => field);

  if (mismatches.length > 0) {
    throw new ConflictError(
      'BOD/COD report identity fields cannot be changed during resubmission',
      {
        fields: mismatches,
      },
    );
  }
}

async function softReplaceMeasurements(
  reportId: number,
  input: ResubmitBodCodDeviationReportDTO,
  now: Date,
  trx: Knex.Transaction,
): Promise<void> {
  await trx('bod_cod_deviation_measurements')
    .where('report_id', reportId)
    .whereNull('deleted_at')
    .update({ deleted_at: now, updated_at: now });

  await insertMeasurements(reportId, input, now, trx);
}

async function insertMeasurements(
  reportId: number,
  input: CreateBodCodDeviationReportDTO,
  now: Date,
  trx: Knex.Transaction,
): Promise<void> {
  await trx('bod_cod_deviation_measurements').insert(
    input.measurements.map((measurement, index) => {
      const deviationValue = measurement.deviceValueMgL - measurement.labValueMgL;
      const standard = measurement.standardDeviationMgL ?? null;
      return {
        report_id: reportId,
        parameter_code: input.selectedParameterCode,
        sample_date: measurement.sampleDate,
        sample_time: measurement.sampleTime,
        device_value_mg_l: measurement.deviceValueMgL,
        device_value_mg_l_text: measurement.deviceValueMgLText ?? null,
        lab_value_mg_l: measurement.labValueMgL,
        standard_deviation_mg_l: standard,
        is_within_standard: standard === null ? null : Math.abs(deviationValue) <= standard,
        sort_order: index + 1,
        created_at: now,
        updated_at: now,
      };
    }),
  );
}

async function softReplaceAttachments(
  reportId: number,
  input: ResubmitBodCodDeviationReportDTO,
  actorUserId: number,
  now: Date,
  trx: Knex.Transaction,
): Promise<void> {
  await trx('bod_cod_deviation_attachments')
    .where('report_id', reportId)
    .whereNull('deleted_at')
    .update({ deleted_at: now, updated_at: now });

  if (input.attachments.length === 0) return;

  await trx('bod_cod_deviation_attachments').insert(
    input.attachments.map((attachment) => ({
      report_id: reportId,
      attachment_type: attachment.attachmentType,
      original_file_name: attachment.originalFileName,
      stored_file_name: attachment.storedFileName ?? null,
      mime_type: attachment.mimeType ?? null,
      file_size: attachment.fileSize ?? null,
      storage_path: attachment.storagePath ?? null,
      uploaded_by: actorUserId,
      uploaded_at: now,
      created_at: now,
      updated_at: now,
    })),
  );
}

async function resetApprovalStepsForResubmission(
  reportId: number,
  now: Date,
  trx: Knex.Transaction,
  approvalTrack: BodCodApprovalTrack,
): Promise<void> {
  await buildResetApprovalStepsForResubmissionQuery(reportId, now, trx, approvalTrack);
  await buildRestartFirstApprovalStepForResubmissionQuery(reportId, now, trx);
}

function buildResetApprovalStepsForResubmissionQuery(
  reportId: number,
  now: Date,
  connection: Knex | Knex.Transaction = db,
  approvalTrack?: BodCodApprovalTrack,
): Knex.QueryBuilder {
  const steps = connection('bod_cod_approval_steps')
    .where('report_id', reportId)
    .whereNull('deleted_at');
  const isCentral = approvalTrack === 'CENTRAL';
  // Completed legacy reviews remain available for audit after the workflow restarts.
  if (isCentral) steps.whereNot('role_code', 'REVIEWER');
  return steps.update({
    // Migrated steps can retain a regional label until their old decision is reset.
    ...(isCentral && {
      role_label: connection.raw('CASE ?? WHEN ? THEN ? WHEN ? THEN ? WHEN ? THEN ? ELSE ?? END', [
        'role_code',
        'INSPECTOR',
        CENTRAL_INSPECTOR_LABEL,
        'RESULT_NOTICE',
        CENTRAL_NOTICE_LABEL,
        'APPROVER',
        CENTRAL_APPROVER_LABEL,
        'role_label',
      ]),
    }),
    status: 'WAITING',
    is_current: false,
    actor_user_id: null,
    actor_name: null,
    actor_position: null,
    signature_name: null,
    signature_prename: null,
    decision: null,
    comment: null,
    decided_at: null,
    updated_at: now,
  });
}

function buildRestartFirstApprovalStepForResubmissionQuery(
  reportId: number,
  now: Date,
  connection: Knex | Knex.Transaction = db,
): Knex.QueryBuilder {
  return connection('bod_cod_approval_steps')
    .where('report_id', reportId)
    .where('step_no', 1)
    .whereNull('deleted_at')
    .update({
      status: 'PENDING',
      is_current: true,
      updated_at: now,
    });
}

async function findNextApprovalStep(
  reportId: number,
  currentStepNo: number,
  trx: Knex.Transaction,
  approvalTrack: BodCodApprovalTrack,
): Promise<Pick<ApprovalStepRow, 'id' | 'step_no' | 'role_code' | 'role_label'> | null> {
  const steps = trx<ApprovalStepRow>('bod_cod_approval_steps')
    .where('report_id', reportId)
    .where('step_no', '>', currentStepNo)
    .whereNull('deleted_at');
  if (approvalTrack === 'CENTRAL') steps.whereNot('role_code', 'REVIEWER');
  const row = await steps
    .select('id', 'step_no', 'role_code', 'role_label')
    .orderBy('step_no', 'asc')
    .first();
  return row ?? null;
}

function assertCentralNextStep(
  report: EditableReportRow,
  nextStep: Pick<ApprovalStepRow, 'role_code' | 'role_label'> | null,
): void {
  const expectedRole =
    report.status === 'WAITING_APPROVAL'
      ? null
      : report.status === 'WAITING_RESULT_NOTICE'
        ? 'APPROVER'
        : 'RESULT_NOTICE';
  if (
    (nextStep?.role_code ?? null) !== expectedRole ||
    (expectedRole === 'APPROVER' && nextStep?.role_label !== CENTRAL_APPROVER_LABEL)
  ) {
    throw new ConflictError('BOD/COD central workflow steps are inconsistent', {
      currentStatus: report.status,
    });
  }
}

function nextWorkflowState(
  action: BodCodWorkflowAction,
  nextStepRole: BodCodWorkflowNextStepRole,
  currentStepRole?: BodCodApprovalRoleCode | null,
): {
  currentStepStatus: BodCodApprovalStepStatus;
  nextStepStatus: BodCodApprovalStepStatus | null;
  reportStatus: BodCodDeviationReportStatus;
  closesWorkflow: boolean;
  resetToFirstStep?: boolean;
} {
  if (action === 'REQUEST_REVISION') {
    if (currentStepRole === 'REVIEWER' || currentStepRole === 'APPROVER') {
      return {
        currentStepStatus: 'WAITING',
        nextStepStatus: 'PENDING',
        reportStatus: 'SUBMITTED',
        closesWorkflow: false,
        resetToFirstStep: true,
      };
    }
    return {
      currentStepStatus: 'REVISION_REQUESTED',
      nextStepStatus: null,
      reportStatus: 'REVISION_REQUESTED',
      closesWorkflow: false,
      resetToFirstStep: false,
    };
  }
  if (action === 'REJECT') {
    return {
      currentStepStatus: 'REJECTED',
      nextStepStatus: null,
      reportStatus: 'REJECTED',
      closesWorkflow: true,
    };
  }
  if (nextStepRole === null) {
    return {
      currentStepStatus: 'APPROVED',
      nextStepStatus: null,
      reportStatus: 'APPROVED',
      closesWorkflow: true,
    };
  }

  const reportStatusByNextRole: Record<
    Exclude<BodCodApprovalRoleCode, 'INSPECTOR'>,
    BodCodDeviationReportStatus
  > = {
    RESULT_NOTICE: 'WAITING_RESULT_NOTICE',
    REVIEWER: 'WAITING_REVIEW',
    APPROVER: 'WAITING_APPROVAL',
  };

  return {
    currentStepStatus: 'APPROVED',
    nextStepStatus: 'PENDING',
    reportStatus: nextStepRole === 'INSPECTOR' ? 'SUBMITTED' : reportStatusByNextRole[nextStepRole],
    closesWorkflow: false,
  };
}

function workflowActionNote(input: ChangeBodCodWorkflowStatusDTO): string | null {
  return input.action === 'REQUEST_REVISION'
    ? (input.revisionReason ?? null)
    : (input.officerNote ?? null);
}

async function updateCurrentApprovalStep(
  stepId: number,
  status: BodCodApprovalStepStatus,
  note: string | null,
  access: BodCodDeviationAccess,
  now: Date,
  trx: Knex.Transaction,
  role: BodCodApprovalRoleCode | null,
): Promise<void> {
  const signing = status === 'APPROVED' && role !== null && isNoticeSigner(role);
  const officer = signing
    ? await trx<NoticeOfficerRow>('users as u')
        .leftJoin('officer_profiles as op', 'op.user_id', 'u.id')
        .where('u.id', access.actorUserId)
        .select(...noticeOfficerColumns)
        .first()
    : null;
  const signature = officer && officerSignature(officer);
  await trx('bod_cod_approval_steps')
    .where('id', stepId)
    .update({
      status,
      is_current: status === 'REVISION_REQUESTED',
      actor_user_id: access.actorUserId,
      // A reopened notice can carry an earlier signer's details. Replace them atomically.
      actor_name: null,
      actor_position: signature?.signaturePosition ?? null,
      signature_prename: signature?.prename ?? null,
      // An empty captured name must stay blank. Only NULL permits a legacy profile lookup.
      signature_name: signing ? (signature?.signatureName ?? '') : null,
      decision: status,
      comment: note,
      decided_at: now,
      updated_at: now,
    });
}

async function markNextApprovalStepCurrent(
  stepId: number,
  status: BodCodApprovalStepStatus,
  now: Date,
  trx: Knex.Transaction,
): Promise<void> {
  await trx('bod_cod_approval_steps').where('id', stepId).update({
    status,
    is_current: true,
    updated_at: now,
  });
}

async function insertApprovalEvent(
  reportId: number,
  action: BodCodApprovalEventAction,
  actorUserId: number,
  note: string | null | undefined,
  now: Date,
  trx: Knex.Transaction,
): Promise<void> {
  await trx('bod_cod_approval_events').insert({
    report_id: reportId,
    action,
    actor_user_id: actorUserId,
    note: note ?? null,
    created_at: now,
  });
}

function applyFactoryAccessFilter(builder: Knex.QueryBuilder, access: BodCodDeviationAccess): void {
  if (scopeValue(access.scope) !== 'OWN_FACTORY') return;
  applyAssignedFactoryAccessFilter(builder, access.actorUserId);
}

function applyReportAccessFilter(builder: Knex.QueryBuilder, access: BodCodDeviationAccess): void {
  if (scopeValue(access.scope) !== 'OWN_FACTORY') return;
  applyAssignedFactoryAccessFilter(builder, access.actorUserId);
}

function applyLocationScopeFilter(
  builder: Knex.QueryBuilder,
  scope: BodCodDeviationAccess['scope'],
): void {
  if (scopeValue(scope) === 'FACTORY_TYPE_88') {
    applyFactoryType88Filter(builder, 'ef.factory_type_sequence');
    return;
  }
  const details = scopeDetails(scope);
  if (!details) return;

  if (details.scope === 'IN_PROVINCE') {
    if (!details.province) {
      builder.whereRaw('1 = ?', [0]);
      return;
    }
    builder.where('p.name_th', details.province);
    return;
  }

  if (details.scope === 'IN_ESTATE') {
    const estateCode = toEstateCode(scope);
    if (estateCode) {
      builder.where('ie.code', estateCode);
      return;
    }
    const estateId = toEstateId(scope);
    if (estateId) {
      builder.where('ie.id', estateId);
      return;
    }
    builder.whereRaw('1 = ?', [0]);
  }
}

function applyRegionalAccessFilter(
  builder: Knex.QueryBuilder,
  scope: BodCodDeviationAccess['scope'],
  regionalAccess: BodCodDeviationAccess['regionalAccess'],
): void {
  if (scopeValue(scope) !== 'IN_REGION') return;
  const details = scopeDetails(scope);
  const regions = resolveAssignedRegions(details?.region, regionalAccess);
  if (regions.length === 0) {
    builder.whereRaw('1 = ?', [0]);
    return;
  }
  builder.whereIn('p.region', regions);
}

function scopeValue(scope: BodCodDeviationAccess['scope']): string | null | undefined {
  return typeof scope === 'object' && scope !== null ? scope.scope : scope;
}

function scopeDetails(scope: BodCodDeviationAccess['scope']): PermissionScopeDetails | null {
  return typeof scope === 'object' && scope !== null ? scope : null;
}

function toEstateId(scope: BodCodDeviationAccess['scope']): string | number | null {
  if (typeof scope !== 'object' || scope === null) return null;
  const value = (scope as PermissionScopeDetails & { estateId?: string | number | null }).estateId;
  return value ?? null;
}

function toEstateCode(scope: BodCodDeviationAccess['scope']): string | null {
  if (typeof scope !== 'object' || scope === null) return null;
  const value =
    (scope as PermissionScopeDetails & { estateCode?: string | null }).estateCode ??
    (scope as PermissionScopeDetails & { estate?: string | null }).estate;
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

async function listCurrentYearReportsForConnectedPoints(
  rows: FactoryTableRow[],
  year: number,
): Promise<LatestReportRow[]> {
  const reports = await loadInBatches(rows, (batch) => listCurrentYearReportBatch(batch, year));
  // A report can match different batches by ID and by legacy point code.
  // The first report for each slot must still be the newest across all batches.
  return reports.sort(
    (a, b) =>
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime() ||
      Number(b.report_id) - Number(a.report_id),
  );
}

type DatedReportRow = LatestReportRow & { created_at: Date | string };

async function listCurrentYearReportBatch(
  rows: FactoryTableRow[],
  year: number,
): Promise<DatedReportRow[]> {
  const pointIds = rows
    .map((row) => row.connected_point_id)
    .filter((id): id is number | string => id !== null);
  const pointCodes = rows
    .map((row) => row.point_code)
    .filter((code): code is string => Boolean(code));
  if (pointIds.length === 0 && pointCodes.length === 0) return [];

  return db<DatedReportRow>('bod_cod_deviation_reports')
    .whereNull('deleted_at')
    .where('report_year', year)
    .where((builder) => {
      if (pointIds.length > 0) builder.whereIn('connected_measurement_point_id', pointIds);
      if (pointCodes.length > 0) builder.orWhereIn('point_code', pointCodes);
    })
    .select(
      'factory_id',
      'connected_measurement_point_id',
      'point_code',
      'factory_registration_no',
      'report_round',
      'report_year',
      'id as report_id',
      'report_no',
      'status',
      'created_at',
    );
}

function toConnectedFactoryDTOs(
  rows: FactoryTableRow[],
  reportBySlotKey: Map<string, LatestReportRow>,
  year: number,
  scope: BodCodDeviationAccess['scope'],
): BodCodDeviationFactoryTableRowDTO[] {
  const factories = new Map<
    string,
    { firstRow: FactoryTableRow; points: BodCodConnectedMeasurementPointDTO[] }
  >();

  for (const row of rows) {
    const factoryId = connectedFactoryId(row);
    const current = factories.get(factoryId) ?? { firstRow: row, points: [] };
    const reportSlots = buildReportSlots(row, reportBySlotKey, year, scope);
    const parameterCodes = parseParameters(row.parameters_json);
    current.points = [
      ...current.points,
      {
        id: Number(row.connected_point_id),
        stationId: row.point_code ?? row.point_name,
        code: row.point_code,
        name: row.point_name,
        type: row.system_type,
        parameters: parameterCodes.join(', '),
        parameterCodes,
        round1Status: reportSlots[0]?.statusLabel ?? 'ยังไม่ยื่น',
        round2Status: reportSlots[1]?.statusLabel ?? 'ยังไม่ยื่น',
        pointCode: row.point_code,
        pointName: row.point_name,
        pointType: row.point_type,
        systemType: row.system_type,
        reportSlots,
      },
    ];
    factories.set(factoryId, current);
  }

  return [...factories.entries()].map(([factoryId, factory]) =>
    toFactoryDTO(factoryId, factory.firstRow, factory.points),
  );
}

function buildReportSlots(
  row: FactoryTableRow,
  reportBySlotKey: Map<string, LatestReportRow>,
  year: number,
  scope: BodCodDeviationAccess['scope'],
): BodCodReportSlotDTO[] {
  return ([1, 2] as const).map((roundNo) => {
    const report =
      reportBySlotKey.get(reportSlotKey(row.connected_point_id, roundNo)) ??
      reportBySlotKey.get(reportSlotKey(row.point_code, roundNo));
    return {
      roundNo,
      year,
      status: report?.status ?? 'NOT_SUBMITTED',
      statusLabel: report ? reportStatusLabel(report.status, scope) : 'ยังไม่ยื่น',
      reportId: toNumberOrNull(report?.report_id ?? null),
      reportNo: report?.report_no ?? null,
    };
  });
}

function buildLatestReportSlotMap(reports: LatestReportRow[]): Map<string, LatestReportRow> {
  const reportBySlotKey = new Map<string, LatestReportRow>();
  for (const report of reports) {
    for (const key of reportSlotKeysForReport(report)) {
      if (!reportBySlotKey.has(key)) {
        reportBySlotKey.set(key, report);
      }
    }
  }
  return reportBySlotKey;
}

function approvalStepsForTrack(
  approvalTrack: BodCodApprovalTrack,
): Array<Pick<BodCodWorkflowStepDTO, 'stepNo' | 'roleCode' | 'roleLabel'>> {
  if (approvalTrack === 'CENTRAL') {
    return [
      { stepNo: 1, roleCode: 'INSPECTOR', roleLabel: CENTRAL_INSPECTOR_LABEL },
      { stepNo: 2, roleCode: 'RESULT_NOTICE', roleLabel: CENTRAL_NOTICE_LABEL },
      { stepNo: 3, roleCode: 'APPROVER', roleLabel: CENTRAL_APPROVER_LABEL },
    ];
  }
  return [
    {
      stepNo: 1,
      roleCode: 'INSPECTOR',
      roleLabel: 'เจ้าหน้าที่ศูนย์เฝ้าฯ 5 ศูนย์ (ตรวจสอบความถูกต้อง)',
    },
    {
      stepNo: 2,
      roleCode: 'RESULT_NOTICE',
      roleLabel: 'เจ้าหน้าที่ศูนย์เฝ้าฯ 5 ศูนย์ (บันทึก/แก้ไขแบบแจ้งผล)',
    },
    { stepNo: 3, roleCode: 'APPROVER', roleLabel: 'ผอ.ศูนย์ (อนุมัติ)' },
  ];
}

function approvalStepRoleLabel(approvalTrack: BodCodApprovalTrack, stepNo: number): string | null {
  return (
    approvalStepsForTrack(approvalTrack).find((step) => step.stepNo === stepNo)?.roleLabel ?? null
  );
}

async function listMeasurements(reportId: number): Promise<BodCodDeviationMeasurementDTO[]> {
  const rows = await db<MeasurementRow>('bod_cod_deviation_measurements')
    .where('report_id', reportId)
    .whereNull('deleted_at')
    .select(
      'id',
      'parameter_code',
      'sample_date',
      'sample_time',
      'device_value_mg_l',
      'device_value_mg_l_text',
      'lab_value_mg_l',
      'deviation_value_mg_l',
      'standard_deviation_mg_l',
      'is_within_standard',
      'sort_order',
    )
    .orderBy('sort_order', 'asc')
    .orderBy('id', 'asc');
  return rows.map(toMeasurementDTO);
}

async function listAttachments(
  reportId: number,
  access: BodCodDeviationAccess,
): Promise<BodCodDeviationAttachmentDTO[]> {
  const rows = await db<AttachmentRow>('bod_cod_deviation_attachments')
    .where('report_id', reportId)
    .whereNull('deleted_at')
    .select(
      'id',
      'attachment_type',
      'original_file_name',
      'stored_file_name',
      'mime_type',
      'file_size',
      'storage_path',
    )
    .orderBy('id', 'asc');
  return rows.map((row) => toAttachmentDTO(row, access));
}

async function getResultNotice(
  reportId: number,
  connection: Knex | Knex.Transaction = db,
): Promise<BodCodResultNoticeDTO | null> {
  const row = await connection<ResultNoticeRow>('bod_cod_result_notices')
    .where('report_id', reportId)
    .whereNull('deleted_at')
    .select(
      'id',
      'report_id',
      'report_correctness',
      'checked_parameters_json',
      'review_result',
      'comment',
      'inspector_name',
      'inspector_position',
      'updated_by',
      'updated_at',
    )
    .first();
  return row ? toResultNoticeDTO(row) : null;
}

async function saveResultNotice(
  reportId: number,
  input: UpsertBodCodResultNoticeDTO,
  actorUserId: number,
  now: Date,
  trx: Knex.Transaction,
): Promise<BodCodResultNoticeDTO> {
  const existing = await trx<ResultNoticeRow>('bod_cod_result_notices')
    .where('report_id', reportId)
    .whereNull('deleted_at')
    .select('id')
    .first();
  const values = {
    report_correctness: input.reportCorrectness,
    checked_parameters_json: JSON.stringify(input.checkedParameters),
    review_result: input.reviewResult,
    comment: input.comment ?? null,
    inspector_name: input.inspectorName,
    inspector_position: input.inspectorPosition,
    updated_by: actorUserId,
    updated_at: now,
  };

  if (existing) {
    await trx('bod_cod_result_notices').where('id', existing.id).update(values);
  } else {
    await trx('bod_cod_result_notices').insert({
      report_id: reportId,
      ...values,
      created_by: actorUserId,
      created_at: now,
    });
  }

  const saved = await getResultNotice(reportId, trx);
  if (!saved) throw new Error('BOD/COD result notice was not saved');
  return saved;
}

function isNoticeSigner(role: BodCodApprovalRoleCode): boolean {
  return role === 'RESULT_NOTICE' || role === 'APPROVER' || role === 'REVIEWER';
}

const noticeOfficerColumns = [
  'u.prename_th as actor_prename_th',
  'u.first_name as actor_first_name',
  'u.last_name as actor_last_name',
  'op.line_name_th',
  'op.position_type_th',
  'op.mposition',
  'op.level_name_th',
];

async function listApprovalSteps(
  reportId: number,
  connection: Knex | Knex.Transaction = db,
): Promise<BodCodWorkflowStepDTO[]> {
  const rows = await connection<ApprovalStepRow>('bod_cod_approval_steps as s')
    .leftJoin('users as u', 'u.id', 's.actor_user_id')
    .leftJoin('officer_profiles as op', 'op.user_id', 'u.id')
    .where('s.report_id', reportId)
    .whereNull('s.deleted_at')
    .select(
      's.id',
      's.step_no',
      's.track',
      's.role_code',
      's.role_label',
      's.status',
      's.actor_user_id',
      's.actor_name',
      ...noticeOfficerColumns,
      'u.username as actor_username',
      's.actor_position',
      's.signature_name',
      's.signature_prename',
      's.decision',
      's.comment',
      's.decided_at',
      's.is_current',
    )
    .orderBy('s.step_no', 'asc');
  return rows.map(toApprovalStepDTO);
}

async function listStatusHistoryForReports(
  reportRows: StatusHistoryReportRow[],
  scope?: BodCodDeviationAccess['scope'],
): Promise<Map<number, BodCodStatusHistoryDTO[]>> {
  if (reportRows.length === 0) return new Map();

  const reportIds = [...new Set(reportRows.map((row) => row.id))];
  const rows = await loadInBatches(reportIds, (batch) =>
    db<ApprovalEventRow>('bod_cod_approval_events as e')
      .leftJoin('users as u', 'u.id', 'e.actor_user_id')
      .whereIn('e.report_id', batch)
      .select(
        'e.id',
        'e.report_id',
        'e.action',
        'e.note',
        'e.actor_user_id',
        'u.username as actor_username',
        'u.prename_th as actor_prename_th',
        'u.first_name as actor_first_name',
        'u.last_name as actor_last_name',
        'e.created_at',
      )
      .orderBy('e.report_id', 'asc')
      .orderBy('e.created_at', 'asc')
      .orderBy('e.id', 'asc'),
  );
  return buildStatusHistoryByReportId(reportRows, rows, scope);
}

function toFactoryDTO(
  factoryId: string,
  row: FactoryTableRow,
  measurementPoints: BodCodConnectedMeasurementPointDTO[],
): BodCodDeviationFactoryTableRowDTO {
  const latestSlot = measurementPoints
    .flatMap((point) => point.reportSlots)
    .find((slot) => slot.reportId !== null);
  return {
    id: factoryId,
    factoryId,
    factoryName: row.factory_name,
    factoryRegistration: row.factory_registration_no_new,
    newRegistrationNo: row.factory_registration_no_new,
    oldRegistrationNo: row.factory_registration_no_old,
    industryType: row.business_activity ?? row.factory_system_detail,
    province: row.province_name,
    provinceName: row.province_name,
    regionName: row.province_region,
    industrialEstateName: row.industrial_estate_name,
    address: row.address ?? row.factory_address,
    eligibleFactoryId: toNumberOrNull(row.eligible_factory_id),
    monitoringPointCount: measurementPoints.length,
    measurementPoints,
    latestReportId: latestSlot?.reportId ?? null,
    latestReportNo: latestSlot?.reportNo ?? null,
    latestReportStatus:
      latestSlot?.status === 'NOT_SUBMITTED' ? null : (latestSlot?.status ?? null),
    latestReportStatusLabel:
      latestSlot?.status === 'NOT_SUBMITTED' ? null : (latestSlot?.statusLabel ?? null),
  };
}

function toReportDTO(
  row: ReportTableRow,
  scope: BodCodDeviationAccess['scope'],
  statusHistory: BodCodStatusHistoryDTO[],
): BodCodDeviationReportTableRowDTO {
  const reportRoundNo = Number(row.report_round);
  const statusLabel = reportStatusLabel(row.status, scope);
  return {
    id: Number(row.id),
    reportNo: row.report_no,
    reportSequenceNo: toNumberOrNull(row.report_sequence_no),
    reportRound: reportRoundLabel(reportRoundNo),
    reportRoundNo,
    reportYear: Number(row.report_year),
    year: Number(row.report_year),
    selectedParameterCode: row.selected_parameter_code,
    selectedParameterLabel: parameterLabel(row.selected_parameter_code),
    factoryId: row.factory_fid ?? (row.factory_id == null ? null : String(row.factory_id)),
    factoryName: row.factory_name,
    factoryRegistration: row.factory_registration_no,
    factoryRegistrationNo: row.factory_registration_no,
    monitoringPointId: toNumberOrNull(row.connected_measurement_point_id),
    monitoringPointCode: row.point_code,
    monitoringPointName: row.point_name,
    province: row.province_name,
    provinceName: row.province_name,
    approvalTrack: row.approval_track,
    status: statusLabel,
    statusCode: row.status,
    statusLabel,
    submittedDate: formatThaiDate(row.submitted_at),
    reviewedDate: reviewedDateLabel(row.status, row.updated_at),
    submittedAt: toDateTimeString(row.submitted_at),
    createdAt: toDateTimeString(row.created_at) ?? '',
    updatedAt: toDateTimeString(row.updated_at) ?? '',
    measurementCount: Number(row.measurement_count ?? 0),
    statusHistory,
  };
}

function toReportDetailDTO(
  row: ReportDetailRow,
  measurements: BodCodDeviationMeasurementDTO[],
  attachments: BodCodDeviationAttachmentDTO[],
  steps: BodCodWorkflowStepDTO[],
  statusHistory: BodCodStatusHistoryDTO[],
  resultNotice: BodCodResultNoticeDTO | null,
  scope: BodCodDeviationAccess['scope'],
): BodCodDeviationReportDetailDTO {
  const base = toReportDTO(row, scope, statusHistory);
  const regionName = row.province_region?.trim() || null;
  const currentStep = currentWorkflowStep(steps);
  return {
    ...base,
    regionName,
    resultNoticeContact: resultNoticeContact(row.approval_track, regionName),
    businessActivity: row.business_activity,
    factoryAddress: row.address,
    wastewaterFlowM3PerHour: toNumberOrNull(row.wastewater_flow_m3_per_hour),
    samplerName: row.sampler_name,
    officerRegistrationNo: row.officer_registration_no,
    laboratoryName: row.laboratory_name,
    laboratoryRegistrationNo: row.laboratory_registration_no,
    labReportNo: row.lab_report_no,
    analysisMethod: row.analysis_method,
    deviceBrand: row.device_brand,
    deviceModel: row.device_model,
    deviceSerialNo: row.device_serial_no,
    reporterName: row.reporter_name,
    reporterPosition: row.reporter_position,
    approvalTrack: row.approval_track,
    currentStep,
    steps,
    allowedActions: [],
    measurements,
    attachments,
    resultNotice,
  };
}

function toMeasurementDTO(row: MeasurementRow): BodCodDeviationMeasurementDTO {
  const deviceValueMgL = Number(row.device_value_mg_l);
  return {
    id: Number(row.id),
    parameterCode: row.parameter_code,
    sampleDate: toDateOnlyString(row.sample_date),
    sampleTime: toTimeString(row.sample_time),
    deviceValueMgL,
    deviceValueMgLText: row.device_value_mg_l_text ?? String(deviceValueMgL),
    labValueMgL: Number(row.lab_value_mg_l),
    deviationValueMgL: Number(row.deviation_value_mg_l),
    standardDeviationMgL: toNumberOrNull(row.standard_deviation_mg_l),
    isWithinStandard: row.is_within_standard === null ? null : Boolean(row.is_within_standard),
    sortOrder: Number(row.sort_order),
  };
}

function toAttachmentDTO(
  row: AttachmentRow,
  access: BodCodDeviationAccess,
): BodCodDeviationAttachmentDTO {
  return {
    id: Number(row.id),
    attachmentType: row.attachment_type,
    originalFileName: row.original_file_name,
    storedFileName: row.stored_file_name,
    mimeType: row.mime_type,
    fileSize: toNumberOrNull(row.file_size),
    storagePath: row.storage_path,
    fileUrl:
      row.storage_path && access.publicBaseUrl && access.publicPath
        ? buildPublicFileUrl(access.publicBaseUrl, access.publicPath, row.storage_path)
        : null,
  };
}

function toResultNoticeDTO(row: ResultNoticeRow): BodCodResultNoticeDTO {
  return {
    id: Number(row.id),
    reportId: Number(row.report_id),
    reportCorrectness: row.report_correctness,
    checkedParameters: parseCheckedParameters(row.checked_parameters_json),
    reviewResult: row.review_result,
    comment: row.comment,
    inspectorName: row.inspector_name,
    inspectorPosition: row.inspector_position,
    updatedBy: toNumberOrNull(row.updated_by),
    updatedAt: toDateTimeString(row.updated_at) ?? '',
  };
}

function toApprovalStepDTO(row: ApprovalStepRow): BodCodWorkflowStepDTO {
  const hasSnapshot = row.signature_name != null;
  const actorName = hasSnapshot
    ? row.signature_name
      ? [row.signature_prename, row.signature_name].filter(Boolean).join(' ')
      : row.actor_username?.trim() || null
    : row.actor_name?.trim() ||
      displayUserName({
        prename: row.actor_prename_th?.trim() || null,
        firstName: row.actor_first_name?.trim() || null,
        lastName: row.actor_last_name?.trim() || null,
        username: row.actor_username?.trim() || null,
      });
  const signature = hasSnapshot
    ? { signatureName: row.signature_name || null, signaturePosition: row.actor_position }
    : legacySignature(row);
  return {
    id: Number(row.id),
    stepNo: Number(row.step_no),
    roleCode: row.role_code,
    roleLabel:
      row.track === 'CENTRAL'
        ? row.role_label
        : (approvalStepRoleLabel(row.track, Number(row.step_no)) ?? row.role_label),
    status: row.status,
    actorUserId: toNumberOrNull(row.actor_user_id),
    actorName,
    actorPosition: row.actor_position,
    ...(row.status === 'APPROVED' && !row.is_current && isNoticeSigner(row.role_code)
      ? signature
      : { signatureName: null, signaturePosition: null }),
    decision: row.decision,
    comment: row.comment,
    decidedAt: toDateTimeString(row.decided_at),
    isCurrent: Boolean(row.is_current),
  };
}

function currentWorkflowStep(steps: BodCodWorkflowStepDTO[]): BodCodWorkflowStepDTO | null {
  return steps.find((step) => step.isCurrent) ?? null;
}

function isCentralReadOnly(track: BodCodApprovalTrack, access: BodCodDeviationAccess): boolean {
  return track === 'CENTRAL' && (access.roles?.includes('kwp_director') ?? false);
}

function assertCentralReportWriter(
  track: BodCodApprovalTrack,
  access: BodCodDeviationAccess,
): void {
  if (isCentralReadOnly(track, access)) {
    throw new ForbiddenError('The KWP director has read-only access to central BOD/COD reports');
  }
}

function isCentralFinalApproval(
  track: BodCodApprovalTrack,
  status: BodCodDeviationReportStatus,
): boolean {
  return track === 'CENTRAL' && status === 'WAITING_APPROVAL';
}

function approvalActionsFor(
  track: BodCodApprovalTrack,
  status: BodCodDeviationReportStatus,
  currentStep: BodCodWorkflowStepDTO | null,
  access: BodCodDeviationAccess,
): BodCodAllowedAction[] {
  if (isCentralReadOnly(track, access) || (track === 'CENTRAL' && status === 'WAITING_REVIEW')) {
    return [];
  }
  if (isCentralFinalApproval(track, status)) {
    if (
      !access.roles?.includes('kpm_director') ||
      currentStep?.roleCode !== 'APPROVER' ||
      currentStep.roleLabel !== CENTRAL_APPROVER_LABEL ||
      currentStep.status !== 'PENDING'
    ) {
      return [];
    }
    const scope =
      access.assignedCentralApproveScope === undefined
        ? access.approveScope
        : access.assignedCentralApproveScope;
    return allowedActionsFor(status, currentStep, scope);
  }
  return allowedActionsFor(status, currentStep, access.approveScope);
}

function allowedActionsFor(
  status: BodCodDeviationReportStatus,
  currentStep: BodCodWorkflowStepDTO | null,
  scope: BodCodDeviationAccess['scope'],
  action: 'edit' | 'approve' = 'approve',
): BodCodAllowedAction[] {
  if (scopeValue(scope) == null) return [];
  if (action === 'edit') {
    return scopeValue(scope) === 'OWN_FACTORY' && status !== 'APPROVED' && status !== 'CANCELLED'
      ? ['CANCEL']
      : [];
  }
  const rejectionActions: BodCodAllowedAction[] = ['REJECT'];
  if (currentStep?.status !== 'PENDING') return rejectionActions;
  const expectedRoles: Partial<Record<BodCodDeviationReportStatus, BodCodApprovalRoleCode>> = {
    SUBMITTED: 'INSPECTOR',
    REVISED_PENDING_REVIEW: 'INSPECTOR',
    WAITING_RESULT_NOTICE: 'RESULT_NOTICE',
    WAITING_REVIEW: 'REVIEWER',
    WAITING_APPROVAL: 'APPROVER',
  };
  if (currentStep.roleCode !== expectedRoles[status]) return rejectionActions;
  return ['APPROVE', 'REQUEST_REVISION', ...rejectionActions];
}

function connectedFactoryId(row: FactoryTableRow): string {
  return row.factory_fid ?? row.factory_id;
}

function reportSlotKey(pointId: number | string | null, roundNo: number | string): string {
  return `${pointId ?? ''}:${roundNo}`;
}

function reportSlotKeysForReport(report: LatestReportRow): string[] {
  return [
    reportSlotKey(report.connected_measurement_point_id, report.report_round),
    reportSlotKey(report.point_code, report.report_round),
  ].filter((key, index, keys) => key !== ':' && keys.indexOf(key) === index);
}

function currentBuddhistYear(): number {
  return currentBodCodPeriod().reportYear;
}

function parseParameters(value: string): string[] {
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed)
      ? parsed.filter((parameter): parameter is string => typeof parameter === 'string')
      : [];
  } catch {
    return [];
  }
}

function parseCheckedParameters(value: string): BodCodParameterCode[] {
  return parseParameters(value).filter(
    (parameter): parameter is BodCodParameterCode => parameter === 'BOD' || parameter === 'COD',
  );
}

function parameterLabel(code: BodCodParameterCode): string {
  return code === 'BOD' ? 'BOD (mg/l)' : 'COD (mg/l)';
}

function reportRoundLabel(roundNo: number): string {
  return `ครั้งที่ ${roundNo}`;
}

function reportStatusLabel(
  status: BodCodDeviationReportStatus,
  scope?: BodCodDeviationAccess['scope'],
): string {
  if (
    scopeValue(scope) === 'OWN_FACTORY' &&
    (status === 'SUBMITTED' ||
      status === 'REVISED_PENDING_REVIEW' ||
      status === 'WAITING_RESULT_NOTICE' ||
      status === 'WAITING_REVIEW' ||
      status === 'WAITING_APPROVAL')
  ) {
    return 'รอพิจารณา';
  }

  const labels: Record<BodCodDeviationReportStatus, string> = {
    DRAFT: 'แบบร่าง',
    SUBMITTED: 'ส่งรายงานแล้ว',
    REVISED_PENDING_REVIEW: 'แก้ไขแล้ว/รอพิจารณา',
    WAITING_RESULT_NOTICE: 'บันทึก/แก้ไขแบบแจ้งผล',
    WAITING_REVIEW: 'รอทบทวน',
    WAITING_APPROVAL: 'รออนุมัติ',
    APPROVED: 'ผ่านการพิจารณา',
    REJECTED: 'ไม่ผ่านการพิจารณา',
    REVISION_REQUESTED: 'รอโรงงานแก้ไข',
    CANCELLED: 'ยกเลิก',
  };
  return labels[status];
}

function buildStatusHistoryByReportId(
  reportRows: StatusHistoryReportRow[],
  eventRows: ApprovalEventRow[],
  scope?: BodCodDeviationAccess['scope'],
): Map<number, BodCodStatusHistoryDTO[]> {
  const eventsByReportId = eventRows.reduce((map, row) => {
    const reportId = Number(row.report_id);
    const current = map.get(reportId) ?? [];
    map.set(reportId, [...current, row]);
    return map;
  }, new Map<number, ApprovalEventRow[]>());

  return reportRows.reduce((map, reportRow) => {
    const reportId = Number(reportRow.id);
    const rows = eventsByReportId.get(reportId) ?? [];
    const history: BodCodStatusHistoryDTO[] = [
      toSubmittedStatusHistoryDTO(reportRow, scope),
      ...rows.map((row) => toEventStatusHistoryDTO(row, eventStatus(row.action), scope)),
    ];
    map.set(reportId, history);
    return map;
  }, new Map<number, BodCodStatusHistoryDTO[]>());
}

function toSubmittedStatusHistoryDTO(
  row: StatusHistoryReportRow,
  scope?: BodCodDeviationAccess['scope'],
): BodCodStatusHistoryDTO {
  const changedAt = row.submitted_at ?? row.created_at ?? new Date(0);
  return {
    id: Number(row.id),
    status: 'SUBMITTED',
    statusLabel: reportStatusLabel('SUBMITTED', scope),
    note: null,
    changedById: toNumberOrNull(row.created_by),
    changedBy: displayUserName({
      prename: row.created_by_prename_th,
      firstName: row.created_by_first_name,
      lastName: row.created_by_last_name,
      username: row.created_by_username,
    }),
    changedAt: new Date(changedAt).toISOString(),
    changedDate: formatThaiDate(changedAt),
  };
}

function toEventStatusHistoryDTO(
  row: ApprovalEventRow,
  status: BodCodDeviationReportStatus,
  scope?: BodCodDeviationAccess['scope'],
): BodCodStatusHistoryDTO {
  return {
    id: Number(row.id),
    status,
    statusLabel: reportStatusLabel(status, scope),
    note: row.note,
    changedById: toNumberOrNull(row.actor_user_id),
    changedBy: displayUserName({
      prename: row.actor_prename_th,
      firstName: row.actor_first_name,
      lastName: row.actor_last_name,
      username: row.actor_username,
    }),
    changedAt: new Date(row.created_at).toISOString(),
    changedDate: formatThaiDate(row.created_at),
  };
}

function eventStatus(action: BodCodApprovalEventAction): BodCodDeviationReportStatus {
  if (action === 'REQUEST_REVISION') return 'REVISION_REQUESTED';
  if (action === 'RESUBMIT_REVISION') return 'SUBMITTED';
  if (action === 'REJECT') return 'REJECTED';
  if (action === 'CANCEL') return 'CANCELLED';
  return 'APPROVED';
}

function displayUserName(input: {
  prename: string | null;
  firstName: string | null;
  lastName: string | null;
  username: string | null;
}): string | null {
  const fullName = [input.prename, input.firstName, input.lastName]
    .filter(Boolean)
    .join(' ')
    .trim();
  return fullName || input.username;
}

function reviewedDateLabel(status: BodCodDeviationReportStatus, updatedAt: Date | string): string {
  if (status === 'DRAFT' || status === 'SUBMITTED' || status === 'REVISED_PENDING_REVIEW') {
    return '-';
  }
  return formatThaiDate(updatedAt);
}

function formatThaiDate(value: Date | string | null): string {
  if (!value) return '-';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear() + 543;
  return `${day}/${month}/${year}`;
}

function toNumberOrNull(value: number | string | null): number | null {
  if (value === null) return null;
  const numberValue = Number(value);
  return Number.isFinite(numberValue) ? numberValue : null;
}

function toDateTimeString(value: Date | string | null): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  return new Date(value).toISOString();
}

function toDateOnlyString(value: Date | string): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

function toTimeString(value: Date | string): string {
  if (value instanceof Date) return value.toISOString().slice(11, 16);
  return String(value).slice(0, 5);
}
