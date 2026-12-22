import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { ContactShadows, OrbitControls, useGLTF } from '@react-three/drei'
import { Box3, BufferGeometry, DataTexture, DoubleSide, ExtrudeGeometry, Float32BufferAttribute, MeshStandardMaterial, RGBAFormat, RepeatWrapping, SRGBColorSpace, ShapeGeometry, Vector2, Vector3 } from 'three'
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js'
import { createClothSolver } from './clothPhysicsSolver'
import { buildSeamPairs, registerSeams } from '../fashion/garmentStitching.js'
import { createFabricTextureData, fabricPresets } from '../fashion/fabricSimulation'
import { getFashionPatternPieces, getGarmentSeams } from '../fashion/fashionPatternSchema'
import { buildGarmentAssembly, getAssemblySummary } from '../fashion/garmentAssembly.js'
import {
  BODY_HEIGHT, BODY_ASSET, SHOULDER_Y, WAIST_Y, HIP_Y, ARM_X, ARM_DROP,
  ARM_X_SHOULDER, ARM_X_SLOPE, ARM_RADIUS_TOP, ARM_RADIUS_BOTTOM, ARM_LENGTH, LEG_X,
  ARM_STATIONS, ARM_CAP_ABOVE_SHOULDER,
  bodySectionAt
} from '../fashion/mannequinLandmarks.js'
import './Fashion3DStudio.css'

const garmentOptions = [
  { id: 'dress', label: 'فستان' }, { id: 'top', label: 'قميص / تيشيرت' },
  { id: 'jacket', label: 'جاكيت' }, { id: 'skirt', label: 'تنورة' },
  { id: 'trousers', label: 'بنطلون' }
]
const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
const lerp = (a, b, t) => a + (b - a) * t
const unitVector = vector => {
  const length = Math.hypot(vector[0], vector[1], vector[2]) || 1
  return [vector[0] / length, vector[1] / length, vector[2] / length]
}

// The sleeve is swept along the arm's own centreline (ARM_STATIONS) instead of a
// straight axis down from the shoulder, so it has to carry a frame at every
// station: u points away from the body, v points forward, and both stay square
// to the arm, so a ring built from them stays square to the arm as it bends at
// the elbow.
const ARM_SWEEP = (() => {
  const points = ARM_STATIONS.map(([, y, x, z]) => [x, y, z])
  const widths = ARM_STATIONS.map(([, , , , width]) => width)
  const depths = ARM_STATIONS.map(([, , , , , depth]) => depth)
  const arcs = ARM_STATIONS.map(([arc]) => arc)
  const tangents = points.map((_, index) => {
    const before = points[Math.max(0, index - 1)]
    const after = points[Math.min(points.length - 1, index + 1)]
    return unitVector([after[0] - before[0], after[1] - before[1], after[2] - before[2]])
  })
  const frames = tangents.map(tangent => {
    // u is the world +x direction with the part along the arm removed, so the
    // ring's zero stays on the outside of the arm; v is then forward (+z).
    const u = unitVector([1 - tangent[0] * tangent[0], -tangent[0] * tangent[1], -tangent[0] * tangent[2]])
    const v = unitVector([
      tangent[1] * u[2] - tangent[2] * u[1],
      tangent[2] * u[0] - tangent[0] * u[2],
      tangent[0] * u[1] - tangent[1] * u[0],
    ])
    return { u, v }
  })
  // One extra station above the shoulder joint, along the arm's own axis, so the
  // closed cap sits above the shoulder and stays buried in the bodice.
  const cap = ARM_CAP_ABOVE_SHOULDER
  points.unshift([points[0][0] - tangents[0][0] * cap, points[0][1] - tangents[0][1] * cap, points[0][2] - tangents[0][2] * cap])
  widths.unshift(widths[0])
  depths.unshift(depths[0])
  arcs.unshift(-cap)
  tangents.unshift(tangents[0])
  frames.unshift(frames[0])
  return { points, widths, depths, arcs, tangents, frames }
})()

/** Centre, radius and square frame of the arm at an arc length from the shoulder. */
function sampleArm(arc) {
  const { points, widths, depths, arcs, tangents, frames } = ARM_SWEEP
  const distance = clamp(arc, arcs[0], arcs[arcs.length - 1])
  let index = 0
  while (index < arcs.length - 2 && distance > arcs[index + 1]) index += 1
  const span = Math.max(1e-6, arcs[index + 1] - arcs[index])
  const t = clamp((distance - arcs[index]) / span, 0, 1)
  const mix = (a, b) => a + (b - a) * t
  const point = [
    mix(points[index][0], points[index + 1][0]),
    mix(points[index][1], points[index + 1][1]),
    mix(points[index][2], points[index + 1][2]),
  ]
  const tangent = unitVector([
    mix(tangents[index][0], tangents[index + 1][0]),
    mix(tangents[index][1], tangents[index + 1][1]),
    mix(tangents[index][2], tangents[index + 1][2]),
  ])
  // Interpolating two frames directly leaves them off square, so u is pulled
  // back onto the plane square to the interpolated tangent and v is rebuilt.
  let u = unitVector([
    mix(frames[index].u[0], frames[index + 1].u[0]),
    mix(frames[index].u[1], frames[index + 1].u[1]),
    mix(frames[index].u[2], frames[index + 1].u[2]),
  ])
  const along = u[0] * tangent[0] + u[1] * tangent[1] + u[2] * tangent[2]
  u = unitVector([
    u[0] - along * tangent[0],
    u[1] - along * tangent[1],
    u[2] - along * tangent[2],
  ])
  const v = unitVector([
    tangent[1] * u[2] - tangent[2] * u[1],
    tangent[2] * u[0] - tangent[0] * u[2],
    tangent[0] * u[1] - tangent[1] * u[0],
  ])
  return {
    point,
    width: mix(widths[index], widths[index + 1]),
    depth: mix(depths[index], depths[index + 1]),
    u,
    v,
  }
}

// The armhole is a closed loop around the arm, and it is a seam rather than a
// silhouette line: the bodice's armhole edge and the sleeve's rim are this one
// curve, so the head of the sleeve is sewn into the armhole instead of meeting it
// along a line and leaving a slit. The loop sits on the crest of the shoulder at
// the top of the arm, runs down the front and the back of it, and reaches its
// deepest under the arm at the armpit, so it follows the arm's own surface.
const ARMHOLE_DEPTH = 0.235
// Where the armhole stops and the side seam starts, as a share of the bodice's
// height: the row whose y lands on the armpit.
const ARMHOLE_ROW = 0.385
// The height the bodice's top edge is cut at over the shoulder; the loop never rises above it.
const ARMHOLE_TOP_Y = 1.425

