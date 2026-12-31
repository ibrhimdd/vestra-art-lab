import { useEffect, useRef, useState } from 'react'
import {
  ArrowDown, ArrowUp, Download, FileDown, FileImage, FileText, Images, LoaderCircle,
  Merge, Scissors, Trash2, Upload,
} from 'lucide-react'
import { PAGE_SIZES, formatBytes, formatPageList, parsePageRanges, sanitizeBaseName } from '../modules/files/fileUtils'
import { downloadBlob, downloadBlobs } from '../modules/files/imageTools'
import { extractPdfPages, imagesToPdf, mergePdfs, readPdfInfo, rebuildPdf, splitPdfPages } from '../modules/files/pdfTools'

const MODES = [
  { id: 'merge', title: 'دمج', icon: Merge },
  { id: 'extract', title: 'استخراج صفحات', icon: Scissors },
  { id: 'compress', title: 'ضغط', icon: FileDown },
  { id: 'fromImages', title: 'صور ← PDF', icon: Images },
  { id: 'toImages', title: 'PDF ← صور', icon: FileImage },
]

const SCALES = [
  { value: 1, label: 'دقة عادية' },
  { value: 1.5, label: 'دقة متوسطة' },
  { value: 2, label: 'دقة عالية' },
  { value: 3, label: 'دقة طباعة' },
]

