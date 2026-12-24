# FLUX — Phase 02 Implementation Report (IoT Core Engine)

**Date:** 23 December 2026  
**Branch:** `feat/phase-02-iot-core` (branched from Phase 01 baseline `396d017` on `main`)  
**Phase Status:** **COMPLETE — All Automated, Live Two-User RLS, EMQX Rule Forwarding, Realtime UI & First Physical ESP32 Hardware Gates Passed (Awaiting Owner Review for Merge to `main`)**  
**Budget Spent:** ₹0 / $0 (Free tiers only: Supabase Free, EMQX Cloud Serverless `$0` spend limit, Vercel Hobby non-commercial testing)

---

## 1. Completed Functionality (Phase 02A – 02F)

### 1.1 Database Foundation (`Phase 02A`)
- Applied `supabase/migrations/20261223000002_phase02_iot_core.sql`, `20261223000003_phase02_service_grants.sql`, and `20261223000004_phase02_retention_schedule.sql` to `moqgxqtnbjxplapkuwxl`:
  - Tables: `public.devices`, `public.datastreams`, `public.telemetry`, `public.device_state`, `public.usage_daily`.
  - Helper functions: `is_device_member(uuid)`, `is_device_owner(uuid)`.
  - Advisory-locked integrity & capacity triggers:
    - Enforces maximum **5 active global devices** (`is_archived = false AND provisioning_status <> 'revoked'`).
    - Forces new devices to start `pending`, keeps `project_id`/`mqtt_username`/`created_by` immutable, restricts `last_seen_at`/`last_status`/`last_telemetry_at` updates to `service_role`, and requires `credential_version` rotation to leave `revoked`.
    - Enforces maximum **16 datastreams per device** and unique `(device_id, channel_key)`.
  - `UNIQUE (device_id, message_id)` idempotency and monotonic `device_state` updates inside `ingest_telemetry_batch` / `ingest_device_status` (`service_role` only).
  - 7-day retention pruning function `prune_expired_telemetry(7)` scheduled daily via `pg_cron` (`flux_prune_expired_telemetry_daily`, `15 3 * * *` UTC) and `supabase_realtime` publication enabled for `devices` and `device_state`.
  - Strict RLS enabled on all 5 tables; zero direct browser writes to `telemetry`, `device_state`, or `usage_daily`.

### 1.2 Device Manager & Provisioning (`Phase 02B`)
- Implemented `apps/web/src/lib/provisioning-adapter.ts` (`EmqxManualAdminProvisioningAdapter`), `apps/web/src/lib/devices-service.ts`, `apps/web/src/lib/connectivity.ts`, and `apps/web/src/lib/iot-validation.ts`.
- Implemented routes: `/app/projects/[id]/devices` and `/app/projects/[id]/devices/[deviceId]`, plus versioned APIs:
  - `GET/POST /api/v1/projects/[id]/devices`
  - `GET/PATCH/DELETE /api/v1/projects/[id]/devices/[deviceId]`
  - `POST /api/v1/projects/[id]/devices/[deviceId]/rotate`
  - `POST /api/v1/projects/[id]/devices/[deviceId]/verify`
- Enforces one-time plaintext MQTT password reveal, administrator-assisted EMQX Console setup instructions (due to EMQX Serverless API `403` on auth/ACL endpoints), and live MQTTS (`8883`) credential & ACL verification before promoting `pending` → `provisioned`.
- Cleaned up stale `Devices (Ph 02)` placeholder from `UPCOMING_NAV` in `apps/web/src/components/workspace/workspace-shell.tsx` and updated `/app` overview active device count with real PostgreSQL counts.

### 1.3 Datastream Management (`Phase 02C`)
- Implemented `apps/web/src/lib/datastreams-service.ts`, `DatastreamManager` UI (`/app/projects/[id]/datastreams`), and API routes `/api/v1/projects/[id]/devices/[deviceId]/datastreams` (`GET/POST`) and `.../[datastreamId]` (`PATCH/DELETE`).
- Supports `integer`, `float`, `boolean`, and `string` types, units, numeric min/max bounds, defaults, `telemetry` / `command` / `reported_state` directions, enabled/disabled toggles, and 16-channel/device ceiling.

