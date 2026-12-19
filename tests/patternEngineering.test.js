import test from 'node:test'
import assert from 'node:assert/strict'
import { validatePatternPiece, compareSeamLengths, estimateMarkerLayout, buildRequiredMeasurementErrors, getPatternPieceStatusLabel, offsetClosedPolygon } from '../src/fashion/patternEngineering.js'

test('validates supported pattern engineering metadata', () => {
  assert.deepEqual(validatePatternPiece({
    pieceId: 'front', path: 'M0 0L10 0Z', width: 10, height: 20,
    seamAllowanceCm: 1.5, cutQuantity: 2, unit: 'cm',
    grainline: { x1: 1, y1: 1, x2: 1, y2: 19 },
  }), { valid: true, errors: [] })
})

test('reports invalid dimensions and unsupported units', () => {
  const result = validatePatternPiece({ id: 'front', path: 'M0 0Z', width: 0, height: -1, unit: 'px' })
  assert.equal(result.valid, false)
  assert.ok(result.errors.includes('invalid-width'))
  assert.ok(result.errors.includes('invalid-height'))
  assert.ok(result.errors.includes('unsupported-unit'))
})

test('compares measured seam edges with an explicit tolerance', () => {
  assert.deepEqual(compareSeamLengths(42, 42.3, 0.5), { status: 'match', difference: 0.3, tolerance: 0.5 })
  assert.equal(compareSeamLengths(42, 44, 0.5).status, 'mismatch')
  assert.equal(compareSeamLengths(0, 44).status, 'invalid')
})

test('estimates rectangular marker layout and accounts for cut quantity', () => {
  const result = estimateMarkerLayout([
    { id: 'front', width: 30, height: 40, cutQuantity: 2 },
    { id: 'sleeve', width: 20, height: 25, cutQuantity: 2 },
  ], { fabricWidth: 100, margin: 2, gap: 1 })
  assert.equal(result.placements.length, 4)
  assert.equal(result.isProductionMarker, false)
  assert.ok(result.usedLength > 0)
  assert.ok(result.utilization > 0 && result.utilization <= 1)
})

test('rejects pieces wider than usable fabric unless rotation is allowed', () => {
  assert.throws(() => estimateMarkerLayout([{ id: 'wide', width: 120, height: 30 }], { fabricWidth: 100 }), /wider/)
  const result = estimateMarkerLayout([{ id: 'wide', width: 120, height: 30 }], { fabricWidth: 100, allowRotation: true })
  assert.equal(result.placements[0].rotated, true)
})

test('rejects zero and empty cut quantities instead of silently treating them as one', () => {
  const base = { id: 'front', path: 'M0 0L10 0Z', width: 10, height: 20, unit: 'cm' }
  assert.ok(validatePatternPiece({ ...base, cutQuantity: 0 }).errors.includes('invalid-cut-quantity'))
  assert.ok(validatePatternPiece({ ...base, cutQuantity: '' }).errors.includes('invalid-cut-quantity'))
})


test('identifies invalid required body measurements without requiring optional darts', async () => {
  const { findInvalidRequiredMeasurements } = await import('../src/fashion/patternEngineering.js')
  const required = ['bust', 'waist', 'hip']
  assert.deepEqual(findInvalidRequiredMeasurements({ bust: 92, waist: 0, hip: 98, dartWidth: 0 }, required), ['waist'])
  assert.deepEqual(findInvalidRequiredMeasurements({ bust: 92, waist: '', hip: 98 }, required), ['waist'])
  assert.deepEqual(findInvalidRequiredMeasurements({ bust: 92, waist: 74, hip: 98, dartWidth: 0 }, required), [])
})


test('builds Arabic inline errors for empty, non-numeric, zero and negative measurements', () => {
  const required = ['bust', 'waist', 'hip']
  const labels = { bust: 'محيط الصدر', waist: 'محيط الوسط', hip: 'محيط الأرداف' }
  assert.deepEqual(buildRequiredMeasurementErrors({ bust: '', waist: 'abc', hip: 98 }, required, labels), {
    bust: 'محيط الصدر: لازم يكون أكبر من صفر',
    waist: 'محيط الوسط: لازم يكون أكبر من صفر',
  })
  assert.deepEqual(buildRequiredMeasurementErrors({ bust: 0, waist: -2, hip: 98 }, required, labels), {
    bust: 'محيط الصدر: لازم يكون أكبر من صفر',
    waist: 'محيط الوسط: لازم يكون أكبر من صفر',
  })
  assert.deepEqual(buildRequiredMeasurementErrors({ bust: 92, waist: 74, hip: 98 }, required, labels), {})
})


test('does not report generated pieces as valid while required measurements are invalid', () => {
  assert.equal(
    getPatternPieceStatusLabel({ totalPieces: 7, invalidPieceCount: 0, hasInvalidMeasurements: true }),
    'مش بنحسب صلاحية القطع قبل تصحيح المقاسات',
  )
})

test('reports the actual piece validation count after measurements are corrected', () => {
  assert.equal(
    getPatternPieceStatusLabel({ totalPieces: 7, invalidPieceCount: 2, hasInvalidMeasurements: false }),
    '5 / 7 قطع صالحة مبدئياً',
  )
})


test('offsets a closed pattern outline outward by the requested seam allowance', () => {
  const cutPath = offsetClosedPolygon([
    { x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 20 }, { x: 0, y: 20 },
  ], 1.5)
  assert.match(cutPath, /^M /)
  assert.match(cutPath, / Z$/)
  assert.match(cutPath, /-1\.5 -1\.5/)
  assert.match(cutPath, /11\.5 21\.5/)
})

test('rejects invalid or degenerate cut-line geometry', () => {
  assert.throws(() => offsetClosedPolygon([{ x: 0, y: 0 }, { x: 1, y: 1 }], 1), /at least three/)
  assert.throws(() => offsetClosedPolygon([{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 }], 1), /degenerate/)
  assert.throws(() => offsetClosedPolygon([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }], -1), /non-negative/)
})
