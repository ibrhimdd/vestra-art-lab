import { useMemo, useRef, useState } from 'react'
import { BrainCircuit, ImagePlus, LoaderCircle, Sparkles, WandSparkles, CheckCircle2, AlertTriangle, Scissors } from 'lucide-react'
import { buildSewingGuide, detectMeasurementConflicts, validateAiPatternProposal } from '../fashion/patternAi.js'
import './PatternAIAssistant.css'

const ACTIONS = [
  { value: 'design', label: 'اقتراح باترون من وصف' },
  { value: 'analyze', label: 'تحليل تصميم من صورة أو وصف' },
  { value: 'measurements', label: 'اقتراح قياسات أولية' },
  { value: 'sewing', label: 'شرح القص والخياطة' },
  { value: 'fabric', label: 'اقتراح القماش واتجاه النسيج' },
]

export default function PatternAIAssistant({ user, measurements, pieces, onApplyProposal, onNotice }) {
  const [action, setAction] = useState('design')
  const [brief, setBrief] = useState('')
  const [bodyDescription, setBodyDescription] = useState('')
  const [sizeLabel, setSizeLabel] = useState('')
  const [imageData, setImageData] = useState('')
  const [imageName, setImageName] = useState('')
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const inputRef = useRef(null)

  const currentWarnings = useMemo(() => detectMeasurementConflicts(measurements), [measurements])

  const chooseImage = file => {
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('استخدم صورة JPG أو PNG أو WEBP.')
      return
    }
    if (file.size > 3 * 1024 * 1024) {
      setError('حجم الصورة يجب ألا يتجاوز 3 ميجابايت.')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      setImageData(typeof reader.result === 'string' ? reader.result : '')
      setImageName(file.name)
      setError('')
    }
    reader.onerror = () => setError('تعذر قراءة الصورة.')
    reader.readAsDataURL(file)
  }

  const request = async () => {
    if (!user?.getIdToken) {
      setError('سجّل الدخول أولاً لاستخدام مساعد الباترون.')
      return
    }
    if (!brief.trim() && !imageData && action !== 'sewing' && action !== 'measurements' && action !== 'fabric') {
      setError('اكتب وصف التصميم أو أرفق صورة له.')
      return
    }
    setBusy(true)
    setError('')
    setResult(null)
    try {
      const token = await user.getIdToken()
      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), 45000)
      let response
      try {
        response = await fetch('/api/creative-assistant', {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          mode: 'pattern',
          action,
          brief,
          bodyDescription,
          sizeLabel,
          measurements,
          currentPieces: pieces.map(piece => ({ id: piece.id, name: piece.name, kind: piece.kind })),
          imageData: imageData || undefined,
        }),
      })
      } finally {
        clearTimeout(timeoutId)
      }
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || 'تعذر تشغيل مساعد الباترون.')
      const validated = validateAiPatternProposal(data.result || {})
      if (!validated.valid) throw new Error(validated.errors.join(' '))
      setResult(validated)
      onNotice?.('اكتمل تحليل مساعد الباترون. راجع المقترح قبل تطبيقه.')
    } catch (err) {
      setError(err.message || 'تعذر الاتصال بالمساعد الذكي.')
    } finally {
      setBusy(false)
    }
  }

  const apply = () => {
    if (!result) return
    onApplyProposal?.(result, action)
  }

  const sewingSteps = result?.sewingSteps?.length ? result.sewingSteps : action === 'sewing' ? buildSewingGuide(pieces) : []

  return <section className="vestra-ai-pattern" aria-labelledby="vestra-ai-pattern-title">
    <div className="vestra-ai-pattern-heading">
      <div className="vestra-ai-pattern-icon"><BrainCircuit size={19}/></div>
      <div><span>VESTRA · AI PATTERN ENGINE</span><h4 id="vestra-ai-pattern-title">مساعد الباترون الذكي</h4><p>حلّل الفكرة، اقترح القطع، وراجع القياسات قبل اعتماد أي تغيير.</p></div>
    </div>
    <div className="vestra-ai-pattern-controls">
      <label>نوع المساعدة<select value={action} onChange={event => { setAction(event.target.value); setResult(null); setError('') }}>{ACTIONS.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
      <label>وصف القطعة أو التصميم<textarea rows="3" value={brief} onChange={event => setBrief(event.target.value)} placeholder="مثلاً: قميص نسائي بأكمام طويلة وياقة كلاسيكية..." /></label>
      {action === 'measurements' && <>
        <label>وصف الجسم والطول<input value={bodyDescription} onChange={event => setBodyDescription(event.target.value)} placeholder="مثلاً: الطول 170 سم، بنية متوسطة..." /></label>
        <label>المقاس الجاهز (اختياري)<input value={sizeLabel} onChange={event => setSizeLabel(event.target.value)} placeholder="مثلاً: مقاس 40 أو M" /></label>
      </>}
      {action !== 'sewing' && <div className="vestra-ai-pattern-upload">
        <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" onChange={event => chooseImage(event.target.files?.[0])} />
        <button type="button" onClick={() => inputRef.current?.click()}><ImagePlus size={15}/> {imageName ? 'تغيير الصورة' : 'إرفاق صورة تصميم'}</button>
        {imageName && <small>{imageName}</small>}
      </div>}
      <button className="vestra-ai-pattern-run" type="button" onClick={request} disabled={busy}>
        {busy ? <LoaderCircle size={16} className="spin"/> : <WandSparkles size={16}/>}
        {busy ? 'جارٍ التحليل...' : 'تشغيل مساعد الباترون'}
      </button>
      {currentWarnings.map(warning => <p className="vestra-ai-pattern-warning" key={warning.code}><AlertTriangle size={15}/>{warning.message} {warning.suggestion}</p>)}
      {error && <p className="vestra-ai-pattern-error" role="alert">{error}</p>}
    </div>
    {result && <div className="vestra-ai-pattern-result">
      <div className="vestra-ai-pattern-result-title"><CheckCircle2 size={17}/><strong>{result.garmentType || 'مقترح باترون'}</strong></div>
      {result.explanation && <p>{result.explanation}</p>}
      {result.pieces.length > 0 && <div className="vestra-ai-pattern-pieces"><strong>القطع المقترحة</strong><ul>{result.pieces.map(piece => <li key={piece.id}>{piece.name} · قص {piece.quantity} {piece.cutOnFold ? 'على ثنية القماش (اقتراح)' : 'قطعة'}</li>)}</ul></div>}
      {result.fabric && <div className="vestra-ai-pattern-fabric"><strong>اقتراح القماش واتجاه النسيج</strong><p><b>الخامة:</b> {result.fabric.type}</p><p><b>الوزن:</b> {result.fabric.weight} · <b>الانسدال:</b> {result.fabric.drape}</p><p><b>اتجاه خيط النسيج:</b> {result.fabric.grainDirection}</p><p><b>اتجاه النقشة أو الوبر:</b> {result.fabric.printDirection}</p><p>{result.fabric.rationale}</p>{result.fabric.cautions.map((item,index)=><p className="vestra-ai-pattern-warning" key={index}><AlertTriangle size={15}/>{item}</p>)}</div>}
      {result.pieces.some(piece => piece.cutOnFold) && <p className="vestra-ai-pattern-warning"><AlertTriangle size={15}/> علامة الثنية هنا اقتراح تعليمي فقط؛ راجع خط الثنية يدوياً قبل التصدير أو القص، فهي لا تغيّر حساب التعشيق الصناعي.</p>}
      {Object.keys(result.measurements).length > 0 && <div className="vestra-ai-pattern-measurements"><strong>القياسات المقترحة (سم)</strong><div>{Object.entries(result.measurements).map(([key, value]) => <span key={key}>{key}: <b>{value}</b></span>)}</div></div>}
      {result.missingMeasurements.length > 0 && <p className="vestra-ai-pattern-warning"><AlertTriangle size={15}/> قياسات تحتاج إدخالاً أو تأكيداً: {result.missingMeasurements.join('، ')}</p>}
      {result.warnings.map((warning, index) => <p className="vestra-ai-pattern-warning" key={index}><AlertTriangle size={15}/>{warning}</p>)}
      {sewingSteps.length > 0 && <div className="vestra-ai-pattern-sewing"><strong><Scissors size={15}/> خطوات القص والخياطة</strong><ol>{sewingSteps.map((step, index) => <li key={index}>{step}</li>)}</ol></div>}
      {['design', 'analyze'].includes(action) && <button type="button" className="vestra-ai-pattern-apply" onClick={apply}>تطبيق القطع المقترحة في المعمل</button>}
      {action === 'measurements' && Object.keys(result.measurements).length > 0 && <button type="button" className="vestra-ai-pattern-apply" onClick={apply}>مراجعة المقاسات المقترحة وتطبيقها</button>}
      <small>المقترح إرشادي وتعليمي. راجع القياسات، تطابق الحواف، والعينة قبل قص القماش.</small>
    </div>}
    {action === 'sewing' && !result && pieces.length > 0 && <div className="vestra-ai-pattern-current"><strong>القطع الموجودة حالياً</strong><span>{pieces.map(piece => piece.name).join(' · ')}</span><small>سيعتمد الشرح على هذه القطع فقط.</small></div>}
  </section>
}
