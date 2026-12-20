import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import express from 'express';
import request from 'supertest';
import { db } from '../../src/config/database';
import { env } from '../../src/config/env';
import { up as alignOpenApprovalTracks } from '../../src/db/migrations/0162_align_open_bod_cod_central_approval_tracks';
import { up as addDeviceValueText } from '../../src/db/migrations/0165_preserve_bod_cod_device_value_text';
import { up as addSignatureSnapshot } from '../../src/db/migrations/0166_add_bod_cod_signature_snapshot';
import type { PermissionScopeDetails } from '../../src/modules/auth/permissions';
import { bodCodDeviationReportsRoutes } from '../../src/modules/bod-cod-deviations/bod-cod-deviation-reports.routes';
import { errorHandler } from '../../src/shared/middlewares/errorHandler';
import { createKnexSqliteFixture } from '../helpers/knex-sqlite-fixture';
import { signTestAccessToken } from '../helpers/live-authorization-fixture';

const endpoint = '/api/v1/bod-cod-deviation-reports';
const app = express();
app.use(express.json());
app.use(endpoint, bodCodDeviationReportsRoutes);
app.use(errorHandler);

const originalProfileMode = env.FACTORY_PROFILE_MODE;
const originalWritePermissionChecks = env.OFFICER_WRITE_PERMISSION_CHECKS_ENABLED;
const central = {
  province: 'กรุงเทพมหานคร',
  region: 'ภาคกลาง',
  factoryId: 9,
  pointId: 12,
  pointCode: 'P0155',
  registration: 'TEST-CENTRAL',
};
const regional = {
  province: 'ระยอง',
  region: 'ภาคตะวันออก',
  factoryId: 10,
  pointId: 13,
  pointCode: 'P0156',
  registration: 'TEST-REGIONAL',
};
const singBuri = {
  province: 'สิงห์บุรี',
  region: 'ภาคกลาง',
  factoryId: 11,
  pointId: 14,
  pointCode: 'P0157',
  registration: 'TEST-SING-BURI',
};
const noticePayload = {
  reportCorrectness: 'ถูกต้องครบถ้วน',
  checkedParameters: ['BOD'],
  reviewResult: 'เห็นควรแจ้งผลการตรวจสอบ',
  inspectorName: 'เจ้าหน้าที่ทดสอบ',
  inspectorPosition: 'เจ้าหน้าที่',
};
const actor = {
  operator: { id: 42, role: 'factory_operator' },
  centralOfficer: { id: 77, role: 'monitoring_kpm', region: central.region },
  centralDirector: { id: 78, role: 'kpm_director', region: central.region },
  regionalOfficer: { id: 79, role: 'monitoring_5_centers', region: regional.region },
  regionalDirector: { id: 80, role: 'center_director', region: regional.region },
  kwpDirector: { id: 81, role: 'kwp_director' },
  admin: { id: 82, role: 'admin' },
};

let fixture: Awaited<ReturnType<typeof createKnexSqliteFixture>>;

beforeEach(async () => {
  env.FACTORY_PROFILE_MODE = 'legacy';
  fixture = await createKnexSqliteFixture(db, factoryTables(), {
    bod_cod_deviation_reports: [
      'id',
      'factory_id',
      'connected_measurement_point_id',
      'point_code',
      'factory_registration_no',
      'report_round',
      'report_year',
      'report_no',
      'status',
      'created_at',
      'deleted_at',
      'report_sequence_no',
      'numbering_region_code',
      'numbering_sequence',
      'point_name',
      'factory_name',
      'business_activity',
      'address',
      'province_name',
      'approval_track',
      'selected_parameter_code',
      'wastewater_flow_m3_per_hour',
      'sampler_name',
      'officer_registration_no',
      'laboratory_name',
      'laboratory_registration_no',
      'lab_report_no',
      'analysis_method',
      'device_brand',
      'device_model',
      'device_serial_no',
      'reporter_name',
      'reporter_position',
      'submitted_at',
      'created_by',
      'updated_by',
      'updated_at',
    ],
    bod_cod_deviation_report_sequences: [
      'region_code',
      'report_year',
      'last_sequence',
      'updated_at',
    ],
    bod_cod_deviation_measurements: [
      'id',
      'report_id',
      'parameter_code',
      'sample_date',
      'sample_time',
      'device_value_mg_l',
      'lab_value_mg_l',
      'standard_deviation_mg_l',
      'is_within_standard',
      'sort_order',
      'created_at',
      'updated_at',
      'deleted_at',
    ],
    bod_cod_deviation_attachments: [
      'id',
      'report_id',
      'attachment_type',
      'original_file_name',
      'stored_file_name',
      'mime_type',
      'file_size',
      'storage_path',
      'updated_at',
      'deleted_at',
    ],
    bod_cod_approval_steps: [
      'id',
      'report_id',
      'track',
      'step_no',
      'role_code',
      'role_label',
      'status',
      'revision_no',
      'is_current',
      'created_at',
      'updated_at',
      'created_by',
      'updated_by',
      'deleted_at',
      'actor_user_id',
      'actor_name',
      'actor_position',
      'decision',
      'comment',
      'decided_at',
    ],
    bod_cod_approval_events: ['id', 'report_id', 'action', 'note', 'actor_user_id', 'created_at'],
    bod_cod_result_notices: [
      'id',
      'report_id',
      'report_correctness',
      'checked_parameters_json',
      'review_result',
      'comment',
      'inspector_name',
      'inspector_position',
      'created_by',
      'created_at',
      'updated_by',
      'updated_at',
      'deleted_at',
    ],
    officer_profiles: ['user_id', 'line_name_th', 'level_name_th', 'position_type_th', 'mposition'],
    user_juristics: ['user_id', 'juristic_id', 'revoked_at'],
  });

  await addDeviceValueText(db);
  await addSignatureSnapshot(db);
  fixture.execute(
    'ALTER TABLE bod_cod_deviation_measurements ADD deviation_value_mg_l AS (device_value_mg_l - lab_value_mg_l)',
  );

  jest
    .useFakeTimers({
      doNotFake: [
        'nextTick',
        'setImmediate',
        'setTimeout',
        'clearTimeout',
        'setInterval',
        'clearInterval',
      ],
    })
    .setSystemTime(new Date('2026-10-05T00:00:00Z'));
});

afterEach(() => {
  fixture?.close();
  env.FACTORY_PROFILE_MODE = originalProfileMode;
  env.OFFICER_WRITE_PERMISSION_CHECKS_ENABLED = originalWritePermissionChecks;
  jest.useRealTimers();
});