// The armhole is shallow at the front and the back of the arm, where the seam sits
// just under the crest of the shoulder, and deep only under the arm at the armpit.
// A linear ramp made the front of the armhole run half way down the upper arm, which
// left the sleeve reading as a separate tube hung below the bodice.
const armholeDepth = phi => ARMHOLE_DEPTH * Math.pow((1 - Math.cos(phi)) / 2, 3)

function armholeLoop(phi, fitScale = 1) {
  const arm = sampleArm(armholeDepth(phi))
  const ease = 0.022
  // The loop is narrowest on the crest of the shoulder, where it has to sit on the
  // body's shoulder rather than out on the point of the arm, and widest under the
  // arm, where it has to clear the arm's own surface.
  const widthFactor = 1 - 0.86 * (1 + Math.cos(phi)) / 2
  // The bodice's edge sits a few millimetres outside the sleeve's rim, the way a
  // seam allowance does, so the cloth of the bodice lies over the head of the sleeve
  // and no light or skin shows along the seam.
  const width = clamp(arm.width + ease, 0.024, 0.13) * fitScale * widthFactor * 1.02
  const depth = clamp(arm.depth + ease, 0.024, 0.13) * fitScale * 1.02
  const outward = Math.cos(phi), forward = Math.sin(phi)
  // The crest of the arm sits a few millimetres above the bodice's top edge. Left
  // free, the loop carried the bodice's edge up over the shoulder as a thin fin
  // beside the neckline, so the loop stops at the line the neckline is cut on.
  const y = Math.min(
    arm.point[1] + arm.u[1] * width * outward + arm.v[1] * depth * forward,
    ARMHOLE_TOP_Y,
  )
  return [
    arm.point[0] + arm.u[0] * width * outward + arm.v[0] * depth * forward,
    y,
    arm.point[2] + arm.u[2] * width * outward + arm.v[2] * depth * forward,
  ]
}

// Real anatomical mannequin (MakeHuman CC0 GLB, see public/models/README.md).
// The landmarks are measured from the mesh itself and live in one place so the
// body and the garment cannot drift apart; see src/fashion/mannequinLandmarks.js.

function Mannequin({ showBody, showBaseLayer = true }) {
  const { scene } = useGLTF(BODY_ASSET)
  const body = useMemo(() => {
    const clone = scene.clone(true)
    // The glb carries its own materials (skin, eyes, hair, brows), so the body
    // is left as authored instead of being painted one flat colour.
    clone.traverse(node => {
      if (node.isMesh) {
        node.castShadow = true
        node.receiveShadow = true
        // The base layer is its own mesh in the glb, so it can be turned off
        // without touching the body.
        if (node.name === 'BaseLayer') node.visible = showBaseLayer
      }
    })
    const box = new Box3().setFromObject(clone)
    const size = new Vector3()
    box.getSize(size)
    const scale = BODY_HEIGHT / Math.max(0.001, size.y)
    return {
      object: clone,
      scale,
      position: [
        -((box.min.x + box.max.x) / 2) * scale,
        -box.min.y * scale,
        -((box.min.z + box.max.z) / 2) * scale
      ]
    }
  }, [scene])
  return <primitive object={body.object} scale={body.scale} position={body.position} visible={showBody} />
}
useGLTF.preload(BODY_ASSET)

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


// Non-indexed geometry gives every triangle its own flat normals, which reads as
// a hard-edged polygon sheet. Average the normals of coincident vertices so the
// panels shade as continuous cloth while the solver keeps its unindexed layout.
function smoothNormals(geometry) {
  const positions = geometry.attributes.position
  const normals = geometry.attributes.normal
  if (!positions || !normals) return
  const buckets = new Map()
  const key = index => `${Math.round(positions.getX(index) * 5000)}:${Math.round(positions.getY(index) * 5000)}:${Math.round(positions.getZ(index) * 5000)}`
  for (let index = 0; index < positions.count; index += 1) {
    const bucketKey = key(index)
    const bucket = buckets.get(bucketKey)
    if (bucket) {
      bucket.x += normals.getX(index)
      bucket.y += normals.getY(index)
      bucket.z += normals.getZ(index)
      bucket.count += 1
    } else {
      buckets.set(bucketKey, { x: normals.getX(index), y: normals.getY(index), z: normals.getZ(index), count: 1 })
    }
  }
  for (let index = 0; index < positions.count; index += 1) {
    const bucket = buckets.get(key(index))
    if (!bucket) continue
    const length = Math.hypot(bucket.x, bucket.y, bucket.z) || 1
    normals.setXYZ(index, bucket.x / length, bucket.y / length, bucket.z / length)
  }
  normals.needsUpdate = true
}

