import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'

export const CM_TO_PT = 72 / 2.54
export const A4 = Object.freeze({ width: 21, height: 29.7 })
export const PRINT_OVERLAP_CM = 1

const clean = value => String(value ?? '').replace(/[\r\n]+/g, ' ').trim()
const safeName = value => clean(value).replace(/[^\p{L}\p{N}_-]+/gu, '_') || 'piece'
const round = value => Math.round(Number(value) * 1000) / 1000

export function svgPathToPolyline(pathData, sampleStep = 0.8) {
  if (typeof document === 'undefined' || !pathData) return []
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  path.setAttribute('d', pathData)
  const length = path.getTotalLength()
  if (!Number.isFinite(length) || length <= 0) return []
  const count = Math.max(24, Math.ceil(length / Math.max(0.2, sampleStep)))
  return Array.from({ length: count + 1 }, (_, index) => {
    const point = path.getPointAtLength(length * index / count)
    return { x: point.x, y: point.y }
  })
}

function dxfEntityPolyline(points, layer, closed = false) {
  if (!points || points.length < 2) return ''
  return `0\nLWPOLYLINE\n8\n${layer}\n90\n${points.length}\n70\n${closed ? 1 : 0}\n${points.map(point => `10\n${round(point.x * 10)}\n20\n${round(-point.y * 10)}\n`).join('')}`
}

function dxfText(text, x, y, height, layer) {
  return `0\nTEXT\n8\n${layer}\n10\n${round(x * 10)}\n20\n${round(-y * 10)}\n30\n0\n40\n${round(height * 10)}\n1\n${clean(text)}\n`
}

export function buildPatternDxf(pieces, options = {}) {
  const entities = []
  for (const piece of pieces) {
    const name = safeName(piece.name || piece.id)
    const sew = svgPathToPolyline(piece.sewingPath || piece.path)
    const cut = svgPathToPolyline(piece.cutPath || piece.path)
    if (sew.length) entities.push(dxfEntityPolyline(sew, 'SEW', true))
    if (cut.length) entities.push(dxfEntityPolyline(cut, 'CUT', true))
    const width = Number(piece.w) || 0
    const height = Number(piece.h) || 0
    if (width > 0 && height > 0) {
      const x = width / 2
      entities.push(dxfEntityPolyline([{ x, y: 3 }, { x, y: Math.max(4, height - 3) }], 'GRAIN', false))
      entities.push(dxfText(`GRAIN ${round(height)}cm VERTICAL`, x + 1, Math.max(5, height / 2), 0.25, 'GRAIN'))
      const notch = 0.65
      const notchPoints = [
        [{ x: 0, y: 0 }, { x: notch, y: 0.8 }],
        [{ x: width, y: 0 }, { x: width - notch, y: 0.8 }],
        [{ x: width, y: height }, { x: width - notch, y: height - 0.8 }],
        [{ x: 0, y: height }, { x: notch, y: height - 0.8 }],
      ]
      notchPoints.forEach(points => entities.push(dxfEntityPolyline(points, 'NOTCH', false)))
    }
    entities.push(dxfText(`${name} SIZE ${options.size ?? ''} QTY ${piece.cutQuantity ?? 1}`, 1, 2, 0.25, 'SEW'))
  }
  const layers = [
    ['CUT', 1], ['SEW', 3], ['GRAIN', 4], ['NOTCH', 6],
  ].map(([name, color]) => `0\nLAYER\n2\n${name}\n70\n0\n62\n${color}\n6\nCONTINUOUS\n`).join('')
  return `0\nSECTION\n2\nHEADER\n9\n$INSUNITS\n70\n4\n0\nENDSEC\n0\nSECTION\n2\nTABLES\n0\nTABLE\n2\nLAYER\n70\n4\n${layers}0\nENDTAB\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n${entities.join('')}0\nENDSEC\n0\nEOF\n`
}

