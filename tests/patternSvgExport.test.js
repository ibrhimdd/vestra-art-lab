import test from 'node:test'
import assert from 'node:assert/strict'
import { buildPatternSvg, PATTERN_SVG_CLASSES } from '../src/fashion/patternIndustrialExport.js'

const piece = {
  id: 'front',
  name: 'Front',
  w: 40,
  h: 60,
  path: 'M0 0 L40 0 L40 60 L0 60 Z',
  sewingPath: 'M0 0 L40 0 L40 60 L0 60 Z',
  cutPath: 'M-1 -1 L41 -1 L41 61 L-1 61 Z',
  cutQuantity: 2,
  seamAllowanceCm: 1,
}

test('SVG export is measured in centimetres and carries the pattern size', () => {
  const svg = buildPatternSvg([piece], { size: 38 })
  assert.match(svg, /width="[0-9.]+cm"/)
  assert.match(svg, /height="[0-9.]+cm"/)
  assert.match(svg, /viewBox="0 0 [0-9.]+ [0-9.]+"/)
  assert.ok(svg.includes('data-units="cm"'))
  assert.ok(svg.includes('data-pattern-size="38"'))
})

test('SVG export separates cut and sewing lines with classes and DXF layers', () => {
  const svg = buildPatternSvg([piece], { size: 38 })
  assert.ok(svg.includes(`class="${PATTERN_SVG_CLASSES.cut}" data-layer="CUT"`))
  assert.ok(svg.includes(`class="${PATTERN_SVG_CLASSES.sew}" data-layer="SEW"`))
  assert.ok(svg.includes(`class="${PATTERN_SVG_CLASSES.grain}" data-layer="GRAIN"`))
  assert.ok(svg.includes(`.${PATTERN_SVG_CLASSES.cut}{`))
  assert.ok(svg.includes('M-1 -1 L41 -1 L41 61 L-1 61 Z'))
  assert.ok(svg.includes('M0 0 L40 0 L40 60 L0 60 Z'))
})

test('SVG export lays pieces out without overlap and keeps quantity and allowance', () => {
  const svg = buildPatternSvg([piece, { ...piece, id: 'back', w: 30, h: 55 }], { size: 38, marginCm: 4, gapCm: 6 })
  const transforms = [...svg.matchAll(/translate\(([0-9.]+) ([0-9.]+)\)/g)].map(match => [Number(match[1]), Number(match[2])])
  assert.equal(transforms.length, 2)
  assert.ok(transforms[1][0] >= transforms[0][0] + 40 + 6 - 0.001)
  assert.ok(svg.includes('data-cut-quantity="2"'))
  assert.ok(svg.includes('data-seam-allowance-cm="1"'))
  assert.ok(svg.includes('FRONT · SIZE 38 · QTY 2'))
})

test('SVG export escapes markup in piece names and ids', () => {
  const svg = buildPatternSvg([{ ...piece, id: 'front<&>', name: 'A&B' }], { size: 38 })
  assert.ok(!svg.includes('data-piece-id="front<&>"'))
  assert.ok(svg.includes('data-piece-id="front&lt;&amp;&gt;"'))
})
