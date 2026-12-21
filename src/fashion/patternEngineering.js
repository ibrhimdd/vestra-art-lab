const finite = value => Number.isFinite(Number(value)) && Number(value) >= 0
const positive = value => finite(value) && Number(value) > 0

/** Practical teaching ranges in centimeters; these are validation guardrails, not a sizing standard. */
export const PATTERN_MEASUREMENT_RANGES = Object.freeze({
  bust: [50, 180], waist: [40, 160], hip: [55, 190], shoulder: [25, 60],
  backLength: [25, 60], skirtLength: [20, 120], sleeveLength: [20, 80],
  bicep: [15, 60], trouserLength: [50, 130], rise: [15, 45],
  armholeDepth: [10, 35], neckWidth: [5, 20], frontNeckDepth: [3, 30],
  backNeckDepth: [1, 20], bustPoint: [15, 40],
  ease: [0, 20], seam: [0, 5],
  dartWidth: [0, 10], waistDart: [0, 10], skirtDart: [0, 10],
  dartLength: [0, 40],
})

const isWithinMeasurementRange = (value, range) => {
  const numeric = Number(value)
  return Number.isFinite(numeric) && Array.isArray(range) && numeric >= range[0] && numeric <= range[1]
}

/** Returns required body measurements that are missing, non-numeric, or outside their practical range. */

export function estimateMarkerLayoutByOutline(pieces = [], options = {}) {
  const normalized = pieces.map(piece => {
    const points = piece.cutOutlinePoints || piece.polygonPoints || piece.outlinePoints
    if (!Array.isArray(points) || points.length < 3 || points.some(point =>
      !Number.isFinite(point.x) || !Number.isFinite(point.y)
    )) {
      throw new TypeError(`Piece ${piece.id || piece.pieceId || 'piece'} needs at least three finite cut-outline points.`)
    }
    const area = Math.abs(points.reduce((sum, point, index) => {
      const next = points[(index + 1) % points.length]
      return sum + point.x * next.y - next.x * point.y
    }, 0) / 2)
    if (!Number.isFinite(area) || area <= 0) {
      throw new TypeError(`Piece ${piece.id || piece.pieceId || 'piece'} has an invalid cut-outline area.`)
    }
    return { ...piece, outlineArea: area }
  })

  const rectangular = estimateMarkerLayout(normalized, options)
  const outlineArea = normalized.reduce((sum, piece) =>
    sum + piece.outlineArea * Number(piece.cutQuantity ?? 1), 0)
  const boundingBoxArea = rectangular.pieceArea
  return {
    ...rectangular,
    method: 'cut-outline-area-with-rectangular-placement',
    outlineArea: Number(outlineArea.toFixed(4)),
    boundingBoxArea: Number(boundingBoxArea.toFixed(4)),
    bboxUtilization: rectangular.utilization,
    utilization: rectangular.fabricArea > 0 ? Number((outlineArea / rectangular.fabricArea).toFixed(4)) : 0,
    isPolygonNested: false,
    isProductionMarker: false,
  }
}



