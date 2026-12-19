import { lazy, Suspense, useMemo, useState } from 'react'
import { ArrowLeft, Check, RotateCcw, Shirt, Sparkles } from 'lucide-react'
import './FashionShowroomSection.css'

const Fashion3DStudio = lazy(() => import('./Fashion3DStudio'))

const categories = [
  { id: 'all', label: 'الكل' },
  { id: 'tops', label: 'قمصان وتيشيرتات' },
  { id: 'outerwear', label: 'جاكيتات' },
  { id: 'dresses', label: 'فساتين' },
  { id: 'bottoms', label: 'بناطيل وتنانير' },
]

const garments = [
  { id: 'tee-ivory', name: 'تيشيرت Essential', category: 'tops', kind: 'top', color: '#e9e3d7', tone: 'عاجي', price: 'قطن ناعم' },
  { id: 'shirt-sage', name: 'قميص Sage', category: 'tops', kind: 'top', color: '#87977d', tone: 'سيج', price: 'قصة مستقيمة' },
  { id: 'top-ink', name: 'بلوزة Ink', category: 'tops', kind: 'top', color: '#343b45', tone: 'فحمي', price: 'تصميم minimal' },
  { id: 'jacket-sand', name: 'جاكيت Sand', category: 'outerwear', kind: 'jacket', color: '#b9a487', tone: 'رملي', price: 'قصة واسعة' },
  { id: 'jacket-forest', name: 'جاكيت Forest', category: 'outerwear', kind: 'jacket', color: '#40574b', tone: 'أخضر غامق', price: 'ستايل حضري' },
  { id: 'jacket-black', name: 'جاكيت Noir', category: 'outerwear', kind: 'jacket', color: '#25282b', tone: 'أسود', price: 'كلاسيكي' },
  { id: 'dress-rose', name: 'فستان Rose', category: 'dresses', kind: 'dress', color: '#b77d79', tone: 'وردي ترابي', price: 'قصة انسيابية' },
  { id: 'dress-night', name: 'فستان Night', category: 'dresses', kind: 'dress', color: '#34313b', tone: 'ليلي', price: 'سهرة' },
  { id: 'dress-cream', name: 'فستان Cream', category: 'dresses', kind: 'dress', color: '#d9cbb5', tone: 'كريمي', price: 'قصة ناعمة' },
  { id: 'trousers-stone', name: 'بنطلون Stone', category: 'bottoms', kind: 'trousers', color: '#a99f8e', tone: 'حجري', price: 'قصة مستقيمة' },
  { id: 'trousers-denim', name: 'بنطلون Denim', category: 'bottoms', kind: 'trousers', color: '#52677e', tone: 'دنيم', price: 'كاجوال' },
  { id: 'skirt-olive', name: 'تنورة Olive', category: 'bottoms', kind: 'skirt', color: '#70785a', tone: 'زيتوني', price: 'قصة A-line' },
]

