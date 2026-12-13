import { Code2, RotateCcw, Cpu } from 'lucide-react'

const TEMPLATES = {
  esp32: `// VESTRA ART LAB · ESP32 DevKit V1
// اختر رقم GPIO المستخدم في دائرتك.
const int LED_PIN = 2;

void setup() {
  Serial.begin(115200);
  pinMode(LED_PIN, OUTPUT);
  Serial.println("VESTRA ESP32 ready");
}

void loop() {
  digitalWrite(LED_PIN, HIGH);
  Serial.println("LED: ON");
  delay(1000);

  digitalWrite(LED_PIN, LOW);
  Serial.println("LED: OFF");
  delay(1000);
}
`,
  arduino: `// VESTRA ART LAB · Arduino Uno
// اختر رقم المنفذ الرقمي المستخدم في دائرتك.
const int LED_PIN = 2;

void setup() {
  Serial.begin(9600);
  pinMode(LED_PIN, OUTPUT);
  Serial.println("VESTRA Arduino ready");
}

void loop() {
  digitalWrite(LED_PIN, HIGH);
  Serial.println("LED: ON");
  delay(1000);

  digitalWrite(LED_PIN, LOW);
  Serial.println("LED: OFF");
  delay(1000);
}
`,
}

export const getArduinoTemplate = boardType => TEMPLATES[boardType === 'arduino' ? 'arduino' : 'esp32']

export default function ArduinoCodeEditor({ value, onChange, boardType = 'esp32', onBoardChange, compact = false }) {
  const boardLabel = boardType === 'arduino' ? 'Arduino Uno · C++' : 'ESP32 DevKit V1 · C++'
  return (
    <section className={`vestra-code-editor ${compact ? 'is-compact' : ''}`} dir="ltr">
      <header className="vestra-code-editor-header">
        <div className="vestra-code-editor-title">
          <span className="vestra-code-editor-icon"><Code2 size={16}/></span>
          <span><strong>Arduino Code</strong><small>{boardLabel}</small></span>
        </div>
        {onBoardChange && <div className="vestra-code-board-switch" aria-label="نوع اللوحة">
          <button type="button" className={boardType === 'esp32' ? 'active' : ''} onClick={() => onBoardChange('esp32')}><Cpu size={12}/> ESP32</button>
          <button type="button" className={boardType === 'arduino' ? 'active' : ''} onClick={() => onBoardChange('arduino')}><Cpu size={12}/> Uno</button>
        </div>}
      </header>
      <div className="vestra-code-editor-body">
        <div className="vestra-code-gutter" aria-hidden="true">{String(value || '').split('\n').map((_, index) => <span key={index}>{index + 1}</span>)}</div>
        <textarea
          aria-label="Arduino C++ code"
          spellCheck="false"
          autoCapitalize="off"
          autoCorrect="off"
          value={value}
          onChange={event => onChange(event.target.value)}
          placeholder="// اكتب كود Arduino C++ هنا..."
        />
      </div>
      <footer className="vestra-code-editor-footer">
        <span><i/> C++ · {String(value || '').split('\n').length} lines</span>
        <button type="button" onClick={() => onChange(getArduinoTemplate(boardType))}><RotateCcw size={12}/> استعادة القالب</button>
      </footer>
    </section>
  )
}