const polygonBounds = points => ({
  minX: Math.min(...points.map(p => p.x)), maxX: Math.max(...points.map(p => p.x)),
  minY: Math.min(...points.map(p => p.y)), maxY: Math.max(...points.map(p => p.y)),
})
const polygonArea = points => Math.abs(points.reduce((sum,p,i)=>{const n=points[(i+1)%points.length];return sum+p.x*n.y-n.x*p.y},0)/2)
const cross2 = (a,b,c) => (b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x)
const onSegment = (a,b,p,t=1e-7) => Math.abs(cross2(a,b,p))<=t&&p.x>=Math.min(a.x,b.x)-t&&p.x<=Math.max(a.x,b.x)+t&&p.y>=Math.min(a.y,b.y)-t&&p.y<=Math.max(a.y,b.y)+t
const segmentsCross = (a,b,c,d) => {
  const ab1=cross2(a,b,c),ab2=cross2(a,b,d),cd1=cross2(c,d,a),cd2=cross2(c,d,b)
  return (ab1>1e-7&&ab2< -1e-7||ab1< -1e-7&&ab2>1e-7)&&(cd1>1e-7&&cd2< -1e-7||cd1< -1e-7&&cd2>1e-7)
}
const pointInPolygon = (point, polygon) => {
  let inside=false
  for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
    const a=polygon[i],b=polygon[j]
    if((a.y>point.y)!==(b.y>point.y)&&point.x<(b.x-a.x)*(point.y-a.y)/(b.y-a.y)+a.x)inside=!inside
  }
  return inside
}
const polygonsOverlap = (a,b) => {
  const ba=polygonBounds(a),bb=polygonBounds(b)
  if(ba.maxX<bb.minX-1e-7||bb.maxX<ba.minX-1e-7||ba.maxY<bb.minY-1e-7||bb.maxY<ba.minY-1e-7)return false
  for(let i=0;i<a.length;i++)for(let j=0;j<b.length;j++)if(segmentsCross(a[i],a[(i+1)%a.length],b[j],b[(j+1)%b.length]))return true
  return pointInPolygon(a[0],b)||pointInPolygon(b[0],a)
}
const pointSegmentDistance = (p,a,b) => {
  const dx=b.x-a.x,dy=b.y-a.y,l=dx*dx+dy*dy||1
  const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/l))
  return Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy)
}
const polygonDistance = (a,b) => {
  let min=Infinity
  for(const p of a)for(let j=0;j<b.length;j++)min=Math.min(min,pointSegmentDistance(p,b[j],b[(j+1)%b.length]))
  for(const p of b)for(let j=0;j<a.length;j++)min=Math.min(min,pointSegmentDistance(p,a[j],a[(j+1)%a.length]))
  return min
}

/**
 * Deterministic bottom-left polygon nesting. Coordinates are centimeters.
 * Rotation is restricted to 180 degrees; directional prints lock orientation.
 * This is an educational heuristic, not a production CAD/CAM marker.
 */