describe('BOD/COD result notice over HTTP', () => {
  it('uses the exact title for archived names with no separating space and hides legacy usernames', async () => {
    const id = await seedCentralFinalApproval();
    setSigner(actor.centralOfficer, 'ผศ.ดร.', 'วีระ', 'ตัวอย่าง', 'วิศวกร', null);
    fixture.execute(
      'UPDATE bod_cod_approval_steps SET actor_name = ?, actor_user_id = ? WHERE role_code = ? AND report_id = ?',
      ['ผศ.ดร.วีระ ตัวอย่าง', actor.centralOfficer.id, 'RESULT_NOTICE', id],
    );
    const detail = await reportDetail(id, actor.operator).expect(200);
    expect(detail.body.data.steps[1]).toMatchObject({
      signatureName: 'วีระ ตัวอย่าง',
      actorName: 'ผศ.ดร.วีระ ตัวอย่าง',
    });
    fixture.execute(
      'UPDATE bod_cod_approval_steps SET actor_name = ? WHERE role_code = ? AND report_id = ?',
      ['monitoring_kpm', 'RESULT_NOTICE', id],
    );
    const incomplete = await reportDetail(id, actor.operator).expect(200);
    expect(incomplete.body.data.steps[1].signatureName).toBeNull();
  });

  it('returns full-length Thai names and positions and leaves an unknown regional contact blank', async () => {
    const id = await submitReport(regional);
    const first = 'ก'.repeat(128);
    const last = 'ข'.repeat(128);
    const position = 'ค'.repeat(128);
    const level = 'ง'.repeat(64);
    setSigner(actor.regionalOfficer, 'นางสาว', first, last, position, level);
    await enterResultNotice(id, actor.regionalOfficer);
    await saveNotice(id, actor.regionalOfficer).expect(200);
    await workflowAction(id, actor.regionalOfficer, 'APPROVE').expect(200);
    fixture.execute('UPDATE provinces SET region = NULL WHERE name_th = ?', [regional.province]);
    const detail = await reportDetail(id, actor.operator).expect(200);
    expect(detail.body.data).toMatchObject({ regionName: null, resultNoticeContact: null });
    expect(detail.body.data.steps[1]).toMatchObject({
      actorName: `นางสาว ${first} ${last}`,
      signatureName: `${first} ${last}`,
      signaturePosition: position + level,
    });
  });

  it('keeps a username for history only and never turns a missing signature into a later profile', async () => {
    const id = await submitReport(regional);
    setSigner(actor.regionalOfficer, '', '', '', '', 'ปฏิบัติการ');
    await enterResultNotice(id, actor.regionalOfficer);
    await saveNotice(id, actor.regionalOfficer).expect(200);
    await workflowAction(id, actor.regionalOfficer, 'APPROVE').expect(200);
    fixture.execute('UPDATE users SET first_name = ? WHERE id = ?', [
      'เพิ่มภายหลัง',
      actor.regionalOfficer.id,
    ]);
    const detail = await reportDetail(id, actor.operator).expect(200);
    expect(detail.body.data.steps[1]).toMatchObject({
      actorName: 'monitoring_5_centers',
      signatureName: null,
      signaturePosition: null,
    });
  });

  it('separates a local account title stored inside the full name without stripping a structured given name', async () => {
    const id = await submitReport(central);
    setSigner(actor.centralOfficer, '', 'นางสาววิภา ทดสอบ', '', 'วิศวกร', null);
    setSigner(actor.centralDirector, '', 'นายกฤต', 'ใจดี', 'ผู้ตรวจ', null);
    await enterResultNotice(id, actor.centralOfficer);
    await saveNotice(id, actor.centralOfficer).expect(200);
    await workflowAction(id, actor.centralOfficer, 'APPROVE').expect(200);
    const approved = await workflowAction(id, actor.centralDirector, 'APPROVE').expect(200);
    expect(approved.body.data.steps[1]).toMatchObject({
      signatureName: 'วิภา ทดสอบ',
      actorName: 'นางสาว วิภา ทดสอบ',
    });
    expect(approved.body.data.steps[2]).toMatchObject({
      signatureName: 'นายกฤต ใจดี',
      actorName: 'นายกฤต ใจดี',
    });
  });

  it('never accepts client-supplied signatures and clears a returned notice for the next signer', async () => {
    const id = await submitReport(central);
    await enterResultNotice(id, actor.centralOfficer);
    const url = `${endpoint}/${id}`;
    await request(app).get(url).expect(401);
    await request(app)
      .get(url)
      .auth(
        signTestAccessToken({
          sub: '42',
          userType: 'operator',
          roles: ['factory_operator'],
          scopes: {},
        }),
        { type: 'bearer' },
      )
      .expect(403);
    const token = tokenFor(actor.centralOfficer);
    await request(app)
      .post(url + '/result-notice')
      .auth(token, { type: 'bearer' })
      .send({ ...noticePayload, signaturePosition: 'ปลอม' })
      .expect(400);
    await saveNotice(id, actor.centralOfficer).expect(200);
    await request(app)
      .post(url + '/workflow-actions')
      .auth(token, { type: 'bearer' })
      .send({ action: 'APPROVE', signatureName: 'ปลอม' })
      .expect(400);
    await workflowAction(id, actor.centralOfficer, 'APPROVE').expect(200);
    const returned = await workflowAction(id, actor.centralDirector, 'REQUEST_REVISION').expect(
      200,
    );
    expect(returned.body.data.steps[1]).toMatchObject({
      roleCode: 'RESULT_NOTICE',
      status: 'WAITING',
      actorName: null,
      signatureName: null,
      signaturePosition: null,
      decidedAt: null,
    });
  });

  it('prefers the original names and positions on historical approvals with a reviewer', async () => {
    const id = await seedCentralFinalApproval();
    seedHistoricalReview(id);
    fixture.execute(
      'UPDATE bod_cod_approval_steps SET actor_name = ?, actor_position = ?, actor_user_id = ? WHERE role_code = ? AND report_id = ?',
      ['นางสาวชื่อเดิม สกุลเดิม', 'วิศวกรชำนาญการ', actor.centralOfficer.id, 'RESULT_NOTICE', id],
    );
    fixture.execute(
      'UPDATE bod_cod_approval_steps SET actor_name = ?, actor_position = ? WHERE role_code = ? AND report_id = ?',
      ['นาย สมภพ แสงดี', 'ผู้อำนวยการ', 'REVIEWER', id],
    );
    fixture.execute(
      'UPDATE bod_cod_approval_steps SET actor_user_id = ?, role_label = ?, is_current = ?, status = ? WHERE role_code = ? AND report_id = ?',
      [actor.kwpDirector.id, 'ผอ.กวภ. (อนุมัติ)', false, 'APPROVED', 'APPROVER', id],
    );
    fixture.execute('UPDATE bod_cod_deviation_reports SET status = ? WHERE id = ?', [
      'APPROVED',
      id,
    ]);
    setSigner(actor.kwpDirector, 'นาง', 'วิภา', 'แจ่มใส', 'ผู้อำนวยการ', null);
    const detail = await reportDetail(id, actor.operator).expect(200);
    expect(detail.body.data.steps).toMatchObject([
      { roleCode: 'INSPECTOR', signatureName: null },
      {
        roleCode: 'RESULT_NOTICE',
        actorName: 'นางสาวชื่อเดิม สกุลเดิม',
        signatureName: 'ชื่อเดิม สกุลเดิม',
        signaturePosition: 'วิศวกรชำนาญการ',
      },
      {
        roleCode: 'REVIEWER',
        actorName: 'นาย สมภพ แสงดี',
        signatureName: 'สมภพ แสงดี',
        signaturePosition: 'ผู้อำนวยการ',
      },
      {
        roleCode: 'APPROVER',
        roleLabel: 'ผอ.กวภ. (อนุมัติ)',
        actorName: 'นาง วิภา แจ่มใส',
        signatureName: 'วิภา แจ่มใส',
        signaturePosition: 'ผู้อำนวยการ',
      },
    ]);
  });

  it('keeps both COD signers and the original decision after staff profiles change', async () => {
    const created = await postReport(regional, actor.operator, 'COD').expect(201);
    const id = Number(created.body.data.id);
    setSigner(actor.regionalOfficer, 'นาง', 'ศิริ', 'ทดสอบ', 'นักวิทยาศาสตร์', 'ชำนาญการพิเศษ');
    setSigner(actor.regionalDirector, 'ดร.', 'มณี', 'ตัวอย่าง', 'ผู้อำนวยการ', 'สูง');
    await enterResultNotice(id, actor.regionalOfficer);
    await request(app)
      .put(`${endpoint}/${id}/result-notice`)
      .auth(tokenFor(actor.regionalOfficer), { type: 'bearer' })
      .send({ ...noticePayload, checkedParameters: ['COD'] })
      .expect(200);
    await workflowAction(id, actor.regionalOfficer, 'APPROVE').expect(200);
    await workflowAction(id, actor.regionalDirector, 'APPROVE').expect(200);
    const before = await reportDetail(id, actor.operator).expect(200);

    fixture.execute(
      'UPDATE users SET prename_th = ?, first_name = ?, last_name = ? WHERE id IN (?, ?)',
      ['นาย', 'ใหม่', 'เปลี่ยนแล้ว', actor.regionalOfficer.id, actor.regionalDirector.id],
    );
    fixture.execute('UPDATE officer_profiles SET line_name_th = ?, level_name_th = ?', [
      'เปลี่ยนตำแหน่ง',
      'ใหม่',
    ]);
    await saveNotice(id, actor.regionalOfficer).expect(409);
    await reportDetail(id, actor.centralOfficer).expect(404);
    const after = await reportDetail(id, actor.operator).expect(200);
    expect(after.body.data).toMatchObject({
      statusCode: 'APPROVED',
      currentStep: null,
      reportNo: before.body.data.reportNo,
      resultNotice: before.body.data.resultNotice,
      steps: [
        { roleCode: 'INSPECTOR', signatureName: null },
        {
          roleCode: 'RESULT_NOTICE',
          actorName: 'นาง ศิริ ทดสอบ',
          signatureName: 'ศิริ ทดสอบ',
          signaturePosition: 'นักวิทยาศาสตร์ชำนาญการพิเศษ',
          decidedAt: before.body.data.steps[1].decidedAt,
        },
        {
          roleCode: 'APPROVER',
          actorName: 'ดร. มณี ตัวอย่าง',
          signatureName: 'มณี ตัวอย่าง',
          signaturePosition: 'ผู้อำนวยการสูง',
          decidedAt: before.body.data.steps[2].decidedAt,
        },
      ],
    });
  });

  it('prints only completed notice signers using their own profiles, not the form fields', async () => {
    const id = await submitReport(central);
    setSigner(actor.centralOfficer, 'นาย', 'สมชาย', 'ใจดี', ' วิศวกร ', ' ปฏิบัติการ ');
    setSigner(actor.centralDirector, 'นางสาว', 'สุภา', 'ทดสอบ', 'ผู้อำนวยการ', null);
    await enterResultNotice(id, actor.centralOfficer);
    await saveNotice(id, actor.centralOfficer).expect(200);
    const sent = await workflowAction(id, actor.centralOfficer, 'APPROVE').expect(200);
    expect(sent.body.data.steps).toMatchObject([
      { roleCode: 'INSPECTOR', signatureName: null, signaturePosition: null },
      {
        roleCode: 'RESULT_NOTICE',
        actorName: 'นาย สมชาย ใจดี',
        signatureName: 'สมชาย ใจดี',
        signaturePosition: 'วิศวกรปฏิบัติการ',
      },
      { roleCode: 'APPROVER', signatureName: null, signaturePosition: null },
    ]);
    await workflowAction(id, actor.centralDirector, 'APPROVE').expect(200);
    const detail = await reportDetail(id, actor.operator).expect(200);
    expect(detail.body.data.steps[2]).toMatchObject({
      roleCode: 'APPROVER',
      actorName: 'นางสาว สุภา ทดสอบ',
      signatureName: 'สุภา ทดสอบ',
      signaturePosition: 'ผู้อำนวยการ',
      status: 'APPROVED',
      isCurrent: false,
      decidedAt: expect.any(String),
    });
  });

  it.each([
    ['ภาคกลาง', '2109', 'poms.support@diw.mail.go.th'],
    ['ภาคตะวันออก', '5002', 'eimc_eirw@diw.mail.go.th'],
    ['ภาคตะวันตก', '5101', 'wimc@diw.mail.go.th'],
    ['ภาคตะวันออกเฉียงเหนือ', '5301', 'neirw@diw.mail.go.th'],
    ['ภาคใต้', '5201', 'diw.sier@gmail.com'],
    ['ภาคเหนือ', '5401', 'nimc.poms@diw.mail.go.th'],
  ])(
    'selects the notice contact for %s from the report province',
    async (region, extension, email) => {
      const location = region === central.region ? central : regional;
      fixture.execute('UPDATE provinces SET region = ? WHERE name_th = ?', [
        region,
        location.province,
      ]);
      const id = await submitReport(location);
      const response = await reportDetail(id, actor.operator).expect(200);
      expect(response.body.data.regionName).toBe(region);
      expect(response.body.data.resultNoticeContact).toEqual({
        name:
          region === central.region
            ? 'กลุ่มเฝ้าระวังและเตือนภัยมลพิษโรงงาน'
            : 'ศูนย์วิจัยและเตือนภัยมลพิษโรงงาน' + region,
        phone: '02-430-6312',
        extension,
        email,
      });
    },
  );
});

