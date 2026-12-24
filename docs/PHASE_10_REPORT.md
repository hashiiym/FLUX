# FLUX — Phase 10 Report (Cloud Firmware Studio, Hardware Builder & Product Refinement)

**Date:** 25 December 2026  
**Branch:** `feat/phase-10-cloud-firmware-studio` (branched from `feat/phase-9.1-ux-firmware-studio` `d1b474c`; unmerged)  
**Infrastructure Cost:** ₹0 / $0 (Vercel Hobby Sandbox + Supabase Free Tier)

---

## 1. Vercel Sandbox Benchmark & Zero-Cost Architecture

Before implementing Cloud Firmware Studio, `@vercel/sandbox` (`vcpus: 2`, `4096 MB` RAM, Linux x86_64) was benchmarked directly against Vercel Hobby limits:

| Stage / Metric | Measured Result | Hobby Quota Headroom |
|---|---|---|
| Base Snapshot Creation (`snap_194a140821d5c2037e10fa88004b`) | Contains `arduino-cli 1.6.1`, `esp32:esp32@3.1.1`, `FluxClient 0.1.0`, `PubSubClient 2.8.0`, `ArduinoJson 7.4.3`, `DHT 1.4.7`, `Adafruit Unified Sensor 1.2.0`, and pre-warmed core cache | **2.71 GB** (`2,909,920,547 B`) of **15 GB** lifetime limit (**18.1%**) |
| Warm Compile from Snapshot (Synthetic ESP32 Sketch, `networkPolicy: "deny-all"`) | `2.26s` VM boot + `33.82s` compile + `2.53s` artifact fetch = **`38.60s` wall** (`62.3 CPU-s`, `1.01 MB` egress) | **0.43%** of 4 CPU-hours/mo per build; **0.012%** of 360 GB-hr/mo |
| 4-Relay Hardware Builder Compile (`networkPolicy: "deny-all"`) | `exitCode: 0`, **`38.84s` wall** (`55.0 CPU-s`, `1.02 MB` egress), 4 segments (`1,058,752 B` total) | Uses 4 individual partition images (`0x1000`, `0x8000`, `0xe000`, `0x10000`) instead of `4 MB` `merged.bin` to stay comfortably below Vercel's 4.5 MB function payload limit |
| Intentional Compiler Error | `exitCode: 1` with full `arduino-cli` error lines returned cleanly | Sandbox immediately stopped & deleted after failure |

### Hobby Quota Safeguards & Kill Switch
- **Global Reserve Caps:** `platform_cloud_build_settings` enforces `monthly_global_cpu_ms_limit = 8,640,000` (2.4 of 4.0 CPU-hours = 40% reserve margin), `monthly_global_egress_bytes_limit = 12 GB` (of 20 GB), and `max_concurrent_global = 2` (of 10).
- **Per-User Caps:** Default `10` builds/day and `30` builds/month via atomic PostgreSQL `reserve_cloud_build_job` advisory lock.
- **Admin Kill Switch:** `platform_cloud_build_settings.cloud_compile_enabled = false` or `FLUX_CLOUD_COMPILE_DISABLED=1` immediately disables cloud compilation while keeping **Binary USB Flashing**, **Quick Setup**, **Dashboards**, and **Device Controls** active, displaying:  
  `"Cloud build limit reached. You can still flash a compiled firmware file."`
