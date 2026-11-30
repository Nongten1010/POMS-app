import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

const source = readFileSync(new URL('../pages/HomePage.jsx', import.meta.url), 'utf8')
const functions = source.slice(source.indexOf('function getNumericMeasurementStatus('), source.indexOf('function getMeasurementValueAbbreviation('))
const status = runInNewContext(`${functions}; getNumericMeasurementStatus`, {
  toFiniteNumber: (value) => value == null || value === '' || !Number.isFinite(Number(value)) ? null : Number(value),
})
const criteria = (max) => ({ enabled: true, rows: [
  { level: 'normal', max },
  { level: 'warning', min: max, max: max * 2 },
  { level: 'critical', min: max * 2 },
] })
const point = (standardCriteria, eiaCriteria) => ({ parameterStandards: [{ parameter: 'NOx (ppm)', standardCriteria, eiaCriteria }] })

test('latest local colors use standard criteria and ignore stricter EIA', () => {
  const p = point(criteria(100), criteria(1))
  for (const [value, expected] of [[100, 'normal'], [101, 'warning'], [200, 'warning'], [201, 'critical']]) {
    assert.equal(status(value, p, 'NOx (ppm)'), expected)
  }
})

test('missing or disabled standard criteria never falls back to EIA', () => {
  for (const standard of [undefined, { ...criteria(100), enabled: false }, { enabled: true, rows: [] }]) {
    assert.equal(status(1000, point(standard, criteria(1)), 'NOx (ppm)'), 'normal')
  }
  assert.equal(status(null, point(criteria(100), criteria(1)), 'NOx (ppm)'), null)
})