function createProjection(piece, side, fitScale) {
  const kind = piece.kind || 'bodice'
  const id = piece.pieceId || piece.id || ''
  const isBack = id.includes('back')
  const face = isBack ? -1 : 1
  const m = piece.measurements || {}
  const bust = Number(m.bust) || 92, waist = Number(m.waist) || 74, hip = Number(m.hip) || 98
  const widthM = Math.max(1, Number(piece.width ?? piece.w) || 1) / 100
  const heightM = Math.max(1, Number(piece.height ?? piece.h) || 1) / 100
  return (nx, ny, lift = 0) => {
    let x = 0, y = 0, z = 0
    if (kind === 'bodice') {
      // A full front (or back) panel runs from the centre line to the side seam,
      // so its outer edge must land exactly on the side of the body. Letting the
      // drafted width shrink the wrap left a gap at every side seam.
      // The arm hangs close to the torso on this mannequin, so a bodice carrying
      // 24% ease at the armpit had its side seam sitting inside the arm and the
      // arm cut straight through the dress. The scanned body is a static mesh
      // with no skeleton, so the arm cannot be posed away from it: keep the
      // bodice close to the body under the arm (about 7% ease) and let the ease
      // return to the old value by the waist, so the skirt seam still matches.
      // The arm now hangs away from the torso, so the bodice can carry a
      // normal armhole ease: at 7% the side seam sat inside the sleeve and left
      // a strip of bare shoulder between the two.
      const angle = nx * (Math.PI / 2)
      // The bodice bottom edge must land on the waist landmark, the same line the
      // skirt top edge starts from, or the waist seam is closing a gap the
      // pattern itself created.
      // The shoulder slopes down from the neck base towards the arm. A top edge
      // held flat at SHOULDER_Y stood above the real shoulder all the way to the
      // armhole and made the bodice read as a carton.
      // Measured from the body: the shoulder drops about 2 cm from the neck base
      // to the deltoid, not the 6 cm the old mesh needed. A steeper slope left a
      // wedge of bare shoulder between the neckline and the sleeve.
      const shoulderSlope = 0.012 * Math.pow(Math.abs(nx), 1.6)
        // The sleeve's rim sits about two and a half centimetres below the line the
        // neckline is cut on, so a top edge held flat between the neckline and the
        // armhole stood over the sleeve's head as a shelf with daylight under it.
        // The edge drops to the shoulder line over the last of its run, so the
        // shoulder line is the body's own and the edge meets the sleeve's rim.
        + 0.028 * Math.pow(clamp((Math.abs(nx) - 0.5) / 0.5, 0, 1), 1.3)
      // The sleeve's top ring sits above the shoulder line, so the bodice's
      // top edge has to reach past it or a sliver of shoulder shows between the
      // two panels at the armhole.
      const shoulderLift = ny > 0.9 ? (ny - 0.9) * 0.05 : 0
      // The bodice runs a little past the waist line so its bottom edge lies
      // over the skirt's top edge at the side seam, where the two panels used to
      // leave a sliver of the body showing.
      y = SHOULDER_Y + shoulderLift - shoulderSlope * (1 - ny) - ny * (SHOULDER_Y - WAIST_Y + 0.05)
      // The sheet follows the measured cross-section of the body rather than a
      // ring centred on z = 0: the body's back sits further from the origin than
      // its chest, so a symmetric ring put the back sheet inside the body and
      // the dress showed from the front only.
      const section = bodySectionAt(y)
      // The width follows the measured half width, so the bodice narrows into
      // the waist (0.134 m) instead of keeping its bust width all the way down.
      // Under the arm the bodice has to reach the sleeve's inner edge: the arm
      // hangs away from the torso, so the side seam at the underarm sits about
      // six centimetres inside the sleeve and a strip of the body shows between
      // them. The extra width is fanned out at the side edge only, so the waist
      // and the centre line keep their measured width.
      const underarmEase = 0.055 * Math.max(0, 1 - Math.abs(ny - 0.45) / 0.4)
      x = side * (Math.sin(angle) * (section.halfWidth + 0.014) + Math.pow(Math.abs(nx), 3) * underarmEase)
      // A plain ellipse falls away from the centre line far faster than the
      // body does, so the sheet cut into the bust. A square-root profile keeps
      // it near full depth across the chest and still meets the back panel at
      // the side seam, where cos is zero.
      // The sheet's depth falls to zero at the side seam, where the body is at its
      // widest, so the body's own surface sat a millimetre outside the sheet and
      // showed as a sliver along the armhole and the underarm. Carry a little
      // ease into the side edge so the garment stays outside the body there.
      const edgeEase = 0.035 * Math.pow(Math.abs(nx), 3)
      z = section.centerZ + face * (Math.sqrt(Math.cos(angle)) * (section.halfDepth * 1.12 + 0.012 + lift) + edgeEase)
      // The armhole edge is the armhole loop: the outer edge of the panel over the
      // armhole band is laid on the same curve the sleeve's rim is built on, so the
      // two rims are one seam. Below the armhole the edge is the side seam and does
      // not move, and the neckline keeps its shape and depth. The front panel's edge
      // runs from the crest of the shoulder down the front of the arm to the armpit,
      // and the back panel's runs down the back of it to the same armpit, so the two
      // together close the loop.
      const armholeSeam = clamp((Math.abs(nx) - 0.55) / 0.45, 0, 1)
        * clamp((ARMHOLE_ROW - ny) / 0.05, 0, 1)
      if (armholeSeam > 0) {
        const rim = armholeLoop(face * Math.PI * clamp(ny / ARMHOLE_ROW, 0, 1), fitScale)
        x = lerp(x, side * rim[0], armholeSeam)
        y = lerp(y, rim[1], armholeSeam)
        z = lerp(z, rim[2], armholeSeam)
      }
    } else if (kind === 'skirt') {
      // A full front (or back) panel runs from the centre line to the side seam,
      // so its outer edge must land exactly on the side of the body. Letting the
      // drafted width shrink the wrap left a gap at every side seam.
      const angle = nx * (Math.PI / 2)
      // The bodice's waist edge is drafted as a curve, so butting the skirt's top
      // edge against the waist landmark leaves a crescent gap where the curve
      // dips. Start the skirt slightly above the landmark so it tucks under the
      // bodice and the two pieces overlap instead of meeting edge to edge.
      y = WAIST_Y + 0.075 - ny * heightM
      // A skirt hangs from the hip, so below the hip it keeps the hip's depth
      // instead of collapsing onto the legs, and it widens slightly towards the
      // hem. Like the bodice it is centred on the body's own centre line.
      const section = bodySectionAt(Math.max(y, HIP_Y + 0.10))
      // The skirt keeps the hip's half width below the hip and flares to the
      // hem, so it reads as a skirt on a waist rather than a straight tube.
      x = side * Math.sin(angle) * (section.halfWidth + 0.05 + ny * 0.045)
      z = section.centerZ + face * (Math.sqrt(Math.cos(angle)) * (section.halfDepth * 1.12 + ny * 0.03 + 0.012 + lift))
    } else if (kind === 'sleeve') {
      // The panel's two edges are the same seam: nx = 0 and nx = 1 both land on
      // wrap 0 / 2*pi, so the surface closes on itself there instead of leaving an
      // open edge down the arm.
      const wrap = nx * Math.PI * 2
      // A sleeve panel wraps the arm once, so its own width sets the tube it
      // closes: a 23 cm panel makes a 3.7 cm radius, not a fixed 7 cm one. The
      // fixed radius left the panel covering barely half the tube, which read as
      // a flat board standing beside the shoulder instead of a sleeve.
      const cap = 1
      // The arm is a jointed limb, not a straight column: measured from the
      // shipped body its centreline leaves the shoulder at about 33 degrees from
      // vertical, reaches the elbow at x = 0.29, z = -0.09 and then bends forward
      // to a wrist at x = 0.45, z = +0.09. A tube built on one straight axis
      // hangs vertical in side view while the forearm swings out in front of it,
      // which is the gap that opens at the elbow. So the panel's length runs
      // along the arm's own centreline and every row is a ring square to the arm.
      const armLen = Math.min(heightM, ARM_LENGTH)
      // The rim of the sleeve is the armhole loop: start each column of the panel at
      // the depth the armhole has at that angle, so the top row of the sleeve is the
      // same curve as the bodice's armhole edge - on the crest of the shoulder at the
      // top of the ring and at the armpit under the arm at the bottom of it.
      const capDepth = 0.88 * armholeDepth(wrap)
      const capAbove = ARM_CAP_ABOVE_SHOULDER
      // The cap starts above the shoulder joint and the sleeve ends at the wrist,
      // so the drafted length still covers shoulder to wrist with the top of the
      // sleeve buried in the bodice.
      const arm = sampleArm(capDepth + ny * (armLen - capDepth))
      // The sleeve cap has to sit clear of the arm's own silhouette at the top,
      // or the upper arm shows as a strip between the bodice's edge and the
      // sleeve's edge. The extra ease is carried down the upper arm rather than
      // as a flare at the very top, which only made a wing at the shoulder.
      // A set-in head carries no extra volume at the shoulder: the ease is the same
      // all the way up, so the sleeve reads as a continuation of the shoulder line
      // instead of a raised cap.
      const capEase = 0
      // A little ease the whole way down, so the sleeve reads as cloth over the
      // arm instead of a painted-on skin, and tightens towards the wrist.
      // The arm's cross-section is not a circle: it is deeper front to back than
      // the average radius suggests, so a ring sized on the average cuts into the
      // forearm and the arm shows as a strip down the front of the sleeve. Carry
      // the ease over the widest part of the section, not the mean.
      const ease = lerp(0.022, 0.014, ny)
      // The drafted sleeve's top edge is a cap curve, not a row, so the tube's
      // end stays open at the shoulder and the arm shows through that opening
      // from behind. Close it: the radius runs to almost nothing over the first
      // tenth of the sleeve, so the end is a dome buried in the bodice.
      // The top rows narrow on the crest of the shoulder to match the armhole loop
      // there, so the rim and the bodice's armhole edge are the same curve.
      const crestTaper = 1 - 0.86 * (1 + Math.cos(wrap)) / 2 * clamp(1 - ny / 0.10, 0, 1)
      const ringWidth = clamp(arm.width + ease + capEase, 0.024, 0.13) * cap * fitScale * crestTaper
      const ringDepth = clamp(arm.depth + ease + capEase, 0.024, 0.13) * cap * fitScale
      // wrap = 0 is the outside of the arm and wrap = 90 degrees the front, the
      // same way round as before the bend, so the sleeve seam stays where it was.
      const outward = Math.cos(wrap)
      const forward = Math.sin(wrap)
      // The ring follows the measured section of the arm rather than a circle of
      // one radius: the arm is wider across than it is deep, and it deepens again
      // at the wrist, so a round ring of the average cut into the arm and the arm
      // showed as a strip down the front of the sleeve.
      const offsetX = outward * arm.u[0] * ringWidth + forward * arm.v[0] * ringDepth
      const offsetY = outward * arm.u[1] * ringWidth + forward * arm.v[1] * ringDepth
      const offsetZ = outward * arm.u[2] * ringWidth + forward * arm.v[2] * ringDepth
      x = side * (arm.point[0] * fitScale + offsetX)
      // The rings are square to the arm, so near the shoulder they stand above the
      // shoulder line and the head reads as a raised cap with a point on it. Cut
      // the head off along the shoulder line instead, so the sleeve starts flat
      // under the bodice and follows the shoulder rather than sitting on top of it.
      // The shoulder is not a flat line: it runs down from the neck base to the
      // deltoid. Cut the head off along that slope, so the sleeve starts as a
      // continuation of the shoulder instead of a raised cap with a flat tab on it.
      y = arm.point[1] + offsetY
      z = arm.point[2] + offsetZ + face * lift
    } else {
      const wrap = (nx - 0.5) * Math.PI
      const tubeR = (0.085 + ny * 0.02) * fitScale
      x = side * (LEG_X + ny * 0.012) * fitScale + Math.sin(wrap) * tubeR
      y = WAIST_Y - ny * heightM
      z = face * (Math.cos(wrap) * tubeR + lift)
    }
    return [x, y, z]
  }
}