export default function FashionShowroomSection() {
  const [category, setCategory] = useState('all')
  const [selectedId, setSelectedId] = useState(garments[0].id)
  const selected = garments.find(item => item.id === selectedId) || garments[0]
  const visibleGarments = useMemo(() => category === 'all' ? garments : garments.filter(item => item.category === category), [category])

  const chooseCategory = id => {
    setCategory(id)
    if (id !== 'all') {
      const first = garments.find(item => item.category === id)
      if (first) setSelectedId(first.id)
    }
  }

  const reset = () => {
    setCategory('all')
    setSelectedId(garments[0].id)
  }

  const openCameraTryOn = () => {
    window.history.pushState({}, '', '/tools/virtual-try-on')
    window.dispatchEvent(new PopStateEvent('popstate'))
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  return <section className="section-block fashion-showroom" dir="rtl">
    <header className="showroom-hero">
      <div className="showroom-hero-copy">
        <span className="showroom-eyebrow">VESTRA FASHION · DIGITAL SHOWROOM</span>
        <h1>اكتشف إطلالتك، <em>بأسلوبك.</em></h1>
        <p>اختر قطعة من المجموعة وشاهدها على المانيكان ثلاثي الأبعاد. دوّر العرض واستكشف تفاصيل التصميم قبل تجربة الكاميرا.</p>
        <div className="showroom-hero-meta"><span><i/> {garments.length} تصميم تجريبي</span><span>3D FITTING EXPERIENCE</span></div>
      </div>
      <div className="showroom-hero-mark">VF<span>01</span></div>
    </header>

    <div className="showroom-workspace">
      <div className="showroom-stage">
        <div className="showroom-stage-top"><span>01 / LIVE MANNEQUIN</span><span className="showroom-live"><i/> معاينة مباشرة</span></div>
        <div className="showroom-model">
          <Suspense fallback={<div className="showroom-loading"><span className="showroom-spinner"/> جارٍ تجهيز المانيكان ثلاثي الأبعاد...</div>}>
            <Fashion3DStudio key={selected.kind} layers={[]} designName={selected.name} showroomGarment={selected.kind} showroomColor={selected.color}/>
          </Suspense>
          <div className="showroom-selected-label"><span>SELECTED LOOK</span><strong>{selected.name}</strong><small>{selected.tone} · {selected.price}</small></div>
        </div>
        <div className="showroom-stage-footer"><span>اسحب المانيكان للتدوير والتقريب</span><button type="button" onClick={reset}><RotateCcw size={15}/> إعادة الضبط</button></div>
      </div>

      <aside className="showroom-info">
        <span className="showroom-eyebrow">THE CURRENT SELECTION</span>
        <div className="showroom-current-swatch" style={{ '--garment-color': selected.color }}><div className={'showroom-garment-shape ' + selected.kind}/><span>VESTRA<br/>COLLECTION</span></div>
        <h2>{selected.name}</h2>
        <p>{selected.price} بتفاصيل بسيطة وخامة مختارة لتجربة العرض.</p>
        <div className="showroom-detail-row"><span>اللون</span><strong><i style={{ background: selected.color }}/> {selected.tone}</strong></div>
        <div className="showroom-detail-row"><span>الفئة</span><strong>{categories.find(item => item.id === selected.category)?.label}</strong></div>
        <button className="showroom-camera-btn" type="button" onClick={openCameraTryOn}>جرّب بالكاميرا <ArrowLeft size={17}/></button>
        <small className="showroom-note"><Sparkles size={14}/> هذه مجموعة عرض أولية؛ يمكن للإدارة إضافة صور وقطع حقيقية لاحقًا.</small>
      </aside>
    </div>

    <div className="showroom-catalog">
      <div className="showroom-catalog-heading"><div><span className="showroom-eyebrow">CURATED SELECTION</span><h2>اختَر قطعتك</h2></div><span>{visibleGarments.length} قطعة</span></div>
      <div className="showroom-categories" role="tablist" aria-label="تصنيفات الملابس">
        {categories.map(item => <button key={item.id} type="button" role="tab" aria-selected={category === item.id} className={category === item.id ? 'active' : ''} onClick={() => chooseCategory(item.id)}>{item.label}</button>)}
      </div>
      <div className="showroom-product-strip">
        {visibleGarments.map((item, index) => <button key={item.id} type="button" className={'showroom-product ' + (selectedId === item.id ? 'selected' : '')} onClick={() => setSelectedId(item.id)} aria-pressed={selectedId === item.id}>
          <span className="showroom-product-number">0{index + 1}</span>
          <span className={'showroom-product-art ' + item.kind} style={{ '--garment-color': item.color }}><i/></span>
          <span className="showroom-product-copy"><strong>{item.name}</strong><small>{item.tone} · {item.price}</small></span>
          <span className="showroom-product-check">{selectedId === item.id ? <Check size={15}/> : <Shirt size={15}/>}</span>
        </button>)}
      </div>
    </div>
  </section>
}