describe('BOD/COD central approval over HTTP', () => {
  it.each(['BOD', 'COD'])(
    'preserves %s device precision on create, detail and full resubmission',
    async (parameter) => {
      const payload = reportPayload(central, parameter);
      const sample = { ...payload.measurements[0], labValueMgL: 1.5, standardDeviationMgL: 7 };
      const readings = ['4', '4.0', '4.00', '4.50', '0.0', '4.1250'];
      const created = await request(app)
        .post(endpoint)
        .auth(tokenFor(actor.operator), { type: 'bearer' })
        .send({
          ...payload,
          measurements: readings.map((deviceValueMgL) => ({ ...sample, deviceValueMgL })),
        })
        .expect(201);
      const id = Number(created.body.data.id);
      const detail = await reportDetail(id, actor.centralOfficer).expect(200);
      expect(detail.body.data.measurements).toMatchObject(
        readings.map((text) => ({
          deviceValueMgL: Number(text),
          deviceValueMgLText: text,
          labValueMgL: 1.5,
          deviationValueMgL: Number(text) - 1.5,
          isWithinStandard: true,
        })),
      );

      await workflowAction(id, actor.centralOfficer, 'REQUEST_REVISION').expect(200);
      await request(app)
        .put(`${endpoint}/${id}/resubmission`)
        .auth(tokenFor(actor.operator), { type: 'bearer' })
        .send({
          ...payload,
          pointCode: central.pointCode,
          measurements: [
            { ...sample, deviceValueMgL: 4, deviceValueMgLText: '4.000' },
            { ...sample, deviceValueMgL: '0.00' },
            { ...sample, deviceValueMgL: 4.5 },
          ],
        })
        .expect(200);
      const revised = await reportDetail(id, actor.operator).expect(200);
      expect(revised.body.data.measurements).toMatchObject([
        { deviceValueMgL: 4, deviceValueMgLText: '4.000', deviationValueMgL: 2.5 },
        { deviceValueMgL: 0, deviceValueMgLText: '0.00', deviationValueMgL: -1.5 },
        { deviceValueMgL: 4.5, deviceValueMgLText: '4.5', deviationValueMgL: 3 },
      ]);
    },
  );

  it.each(['BOD', 'COD'])(
    'routes a Sing Buri %s report through central approval',
    async (parameter) => {
      const created = await postReport(singBuri, actor.operator, parameter).expect(201);
      expect(created.body.data).toMatchObject({
        reportNo: 'E-07-0001/2569',
        approvalTrack: 'CENTRAL',
        currentStep: { roleLabel: 'เจ้าหน้าที่กฝม. (ตรวจสอบความถูกต้อง)' },
      });

      const id = Number(created.body.data.id);
      const detail = await reportDetail(id, actor.centralOfficer).expect(200);
      expect(detail.body.data).toMatchObject({
        provinceName: singBuri.province,
        approvalTrack: 'CENTRAL',
        selectedParameterCode: parameter,
      });
      await workflowAction(id, actor.regionalOfficer, 'APPROVE').expect(404);
      await enterResultNotice(id, actor.centralOfficer);
    },
  );

  it('does not invent precision for legacy measurements stored only as DECIMAL(12,3)', async () => {
    const id = await submitReport(central);
    fixture.execute(
      'UPDATE bod_cod_deviation_measurements SET device_value_mg_l = ?, device_value_mg_l_text = NULL WHERE report_id = ?',
      ['4.000', id],
    );
    const detail = await reportDetail(id, actor.operator).expect(200);
    expect(detail.body.data.measurements).toMatchObject([
      { deviceValueMgL: 4, deviceValueMgLText: '4' },
    ]);
  });

  it('uses the current province region when selecting the approval track', async () => {
    fixture.execute('UPDATE provinces SET region = ? WHERE name_th = ?', [
      'ภาคตะวันตก',
      singBuri.province,
    ]);

    const created = await postReport(singBuri, actor.operator).expect(201);
    expect(created.body.data).toMatchObject({
      reportNo: 'E-02-0001/2569',
      approvalTrack: 'REGIONAL',
    });
  });

  it('moves a pending Sing Buri report to the central director with its regional history', async () => {
    const setSingBuriRegion = (region: string) =>
      fixture.execute('UPDATE provinces SET region = ? WHERE name_th = ?', [
        region,
        singBuri.province,
      ]);
    setSingBuriRegion(regional.region);
    const created = await postReport(singBuri, actor.operator).expect(201);
    const id = Number(created.body.data.id);
    await enterResultNotice(id, actor.regionalOfficer);
    await saveNotice(id, actor.regionalOfficer).expect(200);
    const before = await workflowAction(id, actor.regionalOfficer, 'APPROVE').expect(200);
    expect(before.body.data).toMatchObject({
      approvalTrack: 'REGIONAL',
      statusCode: 'WAITING_APPROVAL',
    });

    setSingBuriRegion(singBuri.region);
    await db.transaction(alignOpenApprovalTracks);

    const detail = await reportDetail(id, actor.centralDirector).expect(200);
    expect(detail.body.data).toMatchObject({
      reportNo: created.body.data.reportNo,
      approvalTrack: 'CENTRAL',
      currentStep: { roleLabel: 'ผอ.กฝม. (อนุมัติ)', status: 'PENDING' },
      resultNotice: { reviewResult: noticePayload.reviewResult },
      steps: expect.arrayContaining([
        expect.objectContaining({
          roleCode: 'INSPECTOR',
          roleLabel: 'เจ้าหน้าที่ศูนย์เฝ้าฯ 5 ศูนย์ (ตรวจสอบความถูกต้อง)',
          actorUserId: actor.regionalOfficer.id,
        }),
      ]),
    });
    await workflowAction(id, actor.regionalDirector, 'APPROVE').expect(404);
    const approved = await workflowAction(id, actor.centralDirector, 'APPROVE').expect(200);
    expect(approved.body.data).toMatchObject({ statusCode: 'APPROVED', currentStep: null });
  });

  it('uses central role labels when a migrated report starts a new review', async () => {
    const id = await submitReport(singBuri);
    await workflowAction(id, actor.centralOfficer, 'REQUEST_REVISION').expect(200);
    fixture.execute(
      'UPDATE bod_cod_approval_steps SET role_label = ? WHERE report_id = ? AND role_code = ?',
      ['เจ้าหน้าที่ศูนย์เฝ้าฯ 5 ศูนย์ (ตรวจสอบความถูกต้อง)', id, 'INSPECTOR'],
    );

    const revised = await request(app)
      .put(`${endpoint}/${id}/resubmission`)
      .auth(tokenFor(actor.operator), { type: 'bearer' })
      .send({ ...reportPayload(singBuri), pointCode: singBuri.pointCode })
      .expect(200);
    expect(revised.body.data).toMatchObject({
      approvalTrack: 'CENTRAL',
      currentStep: {
        roleCode: 'INSPECTOR',
        roleLabel: 'เจ้าหน้าที่กฝม. (ตรวจสอบความถูกต้อง)',
        status: 'PENDING',
        actorUserId: null,
      },
    });
  });

  it('sends a saved central result notice directly to the final approver', async () => {
    const id = await submitReport(central);
    await enterResultNotice(id, actor.centralOfficer);
    await saveNotice(id, actor.centralOfficer).expect(200);

    const response = await workflowAction(id, actor.centralOfficer, 'APPROVE').expect(200);
    expect(response.body.data).toMatchObject({
      statusCode: 'WAITING_APPROVAL',
      currentStep: { roleCode: 'APPROVER', roleLabel: 'ผอ.กฝม. (อนุมัติ)', status: 'PENDING' },
    });
    expect(response.body.data.steps.map((step: { roleCode: string }) => step.roleCode)).toEqual([
      'INSPECTOR',
      'RESULT_NOTICE',
      'APPROVER',
    ]);

    const final = await workflowAction(id, actor.centralDirector, 'APPROVE').expect(200);
    expect(final.body.data).toMatchObject({
      statusCode: 'APPROVED',
      currentStep: null,
      steps: expect.arrayContaining([
        expect.objectContaining({
          roleCode: 'APPROVER',
          status: 'APPROVED',
          actorUserId: actor.centralDirector.id,
        }),
      ]),
    });
    await workflowAction(id, actor.centralDirector, 'APPROVE').expect(409);
    const approved = await reportDetail(id, actor.operator).expect(200);
    expect(approved.body.data).toMatchObject({ statusCode: 'APPROVED', currentStep: null });
    const finalEvents = approved.body.data.statusHistory.filter(
      (event: { changedById: number }) => event.changedById === actor.centralDirector.id,
    );
    expect(finalEvents).toHaveLength(1);
  });

  it('keeps a central report at the result notice step until the notice has been saved', async () => {
    const id = await submitReport(central);
    await enterResultNotice(id, actor.centralOfficer);

    const response = await workflowAction(id, actor.centralOfficer, 'APPROVE');
    expect(response.body).toMatchObject({
      success: false,
      error: { code: 'CONFLICT', details: { reason: 'RESULT_NOTICE_REQUIRED' } },
    });
    expect(response.status).toBe(409);

    const detail = await reportDetail(id, actor.centralOfficer).expect(200);
    expect(detail.body.data).toMatchObject({
      statusCode: 'WAITING_RESULT_NOTICE',
      currentStep: { roleCode: 'RESULT_NOTICE', status: 'PENDING' },
      resultNotice: null,
    });
  });

  it('gives the KWP director read-only access to central workflow even with approval granted', async () => {
    const id = await submitReport(central);
    const submitted = await reportDetail(id, actor.kwpDirector).expect(200);
    expect(submitted.body.data).toMatchObject({ statusCode: 'SUBMITTED', allowedActions: [] });
    await workflowAction(id, actor.kwpDirector, 'APPROVE').expect(403);
    await workflowAction(id, actor.kwpDirector, 'REJECT').expect(403);

    await enterResultNotice(id, actor.centralOfficer);
    await saveNotice(id, actor.kwpDirector).expect(403);
    const detail = await reportDetail(id, actor.kwpDirector).expect(200);
    expect(detail.body.data).toMatchObject({
      statusCode: 'WAITING_RESULT_NOTICE',
      resultNotice: null,
      allowedActions: [],
    });
  });

  it('prevents central report creation and ownership edits by the KWP director with custom grants', async () => {
    const kwpWithEdit = { ...actor.kwpDirector, editScope: { scope: 'ALL' } as const };
    await postReport(central, kwpWithEdit).expect(403);

    const id = await submitReport(central);
    fixture.execute('INSERT INTO user_factory_access (user_id, factory_id) VALUES (?, ?)', [
      actor.kwpDirector.id,
      central.factoryId,
    ]);
    const kwpWithOwnEdit = { ...actor.kwpDirector, editScope: { scope: 'OWN_FACTORY' } as const };
    const detail = await reportDetail(id, kwpWithOwnEdit).expect(200);
    expect(detail.body.data.allowedActions).toEqual([]);
    await request(app)
      .post(`${endpoint}/${id}/cancel`)
      .auth(tokenFor(kwpWithOwnEdit), { type: 'bearer' })
      .expect(403);

    await workflowAction(id, actor.centralOfficer, 'REQUEST_REVISION').expect(200);
    await request(app)
      .put(`${endpoint}/${id}/resubmission`)
      .auth(tokenFor(kwpWithOwnEdit), { type: 'bearer' })
      .send(reportPayload(central))
      .expect(403);
    const revised = await reportDetail(id, actor.operator).expect(200);
    expect(revised.body.data.statusCode).toBe('REVISION_REQUESTED');
  });

  it('allows only a KPM director with effective access to decide a pending central approval', async () => {
    const id = await seedCentralFinalApproval();
    const otherDirectorWithCentralScope = { ...actor.regionalDirector, region: central.region };
    const outsideDirector = { ...actor.centralDirector, region: regional.region };

    for (const unauthorized of [
      actor.centralOfficer,
      actor.kwpDirector,
      actor.admin,
      otherDirectorWithCentralScope,
    ]) {
      const detail = await reportDetail(id, unauthorized).expect(200);
      expect(detail.body.data).toMatchObject({
        statusCode: 'WAITING_APPROVAL',
        allowedActions: [],
      });
      await workflowAction(id, unauthorized, 'APPROVE').expect(403);
      await workflowAction(id, unauthorized, 'REQUEST_REVISION').expect(403);
      await workflowAction(id, unauthorized, 'REJECT').expect(403);
    }
    await reportDetail(id, outsideDirector).expect(404);
    await workflowAction(id, outsideDirector, 'APPROVE').expect(404);

    const detail = await reportDetail(id, actor.centralDirector).expect(200);
    expect(detail.body.data).toMatchObject({
      statusCode: 'WAITING_APPROVAL',
      allowedActions: ['APPROVE', 'REQUEST_REVISION', 'REJECT'],
    });
  });

  it('requires the KPM director to have approval granted even under the officer write override', async () => {
    const id = await seedCentralFinalApproval();
    env.OFFICER_WRITE_PERMISSION_CHECKS_ENABLED = false;

    await workflowAction(id, actor.centralDirector, 'APPROVE', false).expect(403);
    const detail = await reportDetail(id, actor.centralDirector, false).expect(200);
    expect(detail.body.data).toMatchObject({ statusCode: 'WAITING_APPROVAL', allowedActions: [] });
  });

  it('applies the assigned approval area to the final actions returned under the officer write override', async () => {
    const id = await submitReport(central);
    await enterResultNotice(id, actor.centralOfficer);
    await saveNotice(id, actor.centralOfficer).expect(200);
    env.OFFICER_WRITE_PERMISSION_CHECKS_ENABLED = false;
    const director = {
      ...actor.centralDirector,
      region: undefined,
      approveScope: { scope: 'IN_REGION', region: regional.region } as const,
    };

    const sent = await workflowAction(id, director, 'APPROVE').expect(200);
    expect(sent.body.data).toMatchObject({ statusCode: 'WAITING_APPROVAL', allowedActions: [] });
    const detail = await reportDetail(id, director).expect(200);
    expect(detail.body.data).toMatchObject({ statusCode: 'WAITING_APPROVAL', allowedActions: [] });
    await workflowAction(id, director, 'APPROVE').expect(404);
  });

  it.each([
    { track: 'CENTRAL', location: central, officer: actor.centralOfficer, other: regional },
    { track: 'REGIONAL', location: regional, officer: actor.regionalOfficer, other: singBuri },
  ])(
    'keeps the report province when the operator resubmits on $track',
    async ({ track, location, officer, other }) => {
      const id = await submitReport(location);
      await workflowAction(id, officer, 'REQUEST_REVISION').expect(200);
      const resubmit = (provinceName: string) =>
        request(app)
          .put(`${endpoint}/${id}/resubmission`)
          .auth(tokenFor(actor.operator), { type: 'bearer' })
          .send({ ...reportPayload(location), pointCode: location.pointCode, provinceName });

      const denied = await resubmit(other.province);
      expect(denied.body).toMatchObject({
        success: false,
        error: { code: 'CONFLICT', details: { fields: ['provinceName'] } },
      });
      expect(denied.status).toBe(409);
      const original = await reportDetail(id, officer).expect(200);
      expect(original.body.data).toMatchObject({
        approvalTrack: track,
        provinceName: location.province,
        statusCode: 'REVISION_REQUESTED',
      });

      const revised = await resubmit(location.province).expect(200);
      expect(revised.body.data).toMatchObject({
        approvalTrack: track,
        statusCode: 'REVISED_PENDING_REVIEW',
        currentStep: { roleCode: 'INSPECTOR', status: 'PENDING' },
      });
    },
  );

  it.each([
    {
      track: 'CENTRAL',
      location: central,
      officer: actor.centralOfficer,
      checks: true,
      editScope: { scope: 'IN_REGION', region: central.region },
    },
    {
      track: 'REGIONAL',
      location: regional,
      officer: actor.regionalOfficer,
      checks: false,
      editScope: { scope: null },
    },
    {
      track: 'REGIONAL',
      location: regional,
      officer: actor.admin,
      checks: true,
      editScope: { scope: 'ALL' },
    },
  ] as const)(
    'allows a $track editor to resubmit without approval permission (checks=$checks)',
    async ({ track, location, officer, checks, editScope }) => {
      env.OFFICER_WRITE_PERMISSION_CHECKS_ENABLED = checks;
      const id = await submitReport(location);
      const editor = { ...officer, editScope };
      const resubmit = () => resubmitAs(id, location, editor);
      await resubmit().expect(409);
      await workflowAction(id, officer, 'REQUEST_REVISION').expect(200);
      const revised = await resubmit().expect(200);
      expect(revised.body.data).toMatchObject({
        id,
        approvalTrack: track,
        statusCode: 'REVISED_PENDING_REVIEW',
        currentStep: { roleCode: 'INSPECTOR', status: 'PENDING' },
        allowedActions: [],
      });
      await resubmit().expect(409);
      const events = await db('bod_cod_approval_events').where({
        report_id: id,
        action: 'RESUBMIT_REVISION',
      });
      expect(events.map((row) => Number(row.actor_user_id))).toEqual([officer.id]);
      const detail = await reportDetail(id, actor.operator).expect(200);
      expect(detail.body.data.measurements[0].deviceValueMgLText).toBe('13.0');
      await request(app)
        .post(`${endpoint}/${id}/cancel`)
        .auth(tokenFor(editor), { type: 'bearer' })
        .expect(403);
    },
  );

  it.each([true, false])(
    'enforces assigned officer edit and view areas on resubmission (checks=%s)',
    async (checks) => {
      env.OFFICER_WRITE_PERMISSION_CHECKS_ENABLED = checks;
      const id = await submitReport(central);
      await workflowAction(id, actor.centralOfficer, 'REQUEST_REVISION').expect(200);
      const send = (user: Actor) => resubmitAs(id, central, user);
      await send(actor.centralOfficer).expect(403);
      await send({ ...actor.centralOfficer, editScope: { scope: 'IN_PROVINCE' } }).expect(403);
      await send({ ...actor.kwpDirector, editScope: { scope: 'ALL' } }).expect(403);
      await send({ ...actor.operator, editScope: { scope: 'ALL' } }).expect(403);
      await send({
        ...actor.centralOfficer,
        editScope: { scope: 'IN_PROVINCE', province: regional.province },
      }).expect(404);
      await send({ ...actor.regionalOfficer, editScope: { scope: 'ALL' } }).expect(404);
      await send({ ...actor.centralOfficer, editScope: { scope: 'OWN_FACTORY' } }).expect(404);
      const detail = await reportDetail(id, actor.operator).expect(200);
      expect(detail.body.data.statusCode).toBe('REVISION_REQUESTED');
      expect(detail.body.data.measurements[0].deviceValueMgL).toBe(12);
    },
  );

  it('keeps a regional submission on the regional approval path through final approval', async () => {
    const id = await submitReport(regional);
    await enterResultNotice(id, actor.regionalOfficer);
    await saveNotice(id, actor.regionalOfficer).expect(200);

    const sent = await workflowAction(id, actor.regionalOfficer, 'APPROVE').expect(200);
    expect(sent.body.data).toMatchObject({
      approvalTrack: 'REGIONAL',
      statusCode: 'WAITING_APPROVAL',
      currentStep: { roleCode: 'APPROVER', roleLabel: 'ผอ.ศูนย์ (อนุมัติ)', status: 'PENDING' },
    });
    await workflowAction(id, actor.centralDirector, 'APPROVE').expect(404);
    const approved = await workflowAction(id, actor.regionalDirector, 'APPROVE').expect(200);
    expect(approved.body.data).toMatchObject({
      statusCode: 'APPROVED',
      currentStep: null,
      steps: expect.arrayContaining([
        expect.objectContaining({ roleCode: 'APPROVER', actorUserId: actor.regionalDirector.id }),
      ]),
    });
  });

  it('resends a returned central report while keeping the historical review out of the active workflow', async () => {
    const id = await seedCentralFinalApproval();
    seedHistoricalReview(id);

    const returned = await workflowAction(id, actor.centralDirector, 'REQUEST_REVISION').expect(
      200,
    );
    expect(returned.body.data).toMatchObject({
      statusCode: 'SUBMITTED',
      currentStep: { roleCode: 'INSPECTOR', status: 'PENDING' },
    });
    await enterResultNotice(id, actor.centralOfficer);
    await request(app)
      .put(`${endpoint}/${id}/result-notice`)
      .auth(tokenFor(actor.centralOfficer), { type: 'bearer' })
      .send({ ...noticePayload, comment: 'แก้ไขแบบแจ้งผลแล้ว' })
      .expect(200);
    const sent = await workflowAction(id, actor.centralOfficer, 'APPROVE').expect(200);
    expect(sent.body.data).toMatchObject({
      statusCode: 'WAITING_APPROVAL',
      currentStep: { roleCode: 'APPROVER', roleLabel: 'ผอ.กฝม. (อนุมัติ)', status: 'PENDING' },
      steps: expect.arrayContaining([
        expect.objectContaining({
          roleCode: 'REVIEWER',
          roleLabel: 'ผอ.กฝม. (ทบทวน)',
          status: 'APPROVED',
          actorUserId: actor.centralDirector.id,
          comment: 'ผลการทบทวนเดิม',
          decidedAt: '2026-10-02T09:00:00.000Z',
          isCurrent: false,
        }),
      ]),
    });
  });

  it('attributes a repaired central result-notice step to the officer who actually submits it', async () => {
    const id = await submitReport(central);
    await enterResultNotice(id, actor.centralOfficer);
    fixture.execute(
      'UPDATE bod_cod_approval_steps SET actor_user_id = ?, actor_name = ?, actor_position = ? WHERE report_id = ? AND role_code = ?',
      [actor.centralDirector.id, 'ผู้บันทึกคนก่อน', 'ตำแหน่งเดิม', id, 'RESULT_NOTICE'],
    );

    await saveNotice(id, actor.centralOfficer).expect(200);
    await workflowAction(id, actor.centralOfficer, 'APPROVE').expect(200);
    const detail = await reportDetail(id, actor.centralDirector).expect(200);
    expect(detail.body.data).toMatchObject({
      statusCode: 'WAITING_APPROVAL',
      steps: expect.arrayContaining([
        expect.objectContaining({
          roleCode: 'RESULT_NOTICE',
          status: 'APPROVED',
          actorUserId: actor.centralOfficer.id,
          actorName: 'ผู้ใช้ทดสอบ monitoring_kpm',
          actorPosition: null,
        }),
      ]),
    });
  });
});

