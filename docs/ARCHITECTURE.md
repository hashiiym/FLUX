# FLUX — Architecture & Security Specification

**Status:** Phase 02 Core Engine Implemented (`feat/phase-02-iot-core`)  
**Architecture Direction:** Multi-tenant, event-driven IoT infrastructure at ₹0/month initial budget.

---

## 1. Repository Mapping

The repository uses a lightweight monorepo structure ready for incremental phase delivery:

| Path | Purpose | Phase |
|---|---|---|
| `apps/web/` | Next.js App Router web app (TypeScript, Tailwind, Supabase SSR) | 01+ |
| `apps/web/public/brand/` | Supplied FLUX SVG/PNG logos, favicons, and `brand-tokens.css` | 01 |
| `supabase/migrations/` | Versioned PostgreSQL schema & RLS migrations | 01+ |
| `supabase/tests/` | SQL-level RLS isolation & role escalation verification scripts | 01+ |
| `supabase/functions/` | Edge Functions (`poc-emqx-webhook`, `ingest-telemetry`, `ingest-status`, `ingest-ack`) | 01–03+ |
| `firmware/esp32/` | Documented ESP32 MQTTS firmware (`flux_esp32_synthetic`, `flux_esp32_dht_led`, `dht`) | 02–03+ |
| `tools/device-simulator/` | Reserved for virtual device simulator | 05 |
| `tools/mqtt-poc/` | Isolated Phase 01 EMQX Serverless TLS/ACL/webhook/revocation POC scripts | 01 |
| `tools/supabase-verify/` | Non-destructive live two-user RLS, ingestion & Realtime verification scripts | 01–02+ |
| `docs/` | Canonical PRD, Phase specs, Design System, Architecture, Setup & Reports | 01+ |

*Note: Original root files (`FLUX-PRD.md`, `FLUX-Phase-01.md`, `FLUX-Logo-Pack/`) are preserved alongside their canonical `docs/` and `apps/web/public/brand/` mappings.*

---

## 2. Phase 01 System Architecture

```mermaid
flowchart LR
  User["User Browser (360px+ Responsive UI)"] -->|HTTPS / SSR Cookies| Next["Next.js App Router (apps/web)"]
  Next -->|"@supabase/ssr + Publishable Key"| SupaAuth["Supabase Auth"]
  Next -->|"Authenticated RLS Queries"| SupaDB[("PostgreSQL + Row Level Security")]
  POC["tools/mqtt-poc (Isolated Test Only)"] -.->|"MQTT over TLS 1.2/1.3 (Pending External Config)"| EMQX["EMQX Cloud Serverless ($0 Limit)"]
```

### Key Architectural Decisions
1. **Server-Side Session Verification**: Next.js middleware refreshes Supabase SSR session cookies, and Server Components / Route Handlers always verify user identity with `supabase.auth.getUser()` rather than trusting unverified cookie claims.
2. **Fail-Safe Environment Handling**: If `NEXT_PUBLIC_SUPABASE_URL` or `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` are missing, public routes (`/`, `/docs`) continue rendering cleanly, while auth/workspace routes fail closed with a safe, actionable configuration message and never expose stack traces or keys.
3. **Database-First Multi-Tenancy**:
   - `profiles`, `projects`, `project_members` enforce strict tenant boundaries at the PostgreSQL layer.
   - `projects` creation atomically assigns the creator as `owner` in `project_members` via an `AFTER INSERT` security-definer trigger (`handle_new_project`), preventing partial states or forged owner records.
   - Non-recursive `SECURITY DEFINER` membership helper functions (`is_project_member`, `is_project_owner`) with locked `search_path = public` prevent infinite RLS recursion while denying anonymous access and cross-user reads/writes.
   - Direct client mutations on `project_members` are denied in Phase 01 to prevent role escalation until editor/viewer workflows are explicitly implemented and tested in a future phase.

---

## 3. Authentication & Onboarding Policy

- **Initial Operating Mode**: Invite-only onboarding.
  - At the Supabase Auth layer, disable public self-signup (`Enable sign ups = OFF`) and invite beta users via Supabase Auth Admin / Dashboard invitations, **or** configure `FLUX_INVITE_CODE` on the Next.js server so `/signup` requires a valid server-side invite code before calling `auth.signUp`.
  - `/auth/callback` handles email verification, invite links, and password recovery code exchange (`exchangeCodeForSession`) with strict relative-path sanitization on `next`.
  - Future public signup transition requires: CAPTCHA/bot protection, custom SMTP delivery, per-user/global quotas, and verified abuse guardrails.

---

## 4. Provider Free-Tier Reference & Zero-Spend Constraints