export function nestPatternPolygons(pieces = [], options = {}) {
  const fabricWidth=Number(options.fabricWidth),margin=Number(options.margin??0),gap=Number(options.gap??0)
  const allowHalfTurn=options.allowHalfTurn===true
  const printDirection=options.printDirection??'none'
  const grainPolicy=options.grainPolicy??'allow-180'
  const step=Math.max(0.25,Number(options.searchStep??1))
  if(!positive(fabricWidth)||!finite(margin)||!finite(gap)||!positive(step))throw new RangeError('Fabric width, margin, gap, or search step is invalid.')
  if(!['none','vertical','horizontal'].includes(printDirection))throw new TypeError('Unsupported print direction.')
  if(!['fixed','allow-180'].includes(grainPolicy))throw new TypeError('Unsupported grain policy.')
  const expanded=[]
  for(const piece of pieces){
    const points=piece.cutOutlinePoints
    const quantity=Number(piece.cutQuantity??1)
    if(!Array.isArray(points)||points.length<3||points.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y))||polygonArea(points)<=1e-7)throw new TypeError('Every piece needs a valid cut polygon.')
    if(!Number.isInteger(quantity)||quantity<1)throw new TypeError('Cut quantity must be a positive integer.')
    for(let copy=1;copy<=quantity;copy++)expanded.push({id:String(piece.id??piece.pieceId??'piece'),copy,points:points.map(p=>({...p}))})
  }
  expanded.sort((a,b)=>polygonArea(b.points)-polygonArea(a.points))
  const usableWidth=fabricWidth-2*margin
  if(usableWidth<=0)throw new RangeError('Margins leave no usable fabric width.')
  const placed=[],unplaced=[]
  for(const item of expanded){
    const orientations=[false]
    if(allowHalfTurn&&grainPolicy==='allow-180'&&printDirection==='none')orientations.push(true)
    let best=null
    for(const rotated of orientations){
      const raw=rotated?item.points.map(p=>({x:-p.x,y:-p.y})):item.points
      const bounds=polygonBounds(raw)
      const local=raw.map(p=>({x:p.x-bounds.minX,y:p.y-bounds.minY}))
      const w=bounds.maxX-bounds.minX,h=bounds.maxY-bounds.minY
      if(w>usableWidth+1e-7)continue
      const maxY=placed.length?Math.max(...placed.map(p=>p.y+p.height))+h+gap+step:margin
      for(let y=margin;y<=maxY+1e-7;y+=step){
        for(let x=margin;x+w<=fabricWidth-margin+1e-7;x+=step){
          const candidate=local.map(p=>({x:p.x+x,y:p.y+y}))
          let collision=false
          for(const other of placed){
            const bb=other.bounds,cb={minX:x,maxX:x+w,minY:y,maxY:y+h}
            if(cb.maxX<bb.minX-gap-1e-7||bb.maxX<cb.minX-gap-1e-7||cb.maxY<bb.minY-gap-1e-7||bb.maxY<cb.minY-gap-1e-7)continue
            if(polygonsOverlap(candidate,other.points)||polygonDistance(candidate,other.points)<gap-1e-7){collision=true;break}
          }
          if(!collision){if(!best||y<best.y-1e-7||(Math.abs(y-best.y)<=1e-7&&x<best.x-1e-7))best={id:item.id,copy:item.copy,x,y,width:w,height:h,rotated,points:candidate,bounds:{minX:x,maxX:x+w,minY:y,maxY:y+h}};break}
        }
        if(best)break
      }
    }
    if(best)placed.push(best);else unplaced.push({id:item.id,copy:item.copy})
  }
  const usedLength=placed.length?Math.max(...placed.map(p=>p.bounds.maxY))+margin:margin*2
  const outlineArea=expanded.reduce((sum,p)=>sum+polygonArea(p.points),0)
  const fabricArea=fabricWidth*usedLength
  return {method:'bottom-left-polygon-nesting-heuristic',placements:placed,unplaced,allPlaced:unplaced.length===0,fabricWidth,usedLength:Number(usedLength.toFixed(3)),outlineArea:Number(outlineArea.toFixed(4)),fabricArea:Number(fabricArea.toFixed(4)),utilization:fabricArea>0?Number((outlineArea/fabricArea).toFixed(4)):0,isPolygonNested:true,isProductionMarker:false,grainPolicy,printDirection,allowHalfTurn}
}

export function findInvalidRequiredMeasurements(measurements = {}, requiredFields = [], ranges = PATTERN_MEASUREMENT_RANGES) {
  return requiredFields.filter(field => {
    const value = measurements[field]
    return value === '' || value == null || !isWithinMeasurementRange(value, ranges[field] || [Number.MIN_VALUE, Infinity])
  })
}

/**
 * Validates the engineering fields currently supported by the VESTRA pattern
 * metadata adapter. Geometry remains SVG-based; this does not certify a pattern
 * for production.
 */
/** Build field-specific Arabic errors for required body measurements. */
export function buildRequiredMeasurementErrors(measurements = {}, requiredFields = [], fieldLabels = {}, ranges = PATTERN_MEASUREMENT_RANGES) {
  return Object.fromEntries(findInvalidRequiredMeasurements(measurements, requiredFields, ranges).map(field => {
    const value = measurements[field]
    const range = ranges[field]
    const message = value === '' || value == null || !Number.isFinite(Number(value))
      ? 'لازم يكون أكبر من صفر'
      : range
        ? `لازم يكون بين ${range[0]} و${range[1]} سم`
        : 'لازم يكون أكبر من صفر'
    return [field, `${fieldLabels[field] || field}: ${message}`]
  }))
}

