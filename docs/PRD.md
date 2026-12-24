# FLUX — Product Requirements Document

**Version:** 1.1 | **Date:** 18 December 2026 | **Status:** Proposed implementation baseline  
**Target release:** FLUX Core v0.1 (limited non-commercial beta)  
**Product owner:** Muhammed Hashim CH  
**Tagline:** Where hardware meets software.  
**Positioning:** IoT infrastructure for everyone.  
**Initial infrastructure budget:** ₹0/month, subject to provider limits.

This revision consolidates the earlier PRD, public multi-user architecture, Thermal brand identity and industrial blueprint landing-page redesign. It supersedes the previous teal palette and gradient-led hero. `PHASE_01.md` defines the active implementation scope; later requirements in this PRD are not authorization to build them now. This is a specification, not a claim of deployed functionality.

## 01. Executive summary

FLUX is a hardware-agnostic IoT development platform for connecting devices, receiving telemetry, controlling actuators and creating reusable monitoring dashboards. The platform removes the need to develop separate websites, databases and communication infrastructure for each project. It is designed for independent users, students, makers, engineers and researchers, not only the founder. Users own separate projects, devices, channels and dashboards on a shared, isolated infrastructure.

## 02. Problem, users and outcomes

IoT development is fragmented across firmware, network communication, data storage, dashboards, remote control and debugging. Blynk, Arduino Cloud and ThingsBoard demonstrate the value of reusable infrastructure; FLUX focuses on a coherent engineering workflow, approachable onboarding and extensibility rather than claiming the basic concept is novel.

| Audience | Main job to be done |
|---|---|
| Students and makers | Connect a prototype and demonstrate it without writing a custom web app |
| Electronics engineers | Monitor and control embedded systems with clear device state |
| Researchers | Inspect, retain and export experimental data |
| Educators | Conduct repeatable hardware workshops |
| Small teams (future) | Collaborate on devices and projects securely |

Success means a new user can create a project, register an ESP32, map telemetry, build a dashboard and issue an acknowledged command without building a separate backend. FLUX should be portable, developer-friendly, secure and usable on mobile and desktop.

## 03. Product scope and release strategy

| Module | Priority / delivery |
|---|---|
| Brand, landing, authentication, independent workspace, project CRUD | P0 / Phase 01 |
| TLS MQTT validation, tenant/topic isolation | P0 / Phase 01 proof of concept |
| Device provisioning, datastreams, ingestion, latest state and connectivity | P0 / Phase 02 |
| Live values, historical charts, authorized actuator commands and ACKs | P0 / Phase 03 |
| Widget editor, layouts, telemetry explorer and CSV export | P1 / Phase 04 |
| Virtual devices, reference firmware, developer console and SDK | P1 / Phase 05; SDK only after protocol stability |
| Rules, notifications and AI-assisted insights | P2 / Phase 06 |
| Public rollout, team features, scale and audits | P2 / Phase 07 |

Core v0.1 targets the foundational monitoring/control workflow and configurable dashboards, with a small invited beta. Phase 05 developer tooling may follow incrementally. OTA, native mobile apps, marketplace, payments, industrial safety certification and additional wireless gateways are outside initial scope. Public registration is a product goal; invite-only is the initial operating mode, not a single-user architecture. Do not open signup until abuse prevention, email delivery, self-service or controlled provisioning, quotas, security tests and hosting terms are adequate.

## 04. Information architecture

| Route | Purpose | Phase |
|---|---|---|
| `/` | Public landing | 01 |
| `/login`, `/signup` | Authentication / invitation onboarding | 01 |
| `/forgot-password`, `/reset-password`, `/auth/callback` | Recovery and callback | 01 |
| `/app` | Personal workspace overview | 01 |
| `/app/projects` | Project list and management | 01 |
| `/app/projects/[id]` | Project overview | 01 |
| `/app/settings` | Profile, appearance and account | 01 |
| `/docs` | Getting started and setup docs | 01 |
| `/app/projects/[id]/devices` | Devices | 02 |
| `/app/projects/[id]/devices/[deviceId]` | Device details | 02 |
| `/app/projects/[id]/datastreams` | Channel configuration | 02 |
| `/app/projects/[id]/dashboards/[dashboardId]` | Monitoring/control | 03–04 |
| `/app/projects/[id]/dashboards/[dashboardId]/edit` | Dashboard Studio | 04 |
| `/app/projects/[id]/telemetry` | Historical explorer | 04 |
| `/app/projects/[id]/console` | Developer console | 05 |
| `/app/projects/[id]/settings` | Project configuration | 01+ |

