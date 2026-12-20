import test from 'node:test'
import assert from 'node:assert/strict'
import { validatePatternPiece, compareSeamLengths, estimateMarkerLayout, estimateMarkerLayoutByOutline, buildRequiredMeasurementErrors, buildMeasurementErrors, PATTERN_MEASUREMENT_RANGES, findInvalidRequiredMeasurements, getPatternPieceStatusLabel, offsetClosedPolygon, createEditablePatternPath, insertEditablePatternNode, moveEditablePatternNode, moveEditablePatternHandle, removeEditablePatternNode, linkEditablePatternNode, resolveEditablePatternNodes, splitPolygonAtLine, mergeAdjacentPolygons } from '../src/fashion/patternEngineering.js'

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
    bust: 'محيط الصدر: لازم يكون بين 50 و180 سم',
    waist: 'محيط الوسط: لازم يكون بين 40 و160 سم',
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


test('creates a closed Bézier path from editable pattern anchors', () => {
  const nodes = [
    { id: 'a', x: 0, y: 0, out: { x: 2, y: 0 } },
    { id: 'b', x: 10, y: 0, in: { x: 8, y: 0 } },
    { id: 'c', x: 10, y: 10 },
  ]
  const path = createEditablePatternPath(nodes)
  assert.match(path, /^M 0 0 C 2 0 8 0 10 0/)
  assert.match(path, / Z$/)
})

test('inserts, moves, links and removes editable anchors safely', () => {
  const base = [
    { id: 'a', x: 0, y: 0 }, { id: 'b', x: 10, y: 0 },
    { id: 'c', x: 10, y: 10 }, { id: 'd', x: 0, y: 10 },
  ]
  const inserted = insertEditablePatternNode(base, { x: 5, y: 0 }, 'new-node')
  assert.equal(inserted.length, 5)
  assert.deepEqual({ x: inserted[1].x, y: inserted[1].y }, { x: 5, y: 0 })
  const moved = moveEditablePatternNode(inserted, 'new-node', 6, 2)
  assert.deepEqual({ x: moved[1].x, y: moved[1].y }, { x: 6, y: 2 })
  const withHandle = moveEditablePatternHandle(moved, 'new-node', 'out', 8, 3)
  assert.deepEqual(withHandle[1].out, { x: 8, y: 3 })
  const linked = linkEditablePatternNode(withHandle, 'new-node', 'bust', 'x', 92)
  assert.equal(linked[1].link.type, 'measurement')
  assert.equal(linked[1].link.field, 'bust')
  assert.equal(linked[1].link.axis, 'x')
  assert.equal(resolveEditablePatternNodes(linked, { bust: 184 })[1].x, 12)
  assert.equal(linked[1].x, 6)
  assert.equal(removeEditablePatternNode(linked, 'new-node').length, 4)
  assert.equal(removeEditablePatternNode(base.slice(0, 3), 'a').length, 3)
})


test('splits a sampled pattern polygon into two closed pieces along a cut line',()=>{
  const halves=splitPolygonAtLine([{x:0,y:0},{x:10,y:0},{x:10,y:10},{x:0,y:10}],{x:5,y:-2},{x:5,y:12});
  assert.equal(halves.length,2);assert.ok(halves.every(poly=>poly.length>=4));
});
test('merges polygons only when they share a reversed complete edge',()=>{
  const left=[{x:0,y:0},{x:5,y:0},{x:5,y:10},{x:0,y:10}],right=[{x:5,y:0},{x:10,y:0},{x:10,y:10},{x:5,y:10}];
  assert.equal(mergeAdjacentPolygons(left,right).length,6);
  assert.equal(mergeAdjacentPolygons(left,[{x:20,y:0},{x:30,y:0},{x:30,y:10}]).length,0);
});

test('rejects body measurements outside practical ranges, including extreme high values', () => {
  const required = ['bust', 'waist', 'hip', 'shoulder']
  assert.deepEqual(findInvalidRequiredMeasurements({ bust: 250, waist: 74, hip: 98, shoulder: 38 }, required), ['bust'])
  assert.deepEqual(findInvalidRequiredMeasurements({ bust: 50, waist: 160, hip: 55, shoulder: 60 }, required), [])
  assert.deepEqual(findInvalidRequiredMeasurements({ bust: 49.9, waist: 160.1, hip: 54, shoulder: 60.1 }, required), ['bust', 'waist', 'hip', 'shoulder'])
})

test('keeps all supplied default body values and constrained settings inside their ranges', () => {
  const defaults = {
    bust:92, waist:74, hip:98, shoulder:38, backLength:40, skirtLength:60,
    sleeveLength:58, bicep:30, trouserLength:102, rise:27, armholeDepth:21,
    neckWidth:7, frontNeckDepth:8, backNeckDepth:2.5, bustPoint:27,
    ease:4, seam:1.5, dartWidth:3, waistDart:2.5, skirtDart:2.5, dartLength:13,
  }
  for (const [field, range] of Object.entries(PATTERN_MEASUREMENT_RANGES)) {
    assert.ok(defaults[field] >= range[0] && defaults[field] <= range[1], field)
  }
})

