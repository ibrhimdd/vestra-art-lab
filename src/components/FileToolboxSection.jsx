import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Crop, Download, FileImage, ImagePlus, LoaderCircle, Lock, LockOpen,
  RefreshCw, ShieldCheck, Sparkles, Trash2, Upload, Wand2,
} from 'lucide-react'
import {
  IMAGE_FORMATS, MAX_IMAGE_EDGE, clampCrop, formatBytes, outputFileName, ratioValue, sizePercentLabel,
} from '../modules/files/fileUtils'
import { downloadBlob, downloadBlobs, fileToImage, renderImageBlob } from '../modules/files/imageTools'
import PdfWorkshop from './PdfWorkshop'
import './file-toolbox.css'

const CROP_RATIOS = [
  { id: 'free', label: 'حر' },
  { id: '1:1', label: '1:1' },
  { id: '4:3', label: '4:3' },
  { id: '3:4', label: '3:4' },
  { id: '16:9', label: '16:9' },
]

const SIZE_PRESETS = [25, 50, 75, 100]
const FULL_CROP = { x: 0, y: 0, width: 1, height: 1 }

const TABS = [
  { id: 'images', title: 'الصور', desc: 'قص، تغيير مقاس، ضغط وتحويل صيغة' },
  { id: 'pdf', title: 'ملفات PDF', desc: 'دمج، تقسيم، ضغط، صور ← PDF، PDF ← صور' },
  { id: 'word', title: 'Word والنصوص', desc: 'قيد التنفيذ' },
]

function cropSuffix(crop, width, height, originalWidth, originalHeight) {
  const parts = []
  if (crop.x > 0.001 || crop.y > 0.001 || crop.width < 0.999 || crop.height < 0.999) parts.push('قص')
  if ((width && width !== originalWidth) || (height && height !== originalHeight)) parts.push('مقاس')
  return parts.join('-')
}