Future pages should be omitted or explicitly marked upcoming. No nonfunctional controls disguised as working features.

## 05. Functional requirements

| ID | Requirement | Acceptance criteria |
|---|---|---|
| FR-01 | Supabase Auth: email login, invite onboarding, verification, recovery, logout, sessions and profile | Server protects routes; signup policy enforced at provider/server, not just UI; valid sessions persist; invalid sessions handled safely |
| FR-02 | Project CRUD: create, list, search, rename, describe, archive, delete with confirmation | Database persists after refresh; project owner/member checks; atomic creation of owner membership; archived projects reject control operations |
| FR-03 | Device registration: UUID, name, hardware, credential metadata, provisioning, last-seen, firmware and interval | Unique revocable credentials; independent ACL; pending vs provisioned state; initial admin manual provisioning if management API limited |
| FR-04 | Datastreams: unique per-device keys, label, type, direction, unit, bounds, default and enabled state | Integer, float, bool and string; telemetry/command/reported-state directions; reject invalid or unauthorized values |
| FR-05 | Batched telemetry via authenticated MQTT-to-HTTPS pipeline | Valid data reaches correct tenant; duplicate message IDs do not add records; old values cannot replace newer ones; validate types/size |
| FR-06 | Historical telemetry: bounded 1h/24h/7d queries, min/max/avg, CSV | Retention enforced; pagination/aggregation; correct timezone display; no unbounded history query |
| FR-07 | Commands: switch/button/slider, expiry, ID, authorization, publish and application ACK | UI distinguishes requested and reported state; offline/expired/duplicate commands rejected or safely handled; unauthorized commands never published |
| FR-08 | Dashboard Studio: add/remove, drag/resize, bind, configure and save widgets | Layouts persist; cross-project bindings denied; responsive view and separate edit mode |
| FR-09 | Widget library: value, gauge, line chart, switch, button, slider, status, text, terminal | Valid bindings by type/direction; stale readings labeled; controls disabled for unauthorized/offline users as appropriate |
| FR-10 | Connectivity: pending, online, stale, offline, revoked | MQTT Last Will plus last-seen/heartbeat; configurable timeout (default 180s at 60s interval); preserve last reading with timestamp |
| FR-11 | Developer console: authorized event logs, payload inspection, filters, errors and command history | No secrets; no arbitrary broker subscription; capped event retention |
| FR-12 | Virtual device simulator and example firmware | Clearly labeled simulated device, independent credentials, synthetic telemetry, ACKs and disconnect/failure tests |
| FR-13 | Usage controls | Per-user/project/global limits; warning at quota thresholds; bounded provisioning and ingestion; no silent paid upgrades |

### Roles and tenancy

Owners manage project settings and membership; editors may modify permitted project/device/dashboard resources and send commands; viewers read authorized data only. In Phase 01, only owner operations are exposed and no public sharing UI is required. Future roles must have explicit permission tests before activation. No user can access another user's projects, telemetry, credentials, commands or realtime events by guessing an ID. Platform administration is a separate server-authorized capability, never inferred from editable profile data. Document account deletion and cascading project/device cleanup; defer self-service account deletion until it is safe to implement and clearly mark it pending.

## 06. Design and UX

**Design language:** Industrial Minimalism × Engineering Blueprint. See `DESIGN_SYSTEM.md` and `apps/web/public/brand/` for actual assets and tokens. Use a geometric F logo, monochrome dark-first interface, sparse signal orange, precise grids and circuit-inspired graphics. Use Space Grotesk for marketing, Geist for interface and Geist Mono for data/code. Accessible light mode, 4/8 px spacing, 6–8 px radii, clear focus, subtle motion, reduced-motion support and responsive layouts from 360 px.

