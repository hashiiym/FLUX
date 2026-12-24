# FLUX — Phase 02 Specification: IoT Core Engine

**Status:** Active Implementation Phase  
**Branch:** `feat/phase-02-iot-core`  
**Prerequisite:** Phase 01 Complete (`396d017` on `main`)  
**Initial Infrastructure Budget:** ₹0 / month (Supabase Free, EMQX Cloud Serverless `$0` spend limit, Vercel Hobby)

---

## 1. Scope (Phase 02A – 02F)

Phase 02 transforms FLUX from a project workspace foundation into a multi-tenant IoT core engine supporting device registration, typed datastreams, authenticated MQTT-to-HTTPS telemetry/status ingestion, monotonic latest state, live connectivity indicators, and ESP32 reference firmware.

| Sub-phase | Scope |
|---|---|
| **2A Database Foundation** | Migrations for `devices`, `datastreams`, `telemetry`, `device_state`, `usage_daily`; strict RLS; atomic global/device capacity triggers; idempotent ingestion & retention SQL RPCs; non-destructive two-user RLS verification. |
| **2B Device Manager & Provisioning** | `/app/projects/[id]/devices` and `/app/projects/[id]/devices/[deviceId]`; device CRUD, archive, revoke, credential rotation; provider-independent provisioning adapter (`manual_admin` + live MQTTS credential/ACL verification before marking `provisioned`). |
| **2C Datastream Management** | `/app/projects/[id]/datastreams`; `integer`, `float`, `boolean`, `string` channels; units, min/max bounds, defaults; `telemetry`/`command`/`reported_state` directions; enable/disable; max 16/device. |
| **2D Production Ingestion** | Supabase Edge Functions `ingest-telemetry` and `ingest-status` on `flux/v1/devices/{device_id}/{telemetry\|status}`; bearer auth; trusted broker metadata; 4 KB cap; 16-metric cap; type/range/direction validation; UTC clock-skew check; deduplication; monotonic state; 7-day retention; preserves Phase 01 `poc-emqx-webhook`. |
| **2E Latest State & Connectivity** | Live values on device detail page; `pending` / `online` / `stale` / `offline` / `revoked` indicators; heartbeat & LWT handling; private tenant-authorized Supabase Realtime updates + bounded polling fallback; honest empty/error/disconnected states. |
| **2F ESP32 Reference Firmware** | Documented PlatformIO/Arduino firmware under `firmware/esp32/` (synthetic sensor example + DHT11/DHT22 hardware example) with Wi-Fi, TLS CA trust, NTP UTC sync, per-boot `message_id`, LWT, exponential backoff with jitter, and hardware verification procedure. |

### Explicitly Out of Scope (Deferred to Phase 03+)
- Historical telemetry charts (`Recharts`), CSV export, and Dashboard Studio drag/drop widgets (Phase 03–04).
- Actuator command publishing UI and ACK lifecycle (`send-command`, `ingest-ack`) (Phase 03).
- Virtual device simulator UI and Developer Event Console (Phase 05).
- Rules/notifications/AI insights and public signup (Phase 06–07).

---

## 2. Architecture

```mermaid
flowchart LR
  ESP["ESP32 / Reference Firmware"] <-->|"MQTTS :8883 (TLS + Per-Device ACL)"| EMQX["EMQX Cloud Serverless ($0 Limit)"]
  EMQX -->|"HTTPS POST + Bearer Secret + Trusted Metadata"| EF["Edge Functions: ingest-telemetry / ingest-status"]
  EF -->|"service_role Transactional RPC"| PG[("PostgreSQL + Strict RLS")]
  PG -->|"Tenant-Scoped RLS Realtime"| WEB["FLUX Web App (/app/projects/[id]/devices/[deviceId])"]
```

