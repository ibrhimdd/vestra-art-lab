import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeftRight, Copy, Download, FileText, FileType2, LoaderCircle, Printer,
  ShieldCheck, TextCursorInput, Trash2, Upload, Wand2,
} from 'lucide-react'
import {
  DOCX_FONTS, DOCX_PAGE_SIZES, DOCX_SIZES, DOCX_SPACING,
  buildDocxBlob, buildPrintableHtml, docxToHtml, extractPdfText, printHtmlDocument, textStats,
} from '../modules/files/wordTools'
import { formatBytes, parsePageRanges, sanitizeBaseName } from '../modules/files/fileUtils'
import { downloadBlob } from '../modules/files/imageTools'

const MODES = [
  { id: 'toWord', title: 'نص ← Word', icon: TextCursorInput },
  { id: 'wordToPdf', title: 'Word ← PDF', icon: Printer },
  { id: 'pdfToText', title: 'PDF ← نص', icon: FileType2 },
]

const SAMPLE = `# عنوان المستند
اكتب أو الصق نصك هنا. كل سطر يصبح فقرة، والسطر الفارغ يُهمل.
- سطر يبدأ بشرطة يصبح عنصر قائمة
> سطر يبدأ بـ > يصبح اقتباساً`

export default function WordWorkshop({ onNotice }) {
  const [mode, setMode] = useState('toWord')
  // النص القادم من أداة PDF ← نص يبقى محفوظاً هنا حتى يُعرض في محرر «نص ← Word».
  const [handoff, setHandoff] = useState({ text: '', stamp: 0 })

  return <div className="ft-word">
    <div className="ft-modes">{MODES.map(item => {
      const Icon = item.icon
      return <button key={item.id} type="button" className={mode === item.id ? 'ft-mode is-active' : 'ft-mode'} onClick={() => setMode(item.id)}><Icon size={15} /> {item.title}</button>
    })}</div>

    {mode === 'toWord' && <TextToWord onNotice={onNotice} handoff={handoff} />}
    {mode === 'wordToPdf' && <WordToPdf onNotice={onNotice} />}
    {mode === 'pdfToText' && <PdfToText onNotice={onNotice} onSendToWord={text => {
      setHandoff({ text, stamp: Date.now() })
      setMode('toWord')
    }} />}
  </div>
}