// A drafted outline comes in as a few hundred points of offset polygon, and
// triangulating it produces slivers: most triangles end up thinner than a
// millimetre, so a boundary node owns a tiny share of the panel's area and the
// cloth solver cannot reason about its mass. Simplify the outline to a
// millimetre or two before triangulation, which is invisible on a garment but
// turns the mesh into a few hundred clean triangles.
function simplifyPathData(pathData, tolerance = 0.15) {
  if (!pathData || typeof document === 'undefined') return pathData
  try {
    const probe = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    probe.setAttribute('d', pathData)
    const length = probe.getTotalLength()
    if (!Number.isFinite(length) || length <= 0) return pathData
    const count = Math.max(12, Math.min(600, Math.ceil(length / 0.4)))
    const points = []
    for (let i = 0; i < count; i += 1) {
      const point = probe.getPointAtLength(length * i / count)
      points.push([point.x, point.y])
    }
    const distanceToSegment = (point, start, end) => {
      const dx = end[0] - start[0]
      const dy = end[1] - start[1]
      const span = dx * dx + dy * dy
      if (span <= 1e-12) return Math.hypot(point[0] - start[0], point[1] - start[1])
      const t = Math.max(0, Math.min(1, ((point[0] - start[0]) * dx + (point[1] - start[1]) * dy) / span))
      return Math.hypot(point[0] - (start[0] + t * dx), point[1] - (start[1] + t * dy))
    }
    const simplify = (list, epsilon) => {
      if (list.length < 3) return list
      const first = list[0]
      const last = list[list.length - 1]
      let index = -1
      let worst = 0
      for (let i = 1; i < list.length - 1; i += 1) {
        const distance = distanceToSegment(list[i], first, last)
        if (distance > worst) { worst = distance; index = i }
      }
      if (worst > epsilon && index > 0) {
        const left = simplify(list.slice(0, index + 1), epsilon)
        const right = simplify(list.slice(index), epsilon)
        return left.slice(0, -1).concat(right)
      }
      return [first, last]
    }
    const simplified = simplify(points, tolerance)
    if (simplified.length < 3) return pathData
    return 'M ' + simplified.map(point => point[0].toFixed(2) + ' ' + point[1].toFixed(2)).join(' L ') + ' Z'
  } catch (error) {
    return pathData
  }
}