export default function PdfWorkshop({ images, onNotice }) {
  const inputRef = useRef(null)
  const [files, setFiles] = useState([])
  const [mode, setMode] = useState('merge')
  const [target, setTarget] = useState('')
  const [range, setRange] = useState('')
  const [perPage, setPerPage] = useState(false)
  const [pageSize, setPageSize] = useState('a4')
  const [margin, setMargin] = useState(24)
  const [scale, setScale] = useState(2)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState('')
  const [result, setResult] = useState(null)
  const [rendered, setRendered] = useState([])
  const [dragging, setDragging] = useState(false)

  const pdfFiles = files
  const activeFile = pdfFiles.find(item => item.id === target) || pdfFiles[0] || null

  useEffect(() => {
    if (pdfFiles.length && !pdfFiles.some(item => item.id === target)) setTarget(pdfFiles[0].id)
    if (!pdfFiles.length && target) setTarget('')
  }, [pdfFiles, target])

  useEffect(() => () => { rendered.forEach(item => URL.revokeObjectURL(item.url)) }, [rendered])

  const addFiles = async (fileList) => {
    const picked = Array.from(fileList || []).filter(file => file.type === 'application/pdf' || /\.pdf$/i.test(file.name))
    if (!picked.length) { onNotice?.('اختر ملفات PDF فقط.'); return }
    const added = []
    for (const file of picked.slice(0, 20)) {
      const item = { id: `pdf-${Date.now()}-${added.length}`, file, name: file.name, size: file.size, pages: 0, error: '' }
      try {
        const info = await readPdfInfo(file)
        item.pages = info.pageCount
      } catch (error) {
        item.error = error.message || 'ملف غير مقروء'
      }
      added.push(item)
    }
    setFiles(current => [...current, ...added])
    setResult(null)
  }

  const move = (id, direction) => {
    setFiles(current => {
      const index = current.findIndex(item => item.id === id)
      const next = index + direction
      if (index < 0 || next < 0 || next >= current.length) return current
      const copy = [...current]
      const [item] = copy.splice(index, 1)
      copy.splice(next, 0, item)
      return copy
    })
  }

  const parseRange = () => {
    if (!activeFile) return null
    const parsed = parsePageRanges(range, activeFile.pages)
    if (parsed.invalid.length) onNotice?.(`تم تجاهل نطاقات غير صالحة: ${parsed.invalid.join('، ')}.`)
    if (parsed.empty || !parsed.pages.length) {
      onNotice?.('اكتب أرقام الصفحات، مثال: 1-3, 5')
      return null
    }
    return parsed.pages
  }

  const runMerge = async () => {
    if (pdfFiles.length < 2) { onNotice?.('أضف ملفي PDF على الأقل للدمج.'); return }
    if (pdfFiles.some(item => item.error)) { onNotice?.('أزل الملفات غير المقروءة قبل الدمج.'); return }
    setBusy(true); setResult(null)
    try {
      const output = await mergePdfs(pdfFiles.map(item => item.file))
      const name = `vestra-merged-${output.pageCount}p.pdf`
      downloadBlob(output.blob, name)
      setResult({ title: 'تم الدمج', lines: [`${pdfFiles.length} ملفات ← ${output.pageCount} صفحة`, `الحجم: ${formatBytes(output.blob.size)}`], blob: output.blob, name })
      onNotice?.('تم دمج الملفات وتنزيل الناتج.')
    } catch (error) { onNotice?.(error.message || 'تعذر دمج الملفات.') }
    finally { setBusy(false) }
  }

  const runExtract = async () => {
    if (!activeFile) { onNotice?.('أضف ملف PDF أولاً.'); return }
    const pages = parseRange()
    if (!pages) return
    setBusy(true); setResult(null)
    try {
      if (perPage) {
        const output = await splitPdfPages(activeFile.file, pages)
        const base = sanitizeBaseName(activeFile.name)
        downloadBlobs(output.outputs.map(item => ({ blob: item.blob, name: `${base}-صفحة-${item.page}.pdf` })))
        setResult({ title: 'تم التقسيم', lines: [`${output.outputs.length} ملف، كل ملف صفحة واحدة`, 'ينزل كل ملف على حدة؛ اسمح للمتصفح بتنزيل أكثر من ملف.'] })
        onNotice?.(`تم تجهيز ${output.outputs.length} ملفات PDF.`)
      } else {
        const output = await extractPdfPages(activeFile.file, pages)
        const name = `${sanitizeBaseName(activeFile.name)}-صفحات-${formatPageList(output.pages).replace(/[,\s]/g, '-')}.pdf`
        downloadBlob(output.blob, name)
        setResult({ title: 'تم استخراج الصفحات', lines: [`الصفحات: ${formatPageList(output.pages)}`, `الحجم: ${formatBytes(output.blob.size)}`], blob: output.blob, name })
        onNotice?.('تم استخراج الصفحات المطلوبة.')
      }
    } catch (error) { onNotice?.(error.message || 'تعذر استخراج الصفحات.') }
    finally { setBusy(false) }
  }

  const runCompress = async () => {
    if (!activeFile) { onNotice?.('أضف ملف PDF أولاً.'); return }
    setBusy(true); setResult(null)
    try {
      const output = await rebuildPdf(activeFile.file)
      const name = `${sanitizeBaseName(activeFile.name)}-مضغوط.pdf`
      downloadBlob(output.blob, name)
      const saved = output.before - output.after
      setResult({
        title: 'تمت إعادة بناء الملف',
        lines: [
          `${formatBytes(output.before)} ← ${formatBytes(output.after)}`,
          saved > 0 ? `وفّر ${formatBytes(saved)}` : 'الحجم لم ينقص: الملف أصلاً مضغوط، أو صفحاته صور مدمجة.',
          'الضغط هنا يحذف البيانات الوصفية ويعيد بناء الملف، ولا يعيد ترميز الصور المدمجة.',
        ],
        blob: output.blob, name,
      })
      onNotice?.('تم تجهيز نسخة مضغوطة من الملف.')
    } catch (error) { onNotice?.(error.message || 'تعذر ضغط الملف.') }
    finally { setBusy(false) }
  }

  const runImagesToPdf = async () => {
    if (!images.length) { onNotice?.('أضف الصور من تبويب «الصور» أولاً.'); return }
    setBusy(true); setResult(null)
    try {
      const output = await imagesToPdf(images, { pageSizeId: pageSize, margin })
      const name = `vestra-images-${output.pageCount}p.pdf`
      downloadBlob(output.blob, name)
      setResult({ title: 'تم بناء ملف PDF', lines: [`${images.length} صورة ← ${output.pageCount} صفحة`, `الحجم: ${formatBytes(output.blob.size)}`], blob: output.blob, name })
      onNotice?.('تم تحويل الصور إلى ملف PDF.')
    } catch (error) { onNotice?.(error.message || 'تعذر بناء ملف PDF من الصور.') }
    finally { setBusy(false) }
  }

  const runToImages = async () => {
    if (!activeFile) { onNotice?.('أضف ملف PDF أولاً.'); return }
    let pages = null
    if (range.trim()) {
      const parsed = parsePageRanges(range, activeFile.pages)
      if (!parsed.pages.length) { onNotice?.('اكتب أرقام صفحات صالحة، أو اتركها فارغة لكل الصفحات.'); return }
      pages = parsed.pages
    }
    setBusy(true); setResult(null); setProgress('')
    try {
      const { renderPdfToImages } = await import('../modules/files/pdfRender.js')
      const output = await renderPdfToImages(activeFile.file, { pages, scale, onProgress: (done, total) => setProgress(`صفحة ${done} من ${total}`) })
      setRendered(current => {
        current.forEach(item => URL.revokeObjectURL(item.url))
        return output.images.map(item => ({ ...item, url: URL.createObjectURL(item.blob) }))
      })
      setResult({ title: 'تم تحويل الصفحات إلى صور', lines: [`${output.images.length} صورة PNG من ${output.total} صفحة`] })
      onNotice?.(`تم تحويل ${output.images.length} صفحة إلى صور.`)
    } catch (error) { onNotice?.(error.message || 'تعذر تحويل صفحات PDF إلى صور.') }
    finally { setBusy(false); setProgress('') }
  }

  const downloadRendered = (item) => {
    downloadBlob(item.blob, `${sanitizeBaseName(activeFile?.name || 'pdf')}-صفحة-${item.page}.png`)
  }

  return <div className="ft-pdf">
    <div
      className={dragging ? 'ft-drop is-over' : 'ft-drop'}
      onDragOver={event => { event.preventDefault(); setDragging(true) }}
      onDragLeave={() => setDragging(false)}
      onDrop={event => { event.preventDefault(); setDragging(false); addFiles(event.dataTransfer.files) }}
    >
      <FileText size={22} />
      <strong>اسحب ملفات PDF هنا أو اخترها</strong>
      <span>يمكن اختيار أكثر من ملف للدمج، أو ملف واحد للباقي</span>
      <button type="button" className="ft-btn ft-btn-primary" onClick={() => inputRef.current?.click()}><Upload size={15} /> اختر ملفات PDF</button>
      <input ref={inputRef} type="file" accept="application/pdf,.pdf" multiple hidden onChange={event => { addFiles(event.target.files); event.target.value = '' }} />
    </div>

    <>
      <div className="ft-modes">{MODES.map(item => { const Icon = item.icon; return <button key={item.id} type="button" className={mode === item.id ? 'ft-mode is-active' : 'ft-mode'} onClick={() => { setMode(item.id); setResult(null) }}><Icon size={15} /> {item.title}</button> })}</div>

      {pdfFiles.length > 0 && <div className="ft-panel">
        <div className="ft-panel-head"><FileText size={16} /><strong>الملفات</strong><small>{pdfFiles.length}</small></div>
        <div className="ft-file-list">
          {pdfFiles.map((item, index) => <div key={item.id} className={activeFile?.id === item.id ? 'ft-file is-active' : 'ft-file'}>
            <button type="button" className="ft-file-main" onClick={() => setTarget(item.id)}>
              <FileText size={15} />
              <span>{item.name}</span>
              <small>{item.error ? item.error : `${item.pages} صفحة · ${formatBytes(item.size)}`}</small>
            </button>
            <div className="ft-file-actions">
              <button type="button" onClick={() => move(item.id, -1)} disabled={index === 0} aria-label="تحريك لأعلى"><ArrowUp size={13} /></button>
              <button type="button" onClick={() => move(item.id, 1)} disabled={index === pdfFiles.length - 1} aria-label="تحريك لأسفل"><ArrowDown size={13} /></button>
              <button type="button" onClick={() => setFiles(current => current.filter(entry => entry.id !== item.id))} aria-label="إزالة الملف"><Trash2 size={13} /></button>
            </div>
          </div>)}
        </div>
        <p className="ft-muted">الملف المحدد هو المستخدم في الاستخراج والضغط وتحويل الصور. للدمج تُستخدم كل الملفات بالترتيب الظاهر.</p>
      </div>}

      <div className="ft-panel">
        {mode === 'merge' && <>
          <div className="ft-panel-head"><Merge size={16} /><strong>دمج الملفات</strong></div>
          <p className="ft-muted">سيتم دمج {pdfFiles.length} ملفاً بالترتيب أعلاه في ملف واحد.</p>
          <button type="button" className="ft-btn ft-btn-primary" onClick={runMerge} disabled={busy || pdfFiles.length < 2}>{busy ? <LoaderCircle size={15} className="spin" /> : <Merge size={15} />} ادمج ونزّل</button>
        </>}

        {mode === 'extract' && <>
          <div className="ft-panel-head"><Scissors size={16} /><strong>استخراج صفحات</strong></div>
          <label className="ft-field">الصفحات المطلوبة
            <input value={range} onChange={event => setRange(event.target.value)} placeholder={`مثال: 1-3, 5 — الملف به ${activeFile?.pages || 0} صفحة`} />
          </label>
          <div className="ft-inline-actions">
            <button type="button" className="ft-chip" onClick={() => setRange(activeFile ? `1-${activeFile.pages}` : '')}>كل الصفحات</button>
            <button type="button" className={perPage ? 'ft-toggle is-on' : 'ft-toggle'} onClick={() => setPerPage(value => !value)}>{perPage ? 'ملف لكل صفحة' : 'ملف واحد'}</button>
          </div>
          <button type="button" className="ft-btn ft-btn-primary" onClick={runExtract} disabled={busy || !activeFile}>{busy ? <LoaderCircle size={15} className="spin" /> : <Scissors size={15} />} استخرج ونزّل</button>
        </>}

        {mode === 'compress' && <>
          <div className="ft-panel-head"><FileDown size={16} /><strong>ضغط ملف PDF</strong></div>
          <p className="ft-muted">إعادة بناء الملف وحذف البيانات الوصفية. الصور المدمجة لا يعاد ترميزها، فالتوفير يختلف من ملف لآخر ويُعرض لك بالرقم الفعلي بعد المعالجة.</p>
          <button type="button" className="ft-btn ft-btn-primary" onClick={runCompress} disabled={busy || !activeFile}>{busy ? <LoaderCircle size={15} className="spin" /> : <FileDown size={15} />} اضغط ونزّل</button>
        </>}

        {mode === 'fromImages' && <>
          <div className="ft-panel-head"><Images size={16} /><strong>صور ← PDF</strong></div>
          <p className="ft-muted">{images.length ? `${images.length} صورة جاهزة من تبويب «الصور»، بالترتيب نفسه.` : 'أضف الصور أولاً من تبويب «الصور»، ثم ارجع هنا.'}</p>
          <div className="ft-grid-2">
            <label className="ft-field">مقاس الصفحة<select value={pageSize} onChange={event => setPageSize(event.target.value)}>{PAGE_SIZES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
            <label className="ft-field">الهامش: {margin} pt<input type="range" min="0" max="72" value={margin} onChange={event => setMargin(Number(event.target.value))} disabled={pageSize === 'image'} /></label>
          </div>
          <button type="button" className="ft-btn ft-btn-primary" onClick={runImagesToPdf} disabled={busy || !images.length}>{busy ? <LoaderCircle size={15} className="spin" /> : <Images size={15} />} ابنِ ملف PDF</button>
        </>}

        {mode === 'toImages' && <>
          <div className="ft-panel-head"><FileImage size={16} /><strong>PDF ← صور</strong></div>
          <div className="ft-grid-2">
            <label className="ft-field">الصفحات (اتركها فارغة للكل)<input value={range} onChange={event => setRange(event.target.value)} placeholder={`1-${activeFile?.pages || 1}`} /></label>
            <label className="ft-field">الدقة<select value={scale} onChange={event => setScale(Number(event.target.value))}>{SCALES.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
          </div>
          <button type="button" className="ft-btn ft-btn-primary" onClick={runToImages} disabled={busy || !activeFile}>{busy ? <LoaderCircle size={15} className="spin" /> : <FileImage size={15} />} حوّل إلى صور</button>
          {progress && <p className="ft-muted">{progress}</p>}
        </>}

        {result && <div className="ft-result">
          <strong>{result.title}</strong>
          {result.lines.map(line => <span key={line}>{line}</span>)}
          {result.blob && <button type="button" className="ft-btn" onClick={() => downloadBlob(result.blob, result.name)}><Download size={14} /> تنزيل الملف مرة أخرى</button>}
        </div>}
      </div>

      {rendered.length > 0 && <div className="ft-panel">
        <div className="ft-panel-head"><FileImage size={16} /><strong>الصور الناتجة</strong><small>{rendered.length}</small></div>
        <div className="ft-rendered">{rendered.map(item => <div key={item.page}><img src={item.url} alt={`صفحة ${item.page}`} /><button type="button" className="ft-btn" onClick={() => downloadRendered(item)}><Download size={13} /> صفحة {item.page}</button></div>)}</div>
        <button type="button" className="ft-btn" onClick={() => downloadBlobs(rendered.map(item => ({ blob: item.blob, name: `${sanitizeBaseName(activeFile?.name || 'pdf')}-صفحة-${item.page}.png` })))}><Download size={14} /> نزّل كل الصور</button>
      </div>}
    </>}
  </div>
}
