import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'

export const CM_TO_PT = 72 / 2.54
export const A4 = Object.freeze({ width: 21, height: 29.7 })
export const PRINT_OVERLAP_CM = 1
export const PDF_CUT_LINE_WIDTH_PT = 0.8 // 0.28 mm on paper
export const PDF_SEW_LINE_WIDTH_PT = 0.55 // 0.19 mm on paper
export const PDF_PAGE_MARGIN_CM = 1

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

export const PATTERN_SVG_CLASSES = Object.freeze({
  cut: 'cut-line',
  sew: 'sew-line',
  grain: 'grain-line',
  label: 'piece-label',
})

const escapeXml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[char]))

const PATTERN_SVG_STYLE = [
  '.cut-line{fill:none;stroke:#c2410c;stroke-width:.05;stroke-linejoin:round}',
  '.sew-line{fill:none;stroke:#0f172a;stroke-width:.035;stroke-linejoin:round}',
  '.grain-line{fill:none;stroke:#2563eb;stroke-width:.03;stroke-dasharray:2 1}',
  '.piece-label{fill:#0f172a;font-family:Arial,Helvetica,sans-serif;font-size:.9px;letter-spacing:.02px}',
].join('')

export function buildPatternSvg(pieces, options = {}) {
  const margin = Math.max(0, Number(options.marginCm ?? 4))
  const gap = Math.max(0, Number(options.gapCm ?? 6))
  const maxRowWidth = Math.max(20, Number(options.maxWidthCm ?? 180))
  const size = options.size ?? ''
  const placed = []
  let cursorX = margin
  let cursorY = margin
  let rowHeight = 0
  let maxRight = margin
  for (const piece of pieces || []) {
    const width = Number(piece.w) || 0
    const height = Number(piece.h) || 0
    if (cursorX > margin && cursorX + width + margin > maxRowWidth) {
      cursorX = margin
      cursorY += rowHeight + gap
      rowHeight = 0
    }
    placed.push({ piece, x: round(cursorX), y: round(cursorY), width, height })
    cursorX += width + gap
    rowHeight = Math.max(rowHeight, height)
    maxRight = Math.max(maxRight, cursorX - gap)
  }
  const width = round(Math.max(maxRowWidth, maxRight + margin))
  const height = round(cursorY + rowHeight + margin)
  const groups = placed.map(({ piece, x, y, width: pieceWidth, height: pieceHeight }) => {
    const sewPath = piece.sewingPath || piece.path || ''
    const cutPath = piece.cutPath || piece.path || ''
    const quantity = Math.max(1, Number(piece.cutQuantity) || 1)
    const labelName = String(piece.id || piece.name || 'piece').toUpperCase()
    const label = [labelName, size ? `SIZE ${size}` : '', `QTY ${quantity}`].filter(Boolean).join(' · ')
    return [
      `<g class="pattern-piece" data-piece-id="${escapeXml(piece.id || '')}" data-cut-quantity="${quantity}" data-seam-allowance-cm="${round(Number(piece.seamAllowanceCm) || 0)}" transform="translate(${x} ${y})">`,
      sewPath ? `<path class="${PATTERN_SVG_CLASSES.sew}" data-layer="SEW" d="${escapeXml(sewPath)}"/>` : '',
      cutPath ? `<path class="${PATTERN_SVG_CLASSES.cut}" data-layer="CUT" d="${escapeXml(cutPath)}"/>` : '',
      pieceWidth > 0 && pieceHeight > 0 ? `<line class="${PATTERN_SVG_CLASSES.grain}" data-layer="GRAIN" x1="${round(pieceWidth / 2)}" y1="3" x2="${round(pieceWidth / 2)}" y2="${round(Math.max(4, pieceHeight - 3))}"/>` : '',
      `<text class="${PATTERN_SVG_CLASSES.label}" data-layer="TEXT" x="1.5" y="3">${escapeXml(label)}</text>`,
      '</g>',
    ].filter(Boolean).join('')
  }).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}cm" height="${height}cm" viewBox="0 0 ${width} ${height}" data-units="cm" data-pattern-size="${escapeXml(size)}"><title>VESTRA pattern · centimetres · size ${escapeXml(size)}</title><style>${PATTERN_SVG_STYLE}</style><rect width="${width}" height="${height}" fill="#ffffff"/>${groups}</svg>`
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