/** Also validate optional constrained settings when the learner has entered a value. */
export function buildMeasurementErrors(measurements = {}, requiredFields = [], fieldLabels = {}, ranges = PATTERN_MEASUREMENT_RANGES, optionalFields = []) {
  const errors = buildRequiredMeasurementErrors(measurements, requiredFields, fieldLabels, ranges)
  optionalFields.forEach(field => {
    const value = measurements[field]
    if (value === '' || value == null) return
    if (!isWithinMeasurementRange(value, ranges[field])) {
      const [min, max] = ranges[field]
      errors[field] = `${fieldLabels[field] || field}: لازم يكون بين ${min} و${max} سم`
    }
  })
  return errors
}

/** Avoid presenting generated piece geometry as validated while required body measurements are invalid. */
export function getPatternPieceStatusLabel({ totalPieces = 0, invalidPieceCount = 0, hasInvalidMeasurements = false } = {}) {
  if (hasInvalidMeasurements) return 'مش بنحسب صلاحية القطع قبل تصحيح المقاسات'
  return `${Math.max(0, totalPieces - invalidPieceCount)} / ${totalPieces} قطع صالحة مبدئياً`
}

export function validatePatternPiece(piece = {}) {
  const errors = []
  if (!piece.pieceId && !piece.id) errors.push('missing-piece-id')
  if (typeof piece.path !== 'string' || !piece.path.trim()) errors.push('missing-svg-path')
  if (!positive(piece.width ?? piece.w)) errors.push('invalid-width')
  if (!positive(piece.height ?? piece.h)) errors.push('invalid-height')
  if (piece.seamAllowanceCm != null && !finite(piece.seamAllowanceCm)) errors.push('invalid-seam-allowance')
  if (piece.cutQuantity != null && (!Number.isInteger(Number(piece.cutQuantity)) || Number(piece.cutQuantity) < 1)) errors.push('invalid-cut-quantity')
  if (piece.unit && !['mm', 'cm', 'in'].includes(piece.unit)) errors.push('unsupported-unit')
  const grainline = piece.grainline
  if (grainline && ![grainline.x1, grainline.y1, grainline.x2, grainline.y2].every(Number.isFinite)) {
    errors.push('invalid-grainline')
  }
  return { valid: errors.length === 0, errors }
}

export function getPieceEngineeringFieldErrors({ cutQuantity, seamAllowanceCm, maxCutQuantity = 20, maxSeamAllowanceCm = 10 } = {}) {
  const errors = { cutQuantity: null, seamAllowanceCm: null }
  const quantityText = String(cutQuantity ?? '').trim()
  const quantity = Number(quantityText)
  if (!quantityText) errors.cutQuantity = 'اكتب عدد القص'
  else if (!Number.isFinite(quantity) || !Number.isInteger(quantity)) errors.cutQuantity = 'عدد القص لازم يكون رقم صحيح'
  else if (quantity < 1 || quantity > maxCutQuantity) errors.cutQuantity = `عدد القص من 1 لـ ${maxCutQuantity}`
  const allowanceText = String(seamAllowanceCm ?? '').trim()
  const allowance = Number(allowanceText)
  if (!allowanceText) errors.seamAllowanceCm = 'اكتب بدل الخياطة'
  else if (!Number.isFinite(allowance)) errors.seamAllowanceCm = 'بدل الخياطة لازم يكون رقم'
  else if (allowance < 0 || allowance > maxSeamAllowanceCm) errors.seamAllowanceCm = `بدل الخياطة من 0 لـ ${maxSeamAllowanceCm} سم`
  return { ...errors, valid: !errors.cutQuantity && !errors.seamAllowanceCm }
}

