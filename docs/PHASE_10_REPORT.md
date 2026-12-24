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
| 2-Relay + Bench LED & Dual-LED + RGB Compiles (`networkPolicy: "deny-all"`) | `exitCode: 0`, ~38–51s wall (`~48–55 CPU-s`), 4 verified flash partitions (`~1.05 MB` total) | Uses 4 partition images (`0x1000`, `0x8000`, `0xe000`, `0x10000`) instead of `4 MB` `merged.bin` to stay below Vercel's 4.5 MB function payload limit |
| Intentional Compiler Error | `exitCode: 1` with full `arduino-cli` error lines returned cleanly | Sandbox immediately stopped & deleted after failure |

---

## 2. Implemented Deliverables & UI Refinement

1. **Companion-Free Cloud Firmware Studio ([`FirmwareStudioWorkspace`](file:///c:/Users/hashi/OneDrive/Documents/FLUX/apps/web/src/components/firmware/firmware-studio-workspace.tsx)):**
   - **Quick Setup** & **Code Studio** backed by [`POST /api/v1/projects/[id]/firmware/compile`](file:///c:/Users/hashi/OneDrive/Documents/FLUX/apps/web/src/app/api/v1/projects/[id]/firmware/compile/route.ts) (`maxDuration = 300`, `networkPolicy: "deny-all"`), multi-segment SHA-256 verified Web Serial flashing, pure browser Web Serial Monitor (`openWebSerialMonitor`), compiled `.bin` download, Arduino IDE export, and graceful Hobby quota cutoff (`"Cloud build limit reached. You can still flash a compiled firmware file."`).
2. **Visual Hardware Builder ([`hardware-builder.ts`](file:///c:/Users/hashi/OneDrive/Documents/FLUX/apps/web/src/lib/hardware-builder.ts), [`HardwareBuilderView`](file:///c:/Users/hashi/OneDrive/Documents/FLUX/apps/web/src/components/hardware/hardware-builder-view.tsx)):**
   - Supports **2-Relay + Bench LED** (`GPIO 26, 27, 25`), **4-Relay Room Automation** (`GPIO 26, 27, 25, 33`), RGB PWM LEDs, DHT sensors, and custom GPIO mappings with pre-latched active-low/high startup states, flash/input-only/duplicate pin validation, datastream/dashboard sync, and generated USB-NVS C++ firmware.
3. **Preserved Hardware Test Firmware ([`flux_esp32_dual_led_rgb.ino`](file:///c:/Users/hashi/OneDrive/Documents/FLUX/firmware/esp32/flux_esp32_dual_led_rgb/flux_esp32_dual_led_rgb.ino)):**
   - Credential-free example preserving today's bench configuration (`LED 1: GPIO 25`, `LED 2: GPIO 26`, `RGB R/G/B: GPIO 27/32/13`, channels `led_1`, `led_2`, `rgb`, `rssi_dbm`) with local USB NVS provisioning, TLS validation, 5 kHz LEDC PWM, common-anode/common-cathode toggle (`FLUX_RGB_COMMON_ANODE_DEFAULT` / NVS `anode`), and `FluxClient` ACKs.
4. **Dashboard Studio & Devices Onboarding Polish:**
   - Updated [`DeviceManager`](file:///c:/Users/hashi/OneDrive/Documents/FLUX/apps/web/src/components/devices/device-manager.tsx) with a clean three-step **Connect your hardware** section (`Step 01 — Register device`, `Step 02 — Authorize`, `Step 03 — Connect & build`), minimal Lucide icons, and developer links to Firmware Studio / Quick Setup, FluxClient SDK, and Virtual Simulator.
   - Added editable widget icons, explicit Requested vs. Confirmed ACK state in [`WidgetRenderer`](file:///c:/Users/hashi/OneDrive/Documents/FLUX/apps/web/src/components/studio/widget-renderer.tsx), and `ChunkLoadError` reload recovery in [`error.tsx`](file:///c:/Users/hashi/OneDrive/Documents/FLUX/apps/web/src/app/app/error.tsx).

---

## 3. Observed Issues & Fixes

1. **Web Serial & Multi-Segment Flashing Integration:**
   - Cloud builds return 4 separate binary partitions (`0x1000` bootloader, `0x8000` partitions, `0xe000` `boot_app0.bin`, `0x10000` application binary) instead of a single `4 MB` merged image so serverless responses stay under Vercel's payload limit, verified by per-segment SHA-256 and `esptool-js` MD5 flash verification, while closing any open Web Serial Monitor reader lock cleanly before flashing.
2. **Stale Next.js Build Manifest (`Loading chunk 2823 failed`):**
   - A running `next start` process started before a subsequent `next build` served an outdated client chunk hash after rebuild; resolved by restarting port `3000` after builds and adding automatic `ChunkLoadError` reload recovery in [`error.tsx`](file:///c:/Users/hashi/OneDrive/Documents/FLUX/apps/web/src/app/app/error.tsx).

---

## 4. Verification Matrix

### Automated Software & Cloud Build Checks (**PASS**)
- `npm --prefix apps/web run typecheck` (`0` errors)
- `npm --prefix apps/web run lint` (`0` errors, `0` warnings)
- `npm --prefix apps/web test` (Vitest unit suite incl. [`phase10.test.ts`](file:///c:/Users/hashi/OneDrive/Documents/FLUX/apps/web/src/lib/phase10.test.ts))
- `npm --prefix apps/web run build` (Next.js production build)
- Playwright desktop & `360px` mobile E2E suite
- Tracked secret audit (`git ls-files`)
- Cloud firmware compilation (tested in Vercel Sandbox with `networkPolicy: "deny-all"`)
- Cloud credential protection ([`scanSketchForEmbeddedCredentials`](file:///c:/Users/hashi/OneDrive/Documents/FLUX/apps/web/src/lib/cloud-compile.ts))

### Physical ESP32 Verification (**PASS** — Today's Bench Run)
- Cloud firmware compilation (**PASS**)
- Physical ESP32 browser flashing via Web Serial (**PASS**)
- Firmware MD5 verification in `esptool-js` (**PASS**)
- Cloud credential protection (**PASS**)

### Remaining Verification Items (**PENDING**)
- Firmware runtime confirmation (Serial Monitor boot verification after provisioning)
- Local USB credential provisioning (Wi-Fi SSID/password, Device UUID, EMQX Root CA, MQTT password written to ESP32 NVS)
- Wi-Fi and MQTT TLS connectivity verification (`MQTTS connected`)
- Lighting dashboard configuration (`led_1`, `led_2`, `rgb`, `rssi_dbm` widgets)
- Physical LED control (`GPIO 25`, `GPIO 26`)
- RGB colour and brightness control (`GPIO 27, 32, 13`)
- Command acknowledgements (Requested → Awaiting ACK → Confirmed state)
- Physical relay testing (`2-Relay` on `GPIO 26/27` low-voltage bench load + deferred `4-Relay` preset)
- Supabase Phase 10 migration push (`npx supabase db push --remote`) & final production deployment

---

## 5. Tomorrow's Hardware Verification Procedure

1. Apply database migration and launch local server with Vercel OIDC token:
   ```powershell
   npx supabase db push --remote
   node --env-file=apps/web/.env.vercel apps/web/node_modules/next/dist/bin/next start apps/web
   ```
2. Open **Firmware Studio** (or **Hardware Builder**), flash [`flux_esp32_dual_led_rgb.ino`](file:///c:/Users/hashi/OneDrive/Documents/FLUX/firmware/esp32/flux_esp32_dual_led_rgb/flux_esp32_dual_led_rgb.ino) (or **2-Relay + Bench LED** sketch) via **Flash USB** (if re-flashing), then open **Quick Setup → USB NVS Provisioning** to push your local Wi-Fi, Device UUID, MQTT credentials, and EMQX Root CA without storing secrets in cloud builds.
3. Open **Serial Monitor** at `115200` baud to verify `[FLUX-BOOT]` / `MQTTS connected` runtime logs.
4. On the **Lighting / Relay Dashboard**, toggle `led_1` (`GPIO 25`), `led_2` (`GPIO 26`), and `rgb` (`GPIO 27/32/13` color wheel + brightness) and verify physical outputs + Confirmed command ACKs; then switch wiring to the 2-channel low-voltage relay module (`GPIO 26`, `GPIO 27`) + status LED (`GPIO 25`) and verify independent relay clicks + ACKs.
5. After all hardware gates pass, deploy preview/production on Vercel and complete final release review before merging `feat/phase-10-cloud-firmware-studio`.
