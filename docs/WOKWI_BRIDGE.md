# VESTRA → Wokwi bridge

The Electronics Studio can export the current Konva schematic to Wokwi's documented `diagram.json` format.

## User flow

1. Draw the circuit in VESTRA and connect component pins.
2. Open the **Wokwi** tab.
3. Choose ESP32 or Arduino Uno if the schematic does not already contain a controller.
4. Select **Prepare diagram and open Wokwi**.
5. VESTRA builds the Wokwi diagram, copies its JSON when clipboard permission is available, and opens a new Wokwi project.
6. Paste the copied content into the project's `diagram.json` file. If clipboard access is unavailable, download `diagram.json` and copy its contents manually.
7. Use the optional `sketch.ino` starter file as a place to add the program logic.

## Current component mapping

Supported mappings include ESP32 DevKit V1, Arduino Uno, resistor, LED, RGB LED, potentiometer, push button, servo, buzzer, HC-SR04, PIR, DHT11-to-DHT22 compatible mapping, and GND.

Other VESTRA components remain in the original schematic but are listed as skipped in the Wokwi transfer report. Wires connected to unsupported components or unknown pins are skipped and counted.

## Important limitations

- Wokwi's documented diagram format is `diagram.json`; the converter uses that format.
- Wokwi does not currently document a public web API for creating a cloud project and uploading an arbitrary diagram from a third-party website. Therefore VESTRA cannot silently create/save a Wokwi cloud project on the user's behalf. The bridge performs a one-click export/copy and opens the matching new Wokwi project; pasting the generated JSON into `diagram.json` is the remaining import step.
- `sketch.ino` is a starter scaffold. VESTRA does not infer application behavior from wire topology.
- The online Wokwi editor runs the code associated with the Wokwi project; the exported diagram alone does not generate firmware or application logic.
- Component mappings are limited to the documented Wokwi part types. Unsupported components are never silently substituted.
- DHT11 is represented by Wokwi's DHT22 model because that is the compatible documented module available in the part catalog.
- Wokwi documents only basic analog simulation; resistors cannot be combined with some analog parts such as potentiometers or NTC sensors for full analog circuit behavior. The transfer report warns when a resistor and potentiometer are present.
- The ESP32 and Arduino boards are exported as Wokwi's documented board types; the original VESTRA artwork is not copied pixel-for-pixel.

## Implementation

- Converter: `src/lib/wokwiBridge.js`
- UI and transfer workflow: `src/components/ElectronicsCircuitStudio.jsx`
- Styles: `src/components/ElectronicsCircuitStudio.css`
