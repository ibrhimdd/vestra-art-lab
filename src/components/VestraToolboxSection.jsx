import { useMemo, useState } from 'react'
import { PDFDocument } from 'pdf-lib'
import {
  Image as ImageIcon, File as FilePdf, Code2, Palette, Table2, Files,
  Upload, Download, Copy, Check, RefreshCw, Wand2, Trash2,
  FileText, Hash, Scissors, Merge, ShieldCheck, AlertCircle,
} from 'lucide-react'

const toolItems = [
  { id: 'image', title: 'Image Studio', ar: 'استوديو الصور', desc: 'ضغط الصور وتغيير المقاسات وتحويل الصيغ.', icon: ImageIcon },
  { id: 'pdf', title: 'PDF Studio', ar: 'استوديو PDF', desc: 'دمج ملفات PDF وتقسيم الصفحات.', icon: FilePdf },
  { id: 'code', title: 'Code Studio', ar: 'استوديو البرمجة', desc: 'تنسيق JSON وأدوات النصوص البرمجية.', icon: Code2 },
  { id: 'color', title: 'Color Studio', ar: 'استوديو الألوان', desc: 'لوحات ألوان وتباين وإلهام بصري.', icon: Palette },
  { id: 'data', title: 'Data Studio', ar: 'استوديو البيانات', desc: 'قراءة ملفات CSV وتحليل الجداول.', icon: Table2 },
  { id: 'files', title: 'File Studio', ar: 'استوديو الملفات', desc: 'فحص الملفات وحساب بصمتها وتحويل النصوص.', icon: Files },
]

function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1500)
}
function readText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(new Error('تعذرت قراءة الملف.'))
    reader.readAsText(file)
  })
}
function parseCsv(text) {
  const rows = []
  let row = [], cell = '', quoted = false
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]
    if (char === '"' && quoted && text[i + 1] === '"') { cell += '"'; i += 1 }
    else if (char === '"') quoted = !quoted
    else if (char === ',' && !quoted) { row.push(cell); cell = '' }
    else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && text[i + 1] === '\n') i += 1
      row.push(cell); if (row.some(value => value.trim())) rows.push(row)
      row = []; cell = ''
    } else cell += char
  }
  row.push(cell)
  if (row.some(value => value.trim())) rows.push(row)
  return rows
}
function contrastRatio(hexA, hexB) {
  const luminance = (hex) => {
    const clean = hex.replace('#', '')
    if (!/^[0-9a-f]{6}$/i.test(clean)) return null
    const channels = [0, 2, 4].map(i => parseInt(clean.slice(i, i + 2), 16) / 255).map(v => v <= .04045 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4))
    return .2126 * channels[0] + .7152 * channels[1] + .0722 * channels[2]
  }
  const a = luminance(hexA), b = luminance(hexB)
  if (a === null || b === null) return null
  return (Math.max(a, b) + .05) / (Math.min(a, b) + .05)
}
function makePalette(hex) {
  const clean = hex.replace('#', '')
  if (!/^[0-9a-f]{6}$/i.test(clean)) return []
  const n = parseInt(clean, 16)
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255
  const hsl = (() => {
    const rr = r / 255, gg = g / 255, bb = b / 255
    const max = Math.max(rr, gg, bb), min = Math.min(rr, gg, bb), d = max - min
    let h = 0, s = 0, l = (max + min) / 2
    if (d) {
      s = d / (1 - Math.abs(2 * l - 1))
      if (max === rr) h = ((gg - bb) / d) % 6
      else if (max === gg) h = (bb - rr) / d + 2
      else h = (rr - gg) / d + 4
      h *= 60
      if (h < 0) h += 360
    }
    return [h, s, l]
  })()
  return [0, 28, 55, 180, 205, 235].map((offset, index) => {
    const hue = (hsl[0] + offset) % 360
    const sat = Math.max(.28, Math.min(.85, hsl[1] || .55))
    const light = [Math.max(.18, hsl[2] * .55), hsl[2], Math.min(.82, hsl[2] + .18), .48, .62, .38][index]
    const c = (1 - Math.abs(2 * light - 1)) * sat
    const x = c * (1 - Math.abs((hue / 60) % 2 - 1))
    const m = light - c / 2
    const parts = hue < 60 ? [c, x, 0] : hue < 120 ? [x, c, 0] : hue < 180 ? [0, c, x] : hue < 240 ? [0, x, c] : hue < 300 ? [x, 0, c] : [c, 0, x]
    return '#' + parts.map(v => Math.round((v + m) * 255).toString(16).padStart(2, '0')).join('').toUpperCase()
  })
}

