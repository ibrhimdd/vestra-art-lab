import { PATTERN_MEASUREMENT_RANGES, findInvalidRequiredMeasurements } from './patternEngineering.js'

export const AI_PATTERN_PIECES = Object.freeze({
  front: { id: 'front', name: 'صدر أمامي', group: 'bodice' },
  back: { id: 'back', name: 'صدر خلفي', group: 'bodice' },
  'skirt-front': { id: 'skirt-front', name: 'تنورة أمامية', group: 'skirt' },
  'skirt-back': { id: 'skirt-back', name: 'تنورة خلفية', group: 'skirt' },
  sleeve: { id: 'sleeve', name: 'كم أساسي', group: 'sleeve' },
  'trouser-front': { id: 'trouser-front', name: 'بنطلون أمامي', group: 'trouser' },
  'trouser-back': { id: 'trouser-back', name: 'بنطلون خلفي', group: 'trouser' },
})

const numberOrNull = value => value === '' || value == null || !Number.isFinite(Number(value)) ? null : Number(value)

/**
 * Detects unusual relationships without pretending that one body proportion is
 * universally correct. These are review prompts, not automatic measurement edits.
 */
export function detectMeasurementConflicts(measurements = {}) {
  const bust = numberOrNull(measurements.bust)
  const waist = numberOrNull(measurements.waist)
  const hip = numberOrNull(measurements.hip)
  const warnings = []

  if (bust != null && waist != null && bust + 10 < waist) {
    warnings.push({
      code: 'bust-below-waist',
      severity: 'review',
      fields: ['bust', 'waist'],
      message: 'محيط الصدر أقل من محيط الوسط بأكثر من 10 سم؛ راجع طريقة القياس أو القيم المدخلة.',
      suggestion: 'أعد قياس الصدر والوسط بشريط القياس، وتأكد أن القياسين بالمحيط الكامل وبالسنتيمتر.',
    })
  }
  if (hip != null && waist != null && hip + 10 < waist) {
    warnings.push({
      code: 'hip-below-waist',
      severity: 'review',
      fields: ['hip', 'waist'],
      message: 'محيط الأرداف أقل من محيط الوسط بأكثر من 10 سم؛ قد يكون ذلك صحيحًا لبعض الأجسام لكنه يستحق المراجعة.',
      suggestion: 'تحقق من موضع قياس الأرداف والوسط قبل اعتماد الباترون.',
    })
  }
  if (bust != null && hip != null && Math.abs(bust - hip) > 45) {
    warnings.push({
      code: 'bust-hip-gap',
      severity: 'review',
      fields: ['bust', 'hip'],
      message: 'الفرق بين محيط الصدر والأرداف كبير نسبيًا.',
      suggestion: 'راجع القياسين، ثم اضبط الباترون على شكل الجسم الفعلي إذا تأكدت من صحتهما.',
    })
  }
  return warnings
}