### Public landing page

- Compact navbar: FLUX, Platform, Developers, Docs, Sign in and Get started; GitHub only if configured.
- Hero: “The infrastructure behind what's next.” Accent the final phrase. Subcopy: “Connect hardware, stream data and control the physical world. One workspace for everything you build.” CTA: Start building; secondary: Read the docs.
- Use a custom responsive SVG/CSS engineering network with ESP32, sensors, FLUX Core, MQTT traces, a telemetry visualization and simulated actuator. Clearly label the demo. Small moving packets may indicate communication; no full-screen plain gradient, heavy WebGL or fake live data.
- Compatibility strip distinguishes verified hardware from planned support; no implied partnerships.
- “Everything connected.” editorial capability grid with compact visuals, clear planned/available status.
- Actual workspace preview when available; otherwise labeled concept. Developer section uses standard MQTT sample until FLUX SDK exists. Functional copy button.
- Three steps: create a project, connect hardware, build a dashboard; mark future steps as planned. Final CTA “Build something connected.” Minimal footer with working links.

### Authenticated workspace

Collapsible desktop sidebar, compact top navigation, mobile drawer, theme/user settings, project count from DB, recent projects and onboarding. New accounts have real zero-project empty states. Device/telemetry metrics are unavailable until implemented, never fabricated. Project overview exposes project information and future module placeholders. Dashboard Studio (Phase 04) uses widget palette, canvas and configuration panel; mobile uses stacked panels/drawers.

## 07. Architecture and stack

| Layer | Selected stack |
|---|---|
| Web | Next.js App Router, React, strict TypeScript, Tailwind, shadcn/ui, Lucide, Zod |
| UI/data later | Recharts, React Grid Layout, optional Zustand/TanStack Query only when needed |
| Auth/data | Supabase Auth, SSR, PostgreSQL, RLS, Realtime |
| Server operations | Supabase Edge Functions; transactional SQL for ingestion |
| Device messaging | EMQX Cloud Serverless, MQTT over TLS |
| Firmware | ESP32, PlatformIO/Arduino or ESP-IDF, TLS/QoS-capable MQTT client, ArduinoJson, NTP |
| Development | GitHub, npm lockfile, Antigravity, VS Code, MQTTX, Bruno, Docker, Mosquitto, Supabase CLI |
| Testing/deployment | Vitest, Playwright, ESLint, GitHub Actions within allowances; Vercel Hobby for eligible non-commercial testing |

Event-driven design avoids an always-on paid worker. Hardware publishes through broker ACLs; broker forwards trusted metadata over authenticated HTTPS; ingestion validates, persists and updates latest values atomically; private realtime updates deliver state to authorized users. Commands go from authenticated browser to server authorization and validation, then to broker REST publish, device execution, ACK ingestion and UI. Provider operations use an adapter. Do not assume automated broker provisioning or any specific management API is available until tested. Local Mosquitto + local Supabase are fallbacks, not proof of cloud capability. No commercial deployment on Vercel Hobby without changing to an eligible plan/host.

```mermaid
flowchart LR
  A[ESP32 + sensors/actuators] <-->|MQTT TLS| B[EMQX broker]
  B -->|Authenticated HTTPS| C[Ingestion functions]
  C --> D[(PostgreSQL + RLS)]
  D --> E[Private Realtime]
  E --> F[FLUX web app]
  F -->|Authorized command| G[Command function]
  G -->|REST publish| B
  G --> D
```

## 08. MQTT protocol v1 (Phase 02+)

Namespace: `flux/v1/devices/{device_id}/{kind}`. Globally unique device IDs bound to broker-authenticated username. Device may publish own `telemetry`, `status`, `ack`, `logs`; subscribe only to own `commands`. Deny cross-device and unrestricted wildcard operations. The webhook must verify trusted broker metadata and the topic-to-identity relationship, not accept payload device IDs as identity.

