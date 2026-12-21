import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as landmarks from '../src/fashion/mannequinLandmarks.js'

const glbUrl = new URL('../public/models/female-mannequin.glb', import.meta.url)
const jsonUrl = new URL('../public/models/female-mannequin.landmarks.json', import.meta.url)
const anatomicalUrl = new URL('../public/models/female-mannequin-anatomical.glb', import.meta.url)

function readGlbDocument(url) {
  const buffer = readFileSync(url)
  assert.equal(buffer.readUInt32LE(0), 0x46546c67, 'glb magic must be "glTF"')
  assert.equal(buffer.readUInt32LE(4), 2, 'glb version must be 2')
  let offset = 12
  while (offset < buffer.length) {
    const length = buffer.readUInt32LE(offset)
    const type = buffer.readUInt32LE(offset + 4)
    if (type === 0x4e4f534a) {
      return JSON.parse(buffer.subarray(offset + 8, offset + 8 + length).toString('utf8'))
    }
    offset += 8 + length
  }
  throw new Error('the glb has no JSON chunk')
}

const document = readGlbDocument(glbUrl)
const measured = JSON.parse(readFileSync(jsonUrl, 'utf8'))

test('the mannequin glb ships the body, eyes, brows and hair', () => {
  const names = document.meshes.map(mesh => mesh.name)
  for (const name of ['Body', 'EyeWhites', 'EyeIrises', 'Eyebrows', 'Hair']) {
    assert.ok(names.includes(name), `missing mesh ${name}`)
  }
  const materials = document.materials.map(material => material.name)
  for (const name of ['MannequinSkin', 'EyeWhite', 'EyeIris', 'Eyebrows', 'Hair']) {
    assert.ok(materials.includes(name), `missing material ${name}`)
  }
  assert.ok(document.meshes.find(mesh => mesh.name === 'Body').primitives[0].attributes.NORMAL)
})

test('the anatomical body is kept beside the dress-form default', () => {
  const anatomical = readGlbDocument(anatomicalUrl)
  assert.ok(anatomical.meshes.some(mesh => mesh.name === 'Body'))
  assert.ok(readFileSync(anatomicalUrl).length > 100000, 'the anatomical glb looks truncated')
})

test('the glb records its CC0 provenance', () => {
  assert.match(document.extras.licence, /CC0/)
  assert.match(document.extras.licenceUrl, /makehumancommunity\/makehuman/)
  assert.match(document.extras.source, /MakeHuman/)
})

test('the body is the 1.72 m figure the fitting room assumes', () => {
  const body = document.meshes.find(mesh => mesh.name === 'Body').primitives[0]
  const position = document.accessors[body.attributes.POSITION]
  const height = position.max[1] - position.min[1]
  assert.ok(Math.abs(height - landmarks.BODY_HEIGHT) < 0.005, `body height ${height}`)
  // feet on the floor and centred on the origin, so the landmarks are real heights
  assert.ok(Math.abs(position.min[1]) < 0.005, `feet at y=${position.min[1]}`)
  assert.ok(Math.abs(position.min[0] + position.max[0]) < 0.01, 'body centred on x')
})

test('the landmarks the garment is anchored to match the mesh', () => {
  const pairs = [
    ['height', landmarks.BODY_HEIGHT],
    ['shoulderY', landmarks.SHOULDER_Y],
    ['waistY', landmarks.WAIST_Y],
    ['hipY', landmarks.HIP_Y],
    ['armXShoulder', landmarks.ARM_X_SHOULDER],
    ['armSlope', landmarks.ARM_X_SLOPE],
    ['armRadiusTop', landmarks.ARM_RADIUS_TOP],
    ['armRadiusBottom', landmarks.ARM_RADIUS_BOTTOM],
    ['armLength', landmarks.ARM_LENGTH],
    ['legX', landmarks.LEG_X],
  ]
  for (const [key, value] of pairs) {
    assert.equal(typeof measured[key], 'number', `the landmarks file is missing ${key}`)
    assert.ok(Math.abs(measured[key] - value) <= 0.001, `${key}: glb says ${measured[key]}, code says ${value}`)
  }
})

test('the body is shallower than it is wide, as the cloth assumes', () => {
  const ratio = measured.bustHalfDepth / measured.bustHalfWidth
  assert.ok(Math.abs(ratio - landmarks.BODY_DEPTH_RATIO) < 0.08,
    `bust depth ratio ${ratio.toFixed(3)} does not match BODY_DEPTH_RATIO ${landmarks.BODY_DEPTH_RATIO}`)
})
