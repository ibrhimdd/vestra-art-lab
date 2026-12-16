import { useEffect, useRef, useState } from 'react'
import { addDoc, collection, deleteDoc, doc, getDocs, orderBy, query, serverTimestamp, updateDoc, where } from 'firebase/firestore'
import { db } from '../lib/firebase'
import { useAuth } from '../lib/AuthContext'
import { ArrowLeft, ArrowRight, Camera, Check, ChevronDown, ImagePlus, LoaderCircle, Plus, Search, ShieldCheck, Shirt, Sparkles, Trash2, X } from 'lucide-react'

const CLOUD_NAME = 'fww3cli3'
const UPLOAD_PRESET = 'vestra_student_uploads'
const CATEGORIES = ['الكل', 'فساتين', 'قمصان', 'تيشيرتات', 'جاكيتات', 'بنطلونات', 'تصميمات أخرى']

export default function FashionGalleryPage({ onTryOn }) {
  const { user } = useAuth()
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [queryText, setQueryText] = useState('')
  const [category, setCategory] = useState('الكل')
  const [selected, setSelected] = useState(null)
  const [admin, setAdmin] = useState(false)
  const [formOpen, setFormOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [form, setForm] = useState({ name: '', description: '', category: 'فساتين' })
  const [file, setFile] = useState(null)
  const fileRef = useRef(null)

  const load = async () => {
    if (!db) { setError('خدمة قاعدة البيانات غير مهيأة حالياً.'); setLoading(false); return }
    try {
      const snap = await getDocs(query(collection(db, 'fashionGallery'), where('isPublished', '==', true)))
      setItems(snap.docs.map(item => ({ id: item.id, ...item.data() })).sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0)))
    } catch (e) {
      console.error('Fashion gallery load failed:', e)
      setError(e.code === 'permission-denied' ? 'قواعد Firestore تحتاج إلى نشر تحديث المعرض.' : 'تعذر تحميل المعرض حالياً.')
    } finally { setLoading(false) }
  }

  useEffect(() => { load() }, [])
  useEffect(() => {
    let active = true
    user?.getIdTokenResult().then(result => { if (active) setAdmin(result.claims.admin === true) }).catch(() => { if (active) setAdmin(false) })
    return () => { active = false }
  }, [user?.uid])

  const visible = items.filter(item => (category === 'الكل' || item.category === category) &&
    [item.name, item.description, item.category].join(' ').toLocaleLowerCase('ar').includes(queryText.trim().toLocaleLowerCase('ar')))

  const publish = async event => {
    event.preventDefault()
    if (!admin || !user || !file || !form.name.trim()) return
    if (!file.type.startsWith('image/') || file.size > 10 * 1024 * 1024) { setError('اختر صورة أقل من 10 ميجابايت.'); return }
    setSaving(true); setError('')
    try {
      const body = new FormData()
      body.append('file', file); body.append('upload_preset', UPLOAD_PRESET); body.append('folder', 'vestra/fashion-gallery')
      const response = await fetch(`https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`, { method: 'POST', body })
      const uploaded = await response.json()
      if (!response.ok || !uploaded.secure_url) throw new Error(uploaded.error?.message || 'فشل رفع صورة القطعة.')
      await addDoc(collection(db, 'fashionGallery'), {
        name: form.name.trim(), description: form.description.trim(), category: form.category,
        imageUrl: uploaded.secure_url, cloudinaryPublicId: uploaded.public_id,
        isPublished: true, createdBy: user.uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      })
      setForm({ name: '', description: '', category: 'فساتين' }); setFile(null); setFormOpen(false)
      if (fileRef.current) fileRef.current.value = ''
      await load()
    } catch (e) { setError(e.code === 'permission-denied' ? 'حسابك لا يملك صلاحية نشر المعروضات.' : (e.message || 'تعذر نشر القطعة.')) }
    finally { setSaving(false) }
  }

  const remove = async item => {
    if (!admin || !window.confirm(`حذف «${item.name}» من المعرض؟`)) return
    try { await deleteDoc(doc(db, 'fashionGallery', item.id)); setItems(current => current.filter(row => row.id !== item.id)); if (selected?.id === item.id) setSelected(null) }
    catch { setError('تعذر حذف القطعة. تحقق من صلاحيات المسؤول.') }
  }

  return <main className="fashion-gallery-page" dir="rtl">
    <header className="fg-header">
      <a className="fg-brand" href="/"><span className="fg-mark">V</span><span><b>VESTRA</b><small>FASHION GALLERY</small></span></a>
      <nav><a href="/">المختبر</a><a className="active" href="/fashion-gallery">المعرض</a></nav>
      <div className="fg-header-actions">{admin && <button className="fg-admin-btn" onClick={() => setFormOpen(v => !v)}><Plus size={16}/> إضافة قطعة</button>}<span>CREATIVE COLLECTION / 2026</span></div>
    </header>

    <section className="fg-hero">
      <div className="fg-hero-copy"><span className="fg-eyebrow"><i/> VESTRA · CURATED COLLECTION</span><h1>اكتشف القطعة.<br/><em>جرّب أسلوبك.</em></h1><p>مجموعة مختارة من التصميمات والقطع الإبداعية. استكشف التفاصيل واختر القطعة لتجربتها مباشرة بالكاميرا.</p><a href="#collection">استكشف المجموعة <ArrowLeft size={16}/></a></div>
      <div className="fg-hero-visual"><div className="fg-orbit fg-orbit-a"/><div className="fg-orbit fg-orbit-b"/><div className="fg-hero-label">FORM · TEXTURE · IDENTITY</div><div className="fg-hero-number">01<span> / V</span></div></div>
    </section>

    {formOpen && admin && <form className="fg-form" onSubmit={publish}>
      <div className="fg-form-head"><div><span>CURATION DESK</span><h2>إضافة قطعة للمعرض</h2></div><button type="button" onClick={() => setFormOpen(false)} aria-label="إغلاق"><X/></button></div>
      <div className="fg-form-grid"><label>اسم القطعة<input required maxLength={90} value={form.name} onChange={e => setForm({...form,name:e.target.value})} placeholder="مثلاً: فستان خطوط هندسية"/></label><label>التصنيف<select value={form.category} onChange={e => setForm({...form,category:e.target.value})}>{CATEGORIES.filter(x=>x!=='الكل').map(x=><option key={x}>{x}</option>)}</select></label><label className="fg-description">الوصف<textarea rows="2" maxLength={500} value={form.description} onChange={e=>setForm({...form,description:e.target.value})} placeholder="نبذة عن الفكرة والخامة والتفاصيل..."/></label><label className="fg-file"><ImagePlus/><span>{file?.name || 'اختيار صورة واضحة للقطعة (حتى 10MB)'}</span><input ref={fileRef} type="file" accept="image/*" onChange={e=>setFile(e.target.files?.[0]||null)} required/></label></div>
      <button className="fg-publish" disabled={saving || !file}>{saving ? <LoaderCircle className="fg-spin"/> : <Check/>}{saving ? 'جارٍ النشر...' : 'نشر القطعة في المعرض'}</button>
    </form>}

    <section className="fg-collection" id="collection">
      <div className="fg-section-title"><div><span>THE COLLECTION</span><h2>قطع تستحق أن تُرى.</h2><p>تصفح المجموعة واكتشف التصميم الأقرب لذوقك.</p></div><strong>{String(visible.length).padStart(2,'0')} <small>PIECES</small></strong></div>
      <div className="fg-toolbar"><div className="fg-search"><Search size={17}/><input value={queryText} onChange={e=>setQueryText(e.target.value)} placeholder="ابحث عن قطعة أو تصميم..."/></div><div className="fg-categories">{CATEGORIES.map(item=><button key={item} className={category===item?'active':''} onClick={()=>setCategory(item)}>{item}</button>)}</div></div>
      {error && <p className="fg-error" role="alert">{error}</p>}
      {loading ? <div className="fg-empty"><LoaderCircle className="fg-spin"/> جارٍ تجهيز المجموعة...</div> : visible.length ? <div className="fg-grid">{visible.map((item,index)=><article className="fg-card" key={item.id} style={{'--card-index':index}}><button className="fg-card-image" onClick={()=>setSelected(item)}><img src={item.imageUrl} alt={item.name} loading="lazy"/><span>اكتشف القطعة <ArrowLeft size={14}/></span></button><div className="fg-card-info"><div><small>{item.category || 'VESTRA DESIGN'}</small><h3>{item.name}</h3></div><button onClick={()=>setSelected(item)} aria-label={`تفاصيل ${item.name}`}><ArrowLeft size={18}/></button></div></article>)}</div> : <div className="fg-empty"><Shirt size={30}/><strong>المجموعة في انتظار إبداعاتها الأولى</strong><span>ستظهر هنا القطع التي ينشرها فريق VESTRA.</span></div>}
    </section>
    <footer className="fg-footer"><span>VESTRA <b>ART LAB</b></span><small>DESIGNED TO EXPLORE · MADE TO CREATE</small><a href="/">العودة إلى المختبر <ArrowRight size={14}/></a></footer>

    {selected && <div className="fg-modal-backdrop" onClick={()=>setSelected(null)}><section className="fg-detail" role="dialog" aria-modal="true" onClick={e=>e.stopPropagation()}><button className="fg-detail-close" onClick={()=>setSelected(null)} aria-label="إغلاق"><X/></button><div className="fg-detail-image"><img src={selected.imageUrl} alt={selected.name}/></div><div className="fg-detail-copy"><span>VESTRA SELECTED PIECE · {selected.category}</span><h2>{selected.name}</h2><p>{selected.description || 'قطعة من مجموعة VESTRA الإبداعية.'}</p><div className="fg-detail-note"><ShieldCheck size={17}/> صورة القطعة ستُحمّل تلقائياً في استوديو التجربة.</div><button className="fg-try-btn" onClick={()=>onTryOn?.(selected)}><Camera size={17}/> جرّب افتراضياً <ArrowLeft size={16}/></button>{admin && <button className="fg-delete" onClick={()=>remove(selected)}><Trash2 size={14}/> حذف من المعرض</button>}</div></section></div>}
  </main>
}
