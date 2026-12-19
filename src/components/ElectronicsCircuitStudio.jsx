import { useEffect, useMemo, useRef, useState } from 'react'
import { Stage, Layer, Rect, Line, Circle, Text, Group } from 'react-konva'
import { Download, Save, RotateCw, Trash2, Cpu, CircuitBoard, Cable, MousePointer2, Zap, Play, Pencil, AlertTriangle, Copy, ZoomIn, ZoomOut } from 'lucide-react'
import './ElectronicsCircuitStudio.css'
import { buildWokwiProject } from '../lib/wokwiBridge'
import ArduinoCodeEditor, { getArduinoTemplate } from './Electronics/ArduinoCodeEditor'
const makeBoardPins = (left, right) => {
  const step = 18
  return [
    ...left.map((id, index) => ({ id, x: -77, y: -126 + index * step, side: 'left' })),
    ...right.map((id, index) => ({ id, x: 77, y: -126 + index * step, side: 'right' })),
  ]
}

const PART_GROUPS = [
  { id: 'passive', label: 'العناصر السلبية', hint: 'مقاومات ومكثفات وعناصر ضبط' },
  { id: 'semiconductors', label: 'أشباه الموصلات', hint: 'دايود وترانزستورات ودوائر متكاملة' },
  { id: 'power', label: 'مصادر الطاقة', hint: 'بطاريات ومنظمات جهد وأرضي' },
  { id: 'switches', label: 'المفاتيح والتحكم', hint: 'مفاتيح وأزرار وريلاي' },
  { id: 'outputs', label: 'عناصر الإخراج', hint: 'محركات ومؤشرات وصوت' },
  { id: 'sensors', label: 'الحساسات', hint: 'حساسات البيئة والحركة والمسافة' },
  { id: 'controllers', label: 'المتحكمات الدقيقة', hint: 'لوحات تطوير قابلة للتوصيل على مستوى الأطراف' },
]

const PARTS = [
  { type:'resistor', category:'passive', label:'مقاومة', en:'Resistor', value:'220 Ω', pins:[{id:'a',x:-48,y:0},{id:'b',x:48,y:0}] },
  { type:'potentiometer', category:'passive', label:'مقاومة متغيرة', en:'Potentiometer', value:'10 kΩ', pins:[{id:'A',x:-48,y:0},{id:'W',x:0,y:-30},{id:'B',x:48,y:0}] },
  { type:'capacitor', category:'passive', label:'مكثف', en:'Capacitor', value:'100 µF', pins:[{id:'a',x:-25,y:0},{id:'b',x:25,y:0}] },
  { type:'inductor', category:'passive', label:'ملف حثي', en:'Inductor', value:'10 mH', pins:[{id:'a',x:-48,y:0},{id:'b',x:48,y:0}] },
  { type:'ldr', category:'passive', label:'مقاومة ضوئية', en:'Photoresistor / LDR', value:'LDR', pins:[{id:'a',x:-42,y:0},{id:'b',x:42,y:0}] },
  { type:'thermistor', category:'passive', label:'ثرمستور', en:'Thermistor', value:'10 kΩ NTC', pins:[{id:'a',x:-42,y:0},{id:'b',x:42,y:0}] },
  { type:'fuse', category:'passive', label:'فيوز', en:'Fuse', value:'1 A', pins:[{id:'a',x:-42,y:0},{id:'b',x:42,y:0}] },

  { type:'diode', category:'semiconductors', label:'دايود', en:'Diode', value:'1N4007', pins:[{id:'A',x:-42,y:0},{id:'K',x:42,y:0}] },
  { type:'zener', category:'semiconductors', label:'دايود زينر', en:'Zener Diode', value:'5.1 V', pins:[{id:'A',x:-42,y:0},{id:'K',x:42,y:0}] },
  { type:'led', category:'semiconductors', label:'LED', en:'Light Emitting Diode', value:'Red LED', pins:[{id:'A',x:-38,y:0},{id:'K',x:38,y:0}] },
  { type:'rgb-led', category:'semiconductors', label:'LED RGB', en:'RGB LED', value:'Common Cathode', pins:[{id:'R',x:-42,y:20},{id:'G',x:-14,y:20},{id:'B',x:14,y:20},{id:'COM',x:42,y:20}] },
  { type:'transistor', category:'semiconductors', label:'ترانزستور NPN', en:'NPN Transistor', value:'2N2222', pins:[{id:'B',x:-38,y:24},{id:'C',x:38,y:-22},{id:'E',x:38,y:22}] },
  { type:'pnp', category:'semiconductors', label:'ترانزستور PNP', en:'PNP Transistor', value:'BC557', pins:[{id:'B',x:-38,y:24},{id:'C',x:38,y:-22},{id:'E',x:38,y:22}] },
  { type:'mosfet', category:'semiconductors', label:'MOSFET N', en:'N-Channel MOSFET', value:'IRLZ44N', pins:[{id:'G',x:-42,y:0},{id:'D',x:35,y:-22},{id:'S',x:35,y:22}] },
  { type:'opamp', category:'semiconductors', label:'مكبر عمليات', en:'Operational Amplifier', value:'LM358', pins:[{id:'IN-',x:-42,y:-18},{id:'IN+',x:-42,y:18},{id:'OUT',x:42,y:0}] },

  { type:'battery', category:'power', label:'بطارية', en:'Battery', value:'9V', pins:[{id:'plus',x:-30,y:0},{id:'minus',x:30,y:0}] },
  { type:'dc-source', category:'power', label:'مصدر جهد DC', en:'DC Voltage Source', value:'5 V', pins:[{id:'plus',x:-30,y:0},{id:'minus',x:30,y:0}] },
  { type:'regulator', category:'power', label:'منظم جهد 5V', en:'Voltage Regulator', value:'7805', pins:[{id:'IN',x:-48,y:0},{id:'GND',x:0,y:34},{id:'OUT',x:48,y:0}] },
  { type:'ground', category:'power', label:'أرضي', en:'Ground', value:'GND', pins:[{id:'GND',x:0,y:-25}] },

  { type:'switch', category:'switches', label:'مفتاح SPST', en:'SPST Switch', value:'SPST', pins:[{id:'a',x:-42,y:0},{id:'b',x:42,y:0}] },
  { type:'pushbutton', category:'switches', label:'زر ضغط', en:'Push Button', value:'NO Push Button', pins:[{id:'a',x:-42,y:0},{id:'b',x:42,y:0}] },
  { type:'relay', category:'switches', label:'ريلاي', en:'Relay', value:'5V Relay', pins:[{id:'coil+',x:-42,y:-20},{id:'coil-',x:-42,y:20},{id:'COM',x:42,y:0},{id:'NO',x:42,y:-20},{id:'NC',x:42,y:20}] },

  { type:'motor', category:'outputs', label:'محرك DC', en:'DC Motor', value:'6V DC Motor', pins:[{id:'plus',x:-42,y:0},{id:'minus',x:42,y:0}] },
  { type:'servo', category:'outputs', label:'محرك سيرفو', en:'Servo Motor', value:'SG90', pins:[{id:'GND',x:-42,y:20},{id:'VCC',x:0,y:20},{id:'SIG',x:42,y:20}] },
  { type:'buzzer', category:'outputs', label:'جرس إلكتروني', en:'Buzzer', value:'5V Buzzer', pins:[{id:'plus',x:-35,y:0},{id:'minus',x:35,y:0}] },
  { type:'speaker', category:'outputs', label:'سماعة', en:'Speaker', value:'8 Ω', pins:[{id:'plus',x:-42,y:0},{id:'minus',x:42,y:0}] },
  { type:'lamp', category:'outputs', label:'مصباح', en:'Lamp', value:'6V Lamp', pins:[{id:'a',x:-42,y:0},{id:'b',x:42,y:0}] },

  { type:'sensor', category:'sensors', label:'حساس DHT11', en:'Temperature & Humidity', value:'DHT11', pins:[{id:'VCC',x:-52,y:-25},{id:'DATA',x:0,y:35},{id:'GND',x:52,y:-25}] },
  { type:'ultrasonic', category:'sensors', label:'حساس مسافة HC-SR04', en:'Ultrasonic Sensor', value:'HC-SR04', pins:[{id:'VCC',x:-48,y:35},{id:'TRIG',x:-16,y:35},{id:'ECHO',x:16,y:35},{id:'GND',x:48,y:35}] },
  { type:'pir', category:'sensors', label:'حساس حركة PIR', en:'PIR Motion Sensor', value:'HC-SR501', pins:[{id:'VCC',x:-42,y:30},{id:'OUT',x:0,y:30},{id:'GND',x:42,y:30}] },
  { type:'ir-sensor', category:'sensors', label:'حساس أشعة تحت الحمراء', en:'IR Sensor', value:'IR Obstacle', pins:[{id:'VCC',x:-42,y:30},{id:'OUT',x:0,y:30},{id:'GND',x:42,y:30}] },
  { type:'soil', category:'sensors', label:'حساس رطوبة التربة', en:'Soil Moisture Sensor', value:'Analog Soil Sensor', pins:[{id:'VCC',x:-42,y:30},{id:'SIG',x:0,y:30},{id:'GND',x:42,y:30}] },

  { type:'esp32', category:'controllers', label:'ESP32 DevKit V1', en:'ESP32 · 30-pin Development Board', value:'ESP32-WROOM-32', pins:makeBoardPins(
    ['3V3','EN','VP / 36','VN / 39','GPIO34','GPIO35','GPIO32','GPIO33','GPIO25','GPIO26','GPIO27','GPIO14','GPIO12','GND','GPIO13'],
    ['VIN / 5V','GND','GPIO23','GPIO22','TX0 / 1','RX0 / 3','GPIO21','GND','GPIO19','GPIO18','GPIO5','GPIO17','GPIO16','GPIO4','GPIO2']
  ) },
  { type:'arduino', category:'controllers', label:'Arduino Uno', en:'Arduino Uno R3', value:'ATmega328P', pins:[{id:'D2',x:-82,y:-22},{id:'D3',x:-82,y:0},{id:'GND',x:-82,y:22},{id:'5V',x:82,y:-22},{id:'A0',x:82,y:0},{id:'VIN',x:82,y:22}] },
]
const makeId = () => 'part-' + Date.now() + '-' + Math.random().toString(36).slice(2,7)

