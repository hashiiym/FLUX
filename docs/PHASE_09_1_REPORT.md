# FLUX — Phase 9.1 Report (Professional UX & Firmware Studio Stabilization)

**Date:** 24 December 2026  
**Branch:** `feat/phase-9.1-ux-firmware-studio` (branched from `feat/phase-09-platform-studio` `5e0cd64`; unmerged pending owner review)  
**Budget Spent:** ₹0 / $0

---

## 1. COM Port Detection Root Cause Analysis & Fixes (`tools/flux-companion/`)

### Root Causes Identified on This Windows Host
1. **Bluetooth Serial Ports Outranked USB-UART Bridges & Lexicographical Sort Order:**  
   Live `arduino-cli board list --json` showed 8 virtual `Standard Serial over Bluetooth link` ports (`COM5`, `COM8`, `COM9`, `COM11`–`COM15`) alongside the physical ESP32 adapter **`Silicon Labs CP210x USB to UART Bridge (COM6)`** (`VID 0x10C4`, `PID 0xEA60`), which `arduino-cli` reports with `matching_boards` omitted. Phase 9 used `localeCompare()` (`COM11` sorted before `COM6`), causing the UI to auto-select a Bluetooth port (`COM11`) instead of `COM6`.
2. **Synchronous Event-Loop Blocking & Polling Starvation (`spawnSync ... ETIMEDOUT`):**  
   Live timing on this host measured `arduino-cli.exe board list --format json` taking **`7975ms`** (~8.0s) across Windows Bluetooth COM ports and hitting `execFileSync`'s `8000ms` timeout (`ETIMEDOUT`), plus `1189ms` PowerShell `Win32_PnPEntity` (~9.16s synchronous block per request). Meanwhile, the browser polled `/api/ports` every `8000ms`, queueing overlapping pending `/api/ports` requests that saturated Node's single thread and browser connections, leaving `/api/upload` and `/api/jobs/:id` pending with empty **Compiler Output**. Furthermore, random temp sketch directories invalidated `arduino-cli`'s core build cache on every compile (~148s cold builds).
3. **Missing USB / Friendly Chip Metadata & Failure Classification:**  
   `GET /api/ports` lacked Windows `Win32_PnPEntity` friendly captions and VID/PID bridge hints, and `startSerialMonitor()` swallowed `.NET SerialPort::Open()` `Access to port 'COM6' is denied` errors when Arduino IDE or another serial app held the port.
4. **Serial Handle Release Before Upload & Browser PNA:**  
   Killing PowerShell `.NET SerialPort` asynchronously without waiting for OS handle cleanup could leave `COM6` locked during `arduino-cli upload`, and Chrome/Edge Private Network Access (PNA) preflights require `Access-Control-Allow-Private-Network: true`.

