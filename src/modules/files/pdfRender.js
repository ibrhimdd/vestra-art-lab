// تحويل صفحات PDF إلى صور عبر pdf.js — يُحمّل عند الحاجة فقط حتى لا يثقل التطبيق.
let pdfjsPromise = null

export async function getPdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      const [pdfjs, worker] = await Promise.all([
        import('pdfjs-dist'),
        import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
      ])
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default
      return pdfjs
    })()
  }
  return pdfjsPromise
}

export async function renderPdfToImages(file, { pages = null, scale = 2, onProgress } = {}) {
  const pdfjs = await getPdfjs()
  const data = new Uint8Array(await file.arrayBuffer())
  const loadingTask = pdfjs.getDocument({ data })
  const pdf = await loadingTask.promise
  const total = pdf.numPages
  const wanted = Array.isArray(pages) && pages.length ? pages.filter(page => page >= 1 && page <= total) : Array.from({ length: total }, (_, index) => index + 1)
  const results = []
  for (let index = 0; index < wanted.length; index += 1) {
    const pageNumber = wanted[index]
    const page = await pdf.getPage(pageNumber)
    const viewport = page.getViewport({ scale })
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(viewport.width))
    canvas.height = Math.max(1, Math.round(viewport.height))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('تعذر تهيئة مساحة معالجة الصور في هذا المتصفح.')
    await page.render({ canvasContext: context, viewport, canvas }).promise
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
    if (blob) results.push({ page: pageNumber, blob, width: canvas.width, height: canvas.height })
    onProgress?.(index + 1, wanted.length)
  }
  try { await loadingTask.destroy() } catch (error) { console.warn('PDF cleanup skipped:', error) }
  return { images: results, total }
}
