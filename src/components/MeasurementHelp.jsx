import { useEffect, useState } from 'react'

// A pattern is only as good as the measurements typed into it, and a number alone
// never says where the tape goes. Each field carries a short illustrated note: a
// schematic body with the tape line drawn on it, the practical range, and the
// sentence that tells a beginner exactly where to hold the tape.
export const MEASUREMENT_GUIDE = {
  bust: { zone: 'bust', how: 'حول أوسع جزء من الصدر، والشريط أفقي ومارّ تحت الإبط من تحت الذراع ومن الخلف. خدي النفس الطبيعي من غير ما تشدي الشريط.', tip: 'لو النتيجة رقم فردي، قرّبي لأقرب نصف سنتيمتر.' },
  waist: { zone: 'waist', how: 'حول أضيق جزء من الوسط، عادةً فوق السرة بحوالي 2-3 سم. الشريط أفقي ومشدود بالراحة من غير ما تشدّي البطن.', tip: 'الشريط المايل بيطلع أكبر من الحقيقي.' },
  hip: { zone: 'hip', how: 'حول أوسع جزء من الأرداف، والشريط أفقي ومستوى على أعرض نقطة، والرجلين مضمومين.', tip: 'قيسي على الملابس الداخلية العادية مش على بنطلون سميك.' },
  shoulder: { zone: 'shoulder', how: 'من نقطة الكتف عند نهاية عظمة الترقوة لآخر نقطة في الكتف التاني، من ورا، على خط مستقيم.', tip: 'ده عرض الكتف، مش محيط.' },
  backLength: { zone: 'backLength', how: 'من عظمة الرقبة اللي في آخر الرقبة من ورا (أعلى فقرة ظاهرة) لخط الوسط، على طول العمود الفقري.', tip: 'الرقم ده بيحدد مكان خط الوسط في الباترون.' },
  skirtLength: { zone: 'skirtLength', how: 'من خط الوسط لتحت لطول الجيبة المطلوب: فوق الركبة، عند الركبة، أو تحت الركبة.', tip: 'قيسي وإنتي واقفة، والرقم بيتقاس على الجنب.' },
  sleeveLength: { zone: 'sleeveLength', how: 'من نقطة الكتف، فوق الذراع المثنية شوية، لحد طول الكم المطلوب: نص العضد للكم القصير، الرسغ للكم الطويل.', tip: 'الذراع لازم تكون مرتخية على الجنب مش مرفوعة.' },
  bicep: { zone: 'bicep', how: 'حول أوسع جزء من العضد (أعلى الذراع)، والذراع مرتخية على الجنب.', tip: 'لو الكم ضيق هنا، الذراع مش هتتحرك براحتها.' },
  trouserLength: { zone: 'trouserLength', how: 'من خط الوسط على الجنب لحد الكعب، وإنتي واقفة من غير حزام.', tip: 'قيسي من غير كعب لو البنطلون مش بيتلبس بكعب.' },
  rise: { zone: 'rise', how: 'من خط الوسط من قدام لحد خط الجلسة (تحت الأرداف)، وإنتي قاعدة على كرسي مستوي.', tip: 'ده اللي بيحدد ارتفاع الحجر، وبيفرق بين بنطلون مريح وضيق.' },
  armholeDepth: { zone: 'armholeDepth', how: 'من أعلى نقطة الكتف لتحت لحد مستوى الإبط، على طول الجنب، والشريط تحت الإبط مباشرة.', tip: 'لو الرقم كبير، حردة الكم تبقى واسعة وبتوريكي اللي تحتها.' },
  neckWidth: { zone: 'neckWidth', how: 'عرض فتحة الرقبة المطلوبة في الباترون، من يمين الرقبة لشمالها عند قاعدة الرقبة.', tip: 'ده مش محيط الرقبة، ده عرض الفتحة.' },
  frontNeckDepth: { zone: 'frontNeckDepth', how: 'من قاعدة الرقبة من قدام لتحت، لعمق فتحة الرقبة اللي تحبيها (V أو دائرية).', tip: 'العمق بيأثر على السترة والاحتشام، اختاريه بعناية.' },
  backNeckDepth: { zone: 'backNeckDepth', how: 'من قاعدة الرقبة من ورا لتحت، وعادةً بيكون صغير (1-3 سم) عشان الرقبة تفضل مرتفعة من ورا.', tip: 'لو زاد عن 5 سم، الفستان بيقع من على الكتف.' },
  bustPoint: { zone: 'bustPoint', how: 'من أعلى الكتف لحد أعلى نقطة في الصدر، مع المسافة بين النقطتين في نفس الوقت.', tip: 'ده اللي بيحدد مكان بنسة الصدر واتجاهها.' },
  ease: { zone: 'ease', how: 'الزيادة اللي بتتضاف على محيط الجسم في الباترون عشان تتحركي وتتنفسي، مش مقاس جسم.', tip: 'الفستان الضيق بياخد 2-4 سم، والواسع 8-10 سم.' },
  seam: { zone: 'seam', how: 'البدل اللي بيتضاف حوالين حدود القطعة للخياطة، وبيتقص بعد التجربة.', tip: '1.5 سم بدل قياسي، و2-3 سم في القصات اللي هتتظبط.' },
  dartWidth: { zone: 'dartWidth', how: 'عرض فتحة بنسة الصدر عند خط الوسط، والعمق اللي بيدخل جوه القطعة.', tip: 'بنسة أوسع من 3.5 سم بتحتاج تنقسم لبنسة أو اتنين.' },
  dartLength: { zone: 'dartLength', how: 'طول بنسة الصدر من خط الوسط لحد رأس البنسة عند نقطة الصدر.', tip: 'رأس البنسة بيتوقف قبل نقطة الصدر بـ 2 سم.' },
  waistDart: { zone: 'waistDart', how: 'عرض بنسة الوسط في قطعة الصدر، وهي اللي بتخلي القطعة تمسك عند الوسط.', tip: 'مجموع بنسات الوسط بيساوي الفرق بين الصدر والوسط.' },
  skirtDart: { zone: 'skirtDart', how: 'عرض بنسة الوسط في قطعة الجيبة، وبتتوزع على قدام وورا.', tip: 'لو الفرق كبير، وزّعي على بنستين في كل ناحية.' },
}

