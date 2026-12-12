import { useRef, useState } from 'react'
import { Activity, ImagePlus, LoaderCircle, ScanSearch, UploadCloud, BrainCircuit } from 'lucide-react'

const MAX_SIZE = 12 * 1024 * 1024

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('تعذر قراءة ملف الصورة.'))
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة.'))
    reader.onabort = () => reject(new Error('تم إلغاء قراءة الصورة.'))
    reader.readAsDataURL(file)
  })
}

function loadHtmlImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => {
      if (!image.naturalWidth || !image.naturalHeight) {
        reject(new Error('ملف الصورة لا يحتوي على أبعاد قابلة للقراءة.'))
        return
      }
      resolve(image)
    }
    image.onerror = () => reject(new Error('تعذر فك ترميز الصورة. جرّب حفظها بصيغة JPG أو PNG.'))
    image.src = src
  })
}

async function decodeImage(file, dataUrl) {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
      if (bitmap.width && bitmap.height) return bitmap
      bitmap.close?.()
    } catch {
      // Fall back to the browser's Image decoder for formats/options not supported by createImageBitmap.
    }
  }
  return loadHtmlImage(dataUrl)
}

function getCanvas(width, height, options) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', options)
  if (!context) throw new Error('متصفحك لا يدعم معالجة الصور المطلوبة.')
  return { canvas, context }
}