async function drawBrowserText(pdf, page, text, options = {}) {
  const { x = 36, y = page.getHeight() - 42, width = page.getWidth() - 72, fontSize = 9, color = '#1f332e', align = 'right' } = options
  if (typeof document === 'undefined') throw new Error('PDF text rendering requires a browser canvas with Arabic font support.')
  // 300 DPI at 100% print size: one PDF point is 1/72 inch, so the label canvas
  // has to hold at least 300/72 pixels per point to stay crisp on paper.
  const ratio = 300 / 72
  const fontPx = fontSize * ratio
  const padding = Math.ceil(fontPx * 0.35)
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Unable to initialize canvas for PDF text rendering.')
  const hasArabic = /[\u0600-\u06FF]/.test(String(text))
  context.font = `${fontPx}px "Noto Sans Arabic", Tahoma, Arial, sans-serif`
  context.direction = hasArabic ? 'rtl' : 'ltr'
  context.textAlign = align
  const maxWidth = Math.max(100, width * ratio - padding * 2)
  const words = String(text ?? '').split(/\s+/)
  const lines = []
  let line = ''
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word
    if (line && context.measureText(candidate).width > maxWidth) { lines.push(line); line = word }
    else line = candidate
  }
  if (line) lines.push(line)
  const lineHeight = Math.ceil(fontPx * 1.55)
  canvas.width = Math.ceil(width * ratio)
  canvas.height = Math.max(lineHeight, lines.length * lineHeight) + padding * 2
  const ctx = canvas.getContext('2d')
  ctx.font = `${fontPx}px "Noto Sans Arabic", Tahoma, Arial, sans-serif`
  ctx.direction = hasArabic ? 'rtl' : 'ltr'
  ctx.textAlign = align
  ctx.textBaseline = 'top'
  ctx.fillStyle = color
  const textX = align === 'right' ? canvas.width - padding : padding
  lines.forEach((value, index) => ctx.fillText(value, textX, padding + index * lineHeight, maxWidth))
  const image = await pdf.embedPng(canvas.toDataURL('image/png'))
  const height = canvas.height / ratio
  page.drawImage(image, { x, y: y - height, width, height })
  return height
}

export function getPatternPdfTileLayout(widthCm, heightCm, options = {}) {
  const overlapCm = Math.max(0, Number(options.overlapCm ?? PRINT_OVERLAP_CM))
  const marginCm = Math.max(0, Number(options.marginCm ?? PDF_PAGE_MARGIN_CM))
  const usableWidthCm = A4.width - marginCm * 2
  const usableHeightCm = A4.height - marginCm * 2
  const stepWidthCm = usableWidthCm - overlapCm
  const stepHeightCm = usableHeightCm - overlapCm
  const width = Math.max(0, Number(widthCm) || 0)
  const height = Math.max(0, Number(heightCm) || 0)
  if (!width || !height || stepWidthCm <= 0 || stepHeightCm <= 0) return { columns: 0, rows: 0, pages: 0, tileWidthCm: stepWidthCm, tileHeightCm: stepHeightCm }
  const columns = Math.max(1, Math.ceil(Math.max(0, width - overlapCm) / stepWidthCm))
  const rows = Math.max(1, Math.ceil(Math.max(0, height - overlapCm) / stepHeightCm))
  return { columns, rows, pages: columns * rows, tileWidthCm: stepWidthCm, tileHeightCm: stepHeightCm }
}

// A printed pattern is only usable if the printer kept the scale, so the first
// sheet carries a full 10 x 10 cm square to measure with a ruler. The rest of the
// sheets keep the shorter 10 cm check line so every sheet can be spot-checked.
function drawCalibrationSquare(page, x, y, font) {
  const side = 10 * CM_TO_PT
  const color = rgb(0.2, 0.35, 0.3)
  page.drawRectangle({ x, y, width: side, height: side, borderColor: color, borderWidth: 0.7, color: rgb(1, 1, 1), opacity: 0 })
  const tick = 4
  for (const [cx, cy] of [[x, y], [x + side, y], [x, y + side], [x + side, y + side]]) {
    page.drawLine({ start: { x: cx - tick, y: cy }, end: { x: cx + tick, y: cy }, thickness: 0.6, color })
    page.drawLine({ start: { x: cx, y: cy - tick }, end: { x: cx, y: cy + tick }, thickness: 0.6, color })
  }
  const label = '10 x 10 CM TEST SQUARE - MEASURE IT WITH A RULER'
  const labelWidth = font.widthOfTextAtSize(label, 5.5)
  page.drawText(label, { x: x + (side - labelWidth) / 2, y: y + side + 7, size: 5.5, font })
}

