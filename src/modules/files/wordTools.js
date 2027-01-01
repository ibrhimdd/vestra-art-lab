// أدوات Word والنصوص داخل المتصفح: نص ← Word، Word ← PDF (معاينة + طباعة)، PDF ← نص.
// لا يُرفع أي ملف إلى خادم، ولا تُستهلك أي حصة من الخدمات السحابية.
// الدوال الخالصة (بدون DOM) مكتوبة هنا أولاً حتى تُختبر مباشرة في tests/wordTools.test.js.

const ARABIC_CHAR = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/
const ARABIC_MARKS = /^[\u064B-\u0652\u0670\u0640\u06D6-\u06ED]+$/
const NO_SPACE_BEFORE = /^[.,:;!?،؛٪%\)\]\}»”…\-–—]/
const NO_SPACE_AFTER = /[\(\[\{«“]$/
const INVISIBLE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g

export const DOCX_FONTS = [
  { id: 'Arial', label: 'Arial — متوفر على كل الأجهزة' },
  { id: 'Cairo', label: 'Cairo — خط VESTRA' },
  { id: 'Amiri', label: 'Amiri — نسخي للطباعة' },
  { id: 'Times New Roman', label: 'Times New Roman' },
]

export const DOCX_SIZES = [
  { value: 12, label: '12 نقطة' },
  { value: 14, label: '14 نقطة' },
  { value: 16, label: '16 نقطة' },
  { value: 18, label: '18 نقطة' },
]

export const DOCX_SPACING = [
  { value: 276, label: '1.15' },
  { value: 360, label: '1.5' },
  { value: 480, label: 'مزدوج' },
]

export const DOCX_PAGE_SIZES = [
  { id: 'a4', label: 'A4', width: 11906, height: 16838 },
  { id: 'letter', label: 'Letter', width: 12240, height: 15840 },
]

export function isArabicText(value) {
  return ARABIC_CHAR.test(String(value || ''))
}

// يقسّم النص المكتوب إلى بلوكات: عنوان (#)، نقطة (- أو •)، اقتباس (>)، أو فقرة عادية.
// كل سطر غير فارغ = فقرة، والسطر الفارغ يُهمل لأن المسافة بين الفقرات تأتي من التنسيق.
export function parseTextBlocks(text) {
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n')
  const blocks = []
  for (const raw of lines) {
    const line = raw.replace(/\s+$/, '')
    const trimmed = line.trim()
    if (!trimmed) continue
    const heading = trimmed.match(/^(#{1,3})\s+(.+)$/)
    if (heading) { blocks.push({ type: 'heading', level: heading[1].length, text: heading[2].trim() }); continue }
    const bullet = trimmed.match(/^[-*•–—]\s+(.+)$/)
    if (bullet) { blocks.push({ type: 'bullet', text: bullet[1].trim() }); continue }
    const quote = trimmed.match(/^>\s?(.+)$/)
    if (quote) { blocks.push({ type: 'quote', text: quote[1].trim() }); continue }
    blocks.push({ type: 'paragraph', text: trimmed })
  }
  return blocks
}

export function countWords(text) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean)
  return words.length
}

// ---- PDF ← نص: تجميع عناصر pdf.js في سطور مقروءة ----

// pdf.js يعيد عناصر نصية بمواضع (transform) واتجاه. نجمعها في سطور حسب الإحداثي y،
// ثم نرتّب سطور العربية من اليمين لليسار (x تنازلياً) وسطور اللاتينية من اليسار لليمين.
export function groupItemsIntoLines(items, tolerance = 3) {
  const list = (items || [])
    .filter(item => item && typeof item.str === 'string' && item.str.replace(INVISIBLE, '').trim() !== '')
    .map(item => ({
      str: item.str.replace(INVISIBLE, ''),
      x: Number(item.transform?.[4]) || 0,
      y: Number(item.transform?.[5]) || 0,
      width: Number(item.width) || 0,
      height: Math.abs(Number(item.transform?.[3])) || Number(item.height) || 0,
      dir: item.dir === 'rtl' ? 'rtl' : 'ltr',
    }))

  const lines = []
  for (const item of list) {
    let target = null
    for (const line of lines) {
      if (Math.abs(line.y - item.y) <= tolerance) { target = line; break }
    }
    if (!target) {
      target = { y: item.y, height: item.height, items: [] }
      lines.push(target)
    }
    target.items.push(item)
  }

  lines.sort((a, b) => b.y - a.y)
  return lines.map(line => {
    const arabicChars = line.items.reduce((sum, item) => sum + (item.str.match(new RegExp(ARABIC_CHAR, 'g')) || []).length, 0)
    const latinChars = line.items.reduce((sum, item) => sum + (item.str.match(/[A-Za-z]/g) || []).length, 0)
    const rtl = arabicChars > latinChars
    const ordered = orderLineItems(line.items, rtl)
    return { y: line.y, height: line.height, rtl, items: ordered }
  })
}

// ترتيب عناصر السطر حسب اتجاهه، ثم تصحيح موضع الترقيم: نقطة آخر السطر في مستند عربي
// تُرسم في أقصى اليسار، فيقرأها pdf.js كأول عنصر. نعيدها إلى نهاية السطر منطقياً.
export function orderLineItems(items, rtl) {
  const ordered = [...(items || [])].sort((a, b) => (rtl ? b.x - a.x : a.x - b.x))
  if (ordered.length > 1) {
    const first = ordered[0]
    const raw = String(first.str || '').replace(INVISIBLE, '').trim()
    const letters = raw.replace(/[^\p{L}\p{N}]/gu, '')
    const isBullet = /^[•●○▪·◦]/.test(raw)
    if (!letters && !isBullet) ordered.push(ordered.shift())
  }
  return ordered
}

// يدمج عناصر السطر في نص واحد مع مسافات منطقية: لا مسافة قبل ترقيم، ولا مسافة قبل تشكيل،
// ولا مسافة بعد قوس فتح.
export function assembleLineText(items) {
  const parts = []
  for (const item of items || []) {
    const text = String(item.str || '').replace(INVISIBLE, '')
    if (!text.trim()) continue
    const previous = parts.length ? parts[parts.length - 1] : ''
    const needsSpace = parts.length > 0
      && !ARABIC_MARKS.test(text)
      && !NO_SPACE_BEFORE.test(text)
      && !NO_SPACE_AFTER.test(previous)
      && !/\s$/.test(previous)
      && !/^\s/.test(text)
    parts.push(`${needsSpace ? ' ' : ''}${text.trim()}`)
  }
  return parts.join('').replace(/\s+/g, ' ').trim()
}

// يحوّل سطور صفحة واحدة إلى نص، مع سطر فارغ حين تكون المسافة الرأسية كبيرة (فاصل فقرات).
export function linesToText(lines) {
  if (!lines || !lines.length) return ''
  const heights = lines.map(line => line.height).filter(value => value > 0)
  const average = heights.length ? heights.reduce((sum, value) => sum + value, 0) / heights.length : 12
  const gapLimit = average * 1.75
  const out = []
  lines.forEach((line, index) => {
    const text = assembleLineText(line.items)
    if (!text) return
    if (index > 0) {
      const previous = lines[index - 1]
      const gap = previous.y - line.y
      if (gap > gapLimit) out.push('')
    }
    out.push(cleanExtractedLine(text))
  })
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

// تنظيف سطر مستخرج: نقطة قائمة تصبح «- » ليتعرف عليها محرر Word، وتُحذف العلامات الشاردة.
export function cleanExtractedLine(line) {
  return String(line || '')
    .replace(/^[•●○▪·◦]\s*/, '- ')
    .replace(/^(- )?\s*[\u064B-\u0652\u0670\u0640]+\s*/, '$1')
    .replace(/\s+([.,:;!?،؛])/g, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
}

export function joinPdfPages(pages) {
  return (pages || [])
    .map(page => String(page.text || '').trim())
    .filter(Boolean)
    .join('\n\n')
}

export function textStats(text) {
  const value = String(text || '')
  return {
    characters: value.length,
    words: countWords(value),
    lines: value ? value.split('\n').filter(line => line.trim()).length : 0,
  }
}

// ---- Word ← PDF: بناء مستند طباعة HTML ثم حفظه PDF من محرك المتصفح ----

const PRINT_BASE_CSS = `
  @page { size: %PAGE%; margin: 18mm 16mm; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 0; direction: rtl; text-align: right; color: #111;
         font-family: %FONT%; font-size: %SIZE%pt; line-height: 1.9; background: #fff; }
  p { margin: 0 0 0.75em; }
  h1, h2, h3, h4 { margin: 0 0 0.6em; line-height: 1.5; font-weight: 700; }
  h1 { font-size: 1.55em; } h2 { font-size: 1.3em; } h3 { font-size: 1.12em; }
  ul, ol { margin: 0 0 0.75em; padding-inline-start: 1.4em; }
  li { margin-bottom: 0.3em; }
  blockquote { margin: 0 0 0.75em; padding: 0.4em 0.9em; border-inline-start: 3px solid #b9c6b2; color: #333; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 0.9em; font-size: 0.95em; }
  th, td { border: 1px solid #9aa39a; padding: 6px 8px; text-align: right; vertical-align: top; }
  th { background: #f0f3ee; }
  img { max-width: 100%; height: auto; }
  a { color: #1a5f2a; text-decoration: underline; }
  .doc-title { text-align: center; margin-bottom: 0.8em; }
`

export function buildPrintableHtml(html, options = {}) {
  const pageSize = options.pageSize === 'letter' ? 'Letter' : 'A4'
  const fontFamily = String(options.font || 'Cairo').replace(/["'<>;{}]/g, '') || 'Cairo'
  const size = Number(options.fontSize) || 14
  const css = PRINT_BASE_CSS
    .replace('%PAGE%', pageSize)
    .replace('%FONT%', `'${fontFamily}', 'Segoe UI', Tahoma, Arial, sans-serif`)
    .replace('%SIZE%', String(size))
  const title = escapeHtml(options.title || 'مستند VESTRA')
  return `<!doctype html>
<html dir="rtl" lang="ar">
<head>
<meta charset="utf-8" />
<title>${title}</title>
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700&family=Amiri:wght@400;700&display=swap" rel="stylesheet" />
<style>${css}</style>
</head>
<body>${sanitizeHtml(html)}</body>
</html>`
}

export function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

// تنظيف مخرجات mammoth قبل حقنها في الصفحة: لا سكربتات، لا أحداث inline، لا روابط javascript.
export function sanitizeHtml(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/iframe>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/\son[a-z]+\s*=\s*"[^"]*"/gi, '')
    .replace(/\son[a-z]+\s*=\s*'[^']*'/gi, '')
    .replace(/\son[a-z]+\s*=\s*[^\s>]+/gi, '')
    .replace(/(href|src)\s*=\s*("|')\s*javascript:[^"']*("|')/gi, '$1="#"')
}

// ---- التحميلات المؤجلة: المكتبات الثقيلة تُحمّل عند استخدام الأداة فقط ----

async function loadDocx() {
  const module = await import('docx')
  return module.default && module.default.Document ? module.default : module
}

export async function buildDocxBlob({ text, title = '', font = 'Arial', fontSize = 14, lineSpacing = 360, pageSize = 'a4', pageNumbers = true } = {}) {
  const blocks = parseTextBlocks(text)
  if (!blocks.length) throw new Error('اكتب النص أولاً ثم أنشئ ملف Word.')
  const docx = await loadDocx()
  const { Document, Packer, Paragraph, TextRun, AlignmentType, HeadingLevel, Footer, PageNumber } = docx
  const page = DOCX_PAGE_SIZES.find(item => item.id === pageSize) || DOCX_PAGE_SIZES[0]
  const halfPoints = Math.max(16, Math.min(48, Math.round(Number(fontSize) || 14) * 2))
  const runOptions = { font, size: halfPoints, rightToLeft: true, language: { value: 'ar-EG' } }

  const children = []
  if (title.trim()) {
    children.push(new Paragraph({
      bidirectional: true,
      alignment: AlignmentType.CENTER,
      spacing: { after: 260 },
      children: [new TextRun({ ...runOptions, text: title.trim(), bold: true, size: halfPoints + 8 })],
    }))
  }

  for (const block of blocks) {
    if (block.type === 'heading') {
      const level = block.level === 1 ? HeadingLevel.HEADING_1 : block.level === 2 ? HeadingLevel.HEADING_2 : HeadingLevel.HEADING_3
      children.push(new Paragraph({
        heading: level,
        bidirectional: true,
        alignment: AlignmentType.RIGHT,
        spacing: { before: 200, after: 120, line: lineSpacing },
        children: [new TextRun({ ...runOptions, text: block.text, bold: true })],
      }))
      continue
    }
    if (block.type === 'bullet') {
      children.push(new Paragraph({
        bullet: { level: 0 },
        bidirectional: true,
        alignment: AlignmentType.RIGHT,
        spacing: { after: 80, line: lineSpacing },
        children: [new TextRun({ ...runOptions, text: block.text })],
      }))
      continue
    }
    if (block.type === 'quote') {
      children.push(new Paragraph({
        bidirectional: true,
        alignment: AlignmentType.RIGHT,
        indent: { start: 480, end: 240 },
        spacing: { after: 140, line: lineSpacing },
        children: [new TextRun({ ...runOptions, text: block.text, italics: true, color: '3F4A3C' })],
      }))
      continue
    }
    children.push(new Paragraph({
      bidirectional: true,
      alignment: AlignmentType.JUSTIFIED,
      spacing: { after: 160, line: lineSpacing },
      children: [new TextRun({ ...runOptions, text: block.text })],
    }))
  }

  const section = {
    properties: {
      page: {
        size: { width: page.width, height: page.height },
        margin: { top: 1134, right: 1134, bottom: 1134, left: 1134 },
      },
    },
    children,
  }

  if (pageNumbers) {
    section.footers = {
      default: new Footer({
        children: [new Paragraph({
          alignment: AlignmentType.CENTER,
          bidirectional: true,
          children: [new TextRun({ font, size: 18, rightToLeft: true, children: ['صفحة ', PageNumber.CURRENT, ' من ', PageNumber.TOTAL_PAGES] })],
        })],
      }),
    }
  }

  const document = new Document({
    creator: 'VESTRA ART LAB',
    title: title.trim() || 'مستند VESTRA',
    description: 'أُنشئ داخل المتصفح في صندوق أدوات الملفات — VESTRA ART LAB',
    styles: {
      default: {
        document: {
          run: { font, size: halfPoints, rightToLeft: true, language: { value: 'ar-EG' } },
          paragraph: { bidirectional: true, alignment: AlignmentType.RIGHT, spacing: { line: lineSpacing } },
        },
      },
    },
    sections: [section],
  })

  const blob = await Packer.toBlob(document)
  return { blob, blocks: blocks.length, words: countWords(text), paragraphs: children.length }
}

export async function docxToHtml(file, { styleMap } = {}) {
  const module = await import('mammoth')
  const mammoth = module.default && module.default.convertToHtml ? module.default : module
  const arrayBuffer = await file.arrayBuffer()
  const options = {
    styleMap: styleMap || [
      "p[style-name='Title'] => h1.doc-title:fresh",
      "p[style-name='Heading 1'] => h1:fresh",
      "p[style-name='Heading 2'] => h2:fresh",
      "p[style-name='Heading 3'] => h3:fresh",
    ],
  }
  let result
  try {
    result = await mammoth.convertToHtml({ arrayBuffer }, options)
  } catch (error) {
    throw new Error('تعذر قراءة ملف Word. تأكد أنه .docx (وليس .doc قديماً) وأنه غير محمي بكلمة مرور.')
  }
  const html = sanitizeHtml(result.value || '')
  if (!html.trim()) throw new Error('الملف لا يحتوي نصاً قابلاً للقراءة.')
  return { html, messages: (result.messages || []).map(item => item.message).slice(0, 5) }
}

// حفظ PDF من محرك المتصفح: نضع المستند في إطار مخفي ونفتح نافذة الطباعة،
// فيختار الطالب «Save as PDF». الناتج نص حقيقي (قابل للتحديد والبحث) وليس صورة.
let printFrame = null

export async function printHtmlDocument(html) {
  if (typeof document === 'undefined') throw new Error('الطباعة تعمل داخل المتصفح فقط.')
  if (printFrame && printFrame.parentNode) printFrame.parentNode.removeChild(printFrame)
  const frame = document.createElement('iframe')
  frame.setAttribute('title', 'طباعة المستند')
  frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:794px;height:1123px;border:0;opacity:0;pointer-events:none;'
  printFrame = frame

  await new Promise((resolve, reject) => {
    let settled = false
    const done = (error) => { if (settled) return; settled = true; error ? reject(error) : resolve() }
    frame.onload = async () => {
      try {
        const doc = frame.contentDocument
        const win = frame.contentWindow
        if (!doc || !win) throw new Error('تعذر تجهيز نسخة الطباعة في هذا المتصفح.')
        // ننتظر تحميل الخط حتى يخرج PDF بنفس شكل المعاينة، وبحد أقصى ثانيتين.
        const fontsReady = doc.fonts && doc.fonts.ready ? doc.fonts.ready.catch(() => null) : Promise.resolve(null)
        await Promise.race([fontsReady, new Promise(resolve => setTimeout(resolve, 2000))])
        await new Promise(resolve => setTimeout(resolve, 120))
        win.focus()
        win.print()
        done()
      } catch (error) { done(error) }
    }
    frame.onerror = () => done(new Error('تعذر تجهيز نسخة الطباعة.'))
    frame.srcdoc = html
    setTimeout(() => done(), 4000)
  })
  return true
}

// ---- PDF ← نص ----
// يقرأ طبقة النص من صفحات PDF عبر pdf.js ويعيدها نصاً عادياً قابلاً للنسخ والتعديل.
export async function extractPdfText(file, { pages = null, onProgress } = {}) {
  const { getPdfjs } = await import('./pdfRender.js')
  const pdfjs = await getPdfjs()
  const data = new Uint8Array(await file.arrayBuffer())
  let loadingTask
  try {
    loadingTask = pdfjs.getDocument({ data })
    const pdf = await loadingTask.promise
    const total = pdf.numPages
    const wanted = Array.isArray(pages) && pages.length
      ? pages.filter(page => page >= 1 && page <= total)
      : Array.from({ length: total }, (_, index) => index + 1)
    const collected = []
    for (let index = 0; index < wanted.length; index += 1) {
      const pageNumber = wanted[index]
      const page = await pdf.getPage(pageNumber)
      const content = await page.getTextContent()
      const lines = groupItemsIntoLines(content.items)
      collected.push({ page: pageNumber, text: linesToText(lines), items: content.items.length })
      onProgress?.(index + 1, wanted.length)
    }
    const text = joinPdfPages(collected)
    return {
      pages: collected,
      text,
      total,
      used: wanted,
      stats: textStats(text),
      scanned: text.replace(/\s/g, '').length < 20,
    }
  } catch (error) {
    if (error && /password/i.test(String(error.message || ''))) {
      throw new Error('الملف محمي بكلمة مرور. افتحه وأزل الحماية أولاً ثم أعد المحاولة.')
    }
    throw new Error('تعذر قراءة نص هذا الملف. تأكد أنه PDF سليم، وليس ملفاً تالفاً.')
  } finally {
    try { await loadingTask?.destroy() } catch (error) { /* تنظيف صامت */ }
  }
}
