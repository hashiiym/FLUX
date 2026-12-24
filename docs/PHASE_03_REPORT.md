# FLUX — Phase 03 Implementation Report (Monitoring & Actuator Control)

**Date:** 24 December 2026  
**Branch:** `feat/phase-03-monitoring-control` (branched from merged Phase 02 `main` commit `a4b13e9`)  
**Phase Status:** **IMPLEMENTATION COMPLETE — Automated Local, SQL RLS, EMQX REST Publish, `ingest-ack` Edge Function, Two-User Isolation & Realtime ACK Gates Passed; EMQX Console ACK Rule & Physical ESP32 LED Hardware Verification Pending Manual Cloud/Hardware Steps**  
**Budget Spent:** ₹0 / $0 (Free tiers only: Supabase Free, EMQX Cloud Serverless `$0` spend limit, Vercel Hobby non-commercial testing)

---

## 1. Completed Functionality (Phase 03A – 03D)

### 1.1 Database Foundation & Command RLS (`Phase 03A`)
- Applied `supabase/migrations/20261224000005_phase03_monitoring_control.sql` to `moqgxqtnbjxplapkuwxl`:
  - Extended `public.usage_daily` with `command_events` and `ack_events`.
  - Added `public.dashboards` (max 5 dashboards/project, owner-managed writes, member read access).
  - Added `public.commands` (`queued`, `published`, `acknowledged`, `failed`, `rejected`, `timed_out`, `ttl_seconds` `5..300`, `(device_id, idempotency_key)` deduplication, strict browser write lockdown — `SELECT` only via `is_device_member`).
  - Added server-authorized RPCs: `create_device_command`, `mark_device_command_dispatch`, `expire_overdue_commands`, `ingest_command_ack` (`service_role` only), and `prune_expired_commands(30)` (scheduled daily at `30 3 * * *` UTC via `pg_cron` job `flux_prune_expired_commands_daily`).
  - Published `public.commands` to `supabase_realtime`.

### 1.2 Bounded History, Command Dispatch & ACK Edge Function (`Phase 03B`)
- Implemented `apps/web/src/lib/phase03-validation.ts`, `telemetry-history-service.ts`, `commands-service.ts`, and `dashboards-service.ts`.
- Implemented versioned App Router API routes:
  - `GET /api/v1/devices/[id]/telemetry` (`1h`, `24h`, `7d` bounded history + `min`/`max`/`avg`/`latest` + downsampled `<= 120` points).
  - `GET/POST /api/v1/devices/[id]/commands` + `GET /api/v1/commands/[id]` (backed by server-side `publishViaEmqxRestApi` with `qos: 1`, `retain: false`).
  - `GET/POST /api/v1/projects/[id]/dashboards` + `GET/PATCH/DELETE /api/v1/projects/[id]/dashboards/[dashboardId]`.
- Implemented and deployed Edge Function `supabase/functions/ingest-ack` (`verify_jwt: false`, dedicated `FLUX_EMQX_WEBHOOK_SECRET` constant-time auth, strict `flux/v1/devices/{device_id}/ack` topic verification, username binding, duplicate ACK idempotency, expiration handling, and monotonic `device_state` reported-state updates).

### 1.3 Monitoring Charts & Actuator Control UI (`Phase 03C`)
- Added `TelemetryLineChart` (`apps/web/src/components/monitoring/telemetry-line-chart.tsx`): custom responsive SVG blueprint charts (`1H`, `24H`, `7D`, hover/focus point inspection, `min`/`avg`/`max`/sample readout, empty/error states, zero extra dependencies).
- Added `CommandControlPanel` (`apps/web/src/components/monitoring/command-control-panel.tsx`): boolean switch (`Turn ON`/`Turn OFF`), numeric slider/input, text command dispatch, TTL selector, explicit **Reported State vs. Last Requested**, live Realtime ACK log (`commands` + `device_state`), automatic timeout tracking, and disabled state while device is disconnected/unprovisioned.
- Added `/app/projects/[id]/dashboards` and `/app/projects/[id]/dashboards/[dashboardId]`, integrated charts & actuator controls into `/app/projects/[id]/devices/[deviceId]`, promoted `Dashboards` in `ProjectSubnav`, and updated `WorkspaceShell` (`Phase 03`, keeping `Console` `Ph 05` upcoming).

