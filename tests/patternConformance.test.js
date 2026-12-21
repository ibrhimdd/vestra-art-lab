import test from 'node:test'
import assert from 'node:assert/strict'
import { getPatternConformanceReport } from '../src/fashion/patternEngineering.js'

const good = {
  id: 'front', name: 'Front', w: 40, h: 60, path: 'M0 0 L40 0 L40 60 L0 60 Z',
  cutQuantity: 2, seamAllowanceCm: 1, edgeMeasurements: [{ length: 40 }, { length: 60 }],
}

test('a complete pattern passes every conformance check', () => {
  const report = getPatternConformanceReport([good], { invalidMeasurements: [] })
  assert.equal(report.passed, true)
  assert.equal(report.failures, 0)
  assert.equal(report.total, 6)
  assert.ok(report.checks.every(check => check.passed))
})

test('missing seam allowance, cut quantity and edge lengths each fail their own check', () => {
  const report = getPatternConformanceReport([
    { ...good, id: 'back', seamAllowanceCm: 0 },
    { ...good, id: 'sleeve', cutQuantity: 0 },
    { ...good, id: 'skirt', edgeMeasurements: [] },
  ], { invalidMeasurements: [] })
  assert.equal(report.passed, false)
  const failed = report.checks.filter(check => !check.passed).map(check => check.id)
  assert.deepEqual(failed.sort(), ['cut-quantity', 'edge-lengths', 'seam-allowance'])
  assert.ok(report.checks.find(check => check.id === 'seam-allowance').detail.includes('1'))
})

test('invalid measurements and broken geometry block conformance', () => {
  const report = getPatternConformanceReport([{ ...good, path: '' }], { invalidMeasurements: ['الطول الكلي'] })
  assert.equal(report.passed, false)
  const failed = report.checks.filter(check => !check.passed).map(check => check.id)
  assert.deepEqual(failed.sort(), ['measurements', 'piece-geometry'])
  assert.ok(report.checks.find(check => check.id === 'measurements').detail.includes('الطول الكلي'))
})

test('an empty pattern never reports conformance', () => {
  const report = getPatternConformanceReport([], {})
  assert.equal(report.passed, false)
  assert.equal(report.failures, report.total)
})