| Provider | Free Tier Baseline (Researched 2026) | Guardrails & Notes |
|---|---|---|
| **Supabase Free** | 500 MB DB, 500k Edge Function invocations/mo, 50k MAU, 1 GB storage, 5 GB egress | Projects pause after 7 days of inactivity; default built-in auth SMTP is strictly rate-limited (configure custom SMTP before scaling); no PITR backups on Free. |
| **EMQX Cloud Serverless** | 1M session minutes/mo, 1 GB traffic/mo, 1M rule actions/mo, max 1,000 concurrent connections | Configure a strict `$0` spend limit so deployment pauses instead of billing. Built-in Authn/ACL supports up to 2,000 entries. Max 4 rules / 2-4 actions on Serverless. |
| **Vercel Hobby** | Non-commercial testing/hobby deployments only | Commercial deployment is prohibited on Hobby; switch to eligible plan/host before commercial launch. |

---

## 5. Isolated MQTT Proof of Concept (Phase 01 Scope)

Before Phase 02 device provisioning begins, `tools/mqtt-poc/` validates EMQX Cloud Serverless security assumptions on isolated test topics (`flux/poc/{device_id}/telemetry`, `flux/poc/{device_id}/commands`) with **no production persistence**:
1. TLS 1.2/1.3 connection with CA verification (`rejectUnauthorized: true`).
2. Unique per-device username/password authentication (anonymous disabled).
3. Username-bound deny-by-default ACLs preventing cross-device publish/subscribe and wildcard abuse.
4. Authenticated HTTP forwarding rule payload inspection (trusted broker clientid/username metadata, not trusting payload IDs).
5. Server-side REST API publish to device command topic (`POST /api/v5/publish`).
6. Credential revocation verification: disabling/deleting credentials rejects reconnection immediately; already-connected devices may require explicit administrative disconnection (client kick) in addition to credential revocation.

## 6. Phase 02 IoT Core Architecture

```mermaid
flowchart LR
  Device["ESP32 Firmware (TLS CA + NTP + LWT)"] <-->|"MQTTS :8883 (flux/v1/devices/{id}/...)"| EMQX["EMQX Cloud Serverless ($0 Limit)"]
  EMQX -->|"HTTPS POST + Bearer Secret + clientid/username"| EF["Edge Functions: ingest-telemetry / ingest-status"]
  EF -->|"service_role Transactional RPC"| PG[("PostgreSQL + Strict RLS")]
  PG -->|"Tenant-Authorized Realtime + Bounded Poll"| Next["Next.js Device & Datastream UI"]
```

### Key Phase 02 Security & Reliability Guarantees
1. **Provider-Independent Provisioning Adapter (`manual_admin`):** Because EMQX Cloud Serverless deployment API keys return `HTTP 403` on auth/ACL management endpoints, `EmqxManualAdminProvisioningAdapter` generates unique per-device MQTT credentials, shows the secret once, enforces `pending` on creation/rotation, and promotes a device to `provisioned` only after `verify-broker-credentials` succeeds against live MQTTS (`8883`).
2. **Trusted Broker Identity Verification:** `ingest-telemetry` and `ingest-status` validate `FLUX_EMQX_WEBHOOK_SECRET` (constant-time), enforce a `4,096`-byte ceiling and `+5 min / -7 day` UTC window, extract `device_id` strictly from `flux/v1/devices/{device_id}/(telemetry|status)`, cross-check payload `device_id` if present, and match the EMQX-injected `username` (`clientid` fallback) against `devices.mqtt_username` inside `service_role` RPCs.
3. **Database Integrity & Capacity Guardrails:**
   - `devices`, `datastreams`, `telemetry`, `device_state`, and `usage_daily` enable strict RLS; `anon` and `authenticated` have zero direct writes on `telemetry`, `device_state`, or `usage_daily`.
   - Advisory-locked triggers enforce a maximum of **5 active global devices** and **16 datastreams per device**.
   - `UNIQUE (device_id, message_id)` enforces idempotency; `device_state` updates monotonically (`EXCLUDED.recorded_at >= device_state.recorded_at`) so out-of-order messages cannot regress live state.
   - `prune_expired_telemetry(7)` enforces 7-day raw telemetry retention.
4. **Private Realtime Authorization:** `devices` and `device_state` are published to `supabase_realtime` and filtered by authenticated tenant RLS (`is_device_member`), paired with `prefers-reduced-motion`-safe UI indicators and bounded polling fallback.

## 7. Phase 05 Developer Tools & Event Console Architecture

1. **Zero-Cost Event Pipeline (`public.events`):** Because EMQX Cloud Serverless Free caps data integration rules at **4 slots** (used by `poc-emqx-webhook`, `ingest-telemetry`, `ingest-status`, and `ingest-ack`), PostgreSQL triggers (`trg_events_on_telemetry`, `trg_events_on_command`, `trg_events_on_device_status`) automatically record sanitized summaries into `public.events` without consuming additional broker rules or Edge Function invocations. An independent `ingest-log` Edge Function (`flux/v1/devices/{device_id}/logs`) is also deployed for dedicated device diagnostic logs.
2. **Event Console Security & Retention:** `public.events` enables strict RLS (`is_project_member` reads only; direct browser writes revoked) and recursive secret-key redaction in `apps/web/src/lib/phase05-validation.ts`. `prune_expired_events(7)` enforces 7-day retention via daily `pg_cron`.
3. **FLUX Arduino SDK (`firmware/sdk/FluxClient/`) & Simulator:** `FluxClient` wraps Wi-Fi/NTP UTC time, TLS root CA (`WiFiClientSecure`), canonical telemetry batching, non-blocking `loop()`, UTC `expires_at` + 16-entry `command_id` ring deduplication, automatic ACKs, and a free-tier minimum `>= 10s` publish interval. `tools/device-simulator/flux-simulator.mjs` and the `/api/v1/projects/[id]/simulator` burst route restrict browser simulation strictly to `hardware_type = 'virtual_simulator'` devices over live MQTTS (`8883`).

