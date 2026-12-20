import test from 'node:test'
import assert from 'node:assert/strict'
import { buildSewingGuide, detectMeasurementConflicts, validateAiPatternProposal } from '../src/fashion/patternAi.js'

test('detects suspicious circumference relationships without modifying measurements', () => {
  const measurements = { bust: 70, waist: 92, hip: 78 }
  const warnings = detectMeasurementConflicts(measurements)
  assert.ok(warnings.some(item => item.code === 'bust-below-waist'))
  assert.ok(warnings.some(item => item.code === 'hip-below-waist'))
  assert.equal(measurements.bust, 70)
})

test('does not warn on ordinary measurement relationships', () => {
  assert.deepEqual(detectMeasurementConflicts({ bust: 92, waist: 74, hip: 98 }), [])
})

test('validates AI pattern piece IDs, quantities, and measurement ranges', () => {
  const valid = validateAiPatternProposal({
    garmentType: 'قميص',
    pieces: [{ id: 'front', quantity: 1 }, { id: 'back', quantity: 1 }, { id: 'sleeve', quantity: 2 }],
    measurements: { bust: 92, waist: 74 },
    requiredMeasurements: ['bust', 'waist'],
    explanation: 'قميص أساسي',
    sewingSteps: ['جهّز الأمام والخلف'],
  })
  assert.equal(valid.valid, true)
  assert.equal(valid.pieces.length, 3)
  assert.deepEqual(valid.missingMeasurements, [])

  const invalid = validateAiPatternProposal({
    pieces: [{ id: 'unknown-piece', quantity: 1 }, { id: 'front', quantity: 30 }],
    measurements: { bust: 250 },
  })
  assert.equal(invalid.valid, false)
  assert.ok(invalid.errors.length >= 3)
})

test('builds sewing steps only for pattern pieces present in the lab', () => {
  const guide = buildSewingGuide([{ id: 'front' }, { id: 'back' }, { id: 'sleeve' }])
  assert.ok(guide.some(step => step.includes('الأمام والخلف')))
  assert.ok(guide.some(step => step.includes('الكم')))
  assert.equal(guide.some(step => step.includes('البنطلون')), false)
})

test('accepts measurement-only and sewing-only AI responses without generating pattern pieces', () => {
  const measurementOnly = validateAiPatternProposal({
    requirePieces: false,
    pieces: [],
    measurements: { bust: 94, waist: 76 },
    requiredMeasurements: ['bust', 'waist'],
  })
  assert.equal(measurementOnly.valid, true)
  assert.deepEqual(measurementOnly.missingMeasurements, [])
})

test('normalizes AI fabric recommendations and keeps grain and print directions separate', () => {
  const result = validateAiPatternProposal({
    requirePieces: false,
    pieces: [],
    fabric: {
      type: 'قطن بوبلين',
      weight: 'متوسط',
      drape: 'متماسك',
      grainDirection: 'موازٍ لطول السدى',
      printDirection: 'اتجاه النقشة للأعلى',
      rationale: 'مناسب لقميص يومي',
      cautions: ['اختبر الانكماش قبل القص'],
    },
  })
  assert.equal(result.valid, true)
  assert.equal(result.fabric.type, 'قطن بوبلين')
  assert.notEqual(result.fabric.grainDirection, result.fabric.printDirection)
  assert.equal(result.fabric.cautions.length, 1)
})

test('requires a fabric type and grain direction when the task requests fabric advice', () => {
  const missing = validateAiPatternProposal({ requirePieces: false, requireFabric: true, pieces: [] })
  assert.equal(missing.valid, false)
  assert.ok(missing.errors.some(error => error.includes('توصية القماش')))
})