export function validateAiPatternProposal(proposal = {}) {
  const errors = []
  const allowedIds = new Set(Object.keys(AI_PATTERN_PIECES))
  const pieces = Array.isArray(proposal.pieces) ? proposal.pieces : []
  if (!pieces.length && proposal.requirePieces !== false) errors.push('لم يقترح المساعد أي قطع باترون.')
  const seenPieceIds = new Set()
  const normalizedPieces = pieces.flatMap(piece => {
    const id = String(piece?.id || '')
    if (!allowedIds.has(id)) {
      errors.push(`معرّف قطعة غير مدعوم: ${id || 'فارغ'}`)
      return []
    }
    if (seenPieceIds.has(id)) {
      errors.push(`تم تكرار قطعة الباترون ${id}. اجمع كمية القص في سجل واحد.`)
      return []
    }
    seenPieceIds.add(id)
    const quantity = Number(piece.quantity ?? 1)
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
      errors.push(`كمية القص غير صالحة للقطعة ${id}.`)
      return []
    }
    return [{
      id,
      name: AI_PATTERN_PIECES[id].name,
      quantity,
      cutOnFold: piece.cutOnFold === true,
    }]
  })

  const measurements = {}
  const proposedMeasurements = proposal.measurements && typeof proposal.measurements === 'object'
    ? proposal.measurements : {}
  for (const [field, value] of Object.entries(proposedMeasurements)) {
    if (!(field in PATTERN_MEASUREMENT_RANGES)) continue
    const numeric = numberOrNull(value)
    const range = PATTERN_MEASUREMENT_RANGES[field]
    if (numeric == null || numeric < range[0] || numeric > range[1]) {
      errors.push(`القياس ${field} خارج النطاق المسموح (${range[0]}–${range[1]} سم).`)
      continue
    }
    measurements[field] = numeric
  }

  const fabric = proposal.fabric && typeof proposal.fabric === 'object' ? proposal.fabric : null
  if (proposal.requireFabric === true && (!fabric || !String(fabric.type || '').trim() || !String(fabric.grainDirection || '').trim())) {
    errors.push('توصية القماش واتجاه خيط النسيج مطلوبة لهذه المهمة.')
  }

  const required = Array.isArray(proposal.requiredMeasurements)
    ? proposal.requiredMeasurements.filter(field => field in PATTERN_MEASUREMENT_RANGES)
    : []
  const missingMeasurements = findInvalidRequiredMeasurements(measurements, required)
  return {
    valid: errors.length === 0,
    errors,
    pieces: normalizedPieces,
    measurements,
    requiredMeasurements: required,
    missingMeasurements,
    garmentType: String(proposal.garmentType || '').slice(0, 80),
    explanation: String(proposal.explanation || '').slice(0, 1800),
    warnings: Array.isArray(proposal.warnings) ? proposal.warnings.slice(0, 8).map(value => String(value).slice(0, 400)) : [],
    fabric: fabric ? {
      type: String(proposal.fabric.type || '').slice(0, 120),
      weight: String(proposal.fabric.weight || '').slice(0, 80),
      drape: String(proposal.fabric.drape || '').slice(0, 100),
      grainDirection: String(proposal.fabric.grainDirection || '').slice(0, 180),
      printDirection: String(proposal.fabric.printDirection || '').slice(0, 180),
      rationale: String(proposal.fabric.rationale || '').slice(0, 500),
      cautions: Array.isArray(proposal.fabric.cautions) ? proposal.fabric.cautions.slice(0, 5).map(value => String(value).slice(0, 250)) : [],
    } : null,
    sewingSteps: Array.isArray(proposal.sewingSteps) ? proposal.sewingSteps.slice(0, 12).map(value => String(value).slice(0, 400)) : [],
  }
}

/** A deterministic fallback guide based only on the pieces currently in the lab. */
export function buildSewingGuide(pieces = []) {
  const ids = new Set(pieces.map(piece => piece.id))
  const steps = []
  if (ids.has('front') && ids.has('back')) steps.push('جهّز الأمام والخلف، وانقل علامات البنَس ومراكز القطع، ثم نفّذ البنَس واضغطها بالمكواة.')
  if (ids.has('skirt-front') && ids.has('skirt-back')) steps.push('جهّز قطعتي التنورة الأمامية والخلفية، وثبّت البنَس، ثم أغلق الجانبين مع ترك فتحة السحاب إذا كانت مطلوبة.')
  if (ids.has('trouser-front') && ids.has('trouser-back')) steps.push('جهّز الأمام والخلف للبنطلون، وخِط الحجر الأمامي ثم الخلفي، وبعدها اجمع خطي الرجلين.')
  if (ids.has('sleeve') && (ids.has('front') || ids.has('back'))) steps.push('طابق علامات رأس الكم مع حردة الإبط، ثم ركّب الكم بعد إغلاق كتف وجانب الجسم وفق تصميم الكم.')
  if (ids.has('front') && ids.has('back')) steps.push('اجمع الكتفين ثم الجانبين، وراجع تطابق الحواف قبل التشطيب.')
  if (ids.size) steps.push('نفّذ التشطيب النهائي: الأساور أو الحواشي أو الحزام أو السحاب حسب التصميم، ثم اكْوِ الوصلات وافحص المقاس.')
  return steps
}