function ImageWorkshop({ images, setImages, onNotice }) {
  const inputRef = useRef(null)
  const [activeId, setActiveId] = useState('')
  const [crop, setCrop] = useState(FULL_CROP)
  const [ratio, setRatio] = useState('free')
  const [width, setWidth] = useState('')
  const [height, setHeight] = useState('')
  const [locked, setLocked] = useState(true)
  const [format, setFormat] = useState('image/jpeg')
  const [quality, setQuality] = useState(85)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)
  const [preview, setPreview] = useState('')
  const [dragging, setDragging] = useState(false)

  const active = images.find(item => item.id === activeId) || images[0] || null

  useEffect(() => {
    if (images.length && !images.some(item => item.id === activeId)) setActiveId(images[0].id)
    if (!images.length && activeId) setActiveId('')
  }, [images, activeId])

  useEffect(() => {
    setCrop(FULL_CROP); setRatio('free'); setWidth(''); setHeight(''); setResult(null); setPreview('')
  }, [active?.id])

  const croppedWidth = active ? Math.max(1, Math.round(active.width * crop.width)) : 0
  const croppedHeight = active ? Math.max(1, Math.round(active.height * crop.height)) : 0
  const targetWidth = Number(width) || croppedWidth
  const targetHeight = Number(height) || (width && locked && croppedWidth ? Math.round(Number(width) * croppedHeight / croppedWidth) : croppedHeight)

  const previewUrlRef = useRef('')

  const replacePreview = (url) => {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
    previewUrlRef.current = url
    setPreview(url)
  }

  useEffect(() => {
    let cancelled = false
    if (!active) { replacePreview(''); return () => { cancelled = true } }
    const previewScale = Math.min(1, 320 / Math.max(1, targetWidth))
    const timer = window.setTimeout(async () => {
      try {
        const rendered = await renderImageBlob({
          image: active.image,
          crop: crop.width === 1 && crop.height === 1 && crop.x === 0 && crop.y === 0 ? null : crop,
          targetWidth: Math.max(1, Math.round(targetWidth * previewScale)),
          targetHeight: Math.max(1, Math.round(targetHeight * previewScale)),
          mime: format === 'image/png' ? 'image/png' : 'image/jpeg',
          quality: quality / 100,
        })
        if (!cancelled) replacePreview(URL.createObjectURL(rendered.blob))
      } catch (error) { if (!cancelled) replacePreview('') }
    }, 260)
    return () => { cancelled = true; window.clearTimeout(timer) }
  }, [active, crop, targetWidth, targetHeight, format, quality])

  useEffect(() => () => { if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current) }, [])

  // اختيار نسبة يسنب إطار القص على أكبر مستطيل بهذه النسبة حول مركز الإطار الحالي،
  // حتى يرى الطالب التغيير فوراً بدل انتظار سحب أحد الزوايا.
  const applyRatio = (id) => {
    setRatio(id)
    const value = ratioValue(id)
    if (!value || !active) { setCrop(FULL_CROP); return }
    const normalized = value * (active.height / active.width)
    const width = normalized >= 1 ? 1 : normalized
    const height = normalized >= 1 ? 1 / normalized : 1
    const centerX = crop.x + crop.width / 2
    const centerY = crop.y + crop.height / 2
    setCrop(clampCrop({ x: centerX - width / 2, y: centerY - height / 2, width, height }))
  }

  const addFiles = async (fileList) => {
    const picked = Array.from(fileList || []).filter(file => file.type.startsWith('image/'))
    if (!picked.length) { onNotice?.('اختر ملفات صور مثل JPG أو PNG أو WebP.'); return }
    const added = []
    for (const file of picked.slice(0, 12)) {
      try {
        const loaded = await fileToImage(file)
        added.push({
          id: `img-${Date.now()}-${added.length}`,
          file,
          url: loaded.url,
          image: loaded.image,
          width: loaded.width,
          height: loaded.height,
        })
      } catch (error) {
        onNotice?.(error.message || 'تعذر فتح إحدى الصور.')
      }
    }
    if (added.length) {
      setImages(current => [...current, ...added])
      setActiveId(added[0].id)
    }
  }

  const removeImage = (id) => {
    setImages(current => {
      const target = current.find(item => item.id === id)
      if (target) URL.revokeObjectURL(target.url)
      return current.filter(item => item.id !== id)
    })
  }

  const processOne = async (item) => {
    const isFull = crop.width === 1 && crop.height === 1 && crop.x === 0 && crop.y === 0
    const naturalWidth = Math.round(item.width * crop.width)
    const naturalHeight = Math.round(item.height * crop.height)
    const outWidth = Number(width) || naturalWidth
    const outHeight = Number(height) || (width && locked && naturalWidth ? Math.round(Number(width) * naturalHeight / naturalWidth) : naturalHeight)
    const rendered = await renderImageBlob({
      image: item.image,
      crop: isFull ? null : crop,
      targetWidth: outWidth,
      targetHeight: outHeight,
      mime: format,
      quality: quality / 100,
    })
    const suffix = cropSuffix(crop, Number(width), Number(height), item.width, item.height)
    const name = outputFileName(item.file.name, format, suffix || 'vestra')
    downloadBlob(rendered.blob, name)
    return { name, before: item.file.size, after: rendered.blob.size, width: rendered.width, height: rendered.height }
  }

  const processActive = async () => {
    if (!active) { onNotice?.('أضف صورة أولاً.'); return }
    setBusy(true); setResult(null)
    try {
      const output = await processOne(active)
      setResult(output)
      onNotice?.(`تم تجهيز «${output.name}».`)
    } catch (error) {
      onNotice?.(error.message || 'تعذرت معالجة الصورة.')
    } finally { setBusy(false) }
  }

  const processAll = async () => {
    if (images.length < 2) { onNotice?.('أضف أكثر من صورة لتطبيق الإعدادات عليها كلها.'); return }
    setBusy(true); setResult(null)
    try {
      const outputs = []
      for (const item of images) {
        outputs.push(await processOne(item))
      }
      setResult({ batch: outputs.length, total: outputs.reduce((sum, item) => sum + item.after, 0), name: `${outputs.length} صور` })
      onNotice?.(`تم تجهيز ${outputs.length} صورة بنفس الإعدادات.`)
    } catch (error) {
      onNotice?.(error.message || 'تعذرت معالجة مجموعة الصور.')
    } finally { setBusy(false) }
  }

  const applyPercent = (percent) => {
    if (!active) return
    setWidth(String(Math.max(1, Math.round(croppedWidth * percent / 100))))
    setHeight(String(Math.max(1, Math.round(croppedHeight * percent / 100))))
  }

  return <div className="ft-images">
    <div
      className={dragging ? 'ft-drop is-over' : 'ft-drop'}
      onDragOver={event => { event.preventDefault(); setDragging(true) }}
      onDragLeave={() => setDragging(false)}
      onDrop={event => { event.preventDefault(); setDragging(false); addFiles(event.dataTransfer.files) }}
    >
      <ImagePlus size={22} />
      <strong>اسحب الصور هنا أو اخترها من جهازك</strong>
      <span>JPG · PNG · WebP · GIF — تُعالج كلها داخل المتصفح ولا تُرفع لأي خادم</span>
      <button type="button" className="ft-btn ft-btn-primary" onClick={() => inputRef.current?.click()}><Upload size={15} /> اختر صوراً</button>
      <input ref={inputRef} type="file" accept="image/*" multiple hidden onChange={event => { addFiles(event.target.files); event.target.value = '' }} />
    </div>

    {images.length > 0 && <div className="ft-layout">
      <div className="ft-panel">
        <div className="ft-panel-head"><Crop size={16} /><strong>قص الصورة</strong></div>
        <div className="ft-ratio-row">
          {CROP_RATIOS.map(item => <button key={item.id} type="button" className={ratio === item.id ? 'ft-chip is-on' : 'ft-chip'} onClick={() => applyRatio(item.id)}>{item.label}</button>)}
        </div>
        <ImageCropperLazy active={active} crop={crop} ratio={ratio} onChange={setCrop} />
        <div className="ft-inline-actions">
          <button type="button" className="ft-btn" onClick={() => setCrop(FULL_CROP)}><RefreshCw size={14} /> الصورة كاملة</button>
          <span className="ft-muted">الناتج: {croppedWidth} × {croppedHeight} بكسل</span>
        </div>

        <div className="ft-panel-head"><Wand2 size={16} /><strong>المقاس والصيغة</strong></div>
        <div className="ft-grid-2">
          <label className="ft-field">العرض<input type="number" min="1" max={MAX_IMAGE_EDGE} value={width} placeholder={String(croppedWidth)} onChange={event => setWidth(event.target.value)} /></label>
          <label className="ft-field">الارتفاع<input type="number" min="1" max={MAX_IMAGE_EDGE} value={height} placeholder={String(croppedHeight)} onChange={event => setHeight(event.target.value)} /></label>
        </div>
        <div className="ft-inline-actions">
          <button type="button" className={locked ? 'ft-toggle is-on' : 'ft-toggle'} onClick={() => setLocked(value => !value)}>{locked ? <Lock size={13} /> : <LockOpen size={13} />} {locked ? 'النسبة محفوظة' : 'النسبة حرة'}</button>
          {SIZE_PRESETS.map(percent => <button key={percent} type="button" className="ft-chip" onClick={() => applyPercent(percent)}>{percent}%</button>)}
        </div>
        <div className="ft-grid-2">
          <label className="ft-field">الصيغة<select value={format} onChange={event => setFormat(event.target.value)}>{IMAGE_FORMATS.map(item => <option key={item.mime} value={item.mime}>{item.label}</option>)}</select></label>
          <label className="ft-field">الجودة: {quality}%<input type="range" min="35" max="100" value={quality} onChange={event => setQuality(Number(event.target.value))} disabled={format === 'image/png'} /></label>
        </div>
        <p className="ft-muted">{format === 'image/png' ? 'PNG لا يستخدم الجودة؛ استخدم JPG أو WebP لضغط أصغر.' : 'قلل الجودة لملف أصغر، خصوصاً لصور الويب والتسليمات.'}</p>

        <div className="ft-actions">
          <button type="button" className="ft-btn ft-btn-primary" onClick={processActive} disabled={busy || !active}>{busy ? <LoaderCircle size={15} className="spin" /> : <Download size={15} />} معالجة وتنزيل</button>
          <button type="button" className="ft-btn" onClick={processAll} disabled={busy || images.length < 2}><Sparkles size={15} /> طبّق على كل الصور</button>
        </div>
        {result && <div className="ft-result">
          <strong>{result.batch ? `تم تجهيز ${result.batch} صور` : result.name}</strong>
          {result.batch
            ? <span>الحجم الكلي بعد المعالجة: {formatBytes(result.total)}</span>
            : <><span>{result.width} × {result.height} بكسل</span><span>{formatBytes(result.before)} ← {formatBytes(result.after)} ({sizePercentLabel(result.before, result.after)})</span></>}
        </div>}
      </div>

      <div className="ft-panel ft-panel-side">
        <div className="ft-panel-head"><FileImage size={16} /><strong>الصور المختارة</strong><small>{images.length}</small></div>
        <div className="ft-thumbs">
          {images.map(item => <div key={item.id} className={item.id === active?.id ? 'ft-thumb is-active' : 'ft-thumb'}>
            <button type="button" onClick={() => setActiveId(item.id)}><img src={item.url} alt={item.file.name} /><span>{item.file.name}</span><small>{item.width}×{item.height} · {formatBytes(item.file.size)}</small></button>
            <button type="button" className="ft-thumb-remove" onClick={() => removeImage(item.id)} aria-label={`إزالة ${item.file.name}`}><Trash2 size={13} /></button>
          </div>)}
        </div>
        {preview && <div className="ft-preview"><span>معاينة الناتج</span><img src={preview} alt="معاينة الناتج بعد القص والضغط" /><small>{targetWidth} × {targetHeight} بكسل · {IMAGE_FORMATS.find(item => item.mime === format)?.label}</small></div>}
      </div>
    </div>}
  </div>
}

