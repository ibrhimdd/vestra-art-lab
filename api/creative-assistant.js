import { validateAiPatternProposal } from '../src/fashion/patternAi.js'

const MAX_TEXT = 6000

function clean(value, max = 1200) {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

async function verifyFirebaseToken(req) {
  const authorization = req.headers.authorization || ''
  const idToken = authorization.startsWith('Bearer ') ? authorization.slice(7) : ''
  const firebaseApiKey = process.env.VITE_FIREBASE_API_KEY
  if (!idToken || !firebaseApiKey) return false

  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseApiKey)}`,
    {
      method: 'POST',
      signal: AbortSignal.timeout(8000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    },
  )
  if (!response.ok) return false
  const identity = await response.json()
  return Boolean(identity.users?.[0]?.localId)
}

function buildPrompt(payload) {
  if (payload.mode === 'idea') {
    const field = clean(payload.field, 80)
    const style = clean(payload.style, 80)
    const topic = clean(payload.topic, 300)
    return {
      system: 'أنت مساعد إبداعي أكاديمي متخصص في مجالات كلية التربية النوعية: الملابس والنسيج، التربية الفنية، التصميم الرقمي، والفنون الزخرفية. أجب بالعربية الواضحة وبشكل عملي. لا تدّعِ أنك أنشأت صورة أو ملفاً. قدّم فكرة أصلية قابلة للتنفيذ.',
      user: `أنشئ مقترح مشروع إبداعي وفق البيانات التالية:
المجال: ${field}
الأسلوب: ${style}
الموضوع أو الكلمات المفتاحية: ${topic || 'اقترح موضوعاً مناسباً'}

اكتب النتيجة بهذا الترتيب:
1) عنوان جذاب
2) الفكرة والهدف
3) مصدر الإلهام والمرجع البصري
4) لوحة ألوان مقترحة
5) خامات أو أدوات مناسبة
6) خطوات تنفيذ عملية من 5 مراحل
7) لمسة ابتكارية تميز المشروع
8) معايير بسيطة لتقييم النموذج الأولي

اجعل المقترح محدداً وغير عام، ومناسباً لمشروع طالب جامعي.`,
    }
  }

  if (payload.mode === 'critique') {
    const field = clean(payload.field, 80)
    const brief = clean(payload.brief, 1500)
    const stage = clean(payload.stage, 80) || 'مراجعة التصميم النهائي'
    const context = clean(payload.context, 1800)
    const metrics = payload.metrics && typeof payload.metrics === 'object' ? payload.metrics : {}
    const safeMetrics = {
      dimensions: clean(metrics.dimensions, 40),
      ratio: clean(metrics.ratio, 20),
      brightness: clean(metrics.brightness, 30),
      contrast: clean(metrics.contrast, 30),
      colors: Array.isArray(metrics.colors) ? metrics.colors.slice(0, 6).map(v => clean(v, 12)) : [],
    }
    return {
      system: 'أنت ناقد تصميم ومعلّم فنون داعم. قدّم ملاحظات بناءة ومتوازنة بالعربية. فرّق بوضوح بين القياسات التقنية الموضوعية والانطباعات الفنية التي تحتاج إلى رؤية العمل كاملاً. لا تختلق تفاصيل غير موجودة.',
      user: `راجع العمل التالي مراجعة إرشادية:
المجال: ${field || 'غير محدد'}
وصف صاحب العمل: ${brief || 'لم يضف وصفاً'}
القياسات التقنية المتاحة: ${JSON.stringify(safeMetrics)}

قدّم:
- نقاط قوة محتملة مدعومة بالبيانات
- 3 فرص تحسين محددة
- اقتراح تجربة أو تعديل واحد قابل للتنفيذ
- 3 أسئلة تساعد الطالب على تطوير رؤيته