type Actor = {
  id: number;
  role: string;
  region?: string;
  editScope?: PermissionScopeDetails;
  approveScope?: PermissionScopeDetails;
};
type Location = typeof central;

function tokenFor(user: Actor, canApprove = true) {
  const operator = user.role === 'factory_operator';
  const scope: PermissionScopeDetails = operator
    ? { scope: 'OWN_FACTORY' }
    : user.region
      ? { scope: 'IN_REGION', region: user.region }
      : { scope: 'ALL' };
  const editScope = user.editScope ?? (operator ? scope : undefined);
  const approveScope = user.approveScope ?? scope;
  return signTestAccessToken({
    sub: String(user.id),
    userType: operator ? 'operator' : user.role === 'admin' ? 'admin' : 'officer',
    roles: [user.role],
    scopes: {
      'bod_cod_errors:view': scope.scope,
      ...(editScope ? { 'bod_cod_errors:edit': editScope.scope } : {}),
      ...(!operator && canApprove ? { 'bod_cod_errors:approve': approveScope.scope } : {}),
    },
    scopeDetails: {
      'bod_cod_errors:view': scope,
      ...(editScope ? { 'bod_cod_errors:edit': editScope } : {}),
      ...(!operator && canApprove ? { 'bod_cod_errors:approve': approveScope } : {}),
    },
    regionalAccess: user.region ? { regions: [user.region] } : undefined,
  });
}

