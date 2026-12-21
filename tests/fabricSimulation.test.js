import test from 'node:test'
import assert from 'node:assert/strict'
import { createFabricTextureData, fabricPresets, getFabricPreset } from '../src/fashion/fabricSimulation.js'

test('provides the four requested fabric types with distinct visual and drape profiles', () => {
  assert.deepEqual(fabricPresets.map(preset => preset.id), ['cotton', 'linen', 'silk', 'jersey'])
  assert.equal(new Set(fabricPresets.map(preset => preset.roughness)).size, 4)
  assert.equal(new Set(fabricPresets.map(preset => preset.stiffness)).size, 4)
  assert.ok(getFabricPreset('silk').sheen > getFabricPreset('linen').sheen)
  assert.ok(getFabricPreset('jersey').stiffness < getFabricPreset('linen').stiffness)
})

test('falls back safely for an unknown fabric id', () => {
  assert.equal(getFabricPreset('unknown').id, 'cotton')
})

test('generates deterministic, distinct texture tiles for each fabric', () => {
  const cotton = createFabricTextureData('cotton')
  const linen = createFabricTextureData('linen')
  const silk = createFabricTextureData('silk')
  const jersey = createFabricTextureData('jersey')

  assert.equal(cotton.length, 64 * 64 * 4)
  assert.deepEqual(cotton, createFabricTextureData('cotton'))
  assert.notDeepEqual(cotton, linen)
  assert.notDeepEqual(cotton, silk)
  assert.notDeepEqual(cotton, jersey)
  assert.notDeepEqual(linen, silk)
  assert.notDeepEqual(silk, jersey)
})

test('bounds texture size and returns RGBA byte data', () => {
  const texture = createFabricTextureData('linen', 1000)
  assert.equal(texture.length, 256 * 256 * 4)
  assert.ok(texture.every(value => Number.isInteger(value) && value >= 210 && value <= 255))
})
