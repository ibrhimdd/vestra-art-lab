import { useMemo, useRef, useState } from 'react'
import { Download, Ruler, Printer, RotateCcw, Info, SlidersHorizontal, Layers3, Undo2, Redo2, Move } from 'lucide-react'
import { validatePatternPiece, estimateMarkerLayout, estimateMarkerLayoutByOutline, nestPatternPolygons, findInvalidRequiredMeasurements, buildMeasurementErrors, PATTERN_MEASUREMENT_RANGES, getPatternPieceStatusLabel, getPatternConformanceReport, getPieceEngineeringFieldErrors, offsetClosedPolygon, createEditablePatternPath, insertEditablePatternNode, moveEditablePatternNode, moveEditablePatternHandle, removeEditablePatternNode, linkEditablePatternNode, resolveEditablePatternNodes, splitPolygonAtLine, mergeAdjacentPolygons } from '../fashion/patternEngineering'
import './PatternDraftingStudio.css'
import PatternAIAssistant from './PatternAIAssistant'
import MeasurementHelp from './MeasurementHelp'
import { validateAiPatternProposal } from '../fashion/patternAi.js'
import { buildPatternDxf, buildPatternPdf, buildPatternSvg, buildSewingPreparationPdf, downloadBlob } from '../fashion/patternIndustrialExport'

const DEFAULTS = {
  bust:92, waist:74, hip:98, shoulder:38, backLength:40,
  skirtLength:60, sleeveLength:58, bicep:30, trouserLength:102,
  rise:27, ease:4, seam:1.5, armholeDepth:21, neckWidth:7,
  frontNeckDepth:8, backNeckDepth:2.5, bustPoint:27,
  dartWidth:3, dartLength:13, waistDart:2.5, skirtDart:2.5
}
const FIELD_GROUPS = [
  {title:'المقاسات الأساسية',fields:[['bust','محيط الصدر'],['waist','محيط الوسط'],['hip','محيط الأرداف'],['shoulder','عرض الكتفين'],['backLength','طول الظهر'],['bicep','محيط العضد']]},
  {title:'الأطوال والتفاصيل',fields:[['skirtLength','طول التنورة'],['sleeveLength','طول الكم'],['trouserLength','طول البنطلون'],['rise','ارتفاع الحجر'],['armholeDepth','عمق حردة الإبط'],['neckWidth','عرض الرقبة']]},
  {title:'تشكيل الباترون والبنسات',fields:[['frontNeckDepth','عمق رقبة الأمام'],['backNeckDepth','عمق رقبة الخلف'],['bustPoint','ارتفاع نقطة الصدر'],['dartWidth','عرض بنسة الصدر'],['dartLength','طول بنسة الصدر'],['waistDart','عرض بنسة الوسط'],['skirtDart','عرض بنسة التنورة'],['ease','راحة الحركة'],['seam','بدل الخياطة']]}
]
const clamp = n => Math.max(0, Math.min(250, Number(n) || 0))
const MEASUREMENT_LABELS = Object.fromEntries(FIELD_GROUPS.flatMap(group=>group.fields.map(([key,label])=>[key,label])))
const REQUIRED_MEASUREMENTS = ['bust','waist','hip','shoulder','backLength','skirtLength','sleeveLength','bicep','trouserLength','rise','armholeDepth','neckWidth','frontNeckDepth','backNeckDepth','bustPoint']
const OPTIONAL_RANGED_MEASUREMENTS = ['ease','seam','dartWidth','waistDart','skirtDart','dartLength']
const PIECE_LABELS = {'front':'صدر أمامي','back':'صدر خلفي','skirt-front':'تنورة أمامية','skirt-back':'تنورة خلفية','sleeve':'كم أساسي','trouser-front':'بنطلون أمامي','trouser-back':'بنطلون خلفي'}
const arabicEngineeringError = message => {
  const value = String(message || '')
  if (/Fabric width must be positive/i.test(value)) return 'يجب أن يكون عرض القماش أكبر من صفر، وأن يكون الهامش والمسافة بين القطع صفرًا أو أكثر.'
  if (/Margins leave no usable fabric width/i.test(value)) return 'الهامش المحدد لا يترك مساحة صالحة لتوزيع القطع. قلّل الهامش أو زِد عرض القماش.'
  if (/Piece (.+) is wider than the usable fabric width/i.test(value)) {
    const id = value.match(/Piece (.+) is wider/)?.[1]
    return `القطعة «${PIECE_LABELS[id] || id}» أعرض من المساحة المتاحة داخل القماش.`
  }
  if (/Piece (.+) cannot fit on the marker/i.test(value)) return 'تعذر وضع إحدى القطع داخل مخطط القماش بالعرض الحالي.'
  if (/Each piece needs positive dimensions/i.test(value)) return 'يجب أن تكون أبعاد كل قطعة أكبر من صفر، وأن تكون كمية القص عددًا صحيحًا موجبًا.'
  return 'تعذر حساب توزيع القماش. راجع عرض القماش وأبعاد القطع وكميات القص.'
}
const clampCurveOffset = n => Math.max(-100, Math.min(100, Number(n) || 0))
const gradeMeasurements = (base,size) => {
  const step=(Number(size)-38)/2
  return {...base,
    bust:Math.max(1,base.bust+step*4), waist:Math.max(1,base.waist+step*2),
    hip:Math.max(1,base.hip+step*4), shoulder:Math.max(1,base.shoulder+step*.8),
    backLength:Math.max(1,base.backLength+step*.35),
    skirtLength:Math.max(1,base.skirtLength+step*.5),
    sleeveLength:Math.max(1,base.sleeveLength+step*.4),
    bicep:Math.max(1,base.bicep+step*1.2), trouserLength:Math.max(1,base.trouserLength+step*.5),
    rise:Math.max(1,base.rise+step*.25)
  }
}
const buildPieces = (m,curves={}) => {
  const bust=m.bust/4+m.ease/4, waist=m.waist/4+m.ease/4, hip=m.hip/4+m.ease/4
  const shoulder=m.shoulder/2, arm=Math.max(8,m.armholeDepth), body=Math.max(20,m.backLength)
  const neck=Math.max(3,m.neckWidth), waistY=body
  const frontPath=`M 0 ${m.frontNeckDepth} Q ${curves.frontNeckX||0} ${curves.frontNeckY||0} ${neck} 0 L ${neck+shoulder} 3 Q ${neck+shoulder+2+(curves.frontArmQX||0)} ${8+(curves.frontArmQY||0)} ${bust-2} ${arm-3} C ${bust+1+(curves.frontArmC1X||0)} ${arm+1+(curves.frontArmC1Y||0)} ${bust+1+(curves.frontArmC2X||0)} ${arm+4+(curves.frontArmC2Y||0)} ${bust} ${arm+6} L ${waist} ${waistY} Q ${waist*.55} ${waistY+1} 0 ${waistY} Z`
  const backPath=`M 0 ${m.backNeckDepth} Q ${curves.backNeckX||0} ${curves.backNeckY||0} ${neck} 0 L ${neck+shoulder} 3 Q ${neck+shoulder+2+(curves.backArmQX||0)} ${8+(curves.backArmQY||0)} ${bust-2} ${arm-3} C ${bust+1+(curves.backArmC1X||0)} ${arm+1+(curves.backArmC1Y||0)} ${bust+1+(curves.backArmC2X||0)} ${arm+4+(curves.backArmC2Y||0)} ${bust} ${arm+6} L ${waist} ${waistY} Q ${waist*.55} ${waistY+1} 0 ${waistY} Z`
  const frontDartX=waist*.67, dartApexY=Math.max(m.frontNeckDepth+8,m.bustPoint)
  const frontDarts=[{d:`M ${frontDartX-m.dartWidth/2} ${waistY} L ${frontDartX} ${dartApexY} L ${frontDartX+m.dartWidth/2} ${waistY}`,label:'بنسة الصدر'}]
  const backDartX=waist*.58
  const backDarts=[{d:`M ${backDartX-m.waistDart/2} ${waistY} L ${backDartX} ${waistY-m.dartLength*.72} L ${backDartX+m.waistDart/2} ${waistY}`,label:'بنسة الظهر'}]
  const skirtPath=`M 0 0 Q ${waist*.5} 2 ${waist} 0 L ${hip+2} ${m.skirtLength} Q ${hip*.52} ${m.skirtLength+1} -1 ${m.skirtLength} Z`
  const skirtDartX=waist*.62
  const skirtDarts=[{d:`M ${skirtDartX-m.skirtDart/2} 1 L ${skirtDartX} ${Math.min(m.skirtLength*.34,18)} L ${skirtDartX+m.skirtDart/2} 1`,label:'بنسة الوسط'}]
  const sleeveW=m.bicep/2+3, sleeveH=m.sleeveLength
  const sleevePath=`M 0 18 C ${1+(curves.sleeveC1X||0)} ${8+(curves.sleeveC1Y||0)} ${4+(curves.sleeveC2X||0)} ${1+(curves.sleeveC2Y||0)} ${sleeveW/2} 0 C ${sleeveW-4+(curves.sleeveC3X||0)} ${1+(curves.sleeveC3Y||0)} ${sleeveW-1+(curves.sleeveC4X||0)} ${8+(curves.sleeveC4Y||0)} ${sleeveW} 18 L ${sleeveW-1} ${sleeveH} Q ${sleeveW/2} ${sleeveH+1} 0 ${sleeveH} Z`
  const legW=hip/2+2, rise=m.rise, length=m.trouserLength
  const trouserPath=`M 0 0 Q ${legW*.5} 2 ${legW} 0 L ${legW-1} ${rise} C ${legW-2} ${rise+7} ${legW*.58} ${rise+10} ${legW*.53} ${rise+13} L ${legW*.48} ${length} L ${legW*.08} ${length} L ${legW*.14} ${rise+13} C 0 ${rise+9} 0 ${rise+5} 0 0 Z`
  return [
    {id:'front',name:'صدر أمامي',kind:'bodice',path:frontPath,darts:frontDarts,w:bust+5,h:body+5},
    {id:'back',name:'صدر خلفي',kind:'bodice',path:backPath,darts:backDarts,w:bust+5,h:body+5},
    {id:'skirt-front',name:'تنورة أمامية',kind:'skirt',path:skirtPath,darts:skirtDarts,w:hip+5,h:m.skirtLength+5},
    {id:'skirt-back',name:'تنورة خلفية',kind:'skirt',path:skirtPath,darts:[{d:`M ${skirtDartX-m.skirtDart/2} 1 L ${skirtDartX} ${Math.min(m.skirtLength*.4,22)} L ${skirtDartX+m.skirtDart/2} 1`,label:'بنسة خلفية'}],w:hip+5,h:m.skirtLength+5},
    {id:'sleeve',name:'كم أساسي',kind:'sleeve',path:sleevePath,darts:[],w:sleeveW+5,h:sleeveH+5},
    {id:'trouser-front',name:'بنطلون أمامي',kind:'trouser',path:trouserPath,darts:[],w:legW+5,h:length+5},
    {id:'trouser-back',name:'بنطلون خلفي',kind:'trouser',path:trouserPath,darts:[],w:legW+5,h:length+5}
  ]
}
const ungradeMeasurement = (field,value,size) => {
  const step=(Number(size)-38)/2
  const grade={bust:step*4,waist:step*2,hip:step*4,shoulder:step*.8,backLength:step*.35,skirtLength:step*.5,sleeveLength:step*.4,bicep:step*1.2,trouserLength:step*.5,rise:step*.25}
  return clamp(value-(grade[field]||0))
}
const getEditableHandles = (piece,m) => {
  const bust=m.bust/4+m.ease/4,waist=m.waist/4+m.ease/4,hip=m.hip/4+m.ease/4
  const shoulder=m.shoulder/2,neck=Math.max(3,m.neckWidth),arm=Math.max(8,m.armholeDepth)
  if(piece.kind==='bodice'){
    const isFront=piece.id==='front', waistY=Math.max(20,m.backLength), dartX=waist*(isFront ? .67 : .58)
    const handles=[
      {id:'neck-width',label:'عرض الرقبة',x:neck,y:0,field:'neckWidth',axis:'x',offset:0,factor:1},
      {id:'neck-depth',label:'عمق الرقبة',x:0,y:isFront?m.frontNeckDepth:m.backNeckDepth,field:isFront?'frontNeckDepth':'backNeckDepth',axis:'y',offset:0,factor:1},
      {id:'shoulder',label:'نهاية الكتف',x:neck+shoulder,y:3,field:'shoulder',axis:'x',offset:neck,factor:.5},
      {id:'armhole',label:'عمق الحردة',x:bust+2.2,y:arm+6,field:'armholeDepth',axis:'y',offset:6,factor:1},
      {id:'bust-width',label:'عرض الصدر',x:bust,y:arm+6,field:'bust',axis:'x',offset:m.ease/4,factor:.25},
      {id:'waist-width',label:'عرض الوسط',x:waist,y:waistY,field:'waist',axis:'x',offset:m.ease/4,factor:.25},
      {id:'body-length',label:'طول الظهر',x:0,y:waistY,field:'backLength',axis:'y',offset:0,factor:1}
    ]
    if(isFront){handles.push({id:'dart-apex',label:'رأس بنسة الصدر',x:dartX,y:Math.max(m.frontNeckDepth+8,m.bustPoint),field:'bustPoint',axis:'y',offset:0,factor:1,dart:true},{id:'dart-width',label:'عرض بنسة الصدر',x:dartX+m.dartWidth/2,y:waistY,field:'dartWidth',axis:'x',offset:dartX,factor:.5,dart:true})}
    else{handles.push({id:'dart-apex',label:'طول بنسة الظهر',x:dartX,y:waistY-m.dartLength*.72,field:'dartLength',axis:'y',offset:waistY,factor:-.72,dart:true},{id:'dart-width',label:'عرض بنسة الظهر',x:dartX+m.waistDart/2,y:waistY,field:'waistDart',axis:'x',offset:dartX,factor:.5,dart:true})}
    return handles
  }
  if(piece.kind==='skirt'){const dartX=waist*.62;return [{id:'waist-width',label:'عرض الوسط',x:waist,y:0,field:'waist',axis:'x',offset:m.ease/4,factor:.25},{id:'hip-width',label:'عرض الأرداف',x:hip+2,y:m.skirtLength,field:'hip',axis:'x',offset:m.ease/4+2,factor:.25},{id:'skirt-length',label:'طول التنورة',x:-1,y:m.skirtLength,field:'skirtLength',axis:'y',offset:0,factor:1},{id:'dart-width',label:'عرض بنسة الوسط',x:dartX+m.skirtDart/2,y:1,field:'skirtDart',axis:'x',offset:dartX,factor:.5,dart:true}]}
  if(piece.kind==='sleeve'){const sleeveW=m.bicep/2+3;return [{id:'sleeve-width',label:'عرض الكم',x:sleeveW,y:18,field:'bicep',axis:'x',offset:3,factor:.5},{id:'sleeve-length',label:'طول الكم',x:sleeveW-1,y:m.sleeveLength,field:'sleeveLength',axis:'y',offset:0,factor:1}]}
  const legW=hip/2+2
  return [{id:'trouser-width',label:'عرض البنطلون',x:legW,y:0,field:'hip',axis:'x',offset:m.ease/4+2,factor:.5},{id:'rise',label:'ارتفاع الحجر',x:legW-1,y:m.rise,field:'rise',axis:'y',offset:0,factor:1},{id:'trouser-length',label:'طول البنطلون',x:legW*.48,y:m.trouserLength,field:'trouserLength',axis:'y',offset:0,factor:1}]
}