async function submitReport(location: Location) {
  const response = await postReport(location, actor.operator);
  expect(response.body).toMatchObject({ success: true, data: { statusCode: 'SUBMITTED' } });
  expect(response.status).toBe(201);
  return Number(response.body.data.id);
}

function postReport(location: Location, user: Actor, selectedParameterCode?: string) {
  return request(app)
    .post(endpoint)
    .auth(tokenFor(user), { type: 'bearer' })
    .send(reportPayload(location, selectedParameterCode));
}

function reportPayload(location: Location, selectedParameterCode = 'BOD') {
  return {
    factoryId: location.registration,
    factoryName: 'โรงงานทดสอบ',
    factoryRegistrationNo: location.registration,
    provinceName: location.province,
    connectedMeasurementPointId: location.pointId,
    selectedParameterCode,
    reportRoundNo: 2,
    reportYear: 2569,
    measurements: [
      { sampleDate: '2026-10-01', sampleTime: '09:30', deviceValueMgL: 12, labValueMgL: 10 },
    ],
    attachments: [],
  };
}

function resubmitAs(id: number, location: Location, user: Actor) {
  const payload = reportPayload(location);
  return request(app)
    .put(`${endpoint}/${id}/resubmission`)
    .auth(tokenFor(user, false), { type: 'bearer' })
    .send({
      ...payload,
      pointCode: location.pointCode,
      measurements: [{ ...payload.measurements[0], deviceValueMgL: '13.0' }],
    });
}

