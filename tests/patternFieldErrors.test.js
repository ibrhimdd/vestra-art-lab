import test from 'node:test'
import assert from 'node:assert/strict'
import { getPieceEngineeringFieldErrors } from '../src/fashion/patternEngineering.js'

test('valid cut quantity and seam allowance produce no errors', () => {
  const result = getPieceEngineeringFieldErrors({ cutQuantity: '2', seamAllowanceCm: '1' })
  assert.equal(result.valid, true)
  assert.equal(result.cutQuantity, null)
  assert.equal(result.seamAllowanceCm, null)
})

test('cut quantity rejects empty, fractional and out-of-range values', () => {
  assert.equal(getPieceEngineeringFieldErrors({ cutQuantity: '', seamAllowanceCm: 1 }).cutQuantity, 'اكتب عدد القص')
  assert.match(getPieceEngineeringFieldErrors({ cutQuantity: '1.5', seamAllowanceCm: 1 }).cutQuantity, /رقم صحيح/)
  assert.match(getPieceEngineeringFieldErrors({ cutQuantity: '0', seamAllowanceCm: 1 }).cutQuantity, /من 1 لـ 20/)
  assert.match(getPieceEngineeringFieldErrors({ cutQuantity: '25', seamAllowanceCm: 1 }).cutQuantity, /من 1 لـ 20/)
})

test('seam allowance rejects empty, non-numeric and out-of-range values', () => {
  assert.equal(getPieceEngineeringFieldErrors({ cutQuantity: 1, seamAllowanceCm: '' }).seamAllowanceCm, 'اكتب بدل الخياطة')
  assert.match(getPieceEngineeringFieldErrors({ cutQuantity: 1, seamAllowanceCm: 'abc' }).seamAllowanceCm, /لازم يكون رقم/)
  assert.match(getPieceEngineeringFieldErrors({ cutQuantity: 1, seamAllowanceCm: '-1' }).seamAllowanceCm, /من 0 لـ 10/)
  assert.match(getPieceEngineeringFieldErrors({ cutQuantity: 1, seamAllowanceCm: '12' }).seamAllowanceCm, /من 0 لـ 10/)
})

test('a piece with one bad field stays invalid overall', () => {
  const result = getPieceEngineeringFieldErrors({ cutQuantity: '2', seamAllowanceCm: '40' })
  assert.equal(result.valid, false)
  assert.equal(result.cutQuantity, null)
  assert.ok(result.seamAllowanceCm)
})