export function getPatternConformanceReport(pieces = [], options = {}) {
  const list = Array.isArray(pieces) ? pieces : []
  const invalidMeasurements = Array.isArray(options.invalidMeasurements) ? options.invalidMeasurements : []
  const checks = []
  const add = (id, label, passed, detail) => checks.push({ id, label, passed: Boolean(passed), detail })
  add('pieces', 'الباترون فيه قطع محسوبة', list.length > 0, list.length ? `${list.length} قطع` : 'مفيش قطع')
  const invalidPieces = list.filter(piece => {
    const geometry = validatePatternPiece({ ...piece, cutQuantity: 1, seamAllowanceCm: 1 })
    return !geometry.valid
  })
  add('piece-geometry', 'بيانات كل قطعة سليمة (مسار وأبعاد)', list.length > 0 && invalidPieces.length === 0, invalidPieces.length ? `${invalidPieces.length} قطعة محتاجة مراجعة` : 'كل القطع سليمة')
  const missingAllowance = list.filter(piece => !(Number(piece.seamAllowanceCm) > 0))
  add('seam-allowance', 'بدل الخياطة متحدّد لكل قطعة', list.length > 0 && missingAllowance.length === 0, missingAllowance.length ? `${missingAllowance.length} قطعة من غير بدل` : 'البدل متحدّد')
  const badQuantity = list.filter(piece => !Number.isInteger(Number(piece.cutQuantity)) || Number(piece.cutQuantity) < 1)
  add('cut-quantity', 'عدد القص لكل قطعة صحيح', list.length > 0 && badQuantity.length === 0, badQuantity.length ? `${badQuantity.length} قطعة بعدد قص غلط` : 'عدد القص سليم')
  const noEdges = list.filter(piece => !Array.isArray(piece.edgeMeasurements) || piece.edgeMeasurements.length < 2)
  add('edge-lengths', 'أطوال الحواف مقاسة لمطابقة السرجة', list.length > 0 && noEdges.length === 0, noEdges.length ? `${noEdges.length} قطعة من غير قياس حواف` : 'الحواف مقاسة')
  add('measurements', 'المقاسات الأساسية في المدى الطبيعي', list.length > 0 && invalidMeasurements.length === 0, invalidMeasurements.length ? invalidMeasurements.join('، ') : 'كل المقاسات في المدى')
  const failures = checks.filter(check => !check.passed).length
  return { passed: failures === 0 && list.length > 0, failures, total: checks.length, checks }
}

/** Compare two already-measured sewing edges in the same unit. */
export function compareSeamLengths(edgeA, edgeB, tolerance = 0.5) {
  if (!positive(edgeA) || !positive(edgeB) || !finite(tolerance)) {
    return { status: 'invalid', difference: null, tolerance: Number(tolerance) }
  }
  const difference = Math.abs(Number(edgeA) - Number(edgeB))
  return {
    status: difference <= Number(tolerance) ? 'match' : 'mismatch',
    difference: Number(difference.toFixed(4)),
    tolerance: Number(tolerance),
  }
}

/**
 * Fast rectangular shelf estimate for teaching material planning.
 * It uses piece bounding boxes, not polygon nesting, fabric stretch, nap,
 * print direction, or production-grade cutting constraints.
 */