نبّه إلى أن القياسات وحدها لا تكفي للحكم على جودة العمل الفني.`,
    }
  }


  if (payload.mode === 'pattern') {
    const action = ['design', 'measurements', 'analyze', 'sewing', 'fabric'].includes(payload.action) ? payload.action : 'analyze'
    const brief = clean(payload.brief, 1800)
    const bodyDescription = clean(payload.bodyDescription, 500)
    const sizeLabel = clean(payload.sizeLabel, 40)
    const currentMeasurements = payload.measurements && typeof payload.measurements === 'object' ? payload.measurements : {}
    const currentPieces = Array.isArray(payload.currentPieces)
      ? payload.currentPieces.slice(0, 20).map(piece => ({
        id: clean(piece?.id, 60),
        name: clean(piece?.name, 80),
        kind: clean(piece?.kind, 40),
      }))
      : []
    const safeMeasurements = Object.fromEntries(Object.entries(currentMeasurements)
      .filter(([key, value]) => /^[a-zA-Z]+$/.test(key) && (typeof value === 'number' || typeof value === 'string'))
      .slice(0, 24)
      .map(([key, value]) => [key, clean(String(value), 20)]))
    const task = {
      design: 'استخرج نوع قطعة الملابس والقطع الأساسية المطلوبة لبناء باترون أولي.',
      measurements: 'اقترح قياسات جسم أولية من الوصف والطول والمقاس الجاهز. لا تخترع قياسات دقيقة كأنها قياس فعلي؛ وضّح أنها تقديرات تحتاج تأكيد الطالب.',
      analyze: 'حلل التصميم من الوصف أو الصورة، وحدد نوع القطعة والقطع المطلوبة والباترون الأقرب، مع تفسير بصري/بنائي واضح.',
      sewing: 'اكتب خطوات القص والخياطة اعتماداً فقط على القطع الحالية المعروضة، ولا تضف خطوات تخص قطعاً غير موجودة.',
      fabric: 'اقترح نوع القماش ووزنه ودرجة الانسدال المناسبة لنوع القطعة، واشرح اتجاه خيط النسيج الطولي والعرضي واتجاه النقشة/الوبر إن وجد. وضّح بدائل مناسبة وتحذيرات الانكماش والشفافية والتمدد. لا تفترض أن اتجاه النقشة هو نفسه اتجاه خيط النسيج.',
    }[action]
    return {
      system: 'أنت مهندس باترون ومعلّم ملابس ونسيج داخل VESTRA. أجب بالعربية. لا تدّعِ دقة صناعية. أخرج JSON صالحاً فقط دون Markdown أو نص خارجه، بالشكل: {"requirePieces":true,"requireFabric":true,"garmentType":"...","pieces":[{"id":"front|back|skirt-front|skirt-back|sleeve|trouser-front|trouser-back","quantity":1,"cutOnFold":false}],"measurements":{"bust":92},"requiredMeasurements":["bust"],"explanation":"...","warnings":["..."],"fabric":{"type":"...","weight":"...","drape":"...","grainDirection":"...","printDirection":"...","rationale":"...","cautions":["..."]},"sewingSteps":["..."]}. استخدم فقط معرّفات القطع المحددة. كل القياسات بالسنتيمتر وداخل الحدود العملية: bust 50-180, waist 40-160, hip 55-190, shoulder 25-60, backLength 25-60, skirtLength 20-120, sleeveLength 20-80, bicep 15-60, trouserLength 50-130, rise 15-45, armholeDepth 10-35, neckWidth 5-20, frontNeckDepth 3-30, backNeckDepth 1-20, bustPoint 15-40, ease 0-20, seam 0-5, dartWidth/waistDart/skirtDart 0-10, dartLength 0-40. لا تُرجع قياساً خارج هذه الحدود. إذا نقصت البيانات، اترك القياس غير موجود في measurements واذكره في requiredMeasurements أو warnings. لا تعدّل المقاسات الحالية بصمت.',
      user: `المهمة: ${task}