const getBezierHandles = (piece,m,curves={}) => {
  const bust=m.bust/4+m.ease/4, shoulder=m.shoulder/2, neck=Math.max(3,m.neckWidth), arm=Math.max(8,m.armholeDepth), sleeveW=m.bicep/2+3
  const offset=(key,base)=>base+(curves[key]||0)
  if(piece.kind==='bodice'){
    const front=piece.id==='front', side=front?'front':'back'
    const neckPoint={x:offset(side+'NeckX',0),y:offset(side+'NeckY',0)}
    const q={x:offset(side+'ArmQX',neck+shoulder+2),y:offset(side+'ArmQY',8)}
    const c1={x:offset(side+'ArmC1X',bust+1),y:offset(side+'ArmC1Y',arm+1)}
    const c2={x:offset(side+'ArmC2X',bust+1),y:offset(side+'ArmC2Y',arm+4)}
    return [
      {id:'neck-curve',label:'منحنى الرقبة',x:neckPoint.x,y:neckPoint.y,keyX:side+'NeckX',keyY:side+'NeckY',baseX:0,baseY:0},
      {id:'armhole-q',label:'تحكم حردة الإبط 1',x:q.x,y:q.y,keyX:side+'ArmQX',keyY:side+'ArmQY',baseX:neck+shoulder+2,baseY:8},
      {id:'armhole-c1',label:'تحكم حردة الإبط 2',x:c1.x,y:c1.y,keyX:side+'ArmC1X',keyY:side+'ArmC1Y',baseX:bust+1,baseY:arm+1},
      {id:'armhole-c2',label:'تحكم حردة الإبط 3',x:c2.x,y:c2.y,keyX:side+'ArmC2X',keyY:side+'ArmC2Y',baseX:bust+1,baseY:arm+4}
    ]
  }
  if(piece.kind==='sleeve') return [
    {id:'sleeve-c1',label:'رأس الكم 1',x:offset('sleeveC1X',1),y:offset('sleeveC1Y',8),keyX:'sleeveC1X',keyY:'sleeveC1Y',baseX:1,baseY:8},
    {id:'sleeve-c2',label:'رأس الكم 2',x:offset('sleeveC2X',4),y:offset('sleeveC2Y',1),keyX:'sleeveC2X',keyY:'sleeveC2Y',baseX:4,baseY:1},
    {id:'sleeve-c3',label:'رأس الكم 3',x:offset('sleeveC3X',sleeveW-4),y:offset('sleeveC3Y',1),keyX:'sleeveC3X',keyY:'sleeveC3Y',baseX:sleeveW-4,baseY:1},
    {id:'sleeve-c4',label:'رأس الكم 4',x:offset('sleeveC4X',sleeveW-1),y:offset('sleeveC4Y',8),keyX:'sleeveC4X',keyY:'sleeveC4Y',baseX:sleeveW-1,baseY:8}
  ]
  return []
}
const measureSvgPathSegments = pathData => {
  if (typeof document === 'undefined' || !pathData) return []
  const commands = [...String(pathData).matchAll(/([MLQCZ])([^MLQCZ]*)/gi)]
  const segments = []
  let current = { x: 0, y: 0 }, start = null
  commands.forEach(([, command, rawValues]) => {
    const type = command.toUpperCase()
    const values = (rawValues.match(/-?(?:\d*\.)?\d+(?:e[-+]?\d+)?/gi) || []).map(Number)
    if (type === 'M') {
      if (values.length >= 2) { current = { x: values[0], y: values[1] }; start = { ...current } }
      return
    }
    if (!start) return
    const segmentPath = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    segmentPath.setAttribute('d', type === 'Z' ? `M ${current.x} ${current.y} L ${start.x} ${start.y}` : `M ${current.x} ${current.y} ${type} ${values.join(' ')}`)
    const length = segmentPath.getTotalLength()
    if (Number.isFinite(length) && length > 0) {
      const midpoint = segmentPath.getPointAtLength(length / 2)
      segments.push({ index: segments.length + 1, length, x: midpoint.x, y: midpoint.y })
    }
    if (type === 'L' && values.length >= 2) current = { x: values[0], y: values[1] }
    if (type === 'Q' && values.length >= 4) current = { x: values[2], y: values[3] }
    if (type === 'C' && values.length >= 6) current = { x: values[4], y: values[5] }
    if (type === 'Z') current = { ...start }
  })
  return segments
}
const measureOffsetPathSegments = (pathData, allowanceCm) => {
  if (typeof document === 'undefined' || !pathData) return { path: '', segments: [] }

  const sourcePath = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  sourcePath.setAttribute('d', pathData)
  const sourceTotalLength = sourcePath.getTotalLength()
  if (!Number.isFinite(sourceTotalLength) || sourceTotalLength <= 0) return { path: '', segments: [] }

  const sourceSegments = measureSvgPathSegments(pathData)
  const cutPath = createOffsetPath(pathData, allowanceCm)
  if (!cutPath || !sourceSegments.length) return { path: cutPath, segments: [] }

  // Read the generated SVG path through the browser geometry API. Parsing its
  // path string as alternating x/y numbers is unsafe because offsetClosedPolygon
  // may emit command tokens and signed/decimal coordinates in arbitrary layouts.
  const cutSvgPath = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  cutSvgPath.setAttribute('d', cutPath)
  const cutTotalLength = cutSvgPath.getTotalLength()
  if (!Number.isFinite(cutTotalLength) || cutTotalLength <= 0) return { path: cutPath, segments: [] }

  const measuredSourceLength = sourceSegments.reduce((sum, segment) => sum + segment.length, 0)
  if (!Number.isFinite(measuredSourceLength) || measuredSourceLength <= 0) return { path: cutPath, segments: [] }

  let sourceDistance = 0
  const segments = sourceSegments.map((source, index) => {
    const startDistance = sourceDistance / measuredSourceLength * cutTotalLength
    sourceDistance += source.length
    const endDistance = sourceDistance / measuredSourceLength * cutTotalLength
    const span = Math.max(0, endDistance - startDistance)
    if (!Number.isFinite(span) || span <= 0) return null

    // Sample each logical source edge along its corresponding fraction of the
    // offset path. The resulting measurement is one continuous edge, not each
    // tiny segment used internally to approximate the offset polygon.
    const sampleCount = Math.max(8, Math.ceil(span * 2))
    let length = 0
    let previous = cutSvgPath.getPointAtLength(startDistance)
    let midpoint = null
    let midpointDistance = span / 2
    let walked = 0

    for (let step = 1; step <= sampleCount; step += 1) {
      const point = cutSvgPath.getPointAtLength(startDistance + span * step / sampleCount)
      const part = Math.hypot(point.x - previous.x, point.y - previous.y)
      if (!Number.isFinite(part)) return null
      length += part
      if (!midpoint && walked + part >= midpointDistance) {
        const ratio = part > 0 ? (midpointDistance - walked) / part : 0
        midpoint = {
          x: previous.x + (point.x - previous.x) * ratio,
          y: previous.y + (point.y - previous.y) * ratio
        }
      }
      walked += part
      previous = point
    }

    return {
      index: index + 1,
      length,
      x: midpoint?.x ?? source.x,
      y: midpoint?.y ?? source.y
    }
  }).filter(segment => segment && Number.isFinite(segment.length) && segment.length > 0)

  return { path: cutPath, segments }
}
const escapeXml = value => String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[char]))
const createOffsetPath = (pathData, allowanceCm) => {
  const distance = Number(allowanceCm) || 0
  if (distance <= 0) return pathData
  if (typeof document === 'undefined') return ''
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  path.setAttribute('d', pathData)
  const length = path.getTotalLength()
  if (!Number.isFinite(length) || length <= 0) return ''
  const samples = Math.max(64, Math.min(900, Math.ceil(length * 3)))
  const points = Array.from({ length: samples }, (_, index) => {
    const point = path.getPointAtLength(length * index / samples)
    return { x: point.x, y: point.y }
  })
  return offsetClosedPolygon(points, distance)
}

