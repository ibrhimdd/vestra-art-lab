const WOKWI_PARTS = {
  resistor: {
    type: 'wokwi-resistor',
    pins: { a: '1', b: '2' },
    attrs: part => ({ value: String(parseResistance(part.value) || 220) }),
  },
  led: {
    type: 'wokwi-led',
    pins: { A: 'A', a: 'A', K: 'C', k: 'C' },
    attrs: part => ({ color: /green|أخضر/i.test(part.value) ? 'green' : /blue|أزرق/i.test(part.value) ? 'blue' : /yellow|أصفر/i.test(part.value) ? 'yellow' : 'red', label: part.label || '' }),
  },
  'rgb-led': { type: 'wokwi-rgb-led', pins: { R: 'R', G: 'G', B: 'B', COM: 'COM' }, attrs: () => ({}) },
  potentiometer: { type: 'wokwi-potentiometer', pins: { A: 'GND', W: 'SIG', B: 'VCC' }, attrs: () => ({ value: '512' }) },
  pushbutton: { type: 'wokwi-pushbutton', pins: { a: '1.l', b: '2.l' }, attrs: part => ({ color: 'green', label: part.label || '' }) },
  servo: { type: 'wokwi-servo', pins: { GND: 'GND', VCC: 'V+', SIG: 'PWM' }, attrs: () => ({}) },
  buzzer: { type: 'wokwi-buzzer', pins: { minus: '1', plus: '2' }, attrs: () => ({ volume: '0.3' }) },
  ultrasonic: { type: 'wokwi-hc-sr04', pins: { VCC: 'VCC', TRIG: 'TRIG', ECHO: 'ECHO', GND: 'GND' }, attrs: () => ({ distance: '100' }) },
  pir: { type: 'wokwi-pir-motion-sensor', pins: { VCC: 'VCC', OUT: 'OUT', GND: 'GND' }, attrs: () => ({}) },
  sensor: { type: 'wokwi-dht22', pins: { VCC: 'VCC', DATA: 'SDA', GND: 'GND' }, attrs: () => ({ temperature: '24', humidity: '50' }), warning: 'تم تحويل DHT11 إلى نموذج DHT22 المتوافق في Wokwi؛ ترتيب الأطراف الوظيفي محفوظ.' },
  ground: { type: 'wokwi-gnd', pins: { GND: 'GND' }, attrs: () => ({}) },
}

function parseResistance(raw) {
  const text = String(raw || '').trim().replace(/,/g, '.').toLowerCase()
  const match = text.match(/[0-9]+(?:\.[0-9]+)?/)
  if (!match) return null
  let value = Number(match[0])
  const suffix = text.slice(match.index + match[0].length)
  if (/m\s*(?:ω|ohm)?|meg/.test(suffix)) value *= 1e6
  else if (/k|كيلو/.test(suffix)) value *= 1e3
  return Number.isFinite(value) && value > 0 ? value : null
}

function safeId(value, fallback) {
  const id = String(value || fallback).replace(/[^a-zA-Z0-9_]/g, '_').replace(/^([^a-zA-Z_])/, '_$1')
  return id.slice(0, 36) || fallback
}

function getBoardPin(part, pinId, groundCounts) {
  const raw = String(pinId || '').trim()
  if (part.type === 'esp32') {
    if (/^GPIO\d+$/i.test(raw)) return 'D' + raw.match(/\d+/)[0]
    if (/VP|36/.test(raw)) return 'VP'
    if (/VN|39/.test(raw)) return 'VN'
    if (/TX0|\/\s*1/.test(raw)) return 'TX0'
    if (/RX0|\/\s*3/.test(raw)) return 'RX0'
    if (/VIN|5V/.test(raw)) return 'VIN'
    if (/^3V3$/.test(raw)) return '3V3'
    if (/GND/i.test(raw)) {
      const index = (groundCounts.esp32 = (groundCounts.esp32 || 0) + 1)
      return index % 2 ? 'GND.1' : 'GND.2'
    }
  }
  if (part.type === 'arduino') {
    if (/^D\d+$/i.test(raw)) return raw.slice(1)
    if (/^A\d+$/i.test(raw)) return raw
    if (/^5V$/i.test(raw)) return '5V'
    if (/^VIN$/i.test(raw)) return 'VIN'
    if (/GND/i.test(raw)) {
      const index = (groundCounts.arduino = (groundCounts.arduino || 0) + 1)
      return 'GND.' + ((index - 1) % 3 + 1)
    }
  }
  return null
}