function categoryForPiece(piece) {
  const value = `${piece.id || ''} ${piece.name || ''}`.toLowerCase()
  if (/skirt|تنور/.test(value)) return 'skirt'
  if (/trouser|pant|بنطلون|سروال/.test(value)) return 'trouser'
  if (/sleeve|كم/.test(value)) return 'sleeve'
  if (/front|back|أمام|امام|خلف/.test(value)) return 'body'
  return 'other'
}

export function buildSewingPreparation(pieces, options = {}) {
  const rows = pieces.map((piece, index) => ({
    number: index + 1,
    name: piece.name || piece.id || `Piece ${index + 1}`,
    quantity: Math.max(1, Number(piece.cutQuantity) || 1),
    width: round(piece.w || 0),
    height: round(piece.h || 0),
    edges: (piece.edgeMeasurements || []).map(edge => round(edge.length)).filter(value => value > 0),
  }))
  const categories = new Set(pieces.map(categoryForPiece))
  const steps = []
  if (categories.has('body')) steps.push('تجميع قطع الأمام والخلف: تنفيذ البنسات أولاً، ثم خياطة الكتفين والجوانب ومراجعة التطابق.')
  if (categories.has('skirt')) steps.push('التنورة: تجهيز البنسات والثنيات، خياطة الجانبين، تركيب السوستة أو فتحة الغلق، ثم تركيب حزام الوسط.')
  if (categories.has('trouser')) steps.push('البنطلون: خياطة البنسات/الثنيات والجيوب إن وجدت، ثم الحجر الأمامي والخلفي، وخياطة الجانبين والدرزات الداخلية، وتركيب السوستة والحزام.')
  if (categories.has('sleeve')) steps.push('الأكمام: إغلاق درزة كل كم، مطابقة علامات رأس الكم مع حردة الإبط، ثم تركيب الأكمام في الجسم.')
  steps.push('التشطيب: تنظيف الحواف، تركيب الياقات أو الأساور إن وجدت، تنفيذ الذيل، كيّ الدرزات وفحص المقاسات النهائي.')
  return {
    title: 'VESTRA · ورقة تجهيز الخياطة',
    size: options.size ?? '',
    units: 'cm',
    pieces: rows,
    steps,
    edgeTotal: round(rows.reduce((sum, row) => sum + row.edges.reduce((a, b) => a + b, 0), 0)),
  }
}

function drawDashedLine(page, x1, y1, x2, y2, color = rgb(0.2, 0.35, 0.3)) {
  const dx = x2 - x1, dy = y2 - y1
  const length = Math.hypot(dx, dy)
  const segments = Math.max(1, Math.ceil(length / 8))
  for (let index = 0; index < segments; index += 2) {
    const start = index / segments, end = Math.min(1, (index + 1) / segments)
    page.drawLine({ start: { x: x1 + dx * start, y: y1 + dy * start }, end: { x: x1 + dx * end, y: y1 + dy * end }, thickness: 0.7, color })
  }
}