const sampleEditableNodes = (pathData, makeId) => {
  if (typeof document === 'undefined') return []
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  path.setAttribute('d', pathData)
  const length = path.getTotalLength()
  if (!Number.isFinite(length) || length < 1) return []
  const count = 16
  const points = Array.from({ length: count }, (_, index) => {
    const point = path.getPointAtLength(length * index / count)
    return { x: point.x, y: point.y }
  })
  return points.map((point, index) => {
    const previous = points[(index + count - 1) % count]
    const next = points[(index + 1) % count]
    const dx = (next.x - previous.x) / 6, dy = (next.y - previous.y) / 6
    return { id: makeId(), ...point, in: { x: point.x - dx, y: point.y - dy }, out: { x: point.x + dx, y: point.y + dy }, link: { type: 'coordinate' } }
  })
}

export default function PatternDraftingStudio({onSendToCanvas, user, onNotice}) {
  const [measurements,setMeasurements]=useState(DEFAULTS)
  const [curveControls,setCurveControls]=useState({})
  const [pieceSeamAllowances,setPieceSeamAllowances]=useState({})
  const [pathNodes,setPathNodes]=useState({})
  const [selectedNodeId,setSelectedNodeId]=useState('')
  const [isAddingPoint,setIsAddingPoint]=useState(false)
  const [customPieces,setCustomPieces]=useState(null)
  const [isSplittingPiece,setIsSplittingPiece]=useState(false)
  const [splitPoints,setSplitPoints]=useState([])
  const [mergeSelection,setMergeSelection]=useState([])
  const [newPieceType,setNewPieceType]=useState('custom')
  const [newPieceName,setNewPieceName]=useState('قطعة جديدة')
  const [newPieceWidth,setNewPieceWidth]=useState(20)
  const [newPieceHeight,setNewPieceHeight]=useState(30)
  const [selected,setSelected]=useState('front')
  const [selectedPieceIds,setSelectedPieceIds]=useState([])
  const [showAllowance,setShowAllowance]=useState(true)
  const [showGrid,setShowGrid]=useState(true)
  const [showDarts,setShowDarts]=useState(true)
  const [showGrading,setShowGrading]=useState(false)
  const [selectedSize,setSelectedSize]=useState(38)
  const [fabricWidth,setFabricWidth]=useState(150)
  const [cutQuantities,setCutQuantities]=useState({})
  const [markerResult,setMarkerResult]=useState(null)
  const [markerMode,setMarkerMode]=useState('outline')
  const [grainPolicy,setGrainPolicy]=useState('allow-180')
  const [printDirection,setPrintDirection]=useState('none')
  const [markerError,setMarkerError]=useState('')
  const [showEdgeMeasurements,setShowEdgeMeasurements]=useState(true)
  const [isPreviewing,setIsPreviewing]=useState(false)
  const [approvedPattern,setApprovedPattern]=useState(null)
  const [scale,setScale]=useState(100)
  const [showControlPoints,setShowControlPoints]=useState(true)
  const [undoStack,setUndoStack]=useState([])
  const [redoStack,setRedoStack]=useState([])
  const svgRef=useRef(null)
  const dragRef=useRef(null)
  const nodeSequenceRef=useRef(0)
  const makeNodeId=()=>`node-${++nodeSequenceRef.current}`
  const numericMeasurements=useMemo(()=>Object.fromEntries(Object.entries(measurements).map(([key,value])=>[key,value===''||!Number.isFinite(Number(value))?0:Number(value)])),[measurements])
  const measurementErrors=useMemo(()=>buildMeasurementErrors(measurements,REQUIRED_MEASUREMENTS,MEASUREMENT_LABELS,PATTERN_MEASUREMENT_RANGES,OPTIONAL_RANGED_MEASUREMENTS),[measurements])
  const sizedMeasurements=useMemo(()=>gradeMeasurements(numericMeasurements,selectedSize),[numericMeasurements,selectedSize])
  const resolvedPathNodes=useMemo(()=>Object.fromEntries(Object.entries(pathNodes).map(([id,nodes])=>[id,resolveEditablePatternNodes(nodes,sizedMeasurements)])),[pathNodes,sizedMeasurements])
  const generatedPieces=useMemo(()=>buildPieces(sizedMeasurements,curveControls).map(piece=>resolvedPathNodes[piece.id]?.length>=3?{...piece,path:createEditablePatternPath(resolvedPathNodes[piece.id])}:piece),[sizedMeasurements,curveControls,resolvedPathNodes])
  const pieces=customPieces||generatedPieces
  const active=pieces.find(piece=>piece.id===selected)||pieces[0]
  const activeSeamAllowance=Number(pieceSeamAllowances[active.id]??numericMeasurements.seam)
  const activeCutPath=createOffsetPath(active.path,activeSeamAllowance)
  const engineeringChecks=useMemo(()=>pieces.map(piece=>{
    const result=validatePatternPiece({pieceId:piece.id,path:piece.path,width:piece.w,height:piece.h,unit:'cm',seamAllowanceCm:Number(pieceSeamAllowances[piece.id]??numericMeasurements.seam),cutQuantity:Number(cutQuantities[piece.id]??1)})
    return {piece,result}
  }),[pieces,numericMeasurements,cutQuantities,pieceSeamAllowances])
  const invalidEngineeringCount=engineeringChecks.filter(item=>!item.result.valid).length
  const calculateMarker = widthOverride => {
    const widthCm = Number(widthOverride ?? fabricWidth)
    const invalidMeasurements = findInvalidRequiredMeasurements(measurements, REQUIRED_MEASUREMENTS)
    if (invalidMeasurements.length || Object.keys(measurementErrors).length) {
      setMarkerResult(null)
      setMarkerError('لا يمكن حساب توزيع القماش قبل تصحيح المقاسات والقيم التي خرجت عن حدودها المسموح بها. راجع رسائل التحقق بجوار الحقول.')
      return
    }

    try {
      setMarkerError('')
      const options = { fabricWidth: widthCm, margin: 2, gap: 1, allowRotation: false }
      const quick = estimateMarkerLayout(
        pieces.map(piece => ({
          id: piece.id,
          width: piece.w,
          height: piece.h,
          cutQuantity: Number(cutQuantities[piece.id] ?? 1),
        })),
        options
      )

      const outlined = pieces.map(piece => {
        const cutPath = createOffsetPath(
          piece.path,
          Number(pieceSeamAllowances[piece.id] ?? numericMeasurements.seam)
        )
        const sampled = samplePiecePolygon({ path: cutPath })
        const xs = sampled.map(point => point.x)
        const ys = sampled.map(point => point.y)
        const minX = Math.min(...xs)
        const maxX = Math.max(...xs)
        const minY = Math.min(...ys)
        const maxY = Math.max(...ys)

        return {
          id: piece.id,
          width: piece.w,
          height: piece.h,
          cutQuantity: Number(cutQuantities[piece.id] ?? 1),
          cutOutlinePoints: sampled.map(point => ({
            x: (point.x - minX) * (piece.w / (maxX - minX || 1)),
            y: (point.y - minY) * (piece.h / (maxY - minY || 1)),
          })),
        }
      })

      const outline = estimateMarkerLayoutByOutline(outlined, options)
      const nesting = nestPatternPolygons(outlined, {
        fabricWidth: widthCm,
        margin: 2,
        gap: 1,
        allowHalfTurn: true,
        grainPolicy,
        printDirection,
        searchStep: 1,
      })

      setMarkerResult({ quick, outline, nesting, mode: markerMode })
    } catch (error) {
      setMarkerResult(null)
      setMarkerError(arabicEngineeringError(error.message))
    }
  }
  const gradedPieces=useMemo(()=>[34,36,40,42,44].map(size=>({size,piece:buildPieces(gradeMeasurements(numericMeasurements,size),curveControls).find(piece=>piece.id===selected)})),[numericMeasurements,curveControls,selected])
  const getSnapshot=()=>({measurements,curveControls,pieceSeamAllowances,pathNodes,customPieces})
  const pushMeasurementHistory=snapshot=>{setUndoStack(current=>[...current,snapshot].slice(-60));setRedoStack([])}
  const update=(key,value)=>{pushMeasurementHistory(getSnapshot());setMeasurements(current=>({...current,[key]:value}));setMarkerResult(null);setMarkerError('')}

  const applyAiProposal=(proposal,action)=>{
    const validated=validateAiPatternProposal(proposal)
    if(!validated.valid){setMarkerError(validated.errors.join(' '));return}
    const nextMeasurements={...measurements,...validated.measurements}
    if(Object.keys(validated.measurements).length){
      const invalid=findInvalidRequiredMeasurements(nextMeasurements,REQUIRED_MEASUREMENTS)
      if(invalid.length){setMarkerError('المقاسات المقترحة لا تكفي لبناء الباترون. راجع الحقول المطلوبة: '+invalid.map(key=>MEASUREMENT_LABELS[key]||key).join('، '));return}
    }
    pushMeasurementHistory(getSnapshot())
    if(Object.keys(validated.measurements).length)setMeasurements(nextMeasurements)
    if(['design','analyze'].includes(action)){
      const nextBase=gradeMeasurements({...numericMeasurements,...validated.measurements},selectedSize)
      const available=buildPieces(nextBase,curveControls)
      const selectedPieces=validated.pieces.map(item=>{
        const source=available.find(piece=>piece.id===item.id)
        return source?{...source,cutQuantity:item.quantity,cutOnFold:item.cutOnFold}:null
      }).filter(Boolean)
      if(!selectedPieces.length){setMarkerError('لم أتمكن من مطابقة القطع المقترحة مع قوالب المعمل الحالية.');return}
      setCustomPieces(selectedPieces)
      setCutQuantities(current=>({...current,...Object.fromEntries(validated.pieces.map(piece=>[piece.id,String(piece.quantity)]))}))
      setSelected(selectedPieces[0].id)
      setSelectedPieceIds(selectedPieces.map(piece=>piece.id))
      setPathNodes({})
      setPieceSeamAllowances({})
      setMarkerResult(null)
      setMarkerError('')
      onNotice?.('تم إنشاء القطع المقترحة داخل معمل الباترونات. راجعها وعدّلها قبل الاعتماد.')
      return
    }
    if(action==='measurements'){
      setMarkerResult(null)
      setMarkerError('')
      onNotice?.('تم تطبيق القياسات المقترحة. راجع القيم المعروضة وحدودها قبل الحساب.')
    }
  }

  const reset=()=>{pushMeasurementHistory(getSnapshot());setMeasurements(DEFAULTS);setCurveControls({});setPieceSeamAllowances({});setPathNodes({});setCustomPieces(null);setMergeSelection([]);setSplitPoints([]);setIsSplittingPiece(false);setSelectedNodeId('');setSelectedSize(38)}
  const undo=()=>{if(!undoStack.length)return;const previous=undoStack[undoStack.length-1];setRedoStack(current=>[getSnapshot(),...current].slice(0,60));setMeasurements(previous.measurements);setCurveControls(previous.curveControls||{});setPieceSeamAllowances(previous.pieceSeamAllowances||{});setPathNodes(previous.pathNodes||{});setCustomPieces(previous.customPieces??null);setSelectedNodeId('');setUndoStack(current=>current.slice(0,-1))}
  const redo=()=>{if(!redoStack.length)return;const next=redoStack[0];setUndoStack(current=>[...current,getSnapshot()].slice(-60));setMeasurements(next.measurements);setCurveControls(next.curveControls||{});setPieceSeamAllowances(next.pieceSeamAllowances||{});setPathNodes(next.pathNodes||{});setCustomPieces(next.customPieces??null);setSelectedNodeId('');setRedoStack(current=>current.slice(1))}
  const svgPointFromEvent=event=>{const svg=svgRef.current;if(!svg)return{x:0,y:0};const point=svg.createSVGPoint();point.x=event.clientX;point.y=event.clientY;const local=point.matrixTransform(svg.getScreenCTM().inverse());return{x:local.x,y:local.y}}
  const startHandleDrag=(event,handle,type='measurement')=>{event.preventDefault();event.stopPropagation();if(!svgRef.current)return;dragRef.current={handle,type,snapshot:getSnapshot()};svgRef.current.setPointerCapture(event.pointerId)}
  const moveHandleDrag=event=>{if(!dragRef.current)return;const point=svgPointFromEvent(event),{handle,type}=dragRef.current;if(type==='anchor'){setPathNodes(current=>({...current,[active.id]:moveEditablePatternNode(current[active.id]||[],handle.id,point.x,point.y)}));return}if(type==='node-in'||type==='node-out'){setPathNodes(current=>({...current,[active.id]:moveEditablePatternHandle(current[active.id]||[],handle.id,type==='node-in'?'in':'out',point.x,point.y)}));return}if(type==='bezier'){setCurveControls(current=>({...current,[handle.keyX]:clampCurveOffset(point.x-handle.baseX),[handle.keyY]:clampCurveOffset(point.y-handle.baseY)}));return}const coordinate=handle.axis==='x'?point.x:point.y;const gradedValue=(coordinate-handle.offset)/handle.factor;const baseValue=ungradeMeasurement(handle.field,gradedValue,selectedSize);setMeasurements(current=>({...current,[handle.field]:clamp(baseValue)}))}
  const finishHandleDrag=()=>{if(!dragRef.current)return;const snapshot=dragRef.current.snapshot;dragRef.current=null;pushMeasurementHistory(snapshot)}
  const addPointAtEvent=event=>{if(!isAddingPoint)return;event.preventDefault();const point=svgPointFromEvent(event);const existing=pathNodes[active.id]||sampleEditableNodes(active.path,makeNodeId);if(existing.length<3)return;const newId=makeNodeId();const next=insertEditablePatternNode(existing,point,newId);pushMeasurementHistory(getSnapshot());setPathNodes(current=>({...current,[active.id]:next}));setSelectedNodeId(newId);setIsAddingPoint(false)}
  const deleteSelectedPoint=()=>{if(!selectedNodeId)return;const nodes=pathNodes[active.id]||[];if(nodes.length<=3)return;pushMeasurementHistory(getSnapshot());setPathNodes(current=>({...current,[active.id]:removeEditablePatternNode(current[active.id]||[],selectedNodeId)}));setSelectedNodeId('')}

  const samplePiecePolygon=piece=>{
    if(piece.polygonPoints?.length>=3)return piece.polygonPoints;
    const path=document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d',piece.path);
    const length=path.getTotalLength();if(!Number.isFinite(length)||length<1)return [];
    const count=Math.max(80,Math.min(500,Math.ceil(length*3)));
    return Array.from({length:count},(_,index)=>{const p=path.getPointAtLength(length*index/count);return{x:p.x,y:p.y}});
  };
  const polygonPath=points=>'M '+points.map(p=>p.x.toFixed(3)+' '+p.y.toFixed(3)).join(' L ')+' Z';
  const pieceFromPolygon=(source,points,id,name)=>{
    const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
    return {...source,id,name,path:polygonPath(points),polygonPoints:points,w:Math.max(...xs)-Math.min(...xs),h:Math.max(...ys)-Math.min(...ys),darts:[]};
  };
  const finishSplit=event=>{
    if(!isSplittingPiece)return;event.preventDefault();const point=svgPointFromEvent(event);
    if(splitPoints.length===0){setSplitPoints([point]);return}
    const halves=splitPolygonAtLine(samplePiecePolygon(active),splitPoints[0],point);
    if(halves.length!==2){setSplitPoints([]);setIsSplittingPiece(false);setMarkerError('خط الفصل لازم يقطع حدود القطعة في نقطتين فقط. جرّب موضعين مختلفين.');return}
    pushMeasurementHistory(getSnapshot());
    const next=[...pieces.filter(piece=>piece.id!==active.id),pieceFromPolygon(active,halves[0],active.id+'-part-a','جزء أول · '+active.name),pieceFromPolygon(active,halves[1],active.id+'-part-b','جزء ثانٍ · '+active.name)];
    setCustomPieces(next);setPathNodes(current=>{const copy={...current};delete copy[active.id];return copy});
    setSelected(active.id+'-part-a');setSelectedPieceIds(current=>current.filter(id=>id!==active.id));setMergeSelection([active.id+'-part-a',active.id+'-part-b']);setSplitPoints([]);setIsSplittingPiece(false);setMarkerResult(null);setMarkerError('');
  };
  const mergeSelectedPieces=()=>{
    if(mergeSelection.length!==2)return;
    const firstId=mergeSelection[0],secondId=mergeSelection[1],first=pieces.find(piece=>piece.id===firstId),second=pieces.find(piece=>piece.id===secondId);
    if(!first||!second)return;
    const merged=mergeAdjacentPolygons(samplePiecePolygon(first),samplePiecePolygon(second));
    if(!merged.length){setMarkerError('الدمج متاح للقطعتين المتجاورتين اللتين تشتركان في ضلع كامل.');return}
    pushMeasurementHistory(getSnapshot());const combined=pieceFromPolygon(first,merged,first.id+'-merged','قطعة مدمجة · '+first.name);
    setCustomPieces([...pieces.filter(piece=>piece.id!==firstId&&piece.id!==secondId),combined]);
    setPathNodes(current=>{const copy={...current};delete copy[firstId];delete copy[secondId];return copy});
    setSelected(combined.id);setMergeSelection([]);setSelectedPieceIds(current=>current.filter(id=>id!==firstId&&id!==secondId));setMarkerResult(null);setMarkerError('');
  };
  const addCustomPiece=()=>{
    const width=Number(newPieceWidth),height=Number(newPieceHeight);
    if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0){setMarkerError('أدخل عرضًا وارتفاعًا أكبر من صفر للقطعة الجديدة.');return}
    pushMeasurementHistory(getSnapshot());const id='custom-piece-'+(customPieces?.length||pieces.length)+'-'+Date.now();
    const path='M 0 0 L '+width+' 0 L '+width+' '+height+' L 0 '+height+' Z';
    const piece={id,name:newPieceName.trim()||'قطعة جديدة',kind:newPieceType,path,polygonPoints:[{x:0,y:0},{x:width,y:0},{x:width,y:height},{x:0,y:height}],w:width,h:height,darts:[]};
    setCustomPieces([...pieces,piece]);setSelected(id);setMarkerResult(null);setMarkerError('');
  };
  const deleteActivePiece=()=>{
    if(pieces.length<=1){setMarkerError('لا يمكن حذف آخر قطعة في الباترون.');return}
    pushMeasurementHistory(getSnapshot());const next=pieces.filter(piece=>piece.id!==active.id);setCustomPieces(next);
    setPathNodes(current=>{const copy={...current};delete copy[active.id];return copy});
    setSelected(next[0].id);setSelectedPieceIds(current=>current.filter(id=>id!==active.id));setMergeSelection(current=>current.filter(id=>id!==active.id));setMarkerResult(null);setMarkerError('');
  };

  const selectedNode=(resolvedPathNodes[active.id]||[]).find(node=>node.id===selectedNodeId)
  const activeEdgeMeasurements=measureSvgPathSegments(active.path)
  const approvePattern=()=>{
    if (Object.keys(measurementErrors).length || invalidEngineeringCount) return
    setApprovedPattern({pieces:pieces.map(piece=>({...piece})),selectedSize,measurements:{...sizedMeasurements},pieceSeamAllowances:{...pieceSeamAllowances},cutQuantities:{...cutQuantities},approvedAt:new Date().toISOString()})
  }
  const leavePatternPreview=()=>{setIsPreviewing(false);setApprovedPattern(null)}
  const linkSelectedPoint=(field,axis)=>{if(!selectedNode)return;pushMeasurementHistory(getSnapshot());setPathNodes(current=>({...current,[active.id]:linkEditablePatternNode(current[active.id]||[],selectedNodeId,field,axis,sizedMeasurements[field])}))}
  const renderPiece=(piece,stroke='#273a32',width='.35',fill='#f4f0e5',opacity=1)=> <g opacity={opacity}><path d={piece.path} fill={fill} stroke={stroke} strokeWidth={width} strokeLinejoin="round"/>{showDarts&&piece.darts.map((dart,index)=><g key={index}><path d={dart.d} fill="none" stroke="#b46c4f" strokeWidth=".28" strokeDasharray="1 0.6"/><text x="1" y={piece.h-1-index*2} fontSize="1.8" fill="#9b6048">{dart.label}</text></g>)}</g>
  const toggleTransferPiece=id=>setSelectedPieceIds(current=>current.includes(id)?current.filter(value=>value!==id):[...current,id])
  const selectAllTransferPieces=()=>setSelectedPieceIds(pieces.map(piece=>piece.id))
  const clearTransferSelection=()=>setSelectedPieceIds([])
  const sendToCanvas=()=>{
    const chosenPieces=pieces.filter(piece=>selectedPieceIds.includes(piece.id))
    if(!chosenPieces.length)return
    const transferable=chosenPieces.map(piece=>({
      ...piece,
      darts:showDarts?piece.darts:[],
      seamAllowanceCm:Number(pieceSeamAllowances[piece.id]??numericMeasurements.seam),
      sewingPath:piece.path,
      cutPath:createOffsetPath(piece.path,Number(pieceSeamAllowances[piece.id]??numericMeasurements.seam)),
    }));
    onSendToCanvas?.({pieces:transferable,selectedSize,measurements:sizedMeasurements,showAllowance});
  }
  const getIndustrialExportPieces=()=>pieces.map(piece=>{
    const allowance=Number(pieceSeamAllowances[piece.id]??numericMeasurements.seam)
    const cutPath=createOffsetPath(piece.path,allowance)
    const edgeMeasurements=measureSvgPathSegments(piece.path).map(edge=>({length:edge.length}))
    return {...piece,sewingPath:piece.path,cutPath:cutPath||piece.path,cutQuantity:Number(cutQuantities[piece.id]??piece.cutQuantity??1),seamAllowanceCm:allowance,edgeMeasurements}
  })
  const conformance=getPatternConformanceReport(getIndustrialExportPieces(),{invalidMeasurements:Object.keys(measurementErrors)})
  const exportDxf=()=>{
    const data=buildPatternDxf(getIndustrialExportPieces(),{size:selectedSize})
    downloadBlob(data,'application/dxf',`vestra-pattern-size-${selectedSize}.dxf`)
  }
  const exportIndustrialPdf=async()=>{
    const bytes=await buildPatternPdf(getIndustrialExportPieces(),{size:selectedSize,overlapCm:1})
    downloadBlob(bytes,'application/pdf',`vestra-pattern-1to1-a4-size-${selectedSize}.pdf`)
  }
  const exportSewingSheet=async()=>{
    const bytes=await buildSewingPreparationPdf(getIndustrialExportPieces(),{size:selectedSize})
    downloadBlob(bytes,'application/pdf',`vestra-sewing-preparation-size-${selectedSize}.pdf`)
  }
  const exportSvg=()=>{
    const svg=buildPatternSvg(getIndustrialExportPieces(),{size:selectedSize})
    downloadBlob(svg,'image/svg+xml',`vestra-pattern-cm-size-${selectedSize}.svg`)
  }
  return <section className="vestra-pattern-studio" dir="rtl">
    <header className="vestra-pattern-heading"><div><span>VESTRA · PATTERN LAB</span><h3>معمل الباترونات الاحترافية</h3><p>تشكيل منحنيات وبنسات مع تدريج المقاسات مباشرة.</p></div><div className="vestra-pattern-heading-actions"><span className={"vestra-pattern-conformance-badge "+(conformance.passed?"ok":"warn")} role="status">{conformance.passed?"الباترون متطابق ✓":`${conformance.failures} ملاحظات قبل التصدير`}</span><button type="button" onClick={undo} disabled={!undoStack.length} title="تراجع"><Undo2 size={15}/> تراجع</button><button type="button" onClick={redo} disabled={!redoStack.length} title="إعادة"><Redo2 size={15}/> إعادة</button><button type="button" className="vestra-pattern-send" onClick={sendToCanvas} disabled={!selectedPieceIds.length}><Layers3 size={16}/> إرسال المحدد ({selectedPieceIds.length})</button><button type="button" onClick={exportSvg}><Download size={16}/> SVG</button><button type="button" onClick={exportIndustrialPdf}><Printer size={16}/> PDF صناعي 1:1 · A4</button><button type="button" onClick={exportDxf}><Download size={16}/> DXF · Layers</button><button type="button" onClick={exportSewingSheet}><Download size={16}/> ورقة تجهيز الخياطة</button><button type="button" className="vestra-pattern-review-toggle" onClick={()=>{if(isPreviewing){leavePatternPreview()}else{setApprovedPattern(null);setIsPreviewing(true)}}}>{isPreviewing?'العودة للمحرر':'معاينة قبل الاعتماد'}</button></div></header>
    <div className="vestra-pattern-transfer" aria-label="اختيار قطع الباترون للإرسال"><div className="vestra-pattern-transfer-head"><div><strong>اختار القطع اللي هتنتقل للوحة التصميم</strong><small>حدد قطعة واحدة أو أكثر؛ القطع غير المحددة مش هتتبعت.</small></div><span>{selectedPieceIds.length} من {pieces.length} محدد</span></div><div className="vestra-pattern-transfer-actions"><button type="button" onClick={selectAllTransferPieces}>تحديد الكل</button><button type="button" onClick={clearTransferSelection} disabled={!selectedPieceIds.length}>إلغاء التحديد</button></div><div className="vestra-pattern-transfer-list">{pieces.map(piece=><label key={piece.id} className={selectedPieceIds.includes(piece.id)?'selected':''}><input type="checkbox" checked={selectedPieceIds.includes(piece.id)} onChange={()=>toggleTransferPiece(piece.id)}/><span>{piece.name}</span><small>{piece.w.toFixed(1)} × {piece.h.toFixed(1)} سم</small></label>)}</div></div>
    <div className="vestra-pattern-layout" hidden={isPreviewing}>
      <aside className="vestra-pattern-controls">
        <PatternAIAssistant user={user} measurements={measurements} pieces={pieces} onApplyProposal={applyAiProposal} onNotice={onNotice}/>
        {FIELD_GROUPS.map(group=><div className="vestra-pattern-card" key={group.title}><h4><Ruler size={16}/>{group.title}</h4><div className="vestra-measure-grid">{group.fields.map(([key,label])=>{const error=measurementErrors[key];const errorId='pattern-measurement-error-'+key;return <label key={key} className={error?'has-error':''}><span><span className="vestra-measure-label">{label}<MeasurementHelp field={key} label={label} range={PATTERN_MEASUREMENT_RANGES[key]} /></span><small>سم</small></span><input type="number" min={PATTERN_MEASUREMENT_RANGES[key]?.[0]??0} max={PATTERN_MEASUREMENT_RANGES[key]?.[1]??250} step=".5" value={measurements[key]??''} onChange={e=>update(key,e.target.value)} aria-invalid={Boolean(error)} aria-describedby={error?errorId:undefined}/>{error&&<small className="vestra-measurement-error" id={errorId}>{error}</small>}</label>})}</div></div>)}
        <div className="vestra-pattern-card"><h4><SlidersHorizontal size={16}/> إعدادات العرض والتدريج</h4><label className="vestra-pattern-size"><span>المقاس الحالي</span><select value={selectedSize} onChange={e=>setSelectedSize(Number(e.target.value))}>{[34,36,38,40,42,44].map(size=><option key={size} value={size}>مقاس {size}{size===38?' · الأساسي':''}</option>)}</select></label><label className="vestra-pattern-check"><input type="checkbox" checked={showAllowance} onChange={e=>setShowAllowance(e.target.checked)}/> إظهار بدل الخياطة</label><label className="vestra-pattern-check"><input type="checkbox" checked={showDarts} onChange={e=>setShowDarts(e.target.checked)}/> إظهار البنسات</label><label className="vestra-pattern-check"><input type="checkbox" checked={showGrading} onChange={e=>setShowGrading(e.target.checked)}/> مقارنة خطوط تدريج المقاسات</label><label className="vestra-pattern-check"><input type="checkbox" checked={showGrid} onChange={e=>setShowGrid(e.target.checked)}/> شبكة القياس</label><label className="vestra-pattern-check"><input type="checkbox" checked={showControlPoints} onChange={e=>setShowControlPoints(e.target.checked)}/> إظهار نقاط التحكم القابلة للسحب</label><label className="vestra-pattern-check"><input type="checkbox" checked={showEdgeMeasurements} onChange={e=>setShowEdgeMeasurements(e.target.checked)}/> إظهار أطوال الحواف بالسنتيمتر</label><div className="vestra-pattern-curve-help"><strong>تحرير منحنيات Bézier</strong><span>اسحب النقاط البرتقالية لتغيير شكل الرقبة وحردة الإبط ورأس الكم مباشرة.</span></div><p className="vestra-pattern-note"><Info size={14}/> التدريج الحالي تقديري انطلاقًا من مقاس 38 وبزيادات قياسية مبسطة؛ يفضّل ضبطه حسب جدول المقاسات والعينة الفعلية.</p><button className="vestra-pattern-reset" type="button" onClick={reset}><RotateCcw size={14}/> استعادة الإعدادات الافتراضية</button></div>
        <div className="vestra-pattern-card vestra-engineering-card"><h4><Ruler size={16}/> فحص هندسي وتخطيط القماش</h4><div className="vestra-engineering-status"><strong>{invalidEngineeringCount===0&&Object.keys(measurementErrors).length===0?'بيانات القطع الأساسية سليمة':'توجد بيانات تحتاج مراجعة'}</strong><span>{getPatternPieceStatusLabel({ totalPieces: engineeringChecks.length, invalidPieceCount: invalidEngineeringCount, hasInvalidMeasurements: Object.keys(measurementErrors).length > 0 })}</span></div>{(Object.keys(measurementErrors).length>0||invalidEngineeringCount>0)&&<p className="vestra-engineering-issues" role="status">{Object.keys(measurementErrors).length>0?'فيه مقاسات محتاجة مراجعة':`فيه ${invalidEngineeringCount} قطعة محتاجة مراجعة أبعادها أو كمية قصها`}</p>}<label className="vestra-pattern-size"><span>عرض القماش (سم)</span><input type="number" min="20" max="300" step="1" value={fabricWidth} onChange={event=>{setFabricWidth(event.target.value);setMarkerResult(null)}}/></label><div className="vestra-fabric-widths" role="group" aria-label="عروض القماش الشائعة"><span>عروض جاهزة</span>{[90,110,140,150,160].map(width=><button key={width} type="button" className={Number(fabricWidth)===width?'active':''} onClick={()=>{setFabricWidth(String(width));setMarkerResult(null);calculateMarker(width)}}>{width}</button>)}</div><div className="vestra-engineering-quantities">{pieces.map(piece=>{
          const quantityValue=cutQuantities[piece.id]??'1'
          const allowanceValue=pieceSeamAllowances[piece.id]??numericMeasurements.seam
          const pieceErrors=getPieceEngineeringFieldErrors({cutQuantity:quantityValue,seamAllowanceCm:allowanceValue})
          const quantityErrorId='piece-quantity-error-'+piece.id
          const allowanceErrorId='piece-allowance-error-'+piece.id
          return <div className="vestra-piece-engineering-row" key={piece.id}>
            <label className={pieceErrors.cutQuantity?'has-error':''}><span>{piece.name} <small>عدد القص</small></span><input aria-label={'عدد قص '+piece.name} type="number" min="1" max="20" value={quantityValue} aria-invalid={Boolean(pieceErrors.cutQuantity)} aria-describedby={pieceErrors.cutQuantity?quantityErrorId:undefined} onChange={event=>{setCutQuantities(current=>({...current,[piece.id]:event.target.value}));setMarkerResult(null)}}/>{pieceErrors.cutQuantity&&<small className="vestra-measurement-error" id={quantityErrorId}>{pieceErrors.cutQuantity}</small>}</label>
            <label className={pieceErrors.seamAllowanceCm?'has-error':''}><span>بدل الخياطة <small>سم · مستقل</small></span><input aria-label={'بدل خياطة '+piece.name} type="number" min="0" max="10" step="0.1" value={allowanceValue} aria-invalid={Boolean(pieceErrors.seamAllowanceCm)} aria-describedby={pieceErrors.seamAllowanceCm?allowanceErrorId:undefined} onChange={event=>{pushMeasurementHistory(getSnapshot());setPieceSeamAllowances(current=>({...current,[piece.id]:event.target.value}));setMarkerResult(null)}}/>{pieceErrors.seamAllowanceCm&&<small className="vestra-measurement-error" id={allowanceErrorId}>{pieceErrors.seamAllowanceCm}</small>}</label>
          </div>})}</div><button className="vestra-pattern-reset" type="button" onClick={()=>calculateMarker()}>احسب توزيع القطع واستهلاك القماش</button>{markerError&&<p className="vestra-engineering-error" role="alert">{markerError}</p>}{markerResult&&(()=>{const selectedResult=markerMode==='quick'?markerResult.quick:markerMode==='nesting'?markerResult.nesting:markerResult.outline;const activePlacements=markerMode==='nesting'?markerResult.nesting.placements:markerResult.quick.placements;return <div className="vestra-marker-result"><strong>مقارنة استهلاك القماش — تقدير تعليمي وليس مخطط قص صناعي</strong><div className="vestra-marker-mode"><button type="button" className={markerMode==='outline'?'active':''} onClick={()=>setMarkerMode('outline')}>قياس حدود القص الفعلية</button><button type="button" className={markerMode==='quick'?'active':''} onClick={()=>setMarkerMode('quick')}>تقدير سريع · مستطيلات</button><button type="button" className={markerMode==='nesting'?'active':''} onClick={()=>setMarkerMode('nesting')}>التعشيق الفعلي</button></div><div className="vestra-marker-mode"><label>اتجاه النسيج <select value={grainPolicy} onChange={e=>{setGrainPolicy(e.target.value);setMarkerResult(null)}}><option value="fixed">إجباري · منع الدوران</option><option value="allow-180">يسمح بدوران 180°</option></select></label><label>اتجاه النقش <select value={printDirection} onChange={e=>{setPrintDirection(e.target.value);setMarkerResult(null)}}><option value="none">بدون</option><option value="vertical">طولي</option><option value="horizontal">عرضي</option></select></label></div><div className="vestra-marker-comparison"><article className={markerMode==='quick'?'selected':''}><b>التقدير السريع · المستطيلات</b><span>الطول: <strong>{markerResult.quick.usedLength.toFixed(1)} سم</strong></span><span>الاستغلال: <strong>{(markerResult.quick.utilization*100).toFixed(1)}%</strong></span></article><article className={markerMode==='outline'?'selected':''}><b>قياس حدود القص الفعلية</b><span>الطول: <strong>{markerResult.outline.usedLength.toFixed(1)} سم</strong></span><span>الاستغلال: <strong>{(markerResult.outline.utilization*100).toFixed(1)}%</strong></span><span>مساحة حدود القص: <strong>{markerResult.outline.outlineArea.toFixed(1)} سم²</strong></span></article></div><p className="vestra-fabric-shrinkage">زوّد 10% على طول القماش اللي فوق للانكماش بعد الغسيل أو لمطابقة النقشة قبل ما تشتري.</p><div><span>فرق احتساب المساحة (حدود القص مقابل المستطيلات)</span><b>{(Math.max(0,markerResult.outline.bboxUtilization-markerResult.outline.utilization)*100).toFixed(1)} نقطة مئوية</b></div>{markerResult.nesting&&<><div><span>التعشيق الفعلي · طول القماش</span><b>{markerResult.nesting.usedLength.toFixed(1)} سم</b></div><div><span>استغلال حدود القص</span><b>{(markerResult.nesting.utilization*100).toFixed(1)}%</b></div><div><span>الفرق عن التقدير السريع</span><b>{(markerResult.quick.usedLength-markerResult.nesting.usedLength).toFixed(1)} سم · {(markerResult.nesting.utilization*100-markerResult.quick.utilization*100).toFixed(1)} نقطة</b></div>{!markerResult.nesting.allPlaced&&<p className="vestra-engineering-error" role="alert">تحذير: لم يتم تعشيق كل القطع. القطع غير الموضوعة: {markerResult.nesting.unplaced.map(p=>p.id+' #'+p.copy).join('، ')}</p>}</>}<div className="vestra-marker-visual"><svg viewBox={'0 0 '+selectedResult.fabricWidth+' '+Math.max(1,selectedResult.usedLength)} role="img" aria-label="معاينة تقديرية لمواضع القطع باستخدام التوزيع المستطيلي المرجعي">{activePlacements.map(placement=><g key={placement.id+'-'+placement.copy}>{markerMode==='nesting'&&placement.points?<polygon points={placement.points.map(p=>p.x+','+p.y).join(' ')} fill="#dce9e2" stroke="#47766b" strokeWidth="0.45"/>:<rect x={placement.x} y={placement.y} width={placement.width} height={placement.height} rx="0.7" fill="#dce9e2" stroke="#47766b" strokeWidth="0.45"/>}<text x={placement.x+placement.width/2} y={placement.y+placement.height/2} textAnchor="middle" dominantBaseline="middle" fontSize={Math.max(2,Math.min(5,placement.width/5))} fill="#243b34">{PIECE_LABELS[placement.id]||placement.id}</text></g>)}</svg><div className="vestra-marker-figures"><strong>أرقامك</strong><div><span>طول القماش</span><b>{selectedResult.usedLength.toFixed(1)} سم</b></div><div><span>نسبة الاستغلال</span><b>{(selectedResult.utilization*100).toFixed(1)}%</b></div><div><span>مساحة القطع</span><b>{markerResult.outline.outlineArea.toFixed(0)} سم²</b></div><div><span>عرض القماش</span><b>{selectedResult.fabricWidth} سم</b></div><div><span>القطع</span><b>{activePlacements.length} من {pieces.reduce((sum,piece)=>sum+Number(cutQuantities[piece.id]||1),0)}</b></div></div></div><small>في هذا الجزء نقيس مساحة حدود القص المتسامبلة بعد بدل الخياطة. التعشيق خوارزمية تعليمية هندسية وليست اعتمادًا صناعيًا لمخطط القص. اتجاه النقش الطولي أو العرضي يقفل تدوير 180° للمحافظة على اتجاه الطبعة.</small></div>})()}</div>
      </aside>
      <div className="vestra-pattern-workspace">
        <div className="vestra-piece-management">
  <div className="vestra-piece-management-actions"><button type="button" className={isSplittingPiece?'active':''} onClick={()=>{setIsSplittingPiece(value=>!value);setSplitPoints([]);setIsAddingPoint(false)}}>✂ فصل القطعة بخط</button><span>{isSplittingPiece?(splitPoints.length?'اختار نقطة ثانية على القطعة':'اختار أول نقطة لخط الفصل'):'الفصل: اختار نقطتين يمر بهما خط القطع'}</span><button type="button" onClick={mergeSelectedPieces} disabled={mergeSelection.length!==2}>دمج القطعتين المحددتين</button><button type="button" className="danger" onClick={deleteActivePiece}>حذف القطعة الحالية</button></div>
  <div className="vestra-piece-merge-list">{pieces.map(piece=><label key={piece.id}><input type="checkbox" checked={mergeSelection.includes(piece.id)} onChange={event=>setMergeSelection(current=>event.target.checked?(current.length<2?[...current,piece.id]:[current[1],piece.id]):current.filter(id=>id!==piece.id))}/>{piece.name}</label>)}</div>
  <div className="vestra-piece-add-form"><strong>إضافة قطعة جديدة</strong><input aria-label="اسم القطعة الجديدة" value={newPieceName} onChange={event=>setNewPieceName(event.target.value)}/><select aria-label="نوع القطعة" value={newPieceType} onChange={event=>setNewPieceType(event.target.value)}><option value="custom">قطعة عامة</option><option value="bodice">صدر</option><option value="skirt">تنورة</option><option value="sleeve">كم</option><option value="trouser">بنطلون</option></select><label>العرض سم<input type="number" min="0.1" step="0.5" value={newPieceWidth} onChange={event=>setNewPieceWidth(event.target.value)}/></label><label>الارتفاع سم<input type="number" min="0.1" step="0.5" value={newPieceHeight} onChange={event=>setNewPieceHeight(event.target.value)}/></label><button type="button" onClick={addCustomPiece}>＋ إضافة القطعة</button></div>