export default function DesignAnalyzerSection({ user, onNotice }) {
  const [preview, setPreview] = useState('')
  const [analysis, setAnalysis] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [field, setField] = useState('غير محدد')
  const [brief, setBrief] = useState('')
  const [aiReview, setAiReview] = useState('')
  const [imageData, setImageData] = useState('')
  const [stage, setStage] = useState('مراجعة التصميم النهائي')
  const [aiBusy, setAiBusy] = useState(false)
  const inputRef = useRef(null)

  const analyze = async file => {
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setError('اختر صورة تصميم بصيغة مدعومة.')
      return
    }
    if (file.size > MAX_SIZE) {
      setError('حجم الصورة يجب ألا يتجاوز 12 ميجابايت.')
      return
    }

    setBusy(true)
    setError('')
    setAnalysis(null)
    setAiReview('')
    setImageData('')

    let drawable
    try {
      const dataUrl = await readFileAsDataUrl(file)
      setPreview(dataUrl)
      drawable = await decodeImage(file, dataUrl)

      const width = drawable.width || drawable.naturalWidth
      const height = drawable.height || drawable.naturalHeight
      if (!width || !height) throw new Error('تعذر تحديد أبعاد الصورة.')

      const scale = Math.min(1, 240 / Math.max(width, height))
      const { canvas, context } = getCanvas(
        Math.max(1, Math.round(width * scale)),
        Math.max(1, Math.round(height * scale)),
        { willReadFrequently: true },
      )
      context.drawImage(drawable, 0, 0, canvas.width, canvas.height)

      const visionScale = Math.min(1, 1280 / Math.max(width, height))
      const { canvas: visionCanvas, context: visionContext } = getCanvas(
        Math.max(1, Math.round(width * visionScale)),
        Math.max(1, Math.round(height * visionScale)),
      )
      visionContext.fillStyle = '#FFFFFF'
      visionContext.fillRect(0, 0, visionCanvas.width, visionCanvas.height)
      visionContext.drawImage(drawable, 0, 0, visionCanvas.width, visionCanvas.height)
      const normalizedImage = visionCanvas.toDataURL('image/jpeg', 0.82)
      if (!normalizedImage.startsWith('data:image/jpeg;base64,')) {
        throw new Error('تعذر تجهيز الصورة للتحليل.')
      }
      setImageData(normalizedImage)

      const data = context.getImageData(0, 0, canvas.width, canvas.height).data
      let r = 0, g = 0, b = 0, luma = 0, count = 0, min = 255, max = 0
      const buckets = new Map()
      for (let i = 0; i < data.length; i += 16) {
        const rr = data[i], gg = data[i + 1], bb = data[i + 2]
        r += rr; g += gg; b += bb
        const y = .2126 * rr + .7152 * gg + .0722 * bb
        luma += y; min = Math.min(min, y); max = Math.max(max, y); count++
        const key = [Math.round(rr / 32) * 32, Math.round(gg / 32) * 32, Math.round(bb / 32) * 32].map(v => Math.min(255, v))
        const bucket = key.join(',')
        buckets.set(bucket, (buckets.get(bucket) || 0) + 1)
      }
      if (!count) throw new Error('الصورة فارغة أو غير قابلة للتحليل.')

      const avg = [Math.round(r / count), Math.round(g / count), Math.round(b / count)]
      const colors = [...buckets.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([key]) => '#' + key.split(',').map(v => Number(v).toString(16).padStart(2, '0')).join('').toUpperCase())
      const brightness = Math.round(luma / count)
      const range = Math.round(max - min)
      const ratio = (width / height).toFixed(2)
      const notes = []
      notes.push(brightness < 90 ? 'الصورة داكنة نسبياً؛ راجع وضوح التفاصيل في المناطق الظليلة.' : brightness > 190 ? 'الصورة شديدة الإضاءة؛ انتبه لاحتمال فقدان بعض التفاصيل.' : 'مستوى الإضاءة العام متوسط ومناسب لمراجعة التفاصيل.')
      notes.push(range < 70 ? 'التباين اللوني منخفض؛ جرّب إضافة عنصر أكثر بروزاً.' : range > 170 ? 'التباين مرتفع؛ راجع توازن العناصر حتى لا تتنافس بصرياً.' : 'هناك تباين ملحوظ يساعد على فصل العناصر.')
      notes.push(width >= height ? 'التكوين أفقي أو مربع؛ راجع توزيع الوزن البصري بين الجانبين.' : 'التكوين رأسي؛ راجع نقطة التركيز ومسار العين من أعلى لأسفل.')

      setAnalysis({ width, height, ratio, brightness, contrast: range, colors, notes, average: 'rgb(' + avg.join(', ') + ')' })
      onNotice?.('اكتمل الفحص البصري الأولي للصورة.')
    } catch (err) {
      console.error('Design image analysis failed:', err)
      setError(err.message || 'تعذر فتح الصورة. جرّب صورة بصيغة JPG أو PNG أو WEBP.')
      setPreview('')
      setAnalysis(null)
      setImageData('')
    } finally {
      drawable?.close?.()
      setBusy(false)
    }
  }

  const requestReview = async () => {
    if (!analysis || !imageData || !user?.getIdToken) {
      setError('سجّل الدخول وأنشئ فحصاً للصورة أولاً.')
      return
    }
    setAiBusy(true); setError(''); setAiReview('')
    try {
      const token = await user.getIdToken()
      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), 45000)
      let response
      let data
      try {
        response = await fetch('/api/creative-assistant', {
          method: 'POST',
          signal: controller.signal,
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            mode: 'critique', field, brief, stage,
            context: 'مراجعة صورة تصميم مرفوعة من محلل التصميم داخل VESTRA ART LAB.',
            imageData,
            metrics: {
              dimensions: `${analysis.width}×${analysis.height}`,
              ratio: analysis.ratio,
              brightness: analysis.brightness,
              contrast: analysis.contrast,
              colors: analysis.colors,
            },
          }),
        })
        const raw = await response.text()
        try { data = raw ? JSON.parse(raw) : {} } catch { data = { error: raw || 'استجابة غير مفهومة من الخادم.' } }
      } finally {
        clearTimeout(timeoutId)
      }
      if (!response.ok) throw new Error(data.error || 'تعذر إنشاء المراجعة.')
      if (!data.text) throw new Error('وصل رد فارغ من مزود الذكاء الاصطناعي.')
      setAiReview(data.text)
      onNotice?.('اكتملت المراجعة الإرشادية بالذكاء الاصطناعي.')
    } catch (err) {
      setError(err.name === 'AbortError' ? 'استغرقت المراجعة وقتاً أطول من المتوقع. حاول مرة أخرى.' : (err.message || 'تعذر الاتصال بالمساعد الذكي.'))
    } finally { setAiBusy(false) }
  }

  return <section className="section-block analyzer-section">
    <div className="section-heading"><div><div className="section-kicker">OBSERVE · MEASURE · REFINE</div><h2>محلل التصميم</h2><p>ارفع صورة عملك للحصول على قراءة أولية للألوان والإضاءة والتباين ونسبة الأبعاد، ثم اطلب مراجعة إرشادية ذكية.</p></div></div>
    <div className="analyzer-layout">
      <div className="analyzer-upload">
        <input ref={inputRef} className="visually-hidden" type="file" accept="image/*" onChange={e => {
          const file = e.target.files?.[0]
          e.target.value = ''
          analyze(file)
        }}/>
        {preview ? <img src={preview} alt="التصميم المراد تحليله"/> : <div className="analyzer-drop"><ImagePlus size={30}/><strong>أضف صورة التصميم</strong><span>PNG · JPG · WEBP / حتى 12MB</span></div>}
        <button onClick={() => inputRef.current?.click()} disabled={busy}>{busy ? <LoaderCircle className="spin" size={16}/> : <UploadCloud size={16}/>} {busy ? 'جارٍ الفحص...' : 'اختيار صورة'}</button>
        {error && <p className="materials-error" role="alert">{error}</p>}
      </div>
      <div className="analyzer-report">
        {analysis ? <>
          <div className="analyzer-report-head"><ScanSearch size={18}/><strong>نتيجة الفحص البصري</strong><span>LOCAL ANALYSIS</span></div>
          <div className="analyzer-metrics"><div><strong>{analysis.width}×{analysis.height}</strong><span>أبعاد الصورة</span></div><div><strong>{analysis.ratio}</strong><span>نسبة العرض للارتفاع</span></div><div><strong>{analysis.brightness}/255</strong><span>متوسط الإضاءة</span></div><div><strong>{analysis.contrast}/255</strong><span>مدى التباين</span></div></div>
          <div className="analyzer-colors"><strong>الألوان الأكثر ظهوراً</strong><div>{analysis.colors.map(color => <span key={color} title={color} style={{background:color}}/>)}</div></div>
          <div className="analyzer-notes"><strong>ملاحظات قابلة للتجربة</strong>{analysis.notes.map(note => <p key={note}><Activity size={14}/>{note}</p>)}</div>
          <div className="analyzer-ai-panel">
            <div className="analyzer-ai-heading"><BrainCircuit size={18}/><strong>مراجعة إبداعية ذكية</strong><span>AI REVIEW</span></div>
            <label>المجال الفني<select value={field} onChange={e => setField(e.target.value)}><option>غير محدد</option><option>الملابس والنسيج</option><option>التربية الفنية</option><option>التصميم الرقمي</option><option>الفنون الزخرفية</option></select></label>
            <label>مرحلة العمل<select value={stage} onChange={e => setStage(e.target.value)}><option>مرحلة الفكرة الأولية</option><option>تطوير الاسكتش والتكوين</option><option>اختيار الألوان والخامات</option><option>مراجعة التصميم النهائي</option><option>تجهيز التصميم للتنفيذ</option></select></label>
            <label>اشرح فكرتك أو هدف التصميم<textarea rows="3" value={brief} onChange={e => setBrief(e.target.value)} placeholder="ما الفكرة التي تريد إيصالها؟ وما الجمهور أو الاستخدام المستهدف؟"/></label>
            <button onClick={requestReview} disabled={aiBusy}><BrainCircuit size={16}/>{aiBusy ? 'جارٍ إعداد المراجعة...' : 'اطلب مراجعة الذكاء الاصطناعي'}</button>
            {aiReview && <div className="analyzer-ai-output" dir="auto">{aiReview}</div>}
            <small>ترسل صورة مصغّرة محسّنة إلى مزود الذكاء الاصطناعي لتحليلها بصرياً، مع القياسات والوصف الذي تضيفه. تجنّب رفع صور تحتوي بيانات شخصية.</small>
          </div>
          <small>الفحص التقني يقيس خصائص الصورة، ولا يمثل وحده حكماً فنياً على جودة العمل.</small>
        </> : <div className="analyzer-empty"><ScanSearch size={28}/><strong>تقرير التصميم سيظهر هنا</strong><span>التحليل يتم داخل متصفحك ولا يتم رفع الصورة إلى خادم.</span></div>}
      </div>
    </div>
  </section>
}