export default function VestraToolboxSection({ onNotice }) {
  const [active, setActive] = useState('image')
  const [imageFile, setImageFile] = useState(null)
  const [imageUrl, setImageUrl] = useState('')
  const [imageQuality, setImageQuality] = useState(82)
  const [imageWidth, setImageWidth] = useState('')
  const [imageHeight, setImageHeight] = useState('')
  const [imageFormat, setImageFormat] = useState('image/webp')
  const [imageBusy, setImageBusy] = useState(false)
  const [pdfFiles, setPdfFiles] = useState([])
  const [pdfBusy, setPdfBusy] = useState(false)
  const [pdfRange, setPdfRange] = useState('1')
  const [codeText, setCodeText] = useState('{\n  "vestra": "creative lab",\n  "tools": ["image", "pdf", "code"]\n}')
  const [codeMode, setCodeMode] = useState('pretty')
  const [codeError, setCodeError] = useState('')
  const [baseColor, setBaseColor] = useState('#D6F36A')
  const [contrastForeground, setContrastForeground] = useState('#101311')
  const [contrastBackground, setContrastBackground] = useState('#D6F36A')
  const [csvFile, setCsvFile] = useState(null)
  const [csvRows, setCsvRows] = useState([])
  const [csvError, setCsvError] = useState('')
  const [fileInfo, setFileInfo] = useState(null)
  const [fileBusy, setFileBusy] = useState(false)
  const [copied, setCopied] = useState('')

  const palette = useMemo(() => makePalette(baseColor), [baseColor])
  const contrast = useMemo(() => contrastRatio(contrastForeground, contrastBackground), [contrastForeground, contrastBackground])
  const currentTool = toolItems.find(item => item.id === active) || toolItems[0]

  const selectImage = (file) => {
    if (!file) return
    if (!file.type.startsWith('image/')) { onNotice?.('اختر ملف صورة صالحاً.'); return }
    if (imageUrl) URL.revokeObjectURL(imageUrl)
    setImageFile(file)
    setImageUrl(URL.createObjectURL(file))
    setImageWidth(''); setImageHeight('')
  }
  const processImage = async () => {
    if (!imageFile || !imageUrl) return
    setImageBusy(true)
    try {
      const image = new Image()
      image.src = imageUrl
      await image.decode()
      const width = Math.max(1, Math.min(12000, Number(imageWidth) || image.naturalWidth))
      const height = Math.max(1, Math.min(12000, Number(imageHeight) || Math.round(image.naturalHeight * width / image.naturalWidth)))
      const canvas = document.createElement('canvas')
      canvas.width = width; canvas.height = height
      const context = canvas.getContext('2d')
      if (!context) throw new Error('تعذر تهيئة مساحة معالجة الصورة.')
      context.drawImage(image, 0, 0, width, height)
      const blob = await new Promise(resolve => canvas.toBlob(resolve, imageFormat, imageQuality / 100))
      if (!blob) throw new Error('تعذر إنشاء الملف الناتج.')
      const extension = imageFormat === 'image/jpeg' ? 'jpg' : imageFormat === 'image/png' ? 'png' : 'webp'
      saveBlob(blob, (imageFile.name.replace(/\.[^.]+$/, '') || 'vestra-image') + '-optimized.' + extension)
      onNotice?.('تم تجهيز الصورة وتنزيل النسخة الجديدة.')
    } catch (error) { onNotice?.(error.message || 'تعذرت معالجة الصورة.') }
    finally { setImageBusy(false) }
  }

  const mergePdfs = async () => {
    if (pdfFiles.length < 2) { onNotice?.('اختر ملفي PDF على الأقل للدمج.'); return }
    setPdfBusy(true)
    try {
      const merged = await PDFDocument.create()
      for (const file of pdfFiles) {
        const source = await PDFDocument.load(await file.arrayBuffer())
        const pages = await merged.copyPages(source, source.getPageIndices())
        pages.forEach(page => merged.addPage(page))
      }
      saveBlob(new Blob([await merged.save()], { type: 'application/pdf' }), 'vestra-merged.pdf')
      onNotice?.('تم دمج ملفات PDF وتنزيل الملف الناتج.')
    } catch (error) { onNotice?.('تعذر دمج الملفات. تأكد أنها ملفات PDF سليمة وغير محمية بكلمة مرور.') }
    finally { setPdfBusy(false) }
  }
  const splitPdf = async () => {
    if (!pdfFiles[0]) { onNotice?.('اختر ملف PDF أولاً.'); return }
    setPdfBusy(true)
    try {
      const source = await PDFDocument.load(await pdfFiles[0].arrayBuffer())
      const total = source.getPageCount()
      const pages = pdfRange.split(',').flatMap(part => {
        const [start, end] = part.trim().split('-').map(Number)
        if (!Number.isFinite(start)) return []
        const last = Number.isFinite(end) ? end : start
        return Array.from({ length: Math.max(0, Math.min(total, last) - Math.max(1, start) + 1) }, (_, i) => Math.max(1, start) + i)
      }).filter((page, index, all) => page >= 1 && page <= total && all.indexOf(page) === index)
      if (!pages.length) throw new Error('اكتب أرقام صفحات صحيحة مثل 1,3-5.')
      const output = await PDFDocument.create()
      const copied = await output.copyPages(source, pages.map(page => page - 1))
      copied.forEach(page => output.addPage(page))
      saveBlob(new Blob([await output.save()], { type: 'application/pdf' }), 'vestra-pages-' + pages.join('-') + '.pdf')
      onNotice?.('تم استخراج الصفحات المحددة.')
    } catch (error) { onNotice?.(error.message || 'تعذر تقسيم ملف PDF.') }
    finally { setPdfBusy(false) }
  }

  const formatCode = () => {
    setCodeError('')
    try {
      const parsed = JSON.parse(codeText)
      setCodeText(codeMode === 'pretty' ? JSON.stringify(parsed, null, 2) : JSON.stringify(parsed))
    } catch (error) { setCodeError('JSON غير صالح: ' + error.message) }
  }
  const copyText = async (value, key) => {
    try { await navigator.clipboard.writeText(value); setCopied(key); window.setTimeout(() => setCopied(''), 1600) }
    catch { onNotice?.('لم يتمكن المتصفح من النسخ. حدد النص وانسخه يدوياً.') }
  }
  const analyzeCsv = async (file) => {
    setCsvFile(file); setCsvError(''); setCsvRows([])
    if (!file) return
    try {
      const rows = parseCsv(await readText(file))
      if (rows.length < 2) throw new Error('يجب أن يحتوي CSV على صف عناوين وصف بيانات واحد على الأقل.')
      setCsvRows(rows)
    } catch (error) { setCsvError(error.message || 'تعذرت قراءة ملف CSV.') }
  }
  const inspectFile = async (file) => {
    if (!file) return
    setFileBusy(true); setFileInfo(null)
    try {
      const buffer = await file.arrayBuffer()
      const digest = await crypto.subtle.digest('SHA-256', buffer)
      const hash = Array.from(new Uint8Array(digest)).map(byte => byte.toString(16).padStart(2, '0')).join('')
      setFileInfo({ name: file.name, type: file.type || 'غير معروف', size: file.size, modified: new Date(file.lastModified).toLocaleString('ar-EG'), hash })
    } catch (error) { onNotice?.('تعذر حساب بصمة الملف. قد لا يدعم المتصفح Web Crypto في هذا السياق.') }
    finally { setFileBusy(false) }
  }

  return (
    <section className="section-block vestra-toolbox">
      <div className="section-heading toolbox-heading">
        <div><div className="section-kicker">VESTRA TOOLBOX / BROWSER UTILITIES</div><h2>صندوق أدوات VESTRA</h2><p>أدوات عملية للتصميم والملفات والبرمجة وتحليل البيانات، تعمل داخل مساحة العمل.</p></div>
        <div className="toolbox-local"><ShieldCheck size={16} /><span>المعالجة محلياً على جهازك</span></div>
      </div>
      <div className="toolbox-layout">
        <nav className="toolbox-tabs" aria-label="أدوات VESTRA">
          {toolItems.map(item => { const Icon = item.icon; return <button key={item.id} className={active === item.id ? 'toolbox-tab active' : 'toolbox-tab'} onClick={() => setActive(item.id)}><Icon size={19} /><span><strong>{item.ar}</strong><small>{item.title}</small></span><b>↗</b></button> })}
        </nav>
        <div className="toolbox-workspace">
          <div className="toolbox-workspace-head"><div><span>TOOL / 0{toolItems.findIndex(item => item.id === active) + 1}</span><h3>{currentTool.ar}</h3><p>{currentTool.desc}</p></div><span className="toolbox-chip">داخل VESTRA</span></div>

          {active === 'image' && <div className="toolbox-panel">
            <div className="toolbox-upload"><Upload size={23} /><strong>اختر صورة من جهازك</strong><span>PNG · JPG · WEBP · GIF (يتم تصدير إطار ثابت)</span><input type="file" accept="image/*" onChange={event => selectImage(event.target.files?.[0])} /></div>
            {imageFile && <div className="toolbox-image-editor"><img src={imageUrl} alt="معاينة الصورة المختارة" /><div className="toolbox-controls"><label>العرض بالبكسل<input type="number" min="1" max="12000" placeholder="الأصلي" value={imageWidth} onChange={event => setImageWidth(event.target.value)} /></label><label>الارتفاع بالبكسل<input type="number" min="1" max="12000" placeholder="تلقائي حسب النسبة" value={imageHeight} onChange={event => setImageHeight(event.target.value)} /></label><label>صيغة التصدير<select value={imageFormat} onChange={event => setImageFormat(event.target.value)}><option value="image/webp">WebP</option><option value="image/jpeg">JPG</option><option value="image/png">PNG</option></select></label><label>جودة الصورة: {imageQuality}%<input type="range" min="35" max="100" value={imageQuality} onChange={event => setImageQuality(Number(event.target.value))} /></label><button className="primary-btn" onClick={processImage} disabled={imageBusy}>{imageBusy ? 'جارٍ التجهيز...' : 'معالجة وتنزيل الصورة'} <Download size={16} /></button></div></div>}
          </div>}

          {active === 'pdf' && <div className="toolbox-panel">
            <div className="toolbox-upload"><FilePdf size={23} /><strong>اختر ملفات PDF</strong><span>يمكن اختيار عدة ملفات للدمج أو ملف واحد لاستخراج الصفحات.</span><input type="file" accept="application/pdf,.pdf" multiple onChange={event => setPdfFiles(Array.from(event.target.files || []))} /></div>
            {pdfFiles.length > 0 && <div className="toolbox-file-list">{pdfFiles.map((file, index) => <div key={file.name + index}><FileText size={17} /><span>{file.name}</span><small>{(file.size / 1024 / 1024).toFixed(2)} MB</small></div>)}</div>}
            <div className="toolbox-action-grid"><button className="secondary-btn" onClick={mergePdfs} disabled={pdfBusy || pdfFiles.length < 2}><Merge size={17} /> دمج الملفات المحددة</button><div className="toolbox-split"><label>صفحات الاستخراج <input value={pdfRange} onChange={event => setPdfRange(event.target.value)} placeholder="مثال: 1,3-5" /></label><button className="primary-btn" onClick={splitPdf} disabled={pdfBusy || !pdfFiles.length}><Scissors size={17} /> استخراج الصفحات</button></div></div>
            <p className="toolbox-hint">مثال نطاق الصفحات: 1,3-5. تُعالج الملفات محلياً ولا تُرفع إلى خادم.</p>
          </div>}

          {active === 'code' && <div className="toolbox-panel">
            <div className="toolbox-code-toolbar"><span>JSON FORMATTER</span><div><button className="secondary-btn" onClick={() => setCodeMode('pretty')}>منسق</button><button className="secondary-btn" onClick={() => setCodeMode('compact')}>مضغوط</button><button className="secondary-btn" onClick={() => copyText(codeText, 'code')}>{copied === 'code' ? <Check size={15} /> : <Copy size={15} />} نسخ</button></div></div>
            <textarea className="toolbox-code" dir="ltr" spellCheck="false" value={codeText} onChange={event => setCodeText(event.target.value)} />
            {codeError && <p className="toolbox-error"><AlertCircle size={15} />{codeError}</p>}
            <div className="toolbox-actions"><button className="primary-btn" onClick={formatCode}><Wand2 size={16} /> تنسيق JSON</button><button className="secondary-btn" onClick={() => { setCodeText(''); setCodeError('') }}><Trash2 size={15} /> مسح</button></div>
          </div>}

          {active === 'color' && <div className="toolbox-panel">
            <div className="toolbox-color-maker"><div className="toolbox-color-preview" style={{ background: baseColor }} /><div><label>اللون الأساسي<input type="color" value={baseColor} onChange={event => setBaseColor(event.target.value)} /></label><strong>{baseColor.toUpperCase()}</strong></div></div>
            <div className="toolbox-palette">{palette.map((color, index) => <button key={color + index} onClick={() => copyText(color, color)} style={{ background: color }} title={'نسخ ' + color}><span>{copied === color ? 'تم' : color}</span></button>)}</div>
            <div className="toolbox-contrast"><h4>فاحص التباين</h4><div className="toolbox-controls"><label>لون النص<input type="color" value={contrastForeground} onChange={event => setContrastForeground(event.target.value)} /></label><label>لون الخلفية<input type="color" value={contrastBackground} onChange={event => setContrastBackground(event.target.value)} /></label></div><div className="toolbox-contrast-preview" style={{ color: contrastForeground, background: contrastBackground }}>VESTRA — Creative tools</div><strong>نسبة التباين: {contrast ? contrast.toFixed(2) + ':1' : '—'}</strong><small>{contrast >= 7 ? 'مطابقة AAA للنص العادي' : contrast >= 4.5 ? 'مطابقة AA للنص العادي' : contrast >= 3 ? 'مناسبة للعناصر الكبيرة فقط' : 'تباين منخفض — جرّب ألواناً أخرى'}</small></div>
          </div>}

          {active === 'data' && <div className="toolbox-panel">
            <div className="toolbox-upload"><Table2 size={23} /><strong>ارفع ملف CSV</strong><span>تحليل محلي للصفوف والأعمدة والقيم.</span><input type="file" accept=".csv,text/csv" onChange={event => analyzeCsv(event.target.files?.[0])} /></div>
            {csvError && <p className="toolbox-error"><AlertCircle size={15} />{csvError}</p>}
            {csvRows.length > 0 && <><div className="toolbox-data-stats"><div><strong>{csvRows.length - 1}</strong><span>صف بيانات</span></div><div><strong>{csvRows[0].length}</strong><span>عمود</span></div><div><strong>{csvRows.slice(1).flat().filter(value => value.trim()).length}</strong><span>خلية غير فارغة</span></div></div><div className="toolbox-table-wrap"><table className="toolbox-table"><thead><tr>{csvRows[0].map((cell, index) => <th key={index}>{cell || 'عمود ' + (index + 1)}</th>)}</tr></thead><tbody>{csvRows.slice(1, 51).map((row, index) => <tr key={index}>{csvRows[0].map((_, column) => <td key={column}>{row[column] || ''}</td>)}</tr>)}</tbody></table></div><small className="toolbox-hint">معاينة أول 50 صفاً من {csvRows.length - 1} صفاً.</small><button className="secondary-btn" onClick={() => saveBlob(new Blob([csvFile ? '\uFEFF' + csvRows.map(row => row.map(value => '"' + value.replace(/"/g, '""') + '"').join(',')).join('\n') : ''], { type: 'text/csv;charset=utf-8' }), 'vestra-data.csv')}><Download size={16} /> تنزيل نسخة CSV</button></>}
          </div>}

          {active === 'files' && <div className="toolbox-panel">
            <div className="toolbox-upload"><Files size={23} /><strong>افحص أي ملف</strong><span>الاسم والنوع والحجم والتاريخ وبصمة SHA-256.</span><input type="file" onChange={event => inspectFile(event.target.files?.[0])} /></div>
            {fileBusy && <p className="toolbox-hint">جارٍ حساب بصمة الملف...</p>}
            {fileInfo && <div className="toolbox-file-info"><div><span>اسم الملف</span><strong>{fileInfo.name}</strong></div><div><span>النوع</span><strong>{fileInfo.type}</strong></div><div><span>الحجم</span><strong>{(fileInfo.size / 1024).toFixed(1)} KB</strong></div><div><span>آخر تعديل</span><strong>{fileInfo.modified}</strong></div><div className="hash-row"><span>SHA-256</span><code dir="ltr">{fileInfo.hash}</code><button className="secondary-btn" onClick={() => copyText(fileInfo.hash, 'hash')}>{copied === 'hash' ? <Check size={15} /> : <Copy size={15} />} نسخ البصمة</button></div></div>}
          </div>}
          <div className="toolbox-privacy"><ShieldCheck size={16} /><span>الملفات تُعالج داخل المتصفح في هذه الأدوات. لا يتم رفعها تلقائياً إلى VESTRA أو إلى مواقع خارجية.</span></div>
        </div>
      </div>
    </section>
  )
}