</div>
<nav className="vestra-pattern-piece-tabs">{pieces.map(piece=><button key={piece.id} type="button" className={selected===piece.id?'active':''} onClick={()=>setSelected(piece.id)}>{piece.name}</button>)}</nav>
        <div className={'vestra-pattern-preview '+(showGrid?'grid-on':'')}><div className="vestra-pattern-node-toolbar"><button type="button" className={isAddingPoint?'active':''} onClick={()=>setIsAddingPoint(value=>!value)}>＋ إضافة نقطة</button><button type="button" onClick={deleteSelectedPoint} disabled={!selectedNode||(pathNodes[active.id]||[]).length<=3}>حذف النقطة المحددة</button><span>{(pathNodes[active.id]||[]).length?('نقاط قابلة للتحرير: '+pathNodes[active.id].length):'اضغط إضافة نقطة ثم اختر موضعًا على القطعة'}</span></div>{selectedNode&&<div className="vestra-pattern-node-link"><strong>النقطة المحددة</strong><span>({selectedNode.x.toFixed(1)}, {selectedNode.y.toFixed(1)}) سم</span><label>ربط بمحور X<select defaultValue="" onChange={event=>{if(event.target.value)linkSelectedPoint(event.target.value,'x')}}><option value="">إحداثي حر</option>{Object.entries(MEASUREMENT_LABELS).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label><label>ربط بمحور Y<select defaultValue="" onChange={event=>{if(event.target.value)linkSelectedPoint(event.target.value,'y')}}><option value="">إحداثي حر</option>{Object.entries(MEASUREMENT_LABELS).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label></div>}<svg ref={svgRef} viewBox={`-8 -10 ${Math.max(80,active.w+18)} ${Math.max(80,active.h+22)}`} style={{width:scale+'%',maxWidth:'100%'}} role="application" aria-label={active.name} onPointerMove={moveHandleDrag} onPointerUp={finishHandleDrag} onPointerCancel={finishHandleDrag} onClick={isSplittingPiece?finishSplit:addPointAtEvent}><defs><pattern id="pattern-grid" width="1" height="1" patternUnits="userSpaceOnUse"><path d="M 1 0 L 0 0 0 1" fill="none" stroke="#d8ded6" strokeWidth=".035"/></pattern></defs>{showGrid&&<rect x="-8" y="-10" width={active.w+18} height={active.h+22} fill="url(#pattern-grid)"/>}{showGrading&&gradedPieces.map(({size,piece})=><path key={size} d={piece.path} fill="none" stroke="#648a78" strokeWidth=".22" strokeDasharray="1.4 1" opacity=".72"/>)}{renderPiece(active)}{showAllowance&&activeCutPath&&<path d={activeCutPath} fill="none" stroke="#d28b68" strokeWidth=".35" strokeDasharray=".8 .5" strokeLinejoin="round"/>}{showEdgeMeasurements&&activeEdgeMeasurements.map(edge=><g key={'sew-'+edge.index} className="vestra-edge-measure-label"><rect x={edge.x-5.5} y={edge.y-1.5} width="11" height="3" rx=".7"/><text x={edge.x} y={edge.y+.65} textAnchor="middle">خياطة {edge.index} · {edge.length.toFixed(1)} سم</text></g>)}<path d={`M ${active.w/2} 4 V ${Math.max(8,active.h-4)}`} stroke="#47877f" strokeWidth=".25" strokeDasharray="2 1"/>{showControlPoints&&getEditableHandles(active,sizedMeasurements).filter(handle=>!handle.dart||showDarts).map(handle=><g key={handle.id} className={handle.dart?'vestra-pattern-handle dart':'vestra-pattern-handle'}><circle cx={handle.x} cy={handle.y} r="1.35" className="vestra-pattern-handle-hit" onPointerDown={event=>startHandleDrag(event,handle)} role="slider" tabIndex="0" aria-label={handle.label} aria-valuemin="0" aria-valuemax="250" aria-valuenow={Math.round(sizedMeasurements[handle.field]*10)/10} onKeyDown={event=>{if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.key))return;event.preventDefault();const delta=(event.key==='ArrowUp'||event.key==='ArrowRight'?1:-1)*(event.shiftKey?2:.5);const next=clamp(measurements[handle.field]+delta);pushMeasurementHistory(getSnapshot());setMeasurements(current=>({...current,[handle.field]:next}))}}/><text x={handle.x+1.8} y={handle.y-1.5} className="vestra-pattern-handle-label">{handle.label}</text></g>)}{showControlPoints&&getBezierHandles(active,sizedMeasurements,curveControls).map(handle=><g key={handle.id} className="vestra-pattern-handle bezier"><circle cx={handle.x} cy={handle.y} r="1.7" className="vestra-pattern-handle-hit" onPointerDown={event=>startHandleDrag(event,handle,'bezier')} role="slider" tabIndex="0" aria-label={handle.label} aria-valuemin="-100" aria-valuemax="100" aria-valuenow={Math.round(((curveControls[handle.keyX]||0)+(curveControls[handle.keyY]||0))*10)/10} onKeyDown={event=>{if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.key))return;event.preventDefault();const dx=event.key==='ArrowLeft'?-1:event.key==='ArrowRight'?1:0;const dy=event.key==='ArrowUp'?-1:event.key==='ArrowDown'?1:0;const step=event.shiftKey?2:.5;pushMeasurementHistory(getSnapshot());setCurveControls(current=>({...current,[handle.keyX]:clampCurveOffset((current[handle.keyX]||0)+dx*step),[handle.keyY]:clampCurveOffset((current[handle.keyY]||0)+dy*step)}))}}/><text x={handle.x+2} y={handle.y-2} className="vestra-pattern-handle-label">{handle.label}</text></g>)}{(resolvedPathNodes[active.id]||[]).map(node=><g key={node.id} className="vestra-pattern-edit-node"><line x1={node.x} y1={node.y} x2={node.in?.x??node.x} y2={node.in?.y??node.y}/><line x1={node.x} y1={node.y} x2={node.out?.x??node.x} y2={node.out?.y??node.y}/><circle cx={node.in?.x??node.x} cy={node.in?.y??node.y} r=".75" className="vestra-pattern-node-handle" onPointerDown={event=>{setSelectedNodeId(node.id);startHandleDrag(event,node,'node-in')}}/><circle cx={node.out?.x??node.x} cy={node.out?.y??node.y} r=".75" className="vestra-pattern-node-handle" onPointerDown={event=>{setSelectedNodeId(node.id);startHandleDrag(event,node,'node-out')}}/><circle cx={node.x} cy={node.y} r="1.15" className={selectedNodeId===node.id?'vestra-pattern-node-anchor selected':'vestra-pattern-node-anchor'} onPointerDown={event=>{setSelectedNodeId(node.id);startHandleDrag(event,node,'anchor')}} role="button" tabIndex="0" aria-label={'نقطة باترون '+node.id}/></g>)}<text x={active.w/2} y="-3" textAnchor="middle" fontSize="2.8" fill="#273a32">{active.name} · مقاس {selectedSize}</text><text x="0" y={active.h+5} fontSize="2" fill="#66736c">خط النسيج ↑ ({Math.max(0,active.h-8).toFixed(1)} سم) · خط الخياطة أخضر · خط القص برتقالي · بدل الخياطة {activeSeamAllowance.toFixed(1)} سم</text></svg></div>

        <div className="vestra-pattern-footer"><span><Move size={13}/> اسحب نقاط التحكم لتعديل الأبعاد · {active.w.toFixed(1)} × {active.h.toFixed(1)} سم</span><label>تكبير <input type="range" min="70" max="140" value={scale} onChange={e=>setScale(Number(e.target.value))}/>{scale}%</label><button type="button" onClick={()=>window.print()}><Printer size={15}/> طباعة</button></div>
      </div>
    </div>
    {isPreviewing&&<section className="vestra-pattern-review" aria-label="معاينة الباترون قبل الاعتماد">
      <div className="vestra-pattern-review-heading"><div><span>VESTRA · FINAL PATTERN REVIEW</span><h4>معاينة الباترون قبل الاعتماد</h4><p>راجع كل قطعة وأطوال الحواف بالسنتيمتر. تقدر ترجع للمحرر في أي وقت قبل تثبيت النسخة.</p></div><div className="vestra-pattern-review-summary"><strong>{pieces.length} قطع</strong><span>مقاس {selectedSize} · جميع الأطوال بالسنتيمتر</span></div></div>
      <div className={"vestra-pattern-conformance "+(conformance.passed?"ok":"warn")} aria-label="فحوصات الباترون قبل التصدير"><strong>{conformance.passed?'الباترون متطابق ✓ — جاهز للتصدير':`${conformance.failures} من ${conformance.total} فحوصات محتاجة مراجعة`}</strong><ul>{conformance.checks.map(check=><li key={check.id} className={check.passed?'pass':'fail'}><span>{check.passed?'✓':'✕'}</span><div><b>{check.label}</b><small>{check.detail}</small></div></li>)}</ul></div>
      {(approvedPattern?.pieces||pieces).map(piece=>{
        const edgeMeasurements=measureSvgPathSegments(piece.path)
        const cutMeasurementData=showAllowance?measureOffsetPathSegments(piece.path,Number(pieceSeamAllowances[piece.id]??numericMeasurements.seam)):{path:'',segments:[]}
        const cutPath=cutMeasurementData.path
        const cutSegments=cutMeasurementData.segments
        return <article className="vestra-pattern-review-piece" key={piece.id}>
          <div className="vestra-pattern-review-piece-head"><strong>{piece.name}</strong><span>{piece.w.toFixed(1)} × {piece.h.toFixed(1)} سم</span></div>
          <svg viewBox={`-5 -7 ${Math.max(20,piece.w+10)} ${Math.max(20,piece.h+14)}`} role="img" aria-label={`قطعة ${piece.name} مع قياسات الحواف`}>
            <path d={piece.path} fill="#f4f0e5" stroke="#47877f" strokeWidth=".35"/>
            {showAllowance&&cutPath&&<path d={cutPath} fill="none" stroke="#d28b68" strokeWidth=".3" strokeDasharray=".8 .5"/>}
            {edgeMeasurements.map(edge=><g key={'sew-'+edge.index} className="vestra-edge-measure-label"><rect x={edge.x-5.5} y={edge.y-1.5} width="11" height="3" rx=".7"/><text x={edge.x} y={edge.y+.65} textAnchor="middle">{edge.length.toFixed(1)} سم</text></g>)}
            <path d={`M ${piece.w/2} 4 V ${Math.max(8,piece.h-4)}`} stroke="#47877f" strokeWidth=".25" strokeDasharray="2 1"/>
            <text x="0" y="-2" fontSize="2.4" fill="#273a32">{piece.name}</text>
          </svg>
          <div className="vestra-pattern-review-edge-list"><strong>أطوال الحواف — خط الخياطة</strong>{edgeMeasurements.map(edge=><span key={edge.index}>حافة {edge.index}: <b>{edge.length.toFixed(1)} سم</b></span>)}<strong>خط النسيج</strong><span>الطول: <b>{Math.max(0,piece.h-8).toFixed(1)} سم</b></span></div>
          {showAllowance&&<div className="vestra-pattern-review-edge-list"><strong>أطوال الحواف — خط القص بعد بدل الخياطة</strong>{cutSegments.map(edge=><span key={edge.index}>حافة {edge.index}: <b>{edge.length.toFixed(1)} سم</b></span>)}<span>عدد الحواف: <b>{cutSegments.length}</b></span><span>الإجمالي: <b>{cutSegments.reduce((sum,edge)=>sum+edge.length,0).toFixed(1)} سم</b></span></div>}
        </article>
      })}
      <div className="vestra-pattern-review-footer">
        {approvedPattern?<div className="vestra-pattern-approved" role="status"><strong>تم اعتماد نسخة الباترون الحالية</strong><span>{approvedPattern.pieces.length} قطع · مقاس {approvedPattern.selectedSize} · {new Date(approvedPattern.approvedAt).toLocaleString('ar-EG')}</span><small>النسخة مثبتة في مساحة العمل الحالية. للعودة والتعديل اضغط «العودة للمحرر»؛ سيؤدي ذلك إلى إلغاء الاعتماد الحالي.</small></div>:<><p>{invalidEngineeringCount||Object.keys(measurementErrors).length?'لا يمكن اعتماد الباترون قبل تصحيح المقاسات والقطع غير الصالحة.':'راجع الأطوال والأسماء قبل تثبيت النسخة النهائية.'}</p><button type="button" className="vestra-pattern-approve" onClick={approvePattern} disabled={Boolean(invalidEngineeringCount||Object.keys(measurementErrors).length)}>اعتماد الباترون</button></>}
        <button type="button" className="vestra-pattern-back-edit" onClick={leavePatternPreview}>العودة للمحرر</button>
      </div>
    </section>}
    <p className="vestra-pattern-disclaimer">ملاحظة فنية: منحنيات الحردات والبنسات والتدريج أدوات تأسيسية تعليمية وليست نظام باترون صناعي معتمد. يلزم مراجعة خطوط التقاء القطع وعمل عينة اختبار قبل قص القماش النهائي.</p>
  </section>
}