export function buildWokwiProject(parts = [], wires = [], preferredBoard = 'esp32') {
  if (!parts.length) return { error: 'أضف مكونات إلى مخطط VESTRA أولاً.' }

  const warnings = []
  const errors = []
  const mappedParts = []
  const idMap = new Map()
  const pinMap = new Map()
  const groundCounts = {}
  const controllerParts = parts.filter(part => part.type === 'esp32' || part.type === 'arduino')
  const selectedController = controllerParts[0]
  const boardType = selectedController?.type || (preferredBoard === 'arduino-uno' ? 'arduino' : 'esp32')
  const boardId = selectedController ? safeId(selectedController.id, 'mcu') : 'mcu'
  const boardTemplate = boardType === 'arduino'
    ? { type: 'wokwi-arduino-uno', attrs: { frequency: '16m' } }
    : { type: 'wokwi-esp32-devkit-v1', attrs: {} }

  const minX = Math.min(...parts.map(part => Number(part.x) || 0))
  const minY = Math.min(...parts.map(part => Number(part.y) || 0))
  const offsetX = 100 - minX
  const offsetY = 100 - minY

  if (controllerParts.length > 1) errors.push('يحتوي المخطط على أكثر من لوحة تحكم. أنشئ تجربة مستقلة لكل لوحة قبل المحاكاة.')
  const boardSource = selectedController || { id: boardId, x: minX, y: minY, rotation: 0 }
  mappedParts.push({
    id: boardId,
    type: boardTemplate.type,
    left: Math.round((Number(boardSource.x) || 0) + offsetX),
    top: Math.round((Number(boardSource.y) || 0) + offsetY),
    rotate: Number(boardSource.rotation) || 0,
    attrs: boardTemplate.attrs,
  })
  if (selectedController) {
    idMap.set(selectedController.id, boardId)
    pinMap.set(selectedController.id, { board: true, type: selectedController.type })
  }

  parts.forEach((part, index) => {
    if (part.type === 'esp32' || part.type === 'arduino') {
      if (part.id !== selectedController?.id) warnings.push('تم تجاهل لوحة إضافية: ' + (part.label || part.type) + '.')
      return
    }
    const mapping = WOKWI_PARTS[part.type]
    if (!mapping) {
      errors.push('مكوّن غير مدعوم في Wokwi: ' + (part.label || part.type) + ' (' + part.type + ').')
      return
    }
    const id = safeId(part.id, 'part_' + index)
    idMap.set(part.id, id)
    pinMap.set(part.id, mapping)
    mappedParts.push({
      id,
      type: mapping.type,
      left: Math.round((Number(part.x) || 0) + offsetX),
      top: Math.round((Number(part.y) || 0) + offsetY),
      rotate: Number(part.rotation) || 0,
      attrs: mapping.attrs(part),
    })
    if (mapping.warning) warnings.push((part.label || part.type) + ': ' + mapping.warning)
  })

  const connections = []
  let skippedConnections = 0
  wires.forEach(wire => {
    const fromPart = parts.find(part => part.id === wire.from?.partId)
    const toPart = parts.find(part => part.id === wire.to?.partId)
    if (!fromPart || !toPart) { skippedConnections += 1; return }
    const fromId = idMap.get(fromPart.id)
    const toId = idMap.get(toPart.id)
    const fromMapping = pinMap.get(fromPart.id)
    const toMapping = pinMap.get(toPart.id)
    if (!fromId || !toId || !fromMapping || !toMapping) { skippedConnections += 1; return }
    const fromPin = fromMapping.board
      ? getBoardPin(fromPart, wire.from.pinId, groundCounts)
      : fromMapping.pins[wire.from.pinId]
    const toPin = toMapping.board
      ? getBoardPin(toPart, wire.to.pinId, groundCounts)
      : toMapping.pins[wire.to.pinId]
    if (!fromPin || !toPin) { skippedConnections += 1; return }
    connections.push([fromId + ':' + fromPin, toId + ':' + toPin, 'green', []])
  })

  if (skippedConnections) errors.push('تعذر تحويل ' + skippedConnections + ' توصيلة. راجع أسماء الأطراف والمكونات قبل المحاكاة.')
  if (parts.some(part => part.type === 'resistor') && parts.some(part => part.type === 'potentiometer')) warnings.push('تنبيه محاكاة: Wokwi يوفّر محاكاة تناظرية أساسية فقط، وقد لا يحاكي المقاومة مع المقاومة المتغيرة كدائرة تناظرية كاملة.')
  if (parts.some(part => part.type === 'resistor' && !parseResistance(part.value))) warnings.push('توجد مقاومة بقيمة غير مفهومة؛ تم استخدام قيمة افتراضية 220 Ω في ملف Wokwi لها.')
  if (!selectedController) warnings.push('لم تكن هناك لوحة متحكم في المخطط؛ تمت إضافة ' + (boardType === 'arduino' ? 'Arduino Uno' : 'ESP32 DevKit V1') + ' تلقائياً.')
  if (!connections.length) errors.push('لم يتم العثور على أي توصيلة قابلة للنقل. وصّل أطراف المكونات المدعومة قبل المحاكاة.')

  const diagram = {
    version: 1,
    author: 'VESTRA ART LAB',
    editor: 'wokwi',
    parts: mappedParts,
    connections,
    serialMonitor: { display: 'terminal' },
    dependencies: {},
  }
  const sketch = [
    '// VESTRA ART LAB - Wokwi starter sketch',
    '// The circuit layout and supported connections were exported from VESTRA.',
    '// Add your own application logic; no behavior is guessed from the schematic.',
    '',
    'void setup() {',
    '  Serial.begin(115200);',
    '  Serial.println("VESTRA circuit loaded in Wokwi");',
    '}',
    '',
    'void loop() {',
    '  // Add your sensor readings and control logic here.',
    '  delay(100);',
    '}',
    '',
  ].join('\n')

  return {
    diagram,
    diagramText: JSON.stringify(diagram, null, 2),
    sketch,
    boardType,
    warnings,
    errors,
    canExport: errors.length === 0,
    skippedPartCount: errors.filter(item => item.startsWith('مكوّن غير مدعوم')).length,
    skippedConnectionCount: skippedConnections,
    supportedCount: mappedParts.length,
    connectionCount: connections.length,
  }
}
