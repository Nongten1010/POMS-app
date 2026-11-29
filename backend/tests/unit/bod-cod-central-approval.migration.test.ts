import { afterAll, afterEach, describe, expect, it } from '@jest/globals';
import knex from 'knex';
import {
  config,
  down,
  up,
} from '../../src/db/migrations/0160_switch_bod_cod_central_final_approval';
import { createKnexSqliteFixture, type KnexSqliteFixture } from '../helpers/knex-sqlite-fixture';

const db = knex({ client: 'mssql' });
const REPORTS = 'bod_cod_deviation_reports';
const STEPS = 'bod_cod_approval_steps';
const NOTICES = 'bod_cod_result_notices';
const EVENTS = 'bod_cod_approval_events';
const updatedAt = '2026-10-01T03:00:00.000Z';
let fixture: KnexSqliteFixture;

afterEach(() => fixture?.close());
afterAll(() => db.destroy());

function report(id: number, status: string, approvalTrack = 'CENTRAL') {
  return {
    id,
    approval_track: approvalTrack,
    status,
    report_no: `E-07-${id}-2569`,
    report_sequence_no: 1,
    updated_by: 9,
    updated_at: updatedAt,
    deleted_at: null,
  };
}

function step(reportId: number, stepNo: number, role: string, label: string, status: string) {
  return {
    id: reportId * 10 + stepNo,
    report_id: reportId,
    step_no: stepNo,
    role_code: role,
    role_label: label,
    status,
    is_current: status === 'PENDING',
    actor_user_id: status === 'APPROVED' ? 9 : null,
    actor_name: null,
    actor_position: null,
    decision: status === 'APPROVED' ? status : null,
    comment: status === 'APPROVED' ? 'ตรวจแล้ว' : null,
    decided_at: status === 'APPROVED' ? updatedAt : null,
    updated_at: updatedAt,
    deleted_at: null,
  };
}

function centralSteps(reportId: number, reviewerStatus: string, approverStatus: string) {
  return [
    step(reportId, 1, 'INSPECTOR', 'เจ้าหน้าที่กฝม. (ตรวจสอบความถูกต้อง)', 'APPROVED'),
    step(reportId, 2, 'RESULT_NOTICE', 'เจ้าหน้าที่กฝม. (บันทึก/แก้ไขแบบแจ้งผล)', 'APPROVED'),
    step(reportId, 3, 'REVIEWER', 'ผอ.กฝม. (ทบทวน)', reviewerStatus),
    step(reportId, 4, 'APPROVER', 'ผอ.กวภ. (อนุมัติ)', approverStatus),
  ];
}