Telemetry example:
```json
{"schema_version":1,"message_id":"boot01-000128","timestamp":"2026-12-18T10:30:00Z","values":{"temperature":28.6,"humidity":65.2}}
```
Command example:
```json
{"schema_version":1,"command_id":"unique-uuid","channel":"led","value":true,"issued_at":"2026-12-18T10:30:00Z","expires_at":"2026-12-18T10:30:30Z"}
```
ACK example:
```json
{"schema_version":1,"command_id":"unique-uuid","status":"executed","reported_value":true,"timestamp":"2026-12-18T10:30:01Z"}
```

Max payload 4 KB; 16 values per batch; UTC device and server reception times; document unsynchronized-clock handling. Use unique per-boot IDs, idempotent DB writes and monotonic latest-state updates; reject stale/invalid or unreasonable timestamps according to policy. Normal telemetry QoS 0; critical events/status/commands/ACK QoS 1 where supported; logs QoS 0. No retained commands. Apply expiry, deduplication and safe reconnect behavior in firmware. Default command expiry 30s; stale queued commands must not execute after reconnection. GPIO acknowledgement is not independent physical feedback. Command states: queued, published, acknowledged, failed, rejected, timed_out; handle delayed ACKs without misleading status. No unrestricted command replay.

## 09. Data model

Phase 01 tables only:

| Table | Fields / constraints |
|---|---|
| profiles | id UUID FK auth.users, display_name, avatar_url nullable, timestamps |
| projects | id UUID PK, owner_id FK, name, description, active/archived status, timestamps |
| project_members | project_id FK, user_id FK, owner/editor/viewer role, created_at; composite unique/PK |

Owner assignment and owner membership creation atomic. Enable RLS in same migration; use nonrecursive membership checks with carefully restricted helpers where necessary. No direct role escalation or owner reassignment. Use appropriate indexes, input constraints, updated_at handling and typed schema. Deletion/archiving permission is owner-only for Phase 01.

Future entities:

| Table | Key fields |
|---|---|
| devices | UUID, project_id, name, hardware_type, unique mqtt_username, provisioning_status, firmware_version, last_seen_at, telemetry_interval_seconds |
| datastreams | UUID, device_id, channel_key, display_name, type, direction, unit, min/max, default_value JSONB, enabled; unique device/key |
| telemetry | bigint PK, device_id, message_id, recorded_at, received_at, values JSONB, schema_version; unique device/message |
| device_state | device_id, datastream_id, value JSONB, recorded_at, received_at; composite key |
| dashboards | UUID, project_id, name, description, layout_version |
| widgets | UUID, dashboard_id, widget_type, bindings JSONB, config JSONB, layout JSONB |
| commands | UUID, device_id, datastream_id, requested_by, requested/reported values, status, issued_at, expires_at, acknowledged_at, error_code |
| events | project/device references, type, redacted data, timestamp |
| usage_daily | tenant/device counters, date, global usage tracking |

Every relationship requires tenant-safe authorization and integrity constraints, including cross-project widget bindings. Index history by device/time, membership by user/project and commands by status/expiry. Broker passwords remain in protected broker/secret store. Use transactional ingestion, bounded history, atomic quota enforcement where possible and scheduled retention cleanup. Test RLS directly, including anonymous and two authenticated users.

## 10. API contracts (logical, versioned)

CRUD may use authenticated Supabase under RLS; privileged actions must be server-side. Avoid duplicate APIs with no value.

| Method | Endpoint | Purpose | Phase |
|---|---|---|---|
| GET/POST | /api/v1/projects | List/create projects | 01 |
| GET/PATCH/DELETE | /api/v1/projects/:id | Read/update/delete project | 01 |
| GET/POST | /api/v1/projects/:id/devices | List/register pending devices | 02 |
| GET/PATCH/DELETE | /api/v1/projects/:id/devices/:deviceId | Device detail, settings, archive/revoke, delete | 02 |
| POST | /api/v1/projects/:id/devices/:deviceId/rotate | Rotate credentials & set pending | 02 |
| POST | /api/v1/projects/:id/devices/:deviceId/verify | Live MQTTS credential/ACL verification | 02 |
| GET/POST | /api/v1/projects/:id/devices/:deviceId/datastreams | List/create typed channels | 02 |
| PATCH/DELETE | /api/v1/projects/:id/devices/:deviceId/datastreams/:datastreamId | Update/toggle/delete channel | 02 |
| GET | /api/v1/devices/:id/state | Latest state, diagnostics & connectivity | 02 |
| POST | /api/v1/devices/:id/commands | Authorize/publish command | 03+ |
| GET | /api/v1/commands/:id | Command status | 03+ |
| POST/PATCH | /api/v1/dashboards[/:id] | Create/save dashboards | 04+ |