export function estimateMarkerLayout(pieces = [], options = {}) {
  const fabricWidth = Number(options.fabricWidth)
  const margin = Number(options.margin ?? 0)
  const gap = Number(options.gap ?? 0)
  const allowRotation = options.allowRotation === true
  if (!positive(fabricWidth) || !finite(margin) || !finite(gap)) {
    throw new RangeError('Fabric width must be positive; margin and gap must be non-negative.')
  }

  const expanded = []
  for (const piece of pieces) {
    const width = Number(piece.width ?? piece.w)
    const height = Number(piece.height ?? piece.h)
    const quantity = Number(piece.cutQuantity ?? 1)
    if (!positive(width) || !positive(height) || !Number.isInteger(quantity) || quantity < 1) {
      throw new TypeError('Each piece needs positive dimensions and a positive integer cutQuantity.')
    }
    for (let index = 0; index < quantity; index += 1) {
      expanded.push({
        id: String(piece.pieceId || piece.id || 'piece'),
        copy: index + 1,
        width,
        height,
      })
    }
  }

  expanded.sort((a, b) => Math.max(b.width, b.height) - Math.max(a.width, a.height))
  const usableWidth = fabricWidth - margin * 2
  if (usableWidth <= 0) throw new RangeError('Margins leave no usable fabric width.')

  let x = margin
  let y = margin
  let shelfHeight = 0
  const placements = []
  for (const piece of expanded) {
    const normalFits = piece.width <= usableWidth
    const rotatedFits = allowRotation && piece.height <= usableWidth
    if (!normalFits && !rotatedFits) {
      throw new RangeError(`Piece ${piece.id} is wider than the usable fabric width.`)
    }
    const rotate = !normalFits && rotatedFits
    const width = rotate ? piece.height : piece.width
    const height = rotate ? piece.width : piece.height

    if (x > margin && x + width > fabricWidth - margin) {
      x = margin
      y += shelfHeight + gap
      shelfHeight = 0
    }
    if (x + width > fabricWidth - margin) {
      throw new RangeError(`Piece ${piece.id} cannot fit on the marker.`)
    }
    placements.push({ id: piece.id, copy: piece.copy, x, y, width, height, rotated: rotate })
    x += width + gap
    shelfHeight = Math.max(shelfHeight, height)
  }

  const usedLength = expanded.length ? y + shelfHeight + margin : margin * 2
  const fabricArea = fabricWidth * usedLength
  const pieceArea = expanded.reduce((sum, piece) => sum + piece.width * piece.height, 0)
  return {
    method: 'rectangular-shelf-estimate',
    placements,
    fabricWidth,
    usedLength,
    pieceArea: Number(pieceArea.toFixed(4)),
    fabricArea: Number(fabricArea.toFixed(4)),
    utilization: fabricArea > 0 ? Number((pieceArea / fabricArea).toFixed(4)) : 0,
    isProductionMarker: false,
  }
}


/**
 * Build a closed offset polygon path from sampled SVG geometry points.
 * Positive distance expands the outline; negative distance contracts it.
 * Curved SVG segments should be sampled before calling this helper.
 */
export function offsetClosedPolygon(points = [], distance = 0) {
  const amount = Number(distance)
  if (!Number.isFinite(amount) || amount < 0) throw new RangeError('Offset distance must be a non-negative number.')
  if (!Array.isArray(points) || points.length < 3 || points.some(point => !Number.isFinite(point.x) || !Number.isFinite(point.y))) {
    throw new TypeError('An offset polygon needs at least three finite points.')
  }
  if (amount === 0) return `M ${points.map(point => `${point.x} ${point.y}`).join(' L ')} Z`

  const vertices = points.filter((point, index) => {
    const previous = points[(index + points.length - 1) % points.length]
    return Math.hypot(point.x - previous.x, point.y - previous.y) > 1e-6
  })
  if (vertices.length < 3) throw new TypeError('An offset polygon needs three distinct points.')

  const area = vertices.reduce((sum, point, index) => {
    const next = vertices[(index + 1) % vertices.length]
    return sum + point.x * next.y - next.x * point.y
  }, 0) / 2
  if (Math.abs(area) < 1e-6) throw new TypeError('Cannot offset a degenerate polygon.')

  const orientation = Math.sign(area)
  const result = vertices.map((point, index) => {
    const previous = vertices[(index + vertices.length - 1) % vertices.length]
    const next = vertices[(index + 1) % vertices.length]
    const edgeA = { x: point.x - previous.x, y: point.y - previous.y }
    const edgeB = { x: next.x - point.x, y: next.y - point.y }
    const lengthA = Math.hypot(edgeA.x, edgeA.y)
    const lengthB = Math.hypot(edgeB.x, edgeB.y)
    const normalA = { x: orientation * edgeA.y / lengthA, y: -orientation * edgeA.x / lengthA }
    const normalB = { x: orientation * edgeB.y / lengthB, y: -orientation * edgeB.x / lengthB }
    let normal = { x: normalA.x + normalB.x, y: normalA.y + normalB.y }
    const normalLength = Math.hypot(normal.x, normal.y)
    if (normalLength < 1e-6) normal = normalA
    else { normal.x /= normalLength; normal.y /= normalLength }
    const denominator = Math.max(0.25, normal.x * normalA.x + normal.y * normalA.y)
    const miter = Math.min(amount / denominator, amount * 4)
    return { x: Number((point.x + normal.x * miter).toFixed(4)), y: Number((point.y + normal.y * miter).toFixed(4)) }
  })
  return `M ${result.map(point => `${point.x} ${point.y}`).join(' L ')} Z`
}


