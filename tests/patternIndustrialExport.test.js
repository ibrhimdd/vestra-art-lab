import test from 'node:test'
import assert from 'node:assert/strict'
import { buildPatternDxf, buildSewingPreparation, CM_TO_PT, A4, PDF_CUT_LINE_WIDTH_PT, PDF_SEW_LINE_WIDTH_PT, PDF_PAGE_MARGIN_CM, getPatternPdfTileLayout } from '../src/fashion/patternIndustrialExport.js'

test('DXF exports separate industrial layers and centimeter drawing units', () => {
  const dxf = buildPatternDxf([{ id: 'front', name: 'Front', w: 20, h: 30, path: 'M0 0 L20 0 L20 30 L0 30 Z', sewingPath: 'M0 0 L20 0 L20 30 L0 30 Z', cutPath: 'M-1 -1 L21 -1 L21 31 L-1 31 Z', cutQuantity: 2 }], { size: 38 })
  for (const layer of ['CUT', 'SEW', 'GRAIN', 'NOTCH']) assert.ok(dxf.includes(`2\n${layer}\n`))
  assert.ok(dxf.includes('9\n$INSUNITS\n70\n4'))
  assert.ok(dxf.includes('QTY 2'))
})

test('sewing preparation creates logical body, skirt, trouser and sleeve order', () => {
  const report = buildSewingPreparation([
    { id: 'front', name: 'Front', w: 20, h: 30, cutQuantity: 2, edgeMeasurements: [{ length: 12 }] },
    { id: 'skirt-front', name: 'Skirt front', w: 30, h: 50 },
    { id: 'trouser-back', name: 'Trouser back', w: 25, h: 90 },
    { id: 'sleeve', name: 'Sleeve', w: 18, h: 40 },
  ], { size: 38 })
  assert.equal(report.pieces.length, 4)
  assert.equal(report.pieces[0].quantity, 2)
  assert.equal(report.edgeTotal, 12)
  assert.ok(report.steps.some(step => step.includes('الأمام والخلف')))
  assert.ok(report.steps.some(step => step.includes('التنورة')))
  assert.ok(report.steps.some(step => step.includes('البنطلون')))
  assert.ok(report.steps.some(step => step.includes('الأكمام')))
  assert.ok(report.steps.at(-1).includes('التشطيب'))
})

test('A4 and centimeter scale are fixed for 1:1 output', () => {
  assert.equal(A4.width, 21)
  assert.equal(A4.height, 29.7)
  assert.ok(Math.abs(CM_TO_PT - 28.3464567) < 0.00001)
})

test('Arabic piece names remain intact for PDF report rendering', () => {
  const report = buildSewingPreparation([{ id: 'front', name: 'صدر أمامي', w: 20, h: 30 }])
  assert.equal(report.pieces[0].name, 'صدر أمامي')
  assert.ok(report.title.includes('ورقة تجهيز الخياطة'))
  assert.ok(report.steps.at(-1).includes('التشطيب'))
})


test('PDF stroke widths remain physical point values at 1:1 scale', () => {
  assert.equal(PDF_CUT_LINE_WIDTH_PT, 0.8)
  assert.equal(PDF_SEW_LINE_WIDTH_PT, 0.55)
  assert.ok(PDF_CUT_LINE_WIDTH_PT < 1)
  assert.ok(PDF_SEW_LINE_WIDTH_PT < PDF_CUT_LINE_WIDTH_PT)
})

test('A4 tiling uses a compact safe margin and avoids an unnecessary fifth row for a 107 cm piece', () => {
  assert.equal(PDF_PAGE_MARGIN_CM, 0.8)
  const layout = getPatternPdfTileLayout(18, 107, { overlapCm: 1 })
  assert.equal(layout.columns, 1)
  assert.equal(layout.rows, 4)
  assert.equal(layout.pages, 4)
  assert.equal(getPatternPdfTileLayout(0, 107).pages, 0)
})
