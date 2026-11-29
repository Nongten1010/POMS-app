import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

const app = readFileSync(new URL('../App.jsx', import.meta.url), 'utf8')
const sidebar = readFileSync(new URL('../components/DpomsSidebar.jsx', import.meta.url), 'utf8')
const canViewMenu = runInNewContext(
  `${app.slice(app.indexOf('function canViewMenu('), app.indexOf('function getFirstViewableMenu('))}; canViewMenu`,
  { publicMenuValues: new Set(['home']), menuPermissionMap: { 'bod-cod-report': 'bod_cod_errors', forms: 'kwp_forms' } },
)

test('BOD/COD menu access follows view permission for every role', () => {
  const permissions = { bod_cod_errors: { view: true }, kwp_forms: { view: true } }
  for (const roles of [[], ['factory_operator'], ['officer'], ['director']]) {
    assert.equal(canViewMenu('bod-cod-report', permissions, roles), true)
    assert.equal(canViewMenu('bod-cod-report', {}, roles), false)
  }
  assert.equal(canViewMenu('bod-cod-report', permissions, ['officer', 'admin']), true)
  assert.equal(canViewMenu('bod-cod-report', {}, ['admin']), false)
  assert.equal(canViewMenu('forms', permissions, ['officer']), true)
  assert.equal(canViewMenu('home', {}, []), true)
})

test('sidebar has no maintenance restriction and retains BOD/COD view permission', () => {
  assert.match(sidebar, /value: 'bod-cod-report',\s+permissionKey: 'bod_cod_errors'/)
  assert.doesNotMatch(sidebar, /อยู่ระหว่างการปรับปรุง|adminOnly|isDisabled/)
  assert.doesNotMatch(app, /isAdmin=\{roleCodes.includes\('admin'\)\}/)
})
