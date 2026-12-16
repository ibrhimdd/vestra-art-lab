import test from 'node:test'
import assert from 'node:assert/strict'
import { buildWokwiProject } from '../src/lib/wokwiBridge.js'

const board = (type, id = 'board') => ({
  id, type, label: type === 'esp32' ? 'ESP32 DevKit V1' : 'Arduino Uno',
  x: 240, y: 180, rotation: 0,
})
const led = { id: 'led-1', type: 'led', label: 'LED أحمر', value: 'Red LED', x: 420, y: 180, rotation: 0 }
const ground = { id: 'gnd-1', type: 'ground', label: 'GND', value: 'GND', x: 420, y: 260, rotation: 0 }

test('converts an ESP32 LED circuit and keeps GPIO and ground connections', () => {
  const result = buildWokwiProject(
    [board('esp32'), led, ground],
    [
      { id: 'w1', from: { partId: 'board', pinId: 'GPIO2' }, to: { partId: 'led-1', pinId: 'A' } },
      { id: 'w2', from: { partId: 'led-1', pinId: 'K' }, to: { partId: 'gnd-1', pinId: 'GND' } },
    ],
  )
  assert.equal(result.boardType, 'esp32')
  assert.equal(result.canExport, true)
  assert.equal(result.connectionCount, 2)
  assert.equal(result.diagram.parts[0].type, 'wokwi-esp32-devkit-v1')
  assert.ok(result.diagram.connections.some(connection => connection[0] === 'board:D2'))
})

test('converts an Arduino Uno LED circuit', () => {
  const result = buildWokwiProject(
    [board('arduino'), led, ground],
    [
      { id: 'w1', from: { partId: 'board', pinId: 'D2' }, to: { partId: 'led-1', pinId: 'A' } },
      { id: 'w2', from: { partId: 'led-1', pinId: 'K' }, to: { partId: 'gnd-1', pinId: 'GND' } },
    ],
  )
  assert.equal(result.boardType, 'arduino')
  assert.equal(result.canExport, true)
  assert.equal(result.connectionCount, 2)
  assert.equal(result.diagram.parts[0].type, 'wokwi-arduino-uno')
  assert.ok(result.diagram.connections.some(connection => connection[0] === 'board:2'))
})

test('blocks unsupported components instead of silently exporting a partial circuit', () => {
  const capacitor = { id: 'cap-1', type: 'capacitor', label: 'مكثف', value: '100 µF', x: 360, y: 220 }
  const result = buildWokwiProject([board('esp32'), led, capacitor], [
    { from: { partId: 'board', pinId: 'GPIO2' }, to: { partId: 'led-1', pinId: 'A' } },
  ])
  assert.equal(result.canExport, false)
  assert.ok(result.errors.some(message => message.includes('مكثف')))
})

test('blocks multiple controllers in one Wokwi simulation', () => {
  const result = buildWokwiProject([board('esp32', 'esp'), board('arduino', 'uno'), led], [])
  assert.equal(result.canExport, false)
  assert.ok(result.errors.some(message => message.includes('أكثر من لوحة')))
})

test('blocks circuits without valid connections', () => {
  const result = buildWokwiProject([board('arduino'), led], [])
  assert.equal(result.canExport, false)
  assert.ok(result.errors.some(message => message.includes('توصيلة قابلة للنقل')))
})