const BODY = {
  head: <circle cx="50" cy="13" r="8" />,
  neck: <path d="M46 21 L46 25 M54 21 L54 25" />,
  shoulders: <path d="M32 26 L68 26" />,
  arms: <path d="M32 26 L25 52 L27 78 M68 26 L75 52 L73 78" />,
  torso: <path d="M32 26 L36 58 L34 88 L66 88 L64 58 L68 26" />,
  legs: <path d="M40 88 L41 150 M60 88 L59 150" />,
  centre: <path d="M50 26 L50 88" strokeDasharray="2 2" />,
}

const marks = zone => {
  const line = (x1, y1, x2, y2) => <line x1={x1} y1={y1} x2={x2} y2={y2} />
  switch (zone) {
    case 'bust': return <g>{line(33, 42, 67, 42)}<circle cx="50" cy="42" r="1.6" /></g>
    case 'waist': return line(36, 58, 64, 58)
    case 'hip': return line(34, 88, 66, 88)
    case 'shoulder': return <g>{line(32, 26, 68, 26)}<circle cx="32" cy="26" r="1.4" /><circle cx="68" cy="26" r="1.4" /></g>
    case 'backLength': return line(50, 22, 50, 58)
    case 'skirtLength': return line(50, 58, 50, 118)
    case 'sleeveLength': return line(30, 27, 26, 78)
    case 'bicep': return line(24, 36, 32, 36)
    case 'trouserLength': return line(44, 58, 42, 150)
    case 'rise': return line(50, 58, 50, 88)
    case 'armholeDepth': return line(33, 26, 33, 46)
    case 'neckWidth': return line(44, 22, 56, 22)
    case 'frontNeckDepth': return line(50, 22, 50, 36)
    case 'backNeckDepth': return line(50, 22, 50, 28)
    case 'bustPoint': return <g>{line(50, 26, 50, 42)}{line(50, 42, 58, 42)}<circle cx="58" cy="42" r="1.6" /></g>
    case 'ease': return <path d="M28 26 L32 58 L30 90 L70 90 L68 58 L72 26" strokeDasharray="3 2" fill="none" />
    case 'seam': return <path d="M36 58 L34 88" strokeDasharray="2 1.5" fill="none" />
    default: return <g>{line(44, 58, 50, 74)}{line(50, 74, 56, 58)}</g>
  }
}

function Diagram({ zone }) {
  return (
    <svg className="vestra-measure-diagram" viewBox="0 0 100 160" role="img" aria-label="رسم توضيحي لمكان أخذ القياس">
      <g fill="none" stroke="#9fb3a6" strokeWidth="1.1" strokeLinejoin="round" strokeLinecap="round">
        {Object.values(BODY)}
      </g>
      <g fill="#d2683f" stroke="#d2683f" strokeWidth="1.6" strokeLinecap="round">{marks(zone)}</g>
    </svg>
  )
}

export default function MeasurementHelp({ field, label, range }) {
  const [open, setOpen] = useState(false)
  const guide = MEASUREMENT_GUIDE[field]
  useEffect(() => {
    if (!open) return undefined
    const close = event => { if (event.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [open])
  if (!guide) return null
  const [min, max] = Array.isArray(range) ? range : []
  return (
    <>
      <button
        type="button"
        className="vestra-measure-help"
        aria-label={'شرح قياس ' + label}
        aria-expanded={open}
        onClick={event => { event.preventDefault(); event.stopPropagation(); setOpen(value => !value) }}
      >؟</button>
      {open && (
        <div className="vestra-measure-help-overlay" role="dialog" aria-modal="true" aria-label={'شرح قياس ' + label} onClick={() => setOpen(false)}>
          <div className="vestra-measure-help-card" onClick={event => event.stopPropagation()}>
            <header>
              <strong>{label}</strong>
              <button type="button" aria-label="إغلاق" onClick={() => setOpen(false)}>×</button>
            </header>
            <div className="vestra-measure-help-body">
              <Diagram zone={guide.zone} />
              <div>
                <p>{guide.how}</p>
                {guide.tip && <p className="vestra-measure-help-tip">{guide.tip}</p>}
                {Number.isFinite(min) && Number.isFinite(max) && (
                  <p className="vestra-measure-help-range">المدى العملي: <strong>{min} - {max}</strong> سم</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