function workflowAction(id: number, user: Actor, action: string, canApprove = true) {
  return request(app)
    .post(`${endpoint}/${id}/workflow-actions`)
    .auth(tokenFor(user, canApprove), { type: 'bearer' })
    .send({
      action,
      ...(action === 'REQUEST_REVISION' ? { revisionReason: 'แก้ไขแบบแจ้งผล' } : {}),
    });
}

async function enterResultNotice(id: number, user: Actor) {
  const response = await workflowAction(id, user, 'APPROVE').expect(200);
  expect(response.body.data).toMatchObject({
    statusCode: 'WAITING_RESULT_NOTICE',
    currentStep: { roleCode: 'RESULT_NOTICE', status: 'PENDING' },
  });
}

function saveNotice(id: number, user: Actor) {
  return request(app)
    .post(`${endpoint}/${id}/result-notice`)
    .auth(tokenFor(user), { type: 'bearer' })
    .send(noticePayload);
}

function reportDetail(id: number, user: Actor, canApprove = true) {
  return request(app).get(`${endpoint}/${id}`).auth(tokenFor(user, canApprove), { type: 'bearer' });
}

async function seedCentralFinalApproval() {
  const id = await submitReport(central);
  await enterResultNotice(id, actor.centralOfficer);
  await saveNotice(id, actor.centralOfficer).expect(200);
  fixture.execute('UPDATE bod_cod_deviation_reports SET status = ? WHERE id = ?', [
    'WAITING_APPROVAL',
    id,
  ]);
  fixture.execute(
    'UPDATE bod_cod_approval_steps SET status = ?, is_current = ? WHERE report_id = ?',
    ['APPROVED', false, id],
  );
  fixture.execute(
    'UPDATE bod_cod_approval_steps SET status = ?, is_current = ? WHERE report_id = ? AND role_code = ?',
    ['PENDING', true, id, 'APPROVER'],
  );
  return id;
}