function getPinPosition(part,pinId){
  const pin=part.pins.find(p=>p.id===pinId); if(!pin)return {x:part.x,y:part.y}
  const angle=(part.rotation||0)*Math.PI/180
  return {x:part.x+pin.x*Math.cos(angle)-pin.y*Math.sin(angle),y:part.y+pin.x*Math.sin(angle)+pin.y*Math.cos(angle)}
}
function Glyph({part}){
  const ink = '#dce8dd'
  const label = part.value
  if (part.type === 'resistor' || part.type === 'thermistor' || part.type === 'ldr') {
    return <><Line points={[-48,0,-30,0,-22,-12,-10,12,2,-12,14,12,24,0,48,0]} stroke={ink} strokeWidth={2.5} lineCap="round" lineJoin="round"/>
      {part.type === 'ldr' && <><Line points={[-24,-28,-12,-18]} stroke="#f3ce76" strokeWidth={2}/><Line points={[-12,-32,0,-22]} stroke="#f3ce76" strokeWidth={2}/></>}
      {part.type === 'thermistor' && <Line points={[-10,20,18,-20]} stroke="#f3ce76" strokeWidth={2}/>}
      <Text text={label} x={-42} y={25} width={84} align="center" fontSize={10} fill="#b9c8bb"/></>
  }
  if (part.type === 'potentiometer') return <><Line points={[-48,0,-30,0,-22,-12,-10,12,2,-12,14,12,24,0,48,0]} stroke={ink} strokeWidth={2.5} lineJoin="round"/><Line points={[0,-30,0,-12,9,-20]} stroke="#9be3ce" strokeWidth={2.5}/><Text text={label} x={-42} y={25} width={84} align="center" fontSize={10} fill="#b9c8bb"/></>
  if (part.type === 'capacitor') return <><Line points={[-25,0,-7,0]} stroke={ink} strokeWidth={2}/><Line points={[-7,-18,-7,18]} stroke={ink} strokeWidth={3}/><Line points={[7,-18,7,18]} stroke={ink} strokeWidth={3}/><Line points={[7,0,25,0]} stroke={ink} strokeWidth={2}/><Text text={label} x={-42} y={25} width={84} align="center" fontSize={10} fill="#b9c8bb"/></>
  if (part.type === 'inductor') return <><Line points={[-48,0,-30,0]} stroke={ink} strokeWidth={2}/>{[-22,-8,6,20].map(x=><Circle key={x} x={x} radius={7} stroke={ink} strokeWidth={2}/>) }<Line points={[27,0,48,0]} stroke={ink} strokeWidth={2}/><Text text={label} x={-42} y={25} width={84} align="center" fontSize={10} fill="#b9c8bb"/></>
  if (part.type === 'diode' || part.type === 'zener' || part.type === 'led') return <><Line points={[-42,0,-15,0]} stroke={ink} strokeWidth={2}/><Line points={[15,0,42,0]} stroke={ink} strokeWidth={2}/><Line points={[-15,-17,15,0,-15,17]} closed stroke={part.type==='led'?'#9be3ce':ink} strokeWidth={2} fill="rgba(155,227,206,.12)"/><Line points={[15,-19,15,19]} stroke={ink} strokeWidth={2.5}/>{part.type==='zener'&&<Line points={[9,-19,19,-25]} stroke={ink} strokeWidth={2}/>}{part.type==='led'&&<><Line points={[-3,-23,9,-35,5,-25]} stroke="#9be3ce" strokeWidth={2}/><Line points={[8,-17,20,-29,16,-19]} stroke="#9be3ce" strokeWidth={2}/></>}<Text text={label} x={-42} y={25} width={84} align="center" fontSize={10} fill="#b9c8bb"/></>
  if (part.type === 'rgb-led') return <><Line points={[-30,-10,0,18,30,-10]} closed stroke="#9be3ce" strokeWidth={2} fill="rgba(155,227,206,.12)"/><Line points={[-30,-10,-30,18]} stroke={ink} strokeWidth={2}/><Line points={[30,-10,30,18]} stroke={ink} strokeWidth={2}/><Text text="R  G  B" x={-35} y={-29} width={70} align="center" fontSize={10} fill="#dce8dd"/><Text text={label} x={-45} y={-34} width={90} align="center" fontSize={9} fill="#9be3ce"/></>
  if (part.type === 'battery' || part.type === 'dc-source') return <><Circle radius={22} stroke={ink} strokeWidth={2}/><Line points={[-30,0,-22,0]} stroke={ink} strokeWidth={2}/><Line points={[22,0,30,0]} stroke={ink} strokeWidth={2}/><Text text="+" x={-9} y={-15} fontSize={15} fill="#9be3ce"/><Text text="−" x={-8} y={2} fontSize={15} fill="#9be3ce"/><Text text={label} x={-42} y={28} width={84} align="center" fontSize={10} fill="#b9c8bb"/></>
  if (part.type === 'switch' || part.type === 'pushbutton') return <><Line points={[-42,0,-13,0]} stroke={ink} strokeWidth={2}/><Line points={[13,0,42,0]} stroke={ink} strokeWidth={2}/><Circle x={-13} y={0} radius={4} fill="#9be3ce"/><Circle x={13} y={0} radius={4} fill="#9be3ce"/>{part.type==='switch'?<Line points={[-13,0,11,-17]} stroke={ink} strokeWidth={2.5}/>:<><Line points={[-13,-12,13,-12]} stroke={ink} strokeWidth={2}/><Line points={[0,-27,0,-13]} stroke={ink} strokeWidth={2}/></>}<Text text={label} x={-42} y={25} width={84} align="center" fontSize={10} fill="#b9c8bb"/></>
  if (part.type === 'transistor' || part.type === 'pnp') return <><Circle radius={27} stroke={ink} strokeWidth={2}/><Line points={[-38,24,-10,24,7,8,38,-22]} stroke={ink} strokeWidth={2}/><Line points={[7,8,38,22]} stroke={ink} strokeWidth={2}/><Line points={[-10,-22,-10,24]} stroke={ink} strokeWidth={2}/><Line points={part.type==='pnp'?[20,17,31,20,25,9]:[20,13,31,20,21,22]} stroke="#9be3ce" strokeWidth={2}/><Text text={label} x={-45} y={35} width={90} align="center" fontSize={10} fill="#b9c8bb"/></>
  if (part.type === 'mosfet') return <><Line points={[-42,0,-18,0]} stroke={ink} strokeWidth={2}/><Line points={[-18,-24,-18,24]} stroke={ink} strokeWidth={2.5}/><Line points={[8,-25,8,25]} stroke={ink} strokeWidth={2.5}/><Line points={[8,-20,35,-20]} stroke={ink} strokeWidth={2}/><Line points={[8,20,35,20]} stroke={ink} strokeWidth={2}/><Line points={[35,-20,35,-32]} stroke={ink} strokeWidth={2}/><Line points={[35,20,35,32]} stroke={ink} strokeWidth={2}/><Text text={label} x={-45} y={36} width={90} align="center" fontSize={10} fill="#b9c8bb"/></>
  if (part.type === 'opamp') return <><Line points={[-30,-30,30,0,-30,30]} closed stroke={ink} strokeWidth={2} fill="rgba(155,227,206,.08)"/><Text text="−" x={-23} y={-22} fontSize={13} fill="#9be3ce"/><Text text="+" x={-23} y={8} fontSize={13} fill="#9be3ce"/><Text text={label} x={-42} y={35} width={84} align="center" fontSize={10} fill="#b9c8bb"/></>
  if (part.type === 'fuse') return <><Line points={[-42,0,-24,0]} stroke={ink} strokeWidth={2}/><Rect x={-24} y={-12} width={48} height={24} cornerRadius={5} stroke={ink} strokeWidth={2}/><Line points={[-15,0,15,0]} stroke="#9be3ce" strokeWidth={2}/><Line points={[24,0,42,0]} stroke={ink} strokeWidth={2}/><Text text={label} x={-42} y={25} width={84} align="center" fontSize={10} fill="#b9c8bb"/></>
  if (part.type === 'relay') return <><Rect x={-22} y={-22} width={44} height={44} cornerRadius={5} stroke={ink} strokeWidth={2}/><Line points={[-15,0,-8,-10,0,10,8,-10,15,0]} stroke="#9be3ce" strokeWidth={2}/><Line points={[-42,-20,-22,-20]} stroke={ink} strokeWidth={2}/><Line points={[-42,20,-22,20]} stroke={ink} strokeWidth={2}/><Line points={[22,0,42,0]} stroke={ink} strokeWidth={2}/><Line points={[22,-20,42,-20]} stroke={ink} strokeWidth={2}/><Line points={[22,20,42,20]} stroke={ink} strokeWidth={2}/><Text text={label} x={-45} y={31} width={90} align="center" fontSize={10} fill="#b9c8bb"/></>
  if (part.type === 'regulator') return <><Rect x={-35} y={-25} width={70} height={50} cornerRadius={5} fill="#263c3b" stroke="#9be3ce" strokeWidth={2}/><Text text="7805" x={-30} y={-7} width={60} align="center" fontSize={13} fill="#eff7f2" fontStyle="bold"/><Text text={label} x={-48} y={31} width={96} align="center" fontSize={10} fill="#b9c8bb"/></>
  if (part.type === 'motor') return <><Circle radius={26} stroke={ink} strokeWidth={2} fill="rgba(155,227,206,.08)"/><Text text="M" x={-15} y={-12} width={30} align="center" fontSize={22} fill="#9be3ce" fontStyle="bold"/><Line points={[-42,0,-26,0]} stroke={ink} strokeWidth={2}/><Line points={[26,0,42,0]} stroke={ink} strokeWidth={2}/><Text text={label} x={-45} y={34} width={90} align="center" fontSize={10} fill="#b9c8bb"/></>
  if (part.type === 'servo') return <><Rect x={-34} y={-22} width={68} height={44} cornerRadius={7} fill="#283c46" stroke="#9be3ce" strokeWidth={2}/><Circle radius={10} fill="#111c22" stroke="#dce8dd" strokeWidth={2}/><Line points={[0,-10,0,-35]} stroke="#dce8dd" strokeWidth={3}/><Text text="SERVO" x={-30} y={7} width={60} align="center" fontSize={9} fill="#eaf3ef"/><Text text={label} x={-45} y={32} width={90} align="center" fontSize={10} fill="#b9c8bb"/></>
  if (part.type === 'buzzer' || part.type === 'speaker' || part.type === 'lamp') return <><Circle radius={part.type==='lamp'?24:20} stroke={ink} strokeWidth={2}/>{part.type==='lamp'?<><Line points={[-13,-13,13,13]} stroke="#f3ce76" strokeWidth={2}/><Line points={[13,-13,-13,13]} stroke="#f3ce76" strokeWidth={2}/></>:<><Line points={[-10,-10,8,-18,8,18,-10,10]} closed stroke="#9be3ce" strokeWidth={2}/><Line points={[14,-13,22,-20]} stroke="#9be3ce" strokeWidth={2}/><Line points={[14,13,22,20]} stroke="#9be3ce" strokeWidth={2}/></>}<Text text={label} x={-45} y={30} width={90} align="center" fontSize={10} fill="#b9c8bb"/></>
  if (part.type === 'arduino' || part.type === 'esp32') {
    if (part.type === 'esp32') return <><Rect x={-63} y={-145} width={126} height={290} cornerRadius={12} fill="#1b3442" stroke="#79b8cf" strokeWidth={2}/><Rect x={-23} y={-139} width={46} height={15} cornerRadius={3} fill="#8aa5aa"/><Rect x={-37} y={-89} width={74} height={72} cornerRadius={5} fill="#24343b" stroke="#91aeb3" strokeWidth={1.5}/><Text text="ESP32" x={-32} y={-65} width={64} align="center" fontSize={13} fontStyle="bold" fill="#eff7f5"/><Text text="WROOM-32" x={-32} y={-45} width={64} align="center" fontSize={8} fill="#b6c9c9"/><Rect x={-20} y={112} width={40} height={27} cornerRadius={4} fill="#9baeb2" stroke="#d5e2e0" strokeWidth={1}/><Text text="DEVKIT V1" x={-48} y={88} width={96} align="center" fontSize={9} fontStyle="bold" fill="#d5e7e5"/><Line points={[-45,-105,-28,-119,28,-119,45,-105]} stroke="#9bc6d0" strokeWidth={2}/></>
    return <><Rect x={-70} y={-40} width={140} height={80} cornerRadius={9} fill="#214b45" stroke="#5ba99a" strokeWidth={1.5}/><Rect x={-22} y={-23} width={44} height={46} cornerRadius={5} fill="#17231f" stroke="#78917f"/><Text text="ARDUINO UNO" x={-64} y={-32} width={128} align="center" fontSize={11} fontStyle="bold" fill="#f1f5ee"/><Text text={label} x={-62} y={24} width={124} align="center" fontSize={9} fill="#c5d4c7"/></>
  }
  if (['sensor','ultrasonic','pir','ir-sensor','soil'].includes(part.type)) {
    const name = part.type === 'ultrasonic' ? 'HC-SR04' : part.type === 'pir' ? 'PIR' : part.type === 'ir-sensor' ? 'IR' : part.type === 'soil' ? 'SOIL' : 'DHT11'
    return <><Rect x={-48} y={-31} width={96} height={62} cornerRadius={8} fill="#243a36" stroke="#77b9a5" strokeWidth={1.5}/>{part.type==='ultrasonic'?<><Circle x={-20} radius={14} fill="#182520" stroke="#a3cdbd" strokeWidth={2}/><Circle x={20} radius={14} fill="#182520" stroke="#a3cdbd" strokeWidth={2}/></>:<Circle radius={17} fill="#182520" stroke="#a3cdbd" strokeWidth={2}/>}<Text text={name} x={-42} y={-26} width={84} align="center" fontSize={9} fill="#f0f5ef"/><Text text={label} x={-54} y={37} width={108} align="center" fontSize={9} fill="#b9c8bb"/></>
  }
  return <><Line points={[-18,0,18,0]} stroke={ink} strokeWidth={2}/><Line points={[-12,-10,12,-10]} stroke={ink} strokeWidth={2}/><Line points={[-6,-20,6,-20]} stroke={ink} strokeWidth={2}/><Text text="GND" x={-25} y={8} width={50} align="center" fontSize={9} fill="#b9c8bb"/></>
}