/** Build a closed SVG path from editable anchors and their Bézier handles. */
export function createEditablePatternPath(nodes = []) {
  if (!Array.isArray(nodes) || nodes.length < 3 || nodes.some(node =>
    !Number.isFinite(node.x) || !Number.isFinite(node.y)
  )) throw new TypeError('An editable pattern needs at least three finite anchors.')
  const point = (node, handle) => {
    const value = node[handle] || node
    return { x: Number(value.x), y: Number(value.y) }
  }
  const first = nodes[0]
  let path = `M ${first.x} ${first.y}`
  nodes.forEach((node, index) => {
    const next = nodes[(index + 1) % nodes.length]
    const outgoing = point(node, 'out')
    const incoming = point(next, 'in')
    path += ` C ${outgoing.x} ${outgoing.y} ${incoming.x} ${incoming.y} ${next.x} ${next.y}`
  })
  return path + ' Z'
}

/** Insert an anchor after the nearest projected segment. */
export function insertEditablePatternNode(nodes = [], point = {}, id = '') {
  if (!Array.isArray(nodes) || nodes.length < 3 || !Number.isFinite(point.x) || !Number.isFinite(point.y)) {
    throw new TypeError('A point can only be inserted into a valid pattern outline.')
  }
  let best = { index: 0, distance: Infinity }
  nodes.forEach((start, index) => {
    const end = nodes[(index + 1) % nodes.length]
    const dx = end.x - start.x, dy = end.y - start.y
    const length2 = dx * dx + dy * dy || 1
    const t = Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / length2))
    const x = start.x + t * dx, y = start.y + t * dy
    const distance = Math.hypot(point.x - x, point.y - y)
    if (distance < best.distance) best = { index, distance, x, y }
  })
  const anchor = { id, x: best.x, y: best.y, in: { x: best.x, y: best.y }, out: { x: best.x, y: best.y }, link: { type: 'coordinate' } }
  const next = nodes.slice()
  next.splice(best.index + 1, 0, anchor)
  return next
}

/** Move an anchor and keep its Bézier handles attached. */
export function moveEditablePatternNode(nodes = [], id, x, y) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return nodes
  return nodes.map(node => {
    if (node.id !== id) return node
    const dx = x - node.x, dy = y - node.y
    return { ...node, x, y, in: { x: (node.in?.x ?? node.x) + dx, y: (node.in?.y ?? node.y) + dy }, out: { x: (node.out?.x ?? node.x) + dx, y: (node.out?.y ?? node.y) + dy } }
  })
}

/** Move one Bézier handle without moving its anchor. */
export function moveEditablePatternHandle(nodes = [], id, handle, x, y) {
  if (!['in', 'out'].includes(handle) || !Number.isFinite(x) || !Number.isFinite(y)) return nodes
  return nodes.map(node => node.id === id ? { ...node, [handle]: { x, y } } : node)
}