Internal authenticated functions: ingest-telemetry, ingest-status, ingest-ack, ingest-log, send-command. Error responses expose safe machine codes and user-facing messages, e.g. `{"success":false,"error":{"code":"DEVICE_OFFLINE","message":"The target device is offline."}}`. Use appropriate 400/401/403/404/409/429/500/503 responses. No credential leaks or unauthorized resource existence disclosure.

## 11. Security, reliability and safety

- TLS certificate validation; unique device credentials, revocation/rotation and deny-by-default ACL. No anonymous/public broker fallback. Test already-connected revocation behavior.
- Server authorization for all operations; RLS for browser-readable tables; private realtime authorization. Browser cannot broadcast privileged state. No service-role or broker admin key in browser or ESP32.
- Broker webhook secret or supported strong authentication; reject incorrect credentials, malformed metadata, oversized payload, unknown/revoked devices. Rate limit early; deduplicate.
- Store secrets in ignored local env or deployment secret stores; sanitize logs, restrict CORS/CSP where relevant and check dependencies. Do not put secrets in source, logs, screenshots or generated docs.
- Handle Wi-Fi loss, broker/DB downtime, retry duplication, timestamp errors, offline state, quota exhaustion, lost realtime and delayed ACK. Use bounded backoff with jitter, refresh state after reconnect and distinguish stale values from zero.
- Physical systems must implement local safe states and safeguards. Cloud monitoring is not a certified warning or industrial control system; local protective logic must remain functional offline. First control test uses low-voltage LED only.

## 12. Zero-cost and capacity policy

No paid dependencies, hosting, domain, AI API or automatic upgrades without explicit owner approval. Use free-tier cloud within eligibility; verify current provider terms and quotas before deployment. Earlier planning assumptions (not reverified for this revision): Supabase 500 MB database and 500,000 monthly Edge Function calls; EMQX 1,000,000 connection minutes, 1 GB traffic, 1,000,000 rule actions. Free project slots, inactivity pauses, auth email delivery and realtime/egress limits require verification. Confirm EMQX zero-spend behavior, and do not enable billable usage. Where hard spending controls are not available, use a local-only fallback or disable cloud traffic.

| Global beta guardrail | Initial proposed value |
|---|---|
| Invited users | Up to 5 |
| Active devices across deployment | 5 total |
| Default publishing interval | 60 seconds |
| Shorter intervals | >=10 sec only if global budget permits |
| Raw telemetry / operational logs | 7 days |
| Command audit | 30 days, subject to storage |
| Datastreams/device | 16 |
| Dashboards/project | 5 |
| Widgets/dashboard | 20 |

Five continuous devices at 60s generate 216,000 telemetry batches and connection minutes per 30 days; seven-day retention ~50,400 batches. ACKs, status, retries, viewing, data traffic, indexes and other users consume additional quota. A limit after function invocation cannot protect invocation quotas; throttle/filter at broker where supported, enforce provisioning and global headroom, monitor actual provider dashboards. Plan for service interruption rather than surprise billing.

## 13. Non-functional targets

| Category | Measurable target (not guaranteed SLA) |
|---|---|
| Telemetry display | p95 <3s after ingestion in healthy tests |
| Command ACK | p95 <5s in healthy tests |
| Dashboard load | p75 <3s on representative broadband |
| Accessibility | WCAG 2.2 AA target; keyboard, contrast, reduced motion |
| Responsive | >=360px; recent Chrome/Edge/Firefox/Safari |
| Security | No unresolved critical/high-risk release blockers |
| Portability | Documented local development without cloud |
| Availability | Best effort within free quotas |

## 14. Firmware and demo

