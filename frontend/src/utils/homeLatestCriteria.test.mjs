import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

const source = readFileSync(new URL('../pages/HomePage.jsx', import.meta.url), 'utf8')
test('negative hourly and latest measurements display ERR before rounding', () => {
  const numeric = source.slice(source.indexOf('function toFiniteNumber('), source.indexOf('function normalizeStatus('))
  const formatting = source.slice(source.indexOf('function getMeasurementValueAbbreviation('), source.indexOf('function MeasurementTable('))
  const latest = source.slice(source.indexOf('function getLatestMeasurementTable('), source.indexOf('\n}', source.indexOf('function getLatestMeasurementTable(')) + 2)
  const { format, table } = runInNewContext(`${numeric}\n${formatting}\n${latest}\n({ format: formatMeasurementValue, table: getLatestMeasurementTable })`, {
    measurementValueAbbreviationOptions: {}, latestMeasurementStatusColors: {}, statisticStatusColors: {},
    createMeasurementCell: (value) => ({ displayValue: value }),
  })
  assert.equal(format('-1,234.50'), 'ERR')
  assert.equal(format('0.00', -0.001), 'ERR')
  assert.equal(format(0), '0.00')
  assert.equal(format(1.2), '1.20')
  assert.equal(format(null), '-')
  const values = { CO: { value: -1, displayValue: '0.00' }, O2: { value: 2, displayValue: '2.0' } }
  const factory = { measurementPoints: [{ systemType: 'CEMS', latestMeasurement: { values } }] }
  const cells = table(factory, 'CEMS').rows[0].cells
  assert.equal(cells[3].displayValue, 'ERR')
  assert.equal(cells[4].displayValue, '2.0')
})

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
