// أدوات مساعدة خالصة (بدون DOM) لصندوق أدوات الملفات — قابلة للاختبار مباشرة.
// كل ما هنا حساب: أسماء الملفات، نطاقات الصفحات، أبعاد الصور، وحدود القص.

export const IMAGE_FORMATS = [
  { mime: 'image/jpeg', label: 'JPG', ext: 'jpg' },
  { mime: 'image/png', label: 'PNG', ext: 'png' },
  { mime: 'image/webp', label: 'WebP', ext: 'webp' },
]

export const PAGE_SIZES = [
  { id: 'a4', label: 'A4', width: 595.28, height: 841.89 },
  { id: 'letter', label: 'Letter', width: 612, height: 792 },
  { id: 'image', label: 'بمقاس الصورة', width: 0, height: 0 },
]

export const MAX_IMAGE_EDGE = 12000

export function formatBytes(bytes) {
  const value = Number(bytes)
  if (!Number.isFinite(value) || value <= 0) return '0 كيلوبايت'
  if (value < 1024) return `${Math.round(value)} بايت`
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} كيلوبايت`
  return `${(value / (1024 * 1024)).toFixed(2)} ميجابايت`
}

export function sanitizeBaseName(name, fallback = 'vestra-file') {
  const clean = String(name || '')
    .replace(/\\/g, '/')
    .split('/')
    .pop()
    .replace(/\.[^.]+$/, '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60)
  return clean || fallback
}

export function extensionForMime(mime) {
  return (IMAGE_FORMATS.find(format => format.mime === mime) || IMAGE_FORMATS[0]).ext
}

export function outputFileName(sourceName, mime, suffix = '') {
  const base = sanitizeBaseName(sourceName)
  const ext = extensionForMime(mime)
  return `${base}${suffix ? `-${suffix}` : ''}.${ext}`
}

// "1-3, 5، 8" ← يتقبل الفاصلة العربية والمسافات، ويعيد ترتيب النطاق المقلوب.
export function parsePageRanges(input, totalPages) {
  const total = Math.max(0, Math.floor(Number(totalPages) || 0))
  const text = String(input || '').trim()
  if (!text) return { pages: [], invalid: [], empty: true }
  const tokens = text.split(/[,،\s]+/).filter(Boolean)
  const pages = []
  const invalid = []
  tokens.forEach(token => {
    const match = token.match(/^(\d+)\s*(?:[-–]\s*(\d+))?$/)
    if (!match) { invalid.push(token); return }
    let start = Number(match[1])
    let end = match[2] === undefined ? start : Number(match[2])
    if (!Number.isFinite(start) || !Number.isFinite(end)) { invalid.push(token); return }
    if (start > end) { const swap = start; start = end; end = swap }
    if (start < 1 || end > total) { invalid.push(token); return }
    for (let page = start; page <= end; page += 1) {
      if (!pages.includes(page)) pages.push(page)
    }
  })
  return { pages, invalid, empty: false }
}

export function formatPageList(pages) {
  const sorted = [...new Set((pages || []).filter(page => Number.isFinite(page)))].sort((a, b) => a - b)
  const parts = []
  let index = 0
  while (index < sorted.length) {
    let end = index
    while (end + 1 < sorted.length && sorted[end + 1] === sorted[end] + 1) end += 1
    parts.push(end > index ? `${sorted[index]}-${sorted[end]}` : String(sorted[index]))
    index = end + 1
  }
  return parts.join(', ')
}

// يقلّص الأبعاد لتدخل داخل حد أقصى، ولا يكبّر أبداً.
export function fitInside({ width, height, maxWidth, maxHeight }) {
  const w = Math.max(1, Number(width) || 1)
  const h = Math.max(1, Number(height) || 1)
  const limitW = Math.max(1, Number(maxWidth) || w)
  const limitH = Math.max(1, Number(maxHeight) || h)
  const scale = Math.min(1, limitW / w, limitH / h)
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)), scale }
}

// يحسب موضع الصورة داخل صفحة PDF مع الحفاظ على النسبة وهامش متساوٍ.
export function fitImageOnPage({ imageWidth, imageHeight, pageWidth, pageHeight, margin = 24 }) {
  const safeMargin = Math.max(0, Math.min(Number(margin) || 0, Math.min(pageWidth, pageHeight) / 3))
  const box = fitInside({
    width: imageWidth,
    height: imageHeight,
    maxWidth: Math.max(1, pageWidth - safeMargin * 2),
    maxHeight: Math.max(1, pageHeight - safeMargin * 2),
  })
  return {
    x: (pageWidth - box.width) / 2,
    y: (pageHeight - box.height) / 2,
    width: box.width,
    height: box.height,
  }
}

export function clampCrop(rect, ratio = null) {
  const minSize = 0.04
  let width = Math.min(1, Math.max(minSize, Number(rect.width) || minSize))
  let height = Math.min(1, Math.max(minSize, Number(rect.height) || minSize))
  if (ratio && Number.isFinite(ratio) && ratio > 0) {
    height = Math.min(1, Math.max(minSize, width / ratio))
    if (height > 1) { height = 1; width = Math.min(1, height * ratio) }
  }
  const x = Math.min(1 - width, Math.max(0, Number(rect.x) || 0))
  const y = Math.min(1 - height, Math.max(0, Number(rect.y) || 0))
  return { x, y, width, height }
}

export function cropToPixels(crop, naturalWidth, naturalHeight) {
  const safe = clampCrop(crop)
  const width = Math.max(1, Math.round(safe.width * naturalWidth))
  const height = Math.max(1, Math.round(safe.height * naturalHeight))
  return {
    x: Math.min(Math.max(0, naturalWidth - width), Math.round(safe.x * naturalWidth)),
    y: Math.min(Math.max(0, naturalHeight - height), Math.round(safe.y * naturalHeight)),
    width,
    height,
  }
}

export function ratioValue(id) {
  if (id === '1:1') return 1
  if (id === '4:3') return 4 / 3
  if (id === '3:4') return 3 / 4
  if (id === '16:9') return 16 / 9
  return null
}

export function sizePercentLabel(original, next) {
  const before = Number(original) || 0
  const after = Number(next) || 0
  if (!before || !after) return ''
  const change = Math.round(((after - before) / before) * 100)
  if (change === 0) return 'بنفس الحجم'
  return change < 0 ? `أصغر بنسبة ${Math.abs(change)}%` : `أكبر بنسبة ${change}%`
}