الوصف: ${brief || 'لا يوجد وصف نصي.'}
وصف الجسم: ${bodyDescription || 'غير متاح'}
المقاس الجاهز: ${sizeLabel || 'غير محدد'}
المقاسات الحالية: ${JSON.stringify(safeMeasurements)}
القطع الموجودة حالياً: ${JSON.stringify(currentPieces)}
في مهمتي measurements وsewing وfabric اجعل requirePieces=false وpieces=[]، وفي design وanalyze اجعل requirePieces=true. اجعل requireFabric=true في design وanalyze وfabric، وإلا false. أعد توصية fabric كاملة متى كانت المهمة design أو analyze أو fabric، وإلا اجعلها null. أعد JSON وفق المخطط، وفسّر الاختيارات والقيود بوضوح.`,
    }
  }

  return null
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  try {
    const authenticated = await verifyFirebaseToken(req)
    if (!authenticated) return res.status(401).json({ error: 'سجّل الدخول أولاً لاستخدام المساعد الذكي.' })

    const payload = req.body && typeof req.body === 'object' ? req.body : {}
    const prompt = buildPrompt(payload)
    if (!prompt) return res.status(400).json({ error: 'نوع الطلب غير مدعوم.' })

    const apiKey = process.env.AI_GATEWAY_API_KEY || process.env.AI_API_KEY
    const model = process.env.AI_MODEL
    const baseUrl = process.env.AI_BASE_URL || (process.env.AI_GATEWAY_API_KEY
      ? 'https://ai-gateway.vercel.sh/v1'
      : '')
    if (!apiKey || !model || !baseUrl) {
      return res.status(503).json({ error: 'المساعد الذكي غير مهيأ بعد. أضف إعدادات مزود الذكاء الاصطناعي في Vercel.' })
    }

    const endpoint = `${baseUrl.replace(/\/+$/, '')}/chat/completions`
    const imageData = typeof payload.imageData === 'string' ? payload.imageData : ''
    let userContent = prompt.user.slice(0, MAX_TEXT)
    if (imageData) {
      const match = imageData.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/)
      if (!match || imageData.length > 5_500_000) {
        return res.status(400).json({ error: 'صيغة الصورة غير مدعومة أو حجمها كبير. استخدم JPEG أو PNG أو WEBP بحجم أقل.' })
      }
      userContent = [
        { type: 'text', text: userContent },
        { type: 'image_url', image_url: { url: imageData, detail: 'high' } },
      ]
    }
    const messages = [
      { role: 'system', content: prompt.system },
      { role: 'user', content: userContent },
    ]

    // Gemini can temporarily return 503 when model capacity is busy.
    // Retry briefly, then use a lighter Gemini fallback before returning an error.
    const configuredFallbacks = (process.env.AI_FALLBACK_MODELS || '')
      .split(',')
      .map(value => value.trim())
      .filter(Boolean)
    const legacyFallback = process.env.AI_FALLBACK_MODEL ? [process.env.AI_FALLBACK_MODEL] : []
    const defaultGeminiFallbacks = baseUrl.includes('generativelanguage.googleapis.com')
      ? ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']
      : []
    const modelsToTry = [...new Set([
      model,
      ...configuredFallbacks,
      ...legacyFallback,
      ...defaultGeminiFallbacks,
    ])].filter(Boolean)
    let lastStatus = 502
    let lastError = 'Unknown provider error'
    let lastModel = model

    // Bound every upstream call so a stalled provider cannot keep the Vercel
    // function alive until its platform timeout.
    for (const selectedModel of modelsToTry.slice(0, 3)) {
      lastModel = selectedModel
      let response
      let raw = ''
      let result = {}
      try {
        response = await fetch(endpoint, {
          method: 'POST',
          signal: AbortSignal.timeout(10000),
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model: selectedModel,
            messages,
            max_tokens: 1200,
          }),
        })
        raw = await response.text()
        try { result = raw ? JSON.parse(raw) : {} } catch { result = {} }
      } catch (error) {
        lastStatus = error?.name === 'TimeoutError' || error?.name === 'AbortError' ? 504 : 502
        lastError = error?.message || 'Network request failed'
        console.warn('AI provider attempt failed:', {
          model: selectedModel,
          status: lastStatus,
          error: String(lastError).slice(0, 250),
        })
        continue
      }

      if (response.ok) {
        const answer = result.choices?.[0]?.message?.content
        if (payload.mode === 'pattern') {
          const rawJson = typeof answer === 'string' ? answer.trim() : ''
          let proposal
          try { proposal = rawJson ? JSON.parse(rawJson) : null } catch { proposal = null }
          if (!proposal || typeof proposal !== 'object') {
            lastStatus = 502
            lastError = 'Provider returned invalid pattern JSON'
            continue
          }
          const validated = validateAiPatternProposal(proposal)
          if (!validated.valid) {
            lastStatus = 502
            lastError = validated.errors.join('; ')
            continue
          }
          return res.status(200).json({ text: validated.explanation, result: validated, model: selectedModel })
        }
        if (typeof answer === 'string' && answer.trim()) {
          return res.status(200).json({ text: answer.trim(), model: selectedModel })
        }
        lastStatus = 502
        lastError = 'Provider returned an empty response'
        continue
      }

      lastStatus = response.status
      lastError = result?.error?.message
        || result?.message
        || (raw ? raw.slice(0, 500) : 'Unknown provider error')

      if (![429, 500, 502, 503, 504].includes(response.status)) break
    }

    console.error('AI provider request failed after model fallback chain:', { model: lastModel, status: lastStatus, error: String(lastError).slice(0, 500) })
    return res.status(502).json({
      error: lastStatus === 429 || lastStatus === 503
        ? 'مزود الذكاء الاصطناعي مشغول حالياً. حاول مرة أخرى بعد قليل.'
        : 'تعذر الحصول على رد من مزود الذكاء الاصطناعي. راجع إعدادات المزود وحاول مرة أخرى.',
    })
  } catch (error) {
    console.error('Creative assistant failed:', error?.message || error)
    return res.status(500).json({ error: 'حدث خطأ غير متوقع أثناء تشغيل المساعد الذكي.' })
  }
}