### Fixes Implemented
- [`companion-core.mjs`](file:///c:/Users/hashi/OneDrive/Documents/FLUX/tools/flux-companion/companion-core.mjs): Added `DEFAULT_COMPILE_TIMEOUT_MS = 300000` (`300s`), `DEFAULT_UPLOAD_TIMEOUT_MS = 90000` (`90s`), `clampTimeoutMs()`, `mergeAndRankSerialPorts()` (ranks verified USB-UART bridges `CP210x`, `CH340`, `FTDI`, `Espressif USB` first, sorts COM numbers numerically `COM6 < COM11`), `--build-path` support in `buildCompileArgs()`, and `classifyCompanionError()` (`TIMEOUT`, `PORT_BUSY`, `CLI_MISSING`, `ESP32_CORE_MISSING`, `BOOTLOADER_TIMEOUT`, `NO_PORT_DETECTED`, `USB_DRIVER_MISSING`).
- [`server.mjs`](file:///c:/Users/hashi/OneDrive/Documents/FLUX/tools/flux-companion/server.mjs): Replaced all `execFileSync`/`spawnSync` calls with async `execFileAsync` (`util.promisify(execFile)`); uses fast async `Win32_PnPEntity` + `.NET SerialPort` on Windows unless `?deep=1`; coalesces concurrent `/api/ports` requests (`inFlightPortsPromise`), caches `/api/status` (60s), and returns `suspendedDuringJob: true` from cached ports during active builds; enforces a `409 Conflict` single active job lock (`activeJobId`); reuses deterministic `%TEMP%\flux-studio-workspace\flux_sketch` + persistent `%TEMP%\flux-studio-build-cache\esp32_esp32_esp32` (cleaning sketch source files after completion); emits live stdout/stderr, elapsed compile heartbeats, and `compiling` -> `uploading` -> `succeeded`/`failed`/`cancelled` states; and terminates process trees via `taskkill.exe /PID <pid> /T /F` on timeout or cancel.
- [`firmware-studio-workspace.tsx`](file:///c:/Users/hashi/OneDrive/Documents/FLUX/apps/web/src/components/firmware/firmware-studio-workspace.tsx): Prevents duplicate `/api/ports` calls via `portsInFlightRef`, suspends port polling while `isJobBusy || serialRunning`, immediately seeds **Compiler Output** and sets live status (`Compiling`, `Uploading`, `Success`, `Failed`, `Cancelled`) before `fetch` completes, disables duplicate Verify/Upload actions while busy, and warns when a `virtual_simulator` device or missing `esp32:esp32` core/`FluxClient` library is detected.

---

## 2. Contextual Workspace Navigation & IDE Redesign

1. **Contextual Sidebar ([`WorkspaceShell`](file:///c:/Users/hashi/OneDrive/Documents/FLUX/apps/web/src/components/workspace/workspace-shell.tsx) & [`AppLayout`](file:///c:/Users/hashi/OneDrive/Documents/FLUX/apps/web/src/app/app/layout.tsx)):**
   - Reorganized navigation into **Workspace** (`Overview`, `Projects`), **Active project** (project switcher + `Overview`, `Devices`, `Datastreams`, `Dashboards`, `Automations`), **Developer tools** (`Firmware Studio`, `Templates`, `Data Explorer`, `Developer Console`), and **General** (`Settings`, `Help & Docs`, `Sign out`).
   - Removed the crowded horizontal `ProjectSubnav` bar across all 13 project pages (`HORIZONTAL_TAB_BAR_COUNT: 0`), preserving active sub-routes when switching projects.
2. **Firmware Studio IDE Redesign ([`FirmwareStudioWorkspace`](file:///c:/Users/hashi/OneDrive/Documents/FLUX/apps/web/src/components/firmware/firmware-studio-workspace.tsx)):**
   - Replaced stacked cards with a compact top toolbar (sketch name, board, COM port dropdown + refresh, **Verify**, **Upload**, **Companion** dialog trigger), collapsible file explorer (`files`, `examples`, `saved sketches`), tab strip with Undo/Redo & syntax highlight toggle, and a bottom dock with **Compiler Output** and **Serial Monitor** (`baud` selector, `Connect`/`Disconnect`, `Clear`, `Auto-scroll`, serial send input).
3. **Screen & Copy Audit:**
   - Renamed `"Automations, Alerts & Insights"` -> `"Automations & Alerts"`, `"Deterministic Health & Quota Insights"` -> `"System Health"`, `"Command ACK Rate"` -> `"Command Success"`, `"Historical Telemetry Explorer"` -> `"Data Explorer"`, removed `"PRD §11"` & `"9-widget"` references while keeping all safety & quota protections visible.

---

## 3. Verification Results

### 3.1 Automated & Local Tooling Checks (**PASS**)
| Check | Command | Result |
|---|---|---|
| TypeScript & ESLint | `npm --prefix apps/web run typecheck` & `lint` | **PASS** (`tsc` exit `0`; `0` lint errors, `0` warnings) |
| Web Vitest Suite | `npm --prefix apps/web test` | **PASS** (`27` files, `94/94` tests passed) |
| MQTT POC Unit Tests | `npm --prefix tools/mqtt-poc test` | **PASS** (`8/8` tests passed) |
| FLUX Companion Tests | `npm --prefix tools/flux-companion test` | **PASS** (`7/7` tests passed, incl. `COM6` ranking & error classification) |
| Production Build | `npm --prefix apps/web run build` | **PASS** (all routes built cleanly) |
| Playwright E2E | `npm --prefix apps/web run test:e2e -- --workers=1 --reporter=line` | **PASS** (`38/38` passed across desktop & `360px` mobile) |

### 3.2 Live Companion & Chromium Browser Checks
| Check | Observed Output | Status |
|---|---|---|
| Companion Pairing + `COM6` USB Detection (while plugged in prior session) | `COM6` (`Silicon Labs CP210x`, `0x10C4:0xEA60`) ranked `#1` ahead of 8 Bluetooth links; `COM6` open rejected `409 PORT_BUSY` while held by external app | **PASS** |
| Async Companion Port Coalescing & Active-Job Suspension | Concurrent `/api/ports` calls coalesced (`4028ms` total); `/api/ports` returned immediately with `suspendedDuringJob: true` while a build ran; concurrent `/api/compile` rejected with `HTTP 409` | **PASS** |
| Real ESP32 + `FluxClient.h` Compile & Warm Cache (`arduino-cli 1.6.0` + `esp32:esp32 3.3.12`) | Cold cache build: `37.4s` (`status=succeeded, exitCode=0`); incremental warm cache build: `17.1s` (`status=succeeded, exitCode=0`) | **PASS** |
| Intentional Compiler Error & Cancellation Cleanup | Intentional undeclared symbol failed cleanly in `8.1s` (`status=failed, exitCode=1`, full stderr error captured); `/cancel` returned `HTTP 200` (`status=cancelled`) | **PASS** |
| Overflow Check (`chromium-desktop` & `chromium-mobile`) | `38/38` Playwright E2E tests passed across desktop & `360px` mobile | **PASS** |

### 3.3 Physical Hardware Tests Requiring Your ESP32 (**PENDING**)
- Plug in your ESP32-WROOM (`COM6`), close any external Serial Monitor (e.g., Arduino IDE), start `node tools/flux-companion/server.mjs`, pair **Local Companion** in **Firmware Studio**, confirm `COM6` (`Silicon Labs CP210x`) appears, click **Upload** (confirm overwrite), verify real `esptool` upload & live `115200` Serial output, and confirm disconnect/reconnect handling.