## 8. Phase 06 Automation, Schedules & Deterministic Insights Architecture

1. **Zero-Cost Synchronous Rule Evaluation:** `public.automation_rules` (`telemetry_threshold`, `device_offline`, `cooldown_seconds >= 60`, max 10 rules/project) is evaluated synchronously inside PostgreSQL triggers (`trg_evaluate_rules_on_telemetry` on `public.telemetry` and `trg_evaluate_rules_on_device_status` on `public.devices`). Triggered alerts insert into `public.alert_events` (RLS `SELECT` only + checked `acknowledge_alert_event` RPC, 30-day `pg_cron` retention `flux_prune_expired_alerts_daily`, Realtime enabled) and sanitized `public.events` without consuming additional Edge Functions or EMQX rule slots.
2. **Safety-Guarded Command Schedules (`public.device_schedules`):** Enforces a minimum 5-minute interval floor, max 5 schedules/project, cross-project command-channel guards, and mandatory `safety_acknowledged = true` consent. Schedule dispatches delegate directly to `issueDeviceCommand()` (preserving offline checks, expiry TTL, deduplication, and EMQX REST credentials).
3. **Deterministic Usage & Operational Intelligence (`FR-13`):** Computes daily global quota saturation warnings (`>= 80%` threshold against `usage_daily`), command ACK reliability %, offline/stale counts, and critical alert diagnostics purely in SQL/TypeScript with ₹0 external AI API cost.

## 9. Phase 08 Onboarding & Browser USB Flashing Architecture

1. **Zero-Secret Shared Firmware Binaries (`firmware/webflash/flux_wroom_universal/`):** Pre-compiled `ESP32-WROOM` (`merged.bin`) images live under `apps/web/public/firmware/esp32-wroom/v0.8.0/` with a SHA-256 `manifest.json`. Zero Wi-Fi or MQTT credentials are compiled into static firmware binaries.
2. **Client WebSerial Flashing (`esptool-js`) & NVS Provisioning (`apps/web/src/lib/webflash.ts`):** Validates ROM chip identity (`ESP32` vs unsupported `S3`/`C3`/`ESP8266`), rejects `.ino` source files, verifies ESP magic byte `0xE9` & SHA-256 integrity in-browser, requires overwrite confirmation, flashes over USB WebSerial, and writes Wi-Fi + Root CA + MQTT credentials strictly over local USB Serial (`115200` baud) directly to ESP32 NVS `Preferences`.
3. **Guided 7-Step Setup Wizard (`/app/onboarding`):** Orchestrates project setup, Physical vs Virtual device selection, provisioning + recommended datastreams, Browser USB or Arduino IDE (`FluxClient 0.1.0`) setup, connection testing, live Realtime first-reading verification, and 1-click Starter Dashboard creation.

## 10. Phase 09 Platform Studio, Firmware Companion, Templates & Smart Automations

1. **Per-User First-Time Tour (`public.profiles.onboarding_state`):** Tracks onboarding & welcome-tour lifecycle cleanly per authenticated user without keeping a permanent `Setup Wizard` sidebar tab; guided onboarding stays accessible via **Add device**, **Help & Docs**, and resume banners.
2. **Local FLUX Companion (`tools/flux-companion/server.mjs`):** Loopback-only (`127.0.0.1:41935`) Arduino CLI & Windows `.NET SerialPort` bridge with strict origin allowlist, constant-time pairing token verification, `esp32:esp32:esp32` FQBN allowlist, isolated temporary compile folders, password masking, and overwrite confirmation. No arbitrary user code ever executes on FLUX cloud servers.
3. **Expanded Studio Widgets & Reusable Templates (`20261225000012`):** Supports 21 widget types (`rgb_control`, `joystick`, `numeric_input`, `vertical_slider`, `dropdown`, `segmented`, `momentary`, `led_indicator`, `progress_bar`, `multi_chart`, `event_list`, `data_table`), multi-channel binding verification inside `enforce_widget_limit_and_binding()`, tenant-isolated `public.device_templates` copy-on-instantiate blueprints, and dashboard duplication.
4. **Intelligent Automations, History & Preferences (`20261225000013`):** Adds hysteresis deadbands, duplicate suppression, condition-to-action queued/dispatched actuator commands (`automation_executions`), schedule timezones & explicit execution mode tracking (`manual` vs `cron_dispatch`), per-user `notification_preferences`, header Alert Bell, and installable PWA `manifest.webmanifest`.