export async function buildPatternPdf(pieces, options = {}) {
  const pdf = await PDFDocument.create()
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  const pageWidth = A4.width * CM_TO_PT, pageHeight = A4.height * CM_TO_PT
  const overlap = (options.overlapCm ?? PRINT_OVERLAP_CM) * CM_TO_PT
  const margin = 1.2 * CM_TO_PT
  const usableW = pageWidth - margin * 2
  const usableH = pageHeight - margin * 2
  const scale = CM_TO_PT
  let pageNumber = 0
  for (const piece of pieces) {
    const width = Math.max(1, Number(piece.w) || 1)
    const height = Math.max(1, Number(piece.h) || 1)
    const tileW = usableW / scale - (options.overlapCm ?? PRINT_OVERLAP_CM)
    const tileH = usableH / scale - (options.overlapCm ?? PRINT_OVERLAP_CM)
    const columns = Math.max(1, Math.ceil((width - (options.overlapCm ?? PRINT_OVERLAP_CM)) / tileW))
    const rows = Math.max(1, Math.ceil((height - (options.overlapCm ?? PRINT_OVERLAP_CM)) / tileH))
    const cutPath = piece.cutPath || piece.path
    const sewPath = piece.sewingPath || piece.path
    for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
      const page = pdf.addPage([pageWidth, pageHeight])
      pageNumber += 1
      const originX = column * tileW
      const originY = row * tileH
      const x = margin - originX * scale
      const y = pageHeight - margin + originY * scale
      const clipX = margin, clipY = margin
      page.drawText(`VESTRA · ${piece.name || piece.id} · SIZE ${options.size ?? ''}`, { x: margin, y: pageHeight - margin + 8, size: 7, font, color: rgb(0.12, 0.2, 0.16) })
      // SVG coordinates are centimeters. pdf-lib maps each SVG unit at the exact cm-to-point scale.
      page.drawSvgPath(cutPath, { x, y, scale, borderColor: rgb(0.82, 0.35, 0.18), borderWidth: 0.8, color: rgb(1, 1, 1), opacity: 0 })
      page.drawSvgPath(sewPath, { x, y, scale, borderColor: rgb(0.12, 0.38, 0.32), borderWidth: 0.55, color: rgb(1, 1, 1), opacity: 0 })
      // Tile registration marks and a 10 cm calibration square.
      const mark = 5
      ;[[clipX, clipY], [pageWidth - margin, clipY], [clipX, pageHeight - margin], [pageWidth - margin, pageHeight - margin]].forEach(([mx, my]) => {
        page.drawLine({ start: { x: mx - mark, y: my }, end: { x: mx + mark, y: my }, thickness: 0.7, color: rgb(0.1, 0.1, 0.1) })
        page.drawLine({ start: { x: mx, y: my - mark }, end: { x: mx, y: my + mark }, thickness: 0.7, color: rgb(0.1, 0.1, 0.1) })
      })
      drawDashedLine(page, margin, margin + 0.5 * scale, margin + 10 * scale, margin + 0.5 * scale)
      page.drawText('10 cm TEST', { x: margin, y: margin + 0.8 * scale, size: 6, font })
      page.drawText(`PAGE ${pageNumber} · ${row + 1}/${rows} · ${column + 1}/${columns} · OVERLAP ${options.overlapCm ?? PRINT_OVERLAP_CM} cm · ACTUAL SIZE 100%`, { x: margin, y: 12, size: 6, font })
      page.drawText('PRINT: ACTUAL SIZE / 100% · DO NOT FIT TO PAGE', { x: margin, y: 4, size: 6, font, color: rgb(0.75, 0.18, 0.12) })
    }
  }
  return pdf.save()
}

export async function buildSewingPreparationPdf(pieces, options = {}) {
  const report = buildSewingPreparation(pieces, options)
  const pdf = await PDFDocument.create()
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  const page = pdf.addPage([A4.width * CM_TO_PT, A4.height * CM_TO_PT])
  const left = 36
  let y = page.getHeight() - 42
  const write = (value, size = 9, color = rgb(0.12, 0.2, 0.16)) => {
    if (y < 42) { y = page.getHeight() - 42; pdf.addPage([A4.width * CM_TO_PT, A4.height * CM_TO_PT]) }
    page.drawText(clean(value), { x: left, y, size, font, color })
    y -= size + 7
  }
  write(report.title, 15)
  write(`Size ${report.size} · units: cm · Total measured edges: ${report.edgeTotal} cm`, 9)
  write('PIECE LIST', 11)
  report.pieces.forEach(piece => write(`${piece.number}. ${piece.name} | cut ${piece.quantity} | ${piece.width} × ${piece.height} cm | edges: ${piece.edges.join(' / ') || '—'}`))
  write('ASSEMBLY ORDER', 11)
  report.steps.forEach((step, index) => write(`${index + 1}. ${step}`, 8))
  write('Check the 10 cm calibration mark before cutting. Print pattern sheets at Actual Size / 100%.', 8, rgb(0.75, 0.18, 0.12))
  return pdf.save()
}

export function downloadBlob(content, type, filename) {
  const blob = new Blob([content], { type })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
