# FLUX — Phase 05 Specification: Developer Tools, Arduino SDK & Virtual Simulator

**Status:** Active Implementation Phase  
**Branch:** `feat/phase-05-developer-tools`  
**Prerequisite:** Phase 04 Verified & Merged to `main` (`e2ce2d5`)  
**Initial Infrastructure Budget:** ₹0 / $0 (Supabase Free, EMQX Cloud Serverless `$0` spend limit, Vercel Hobby non-commercial testing)

---

## 1. Scope (Phase 05A – 05D)

Phase 05 delivers the developer experience and protocol onboarding layer defined in `docs/PRD.md`:

| Sub-phase | Scope |
|---|---|
| **5A Events Schema, Triggers & `ingest-log`** | `public.events` table (`telemetry`, `status`, `command`, `ack`, `log`, `system`) with strict tenant RLS (`is_project_member` reads, zero browser writes), sanitized PostgreSQL event capture triggers (consuming zero extra EMQX rules), 7-day retention (`prune_expired_events(7)` via `pg_cron`), `supabase_realtime` publication, and `ingest-log` Edge Function (`flux/v1/devices/{id}/logs`). |
| **5B FLUX Arduino SDK (`FluxClient`)** | Standard Arduino library under `firmware/sdk/FluxClient/` (`library.properties`, `keywords.txt`, `src/FluxClient.h`, `src/FluxClient.cpp`) implementing `begin()`, `loop()`, `setPublishInterval()`, `publishBatch()`, `onCommand()`, and `log()` with TLS validation, NTP UTC sync, exponential backoff with jitter, command expiry & dedup, and beginner examples (`FluxSyntheticQuickstart`, `FluxDhtLedNode`). |
| **5C Developer Event Console** | `/app/projects/[id]/console` + `GET /api/v1/projects/[id]/events` with live Realtime event stream, device/type/severity filters, pause/resume toggle, JSON payload inspector, and zero-secret redaction. |
| **5D Virtual Device Simulator & Onboarding Docs** | Headless Node.js MQTTS simulator (`tools/device-simulator/flux-simulator.mjs`) + in-Console MQTTS Quick-Test runner for `virtual_simulator` devices (`Simulated` badge, configurable `>= 10s` interval, command/ACK simulation, LWT disconnect simulation) + updated `/docs` beginner quickstart. |

### Explicitly Out of Scope (Deferred to Phase 06+)
- Secure OTA firmware updates and browser WebSerial USB flashing.
- Alert rules, schedules, notifications, AI-assisted insights (Phase 06).
- Final public UX redesign, public signup, and commercial plans (Phase 07).

---

## 2. Zero-Cost & Free-Tier Guardrails

- **EMQX Cloud Serverless 4-Rule Ceiling:** EMQX Serverless Free allows up to 4 rules (currently used by `poc-emqx-webhook`, `ingest-telemetry`, `ingest-status`, and `ingest-ack`). Phase 05 records sanitized `telemetry`, `status`, `command`, and `ack` events directly in PostgreSQL triggers so Console streaming adds **0** extra EMQX rules or Edge Function invocations.
- **Configurable Publish Interval Floor:** Both `FluxClient::setPublishInterval()` and `tools/device-simulator` clamp intervals to **`>= 10s` (default `60s`)** to protect Supabase 500k/mo Edge calls and EMQX 1M/mo connection minutes.
- **No Credential Exposure:** Neither `public.events` nor `/api/v1/projects/[id]/events` ever persists or echoes MQTT passwords, REST keys, or webhook tokens.
