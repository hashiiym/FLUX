# FLUX — Phase 11 Repository & Feature Audit

**Audit Date:** 25 December 2026  
**Baseline:** `main` (`14ac2a3`, Phase 08) · Active Development Branches: `feat/phase-10-cloud-firmware-studio` (`e773ec6`), `feat/phase-11-docs-dx-showcase`  
**Infrastructure Policy:** ₹0 / month (Supabase Free Tier, EMQX Cloud Serverless `$0` spend limit, Vercel Hobby)

---

## 1. Release Context

- **Production Deployment (`https://fluxiot.vercel.app` / `main`):** Currently at Phase 08 (`14ac2a3`), including core auth, multi-tenant RLS, devices/datastreams, telemetry & command ACKs, Dashboard Studio (9 base widgets), Developer Console, Virtual Simulator, Automation rules, FluxClient 0.1.0, Guided Onboarding Wizard, and Web Serial universal flashing.
- **Development Preview (`feat/phase-10-cloud-firmware-studio` `e773ec6`):** Adds the contextual sidebar, dark scrollbar polish, Visual Hardware Builder, Cloud Firmware Studio (`@vercel/sandbox`), multi-segment Web Serial flashing & browser Serial Monitor, expanded 21-widget Dashboard Studio, reusable Device Templates, and refreshed Devices onboarding UI.

---

## 2. Feature Availability Matrix

| Capability | Implemented | Automated Verification Passed | Physical Hardware Verified | Status Classification | Notes |
|---|---|---|---|---|---|
| Invite-Only Auth, SSR Sessions & Password Recovery | Yes | Yes | N/A | **Production available** | Live on `main` (`PHASE_01`–`08`); public signup intentionally disabled |
| Multi-Tenant Projects & PostgreSQL RLS | Yes | Yes | N/A | **Production available** | Verified via non-destructive two-user RLS suites |
| Device Registration & Credential Rotation / Revocation | Yes | Yes | Yes (POC & ESP32 node) | **Production available** | EMQX Cloud Serverless requires admin credential/ACL entry in console |
| Datastreams (Boolean, Int, Float, String, max 16/device) | Yes | Yes | Yes | **Production available** | Enforced in UI, Zod API, PostgreSQL triggers & Edge Functions |
| Telemetry Ingestion (`ingest-telemetry`, `ingest-status`) | Yes | Yes | Yes (`ESP32` + DHT/synthetic) | **Production available** | Idempotent `message_id`, monotonic `device_state`, 7-day retention |
| Actuator Commands & ACK Lifecycle (`ingest-ack`) | Yes | Yes | Yes (single LED ACK on `GPIO 2`) | **Production available** | 30s TTL expiry, Requested vs Confirmed separation |
| Historical Explorer & CSV Export (1h / 24h / 7d) | Yes | Yes | Yes | **Production available** | Formula-injection CSV neutralization applied |
| Developer Console & Device Logs (`ingest-log`) | Yes | Yes | Yes | **Production available** | Realtime + bounded event log retention |
| Virtual Device Simulator (CLI & In-App Burst) | Yes | Yes | N/A | **Production available** | `>= 10s` interval floor enforced |
| Automation Thresholds, Hysteresis, Alerts & Notification Prefs | Yes | Yes | No | **Development preview** (P06 on branch; schedules manual/best-effort) | Threshold rules run in `ingest-telemetry`; scheduled actions require cron or manual trigger |
| `FluxClient` 0.1.0 Arduino SDK | Yes | Yes (Arduino CLI / Sandbox) | Yes (synthetic + LED ACK) | **Production available (GitHub ZIP)** | [GitHub Release ZIP](https://github.com/hashiiym/FluxClient); **Library Manager indexing pending** |
| Guided Web Serial Universal Flashing + USB NVS Provisioning | Yes | Yes | Yes (`ESP32-WROOM`) | **Production available** (`main` Phase 08) | Chrome / Edge desktop Web Serial |
| Expanded Studio Widgets (RGB Color, Joystick, Multi-Chart, etc.) | Yes | Yes | Partial (RGB pending hardware test) | **Development preview** | Pending merge to `main` & physical RGB verification |
| Reusable Device Templates & Dashboard Duplication | Yes | Yes | No | **Development preview** | Implemented on Phase 09+ branch |
| Visual Hardware Builder & GPIO Validation | Yes | Yes | No (firmware compiled only) | **Development preview** | Includes `2-Relay + LED` (`GPIO 26,27,25`) and `4-Relay` (`GPIO 26,27,25,33`) |
| Companion-Free Cloud Compiler (`@vercel/sandbox`) | Yes | Yes (real sandbox compiles) | Partial (binary flashed to ESP32 + MD5 verified; runtime pending) | **Development preview · Pending verification** | Supabase Phase 10 migration awaiting remote push; USB runtime & ACKs pending |
| Dual-LED + RGB Bench Firmware (`GPIO 25, 26, 27, 32, 13`) | Yes | Yes (Sandbox compiled `0d81f842ea59`) | Partial (flashed via browser; runtime control pending) | **Pending verification** | Tomorrow's bench test covers USB NVS, `led_1`, `led_2`, `rgb`, `rssi_dbm` |
| OTA Firmware Updates & Non-ESP32 Targets (ESP8266/RP2040/STM32) | No | N/A | N/A | **Planned** | Explicitly outside Phase 01–11 scope |
| Public Self-Signup & Paid Billing Tiers | No | N/A | N/A | **Planned** | Requires custom SMTP, CAPTCHA, and SLA plan before opening |