function seedHistoricalReview(id: number) {
  fixture.execute(
    'UPDATE bod_cod_approval_steps SET step_no = ?, role_label = ? WHERE report_id = ? AND role_code = ?',
    [4, 'ผอ.กฝม. (อนุมัติ)', id, 'APPROVER'],
  );
  fixture.execute('DELETE FROM bod_cod_approval_steps WHERE report_id = ? AND role_code = ?', [
    id,
    'REVIEWER',
  ]);
  fixture.execute(
    'INSERT INTO bod_cod_approval_steps (report_id, track, step_no, role_code, role_label, status, revision_no, is_current, actor_user_id, comment, decided_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [
      id,
      'CENTRAL',
      3,
      'REVIEWER',
      'ผอ.กฝม. (ทบทวน)',
      'APPROVED',
      1,
      false,
      actor.centralDirector.id,
      'ผลการทบทวนเดิม',
      '2026-10-02T09:00:00.000Z',
    ],
  );
}

function setSigner(
  user: Actor,
  title: string,
  first: string,
  last: string,
  position: string,
  level: string | null,
) {
  fixture.execute('UPDATE users SET prename_th = ?, first_name = ?, last_name = ? WHERE id = ?', [
    title,
    first,
    last,
    user.id,
  ]);
  fixture.execute(
    'INSERT INTO officer_profiles (user_id, line_name_th, level_name_th) VALUES (?, ?, ?)',
    [user.id, position, level],
  );
}