const SIMULATABLE_TYPES = new Set(['resistor','led','capacitor','battery','switch','transistor','ground'])
function readEngineeringValue(raw, kind){
  const text=String(raw||'').trim().replace(/,/g,'.')
  const match=text.match(/[+-]?(?:\d+\.?\d*|\.\d+)/)
  if(!match)return null
  let value=Number(match[0])
  const suffix=text.slice((match.index||0)+match[0].length).trim().toLowerCase()
  if(kind==='resistance'){
    if(/meg|mω|mohm/.test(suffix))value*=1e6
    else if(/k|كيلو/.test(suffix))value*=1e3
  }else if(kind==='capacitance'){
    if(/p/.test(suffix))value*=1e-12
    else if(/n/.test(suffix))value*=1e-9
    else if(/[µμu]/.test(suffix))value*=1e-6
    else if(/m/.test(suffix))value*=1e-3
    else if(/f/.test(suffix))value*=1
    else value*=1e-6
  }
  return Number.isFinite(value)&&value>0?value:null
}
function simPoint(x,y){
  return {x:Math.max(32,Math.round((x+160)/16)*16),y:Math.max(32,Math.round((y+96)/16)*16)}
}
function getSimulationPinPosition(part,pinId){
  if(part.type==='transistor'){
    const center=simPoint(part.x+38,part.y)
    if(pinId==='B')return simPoint(part.x-38,part.y+24)
    if(pinId==='C')return {x:center.x,y:center.y-16}
    if(pinId==='E')return {x:center.x,y:center.y+16}
  }
  const p=getPinPosition(part,pinId)
  return simPoint(p.x,p.y)
}
function buildCircuitJSText(parts,wires){
  const unsupported=parts.filter(p=>!SIMULATABLE_TYPES.has(p.type))
  if(unsupported.length)return {error:'المكونات التالية لم تدخل مرحلة المحاكاة بعد: '+unsupported.map(p=>p.label).join('، ')+'. احذفها من التجربة مؤقتاً؛ دعم Arduino وESP32 والحساسات قادم في مرحلة منفصلة.'}
  if(!parts.length)return {error:'أضف مكونات إلى الرسم أولاً.'}
  const lines=['$ 1 0.000005 10.20027730826997 50 5 50 5e-11']
  const point=(p,id)=>getSimulationPinPosition(p,id)
  const fmt=n=>Number(n.toPrecision(8)).toString()
  for(const p of parts){
    const pin=id=>point(p,id)
    if(p.type==='resistor'){
      const a=pin('a'),b=pin('b'),v=readEngineeringValue(p.value,'resistance')
      if(!v)return {error:'قيمة المقاومة غير مفهومة في '+p.label+'. اكتب مثلاً 220 Ω أو 1 kΩ.'}
      lines.push('r '+a.x+' '+a.y+' '+b.x+' '+b.y+' 0 '+fmt(v))
    }else if(p.type==='capacitor'){
      const a=pin('a'),b=pin('b'),v=readEngineeringValue(p.value,'capacitance')
      if(!v)return {error:'قيمة المكثف غير مفهومة في '+p.label+'. اكتب مثلاً 100 µF أو 10 nF.'}
      lines.push('c '+a.x+' '+a.y+' '+b.x+' '+b.y+' 0 '+fmt(v)+' 0')
    }else if(p.type==='led'){
      const a=pin('a'),b=pin('k')
      lines.push('162 '+a.x+' '+a.y+' '+b.x+' '+b.y+' 0 1 0 0')
    }else if(p.type==='battery'){
      const negative=pin('minus'),positive=pin('plus')
      const voltage=readEngineeringValue(p.value,'voltage')
      if(!voltage)return {error:'قيمة مصدر الجهد غير مفهومة في '+p.label+'. اكتب مثلاً 5V أو 9V.'}
      lines.push('v '+negative.x+' '+negative.y+' '+positive.x+' '+positive.y+' 0 0 40 '+fmt(voltage)+' 0 0 0.5')
    }else if(p.type==='switch'){
      const a=pin('a'),b=pin('b')
      lines.push('s '+a.x+' '+a.y+' '+b.x+' '+b.y+' 0 1 0')
    }else if(p.type==='transistor'){
      const b=pin('B'),c=pin('C')
      lines.push('t '+b.x+' '+b.y+' '+c.x+' '+(c.y+16)+' 0 1 0 0 100')
    }else if(p.type==='ground'){
      const g=pin('GND')
      lines.push('g '+g.x+' '+g.y+' '+g.x+' '+(g.y+32)+' 0 0')
    }
  }
  for(const wire of wires){
    const a=parts.find(p=>p.id===wire.from.partId),b=parts.find(p=>p.id===wire.to.partId)
    if(!a||!b)continue
    const p1=point(a,wire.from.pinId),p2=point(b,wire.to.pinId)
    if(p1.x!==p2.x||p1.y!==p2.y)lines.push('w '+p1.x+' '+p1.y+' '+p2.x+' '+p2.y+' 0')
  }
  if(!parts.some(p=>p.type==='battery'))return {error:'أضف بطارية أو مصدر جهد إلى الدائرة قبل تشغيل المحاكاة.'}
  if(!parts.some(p=>p.type==='ground'))return {error:'أضف عنصر الأرضي GND ووَصّله بالدائرة قبل تشغيل المحاكاة.'}
  return {text:lines.join('\n')}
}

