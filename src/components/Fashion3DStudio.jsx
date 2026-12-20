import { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { ContactShadows, OrbitControls } from '@react-three/drei'
import { BufferGeometry, DataTexture, DoubleSide, ExtrudeGeometry, Float32BufferAttribute, RGBAFormat, RepeatWrapping, SRGBColorSpace, ShapeGeometry, Vector2 } from 'three'
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js'
import { createClothSolver } from './clothPhysicsSolver'
import { applyStitching, buildSeamPairs } from '../fashion/garmentStitching.js'
import { createFabricTextureData, fabricPresets } from '../fashion/fabricSimulation'
import { getFashionPatternPieces } from '../fashion/fashionPatternSchema'
import { buildGarmentAssembly, getAssemblySummary } from '../fashion/garmentAssembly.js'
import './Fashion3DStudio.css'

const garmentOptions = [
  { id: 'dress', label: 'فستان' }, { id: 'top', label: 'قميص / تيشيرت' },
  { id: 'jacket', label: 'جاكيت' }, { id: 'skirt', label: 'تنورة' },
  { id: 'trousers', label: 'بنطلون' }
]
const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
const lerp = (a, b, t) => a + (b - a) * t

function Mannequin({ garment, color, roughness, showBody, showBaseGarment, measurements }) {
  const fabric = useMemo(() => ({ color, roughness, metalness: 0.02 }), [color, roughness])
  const skin = '#d9b9a0'
  const dark = '#403a38'
  const bustRadius = clamp((Number(measurements?.bust) || 92) / (2 * Math.PI * 100), 0.105, 0.19)
  const waistRadius = clamp((Number(measurements?.waist) || 74) / (2 * Math.PI * 100), 0.085, 0.16)
  const hipRadius = clamp((Number(measurements?.hip) || 98) / (2 * Math.PI * 100), 0.11, 0.20)
  const torsoProfile = useMemo(() => [
    new Vector2(waistRadius * 0.96, 0.88),
    new Vector2(waistRadius, 1.02),
    new Vector2(waistRadius * 1.06, 1.2),
    new Vector2(bustRadius * 0.98, 1.42),
    new Vector2(bustRadius, 1.56),
    new Vector2(bustRadius * 0.9, 1.78),
    new Vector2(0.16, 1.91)
  ], [bustRadius, waistRadius])
  return (
    <group position={[0, -0.15, 0]}>
      <mesh position={[0, 2.38, 0]} castShadow><sphereGeometry args={[0.25, 32, 32]} /><meshStandardMaterial color={skin} roughness={0.72} /></mesh>
      <mesh position={[0, 2.08, 0]} castShadow><cylinderGeometry args={[0.105, 0.13, 0.28, 24]} /><meshStandardMaterial color={skin} roughness={0.78} /></mesh>
      {showBody && <mesh castShadow receiveShadow>
        <latheGeometry args={[torsoProfile, 48]} />
        <meshStandardMaterial color={skin} roughness={0.82} />
      </mesh>}
      <mesh position={[0, 0.75, 0]} castShadow><cylinderGeometry args={[waistRadius, hipRadius, 0.36, 36]} /><meshStandardMaterial color={skin} roughness={0.82} /></mesh>
      <mesh position={[-0.16, 0.13, 0]} castShadow><capsuleGeometry args={[0.105, 0.82, 8, 16]} /><meshStandardMaterial color={skin} roughness={0.82} /></mesh>
      <mesh position={[0.16, 0.13, 0]} castShadow><capsuleGeometry args={[0.105, 0.82, 8, 16]} /><meshStandardMaterial color={skin} roughness={0.82} /></mesh>
      <mesh position={[-0.49, 1.35, 0]} rotation={[0, 0, -0.12]} castShadow><capsuleGeometry args={[0.09, 0.86, 8, 16]} /><meshStandardMaterial color={skin} roughness={0.82} /></mesh>
      <mesh position={[0.49, 1.35, 0]} rotation={[0, 0, 0.12]} castShadow><capsuleGeometry args={[0.09, 0.86, 8, 16]} /><meshStandardMaterial color={skin} roughness={0.82} /></mesh>
      <mesh position={[0, 2.66, 0]} castShadow><sphereGeometry args={[0.255, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.48]} /><meshStandardMaterial color={dark} roughness={0.95} /></mesh>
      {showBaseGarment && <>
        {(garment === 'dress' || garment === 'top' || garment === 'jacket') && <>
          <mesh position={[0, 1.53, 0]} castShadow><cylinderGeometry args={[0.325, 0.39, 0.94, 64, 3, true]} /><meshStandardMaterial {...fabric} side={DoubleSide} /></mesh>
          <mesh position={[0, 1.98, 0]} castShadow><cylinderGeometry args={[0.29, 0.325, 0.16, 64, 1, true]} /><meshStandardMaterial {...fabric} side={DoubleSide} /></mesh>
          {garment === 'jacket' && <mesh position={[0, 1.55, 0.012]}><boxGeometry args={[0.018, 0.82, 0.012]} /><meshStandardMaterial color="#eee8dc" roughness={0.65} /></mesh>}
        </>}
        {(garment === 'dress' || garment === 'skirt') && <mesh position={[0, 0.78, 0]} castShadow><cylinderGeometry args={[0.29, garment === 'dress' ? 0.72 : 0.78, 1.15, 64, 4, true]} /><meshStandardMaterial {...fabric} side={DoubleSide} /></mesh>}
        {(garment === 'top' || garment === 'jacket') && <>
          <mesh position={[-0.43, 1.48, 0]} rotation={[0, 0, -0.18]} castShadow><capsuleGeometry args={[0.105, 0.78, 8, 20]} /><meshStandardMaterial {...fabric} /></mesh>
          <mesh position={[0.43, 1.48, 0]} rotation={[0, 0, 0.18]} castShadow><capsuleGeometry args={[0.105, 0.78, 8, 20]} /><meshStandardMaterial {...fabric} /></mesh>
        </>}
        {garment === 'trousers' && <>
          <mesh position={[-0.17, 0.1, 0]} castShadow><cylinderGeometry args={[0.16, 0.135, 1.3, 32, 1, true]} /><meshStandardMaterial {...fabric} side={DoubleSide} /></mesh>
          <mesh position={[0.17, 0.1, 0]} castShadow><cylinderGeometry args={[0.16, 0.135, 1.3, 32, 1, true]} /><meshStandardMaterial {...fabric} side={DoubleSide} /></mesh>
        </>}
      </>}
      <mesh position={[0, -0.47, 0]} receiveShadow><cylinderGeometry args={[0.42, 0.42, 0.07, 48]} /><meshStandardMaterial color="#b8a58b" roughness={0.8} /></mesh>
    </group>
  )
}

function subdivideGeometry(source, levels = 2) {
  let geometry = source.toNonIndexed()
  for (let level = 0; level < levels; level += 1) {
    const input = geometry.attributes.position.array
    const output = []
    const push = (a,b,c) => output.push(...a,...b,...c)
    for (let i = 0; i < input.length; i += 9) {
      const a=[input[i],input[i+1],input[i+2]], b=[input[i+3],input[i+4],input[i+5]], c=[input[i+6],input[i+7],input[i+8]]
      const ab=a.map((v,j)=>(v+b[j])/2), bc=b.map((v,j)=>(v+c[j])/2), ca=c.map((v,j)=>(v+a[j])/2)
      push(a,ab,ca); push(ab,b,bc); push(ca,bc,c); push(ab,bc,ca)
    }
    const next = new (geometry.constructor)()
    next.setAttribute('position', new Float32BufferAttribute(output, 3))
    geometry.dispose()
    geometry = next
  }
  return geometry
}

function createProjection(piece, side, fitScale) {
  const kind = piece.kind || 'bodice'
  const id = piece.pieceId || piece.id || ''
  const isBack = id.includes('back')
  const face = isBack ? -1 : 1
  const m = piece.measurements || {}
  const bust = Number(m.bust) || 92, waist = Number(m.waist) || 74, hip = Number(m.hip) || 98
  const bustR = clamp(bust / (2 * Math.PI * 100), 0.105, 0.19) * fitScale
  const waistR = clamp(waist / (2 * Math.PI * 100), 0.085, 0.16) * fitScale
  const hipR = clamp(hip / (2 * Math.PI * 100), 0.11, 0.20) * fitScale
  const pieceWidthMeters = Math.max(1, Number(piece.width) || 1) / 100
  return (nx, ny, lift = 0) => {
    let x=0,y=0,z=0
    if (kind === 'bodice') {
      const radius = ny < 0.45 ? lerp(bustR*0.88,bustR,ny/0.45) : lerp(bustR,waistR,(ny-0.45)/0.55)
      const theta = Math.min(Math.PI, pieceWidthMeters / radius)
      const angle = nx * theta
      x = side * Math.sin(angle) * radius
      z = face * (Math.cos(angle) * radius + 0.012 + lift)
      y = (1.98 - ny * 0.91) * fitScale + (1-fitScale)*1.2
    } else if (kind === 'skirt') {
      const radius = lerp(waistR,hipR,Math.min(1,ny*1.5)) + ny*0.13*fitScale
      const theta = Math.min(Math.PI, pieceWidthMeters / radius)
      const angle = nx * theta
      x = side * Math.sin(angle) * radius
      z = face * (Math.cos(angle) * radius + 0.012 + lift)
      y = (1.12 - ny * 0.88) * fitScale + (1-fitScale)*0.8
    } else if (kind === 'sleeve') {
      const wrap = nx * Math.PI * 2
      const tubeR = (0.115 + ny * 0.02) * fitScale
      x = side * 0.49 * fitScale + Math.sin(wrap) * tubeR
      y = (1.9 - ny * 0.86) * fitScale + (1-fitScale)*1.2
      z = Math.cos(wrap) * tubeR + face * lift
    } else {
      const wrap = (nx - 0.5) * Math.PI
      x = side * 0.16 * fitScale + Math.sin(wrap) * 0.115
      y = (1.0 - ny * 1.26) * fitScale + (1-fitScale)*0.6
      z = face * (Math.cos(wrap) * 0.115 + lift)
    }
    return [x,y,z]
  }
}

function createPatternGeometry(piece, side, fitScale, options = {}) {
  if (!piece?.path || typeof document === 'undefined') return null
  try {
    const width = Math.max(1, Number(piece.width) || 1), height = Math.max(1, Number(piece.height) || 1)
    const cutPath = piece.cutPath || piece.path
    const thickness = 0.012
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'" viewBox="0 0 '+width+' '+height+'"><path d="'+cutPath.replace(/"/g,'&quot;')+'" fill="#fff"/></svg>'
    const parsed = new SVGLoader().parse(svg)
    const shapes = parsed.paths.flatMap(path => path.toShapes(true))
    if (!shapes.length) return null
    // Keep the closed extruded shell for the static preview; drape uses one sheet surface.
    const raw = options.sheet === true ? new ShapeGeometry(shapes, 24) : new ExtrudeGeometry(shapes, { depth: thickness, bevelEnabled: false, curveSegments: 24, steps: 1 })
    raw.computeBoundingBox()
    const bounds = raw.boundingBox
    const minX=bounds.min.x,maxX=bounds.max.x,minY=bounds.min.y,maxY=bounds.max.y
    const spanX=Math.max(0.001,maxX-minX),spanY=Math.max(0.001,maxY-minY)
    const dense = subdivideGeometry(raw, 2)
    raw.dispose()
    const positions=dense.attributes.position
    const patternUvs=[],textureUvs=[]
    const projection=createProjection(piece,side,fitScale)
    for(let i=0;i<positions.count;i+=1){
      const sourceX=positions.getX(i),sourceY=positions.getY(i)
      const nx=clamp((sourceX-minX)/spanX,0,1)
      const ny=clamp(maxY<=0?(maxY-sourceY)/spanY:(sourceY-minY)/spanY,0,1)
      const sourceZ=positions.getZ(i)
      const point=projection(nx,ny,options.sheet === true ? 0 : sourceZ-thickness/2)
      positions.setXYZ(i,point[0],point[1],point[2])
      // Keep the two extruded faces distinct in the cloth solver's weld map.
      patternUvs.push(nx,options.sheet === true ? ny : ny+(sourceZ/thickness)*0.002)
      textureUvs.push(nx,ny)
    }
    positions.needsUpdate=true
    dense.setAttribute('aPatternUv',new Float32BufferAttribute(patternUvs,2))
    dense.setAttribute('uv',new Float32BufferAttribute(textureUvs,2))
    dense.computeVertexNormals()
    dense.computeBoundingSphere()
    dense.userData.basePositions=new Float32Array(positions.array)
    dense.userData.face=piece.pieceId?.includes('back')?-1:1
    return dense
  } catch(error) {
    console.warn('Pattern panel geometry error:',error)
    return null
  }
}

function createPathLine(pathData, piece, side, fitScale, inset = 1, referencePath = piece.path) {
  if (!pathData) return null
  try {
    const width=Math.max(1,Number(piece.width)||1),height=Math.max(1,Number(piece.height)||1)
    const svgForPath=d=>'<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'" viewBox="0 0 '+width+' '+height+'"><path d="'+d.replace(/"/g,'&quot;')+'" fill="none" stroke="#000"/></svg>'
    const reference= new SVGLoader().parse(svgForPath(referencePath))
    const referencePoints=reference.paths.flatMap(path=>path.subPaths.flatMap(subPath=>subPath.getPoints(48)))
    const parsed=new SVGLoader().parse(svgForPath(pathData))
    const subPaths=parsed.paths.flatMap(path=>path.subPaths.map(subPath=>subPath.getPoints(48))).filter(points=>points.length>1)
    if(!referencePoints.length||!subPaths.length)return null
    const minX=Math.min(...referencePoints.map(point=>point.x)),maxX=Math.max(...referencePoints.map(point=>point.x))
    const minY=Math.min(...referencePoints.map(point=>point.y)),maxY=Math.max(...referencePoints.map(point=>point.y))
    const spanX=Math.max(0.001,maxX-minX),spanY=Math.max(0.001,maxY-minY)
    const projection=createProjection(piece,side,fitScale)
    const vertices=[],distances=[]
    let travelled=0
    for(const samples of subPaths){
      const mapped=samples.map(point=>{
        const rawX=clamp((point.x-minX)/spanX,0,1)
        const rawY=clamp(maxY<=0?(maxY-point.y)/spanY:(point.y-minY)/spanY,0,1)
        const nx=clamp(0.5+(rawX-0.5)*inset,0,1)
        const ny=clamp(0.5+(rawY-0.5)*inset,0,1)
        return projection(nx,ny,0.006)
      })
      for(let i=1;i<mapped.length;i++){
        const a=mapped[i-1],b=mapped[i]
        vertices.push(...a,...b)
        const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2]
        const segment=Math.sqrt(dx*dx+dy*dy+dz*dz)
        distances.push(travelled,travelled+segment)
        travelled+=segment
      }
    }
    if(!vertices.length)return null
    const geometry=new BufferGeometry()
    geometry.setAttribute('position',new Float32BufferAttribute(vertices,3))
    geometry.setAttribute('lineDistance',new Float32BufferAttribute(distances,1))
    geometry.computeBoundingSphere()
    return geometry
  } catch(error) {
    console.warn('Pattern detail line error:',error)
    return null
  }
}
function PatternLine({ geometry, color, dashed = false, width = 1 }) {
  useEffect(()=>()=>geometry?.dispose(),[geometry])
  if(!geometry)return null
  return <line geometry={geometry}>
    {dashed ? <lineDashedMaterial color={color} dashSize={0.018} gapSize={0.012} linewidth={width} /> : <lineBasicMaterial color={color} linewidth={width} />}
  </line>
}

function PatternPanel({ piece, side, color, roughness, fitScale, drape, showDarts, showStitches, showAllowance, fabricPreset, windStrength, onSolver }) {
  const meshRef=useRef(null)
  const reportedSolverRef=useRef(null)
  const fabricTexture=useMemo(()=>{
    const texture=new DataTexture(createFabricTextureData(fabricPreset.id),64,64,RGBAFormat)
    texture.wrapS=RepeatWrapping
    texture.wrapT=RepeatWrapping
    texture.repeat.set(fabricPreset.textureRepeat,fabricPreset.textureRepeat)
    texture.colorSpace=SRGBColorSpace
    texture.needsUpdate=true
    return texture
  },[fabricPreset.id,fabricPreset.textureRepeat])
  const seamRatio=clamp((Number(piece.measurements?.seam)||1.5)/Math.max(20,Math.min(piece.width,piece.height)),0.015,0.075)
  const shellGeometry=useMemo(()=>createPatternGeometry(piece,side,fitScale),[piece.path,piece.cutPath,piece.width,piece.height,piece.kind,piece.pieceId,fitScale,side])
  const sheetGeometry=useMemo(()=>createPatternGeometry(piece,side,fitScale,{sheet:true}),[piece.path,piece.cutPath,piece.width,piece.height,piece.kind,piece.pieceId,fitScale,side])
  const solver=useMemo(()=>createClothSolver(sheetGeometry,piece.kind,piece.measurements,fitScale,side),[sheetGeometry,piece.kind,piece.measurements,fitScale])
  useEffect(()=>{if(solver&&reportedSolverRef.current!==solver){reportedSolverRef.current=solver;onSolver?.({pieceId:piece.pieceId||piece.id,kind:piece.kind,solver})}},[solver,onSolver,piece.pieceId,piece.id,piece.kind])
  const geometry=drape?sheetGeometry:shellGeometry
  const cutPath=piece.cutPath||piece.path
  const cutLine=useMemo(()=>createPathLine(cutPath,piece,side,fitScale,1,cutPath),[cutPath,piece.width,piece.height,piece.kind,piece.pieceId,fitScale,side])
  const stitchLine=useMemo(()=>createPathLine(piece.path,piece,side,fitScale,1-seamRatio),[piece.path,piece.width,piece.height,piece.kind,piece.pieceId,piece.measurements?.seam,fitScale,side,seamRatio])
  const allowanceLine=useMemo(()=>createPathLine(piece.path,piece,side,fitScale,1+seamRatio),[piece.path,piece.width,piece.height,piece.kind,piece.pieceId,piece.measurements?.seam,fitScale,side,seamRatio])
  const dartLines=useMemo(()=>showDarts?(piece.darts||[]).map(dart=>createPathLine(dart.d,piece,side,fitScale,1)):[],[piece.darts,piece.kind,piece.width,piece.height,piece.pieceId,fitScale,side,showDarts])
  useEffect(()=>()=>fabricTexture.dispose(),[fabricTexture])
  useEffect(()=>()=>{solver?.dispose();shellGeometry?.dispose();sheetGeometry?.dispose();cutLine?.dispose();stitchLine?.dispose();allowanceLine?.dispose();dartLines.forEach(line=>line?.dispose())},[solver,shellGeometry,sheetGeometry,cutLine,stitchLine,allowanceLine,dartLines])
  useEffect(()=>{if(!drape)solver?.reset()},[drape,solver])
  useFrame(({clock},delta)=>{
    if(!meshRef.current||!solver||!drape)return
    solver.step(delta,clock.elapsedTime,{gravity:fabricPreset.gravity,damping:fabricPreset.damping,stiffness:fabricPreset.stiffness,wind:windStrength*fabricPreset.windResponse})
  })
  if(!geometry)return null
  return <group>
    <mesh ref={meshRef} geometry={geometry} castShadow receiveShadow renderOrder={4}>
      <meshPhysicalMaterial color={color} map={fabricTexture} roughness={clamp(fabricPreset.roughness+(roughness-0.78)*0.35,0.12,1)} metalness={0.01} sheen={fabricPreset.sheen} sheenRoughness={fabricPreset.sheenRoughness} sheenColor={fabricPreset.sheenColor} side={DoubleSide} />
    </mesh>
    {!drape&&showAllowance&&<PatternLine geometry={allowanceLine} color="#6d9276" dashed />}
    {!drape&&<PatternLine geometry={cutLine} color="#273b32" width={1.5} />}
    {!drape&&showStitches&&<PatternLine geometry={stitchLine} color="#f3c88b" dashed />}
    {!drape&&showDarts&&dartLines.map((line,index)=><PatternLine key={index} geometry={line} color="#c27655" dashed />)}
  </group>
}

function SeamStitcher({ registry, joins, enabled, panelCount }) {
  const pairs=useMemo(()=>buildSeamPairs(registry.current,joins),[joins,panelCount,registry])
  useFrame(()=>{
    if(enabled&&pairs.length)applyStitching(pairs)
  })
  return null
}

function PatternGarment({ pieces, assembly, color, roughness, fitScale, drape, showDarts, showStitches, showAllowance, fabricPreset, windStrength }) {
  const registry=useRef([])
  const [panelCount,setPanelCount]=useState(0)
  const joins=assembly?.groups?.flatMap(g=>g.joins)||[]
  if(!pieces?.length)return null
  const onSolver=entry=>{
    if(!registry.current.some(p=>p.pieceId===entry.pieceId&&p.solver===entry.solver)){
      registry.current.push(entry)
      setPanelCount(registry.current.length)
    }
  }
  const groups=assembly?.groups?.length
    ? assembly.groups.map(group=>({id:group.id,pieces:group.pieceIds.map(id=>pieces.find(piece=>(piece.pieceId||piece.id)===id)).filter(Boolean)}))
    : [{id:'legacy-panels',pieces}]
  const renderPiece=piece=>{
    const id=piece.pieceId||piece.id||''
    const sides=piece.kind==='sleeve'||piece.kind==='trouser'||piece.kind==='bodice'||piece.kind==='skirt'?[-1,1]:[1]
    return sides.map(side=><PatternPanel key={id+'-'+side} piece={piece} side={side} color={color} roughness={roughness} fitScale={fitScale} drape={drape} showDarts={showDarts} showStitches={showStitches} showAllowance={showAllowance} fabricPreset={fabricPreset} windStrength={windStrength} onSolver={onSolver}/>)
  }
  return <group>{groups.map(group=><group key={group.id}>{group.pieces.map(renderPiece)}</group>)}
    {assembly?.ungroupedPieceIds?.length>0&&<group>{assembly.ungroupedPieceIds.map(id=>pieces.find(piece=>(piece.pieceId||piece.id)===id)).filter(Boolean).map(renderPiece)}</group>}
    <SeamStitcher registry={registry} joins={joins} enabled={drape} panelCount={panelCount}/>
  </group>
}

function createAssemblyGuideGeometry(joins=[],measurements={},fitScale=1){
  if(!joins.length)return null
  const vertices=[]
  const addLine=points=>{for(let i=1;i<points.length;i++)vertices.push(...points[i-1],...points[i])}
  const addRing=(radius,y,depth=0,segments=48)=>{const points=Array.from({length:segments+1},(_,i)=>{const a=i/segments*Math.PI*2;return [Math.cos(a)*radius,y,Math.sin(a)*radius+depth]});addLine(points)}
  const bust=clamp((Number(measurements.bust)||92)/(2*Math.PI*100),.105,.19)*fitScale
  const waist=clamp((Number(measurements.waist)||74)/(2*Math.PI*100),.085,.16)*fitScale
  const hip=clamp((Number(measurements.hip)||98)/(2*Math.PI*100),.11,.2)*fitScale
  if(joins.includes('bodice-side-seams')){
    for(const side of [-1,1])addLine(Array.from({length:18},(_,i)=>{const t=i/17,r=lerp(bust*.98,waist, t);return [side*r,1.53-t*.45,.018]}))
  }
  if(joins.includes('sleeve-armholes')){
    for(const side of [-1,1])addLine(Array.from({length:49},(_,i)=>{const a=i/48*Math.PI*2;return [side*(.34+Math.cos(a)*.035),1.88+Math.sin(a)*.105,.012+Math.cos(a)*.012]}))
  }
  if(joins.includes('bodice-skirt-waist'))addRing(waist*1.02,1.075,.012)
  if(joins.includes('skirt-side-seams')){
    for(const side of [-1,1])addLine(Array.from({length:24},(_,i)=>{const t=i/23;return [side*lerp(waist,hip,t),1.07-t*.79,.018]}))
  }
  if(joins.includes('trouser-side-seams')){
    for(const side of [-1,1])addLine([[side*.245,1,.15],[side*.245,.7,.15],[side*.235,.3,.15],[side*.22,-.42,.15]])
  }
  if(joins.includes('trouser-inseams')){
    for(const side of [-1,1])addLine([[side*.02,.32,.15],[side*.08,.05,.15],[side*.14,-.22,.15],[side*.22,-.42,.15]])
  }
  if(!vertices.length)return null
  const geometry=new BufferGeometry()
  geometry.setAttribute('position',new Float32BufferAttribute(vertices,3))
  geometry.computeBoundingSphere()
  return geometry
}

function AssemblySeamGuides({joins,measurements,fitScale}){
  const geometry=useMemo(()=>createAssemblyGuideGeometry(joins,measurements,fitScale),[joins,measurements,fitScale])
  useEffect(()=>()=>geometry?.dispose(),[geometry])
  if(!geometry)return null
  return <lineSegments geometry={geometry} renderOrder={8}><lineBasicMaterial color="#d7a46b" transparent opacity={.9} depthWrite={false}/></lineSegments>
}

function CameraAim({zoom=1}){const {camera}=useThree();useEffect(()=>{camera.position.set(4.2/zoom,3.1/zoom,7/zoom);camera.lookAt(0,1.2,0);camera.updateProjectionMatrix()},[camera,zoom]);return null}

function Scene({garment,color,roughness,showBody,patternPieces,assembly,showPatternPieces,showAssembly,fitScale,drape,showDarts,showStitches,showAllowance,fabricPreset,windStrength,rotation,zoom}){
  const usePattern=showPatternPieces&&patternPieces.length>0
  const measurements=patternPieces[0]?.measurements
  const joins=showAssembly&&usePattern?assembly.groups.flatMap(group=>group.joins):[]
  return <Canvas shadows dpr={[1,1.5]} camera={{position:[4.2,3.1,7],fov:38,near:0.1,far:100}} gl={{antialias:true,alpha:false}} onCreated={({gl})=>gl.setClearColor('#f3f0e9',1)}>
    <color attach="background" args={['#f3f0e9']}/><CameraAim zoom={zoom}/>
    <ambientLight intensity={1.15}/><hemisphereLight args={['#ffffff','#b9aa98',1.1]}/>
    <directionalLight position={[4,7,6]} intensity={2.4} castShadow shadow-mapSize={[1024,1024]}/><directionalLight position={[-4,3,-3]} intensity={0.8}/>
    <group rotation={[0,rotation,0]}>
      <Mannequin garment={garment} color={color} roughness={roughness} showBody={showBody} showBaseGarment={!usePattern} measurements={measurements}/>
      <group position={[0,-0.15,0]}>
        {usePattern&&<PatternGarment pieces={patternPieces} assembly={assembly} color={color} roughness={roughness} fitScale={fitScale} drape={drape} showDarts={showDarts} showStitches={showStitches} showAllowance={showAllowance} fabricPreset={fabricPreset} windStrength={windStrength}/>}
        {usePattern&&joins.length>0&&<AssemblySeamGuides joins={joins} measurements={measurements||{}} fitScale={fitScale}/>}
      </group>
    </group>
    <mesh rotation={[-Math.PI/2,0,0]} position={[0,-0.535,0]} receiveShadow><planeGeometry args={[20,20]}/><meshStandardMaterial color="#e8e2d8" roughness={0.95}/></mesh>
    <ContactShadows position={[0,-0.52,0]} opacity={0.28} scale={5} blur={2.5} far={2}/>
    <OrbitControls makeDefault enablePan={false} minDistance={2.4} maxDistance={11} minPolarAngle={0.35} maxPolarAngle={Math.PI/1.8} target={[0,1.2,0]}/>
  </Canvas>
}

export default function Fashion3DStudio({layers=[],designName='',showroomGarment=null,showroomColor=null}){
  const bodyLayer=layers.find(layer=>layer.category==='bodies'||['tee','shirt','jacket','dress','hoodie','trousers','skirt','coat'].includes(layer.catalogId))
  const patternPieces=useMemo(()=>getFashionPatternPieces(layers).map(piece=>({...piece,id:piece.pieceId,name:piece.pieceName})),[layers])
  const hasTrouserPieces=patternPieces.some(piece=>piece.kind==='trouser'||piece.kind==='trousers')
  const hasSkirtPieces=patternPieces.some(piece=>piece.kind==='skirt')
  const hasBodicePieces=patternPieces.some(piece=>piece.kind==='bodice')
  const inferredType=hasTrouserPieces&&!hasSkirtPieces?'trousers':hasSkirtPieces&&hasBodicePieces?'dress':hasSkirtPieces?'skirt':'top'
  const initialType=bodyLayer?(bodyLayer.catalogId==='trousers'?'trousers':bodyLayer.catalogId==='skirt'?'skirt':bodyLayer.catalogId==='dress'?'dress':bodyLayer.catalogId==='jacket'||bodyLayer.catalogId==='coat'?'jacket':'top'):inferredType
  const [garment,setGarment]=useState(initialType)
  const [color,setColor]=useState('#a6b88a')
  const [roughness,setRoughness]=useState(0.78)
  const [showBody,setShowBody]=useState(true)
  const [showPatternPieces,setShowPatternPieces]=useState(true)
  const [fitScale,setFitScale]=useState(1)
  const [drape,setDrape]=useState(false)
  const [fabricType,setFabricType]=useState('cotton')
  const [windStrength,setWindStrength]=useState(0.18)
  const fabricPreset=fabricPresets.find(preset=>preset.id===fabricType)||fabricPresets[0]
  const [showDarts,setShowDarts]=useState(true)
  const [showStitches,setShowStitches]=useState(true)
  const [showAllowance,setShowAllowance]=useState(false)
  const [showAssembly,setShowAssembly]=useState(true)
  const [rotationDegrees,setRotationDegrees]=useState(0)
  const [cameraZoom,setCameraZoom]=useState(1)
  useEffect(()=>{if(showroomGarment)setGarment(showroomGarment)},[showroomGarment])
  useEffect(()=>{if(showroomColor)setColor(showroomColor)},[showroomColor])
  const activePatternPieces=useMemo(()=>{
    const allowed=garment==='dress'?['bodice','skirt','sleeve']:garment==='top'||garment==='jacket'?['bodice','sleeve']:garment==='skirt'?['skirt']:['trouser','trousers']
    return patternPieces.filter(piece=>allowed.includes(piece.kind))
  },[patternPieces,garment])
  const assembly=useMemo(()=>buildGarmentAssembly(activePatternPieces,garment),[activePatternPieces,garment])
  const assemblySummary=getAssemblySummary(assembly)
  const selectedSize=patternPieces[0]?.size
  return <section className="fashion-3d-studio" dir="rtl">
    <div className="fashion-3d-heading"><div><span>VESTRA · 3D FITTING ROOM</span><h3>غرفة القياس ثلاثية الأبعاد</h3><p>{designName?'معاينة ثلاثية الأبعاد لتصميم: '+designName:'عاين قطع الباترون والخامات على المانيكان.'}</p></div><span className="fashion-3d-live">3D PREVIEW</span></div>
    <div className="fashion-3d-layout">
      <div className="fashion-3d-viewer">
        <Scene garment={garment} color={color} roughness={roughness} showBody={showBody} patternPieces={activePatternPieces} assembly={assembly} showPatternPieces={showPatternPieces} showAssembly={showAssembly} fitScale={fitScale} drape={drape} showDarts={showDarts} showStitches={showStitches} showAllowance={showAllowance} fabricPreset={fabricPreset} windStrength={windStrength} rotation={rotationDegrees*Math.PI/180} zoom={cameraZoom}/>
        <div className="fashion-3d-hint">اسحب للتدوير · استخدم إصبعين أو عجلة الفأرة للتقريب</div>
        {activePatternPieces.length>0&&showPatternPieces&&<div className="fashion-3d-pattern-badge">مقاس {selectedSize} · {activePatternPieces.length} قطع مناسبة</div>}
        {activePatternPieces.length>0&&showPatternPieces&&showAssembly&&<div className="fashion-3d-assembly-badge">{assembly.joinedEdgeCount} وصلات تجميع</div>}
        {drape&&<div className="fashion-3d-drape-badge">سقوط مبسط · {fabricPreset.label}</div>}
      </div>
      <aside className="fashion-3d-controls">
        {patternPieces.length>0&&<div className="fashion-3d-pattern-control"><strong>قطع الباترون المرسلة</strong><span>{activePatternPieces.length?activePatternPieces.map(piece=>piece.name).join(' · '):'لا توجد قطع متوافقة مع نوع القطعة المختار'}</span>{patternPieces.length>activePatternPieces.length&&<small>{patternPieces.length-activePatternPieces.length} قطعة مش داخلة في النوع المختار — غيّر نوع القطعة لعرضها</small>}<label className="fashion-3d-toggle"><input type="checkbox" checked={showPatternPieces} onChange={event=>setShowPatternPieces(event.target.checked)}/> عرض الباترون على المانيكان</label><label className="fashion-3d-toggle"><input type="checkbox" checked={showAssembly} onChange={event=>setShowAssembly(event.target.checked)}/> تجميع القطع وإظهار خطوط الالتقاء</label><small className="fashion-3d-assembly-summary">{assemblySummary}</small></div>}
        <div><strong>نوع القطعة التجريبية</strong><div className="fashion-3d-options">{garmentOptions.map(option=><button key={option.id} type="button" className={garment===option.id?'active':''} onClick={()=>setGarment(option.id)}>{option.label}</button>)}</div></div>
        <label className="fashion-3d-color">لون القماش <input type="color" value={color} onChange={event=>setColor(event.target.value)}/></label>
        <label className="fashion-3d-range">ملمس القماش <span>{roughness<0.35?'ناعم ولامع':roughness>0.78?'مطفي وخشن':'متوازن'}</span><input type="range" min="0.12" max="1" step="0.04" value={roughness} onChange={event=>setRoughness(Number(event.target.value))}/></label>
        <div className="fashion-3d-view-controls"><strong>التحكم في العرض</strong><label className="fashion-3d-range">تدوير الملابس <span>{rotationDegrees}°</span><input type="range" min="0" max="360" step="5" value={rotationDegrees} onChange={event=>setRotationDegrees(Number(event.target.value))}/></label><label className="fashion-3d-range">تكبير العرض <span>{Math.round(cameraZoom*100)}%</span><input type="range" min="0.75" max="1.3" step="0.05" value={cameraZoom} onChange={event=>setCameraZoom(Number(event.target.value))}/></label></div>
        {patternPieces.length>0&&<>
          <div className="fashion-3d-detail-controls"><strong>تفاصيل الباترون</strong>
            <label className="fashion-3d-toggle"><input type="checkbox" checked={showDarts} onChange={event=>setShowDarts(event.target.checked)}/> إظهار البنسات</label>
            <label className="fashion-3d-toggle"><input type="checkbox" checked={showStitches} onChange={event=>setShowStitches(event.target.checked)}/> خطوط الخياطة</label>
            <label className="fashion-3d-toggle"><input type="checkbox" checked={showAllowance} onChange={event=>setShowAllowance(event.target.checked)}/> بدل الخياطة</label>
          </div>
          <label className="fashion-3d-range">معايرة المقاس <span>{Math.round(fitScale*100)}%</span><input type="range" min="0.88" max="1.12" step="0.01" value={fitScale} onChange={event=>setFitScale(Number(event.target.value))}/></label>
          <div className="fashion-3d-drape-control"><strong>محاكاة القماش والنسيج</strong><label className="fashion-3d-toggle"><input type="checkbox" checked={drape} onChange={event=>setDrape(event.target.checked)}/> تشغيل المحاكاة</label><div className="fashion-3d-fabric-presets"><span>نوع النسيج</span><div>{fabricPresets.map(preset=><button key={preset.id} type="button" className={fabricType===preset.id?'active':''} onClick={()=>setFabricType(preset.id)}>{preset.label}</button>)}</div></div><label className="fashion-3d-range">قوة الهواء <span>{Math.round(windStrength*100)}%</span><input type="range" min="0" max="0.65" step="0.01" value={windStrength} onChange={event=>setWindStrength(Number(event.target.value))}/></label><small>تغيّر الخامة شكل النسيج ودرجة اللمعان والوزن ومقاومة الانثناء والهواء. هذا سقوط مبسط لأغراض تعليمية مرتبط بقطع الباترون الحالية، وليس محاكاة نسيج فيزيائية أو اعتمادًا صناعيًا دقيقًا.</small></div>
        </>}
        <label className="fashion-3d-toggle"><input type="checkbox" checked={showBody} onChange={event=>setShowBody(event.target.checked)}/> إظهار جسم المانيكان</label>
        <p className="fashion-3d-note">{patternPieces.length>0?'تُستخدم قياسات الصدر والوسط والأرداف لتقريب سطح المانيكان، مع إمكانية معايرة الحجم يدويًا. راجع تطابق الحواف والبنسات قبل اعتماد الباترون؛ المعاينة ليست قياسًا صناعيًا معتمدًا.':'أرسل قطعًا من معمل الباترونات إلى لوحة التصميم لتظهر هنا على المانيكان.'}</p>
      </aside>
    </div>
  </section>
}