### Security & Provisioning Decisions
1. **EMQX Serverless Admin API Constraint:** Phase 01 verified that EMQX Serverless Deployment API keys return `HTTP 403` on `/api/v5/authentication` and `/api/v5/authorization/sources`. Therefore, `DeviceProvisioningAdapter` implements an administrator-assisted provisioning flow:
   - New or rotated device credentials start in `pending` state.
   - A one-time strong MQTT password is generated server-side and displayed once (never persisted in plaintext in PostgreSQL).
   - A device only transitions from `pending` to `provisioned` after the server executes a real MQTTS (`8883`) authentication + topic ACL check (`verify-broker-credentials`) confirming the broker credentials and `flux/v1/devices/{device_id}/...` ACLs are active.
2. **No Browser Writes to Telemetry or State:** `anon` and `authenticated` roles have zero `INSERT`/`UPDATE`/`DELETE` privileges on `telemetry`, `device_state`, and `usage_daily`. Only `service_role` inside authenticated Edge Functions executes `ingest_telemetry_batch` and `ingest_device_status`.
3. **UTC Clock-Skew Policy:** Payloads with `timestamp` more than `5 minutes` in the future or older than `7 days` are rejected (`INVALID_TIMESTAMP`), preventing future-dated records from poisoning monotonic `device_state` comparisons.

---

## 3. Zero-Cost & Capacity Guardrails

| Guardrail | Limit | Enforcement Point |
|---|---|---|
| Invited beta users | Up to 5 | Supabase Auth (`disable_signup=true`) |
| Active devices globally | 5 non-revoked/non-archived devices | PostgreSQL `pg_advisory_xact_lock` trigger (`enforce_device_capacity`) |
| Datastreams per device | 16 | PostgreSQL `pg_advisory_xact_lock` trigger (`enforce_datastream_limit`) + Zod |
| Publishing interval | Default 60s; min 10s | PostgreSQL `CHECK (telemetry_interval_seconds BETWEEN 10 AND 86400)` + Zod |
| Max payload / batch | 4,096 bytes / 16 keys | Edge Function pre-DB guard (`413` / `400`) |
| Daily global Edge budget guard | 12,000 batches/day (~360k/mo < 500k Supabase Free limit) | `usage_daily` atomic quota check inside RPC (`429`) |
| Raw telemetry retention | 7 days | `prune_expired_telemetry(7)` RPC + bounded queries |

---

## 4. Milestones & Acceptance Criteria

- **M1 (2A):** Migration applied without disrupting Phase 01 tables; `rls_verification_phase02.sql` and live two-user RLS checks pass for `devices`, `datastreams`, `telemetry`, `device_state`, `usage_daily`.
- **M2 (2B–2C):** Device & Datastream pages work on desktop and `360px` mobile; capacity limits (5 global devices, 16 datastreams/device) enforced; `pending` cannot ingest until verified `provisioned`.
- **M3 (2D–2E):** `ingest-telemetry` and `ingest-status` deployed and verified for auth, spoofing denial, validation, idempotency, out-of-order protection, and live Realtime/polling UI updates while Phase 01 `poc-emqx-webhook` remains green.
- **M4 (2F & Audit):** ESP32 synthetic + DHT11/DHT22 reference firmware documented and build-ready; all Phase 01 + Phase 02 automated checks pass; `docs/PHASE_02_REPORT.md` records PASS/FAIL/PENDING honestly (physical ESP32 hardware test marked `PENDING` unless physically connected and verified).

---

## 5. Key Risks & Mitigations

- **Edge Function Quota Exhaustion:** Enforced early in Edge Functions (secret, size, topic regex before DB RPC) plus EMQX rule topic filtering (`flux/v1/devices/+/telemetry` and `status`) and `usage_daily` daily cap.
- **Clock Drift on Microcontrollers:** Firmware syncs UTC via NTP before publishing; ingestion rejects unreasonable future timestamps (`> +5 min`) and expired timestamps (`> 7 days`).
- **Stale vs Offline Confusion:** Connectivity uses both explicit LWT/status (`last_status`) and `last_seen_at` age against `heartbeat_timeout_seconds` (default `180s` at `60s` interval) to clearly distinguish `pending`, `online`, `stale`, `offline`, and `revoked`.