function PartNode({part,selected,onSelect,onOpenProperties,onDragEnd,onPinClick,onRotate}){
  const board = part.type === 'esp32' || part.type === 'arduino'
  const width = board ? 260 : 108
  const height = board ? 320 : 72
  return <Group x={part.x} y={part.y} rotation={part.rotation||0} draggable onClick={onSelect} onTap={onSelect} onDblClick={e=>{e.cancelBubble=true;onOpenProperties()}} onDblTap={e=>{e.cancelBubble=true;onOpenProperties()}} onDragEnd={e=>onDragEnd(part.id,e.target.x(),e.target.y())}>
    <Rect x={-width/2} y={-height/2} width={width} height={height} cornerRadius={board?13:8} fill={selected?'rgba(155,227,206,.055)':'rgba(0,0,0,0)'} stroke={selected?'#9be3ce':'rgba(0,0,0,0)'} strokeWidth={1.2} dash={selected?[4,3]:[]}/>
    <Glyph part={part}/>
    {board && part.type === 'esp32' && part.pins.map(pin=><Text key={'label-'+pin.id} text={pin.id} x={pin.side==='left'?-126:82} y={pin.y-4} width={44} align={pin.side==='left'?'right':'left'} fontSize={7.5} fill="#dce8dd" listening={false}/>)}
    {part.pins.map(pin=><Circle key={pin.id} x={pin.x} y={pin.y} radius={board?4:4.5} fill={selected?'#9be3ce':'#d7e5d8'} stroke="#142018" strokeWidth={1.5} onClick={e=>{e.cancelBubble=true;onPinClick(part.id,pin.id)}} onTap={e=>{e.cancelBubble=true;onPinClick(part.id,pin.id)}}/>)}
    <Text text={part.label} x={-width/2+5} y={height/2-12} width={width-10} align="center" fontSize={board?9:10} fill="#f0f4ee" listening={false}/>
  </Group>
}
export default function ElectronicsCircuitStudio({user,onNotice}){
  const stageRef=useRef(null), boardRef=useRef(null)
  const [size,setSize]=useState({width:900,height:560}),[parts,setParts]=useState([]),[wires,setWires]=useState([]),[selectedId,setSelectedId]=useState(''),[pendingPin,setPendingPin]=useState(null),[message,setMessage]=useState(''),[workspaceMode,setWorkspaceMode]=useState('designer'),[simulatorUrl,setSimulatorUrl]=useState(''),[simulationError,setSimulationError]=useState(''),[zoom,setZoom]=useState(1),[propertiesOpen,setPropertiesOpen]=useState(false),[wokwiBoard,setWokwiBoard]=useState('esp32'),[wokwiProject,setWokwiProject]=useState(null),[sketch,setSketch]=useState(()=>getArduinoTemplate('esp32'))
  const selectedPart=parts.find(p=>p.id===selectedId)
  const gridX=useMemo(()=>Array.from({length:Math.ceil(size.width/24)+1},(_,i)=>i*24),[size.width])
  const gridY=useMemo(()=>Array.from({length:Math.ceil(size.height/24)+1},(_,i)=>i*24),[size.height])
  useEffect(()=>{const resize=()=>{if(boardRef.current)setSize({width:Math.max(320,boardRef.current.clientWidth),height:Math.max(420,Math.min(660,window.innerHeight-260))})};resize();window.addEventListener('resize',resize);return()=>window.removeEventListener('resize',resize)},[])
  useEffect(()=>{try{const saved=JSON.parse(localStorage.getItem('vestra-circuit-'+(user?.uid||'guest'))||'null');if(saved?.parts&&saved?.wires){setParts(saved.parts);setWires(saved.wires)}if(typeof saved?.sketch==='string')setSketch(saved.sketch);else if(saved?.parts?.some(part=>part.type==='arduino'))setSketch(getArduinoTemplate('arduino'))}catch{}},[user?.uid])
  useEffect(()=>{const key=e=>{if((e.key==='Delete'||e.key==='Backspace')&&selectedId&&!['INPUT','TEXTAREA'].includes(document.activeElement?.tagName)){removePart(selectedId)}if(e.key==='Escape')setPendingPin(null)};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)},[selectedId])
  const addPart=template=>{const item={...template,id:makeId(),x:size.width/2+(Math.random()*50-25),y:size.height/2+(Math.random()*50-25),rotation:0,pins:template.pins.map(p=>({...p}))};setParts(old=>[...old,item]);setSelectedId(item.id);setPendingPin(null)}
  const connectPin=(partId,pinId)=>{const next={partId,pinId};if(!pendingPin){setPendingPin(next);setSelectedId(partId);return}if(pendingPin.partId===partId&&pendingPin.pinId===pinId){setPendingPin(null);return}if(pendingPin.partId===partId){setPendingPin(next);return}setWires(old=>[...old,{id:makeId(),from:pendingPin,to:next}]);setPendingPin(null)}
  function removePart(id){setParts(old=>old.filter(p=>p.id!==id));setWires(old=>old.filter(w=>w.from.partId!==id&&w.to.partId!==id));setSelectedId('')}
  const startSimulation=()=>{
    const hasController=parts.some(part=>part.type==='esp32'||part.type==='arduino')
    if(hasController){
      const result=buildWokwiProject(parts,wires,wokwiBoard)
      setWokwiProject({...result,sketch})
      setWokwiBoard(result.boardType==='arduino'?'arduino-uno':'esp32')
      setSimulationError(result.error||'')
      setWorkspaceMode('wokwi')
      return
    }
    const result=buildCircuitJSText(parts,wires)
    if(result.error){setSimulationError(result.error);setWorkspaceMode('simulator');return}
    const url='https://www.falstad.com/circuit/circuitjs.html?cct='+encodeURIComponent(result.text)
    if(url.length>7000){setSimulationError('الدائرة كبيرة جداً لنقلها عبر رابط المحاكي. سنضيف لاحقاً قناة نقل مباشرة للمخططات الكبيرة.');setWorkspaceMode('simulator');return}
    setSimulationError('')
    setSimulatorUrl(url)
    setWorkspaceMode('simulator')
  }
  const save=()=>{try{localStorage.setItem('vestra-circuit-'+(user?.uid||'guest'),JSON.stringify({version:2,title:'مشروع دائرة إلكترونية',parts,wires,sketch,boardType:parts.some(part=>part.type==='arduino')?'arduino':'esp32',updatedAt:new Date().toISOString()}));setMessage('تم الحفظ على هذا الجهاز');onNotice?.('تم حفظ الدائرة على هذا الجهاز.')}catch{setMessage('تعذر الحفظ؛ مساحة التخزين قد تكون ممتلئة')}}
  const exportPng=()=>{if(!stageRef.current)return;const a=document.createElement('a');a.download='vestra-circuit.png';a.href=stageRef.current.toDataURL({pixelRatio:2});a.click()}
  const exportJson=()=>{const url=URL.createObjectURL(new Blob([JSON.stringify({version:2,parts,wires,sketch},null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='vestra-circuit.json';a.click();URL.revokeObjectURL(url)}
  const rotate=()=>setParts(old=>old.map(p=>p.id===selectedId?{...p,rotation:((p.rotation||0)+90)%360}:p))
  const duplicate=()=>{if(!selectedPart)return;const copy={...selectedPart,id:makeId(),x:selectedPart.x+36,y:selectedPart.y+36,pins:selectedPart.pins.map(pin=>({...pin}))};setParts(old=>[...old,copy]);setSelectedId(copy.id);setPendingPin(null)}
  const removeWire=id=>setWires(old=>old.filter(w=>w.id!==id))
  const update=(key,value)=>setParts(old=>old.map(p=>p.id===selectedId?{...p,[key]:value}:p))
  return <section className="circuit-studio" dir="rtl">
    <header className="circuit-heading"><div><div className="circuit-kicker">TECHNOLOGY STUDIO / KONVA.JS</div><h1>استوديو الدوائر الإلكترونية</h1><p>صمّم مخططك بالسحب والإفلات، ثم اربط أطراف المكونات معاً.</p></div><div className="circuit-actions"><button onClick={save}><Save size={15}/> حفظ</button><button onClick={exportPng}><Download size={15}/> تصدير PNG</button><button onClick={exportJson}>تصدير JSON</button><button className="circuit-run-btn" onClick={startSimulation}><Play size={15}/> {parts.some(part=>part.type==='esp32'||part.type==='arduino')?'تجهيز تجربة المتحكم':'تشغيل التجربة'}</button></div></header>
    <nav className="circuit-mode-tabs" aria-label="وضع العمل"><button className={workspaceMode==='designer'?'active':''} onClick={()=>setWorkspaceMode('designer')}>محرر VESTRA</button><button className={workspaceMode==='wokwi'?'active':''} onClick={()=>setWorkspaceMode('wokwi')}>محرر Wokwi <span>ESP32 / Arduino</span></button><button className={workspaceMode==='simulator'?'active':''} onClick={()=>setWorkspaceMode('simulator')}>CircuitJS <span>محاكاة الدوائر</span></button></nav>
    {workspaceMode === 'wokwi' ? <section className="circuit-wokwi-panel">
      <div className="circuit-wokwi-toolbar"><div><strong>تجهيز مشروع المتحكم</strong><p>تم تحويل مخطط VESTRA. الكود محفوظ مع المشروع ويمكن تعديله هنا؛ تشغيل Wokwi الفعلي سيُفعّل بعد ربط خدمة المحاكاة الخلفية.</p></div><span className="circuit-wokwi-board-label">{wokwiProject?.boardType==='arduino'?'Arduino Uno':'ESP32 DevKit V1'}</span></div>
      <ArduinoCodeEditor compact value={sketch} onChange={setSketch} boardType={wokwiProject?.boardType==='arduino'?'arduino':'esp32'}/>
      {wokwiProject?.error ? <div className="circuit-simulation-error"><AlertTriangle size={18}/><span>{wokwiProject.error}</span></div> : wokwiProject ? <>
        <div className="circuit-wokwi-stats"><span>اللوحة <b>{wokwiProject.boardType==='arduino'?'Arduino Uno':'ESP32'}</b></span><span>مكونات محوّلة <b>{wokwiProject.supportedCount}</b></span><span>توصيلات محوّلة <b>{wokwiProject.connectionCount}</b></span><span>توصيلات متخطاة <b>{wokwiProject.skippedConnectionCount||0}</b></span></div>
        {wokwiProject.canExport ? <div className="circuit-wokwi-note"><strong>اكتمل فحص التحويل.</strong> المخطط جاهز للمرحلة التالية، لكن لم يتم تشغيل Wokwi بعد لعدم وجود خدمة محاكاة خلفية متصلة.</div> : <div className="circuit-simulation-error"><AlertTriangle size={18}/><span>لا يمكن اعتماد هذا المخطط للمحاكاة قبل معالجة مشكلات التوافق التالية.</span></div>}
        {wokwiProject.errors?.length>0&&<div className="circuit-wokwi-diagnostics"><strong>مشكلات يجب إصلاحها</strong><ul>{wokwiProject.errors.map((item,index)=><li key={'err-'+index}>{item}</li>)}</ul></div>}
        {wokwiProject.warnings?.length>0&&<div className="circuit-wokwi-diagnostics is-warning"><strong>ملاحظات التحويل</strong><ul>{wokwiProject.warnings.map((item,index)=><li key={'warn-'+index}>{item}</li>)}</ul></div>}
        <details className="circuit-wokwi-json"><summary>معاينة diagram.json الناتج</summary><pre>{wokwiProject.diagramText}</pre></details>
      </> : <div className="circuit-simulation-empty">أضف لوحة ESP32 أو Arduino إلى المخطط ثم اضغط تشغيل التجربة لفحص التحويل.</div>}
      <details className="circuit-wokwi-original"><summary>فتح محرر Wokwi الأصلي (اختياري – لا يستقبل مخطط VESTRA تلقائيًا)</summary><div className="circuit-wokwi-board-picker"><button type="button" className={wokwiBoard==='esp32'?'active':''} onClick={()=>setWokwiBoard('esp32')}>ESP32</button><button type="button" className={wokwiBoard==='arduino-uno'?'active':''} onClick={()=>setWokwiBoard('arduino-uno')}>Arduino Uno</button></div><div className="circuit-wokwi-frame"><iframe key={wokwiBoard} title={'محرر Wokwi - '+wokwiBoard} src={'https://wokwi.com/projects/new/'+wokwiBoard} loading="lazy" allow="fullscreen; clipboard-read; clipboard-write" referrerPolicy="strict-origin-when-cross-origin" /></div></details>
      <button className="circuit-back-btn" onClick={()=>setWorkspaceMode('designer')}><Pencil size={14}/> العودة إلى محرر VESTRA</button>
    </section> : workspaceMode === 'designer' ? <div className="circuit-workbench">
      <aside className="circuit-palette"><div className="circuit-panel-title"><CircuitBoard size={17}/> مكتبة المكونات <small className="circuit-parts-count">{PARTS.length} عنصر</small></div><div className="circuit-parts-groups">{PART_GROUPS.map(group=><section className="circuit-parts-group" key={group.id}><div className="circuit-group-heading"><strong>{group.label}</strong><small>{group.hint}</small></div><div className="circuit-parts-list">{PARTS.filter(p=>p.category===group.id).map(p=><button key={p.type} onClick={()=>addPart(p)}><span className="circuit-part-icon"><Cpu size={16}/></span><span><strong>{p.label}</strong><small>{p.en}</small></span><b>+</b></button>)}</div></section>)}</div><div className="circuit-hint"><Cable size={16}/><span>اضغط على طرف مكوّن ثم طرف آخر للتوصيل. أطراف ESP32 موضّح عليها اسم كل GPIO.</span></div></aside>
      <div className="circuit-canvas-wrap" ref={boardRef}><div className="circuit-canvas-toolbar"><span><MousePointer2 size={14}/> مساحة التصميم</span><div className="circuit-canvas-tools"><span>{parts.length} مكونات · {wires.length} توصيلات</span><button type="button" title="تصغير" onClick={()=>setZoom(v=>Math.max(.5,+(v-.1).toFixed(2)))}><ZoomOut size={14}/></button><b>{Math.round(zoom*100)}%</b><button type="button" title="تكبير" onClick={()=>setZoom(v=>Math.min(1.8,+(v+.1).toFixed(2)))}><ZoomIn size={14}/></button><button type="button" title="إعادة ضبط التكبير" onClick={()=>setZoom(1)}>ملاءمة</button></div></div>
        <Stage ref={stageRef} width={size.width} height={size.height} scaleX={zoom} scaleY={zoom} onMouseDown={e=>{if(e.target===e.target.getStage()){setSelectedId('');setPendingPin(null)}}} onTouchStart={e=>{if(e.target===e.target.getStage()){setSelectedId('');setPendingPin(null)}}}>
          <Layer><Rect width={size.width} height={size.height} fill="#111914"/>
            {gridX.map(x=><Line key={'gx'+x} points={[x,0,x,size.height]} stroke="#27332b" strokeWidth={1} listening={false}/>)}
            {gridY.map(y=><Line key={'gy'+y} points={[0,y,size.width,y]} stroke="#27332b" strokeWidth={1} listening={false}/>)}
            {wires.map(w=>{const a=parts.find(p=>p.id===w.from.partId),b=parts.find(p=>p.id===w.to.partId);if(!a||!b)return null;const p1=getPinPosition(a,w.from.pinId),p2=getPinPosition(b,w.to.pinId);return <Line key={w.id} points={[p1.x,p1.y,(p1.x+p2.x)/2,p1.y,(p1.x+p2.x)/2,p2.y,p2.x,p2.y]} stroke="#8fb7a0" strokeWidth={2} lineCap="round" lineJoin="round" hitStrokeWidth={14} onClick={()=>removeWire(w.id)} onTap={()=>removeWire(w.id)} onMouseEnter={e=>{e.target.getStage().container().style.cursor='pointer'}} onMouseLeave={e=>{e.target.getStage().container().style.cursor='default'}}/>})}
            {parts.map(p=><PartNode key={p.id} part={p} selected={selectedId===p.id} onSelect={()=>setSelectedId(p.id)} onOpenProperties={()=>{setSelectedId(p.id);setPropertiesOpen(true)}} onRotate={(id,angle)=>setParts(old=>old.map(item=>item.id===id?{...item,rotation:((angle%360)+360)%360}:item))} onDragEnd={(id,x,y)=>setParts(old=>old.map(item=>item.id===id?{...item,x,y}:item))} onPinClick={connectPin}/>)}
            {pendingPin&&(()=>{const p=parts.find(item=>item.id===pendingPin.partId);if(!p)return null;const point=getPinPosition(p,pendingPin.pinId);return <Circle x={point.x} y={point.y} radius={10} stroke="#c4f06a" strokeWidth={2}/>})()}
          </Layer>
        </Stage>
        {pendingPin&&<div className="circuit-connect-hint">اختَر طرف المكوّن التالي لإكمال التوصيل · Esc للإلغاء</div>}
      </div>
      <aside className="circuit-properties"><div className="circuit-panel-title"><Zap size={17}/> خصائص العنصر</div>
        {selectedPart?<><div className="circuit-selected-type"><span>{selectedPart.en}</span><small>{selectedPart.type.toUpperCase()}</small></div><label>اسم العنصر<input value={selectedPart.label} onChange={e=>update('label',e.target.value)}/></label><label>القيمة / النوع<input value={selectedPart.value} onChange={e=>update('value',e.target.value)}/></label><div className="circuit-property-row"><span>الدوران</span><strong>{selectedPart.rotation||0}°</strong></div><button className="circuit-property-btn" onClick={rotate}><RotateCw size={15}/> تدوير 90°</button><button className="circuit-property-btn" onClick={duplicate}><Copy size={15}/> نسخ العنصر</button><button className="circuit-property-btn danger" onClick={()=>removePart(selectedId)}><Trash2 size={15}/> حذف العنصر</button></>:<div className="circuit-empty-properties">اختَر مكوّناً من مساحة التصميم لعرض خصائصه وتعديلها.</div>}
        <div className="circuit-safety-note">مخطط الرسم لا يحسب الكهرباء وحده. زر تشغيل التجربة يوجّه لوحات Arduino وESP32 إلى محوّل Wokwi، والدوائر التقليدية المدعومة إلى CircuitJS.</div>{selectedPart?.type==='esp32'&&<div className="circuit-esp32-note"><strong>ملاحظات توصيل ESP32</strong><span>مستويات GPIO تعمل بجهد 3.3V فقط؛ لا توصل 5V مباشرة إلى أي GPIO.</span><span>VIN مخصص لتغذية اللوحة، و3V3 خرج منظم 3.3V. راجع وظيفة كل طرف قبل التوصيل.</span><small>{selectedPart.pins.length} طرفاً ظاهراً · ESP32-WROOM-32 · DevKit V1</small></div>}
      </aside>
      <aside className="circuit-code-column">
        <ArduinoCodeEditor value={sketch} onChange={setSketch} boardType={parts.some(part=>part.type==='arduino')?'arduino':'esp32'}/>
        {!parts.some(part=>part.type==='esp32'||part.type==='arduino')&&<div className="circuit-code-hint">أضف لوحة ESP32 أو Arduino من مكتبة المكونات لربط الكود بالمخطط وتحضير مشروع Wokwi.</div>}
      </aside>
    </div> : <section className="circuit-simulator-panel"><div className="circuit-simulator-intro"><div><strong>نتيجة تجربة الدائرة المرسومة</strong><p>تم تحويل المكونات والتوصيلات المدعومة من محرر VESTRA إلى CircuitJS. يمكنك تشغيل التجربة ومراقبة استجابة الدائرة.</p></div><button className="circuit-back-btn" onClick={()=>setWorkspaceMode("designer")}><Pencil size={14}/> العودة للرسم والتعديل</button></div>{simulationError?<div className="circuit-simulation-error"><AlertTriangle size={18}/><span>{simulationError}</span></div>:simulatorUrl?<div className="circuit-simulator-frame"><iframe title="محاكاة دائرة VESTRA" src={simulatorUrl} loading="eager" allow="fullscreen" referrerPolicy="strict-origin-when-cross-origin" /></div>:<div className="circuit-simulation-empty">ارسم الدائرة أولاً، ثم اضغط «تشغيل التجربة» لنقلها تلقائياً إلى المحاكي.</div>}<div className="circuit-simulator-note"><strong>نطاق الدعم الحالي:</strong> المقاومة والمكثف وLED والبطارية والمفتاح والترانزستور والأرضي. عناصر Arduino وESP32 وDHT11 لم تُربط بمحرك محاكاة المتحكمات بعد. تأكد من صحة التوصيلات وقيم المكونات قبل أي تجربة عملية.</div></section>}
    {propertiesOpen&&selectedPart&&<div className="circuit-properties-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setPropertiesOpen(false)}} onTouchStart={e=>{if(e.target===e.currentTarget)setPropertiesOpen(false)}}><section className="circuit-properties-dialog" role="dialog" aria-modal="true" aria-label="خصائص العنصر"><header><div><strong>خصائص العنصر</strong><small>{selectedPart.en} · {selectedPart.type.toUpperCase()}</small></div><button type="button" onClick={()=>setPropertiesOpen(false)} aria-label="إغلاق">×</button></header><label>اسم العنصر<input autoFocus value={selectedPart.label} onChange={e=>update('label',e.target.value)}/></label><label>القيمة / النوع<input value={selectedPart.value} onChange={e=>update('value',e.target.value)}/></label>{selectedPart.type==='esp32'&&<div className="circuit-esp32-note"><strong>تنبيه توصيل</strong><span>أطراف GPIO تعمل بجهد 3.3V فقط. لا توصل 5V مباشرة بها؛ GPIO34–GPIO39 مداخل فقط.</span><small>لوحة ESP32 DevKit V1 · 30-pin</small></div>}<div className="circuit-dialog-actions"><button type="button" onClick={rotate}><RotateCw size={15}/> تدوير 90°</button><button type="button" onClick={duplicate}><Copy size={15}/> نسخ</button><button type="button" className="danger" onClick={()=>{removePart(selectedId);setPropertiesOpen(false)}}><Trash2 size={15}/> حذف</button><button type="button" className="primary" onClick={()=>setPropertiesOpen(false)}>تم</button></div><p>يمكنك أيضاً تدوير العنصر بسحب المقبض الدائري الموجود فوقه في مساحة الرسم.</p></section></div>}\n    <div className="circuit-footer-note">VESTRA TECHNOLOGY STUDIO <span>•</span> {message||'أضف المكونات وحرّكها ووصل أطرافها ثم احفظ المخطط.'}</div>
  </section>
}