### 1.4 Production Telemetry & Status Ingestion (`Phase 02D`)
- Implemented and deployed two Supabase Edge Functions (preserving Phase 01 `poc-emqx-webhook` `v1` untouched):
  - `supabase/functions/ingest-telemetry` (`v1`, `ACTIVE`, `verify_jwt: false`)
  - `supabase/functions/ingest-status` (`v2`, `ACTIVE`, `verify_jwt: false`)
- Both enforce constant-time `FLUX_EMQX_WEBHOOK_SECRET` bearer auth, 4,096-byte payload cap, strict `flux/v1/devices/{device_id}/(telemetry|status)` topic parsing, payload `device_id` anti-spoofing, UTC clock-skew window (`[-7d, +5m]`), EMQX username binding, typed/range/direction channel checks, duplicate `message_id` idempotency, monotonic `device_state`, and daily global quota guard (`12,000` batches/day).

### 1.5 Latest State & Connectivity (`Phase 02E`)
- Implemented `DeviceDetailView` and `GET /api/v1/devices/[id]/state`.
- Displays live datastream cards, connectivity state (`Pending`, `Online`, `Stale`, `Offline`, `Revoked`, `Archived`), last-seen timestamps, private tenant-authorized Supabase Realtime (`postgres_changes` on `device_state` + `devices`) with bounded polling fallback, and basic ingestion diagnostics.

### 1.6 ESP32 Reference Firmware (`Phase 02F`)
- Created Arduino IDE-compatible sketch folder `firmware/esp32/flux_esp32_synthetic/` (`flux_esp32_synthetic.ino` + `secrets.example.h`, plus gitignored `secrets.h`) alongside `firmware/esp32/README.md`, `firmware/esp32/secrets.example.h`, `firmware/esp32/synthetic/flux_esp32_synthetic.ino`, and `firmware/esp32/dht/flux_esp32_dht.ino`.
- Includes Wi-Fi setup, `WiFiClientSecure` CA trust validation (verified `DigiCert Global Root CA`), NTP UTC sync, per-boot unique `message_id`, LWT `offline` / connect `online` status messages, exponential backoff with jitter, and physical hardware verification steps.
- Recorded **FLUX Arduino SDK development** and **official Arduino Library Manager submission** as Phase 05 roadmap milestones in `docs/PRD.md` (not implemented in Phase 02).

---

## 2. Verification Results (Actual PASS / FAIL / PENDING)

### 2.1 Automated Local & Build Checks (Run after final edits)
| Check | Command | Status | Observed Output |
|---|---|---|---|
| TypeScript strict check | `npm --prefix apps/web run typecheck` | **PASS** | `tsc --noEmit` exited `0` |
| ESLint | `npm --prefix apps/web run lint` | **PASS** | `eslint .` exited `0` |
| Web, Webhook, API & Phase 02 Unit Tests | `npm --prefix apps/web run test` | **PASS** | 9 files, `40/40` tests passed |
| MQTT POC Assertion Regression Tests | `npm --prefix tools/mqtt-poc test` | **PASS** | `8/8` tests passed |
| Production Next.js Build | `npm --prefix apps/web run build` | **PASS** | 0 errors; all Phase 02 app/API routes built cleanly (incl. Realtime `setAuth` fix in `device-detail-view.tsx`) |
| ESP32 Synthetic Firmware Compile Check | `arduino-cli compile --fqbn esp32:esp32:esp32 firmware/esp32/flux_esp32_synthetic` | **PASS** | Exited `0` (`1,023,144` bytes flash / `78%`; `49,352` bytes RAM / `15%`; `esp32:esp32@3.3.12`, `PubSubClient@2.8`, `ArduinoJson@7.4.3`) |
| Playwright E2E (`1280x800` & `360x800`) | `npm --prefix apps/web run test:e2e -- --workers=1` | **PASS** | `12/12` `ok` across desktop & `360px` mobile |