function TextToWord({ onNotice, handoff }) {
  const [text, setText] = useState('')
  const [title, setTitle] = useState('')
  const [font, setFont] = useState('Arial')
  const [fontSize, setFontSize] = useState(14)
  const [lineSpacing, setLineSpacing] = useState(360)
  const [pageSize, setPageSize] = useState('a4')
  const [pageNumbers, setPageNumbers] = useState(true)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)

  // نص قادم من أداة PDF ← نص يُزرع هنا تلقائياً.
  useEffect(() => {
    if (!handoff?.stamp) return
    setText(String(handoff.text || ''))
    setResult(null)
  }, [handoff?.stamp])

  const stats = textStats(text)

  const create = async () => {
    if (!text.trim()) { onNotice?.('اكتب النص أولاً ثم أنشئ ملف Word.'); return }
    setBusy(true); setResult(null)
    try {
      const output = await buildDocxBlob({ text, title, font, fontSize, lineSpacing, pageSize, pageNumbers })
      const base = sanitizeBaseName(title || 'مستند-vestra', 'مستند-vestra')
      const name = `${base}.docx`
      downloadBlob(output.blob, name)
      setResult({ name, size: output.blob.size, blocks: output.blocks, words: output.words })
      onNotice?.('تم إنشاء ملف Word وتنزيله.')
    } catch (error) {
      onNotice?.(error.message || 'تعذر إنشاء ملف Word.')
    } finally { setBusy(false) }
  }

  return <div className="ft-panel">
    <div className="ft-panel-head"><TextCursorInput size={16} /><strong>اكتب النص وحوّله إلى ملف Word</strong><small>{stats.words} كلمة · {stats.lines} سطر</small></div>
    <label className="ft-field">النص
      <textarea className="ft-textarea" value={text} onChange={event => { setText(event.target.value); setResult(null) }} placeholder={SAMPLE} rows={12} dir="auto" />
    </label>
    <p className="ft-muted">سطر يبدأ بـ <code>#</code> يصبح عنواناً، وبـ <code>-</code> أو <code>•</code> يصبح عنصر قائمة، وبـ <code>&gt;</code> اقتباساً. الملف الناتج docx حقيقي بترتيب عربي من اليمين لليسار.</p>

    <div className="ft-grid-2">
      <label className="ft-field">اسم الملف (اختياري)<input value={title} onChange={event => setTitle(event.target.value)} placeholder="مثال: بحث-تكنولوجيا-التعليم" /></label>
      <label className="ft-field">الخط<select value={font} onChange={event => setFont(event.target.value)}>{DOCX_FONTS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
      <label className="ft-field">حجم الخط<select value={fontSize} onChange={event => setFontSize(Number(event.target.value))}>{DOCX_SIZES.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
      <label className="ft-field">تباعد الأسطر<select value={lineSpacing} onChange={event => setLineSpacing(Number(event.target.value))}>{DOCX_SPACING.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
      <label className="ft-field">مقاس الصفحة<select value={pageSize} onChange={event => setPageSize(event.target.value)}>{DOCX_PAGE_SIZES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
      <label className="ft-field">أرقام الصفحات
        <button type="button" className={pageNumbers ? 'ft-toggle is-on' : 'ft-toggle'} onClick={() => setPageNumbers(value => !value)}>{pageNumbers ? 'مضافة في التذييل' : 'بدون أرقام'}</button>
      </label>
    </div>

    <div className="ft-actions">
      <button type="button" className="ft-btn ft-btn-primary" onClick={create} disabled={busy || !text.trim()}>{busy ? <LoaderCircle size={15} className="spin" /> : <Download size={15} />} أنشئ ملف Word ونزّله</button>
      {text && <button type="button" className="ft-btn" onClick={() => { setText(''); setResult(null) }}><Trash2 size={14} /> تفريغ</button>}
    </div>

    {result && <div className="ft-result">
      <strong>{result.name}</strong>
      <span>{result.blocks} فقرة · {result.words} كلمة · {formatBytes(result.size)}</span>
      <span>ملف docx يفتح في Word وGoogle Docs وLibreOffice بنفس التنسيق العربي.</span>
    </div>}
  </div>
}

function WordToPdf({ onNotice }) {
  const inputRef = useRef(null)
  const [file, setFile] = useState(null)
  const [html, setHtml] = useState('')
  const [busy, setBusy] = useState(false)
  const [printing, setPrinting] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [warnings, setWarnings] = useState([])

  const pick = async (fileList) => {
    const picked = Array.from(fileList || []).find(item => /\.docx$/i.test(item.name) || item.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
    if (!picked) { onNotice?.('اختر ملف Word بصيغة .docx (الصيغة القديمة .doc غير مدعومة).'); return }
    setFile(picked); setHtml(''); setWarnings([]); setBusy(true)
    try {
      const output = await docxToHtml(picked)
      setHtml(output.html)
      setWarnings(output.messages || [])
      onNotice?.('تم تجهيز معاينة المستند. راجعها ثم احفظ PDF.')
    } catch (error) {
      setFile(null)
      onNotice?.(error.message || 'تعذر قراءة ملف Word.')
    } finally { setBusy(false) }
  }

  const savePdf = async () => {
    if (!html) return
    setPrinting(true)
    try {
      const documentHtml = buildPrintableHtml(html, { title: file?.name || 'مستند VESTRA', font: 'Cairo', fontSize: 14 })
      await printHtmlDocument(documentHtml)
      onNotice?.('اختار «Save as PDF» من نافذة الطباعة ثم Save لحفظ الملف.')
    } catch (error) {
      onNotice?.(error.message || 'تعذر فتح نافذة الطباعة.')
    } finally { setPrinting(false) }
  }

  return <>
    <div
      className={dragging ? 'ft-drop is-over' : 'ft-drop'}
      onDragOver={event => { event.preventDefault(); setDragging(true) }}
      onDragLeave={() => setDragging(false)}
      onDrop={event => { event.preventDefault(); setDragging(false); pick(event.dataTransfer.files) }}
    >
      <FileText size={22} />
      <strong>اسحب ملف Word هنا أو اختره</strong>
      <span>صيغة .docx — يُقرأ داخل المتصفح ولا يُرفع لأي خادم</span>
      <button type="button" className="ft-btn ft-btn-primary" onClick={() => inputRef.current?.click()}><Upload size={15} /> اختر ملف Word</button>
      <input ref={inputRef} type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" hidden onChange={event => { pick(event.target.files); event.target.value = '' }} />
    </div>

    {file && <div className="ft-panel">
      <div className="ft-panel-head"><FileText size={16} /><strong>{file.name}</strong><small>{formatBytes(file.size)}</small></div>

      {busy && <p className="ft-muted"><LoaderCircle size={13} className="spin" /> جارٍ قراءة المستند...</p>}

      {html && <>
        <div className="ft-save-steps">
          <strong>خطوات الحفظ</strong>
          <ol>
            <li>اضغط «حفظ PDF».</li>
            <li>في نافذة الطباعة اختار الطابعة <b>Save as PDF</b> (أو «حفظ كـ PDF»).</li>
            <li>اضغط Save — الملف ينزل على جهازك بنص حقيقي قابل للتحديد والبحث.</li>
          </ol>
          <span>الحفظ من نافذة الطباعة هو الطريقة الوحيدة التي تُخرج نصاً عربياً متصلاً بجودة كاملة داخل المتصفح.</span>
        </div>
        <div className="ft-actions">
          <button type="button" className="ft-btn ft-btn-primary" onClick={savePdf} disabled={printing}>{printing ? <LoaderCircle size={15} className="spin" /> : <Printer size={15} />} حفظ PDF</button>
          <button type="button" className="ft-btn" onClick={() => { setFile(null); setHtml(''); setWarnings([]) }}><Trash2 size={14} /> ملف آخر</button>
        </div>

        <div className="ft-panel-head"><FileType2 size={16} /><strong>معاينة المستند</strong><small>كما سيخرج في PDF</small></div>
        <div className="ft-doc-frame">
          <div className="ft-doc-page" dangerouslySetInnerHTML={{ __html: html }} />
        </div>
        {warnings.length > 0 && <p className="ft-muted">ملاحظات التحويل: {warnings.join(' · ')}</p>}
      </>}
    </div>}
  </>
}

function PdfToText({ onNotice, onSendToWord }) {
  const inputRef = useRef(null)
  const [file, setFile] = useState(null)
  const [range, setRange] = useState('')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState('')
  const [output, setOutput] = useState(null)
  const [text, setText] = useState('')
  const [copied, setCopied] = useState(false)
  const [dragging, setDragging] = useState(false)

  const pick = (fileList) => {
    const picked = Array.from(fileList || []).find(item => item.type === 'application/pdf' || /\.pdf$/i.test(item.name))
    if (!picked) { onNotice?.('اختر ملف PDF.'); return }
    setFile(picked); setOutput(null); setText(''); setRange('')
  }

  const run = async () => {
    if (!file) { onNotice?.('أضف ملف PDF أولاً.'); return }
    let pages = null
    if (range.trim()) {
      const parsed = parsePageRanges(range, output?.total || 9999)
      if (!parsed.pages.length) { onNotice?.('اكتب أرقام صفحات صالحة مثل 1-3, 5 أو اتركها فارغة.'); return }
      pages = parsed.pages
    }
    setBusy(true); setOutput(null); setProgress('')
    try {
      const result = await extractPdfText(file, { pages, onProgress: (done, total) => setProgress(`صفحة ${done} من ${total}`) })
      setOutput(result)
      setText(result.text)
      if (result.scanned) onNotice?.('الملف لا يحتوي طبقة نص — يبدو صفحاته صوراً ممسوحة، ولا يمكن استخراج نص منه.')
      else onNotice?.('تم استخراج النص. راجعه وعدّله قبل النسخ.')
    } catch (error) {
      onNotice?.(error.message || 'تعذر استخراج النص.')
    } finally { setBusy(false); setProgress('') }
  }

  const stats = textStats(text)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
      onNotice?.('تم نسخ النص.')
    } catch (error) { onNotice?.('تعذر النسخ التلقائي؛ حدد النص وانسخه يدوياً.') }
  }

  const saveTxt = () => {
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
    downloadBlob(blob, `${sanitizeBaseName(file?.name || 'نص', 'نص')}.txt`)
  }

  return <>
    <div
      className={dragging ? 'ft-drop is-over' : 'ft-drop'}
      onDragOver={event => { event.preventDefault(); setDragging(true) }}
      onDragLeave={() => setDragging(false)}
      onDrop={event => { event.preventDefault(); setDragging(false); pick(event.dataTransfer.files) }}
    >
      <FileType2 size={22} />
      <strong>اسحب ملف PDF هنا لاستخراج نصه</strong>
      <span>يعمل على الملفات التي بها طبقة نص. الملفات الممسوحة ضوئياً لا تحتوي نصاً أصلاً.</span>
      <button type="button" className="ft-btn ft-btn-primary" onClick={() => inputRef.current?.click()}><Upload size={15} /> اختر ملف PDF</button>
      <input ref={inputRef} type="file" accept="application/pdf,.pdf" hidden onChange={event => { pick(event.target.files); event.target.value = '' }} />
    </div>

    {file && <div className="ft-panel">
      <div className="ft-panel-head"><FileText size={16} /><strong>{file.name}</strong><small>{formatBytes(file.size)}</small></div>
      <label className="ft-field">الصفحات المطلوبة (اتركها فارغة لكل الصفحات)<input value={range} onChange={event => setRange(event.target.value)} placeholder="مثال: 1-3, 5" /></label>
      <div className="ft-actions">
        <button type="button" className="ft-btn ft-btn-primary" onClick={run} disabled={busy}>{busy ? <LoaderCircle size={15} className="spin" /> : <Wand2 size={15} />} استخرج النص</button>
        {progress && <span className="ft-muted">{progress}</span>}
      </div>

      {output && <>
        <div className="ft-panel-head"><TextCursorInput size={16} /><strong>النص المستخرج</strong><small>{output.stats.words} كلمة · {output.stats.lines} سطر</small></div>
        <textarea className="ft-textarea" value={text} onChange={event => setText(event.target.value)} rows={12} dir="auto" placeholder="لم يُعثر على نص في هذا الملف." />
        {output.scanned && <div className="ft-warn">
          <strong>لا يوجد نص في هذا الملف</strong>
          <span>الملف يبدو صوراً ممسوحة ضوئياً. حوّله إلى صور من تبويب «ملفات PDF» ثم استخدم أي أداة OCR خارجية؛ المتصفح لا يوفر تعرفاً على الحروف.</span>
        </div>}
        {!output.scanned && <p className="ft-muted">جودة الاستخراج تعتمد على الملف نفسه: بعض ملفات PDF تخزّن الحروف مفكّكة (خاصة التشكيل واللام ألف). راجع النص وعدّله قبل استخدامه.</p>}
        <div className="ft-actions">
          <button type="button" className="ft-btn" onClick={copy} disabled={!text}><Copy size={14} /> {copied ? 'تم النسخ' : 'انسخ النص'}</button>
          <button type="button" className="ft-btn" onClick={saveTxt} disabled={!text}><Download size={14} /> نزّل ملف نصي</button>
          <button type="button" className="ft-btn ft-btn-primary" onClick={() => onSendToWord(text)} disabled={!text}><ArrowLeftRight size={14} /> أرسل النص إلى «نص ← Word»</button>
        </div>
        <p className="ft-muted">إحصاء: {output.used.length} صفحة مقروءة من {output.total} · {formatBytes(output.stats.characters * 2)} نص تقريباً</p>
      </>}
    </div>}

    <div className="ft-foot"><ShieldCheck size={15} /><span>القراءة والتحويل يحدثان داخل متصفحك فقط.</span></div>
  </>
}
