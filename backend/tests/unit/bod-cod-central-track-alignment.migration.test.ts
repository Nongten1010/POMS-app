import { afterAll, afterEach, describe, expect, it } from '@jest/globals';
import knex from 'knex';
import {
  config,
  down,
  up,
} from '../../src/db/migrations/0162_align_open_bod_cod_central_approval_tracks';
import { createKnexSqliteFixture, type KnexSqliteFixture } from '../helpers/knex-sqlite-fixture';

const db = knex({ client: 'mssql' });
const REPORTS = 'bod_cod_deviation_reports';
const STEPS = 'bod_cod_approval_steps';
const NOTICES = 'bod_cod_result_notices';
const EVENTS = 'bod_cod_approval_events';
const oldDate = '2026-10-07T04:00:00.000Z';
const REGIONAL_LABELS = [
  'เจ้าหน้าที่ศูนย์ (ตรวจ)',
  'เจ้าหน้าที่ศูนย์ (บันทึก)',
  'ผอ.ศูนย์ (อนุมัติ)',
];
const CENTRAL_LABELS = [
  'เจ้าหน้าที่กฝม. (ตรวจสอบความถูกต้อง)',
  'เจ้าหน้าที่กฝม. (บันทึก/แก้ไขแบบแจ้งผล)',
  'ผอ.กฝม. (อนุมัติ)',
];
const provinces = [
  { name_th: 'สิงห์บุรี', region: 'ภาคกลาง' },
  { name_th: 'อ่างทอง', region: 'ภาคกลาง' },
  { name_th: 'สมุทรสาคร', region: 'ภาคตะวันตก' },
];
let fixture: KnexSqliteFixture;

afterEach(() => fixture?.close());
afterAll(() => db.destroy());

function report(id: number, status: string, province = 'สิงห์บุรี') {
  return {
    id,
    status,
    province_name: province,
    approval_track: 'REGIONAL',
    report_no: `E-07-000${id}/2569`,
    report_sequence_no: 1,
    updated_by: 4,
    updated_at: oldDate,
    deleted_at: null,
  };
}

function regionalSteps(reportId: number, statuses: string[]) {
  return statuses.map((status, index) => {
    const recorded = status === 'APPROVED' || status === 'REVISION_REQUESTED';
    return {
      id: reportId * 10 + index + 1,
      report_id: reportId,
      track: 'REGIONAL',
      step_no: index + 1,
      revision_no: 1,
      role_code: ['INSPECTOR', 'RESULT_NOTICE', 'APPROVER'][index],
      role_label: REGIONAL_LABELS[index],
      status,
      is_current: status === 'PENDING' || status === 'REVISION_REQUESTED',
      actor_user_id: recorded ? 4 : null,
      actor_name: recorded ? 'เจ้าหน้าที่เดิม' : null,
      actor_position: recorded ? 'เจ้าหน้าที่ศูนย์' : null,
      decision: recorded ? status : null,
      comment: recorded ? 'บันทึกเดิม' : null,
      decided_at: recorded ? oldDate : null,
      updated_at: oldDate,
      deleted_at: null,
    };
  });
}