// نستورد أداة القص هنا حتى تبقى الشاشة خفيفة إن لم تُستخدم.
function ImageCropperLazy({ active, crop, ratio, onChange }) {
  const [Cropper, setCropper] = useState(null)
  useEffect(() => {
    let alive = true
    import('./ImageCropper').then(module => { if (alive) setCropper(() => module.default) })
    return () => { alive = false }
  }, [])
  if (!active) return null
  if (!Cropper) return <div className="ft-crop-loading">جارٍ تجهيز إطار القص...</div>
  return <Cropper src={active.url} naturalWidth={active.width} naturalHeight={active.height} crop={crop} ratio={ratio} onChange={onChange} />
}

export default function FileToolboxSection({ user, onNotice }) {
  const [tab, setTab] = useState('images')
  const [images, setImages] = useState([])
  const imagesRef = useRef(images)
  imagesRef.current = images

  useEffect(() => () => { imagesRef.current.forEach(item => URL.revokeObjectURL(item.url)) }, [])

  const tabs = useMemo(() => TABS, [])

  return <section className="section-block ft-section">
    <div className="section-heading">
      <div>
        <div className="section-kicker">EDUCATIONAL TECHNOLOGY · FILE TOOLBOX</div>
        <h2>صندوق أدوات الملفات</h2>
        <p>أدوات عملية للصور وملفات PDF تعمل داخل المتصفح: قص، ضغط، تحويل، دمج وتقسيم — بدون رفع أي ملف.</p>
      </div>
      <div className="ft-privacy"><ShieldCheck size={16} /><span>الملفات لا تترك جهازك</span></div>
    </div>

    <div className="ft-tabs" role="tablist">
      {tabs.map(item => <button key={item.id} type="button" role="tab" aria-selected={tab === item.id} className={tab === item.id ? 'ft-tab is-active' : 'ft-tab'} onClick={() => setTab(item.id)}>
        <strong>{item.title}</strong><small>{item.desc}</small>
      </button>)}
    </div>

    {tab === 'images' && <ImageWorkshop images={images} setImages={setImages} onNotice={onNotice} />}
    {tab === 'pdf' && <PdfWorkshop images={images} onNotice={onNotice} />}
    {tab === 'word' && <div className="ft-soon">
      <strong>أدوات Word والنصوص — قيد التنفيذ</strong>
      <p>المجموعة التالية: نص ← Word، Word ← PDF، PDF ← نص. كلها ستعمل داخل المتصفح بنفس الطريقة، بدون رفع الملفات.</p>
      <p className="ft-muted">المجموعتان الجاهزتان الآن هما الصور وملفات PDF، ومعهما الدمج والتقسيم والضغط وصور ← PDF وPDF ← صور.</p>
    </div>}

    <div className="ft-foot"><ShieldCheck size={15} /><span>كل المعالجة تتم داخل المتصفح على جهازك. لا يُرفع أي ملف إلى VESTRA أو إلى أي خدمة خارجية.</span></div>
  </section>
}
