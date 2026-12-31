// عمليات PDF في المتصفح عبر pdf-lib: دمج، استخراج صفحات، ضغط، وصور ← PDF.
import { PDFDocument } from 'pdf-lib'
import { fitImageOnPage, PAGE_SIZES } from './fileUtils.js'
import { renderImageBlob } from './imageTools.js'

export async function loadPdf(file) {
  const bytes = await file.arrayBuffer()
  try {
    return await PDFDocument.load(bytes, { ignoreEncryption: false })
  } catch (error) {
    throw new Error('تعذر قراءة الملف. تأكد أنه PDF سليم وغير محمي بكلمة مرور.')
  }
}

export async function readPdfInfo(file) {
  const document = await loadPdf(file)
  return { pageCount: document.getPageCount(), size: file.size }
}

export async function mergePdfs(files) {
  if (!files || files.length < 2) throw new Error('اختر ملفي PDF على الأقل للدمج.')
  const merged = await PDFDocument.create()
  for (const file of files) {
    const source = await loadPdf(file)
    const pages = await merged.copyPages(source, source.getPageIndices())
    pages.forEach(page => merged.addPage(page))
  }
  merged.setProducer('VESTRA ART LAB')
  const bytes = await merged.save()
  return { blob: new Blob([bytes], { type: 'application/pdf' }), pageCount: merged.getPageCount() }
}

export async function extractPdfPages(file, pages) {
  const source = await loadPdf(file)
  const total = source.getPageCount()
  const chosen = (pages || []).filter(page => page >= 1 && page <= total)
  if (!chosen.length) throw new Error('لا توجد صفحات صالحة للاستخراج داخل هذا الملف.')
  const output = await PDFDocument.create()
  const copied = await output.copyPages(source, chosen.map(page => page - 1))
  copied.forEach(page => output.addPage(page))
  output.setProducer('VESTRA ART LAB')
  const bytes = await output.save()
  return { blob: new Blob([bytes], { type: 'application/pdf' }), pages: chosen, total }
}

export async function splitPdfPages(file, pages) {
  const source = await loadPdf(file)
  const total = source.getPageCount()
  const chosen = (pages || []).filter(page => page >= 1 && page <= total)
  if (!chosen.length) throw new Error('لا توجد صفحات صالحة للتقسيم داخل هذا الملف.')
  const outputs = []
  for (const page of chosen) {
    const single = await PDFDocument.create()
    const [copied] = await single.copyPages(source, [page - 1])
    single.addPage(copied)
    single.setProducer('VESTRA ART LAB')
    const bytes = await single.save()
    outputs.push({ page, blob: new Blob([bytes], { type: 'application/pdf' }) })
  }
  return { outputs, total }
}

// إعادة بناء الملف: يحذف البيانات الوصفية ويعيد ترتيب الكائنات.
// لا يعيد ترميز الصور، فالتوفير محدود ويُعرض للطالب بالرقم الفعلي.
export async function rebuildPdf(file) {
  const source = await loadPdf(file)
  source.setTitle('')
  source.setAuthor('')
  source.setSubject('')
  source.setKeywords([])
  source.setProducer('VESTRA ART LAB')
  source.setCreator('VESTRA ART LAB')
  const bytes = await source.save({ useObjectStreams: true })
  return {
    blob: new Blob([bytes], { type: 'application/pdf' }),
    before: file.size,
    after: bytes.byteLength,
    pageCount: source.getPageCount(),
  }
}

// يحوّل كل صورة إلى JPEG أولاً حتى تدعم WebP وGIF وغيرها، ثم يبني صفحات PDF.
export async function imagesToPdf(items, { pageSizeId = 'a4', margin = 24, quality = 0.92 } = {}) {
  const list = (items || []).filter(item => item && item.image)
  if (!list.length) throw new Error('أضف صورة واحدة على الأقل أولاً.')
  const size = PAGE_SIZES.find(entry => entry.id === pageSizeId) || PAGE_SIZES[0]
  const document = await PDFDocument.create()
  for (const item of list) {
    const rendered = await renderImageBlob({ image: item.image, mime: 'image/jpeg', quality })
    const bytes = new Uint8Array(await rendered.blob.arrayBuffer())
    const embedded = await document.embedJpg(bytes)
    const pageWidth = size.id === 'image' ? rendered.width : size.width
    const pageHeight = size.id === 'image' ? rendered.height : size.height
    const page = document.addPage([pageWidth, pageHeight])
    const box = fitImageOnPage({
      imageWidth: rendered.width,
      imageHeight: rendered.height,
      pageWidth,
      pageHeight,
      margin: size.id === 'image' ? 0 : margin,
    })
    page.drawImage(embedded, box)
  }
  document.setProducer('VESTRA ART LAB')
  const bytes = await document.save()
  return { blob: new Blob([bytes], { type: 'application/pdf' }), pageCount: document.getPageCount() }
}
