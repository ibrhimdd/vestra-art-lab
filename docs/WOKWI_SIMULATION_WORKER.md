# VESTRA Wokwi Simulation Worker — Implementation Contract

## Status

Design contract for the next implementation phase on `feature/wokwi-auto-bridge`.
This document does not claim that cloud simulation is already connected. The current
frontend still performs schematic conversion and validation only.

## Verified Wokwi integration model

The supported integration documented by Wokwi is the Wokwi CI CLI:

1. A project directory contains `diagram.json` and `wokwi.toml`.
2. Firmware must be compiled before simulation; Wokwi CLI does not compile Arduino
   sketches for the application.
3. The worker provides `WOKWI_CLI_TOKEN` only in its server-side environment.
4. The CLI runs the simulation in Wokwi's cloud service and can return serial output.
5. The CLI has a default simulation timeout of 30 seconds; the worker must set an
   explicit, bounded timeout and enforce a separate wall-clock job deadline.

References:
- https://docs.wokwi.com/wokwi-ci/cli-installation
- https://docs.wokwi.com/wokwi-ci/cli-usage
- https://docs.wokwi.com/wokwi-ci/getting-started
- https://docs.wokwi.com/vscode/project-config
- https://docs.wokwi.com/diagram-format

The CLI is a batch simulation interface, not a documented browser-embeddable live
simulator. Do not represent serial output as live pin telemetry. A true interactive
browser simulation requires a separately supported Wokwi product/API agreement or
another explicitly licensed runtime.

## Recommended deployment boundary

Keep the VESTRA frontend on Vercel. Run the simulation process in an isolated,
ephemeral container worker service that supports native binaries and bounded
process execution. Do not attempt to run a persistent simulator process inside a
normal Vercel request handler.

Suggested flow:

`VESTRA UI → Vercel API → authenticated job queue → isolated worker → compiler → Wokwi CLI → result store → VESTRA UI polling`

The queue and result store can initially use the project's existing backend if it
supports authenticated server-side writes and TTL cleanup. Do not introduce paid
file storage just for simulation artifacts; keep temporary firmware and logs inside
the worker filesystem and persist only small job metadata, bounded serial output,
and sanitized diagnostics.

## API contract

### POST /api/electronics/simulations

Authenticated request:

```json
{
  "board": "esp32-devkit-v1",
  "diagram": { "version": 1, "parts": [], "connections": [] },
  "sketch": "void setup() {}\nvoid loop() {}"
}
```

Server validation requirements:
- Require an authenticated VESTRA user and enforce per-user concurrency/rate limits.
- Accept only allowlisted board IDs: `esp32-devkit-v1` and `arduino-uno`.
- Validate the diagram schema, component allowlist, part count, connection count,
  pin identifiers, and maximum serialized payload size.
- Reject unsupported parts or incomplete conversion; never silently drop wires.
- Treat the sketch as untrusted source code. Never execute it in the API process.
- Generate a cryptographically random job ID; never accept a filesystem path,
  command, CLI argument, or environment variable from the browser.
- Do not return or log the Wokwi token.

Response:

```json
{ "jobId": "opaque-random-id", "status": "queued" }
```

### GET /api/electronics/simulations/:jobId

Authorize ownership on every request. Return only:
- `status`: queued | compiling | simulating | succeeded | failed | timed_out
- `stage`: a safe user-facing stage label
- `serialOutput`: bounded, sanitized serial text
- `diagnostics`: bounded compiler/diagram diagnostics
- `startedAt`, `finishedAt`: timestamps where available

Do not expose worker hostnames, local paths, raw environment, access tokens, or
unfiltered process output.

## Worker lifecycle

1. Claim a queued job using an atomic lease; reject duplicate claims.
2. Create a fresh temporary directory for this job only.
3. Re-validate the diagram and sketch at the worker boundary.
4. Write `diagram.json` and a generated `wokwi.toml`.
5. Compile with pinned toolchain versions:
   - Arduino Uno: Arduino CLI + pinned AVR core; produce the HEX/ELF files required
     by the selected Wokwi configuration.
   - ESP32 DevKit V1: Arduino CLI + pinned Espressif ESP32 core; produce BIN/ELF.
6. Run `wokwi-cli lint` before simulation.
7. Run Wokwi CLI with an explicit simulation timeout and capture serial output to a
   file. Enforce a stricter worker wall-clock timeout as well.
8. Store only bounded output and sanitized diagnostics; mark the job terminal.
9. Delete the temporary directory and release the lease in a finally/cleanup path.

Use pinned CLI and compiler versions, a non-root container, read-only base image,
restricted network egress where feasible, CPU/memory/process limits, and no shared
workspace between jobs. Do not permit arbitrary shell commands, custom build
scripts, custom libraries, or uploaded binaries in the first release.

## UI behavior

- Keep the existing VESTRA schematic editor and CircuitJS route unchanged.
- MCU projects continue to use the Wokwi preparation flow.
- Add a real `Run simulation` action only when the backend worker and token are
  configured and health-checked.
- Show queued/compiling/simulating/terminal states and serial output as serial output.
- Poll with backoff and stop polling on terminal states or when the view is closed.
- Do not animate LEDs, motors, sensors, or board pins from guessed values. A visual
  state indicator may be added only when driven by actual supported simulation
  telemetry or explicit Wokwi automation results.
- If the worker is not configured, retain the current diagram preview and explain
  that simulation service setup is required; never show a fake success state.

## Operational and licensing gates

- A Wokwi CI token is required and must be configured as a server-side secret.
- Confirm the account plan, rolling 30-day simulation quota, session wall-clock
  limits, and commercial/educational usage terms before enabling student-wide use.
- The documented CLI returns serial output; it does not establish a supported
  browser WebSocket protocol or arbitrary live sensor-control API.
- Do not expose a shared token to students or put it in Vite-prefixed/client
  environment variables.
- Add per-user quotas, concurrency caps, request size limits, audit events, and
  abuse monitoring before public launch.

## Acceptance tests before enabling the Run button

- Arduino Uno: compile, lint, simulate, and verify a known serial marker.
- ESP32 DevKit V1: compile, lint, simulate, and verify a known serial marker.
- Negative cases: unsupported part, invalid pin, malformed diagram, oversized
  sketch, compile error, CLI authorization failure, timeout, worker crash, and
  cross-user job access.
- Verify cleanup after both success and failure.
- Verify the current non-MCU CircuitJS workflow, editor save/load, PNG export,
  JSON export, and legacy project loading remain unchanged.
