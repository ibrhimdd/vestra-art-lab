import test from 'node:test'
import assert from 'node:assert/strict'
import { buildGarmentAssembly, getAssemblySummary } from '../src/fashion/garmentAssembly.js'

const piece = (pieceId, kind) => ({ pieceId, kind })

test('assembles front and back bodice panels with sleeves and armhole joins', () => {
  const assembly = buildGarmentAssembly([
    piece('front', 'bodice'), piece('back', 'bodice'), piece('sleeve', 'sleeve')
  ], 'top')
  assert.equal(assembly.groups.length, 1)
  assert.deepEqual(assembly.groups[0].pieceIds, ['front', 'back', 'sleeve'])
  assert.deepEqual(assembly.groups[0].joins, ['bodice-side-seams', 'sleeve-armholes'])
  assert.equal(assembly.groups[0].complete, true)
})

test('assembles a dress bodice and skirt at the waist', () => {
  const assembly = buildGarmentAssembly([
    piece('front', 'bodice'), piece('back', 'bodice'),
    piece('skirt-front', 'skirt'), piece('skirt-back', 'skirt'),
    piece('sleeve', 'sleeve')
  ], 'dress')
  assert.deepEqual(assembly.groups[0].joins, [
    'bodice-side-seams', 'sleeve-armholes', 'bodice-skirt-waist', 'skirt-side-seams'
  ])
  assert.equal(assembly.groups[0].complete, true)
})

test('assembles skirt front and back along shared side edges', () => {
  const assembly = buildGarmentAssembly([
    piece('skirt-front', 'skirt'), piece('skirt-back', 'skirt')
  ], 'skirt')
  assert.deepEqual(assembly.groups[0].joins, ['skirt-side-seams'])
})

test('assembles trouser fronts and backs with side and inseam joins', () => {
  const assembly = buildGarmentAssembly([
    piece('trouser-front', 'trouser'), piece('trouser-back', 'trouser')
  ], 'trousers')
  assert.deepEqual(assembly.groups[0].joins, ['trouser-side-seams', 'trouser-inseams'])
})

test('keeps partial garments visible and reports missing matching panels', () => {
  const assembly = buildGarmentAssembly([piece('front', 'bodice')], 'top')
  assert.deepEqual(assembly.groups[0].pieceIds, ['front'])
  assert.equal(assembly.groups[0].complete, false)
  assert.deepEqual(assembly.groups[0].missingPairs, [['front', 'back']])
  assert.match(getAssemblySummary(assembly), /أجزاء ناقصة/)
})

test('preserves unknown panels as ungrouped instead of dropping them', () => {
  const assembly = buildGarmentAssembly([
    piece('front', 'bodice'), piece('back', 'bodice'), piece('custom-piece', 'custom')
  ], 'top')
  assert.deepEqual(assembly.ungroupedPieceIds, ['custom-piece'])
  assert.equal(assembly.panelCount, 3)
})