function createPatternGeometry(piece, side, fitScale, options = {}) {
  if (!piece?.path || typeof document === 'undefined') return null
  try {
    const width = Math.max(1, Number(piece.width) || 1), height = Math.max(1, Number(piece.height) || 1)
    const cutPath = simplifyPathData(piece.cutPath || piece.path)
    const thickness = 0.012
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'" viewBox="0 0 '+width+' '+height+'"><path d="'+cutPath.replace(/"/g,'&quot;')+'" fill="#fff"/></svg>'
    const parsed = new SVGLoader().parse(svg)
    // A drafted outline can carry a second subpath (a notch or a marker). Read as
    // a hole it punches a teardrop through the panel, so every subpath is kept as
    // its own solid shape instead.
    const shapes = parsed.paths.flatMap(path => path.toShapes(false))
    if (!shapes.length) return null
    // Keep the closed extruded shell for the static preview; drape uses one sheet surface.
    const raw = options.sheet === true ? new ShapeGeometry(shapes, 24) : new ExtrudeGeometry(shapes, { depth: thickness, bevelEnabled: false, curveSegments: 24, steps: 1 })
    raw.computeBoundingBox()
    const bounds = raw.boundingBox
    const minX=bounds.min.x,maxX=bounds.max.x,minY=bounds.min.y,maxY=bounds.max.y
    const spanX=Math.max(0.001,maxX-minX),spanY=Math.max(0.001,maxY-minY)
    // Subdivide to an edge length, not to a fixed level. A drafted panel arrives
    // at wildly different sizes, so level 3 gave the sleeve twice the node
    // density of the skirt and cost the phone frames it did not need.
    const measureArea = geometry => {
      const index = geometry.index
      const position = geometry.attributes.position
      const count = index ? index.count : position.count
      let total = 0
      for (let i = 0; i < count; i += 3) {
        const ia = index ? index.getX(i) : i
        const ib = index ? index.getX(i + 1) : i + 1
        const ic = index ? index.getX(i + 2) : i + 2
        const ax = position.getX(ia), ay = position.getY(ia)
        const bx = position.getX(ib), by = position.getY(ib)
        const cx = position.getX(ic), cy = position.getY(ic)
        total += Math.abs((bx - ax) * (cy - ay) - (cx - ax) * (by - ay)) / 2
      }
      return { area: total, triangles: count / 3 }
    }
    const base = measureArea(raw)
    const targetEdge = 2.5 // pattern centimetres between nodes
    const targetTriangleArea = targetEdge * targetEdge * 0.433
    const averageTriangleArea = base.triangles > 0 ? base.area / base.triangles : targetTriangleArea
    const wantedLevels = Math.log(Math.max(1, averageTriangleArea / targetTriangleArea)) / Math.log(4)
    const levels = Math.max(2, Math.min(4, Math.round(wantedLevels)))
    const dense = subdivideGeometry(raw, levels)
    raw.dispose()
    const positions=dense.attributes.position
    const patternUvs=[],textureUvs=[]
    const projection=createProjection(piece,side,fitScale)
    // A drafted front is a trapezoid: the waist row is narrower than the hem, so
    // normalising across the piece's bounding box leaves the waist edge short of
    // the side seam and the side opens in a wedge. Normalise across each row's
    // own width instead, so the fold edge is always u = 0 and the side edge is
    // always u = 1, at every height.
    // A drafted front is a trapezoid: the waist row is narrower than the hem, so
    // normalising across the piece's bounding box leaves the waist edge short of
    // the side seam and the side opens in a wedge. Normalise across the panel's
    // width at each height instead, read from the drafted outline itself: taking it
    // from whichever vertices a row happened to receive made the fold edge start in
    // the middle of the panel and tore the cloth open down the centre.
    const usesRowWidth=piece.kind==='bodice'||piece.kind==='skirt'
    const rowSamples=64
    const rowLeft=new Float64Array(rowSamples)
    const rowRight=new Float64Array(rowSamples)
    if(usesRowWidth){
      const outline=[]
      for(const shape of shapes){
        for(const point of shape.getPoints(32)) outline.push([point.x,point.y])
      }
      for(let sample=0;sample<rowSamples;sample+=1){
        const y=minY+spanY*(sample+0.5)/rowSamples
        let lo=Infinity,hi=-Infinity
        for(let index=0;index<outline.length;index+=1){
          const a=outline[index],b=outline[(index+1)%outline.length]
          if((a[1]-y)*(b[1]-y)>0) continue
          const dy=b[1]-a[1]
          const x=Math.abs(dy)<1e-9?a[0]:a[0]+(b[0]-a[0])*((y-a[1])/dy)
          if(x<lo)lo=x
          if(x>hi)hi=x
        }
        rowLeft[sample]=Number.isFinite(lo)?lo:minX
        rowRight[sample]=Number.isFinite(hi)?hi:maxX
      }
      // A curved edge (the waist curve, the dipped hem) can pinch a height down to
      // almost nothing. Hold every height to a share of the widest one, widening
      // towards the side seam only so the centre fold stays on the fold line.
      let widest=0
      for(let sample=0;sample<rowSamples;sample+=1) widest=Math.max(widest,rowRight[sample]-rowLeft[sample])
      for(let sample=0;sample<rowSamples;sample+=1){
        if(rowRight[sample]-rowLeft[sample]<widest*0.75) rowRight[sample]=rowLeft[sample]+widest*0.75
      }
    }
    for(let i=0;i<positions.count;i+=1){
      const sourceX=positions.getX(i),sourceY=positions.getY(i)
      let nx=clamp((sourceX-minX)/spanX,0,1)
      if(usesRowWidth){
        const position=clamp(((maxY<=0?maxY-sourceY:sourceY-minY)/spanY)*rowSamples-0.5,0,rowSamples-1)
        const low=Math.floor(position),high=Math.min(rowSamples-1,low+1),t=position-low
        const lo=rowLeft[low]+(rowLeft[high]-rowLeft[low])*t
        const hi=rowRight[low]+(rowRight[high]-rowRight[low])*t
        if(hi-lo>0.0001)nx=clamp((sourceX-lo)/(hi-lo),0,1)
      }
      const ny=clamp(maxY<=0?(maxY-sourceY)/spanY:(sourceY-minY)/spanY,0,1)
      const sourceZ=positions.getZ(i)
      const point=projection(nx,ny,options.sheet === true ? 0 : sourceZ-thickness/2)
      positions.setXYZ(i,point[0],point[1],point[2])
      // Keep the two extruded faces distinct in the cloth solver's weld map.
      patternUvs.push(nx,options.sheet === true ? ny : ny+(sourceZ/thickness)*0.002)
      textureUvs.push(nx,ny)
    }
    positions.needsUpdate=true
    // A piece cut on the centre fold is one continuous surface, not two panels
    // held together by physics. Mirror the sheet about the centre line here and
    // negate its pattern U, so the solver's UV weld map joins the two halves at
    // u = 0 into shared vertices. No fold seam, no gap.
    const foldMirror=(piece.kind==='bodice'||piece.kind==='skirt')
    if(foldMirror){
      const source=Array.from(positions.array)
      const mirrored=new Array(source.length)
      const triCount=source.length/9
      for(let tri=0;tri<triCount;tri+=1){
        const base=tri*9
        // Swap the second and third vertex so the mirrored triangle keeps its winding.
        const order=[0,2,1]
        for(let slot=0;slot<3;slot+=1){
          const from=base+order[slot]*3
          const to=base+slot*3
          mirrored[to]=-source[from]
          mirrored[to+1]=source[from+1]
          mirrored[to+2]=source[from+2]
        }
      }
      const merged=new Float32Array(source.length*2)
      merged.set(source,0)
      merged.set(mirrored,source.length)
      const mergedPattern=patternUvs.slice()
      const mergedTexture=textureUvs.slice()
      for(let i=0;i<triCount;i+=1){
        // UV arrays carry two floats per vertex, six per triangle; the position
        // array carries nine. Mixing the strides here scrambles every mirrored
        // UV, which welds the wrong vertices and makes the seam pairs meaningless.
        const baseUv=i*6
        const order=[0,2,1]
        for(let slot=0;slot<3;slot+=1){
          const from=baseUv+order[slot]*2
          mergedPattern.push(-patternUvs[from],patternUvs[from+1])
          mergedTexture.push(-textureUvs[from],textureUvs[from+1])
        }
      }
      dense.setAttribute('position',new Float32BufferAttribute(merged,3))
      dense.setAttribute('aPatternUv',new Float32BufferAttribute(mergedPattern,2))
      dense.setAttribute('uv',new Float32BufferAttribute(mergedTexture,2))
    } else {
      dense.setAttribute('aPatternUv',new Float32BufferAttribute(patternUvs,2))
      dense.setAttribute('uv',new Float32BufferAttribute(textureUvs,2))
    }
    dense.computeVertexNormals()
    if(options.sheet === true) smoothNormals(dense)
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
  // One clean sheet surface for both modes. The extruded shell used to shade
  // dark faces over the skirt, which read as holes in the garment.
  const shellGeometry=useMemo(()=>createPatternGeometry(piece,side,fitScale,{sheet:true}),[piece.path,piece.cutPath,piece.width,piece.height,piece.kind,piece.pieceId,fitScale,side])
  const sheetGeometry=useMemo(()=>createPatternGeometry(piece,side,fitScale,{sheet:true}),[piece.path,piece.cutPath,piece.width,piece.height,piece.kind,piece.pieceId,fitScale,side])
  const solver=useMemo(()=>createClothSolver(sheetGeometry,piece.kind,piece.measurements,fitScale,side),[sheetGeometry,piece.kind,piece.measurements,fitScale])
  useEffect(()=>{if(solver&&reportedSolverRef.current!==solver){reportedSolverRef.current=solver;onSolver?.({pieceId:piece.pieceId||piece.id,kind:piece.kind,side,solver})}},[solver,onSolver,piece.pieceId,piece.id,piece.kind,side])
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
    {!drape&&showAllowance&&<PatternLine geometry={allowanceLine} color="#9fb3a6" dashed />}
    
    {!drape&&showStitches&&<PatternLine geometry={stitchLine} color="#d8cbb4" dashed />}
    {!drape&&showDarts&&dartLines.map((line,index)=><PatternLine key={index} geometry={line} color="#c9b6a4" dashed />)}
  </group>
}

function SeamStitcher({ registry, seams, panelVersion }) {
  const registeredFor=useRef(null)
  useEffect(()=>{
    if(!panelVersion)return
    const key=`${panelVersion}:${seams.length}`
    if(registeredFor.current===key)return
    // Every rebuild of the solvers throws the old node references away, so the
    // seams are cleared and re-registered against the live solvers each time.
    for(const panel of registry.current){panel.solver?.clearSeams?.()}
    const stats=[]
    const pairs=buildSeamPairs(registry.current,seams,stats)
    for(const pair of pairs){
      const pa=pair.a.solver?.getNodePosition?.(pair.a.index)
      const pb=pair.b.solver?.getNodePosition?.(pair.b.index)
      pair.rest=pa&&pb?Math.hypot(pa[0]-pb[0],pa[1]-pb[1],pa[2]-pb[2]):-1
    }
    registerSeams(pairs)
    registeredFor.current=key
    if(typeof window!=='undefined'){window.__seamPairs=pairs.length;window.__seamPanels=registry.current.length;window.__seamPairList=pairs;window.__seamSolvers=registry.current.map(panel=>({piece:panel.pieceId,side:panel.side,seams:panel.solver?.seamCount??-1,nodes:panel.solver?.getNodeCount?.()??-1}))}
  },[seams,panelVersion])
  return null
}

function PatternGarment({ pieces, assembly, color, roughness, fitScale, drape, showDarts, showStitches, showAllowance, fabricPreset, windStrength }) {
  const registry=useRef([])
  const [panelVersion,setPanelVersion]=useState(0)
  const groupIds=assembly?.groups?.map(group=>group.id)||[]
  const garmentKind=groupIds.includes('trousers')?'trousers':groupIds.includes('skirt')?'skirt':groupIds.includes('dress')?'dress':groupIds.includes('upper')?'top':'dress'
  const seams=useMemo(()=>getGarmentSeams(pieces,garmentKind),[pieces,garmentKind])
  if(!pieces?.length)return null
  // One live solver per drawn panel. A rebuilt panel replaces its own entry so
  // the seam pairs never point at a solver that has already been disposed.
  const onSolver=entry=>{
    const key=`${entry.pieceId}:${entry.side}`
    const existing=registry.current.find(p=>p.key===key)
    if(existing&&existing.solver===entry.solver)return
    registry.current=existing
      ? registry.current.map(p=>(p.key===key?{...entry,key}:p))
      : [...registry.current,{...entry,key}]
    setPanelVersion(value=>value+1)
  }
  const groups=assembly?.groups?.length
    ? assembly.groups.map(group=>({id:group.id,pieces:group.pieceIds.map(id=>pieces.find(piece=>(piece.pieceId||piece.id)===id)).filter(Boolean)}))
    : [{id:'legacy-panels',pieces}]
  const renderPiece=piece=>{
    const id=piece.pieceId||piece.id||''
    // Every piece is drawn on both sides of the body. A bodice or skirt panel
    // maps its width onto one quarter turn, from the centre line to the side
    // seam, so drawing only side +1 left the whole left half of the body bare
    // and the garment open down the back: it read as a front board, not a
    // garment. With both sides the front and back panels meet at the centre
    // line and at the side seams and the dress closes around the figure.
    const sides=[-1,1]
    return sides.map(side=><PatternPanel key={id+'-'+side} piece={piece} side={side} color={color} roughness={roughness} fitScale={fitScale} drape={drape} showDarts={showDarts} showStitches={showStitches} showAllowance={showAllowance} fabricPreset={fabricPreset} windStrength={windStrength} onSolver={onSolver}/>)
  }
  return <group>{groups.map(group=><group key={group.id}>{group.pieces.map(renderPiece)}</group>)}
    {assembly?.ungroupedPieceIds?.length>0&&<group>{assembly.ungroupedPieceIds.map(id=>pieces.find(piece=>(piece.pieceId||piece.id)===id)).filter(Boolean).map(renderPiece)}</group>}
    <SeamStitcher registry={registry} seams={seams} panelVersion={panelVersion}/>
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
  const bustTop=SHOULDER_Y-0.06, waistY=WAIST_Y, hipY=HIP_Y
  if(joins.includes('bodice-side-seams')){
    for(const side of [-1,1])addLine(Array.from({length:18},(_,i)=>{const t=i/17,r=lerp(bust*1.24,waist*1.24,t);return [side*r,bustTop-t*(bustTop-waistY),0.02]}))
  }
  if(joins.includes('sleeve-armholes')){
    for(const side of [-1,1])addLine(Array.from({length:49},(_,i)=>{const a=i/48*Math.PI*2;const r=0.04*fitScale;return [side*(ARM_X*fitScale+Math.cos(a)*0.014),SHOULDER_Y-0.075+Math.sin(a)*r,Math.cos(a)*0.014]}))
  }
  if(joins.includes('bodice-skirt-waist'))addRing(waist*1.26,waistY+0.005,0.014)
  if(joins.includes('skirt-side-seams')){
    for(const side of [-1,1])addLine(Array.from({length:24},(_,i)=>{const t=i/23;return [side*lerp(waist*1.24,hip*1.3,t),waistY-t*(waistY-hipY-0.35),0.02]}))
  }
  if(joins.includes('trouser-side-seams')){
    for(const side of [-1,1])addLine([[side*.19,waistY,.14],[side*.18,.7,.14],[side*.17,.4,.14],[side*.15,.06,.14]])
  }
  if(joins.includes('trouser-inseams')){
    for(const side of [-1,1])addLine([[side*.02,.82,.12],[side*.05,.55,.12],[side*.08,.28,.12],[side*.11,.06,.12]])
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
  return <lineSegments geometry={geometry} renderOrder={8}><lineBasicMaterial color="#c9b9a6" transparent opacity={0.4} depthWrite={false}/></lineSegments>
}

function CameraAim({zoom=1}){const {camera}=useThree();useEffect(()=>{camera.position.set(2.6/zoom,1.7/zoom,3.4/zoom);camera.lookAt(0,0.95,0);camera.updateProjectionMatrix()},[camera,zoom]);return null}

function Scene({garment,color,roughness,showBody,showBaseLayer,patternPieces,assembly,showPatternPieces,showAssembly,fitScale,drape,showDarts,showStitches,showAllowance,fabricPreset,windStrength,rotation,zoom}){
  const usePattern=showPatternPieces&&patternPieces.length>0
  const measurements=patternPieces[0]?.measurements
  const joins=showAssembly&&usePattern?assembly.groups.flatMap(group=>group.joins):[]
  return <Canvas shadows dpr={[1,1.5]} camera={{position:[2.6,1.7,3.4],fov:38,near:0.1,far:100}} gl={{antialias:true,alpha:false}} onCreated={({gl})=>gl.setClearColor('#f3f0e9',1)}>
    <color attach="background" args={['#f3f0e9']}/><CameraAim zoom={zoom}/>
    <ambientLight intensity={1.15}/><hemisphereLight args={['#ffffff','#b9aa98',1.1]}/>
    <directionalLight position={[4,7,6]} intensity={2.4} castShadow shadow-mapSize={[1024,1024]}/><directionalLight position={[-4,3,-3]} intensity={0.8}/>
    <group rotation={[0,rotation,0]}>
      <Suspense fallback={null}><Mannequin showBody={showBody} showBaseLayer={showBaseLayer} /></Suspense>
      <group position={[0,0,0]}>
        {usePattern&&<PatternGarment pieces={patternPieces} assembly={assembly} color={color} roughness={roughness} fitScale={fitScale} drape={drape} showDarts={showDarts} showStitches={showStitches} showAllowance={showAllowance} fabricPreset={fabricPreset} windStrength={windStrength}/>}
        {usePattern&&joins.length>0&&<AssemblySeamGuides joins={joins} measurements={measurements||{}} fitScale={fitScale}/>}
      </group>
    </group>
    <mesh rotation={[-Math.PI/2,0,0]} position={[0,-0.002,0]} receiveShadow><planeGeometry args={[20,20]}/><meshStandardMaterial color="#e8e2d8" roughness={0.95}/></mesh>
    <ContactShadows position={[0,0.001,0]} opacity={0.32} scale={3.4} blur={2.4} far={2}/>
    <OrbitControls makeDefault enablePan={false} minDistance={1.6} maxDistance={7} minPolarAngle={0.35} maxPolarAngle={Math.PI/1.8} target={[0,0.95,0]}/>
  </Canvas>
}

export default function Fashion3DStudio({layers=[],designName='',showroomGarment=null,showroomColor=null}){
  const bodyLayer=layers.find(layer=>layer.category==='bodies'||['tee','shirt','jacket','dress','hoodie','trousers','skirt','coat'].includes(layer.catalogId))
  const patternPieces=useMemo(()=>getFashionPatternPieces(layers).map(piece=>({...piece,id:piece.pieceId,name:piece.pieceName})),[layers])
  const hasTrouserPieces=patternPieces.some(piece=>piece.kind==='trouser'||piece.kind==='trousers')
  const hasSkirtPieces=patternPieces.some(piece=>piece.kind==='skirt')
  const hasBodicePieces=patternPieces.some(piece=>piece.kind==='bodice')
  const inferredType=hasTrouserPieces&&!hasSkirtPieces?'trousers':hasSkirtPieces&&hasBodicePieces?'dress':hasSkirtPieces?'skirt':'top'
  const bodyLayerType=bodyLayer?(bodyLayer.catalogId==='trousers'?'trousers':bodyLayer.catalogId==='skirt'?'skirt':bodyLayer.catalogId==='dress'?'dress':bodyLayer.catalogId==='jacket'||bodyLayer.catalogId==='coat'?'jacket':'top'):inferredType
  // Pattern pieces sent from the pattern lab win over any body layer in the
  // workspace: opening the room on a type that has no pieces shows an empty
  // mannequin and looks broken.
  const initialType=patternPieces.length?inferredType:bodyLayerType
  const [garment,setGarment]=useState(initialType)
  const [color,setColor]=useState('#a6b88a')
  const [roughness,setRoughness]=useState(0.78)
  const [showBody,setShowBody]=useState(true)
  const [showBaseLayer,setShowBaseLayer]=useState(true)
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
  useEffect(()=>{
    if(!patternPieces.length)return
    const allowed=garment==='dress'?['bodice','skirt','sleeve']:garment==='top'||garment==='jacket'?['bodice','sleeve']:garment==='skirt'?['skirt']:['trouser','trousers']
    if(patternPieces.some(piece=>allowed.includes(piece.kind)))return
    setGarment(inferredType)
  },[patternPieces,garment,inferredType])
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
        <Scene garment={garment} color={color} roughness={roughness} showBody={showBody} showBaseLayer={showBaseLayer} patternPieces={activePatternPieces} assembly={assembly} showPatternPieces={showPatternPieces} showAssembly={showAssembly} fitScale={fitScale} drape={drape} showDarts={showDarts} showStitches={showStitches} showAllowance={showAllowance} fabricPreset={fabricPreset} windStrength={windStrength} rotation={rotationDegrees*Math.PI/180} zoom={cameraZoom}/>
        <div className="fashion-3d-hint">اسحب للتدوير · استخدم إصبعين أو عجلة الفأرة للتقريب</div>
        {patternPieces.length===0&&<div className="fashion-3d-empty-view"><strong>غرفة القياس فاضية</strong><span>مفيش قطع باترون مبعوتة. ارجع لمعمل الباترونات، اختار قطعة، وابعتها على لوحة التصميم عشان تظهر هنا على المانيكان.</span></div>}
        {activePatternPieces.length>0&&showPatternPieces&&<div className="fashion-3d-pattern-badge">مقاس {selectedSize} · {activePatternPieces.length} قطع مناسبة</div>}
        {activePatternPieces.length>0&&showPatternPieces&&showAssembly&&<div className="fashion-3d-assembly-badge">{assembly.joinedEdgeCount} وصلات تجميع</div>}
        {drape&&<div className="fashion-3d-drape-badge">سقوط مبسط · {fabricPreset.label}</div>}
      </div>
      <aside className="fashion-3d-controls">
        {patternPieces.length>0&&<div className="fashion-3d-pattern-control"><strong>قطع الباترون المرسلة</strong><span>{activePatternPieces.length?activePatternPieces.map(piece=>piece.name).join(' · '):'لا توجد قطع متوافقة مع نوع القطعة المختار'}</span>{patternPieces.length>activePatternPieces.length&&<small>{patternPieces.length-activePatternPieces.length} قطعة مش داخلة في النوع المختار — غيّر نوع القطعة لعرضها</small>}<label className="fashion-3d-toggle"><input type="checkbox" checked={showPatternPieces} onChange={event=>setShowPatternPieces(event.target.checked)}/> عرض الباترون على المانيكان</label><label className="fashion-3d-toggle"><input type="checkbox" checked={showAssembly} onChange={event=>setShowAssembly(event.target.checked)}/> تجميع القطع وإظهار خطوط الالتقاء</label><small className="fashion-3d-assembly-summary">{assemblySummary}</small></div>}
        <div><strong>نوع القطعة التجريبية</strong><div className="fashion-3d-options">{garmentOptions.map(option=>{const kindsOf={dress:['bodice','skirt','sleeve'],top:['bodice','sleeve'],jacket:['bodice','sleeve'],skirt:['skirt'],trousers:['trouser','trousers']}[option.id]||[];const count=patternPieces.filter(piece=>kindsOf.includes(piece.kind)).length;const missing=patternPieces.length>0&&count===0;return <button key={option.id} type="button" className={garment===option.id?'active':''} disabled={missing} title={missing?'مفيش قطع من النوع ده اتبعتت من معمل الباترونات':'اعرض النوع ده على المانيكان'} onClick={()=>setGarment(option.id)}>{option.label}{missing?' — مفيش قطع':''}</button>})}</div>{patternPieces.length>0&&activePatternPieces.length===0&&<small className="fashion-3d-empty">النوع المختار مالوش قطع باترون مطابقة. اختار نوع تاني، أو ابعت القطع من معمل الباترونات.</small>}</div>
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
        <label className="fashion-3d-toggle"><input type="checkbox" checked={showBaseLayer} onChange={event=>setShowBaseLayer(event.target.checked)}/> إظهار الطبقة الأساسية</label>
        <p className="fashion-3d-note">{patternPieces.length>0?'تُستخدم قياسات الصدر والوسط والأرداف لتقريب سطح المانيكان، مع إمكانية معايرة الحجم يدويًا. راجع تطابق الحواف والبنسات قبل اعتماد الباترون؛ المعاينة ليست قياسًا صناعيًا معتمدًا.':'أرسل قطعًا من معمل الباترونات إلى لوحة التصميم لتظهر هنا على المانيكان.'}</p>
      </aside>
    </div>
  </section>
}
