# FLUX — Phase 04 Specification: Dashboard Studio & Historical Explorer

**Status:** Active Implementation Phase  
**Branch:** `feat/phase-04-dashboard-studio`  
**Prerequisite:** Phase 03 Verified End-to-End (Committed & Pushed on `feat/phase-03-monitoring-control`)  
**Initial Infrastructure Budget:** ₹0 / $0 (Supabase Free, EMQX Cloud Serverless `$0` spend limit, Vercel Hobby non-commercial testing; zero new paid or heavy npm dependencies)

---

## 1. Scope (Phase 04A – 04C)

Phase 04 delivers customizable multi-widget Dashboard Studio layouts and bounded historical telemetry exploration & CSV export per `docs/PRD.md`:

| Sub-phase | Scope |
|---|---|
| **4A Database & Cross-Project Binding RLS** | Versioned migration adding `public.widgets` (`value`, `gauge`, `line_chart`, `switch`, `button`, `slider`, `status`, `text`, `terminal`), max `20` widgets/dashboard atomic trigger, strict cross-project device/datastream binding validation in PostgreSQL (`BEFORE INSERT OR UPDATE` trigger + RLS), and non-destructive SQL RLS verification (`rls_verification_phase04.sql`). |
| **4B Widget Layout & Telemetry Explorer APIs** | `GET/PUT/POST/DELETE` endpoints under `/api/v1/projects/[id]/dashboards/[dashboardId]/widgets` enforcing cross-project binding denial (`403`/`400`), typed channel/direction rules, and atomic layout saving; `GET /api/v1/projects/[id]/telemetry` bounded explorer (`1h`/`24h`/`7d`, device & channel filter, cursor/page pagination, `format=csv` RFC 4180 export with formula-injection neutralization). |
| **4C Dashboard Studio, 9-Widget Library & Telemetry Explorer UI** | `/app/projects/[id]/dashboards/[dashboardId]/edit` Studio (add/remove/configure widgets, HTML5 drag-reorder + accessible Move/Resize `w: 1..4`, `h: 1..2` controls, save/discard dirty state); View Mode rendering all 9 widget types with live Supabase Realtime updates & offline/stale locks; `/app/projects/[id]/telemetry` Historical Explorer with table pagination, stats, and CSV download. |

### Explicitly Out of Scope (Deferred to Phase 05+)
- Virtual Device Simulator UI, Developer Event Console (`Console`), and FLUX Arduino SDK / Library Manager submission (Phase 05).
- Alert rules, schedules, notifications, and AI insights (Phase 06).
- Public signup / billing rollout (Phase 07).

---

## 2. Widget Library & Binding Compatibility (`FR-09`)

| Widget Type | Allowed Channel Direction | Allowed Data Types | Notes |
|---|---|---|---|
| `value` | any (`telemetry`, `command`, `reported_state`) | all (`integer`, `float`, `boolean`, `string`) | Big metric card with unit + stale timestamp indicator |
| `gauge` | `telemetry`, `reported_state`, `command` | `integer`, `float` | Blueprint SVG semicircular arc gauge using `min_value`..`max_value` |
| `line_chart` | `telemetry`, `reported_state` | `integer`, `float` | Bounded `1H`/`24H`/`7D` SVG line chart (`TelemetryLineChart`) |
| `switch` | `command` | `boolean` | ON/OFF actuator switch with Requested vs. Reported badge |
| `button` | `command` | `boolean`, `integer`, `float`, `string` | One-shot payload trigger button (configurable label & value) |
| `slider` | `command` | `integer`, `float` | Bounded range slider + numeric dispatch |
| `status` | any (optional channel; device connectivity if device-only) | any | Shows device `Online`/`Stale`/`Offline`/`Pending`/`Revoked` + last seen |
| `text` | any (or static config note) | `string` / any | Displays string channel reading or configured studio annotation |
| `terminal` | device-scoped | any | Bounded recent telemetry & command/ACK stream log (`<= 12` entries) |

---

## 3. Security & Zero-Cost Guardrails

- **Cross-Project Widget Binding Prevention:** Both Next.js Zod validation and PostgreSQL trigger `enforce_widget_limit_and_binding()` verify that every non-null `bindings.device_id` belongs to the dashboard's `project_id`, and every non-null `bindings.datastream_id` belongs to that `device_id`.
- **CSV Formula Injection Protection:** Exported CSV cells prefix leading `=`, `+`, `-`, `@`, `\t`, or `\r` characters with `'` to neutralize spreadsheet formula execution.
- **Bounded Telemetry Queries:** Explorer queries cap time window at `<= 7 days` (`7d`) and page size `<= 100` rows per page (`<= 1000` rows per CSV export).
