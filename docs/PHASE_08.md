# FLUX Phase 08 — Guided Onboarding & Browser USB Firmware Flashing

**Branch:** `feat/phase-08-onboarding-webflash`  
**Base Commit:** `170fc78` (`main` after Phase 07 merge)  
**Target Spend:** ₹0 / $0

---

## 1. Key Capabilities
1. **7-Step Guided Onboarding Wizard (`/app/onboarding`, `/app/projects/[id]/onboarding`):**
   - Project selection/creation -> Physical (`ESP32-WROOM`) vs Virtual Device choice -> Device registration + recommended datastreams + beta provisioning guide -> Browser USB Flashing OR Arduino IDE `FluxClient 0.1.0` -> Local USB NVS config & serial test -> Live Realtime first-telemetry check -> 1-click Starter Dashboard with suggested widgets.
   - Supports `localStorage` resume (zero credentials stored) and clear troubleshooting guidance.
2. **Browser USB Flashing (`esptool-js` WebSerial) & Safe NVS Provisioning:**
   - Precompiled, SHA-256-verified, **credential-free** `ESP32-WROOM` binary (`apps/web/public/firmware/esp32-wroom/v0.8.0/flux_wroom_universal.merged.bin`) built from `firmware/webflash/flux_wroom_universal/flux_wroom_universal.ino`.
   - Chip-compatibility check (`ESP32` vs unsupported `S3`/`C3`/`ESP8266`), overwrite confirmation checkbox, `.bin`-only validation (explicitly rejects `.ino` source files), user-supplied `.bin` flashing, and local USB Serial NVS provisioning (`Wi-Fi`, Root CA PEM, MQTT username/password written directly to ESP32 NVS).
   - Graceful Arduino IDE + `FluxClient 0.1.0` `.zip` fallback on unsupported browsers.
3. **Product Copy Audit & UI Hierarchy:**
   - Live Readings, Sensor History, and Device Controls placed before Advanced Broker Topics, Credentials, Technical Diagnostics, and Archive/Delete panels.
   - Removed internal `"Phase 01..07"` labels across user-facing routes (`/`, `/docs`, `/login`, `/signup`, `/app/**`), replaced `"Latest Channel Values"` -> `"Live Readings"`, `"Bounded Telemetry History"` -> `"Sensor History"`, and `"Actuator Controls & Command ACK Lifecycle"` -> `"Device Controls"`.