### 1.4 ESP32 DHT + LED Actuator Firmware (`Phase 03D`)
- Created Arduino IDE-compatible sketch folder `firmware/esp32/flux_esp32_dht_led/` (`flux_esp32_dht_led.ino` + `secrets.example.h`) supporting DHT11/DHT22 telemetry + `rssi_dbm`, MQTT `commands` subscription (`QoS 1`), UTC `expires_at` rejection for stale queued commands, 16-entry ring-buffer `command_id` deduplication, low-voltage GPIO `LED_PIN` control, and canonical `ack` publishing.

---

## 2. Verification Results (PASS / PENDING)

### 2.1 Automated Local & Firmware Build Checks
| Check | Command | Status | Observed Output |
|---|---|---|---|
| TypeScript strict check | `npm --prefix apps/web run typecheck` | **PASS** | `tsc --noEmit` exited `0` |
| ESLint | `npm --prefix apps/web run lint` | **PASS** | `0` errors, `0` warnings |
| Unit & API route tests | `npm --prefix apps/web run test` | **PASS** | `11` files, `48/48` Vitest tests passed |
| MQTT POC regression tests | `npm --prefix tools/mqtt-poc test` | **PASS** | `8/8` tests passed |
| Production Next.js build | `npm --prefix apps/web run build` | **PASS** | `0` errors; all Phase 01–03 routes compiled cleanly |
| Playwright E2E (`1280x800` & `360x800`) | `npm --prefix apps/web run test:e2e -- --workers=1` | **PASS** | `14/14` `ok` across desktop & `360px` mobile |
| ESP32 DHT + LED ACK firmware compile | `arduino-cli compile --fqbn esp32:esp32:esp32 firmware/esp32/flux_esp32_dht_led` | **PASS** | `1,053,372` bytes flash (`80%`), `50,000` bytes RAM (`15%`) |

### 2.2 Live Cloud & Two-User Verification Checks
| Check | Command | Status | Observed Output |
|---|---|---|---|
| Remote Phase 03 SQL RLS & Command/ACK Test | `supabase db query --remote --file supabase/tests/rls_verification_phase03.sql --yes` | **PASS** | Executed cleanly inside `BEGIN ... ROLLBACK` on `moqgxqtnbjxplapkuwxl` |
| Live Two-User Phase 03 Command, EMQX REST, ACK & Realtime Isolation | `node --env-file=tools/.env tools/supabase-verify/verify-phase03.mjs` | **PASS** | Pending (`403`) & offline (`409`) guards, command dedup, live EMQX REST `202` publish, `ingest-ack` (`401`/`403`/`200`/duplicate ACK), `device_state` reported update, private Realtime ACK to User A, `0` rows/events leaked to User B, clean teardown |
| Phase 02 Regression Integration | `node --env-file=tools/.env tools/supabase-verify/verify-phase02.mjs` | **PASS** | Full Phase 02 two-user RLS, ingestion, and Realtime checks passed |
| Phase 01 MQTT POC & Supabase RLS Regressions | `verify-mqtt-poc.mjs` + `verify-rls.mjs` | **PASS** | Full Phase 01 regression passed cleanly |

### 2.3 Pending Manual Cloud & Hardware Verification
| Item | Status | Required Action |
|---|---|---|
| **EMQX Cloud ACK Forwarding Rule (`flux/v1/devices/+/ack`)** | **PENDING** | Configure the 4th Serverless rule in EMQX Cloud Console (`flux/v1/devices/+/ack` → `/ingest-ack`, per `docs/SETUP.md` §7B). |
| **Physical ESP32 LED Actuator & ACK Hardware Test** | **PENDING** | Add a `led` (`boolean`, direction `command`) datastream on `ESP32 Lab Node 01`, enter Wi-Fi credentials in gitignored `firmware/esp32/flux_esp32_dht_led/secrets.h`, flash `flux_esp32_dht_led.ino`, toggle the LED in FLUX UI (`http://localhost:3000`), and verify physical LED + `Acknowledged` status. |
| **GitHub Push / Production Vercel Merge** | **PENDING** | Ready on `feat/phase-03-monitoring-control`; ensure `EMQX_REST_API_URL`, `EMQX_REST_API_KEY`, and `EMQX_REST_API_SECRET` are set in Vercel server env vars before merging to `main`. |