- **Secret Isolation:** [`scanSketchForEmbeddedCredentials`](file:///c:/Users/hashi/OneDrive/Documents/FLUX/apps/web/src/lib/cloud-compile.ts) rejects non-placeholder `WIFI_PASSWORD` and `FLUX_MQTT_PASSWORD` macros prior to sandbox creation; all compiler sandboxes execute with `networkPolicy: "deny-all"`.

---

## 2. Implemented Deliverables

1. **Companion-Free Cloud Firmware Studio ([`FirmwareStudioWorkspace`](file:///c:/Users/hashi/OneDrive/Documents/FLUX/apps/web/src/components/firmware/firmware-studio-workspace.tsx)):**
   - **Quick Setup** mode: Hardware wiring overview, credential-free Web Serial firmware flashing (`WebFlashPanel`), local USB NVS Wi-Fi/MQTT provisioning, and direct dashboard launch.
   - **Code Studio** mode: Removed local companion pairing/tokens/CLI prompts; integrated [`POST /api/v1/projects/[id]/firmware/compile`](file:///c:/Users/hashi/OneDrive/Documents/FLUX/apps/web/src/app/api/v1/projects/[id]/firmware/compile/route.ts) NDJSON log streaming (`maxDuration = 300`), multi-segment SHA-256 verified Web Serial flashing (`0x1000`, `0x8000`, `0xe000`, `0x10000`), compiled `.bin` download, pure Web Serial Monitor (`openWebSerialMonitor`), Arduino IDE ZIP export, and quota fallback modal.
2. **Visual Hardware Builder & GPIO Engine ([`hardware-builder.ts`](file:///c:/Users/hashi/OneDrive/Documents/FLUX/apps/web/src/lib/hardware-builder.ts), [`HardwareBuilderView`](file:///c:/Users/hashi/OneDrive/Documents/FLUX/apps/web/src/components/hardware/hardware-builder-view.tsx)):**
   - `/app/projects/[id]/hardware` + [`POST /api/v1/projects/[id]/hardware-mappings`](file:///c:/Users/hashi/OneDrive/Documents/FLUX/apps/web/src/app/api/v1/projects/[id]/hardware-mappings/route.ts).
   - Supports **2-Relay + Bench LED** preset (`Relay 1 -> relay_1 -> GPIO 26`, `Relay 2 -> relay_2 -> GPIO 27`, `LED -> led -> GPIO 25`) alongside the **4-Relay Room Automation** preset (`Bedroom Light -> relay_1 -> GPIO 26`, `Fan -> relay_2 -> GPIO 27`, `Hall Light -> relay_3 -> GPIO 25`, `Bench Lamp -> relay_4 -> GPIO 33`), LED/PWM/RGB/DHT11/DHT22/Ultrasonic/Digital/ADC components, pre-latched active-low/high startup states, duplicate-pin & flash/input-only GPIO checks, automatic datastream/dashboard sync, and generated USB-NVS C++ firmware.
3. **Dashboard Studio & Widget Redesign ([`DashboardStudioEditor`](file:///c:/Users/hashi/OneDrive/Documents/FLUX/apps/web/src/components/studio/dashboard-studio-editor.tsx), [`WidgetRenderer`](file:///c:/Users/hashi/OneDrive/Documents/FLUX/apps/web/src/components/studio/widget-renderer.tsx)):**
   - Added editable widget icons (`WIDGET_ICON_OPTIONS`) and grid span sizing without disturbing underlying `device_id`/`datastream_id` bindings.
   - Separated **Confirmed** state from **Requested / Pending ACK** indicators on switches and RGB controls; added reduced-motion-respecting CSS transitions on gauges, bars, and controls.
4. **Product & UI Polish Audit:**
   - Removed the redundant header `FLUX` badge pill in [`WorkspaceShell`](file:///c:/Users/hashi/OneDrive/Documents/FLUX/apps/web/src/components/workspace/workspace-shell.tsx), replaced standalone `Live Alerts` badge noise in [`AutomationsView`](file:///c:/Users/hashi/OneDrive/Documents/FLUX/apps/web/src/components/automations/automations-view.tsx), trimmed duplicate badges across landing/overview/project screens, and added `Hardware` cleanly to the contextual sidebar.

---

## 3. Verification Results

| Check | Result |
|---|---|
| `npm --prefix apps/web run typecheck` | **PASS** (`0` TypeScript errors) |
| `npm --prefix apps/web run lint` | **PASS** (`0` ESLint errors, `0` warnings) |
| `npm --prefix apps/web test` | **PASS** (`28` test files, `99/99` unit tests incl. `phase10.test.ts` 2-Relay + LED & 4-Relay checks) |
| `npm --prefix apps/web run build` | **PASS** (all routes incl. `/api/v1/projects/[id]/firmware/compile`, `/quota`, `/hardware-mappings`, `/hardware`) |
| Live Vercel Sandbox 2-Relay + LED Compile | **PASS** (`exitCode: 0`, `50.5s`, `48.6 CPU-s`, `app: 1,055,520 B`, `sha256: 5dc8f885f70d...`) |
| Live Vercel Sandbox 4-Relay Compile | **PASS** (`exitCode: 0`, `38.8s`, `55.0 CPU-s`, `1,058,752 B` across 4 verified flash partitions) |
| Live Vercel Sandbox Intentional Error | **PASS** (`exitCode: 1`, `broken_pin_call` stderr returned cleanly) |
| Playwright E2E Suite | **PASS** (`42/42` tests across `chromium-desktop` and `chromium-mobile` `360px`) |
| Tracked Secret Audit | **PASS** (`git ls-files \| Select-String -Pattern '\.env\|secrets\.h$'` -> `.env.example` templates only) |
| Supabase Migration (`20261225000014_phase10_cloud_build_and_hardware.sql`) | **PENDING USER CONFIRMATION** (`npx supabase db push --remote` blocked by agent-mode consent guardrail) |
| Physical ESP32 (`COM6`) 2-Relay + LED Bench Verification | **PENDING PHYSICAL HARDWARE** (Web Serial flash of cloud binary, USB NVS provisioning, independent Toggle + ACK check on Relay 1 GPIO 26, Relay 2 GPIO 27, LED GPIO 25) |
| Deferred Hardware Tests (4-Relay Hardware & RGB PWM LED) | **PENDING PHYSICAL HARDWARE (DEFERRED)** (4-relay hardware bench test & 3-channel RGB PWM physical verification deferred until additional hardware is connected) |