function factoryTables() {
  const locations = [central, regional, singBuri];
  return {
    cems_wpms_connected_measurement_points: locations.map((location) => ({
      id: location.pointId,
      source_request_id: 3,
      source_measurement_point_id: location.pointId,
      eligible_factory_id: location.factoryId,
      factory_id: location.registration,
      factory_name: 'โรงงานทดสอบ',
      factory_registration_no: location.registration,
      factory_address: 'ที่อยู่ทดสอบ',
      point_code: location.pointCode,
      point_name: 'จุดที่ 1',
      point_type: 'EXIT',
      system_type: 'WPMS',
      parameters_json: '["BOD","COD"]',
      connected_at: '2026-01-01T00:00:00Z',
      deleted_at: null,
    })),
    eligible_factories: locations.map((location) => ({
      id: location.factoryId,
      source_factory_id: location.registration,
      factory_registration_no_new: location.registration,
      factory_registration_no_old: null,
      province_name: location.province,
      industrial_estate_name: null,
      address: 'ที่อยู่ทดสอบ',
      business_activity: 'กิจการทดสอบ',
      factory_type_sequence: '00042',
      deleted_at: null,
    })),
    factories: locations.map((location) => ({
      id: location.factoryId,
      fid: location.registration,
      code: location.registration,
      juristic_id: 700,
      system_detail: 'อุตสาหกรรมทดสอบ',
      province_id: location.factoryId,
      industrial_estate_id: null,
      deleted_at: null,
    })),
    provinces: locations.map((location) => ({
      id: location.factoryId,
      name_th: location.province,
      region: location.region,
    })),
    industrial_estates: [{ id: 1, name_th: 'นิคมทดสอบ', code: 'FIXTURE' }],
    // Match SQL Server's integer and bit columns when the fixture infers column affinity.
    bod_cod_approval_steps: [{ id: -1, step_no: -1, revision_no: -1, is_current: false }],
    user_factory_access: locations.map((location) => ({
      user_id: actor.operator.id,
      factory_id: location.factoryId,
      revoked_at: null,
    })),
    users: Object.values(actor).map((user) => ({
      id: user.id,
      prename_th: '',
      first_name: 'ผู้ใช้ทดสอบ',
      last_name: user.role,
      username: user.role,
    })),
  };
}
