import assert from 'node:assert/strict'
import test from 'node:test'
import { getBodCodActions } from './bodCodReportRules.js'

const context = (roles) => ({ userType: 'officer', roleCodes: roles, permissions: { bod_cod_errors: { view: true, approve: true, edit: true } } })
const report = (statusCode, roleCode, stepNo = 3) => ({
  approvalTrack: 'CENTRAL', statusCode,
  currentStep: { roleCode, stepNo, status: 'PENDING', isCurrent: true },
  allowedActions: ['APPROVE', 'REQUEST_REVISION', 'REJECT'],
})

test('central final approval uses kpm_director at either migrated or new step number', () => {
  for (const stepNo of [3, 4]) {
    const row = report('WAITING_APPROVAL', 'APPROVER', stepNo)
    assert.equal(getBodCodActions(row, context(['admin', 'kpm_director'])).approve, true)
    for (const role of ['admin', 'kwp_director', 'center_director', 'monitoring_kpm']) {
      assert.equal(getBodCodActions(row, context([role])).process, false)
    }
    assert.equal(getBodCodActions({ ...row, allowedActions: [] }, context(['kpm_director'])).approve, false)
    assert.equal(getBodCodActions({ ...row, currentStep: null }, context(['kpm_director'])).approve, false)
  }
})

test('central legacy review and kwp director remain read only', () => {
  assert.equal(getBodCodActions(report('WAITING_REVIEW', 'REVIEWER'), context(['kpm_director'])).process, false)
  for (const [status, step] of [['SUBMITTED', 'INSPECTOR'], ['WAITING_RESULT_NOTICE', 'RESULT_NOTICE'], ['WAITING_APPROVAL', 'APPROVER']]) {
    const actions = getBodCodActions(report(status, step), context(['admin', 'kwp_director', 'kpm_director']))
    for (const action of ['create', 'edit', 'cancel', 'process', 'approve', 'fillNotice']) assert.equal(actions[action], false)
    assert.equal(actions.view, true)
  }
})

test('central notice requires explicit server grant when supplied', () => {
  const row = report('WAITING_RESULT_NOTICE', 'RESULT_NOTICE')
  assert.equal(getBodCodActions(row, context(['admin'])).fillNotice, true)
  assert.equal(getBodCodActions({ ...row, allowedActions: [] }, context(['monitoring_5_centers'])).fillNotice, false)
})
