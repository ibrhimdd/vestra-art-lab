# VESTRA → Wokwi bridge

## Current implementation status

The VESTRA electronics editor now routes schematics containing an ESP32 or Arduino Uno through the Wokwi diagram converter. Traditional supported circuits without a microcontroller continue to use the existing CircuitJS flow.

The converter produces a Wokwi-compatible `diagram.json` preview and a starter sketch. It also reports unsupported components, multiple controller boards, unknown pins, and skipped connections. A schematic with conversion errors is not marked ready.

**Important:** This phase validates and prepares the schematic only. It does not run Wokwi simulation. The backend worker, firmware build pipeline, simulation job API, and VESTRA visual telemetry layer are still future implementation phases. The optional embedded Wokwi editor remains available as a separate reference workspace and does not receive the VESTRA schematic automatically.

## Student flow in this phase

1. Draw the schematic in VESTRA.
2. Add exactly one ESP32 DevKit V1 or Arduino Uno.
3. Connect the supported component pins.
4. Press **Prepare MCU experiment**.
5. VESTRA converts the schematic and displays the mapped part/connection counts, warnings, errors, and generated diagram JSON.
6. If the report contains errors, correct the circuit before proceeding.

## Currently mapped component types

- ESP32 DevKit V1
- Arduino Uno
- Resistor
- LED and RGB LED
- Potentiometer
- Push button
- Servo
- Buzzer
- HC-SR04 ultrasonic sensor
- PIR motion sensor
- DHT11 represented by the Wokwi DHT22 model
- Ground

Other VESTRA parts are retained in the original editor but are reported as unsupported by this converter. Their connections are not silently dropped: skipped/invalid connections prevent the generated project from being marked ready.

## Embedded Arduino code editor (implemented)

- Added `src/components/Electronics/ArduinoCodeEditor.jsx` with an embedded C++ editing surface, line numbers, ESP32/Arduino templates, and a template reset action.
- The editor is displayed beside the VESTRA circuit workspace on wide screens and below it on narrower screens; it is also available in the Wokwi preparation view.
- The sketch is saved with the existing local circuit project and included in the exported VESTRA JSON. Older saved circuit projects remain readable; when no sketch exists, the editor starts with the ESP32 starter template.
- This is the first lightweight editor surface, not yet a full language-server IDE: syntax highlighting, autocomplete, compile diagnostics, and firmware build are not included in this phase.

## Next implementation phases

1. Backend simulation worker and Wokwi CLI integration, including firmware build, secure token handling, job status, and serial output.
3. VESTRA visual simulation layer driven by verified telemetry; do not infer live component states from a static diagram.
4. ESP32 and Arduino Uno end-to-end simulation acceptance tests.

## Tests

Run converter tests with:

```bash
npm test
```

The test suite covers ESP32 LED wiring, Arduino Uno LED wiring, unsupported components, multiple controllers, and missing valid connections.

## Source files

- Converter: `src/lib/wokwiBridge.js`
- Editor integration: `src/components/ElectronicsCircuitStudio.jsx`
- Styles: `src/components/ElectronicsCircuitStudio.css`
- Tests: `tests/wokwiBridge.test.js`
