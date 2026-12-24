# FLUX — Phase 03 Specification: Monitoring & Actuator Control

**Status:** Active Implementation Phase  
**Branch:** `feat/phase-03-monitoring-control`  
**Prerequisite:** Phase 02 Complete & Merged to `main` (`a4b13e9`)  
**Initial Infrastructure Budget:** ₹0 / month (Supabase Free, EMQX Cloud Serverless `$0` spend limit, Vercel Hobby non-commercial testing)

---

## 1. Scope (Phase 03A – 03D)

Phase 03 completes the closed-loop IoT monitoring and actuator control workflow specified in `docs/PRD.md`:

| Sub-phase | Scope |
|---|---|
| **3A Database & RLS** | Versioned migration adding `public.commands` and `public.dashboards`, extending `public.usage_daily` (`command_events`, `ack_events`), strict RLS (`is_device_member` / `is_project_member`), server-only command dispatch & ACK RPCs (`create_device_command`, `mark_device_command_dispatch`, `ingest_command_ack`, `expire_overdue_commands`), `supabase_realtime` publication on `commands`, and non-destructive SQL RLS verification. |
| **3B APIs & ACK Ingestion** | `GET /api/v1/devices/[id]/telemetry` (`1h`, `24h`, `7d` bounded history + min/max/avg); `GET/POST /api/v1/devices/[id]/commands` + `GET /api/v1/commands/[id]` backed by server-only EMQX REST v5 publish (`POST /api/v5/publish`, `retain: false`); `GET/POST/PATCH/DELETE /api/v1/projects/[id]/dashboards`; deployed `supabase/functions/ingest-ack` Edge Function (`flux/v1/devices/{device_id}/ack`). |
| **3C Monitoring & Control UI** | Responsive SVG blueprint historical telemetry charts (`1H`, `24H`, `7D`, hover inspect, min/max/avg); Actuator Control & ACK Lifecycle panel (requested vs. reported state, boolean toggle / slider / text dispatch, live Realtime `commands` + `device_state` tracking, automatic timeout handling, offline/pending/archived safeguards); Project Monitoring Dashboard routes `/app/projects/[id]/dashboards` and `/app/projects/[id]/dashboards/[dashboardId]`. |
| **3D ESP32 Actuator Firmware** | Arduino IDE-compatible `firmware/esp32/flux_esp32_dht_led/` sketch subscribing to `flux/v1/devices/{device_id}/commands`, enforcing UTC expiration & `command_id` deduplication, toggling low-voltage onboard LED GPIO, and publishing canonical execution ACKs to `flux/v1/devices/{device_id}/ack`. |

### Explicitly Out of Scope (Deferred to Phase 04+)
- Dashboard Studio drag-and-drop / resize grid editor (`widgets` table, `/edit` mode) & CSV export (Phase 04).
- Virtual Device Simulator UI, Developer Event Console (`Console`), and FLUX Arduino SDK / Library Manager submission (Phase 05).
- Alert rules, schedules, notifications, and public signup (Phase 06–07).

---

## 2. Closed-Loop Command & ACK Architecture

```mermaid
sequenceDiagram
  participant UI as FLUX Browser UI
  participant API as Next.js Server (/api/v1/devices/[id]/commands)
  participant DB as PostgreSQL (commands + device_state)
  participant EMQX as EMQX Serverless REST / MQTTS
  participant ESP32 as ESP32 Firmware
  participant ACK as Edge Function (ingest-ack)

  UI->>API: POST command (channel, value, ttl=30s)
  API->>DB: RPC create_device_command (auth, provisioned, online, bounds, quota)
  DB-->>API: command_id (status = queued)
  API->>EMQX: POST /api/v5/publish (flux/v1/devices/{id}/commands, qos=1, retain=false)
  EMQX-->>ESP32: MQTT Command JSON
  API->>DB: RPC mark_device_command_dispatch (status = published)
  ESP32->>ESP32: Verify expires_at & dedup command_id -> Drive GPIO LED
  ESP32->>EMQX: PUBLISH flux/v1/devices/{id}/ack (status = executed, reported_value)
  EMQX->>ACK: HTTP POST + Bearer Secret + Trusted Metadata
  ACK->>DB: RPC ingest_command_ack (acknowledged + update device_state)
  DB-->>UI: Private RLS Realtime update (commands + device_state)
```

---

## 3. Zero-Cost Guardrails & EMQX Rule Budget

- **EMQX Cloud Serverless Free Rule Allowance:** Max 4 rules. Existing rules occupy 3 slots (`poc-emqx-webhook`, `ingest-telemetry`, `ingest-status`); adding `flux/v1/devices/+/ack` → `/ingest-ack` uses the 4th slot while keeping Phase 01 POC intact.
- **No Retained Commands:** Broker REST publishes enforce `retain: false`, `qos: 1`, and a `5s–300s` TTL (`30s` default). Offline or stale devices fail closed (`409 DEVICE_OFFLINE`) before publishing.
- **Global Daily Quota:** `create_device_command` and `ingest_command_ack` share the `12,000` events/day global budget in `usage_daily`.
- **Bounded History:** `GET /api/v1/devices/[id]/telemetry` strictly limits window to `<= 7 days` (`1h`, `24h`, `7d`) and caps returned raw/downsampled series points (`<= 180` chart points per channel).