ESP32 reference firmware uses non-blocking sampling, Wi-Fi/MQTT reconnection, TLS trust validation, status/Last Will, periodic batched telemetry, command subscriptions, expiry and duplicate protection, ACK and serial diagnostics. Use low-voltage LED and DHT11/DHT22 or existing sensor; virtual device has independent credentials. First demonstration: create FLUX Lab, register ESP32, configure temperature/humidity/LED channels, publish readings, chart history, toggle LED, verify ACK, disconnect and verify stale/offline. Integrate TetraGuard later as a real-world monitoring candidate, without relying on FLUX for critical local alarms. SDK functions such as begin, loop, publishBatch, onCommand and log belong to future **FLUX Arduino SDK development** and **official Arduino Library Manager submission** milestones (Phase 05); do not implement the SDK prematurely in Phase 02.

## 15. Roadmap and phase exit gates

| Phase | Deliverables and gate |
|---|---|
| 01 Foundation | Landing, auth, theme, projects, RLS, documentation, isolated MQTT POC; real independent accounts and provider checks |
| 02 IoT core | Devices, channels, ACL/provisioning, ingestion, latest values; one real device sends authenticated data |
| 03 Monitoring/control | Live widgets, bounded charts, command/ACK lifecycle; physical LED confirms command and failures handled |
| 04 Dashboard Studio | Custom layouts, bindings, history, CSV; saved dashboards survive refresh and mobile layout works |
| 05 Developer tools | Simulator, reference firmware, console, FLUX Arduino SDK development & official Arduino Library Manager submission; reproducible onboarding and protocol tests |
| 06 Automation/intelligence | Rules, schedules, alerts and local safety integration; explicit budget/security evaluation |
| 07 Public release | Capacity, public auth, abuse controls, privacy, audits and hosting eligibility; no premature public launch |

## 16. Testing and release acceptance

Unit: schema validation, topics, roles, command expiry/dedup, widget configs, quotas. Integration: two users/two devices isolation, unauthorized webhook, oversized/malformed payload, out-of-order and duplicate telemetry, ACK/timeouts, revocation, retention, realtime access, DB recovery. E2E: registration/login, protected pages, project CRUD, dashboard persistence, real LED, mobile and failure states. Run actual typecheck, lint, unit, integration, E2E and production build; mark blocked tests pending, never invent passes.

Core release acceptance: secure auth and project ownership; tested MQTT TLS/ACL and revocation; telemetry displayed/persisted accurately; configurable widgets and layouts; acknowledged remote commands; visible stale/offline and timeouts; retention/usage controls; responsive UI; documented local setup; zero required paid infrastructure; no unresolved high-risk security issue. Phase 01 alone is not an operational IoT release.

## 17. Success measures and risks

Initial controlled-test goals: project creation <2 min, first device <15 min with provisioning, basic dashboard <5 min, >=99% telemetry/ACK success on healthy network, zero unauthorized access in defined tests, two independent IoT demonstrations, initial five testers and ₹0 monthly infrastructure spending. Measure rather than assume.

Risks: free quota exhaustion (global limits and local fallback), broker API restrictions (manual provisioning and adapter), email limits (document invite configuration), tenant leaks (RLS tests), duplicate/late commands (expiry/dedup), device outages (local safeguards), scope creep (phase gates), provider lock-in (MQTT/PostgreSQL), branding conflicts (name/trademark review before public launch). MIT license is proposed, not automatically approved.

## 18. Governance and references

Maintain versioned migrations and protocol; document decisions and changes; never bypass RLS, hardcode founder data, publish secrets, substitute fake production telemetry or implement later phases without approval. Prefer small feature-oriented modules. See `PHASE_01.md`, `DESIGN_SYSTEM.md`, `ARCHITECTURE.md`, `AGENTS.md` and root `README-FLUX-STARTER.md` in this bundle.

Provider references for implementation-time verification: https://supabase.com/pricing ; https://www.emqx.com/en/pricing ; https://vercel.com/docs/plans/hobby ; https://nextjs.org/docs ; https://docs.emqx.com/en/cloud/latest/ . No new cloud verification or actual deployment was performed when preparing this document.
