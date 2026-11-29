import type { Knex } from 'knex';

export const config = { transaction: true };

const REPORTS = 'bod_cod_deviation_reports';
const STEPS = 'bod_cod_approval_steps';
const NOTICES = 'bod_cod_result_notices';
const KPM_APPROVER = 'ผอ.กฝม. (อนุมัติ)';
const CURRENT_ROLES = {
  DRAFT: ['INSPECTOR'],
  SUBMITTED: ['INSPECTOR'],
  REVISED_PENDING_REVIEW: ['INSPECTOR'],
  WAITING_RESULT_NOTICE: ['RESULT_NOTICE'],
  WAITING_REVIEW: ['REVIEWER'],
  WAITING_APPROVAL: ['APPROVER'],
  REVISION_REQUESTED: ['INSPECTOR', 'RESULT_NOTICE'],
};

type Id = number | string;
type OpenStatus = keyof typeof CURRENT_ROLES;
type LegacyReport = { id: Id; status: OpenStatus };
type ApprovalStep = {
  id: Id;
  report_id: Id;
  step_no: number;
  role_code: string;
  role_label: string;
  status: string;
  is_current: boolean;
  actor_user_id: Id | null;
  actor_name: string | null;
  actor_position: string | null;
  decision: string | null;
  comment: string | null;
  decided_at: Date | null;
};

export async function up(knex: Knex): Promise<void> {
  const reports = await knex<LegacyReport>(REPORTS)
    .where({ approval_track: 'CENTRAL' })
    .whereIn('status', Object.keys(CURRENT_ROLES))
    .whereNull('deleted_at')
    .orderBy('id')
    .select('id', 'status');
  const now = new Date();
  // Bound the select bindings under SQL Server's 2,100-parameter limit.
  const batchSize = 500;
  for (let offset = 0; offset < reports.length; offset += batchSize) {
    const batch = reports.slice(offset, offset + batchSize);
    const steps = await knex<ApprovalStep>(STEPS)
      .whereIn(
        'report_id',
        batch.map((report) => report.id),
      )
      .whereNull('deleted_at')
      .select('*');
    const stepsByReport = new Map<string, ApprovalStep[]>();
    for (const step of steps) {
      const id = String(step.report_id);
      const reportSteps = stepsByReport.get(id) ?? [];
      reportSteps.push(step);
      stepsByReport.set(id, reportSteps);
    }
    const notices = await knex<{ report_id: Id }>(NOTICES)
      .whereIn(
        'report_id',
        batch.filter(awaitingDirector).map((report) => report.id),
      )
      .whereNull('deleted_at')
      .select('report_id');
    const savedNotices = new Set(notices.map((notice) => String(notice.report_id)));
    for (const report of batch) {
      const reportId = String(report.id);
      await convertLegacyReport(
        knex,
        report,
        stepsByReport.get(reportId) ?? [],
        savedNotices.has(reportId),
        now,
      );
    }
  }
}

function awaitingDirector(report: LegacyReport): boolean {
  return report.status === 'WAITING_REVIEW' || report.status === 'WAITING_APPROVAL';
}

async function convertLegacyReport(
  knex: Knex,
  report: LegacyReport,
  steps: ApprovalStep[],
  hasNotice: boolean,
  now: Date,
): Promise<void> {
  const reviewers = steps.filter((step) => step.role_code === 'REVIEWER');
  const approvers = steps.filter((step) => step.role_code === 'APPROVER');
  const [approver] = approvers;
  const [reviewer] = reviewers;
  const waitingForReview = report.status === 'WAITING_REVIEW';
  const isLegacy = waitingForReview || reviewers.length > 0 || approver?.step_no === 4;
  if (!isLegacy || (approver?.role_label === KPM_APPROVER && !waitingForReview)) return;

  const current = steps.filter((step) => step.is_current);
  const [currentStep] = current;
  const inspector = steps.find((step) => step.role_code === 'INSPECTOR');
  const noticeStep = steps.find((step) => step.role_code === 'RESULT_NOTICE');
  const expectedStatus = report.status === 'REVISION_REQUESTED' ? 'REVISION_REQUESTED' : 'PENDING';
  const currentMatches =
    (report.status === 'DRAFT' && current.length === 0) ||
    (current.length === 1 &&
      currentStep &&
      CURRENT_ROLES[report.status].includes(currentStep.role_code) &&
      currentStep.status === expectedStatus);
  if (
    !currentMatches ||
    steps.length !== 3 + reviewers.length ||
    approvers.length !== 1 ||
    reviewers.length > 1 ||
    inspector?.step_no !== 1 ||
    noticeStep?.step_no !== 2 ||
    (reviewer && reviewer.step_no !== 3) ||
    !approver ||
    approver.step_no !== 4 ||
    approver.status !== (report.status === 'WAITING_APPROVAL' ? 'PENDING' : 'WAITING') ||
    hasRecordedDecision(approver)
  ) {
    throw new Error(
      `Cannot migrate central BOD/COD report ${report.id}: unexpected approval steps`,
    );
  }

  const hadReachedDirector = awaitingDirector(report);
  if (hadReachedDirector && noticeStep.status !== 'APPROVED') {
    throw new Error(`Cannot migrate central BOD/COD report ${report.id}: unexpected notice step`);
  }
  const needsNotice = hadReachedDirector && !hasNotice;

  if (reviewer && !hasRecordedDecision(reviewer)) {
    await knex(STEPS).where('id', reviewer.id).update({
      is_current: false,
      deleted_at: now,
      updated_at: now,
    });
  } else if (reviewer?.is_current) {
    await knex(STEPS).where('id', reviewer.id).update({ is_current: false, updated_at: now });
  }

  const awaitingApproval = hadReachedDirector && !needsNotice;
  await knex(STEPS)
    .where('id', approver.id)
    .update({
      role_label: KPM_APPROVER,
      status: awaitingApproval ? 'PENDING' : 'WAITING',
      is_current: awaitingApproval,
      updated_at: now,
    });
  if (needsNotice) {
    // Prior actor metadata and approval events are retained when re-opening the step.
    await knex(STEPS).where('id', noticeStep.id).update({
      status: 'PENDING',
      is_current: true,
      updated_at: now,
    });
  }
  if (waitingForReview || needsNotice) {
    await knex(REPORTS)
      .where('id', report.id)
      .update({
        status: needsNotice ? 'WAITING_RESULT_NOTICE' : 'WAITING_APPROVAL',
        updated_at: now,
      });
  }
}

function hasRecordedDecision(step: ApprovalStep): boolean {
  return (
    !['WAITING', 'PENDING'].includes(step.status) ||
    [
      step.actor_user_id,
      step.actor_name,
      step.actor_position,
      step.decision,
      step.comment,
      step.decided_at,
    ].some((value) => value != null)
  );
}

export async function down(): Promise<void> {
  throw new Error(
    'BOD/COD final approval cutover is forward-only to preserve post-cutover decisions',
  );
}