### 2.2 Live Cloud & Two-User Verification Checks
| Check | Command | Status | Observed Output |
|---|---|---|---|
| Remote Phase 02 SQL RLS, Capacity & Retention Test | `supabase db query --remote --file supabase/tests/rls_verification_phase02.sql --yes` | **PASS** | Executed cleanly inside `BEGIN ... ROLLBACK` on `moqgxqtnbjxplapkuwxl` |
| Live Two-User Ingestion, Capacity/Bounds, Isolation & Realtime Auth | `node --env-file=tools/.env tools/supabase-verify/verify-phase02.mjs` | **PASS** | Anonymous/direct writes denied; `401` unauth, `403` spoofed & pending, `400` out-of-range & `+30m` clock-skew, `413` oversized, `200` valid, dedup, monotonic state preserved (`29.4` over older `18.0`), `ingest-status` `200`, Realtime delivered `29.9` to User A and `0` events to User B, `0` rows leaked across all 5 tables, clean teardown |
| Phase 01 Regression: Live EMQX MQTTS + ACL + REST + Webhook | `node --env-file=tools/.env tools/mqtt-poc/verify-mqtt-poc.mjs` | **PASS** | `TLS+Anon=PASS \| Auth=PASS \| Telemetry=PASS \| Command=PASS \| WildcardDeny=PASS(135) \| CrossDeviceSubDeny=PASS(135) \| UnauthCmdPubDeny=PASS(135) \| CrossTelPubDeny=PASS(135) \| REST=PASSED \| Webhook=PASSED` |
| Phase 01 Regression: Live Supabase Auth & RLS Isolation | `node --env-file=tools/supabase-verify/.env tools/supabase-verify/verify-rls.mjs` | **PASS** | `disable_signup=true`, anon `401`, cross-user `0` rows, owner reassignment `403`, cleanup verified |
| Live Production Integration (`FLUX Lab` / `ESP32 Lab Node 01`) | Browser + MQTTS + EMQX rules `r-zc6ec5a1-3ff7f1` & `r-zc6ec5a1-3f8119` | **PASS** | Verified `flux_dev_2cad521ac0` TLS (`DigiCert Global Root CA`), `commands` sub, `ack`/`logs`/`telemetry`/`status` pub, `#` & cross-device `135` denials; UI transitioned `pending` → `provisioned`; added `rssi_dbm` (`integer`, `dBm`, `[-120, 0]`); live MQTT publish updated UI via Realtime (`Online \| 27.1 °C \| 58 % \| -52 dBm`) and DB persistence, transitioned `Online` → `Offline`, and confirmed User B `0` rows & `0` Realtime events |
| Physical ESP32 Hardware Ingestion Test (`flux_esp32_synthetic.ino`) | Physical ESP32 → MQTTS (`DigiCert Global Root CA`) → EMQX → `ingest-telemetry` / `ingest-status` → DB & UI | **PASS** | Board connected over TLS (`Online`), synced UTC via NTP, and streamed `b466a-000001` (`rssi_dbm: -15`), `b466a-000002` (`rssi_dbm: -36`), and subsequent frames (`rssi_dbm: -32`); persisted in ~1s to PostgreSQL, visible in local UI with `Realtime Active` and User B `0` rows. *(Distinction: `rssi_dbm` is real board Wi-Fi telemetry; `temperature: 26.7` is the synthetic waveform from `flux_esp32_synthetic.ino`.)* |

### 2.3 Pending Production Deployment
| Item | Status | Reason / Required Action |
|---|---|---|
| **Production Vercel Deployment (`feat/phase-02-iot-core`)** | **PENDING** | Phase 02 gates pass on `feat/phase-02-iot-core`; awaiting owner approval to merge to `main` (`https://fluxiot.vercel.app`). *(Physical DHT11/DHT22 environmental sensor sketch remains available under `firmware/esp32/dht/` when hardware is wired.)* |