function drawCalibrationLine(page, x, y, font) {
  const length = 10 * CM_TO_PT
  const color = rgb(0.2, 0.35, 0.3)
  drawDashedLine(page, x, y, x + length, y, color)
  const tick = 3
  for (const endX of [x, x + length]) {
    page.drawLine({ start: { x: endX, y: y - tick }, end: { x: endX, y: y + tick }, thickness: 0.7, color })
  }
  const label = '10 cm TEST'
  const labelWidth = font.widthOfTextAtSize(label, 6)
  page.drawText(label, { x: x + (length - labelWidth) / 2, y: y + 0.8 * CM_TO_PT, size: 6, font })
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
  const margin = PDF_PAGE_MARGIN_CM * CM_TO_PT
  const usableW = pageWidth - margin * 2
  const usableH = pageHeight - margin * 2
  const scale = CM_TO_PT
  const totalPages = pieces.reduce((sum, piece) => {
    const width = Math.max(1, Number(piece.w) || 1)
    const height = Math.max(1, Number(piece.h) || 1)
    return sum + getPatternPdfTileLayout(width, height, { overlapCm: options.overlapCm ?? PRINT_OVERLAP_CM }).pages
  }, 0)
  let pageNumber = 0
  for (const piece of pieces) {
    const width = Math.max(1, Number(piece.w) || 1)
    const height = Math.max(1, Number(piece.h) || 1)
    const layout = getPatternPdfTileLayout(width, height, { overlapCm: options.overlapCm ?? PRINT_OVERLAP_CM })
    const { columns, rows } = layout
    if (!layout.pages) continue
    const tileW = layout.tileWidthCm
    const tileH = layout.tileHeightCm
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
      await drawBrowserText(pdf, page, `VESTRA · ${piece.name || piece.id} · SIZE ${options.size ?? ''}`, { x: margin, y: pageHeight - margin + 14, width: usableW, fontSize: 7, color: '#1f332e', align: 'right' })
      // SVG coordinates are centimeters. pdf-lib maps each SVG unit at the exact cm-to-point scale.
      // Keep stroke widths in physical PDF points; SVG geometry alone receives the cm-to-point scale.
      page.drawSvgPath(cutPath, { x, y, scale, borderColor: rgb(0.82, 0.35, 0.18), borderWidth: PDF_CUT_LINE_WIDTH_PT / scale, color: rgb(1, 1, 1), opacity: 0 })
      page.drawSvgPath(sewPath, { x, y, scale, borderColor: rgb(0.12, 0.38, 0.32), borderWidth: PDF_SEW_LINE_WIDTH_PT / scale, color: rgb(1, 1, 1), opacity: 0 })
      // Tile registration marks and a 10 cm calibration square.
      const mark = 5
      ;[[clipX, clipY], [pageWidth - margin, clipY], [clipX, pageHeight - margin], [pageWidth - margin, pageHeight - margin]].forEach(([mx, my]) => {
        page.drawLine({ start: { x: mx - mark, y: my }, end: { x: mx + mark, y: my }, thickness: 0.7, color: rgb(0.1, 0.1, 0.1) })
        page.drawLine({ start: { x: mx, y: my - mark }, end: { x: mx, y: my + mark }, thickness: 0.7, color: rgb(0.1, 0.1, 0.1) })
      })
      if (pageNumber === 1) drawCalibrationSquare(page, margin, margin + 0.4 * scale, font)
      else drawCalibrationLine(page, margin, margin + 0.5 * scale, font)
      page.drawText(`SHEET R${row + 1}C${column + 1} · PAGE ${pageNumber}/${totalPages} · ${rows} x ${columns} TILES · OVERLAP ${options.overlapCm ?? PRINT_OVERLAP_CM} cm · ACTUAL SIZE 100%`, { x: margin, y: 12, size: 6, font })
      page.drawText('PRINT: ACTUAL SIZE / 100% · DO NOT FIT TO PAGE', { x: margin, y: 4, size: 6, font, color: rgb(0.75, 0.18, 0.12) })
    }
  }
  return pdf.save()
}

export async function buildSewingPreparationPdf(pieces, options = {}) {
  const report = buildSewingPreparation(pieces, options)
  const pdf = await PDFDocument.create()
  const pageSize = [A4.width * CM_TO_PT, A4.height * CM_TO_PT]
  const left = 36, right = 36, top = 42, bottom = 42
  let page = pdf.addPage(pageSize)
  let y = page.getHeight() - top
  const write = async (value, size = 9, color = '#1f332e', gap = 7) => {
    let height = await drawBrowserText(pdf, page, clean(value), {
      x: left, y, width: page.getWidth() - left - right, fontSize: size, color, align: 'right',
    })
    if (y - height < bottom && y < page.getHeight() - top) {
      page = pdf.addPage(pageSize)
      y = page.getHeight() - top
      height = await drawBrowserText(pdf, page, clean(value), {
        x: left, y, width: page.getWidth() - left - right, fontSize: size, color, align: 'right',
      })
    }
    y -= height + gap
  }
  await write(report.title, 15, '#14564f', 10)
  await write(`المقاس: ${report.size} · الوحدة: سم · إجمالي أطوال الحواف: ${report.edgeTotal} سم`, 9)
  await write('قائمة القطع', 11, '#14564f', 8)
  for (const piece of report.pieces) await write(`${piece.number}. ${piece.name} | العدد: ${piece.quantity} | ${piece.width} × ${piece.height} سم | الحواف: ${piece.edges.join(' / ') || '—'}`, 8, '#1f332e', 6)
  await write('ترتيب التجميع والخياطة', 11, '#14564f', 8)
  for (const [index, step] of report.steps.entries()) await write(`${index + 1}. ${step}`, 8, '#1f332e', 7)
  await write('تحقق من علامة المعايرة 10 سم قبل القص، واطبع صفحات الباترون بمقياس Actual Size / 100%.', 8, '#bf2e1f', 4)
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