test('validates optional ease, seam allowance and dart widths without requiring them', () => {
  const labels = { ease: 'راحة الحركة', seam: 'بدل الخياطة', dartWidth: 'عرض بنسة الصدر' }
  assert.deepEqual(buildMeasurementErrors(
    { bust:92, waist:74, hip:98, ease:21, seam:1.5, dartWidth:11 },
    ['bust','waist','hip'], labels, PATTERN_MEASUREMENT_RANGES, ['ease','seam','dartWidth'],
  ), {
    ease: 'راحة الحركة: لازم يكون بين 0 و20 سم',
    dartWidth: 'عرض بنسة الصدر: لازم يكون بين 0 و10 سم',
  })
})

test('measures actual sampled cut-outline area while preserving the rectangular quick estimate', () => {
  const pieces = [
    { id: 'triangle', width: 10, height: 10, cutQuantity: 2, cutOutlinePoints: [
      { x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 10 },
    ] },
    { id: 'rectangle', width: 10, height: 20, cutQuantity: 1, cutOutlinePoints: [
      { x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 20 }, { x: 0, y: 20 },
    ] },
  ]
  const result = estimateMarkerLayoutByOutline(pieces, { fabricWidth: 100, margin: 2, gap: 1 })
  assert.equal(result.method, 'cut-outline-area-with-rectangular-placement')
  assert.equal(result.placements.length, 3)
  assert.equal(result.outlineArea, 300)
  assert.equal(result.boundingBoxArea, 400)
  assert.ok(result.bboxUtilization > result.utilization)
  assert.ok(result.utilization > 0 && result.utilization < result.bboxUtilization)
  assert.equal(result.isPolygonNested, false)
  assert.equal(result.isProductionMarker, false)
})

test('rejects missing, malformed, and degenerate cut outlines', () => {
  assert.throws(() => estimateMarkerLayoutByOutline([
    { id: 'missing', width: 10, height: 10 },
  ], { fabricWidth: 100 }), /cut-outline points/)
  assert.throws(() => estimateMarkerLayoutByOutline([
    { id: 'degenerate', width: 10, height: 10, cutOutlinePoints: [
      { x: 0, y: 0 }, { x: 5, y: 0 }, { x: 10, y: 0 },
    ] },
  ], { fabricWidth: 100 }), /invalid cut-outline area/)
})


test('nests real cut polygons and reports complete placement and improved fabric metrics', async () => {
  const { nestPatternPolygons } = await import('../src/fashion/patternEngineering.js')
  const pieces = [
    { id:'triangle-a', cutQuantity:2, cutOutlinePoints:[{x:0,y:0},{x:10,y:0},{x:0,y:10}] },
    { id:'triangle-b', cutQuantity:2, cutOutlinePoints:[{x:0,y:0},{x:10,y:0},{x:0,y:10}] },
  ]
  const result=nestPatternPolygons(pieces,{fabricWidth:20,margin:0,gap:0,searchStep:1})
  assert.equal(result.placements.length,4)
  assert.equal(result.unplaced.length,0)
  assert.equal(result.allPlaced,true)
  assert.equal(result.isPolygonNested,true)
  assert.ok(result.utilization>0&&result.utilization<=1)
  for(let i=0;i<result.placements.length;i++)for(let j=i+1;j<result.placements.length;j++){
    assert.equal(result.placements[i].points.some((p,k)=>result.placements[j].points.some((q,l)=>{
      const a=result.placements[i].points,b=result.placements[j].points
      return segmentsCross(a[k],a[(k+1)%a.length],b[l],b[(l+1)%b.length])
    })),false)
  }
})

test('respects fixed grain and directional print by disabling half-turn rotation', async () => {
  const { nestPatternPolygons } = await import('../src/fashion/patternEngineering.js')
  const piece={id:'directional',cutOutlinePoints:[{x:0,y:0},{x:8,y:0},{x:8,y:20},{x:0,y:20}]}
  const fixed=nestPatternPolygons([piece],{fabricWidth:10,margin:0,allowHalfTurn:true,grainPolicy:'fixed'})
  assert.equal(fixed.placements[0].rotated,false)
  const print=nestPatternPolygons([piece],{fabricWidth:10,margin:0,allowHalfTurn:true,grainPolicy:'allow-180',printDirection:'vertical'})
  assert.equal(print.placements[0].rotated,false)
})

test('allows a 180-degree half turn only when grain and print permit it', async () => {
  const { nestPatternPolygons } = await import('../src/fashion/patternEngineering.js')
  const piece={id:'half-turn',cutOutlinePoints:[{x:0,y:0},{x:12,y:0},{x:12,y:6},{x:0,y:6}]}
  const result=nestPatternPolygons([piece],{fabricWidth:14,margin:0,allowHalfTurn:true,grainPolicy:'allow-180',printDirection:'none'})
  assert.equal(result.placements[0].rotated,false)
  assert.equal(result.allowHalfTurn,true)
})

test('reports pieces that cannot be nested rather than claiming a complete marker', async () => {
  const { nestPatternPolygons } = await import('../src/fashion/patternEngineering.js')
  const result=nestPatternPolygons([{id:'too-wide',cutOutlinePoints:[{x:0,y:0},{x:20,y:0},{x:20,y:10},{x:0,y:10}]}],{fabricWidth:10,margin:0})
  assert.equal(result.allPlaced,false)
  assert.deepEqual(result.unplaced,[{id:'too-wide',copy:1}])
})