describe('BOD/COD central approval migration', () => {
  it('routes a central report waiting for review to an unsigned KPM approval', async () => {
    fixture = await createKnexSqliteFixture(db, {
      [REPORTS]: [report(1, 'WAITING_REVIEW')],
      [STEPS]: centralSteps(1, 'PENDING', 'WAITING'),
      [NOTICES]: [{ id: 1, report_id: 1, deleted_at: null }],
    });

    await db.transaction(up);

    expect(await db(REPORTS).where('id', 1).first()).toMatchObject({
      status: 'WAITING_APPROVAL',
      report_no: 'E-07-1-2569',
      report_sequence_no: 1,
      updated_by: 9,
    });
    const steps = await db(STEPS).where('report_id', 1).whereNull('deleted_at').orderBy('step_no');
    expect(steps.map((item) => item.role_code)).toEqual(['INSPECTOR', 'RESULT_NOTICE', 'APPROVER']);
    expect(steps.filter((item) => item.is_current)).toEqual([
      expect.objectContaining({
        role_label: 'ผอ.กฝม. (อนุมัติ)',
        status: 'PENDING',
        actor_user_id: null,
        decision: null,
        decided_at: null,
      }),
    ]);
  });

  it('returns pending director work to the result notice step if its notice is missing', async () => {
    fixture = await createKnexSqliteFixture(db, {
      [REPORTS]: [report(1, 'WAITING_REVIEW'), report(2, 'WAITING_APPROVAL')],
      [STEPS]: [
        ...centralSteps(1, 'PENDING', 'WAITING'),
        ...centralSteps(2, 'APPROVED', 'PENDING'),
      ],
      [NOTICES]: [{ id: 2, report_id: 2, deleted_at: updatedAt }],
    });
    fixture.execute(`CREATE UNIQUE INDEX current_step ON ${STEPS}(report_id) WHERE is_current = 1`);

    await db.transaction(up);

    const reports = await db(REPORTS).orderBy('id').select('status');
    expect(reports.map((item) => item.status)).toEqual([
      'WAITING_RESULT_NOTICE',
      'WAITING_RESULT_NOTICE',
    ]);
    expect(await db(STEPS).where('is_current', true).orderBy('id')).toEqual([
      expect.objectContaining({ id: 12, role_code: 'RESULT_NOTICE', status: 'PENDING' }),
      expect.objectContaining({
        id: 22,
        role_code: 'RESULT_NOTICE',
        status: 'PENDING',
        actor_user_id: 9,
        decided_at: updatedAt,
      }),
    ]);
    expect(await db(STEPS).where('id', 23).first()).toMatchObject({
      role_code: 'REVIEWER',
      role_label: 'ผอ.กฝม. (ทบทวน)',
      status: 'APPROVED',
      actor_user_id: 9,
      comment: 'ตรวจแล้ว',
      decided_at: updatedAt,
      deleted_at: null,
    });
  });

  it('keeps completed review history and earlier-stage, closed, and regional report states', async () => {
    const earlySteps = centralSteps(2, 'WAITING', 'WAITING');
    earlySteps[0] = step(2, 1, 'INSPECTOR', 'เจ้าหน้าที่กฝม. (ตรวจสอบความถูกต้อง)', 'PENDING');
    earlySteps[1] = step(
      2,
      2,
      'RESULT_NOTICE',
      'เจ้าหน้าที่กฝม. (บันทึก/แก้ไขแบบแจ้งผล)',
      'WAITING',
    );
    const regionalApprover = step(4, 3, 'APPROVER', 'ผอ.ศูนย์ (อนุมัติ)', 'PENDING');
    const event = { id: 1, report_id: 1, action: 'APPROVE', actor_user_id: 9, note: 'ตรวจแล้ว' };
    fixture = await createKnexSqliteFixture(db, {
      [REPORTS]: [
        report(1, 'WAITING_APPROVAL'),
        report(2, 'SUBMITTED'),
        report(3, 'APPROVED'),
        report(4, 'WAITING_APPROVAL', 'REGIONAL'),
      ],
      [STEPS]: [
        ...centralSteps(1, 'APPROVED', 'PENDING'),
        ...earlySteps,
        ...centralSteps(3, 'APPROVED', 'APPROVED'),
        regionalApprover,
      ],
      [NOTICES]: [{ id: 1, report_id: 1, deleted_at: null }],
      [EVENTS]: [event],
    });

    await db.transaction(up);

    expect(await db(STEPS).where('id', 13).first()).toMatchObject({
      role_label: 'ผอ.กฝม. (ทบทวน)',
      status: 'APPROVED',
      is_current: 0,
      actor_user_id: 9,
      decided_at: updatedAt,
      updated_at: updatedAt,
      deleted_at: null,
    });
    expect(await db(STEPS).where('id', 14).first()).toMatchObject({
      role_label: 'ผอ.กฝม. (อนุมัติ)',
      status: 'PENDING',
      is_current: 1,
      actor_user_id: null,
    });
    expect(await db(STEPS).where('id', 24).first()).toMatchObject({
      role_label: 'ผอ.กฝม. (อนุมัติ)',
      status: 'WAITING',
      is_current: 0,
    });
    expect(await db(STEPS).where('id', 34).first()).toMatchObject({
      role_label: 'ผอ.กวภ. (อนุมัติ)',
      status: 'APPROVED',
      actor_user_id: 9,
      updated_at: updatedAt,
    });
    expect(await db(STEPS).where('id', 43).first()).toMatchObject({
      role_label: 'ผอ.ศูนย์ (อนุมัติ)',
      status: 'PENDING',
      updated_at: updatedAt,
    });
    expect(await db(EVENTS).first()).toEqual(event);
    const steps = await db(STEPS).orderBy('id');
    const reports = await db(REPORTS).orderBy('id');
    expect(reports.map((item) => item.status)).toEqual([
      'WAITING_APPROVAL',
      'SUBMITTED',
      'APPROVED',
      'WAITING_APPROVAL',
    ]);

    await db.transaction(up);

    expect(await db(STEPS).orderBy('id')).toEqual(steps);
    expect(await db(REPORTS).orderBy('id')).toEqual(reports);
  });

  it('rolls back the cutover when any legacy report has multiple current steps', async () => {
    const malformedSteps = centralSteps(2, 'PENDING', 'PENDING');
    fixture = await createKnexSqliteFixture(db, {
      [REPORTS]: [report(1, 'WAITING_REVIEW'), report(2, 'WAITING_REVIEW')],
      [STEPS]: [...centralSteps(1, 'PENDING', 'WAITING'), ...malformedSteps],
      [NOTICES]: [{ id: 1, report_id: 1, deleted_at: null }],
    });
    expect(config.transaction).toBe(true);

    await expect(db.transaction(up)).rejects.toThrow(
      'Cannot migrate central BOD/COD report 2: unexpected approval steps',
    );

    expect(await db(REPORTS).where('id', 1).first()).toMatchObject({ status: 'WAITING_REVIEW' });
    expect(await db(STEPS).where('id', 13).first()).toMatchObject({
      is_current: 1,
      status: 'PENDING',
      deleted_at: null,
    });
  });

  it('does not roll back decisions recorded after cutover', async () => {
    await expect(down()).rejects.toThrow('forward-only');
  });
});
