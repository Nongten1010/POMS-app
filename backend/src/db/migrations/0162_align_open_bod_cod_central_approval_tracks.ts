import type { Knex } from 'knex';

export const config = { transaction: true };

const REPORTS = 'bod_cod_deviation_reports';
const STEPS = 'bod_cod_approval_steps';
const CENTRAL_LABELS = {
  INSPECTOR: 'เจ้าหน้าที่กฝม. (ตรวจสอบความถูกต้อง)',
  RESULT_NOTICE: 'เจ้าหน้าที่กฝม. (บันทึก/แก้ไขแบบแจ้งผล)',
  APPROVER: 'ผอ.กฝม. (อนุมัติ)',
} as const;
const ROLES = ['INSPECTOR', 'RESULT_NOTICE', 'APPROVER'] as const;
const STEP_STATUSES = {
  DRAFT: [['WAITING', 'WAITING', 'WAITING']],
  SUBMITTED: [['PENDING', 'WAITING', 'WAITING']],
  REVISED_PENDING_REVIEW: [['PENDING', 'WAITING', 'WAITING']],
  WAITING_RESULT_NOTICE: [['APPROVED', 'PENDING', 'WAITING']],
  WAITING_APPROVAL: [['APPROVED', 'APPROVED', 'PENDING']],
  REVISION_REQUESTED: [
    ['REVISION_REQUESTED', 'WAITING', 'WAITING'],
    ['APPROVED', 'REVISION_REQUESTED', 'WAITING'],
    ['APPROVED', 'APPROVED', 'REVISION_REQUESTED'],
  ],
} as const;

type Id = number | string;
type Report = { id: Id; status: keyof typeof STEP_STATUSES };
type Step = {
  id: Id;
  report_id: Id;
  track: string;
  step_no: number;
  revision_no: number;
  role_code: (typeof ROLES)[number];
  status: string;
  is_current: boolean | number;
  actor_user_id: Id | null;
  actor_name: string | null;
  actor_position: string | null;
  decision: string | null;
  comment: string | null;
  decided_at: Date | null;
};

export async function up(knex: Knex): Promise<void> {
  // Report-level update locks serialize with approval, revision and cancellation.
  const reports = await knex<Report>(REPORTS)
    .where({ approval_track: 'REGIONAL' })
    .whereNull('deleted_at')
    .whereIn('status', Object.keys(STEP_STATUSES))
    .whereIn('province_name', knex('provinces').select('name_th').where('region', 'ภาคกลาง'))
    .orderBy('id')
    .forUpdate()
    .select('id', 'status');

  const batchSize = 500;
  for (let offset = 0; offset < reports.length; offset += batchSize) {
    const batch = reports.slice(offset, offset + batchSize);
    const steps = await knex<Step>(STEPS)
      .whereIn(
        'report_id',
        batch.map((report) => report.id),
      )
      .whereNull('deleted_at')
      .orderBy('step_no')
      .select('*');
    const stepsByReport = new Map<string, Step[]>();
    for (const step of steps) {
      const reportId = String(step.report_id);
      const reportSteps = stepsByReport.get(reportId) ?? [];
      reportSteps.push(step);
      stepsByReport.set(reportId, reportSteps);
    }
    const notices = await knex<{ report_id: Id }>('bod_cod_result_notices')
      .whereIn(
        'report_id',
        batch.filter((report) => report.status === 'WAITING_APPROVAL').map((report) => report.id),
      )
      .whereNull('deleted_at')
      .select('report_id');
    const savedNotices = new Set(notices.map((notice) => String(notice.report_id)));

    for (const report of batch) {
      const reportId = String(report.id);
      const reportSteps = stepsByReport.get(reportId) ?? [];
      if (!hasExpectedSteps(report, reportSteps)) {
        throw new Error(
          `Cannot migrate regional BOD/COD report ${report.id}: unexpected approval steps`,
        );
      }

      const reopenNotice = report.status === 'WAITING_APPROVAL' && !savedNotices.has(reportId);
      // Clear the approval step before opening the notice so only one step is current.
      for (const step of [...reportSteps].reverse()) {
        const reopening = reopenNotice && step.role_code === 'RESULT_NOTICE';
        const postponing = reopenNotice && step.role_code === 'APPROVER';
        await knex(STEPS)
          .where('id', step.id)
          .update({
            track: 'CENTRAL',
            ...((reopening || isUndecided(step)) && { role_label: CENTRAL_LABELS[step.role_code] }),
            ...(reopening && { status: 'PENDING', is_current: true }),
            ...(postponing && { status: 'WAITING', is_current: false }),
          });
      }
      // The API uses the report's updated_at as the review date.
      await knex(REPORTS)
        .where('id', report.id)
        .update({
          approval_track: 'CENTRAL',
          ...(reopenNotice && { status: 'WAITING_RESULT_NOTICE' }),
        });
    }
  }
}

function hasExpectedSteps(report: Report, steps: Step[]): boolean {
  if (report.status === 'DRAFT' && steps.length === 0) return true;
  if (steps.length !== ROLES.length) return false;
  return STEP_STATUSES[report.status].some((statuses) =>
    steps.every(
      (step, index) =>
        step.step_no === index + 1 &&
        step.revision_no === steps[0].revision_no &&
        step.track === 'REGIONAL' &&
        step.role_code === ROLES[index] &&
        step.status === statuses[index] &&
        Boolean(step.is_current) ===
          (step.status === 'PENDING' || step.status === 'REVISION_REQUESTED') &&
        (!isUndecided(step) || !hasActorEvidence(step)),
    ),
  );
}

function isUndecided(step: Step): boolean {
  return step.status === 'WAITING' || step.status === 'PENDING';
}

function hasActorEvidence(step: Step): boolean {
  return [
    step.actor_user_id,
    step.actor_name,
    step.actor_position,
    step.decision,
    step.comment,
    step.decided_at,
  ].some((value) => value != null);
}

export async function down(): Promise<void> {
  throw new Error(
    'BOD/COD central track alignment is forward-only to preserve post-cutover decisions',
  );
}