/** Remove an anchor while retaining a closed, editable outline. */
export function removeEditablePatternNode(nodes = [], id) {
  if (nodes.length <= 3) return nodes
  return nodes.filter(node => node.id !== id)
}

/** Link one anchor coordinate to a body measurement, preserving its other axis. */
export function linkEditablePatternNode(nodes = [], id, field, axis, measurement) {
  if (!['x', 'y'].includes(axis) || !Number.isFinite(Number(measurement))) return nodes
  return nodes.map(node => {
    if (node.id !== id) return node
    const value = Number(measurement)
    const ratio = value === 0 ? 0 : node[axis] / value
    return { ...node, link: { type: 'measurement', field, axis, ratio } }
  })
}

/** Resolve measurement-linked anchors while preserving their relative coordinate ratio. */
export function resolveEditablePatternNodes(nodes = [], measurements = {}) {
  return nodes.map(node => {
    if (node.link?.type !== 'measurement' || !node.link.field || !['x', 'y'].includes(node.link.axis)) return node
    const axis = node.link.axis
    const value = Number(measurements[node.link.field])
    if (!Number.isFinite(value)) return node
    const coordinate = value * Number(node.link.ratio ?? 0)
    const delta = coordinate - node[axis]
    return { ...node, [axis]: coordinate, in: { ...(node.in || node), [axis]: (node.in?.[axis] ?? node[axis]) + delta }, out: { ...(node.out || node), [axis]: (node.out?.[axis] ?? node[axis]) + delta } }
  })
}


/** Split a sampled closed polygon into two closed outlines using an infinite cut line. */
export function splitPolygonAtLine(points = [], start = {}, end = {}) {
  if (!Array.isArray(points) || points.length < 4 || ![start.x,start.y,end.x,end.y].every(Number.isFinite) || Math.hypot(end.x-start.x,end.y-start.y)<1e-6) return [];
  const cross=(a,b,p)=>(b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x),hits=[];
  for(let i=0;i<points.length;i+=1){const a=points[i],b=points[(i+1)%points.length],da=cross(start,end,a),db=cross(start,end,b);if((da>1e-7&&db< -1e-7)||(da< -1e-7&&db>1e-7)){const t=da/(da-db);hits.push({edge:i,point:{x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t}})}}
  if(hits.length!==2)return [];
  hits.sort((a,b)=>a.edge-b.edge);const [a,b]=hits,ring=[];
  for(let i=0;i<points.length;i+=1){ring.push(points[i]);if(i===a.edge)ring.push(a.point);if(i===b.edge)ring.push(b.point)}
  const ia=ring.indexOf(a.point),ib=ring.indexOf(b.point);
  const walk=(from,to)=>{const out=[ring[from]];let i=from;while(i!==to&&out.length<=ring.length+1){i=(i+1)%ring.length;out.push(ring[i])}return out};
  const one=walk(ia,ib),two=walk(ib,ia),valid=p=>p.length>=4&&Math.abs(p.reduce((s,v,i)=>{const n=p[(i+1)%p.length];return s+v.x*n.y-n.x*v.y},0))>1e-5;
  return valid(one)&&valid(two)?[one,two]:[];
}

/** Join two polygon outlines only when they share a complete reversed edge. */
export function mergeAdjacentPolygons(first=[],second=[],tolerance=0.02){
  if(first.length<3||second.length<3)return [];
  const close=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)<=tolerance;
  for(let i=0;i<first.length;i+=1)for(let j=0;j<second.length;j+=1){
    if(close(first[i],second[(j+1)%second.length])&&close(first[(i+1)%first.length],second[j])){
      const merged=[];let k=(i+1)%first.length;
      while(true){merged.push(first[k]);if(k===i)break;k=(k+1)%first.length}
      k=(j+2)%second.length;while(k!==j){merged.push(second[k]);k=(k+1)%second.length}
      return merged.filter((p,index)=>index===0||!close(p,merged[index-1]));
    }
  }
  return [];
}