describe('open BOD/COD central track alignment', () => {
  it('moves earlier workflow stages to CENTRAL and retains the labels of recorded decisions', async () => {
    const cases = [
      { status: 'DRAFT', steps: [] },
      { status: 'DRAFT', steps: ['WAITING', 'WAITING', 'WAITING'] },
      { status: 'SUBMITTED', steps: ['PENDING', 'WAITING', 'WAITING'] },
      { status: 'REVISED_PENDING_REVIEW', steps: ['PENDING', 'WAITING', 'WAITING'] },
      { status: 'WAITING_RESULT_NOTICE', steps: ['APPROVED', 'PENDING', 'WAITING'] },
      { status: 'REVISION_REQUESTED', steps: ['REVISION_REQUESTED', 'WAITING', 'WAITING'] },
      { status: 'REVISION_REQUESTED', steps: ['APPROVED', 'REVISION_REQUESTED', 'WAITING'] },
      { status: 'REVISION_REQUESTED', steps: ['APPROVED', 'APPROVED', 'REVISION_REQUESTED'] },
    ];
    const reports = cases.map(({ status }, index) => report(index + 1, status));
    const steps = cases.flatMap(({ steps }, index) => regionalSteps(index + 1, steps));
    fixture = await createKnexSqliteFixture(db, {
      provinces,
      [REPORTS]: reports,
      [STEPS]: steps,
      [NOTICES]: [{ id: 1, report_id: 5, deleted_at: null }],
    });

    await db.transaction(up);

    const savedReports = await db(REPORTS).orderBy('id');
    expect(savedReports).toMatchObject(
      reports.map((oldReport) => ({
        ...oldReport,
        approval_track: 'CENTRAL',
      })),
    );
    const saved = await db(STEPS).orderBy('id');
    expect(saved).toMatchObject(
      steps.map((oldStep) => ({
        ...oldStep,
        track: 'CENTRAL',
        role_label: oldStep.decision ? oldStep.role_label : CENTRAL_LABELS[oldStep.step_no - 1],
        is_current: Number(oldStep.is_current),
      })),
    );

    await db.transaction(up);

    expect(await db(REPORTS).orderBy('id')).toEqual(savedReports);
    expect(await db(STEPS).orderBy('id')).toEqual(saved);
  });

  it('routes unsigned final approval to the Central director only after a saved result notice', async () => {
    const notice = { id: 1, report_id: 1, deleted_at: null, inspector_name: 'ผู้ตรวจเดิม' };
    const event = { id: 1, report_id: 2, action: 'APPROVE', actor_user_id: 4, note: 'บันทึกเดิม' };
    fixture = await createKnexSqliteFixture(db, {
      provinces,
      [REPORTS]: [report(1, 'WAITING_APPROVAL'), report(2, 'WAITING_APPROVAL', 'อ่างทอง')],
      [STEPS]: [
        ...regionalSteps(1, ['APPROVED', 'APPROVED', 'PENDING']),
        ...regionalSteps(2, ['APPROVED', 'APPROVED', 'PENDING']),
      ],
      [NOTICES]: [notice, { ...notice, id: 2, report_id: 2, deleted_at: oldDate }],
      [EVENTS]: [event],
    });
    fixture.execute(`CREATE UNIQUE INDEX current_step ON ${STEPS}(report_id) WHERE is_current = 1`);
    const oldNotices = await db(NOTICES).orderBy('id');

    await db.transaction(up);

    expect(await db(REPORTS).orderBy('id')).toMatchObject([
      { approval_track: 'CENTRAL', status: 'WAITING_APPROVAL', updated_at: oldDate },
      { approval_track: 'CENTRAL', status: 'WAITING_RESULT_NOTICE', updated_at: oldDate },
    ]);
    expect(await db(STEPS).where('is_current', true).orderBy('id')).toMatchObject([
      { id: 13, role_label: CENTRAL_LABELS[2], status: 'PENDING', actor_user_id: null },
      {
        id: 22,
        role_label: CENTRAL_LABELS[1],
        status: 'PENDING',
        actor_user_id: 4,
        actor_name: 'เจ้าหน้าที่เดิม',
        actor_position: 'เจ้าหน้าที่ศูนย์',
        decision: 'APPROVED',
        comment: 'บันทึกเดิม',
        decided_at: oldDate,
        updated_at: oldDate,
      },
    ]);
    expect(await db(STEPS).where('id', 23).first()).toMatchObject({
      role_label: CENTRAL_LABELS[2],
      status: 'WAITING',
      is_current: 0,
    });
    expect(await db(EVENTS).first()).toEqual(event);
    expect(await db(NOTICES).orderBy('id')).toEqual(oldNotices);
  });

  it('keeps terminal, deleted, out-of-region and already-central records unchanged', async () => {
    const reports = [
      report(1, 'APPROVED'),
      report(2, 'REJECTED'),
      report(3, 'CANCELLED'),
      { ...report(4, 'SUBMITTED'), deleted_at: oldDate },
      report(5, 'SUBMITTED', 'สมุทรสาคร'),
      { ...report(6, 'SUBMITTED'), approval_track: 'CENTRAL' },
      { ...report(7, 'SUBMITTED', 'สมุทรสาคร'), approval_track: 'CENTRAL' },
      report(8, 'SUBMITTED', 'จังหวัดที่จับคู่ไม่ได้'),
    ];
    fixture = await createKnexSqliteFixture(db, {
      provinces,
      [REPORTS]: reports,
      [STEPS]: reports.flatMap(({ id }) => regionalSteps(id, ['PENDING', 'WAITING', 'WAITING'])),
      [NOTICES]: [{ id: 1, report_id: 1, deleted_at: null }],
    });
    const steps = await db(STEPS).orderBy('id');

    await db.transaction(up);

    expect(await db(REPORTS).orderBy('id')).toEqual(reports);
    expect(await db(STEPS).orderBy('id')).toEqual(steps);
  });

  it('rolls back all changes if a matching open report has an unexpected current step', async () => {
    const reports = [report(1, 'SUBMITTED'), report(2, 'SUBMITTED')];
    fixture = await createKnexSqliteFixture(db, {
      provinces,
      [REPORTS]: reports,
      [STEPS]: [
        ...regionalSteps(1, ['PENDING', 'WAITING', 'WAITING']),
        ...regionalSteps(2, ['PENDING', 'PENDING', 'WAITING']),
      ],
      [NOTICES]: [{ id: 1, report_id: 2, deleted_at: null }],
    });
    expect(config.transaction).toBe(true);
    const steps = await db(STEPS).orderBy('id');

    await expect(db.transaction(up)).rejects.toThrow(
      'Cannot migrate regional BOD/COD report 2: unexpected approval steps',
    );

    expect(await db(REPORTS).orderBy('id')).toEqual(reports);
    expect(await db(STEPS).orderBy('id')).toEqual(steps);
  });

  it('cannot roll back post-cutover decisions', async () => {
    await expect(down()).rejects.toThrow('forward-only');
  });
});
