# FLUX Phase 06 — Automation, Alerts, Schedules & Usage Intelligence

**Branch:** `feat/phase-06-automation-intelligence`  
**PRD Baseline:** `docs/PRD.md` (`FR-13`, `§03`, `§11`, `§12`, `§15` Phase 06)  
**Target Spend:** ₹0 / $0 per month

---

## 1. Scope Implemented
1. **Threshold & Connectivity Automation Rules (`public.automation_rules`):**
   - `telemetry_threshold` rules (`gt`, `gte`, `lt`, `lte`, `eq` on numeric channel keys) evaluated synchronously inside PostgreSQL trigger `trg_evaluate_rules_on_telemetry` (`AFTER INSERT ON public.telemetry`) — zero external workers and zero extra EMQX rules.
   - `device_offline` connectivity rules evaluated synchronously via `trg_evaluate_rules_on_device_status` when a provisioned device transitions to `offline`.
   - Enforced `cooldown_seconds >= 60` (`300s` default), max 10 rules per project, and strict cross-project device integrity.
2. **In-App Alert Feed & Realtime Acknowledgements (`public.alert_events`):**
   - Direct client inserts/deletes revoked (`SELECT` via `is_project_member` RLS only; acknowledgement via checked `acknowledge_alert_event` RPC).
   - Published to `supabase_realtime` for live workspace banners and 30-day automatic pruning (`prune_expired_alerts(30)` via `pg_cron`).
3. **Safety-Guarded Device Schedules (`public.device_schedules`):**
   - Minimum `5`-minute interval floor (`interval_minutes BETWEEN 5 AND 10080`), max 5 schedules per project, cross-project command-channel validation, explicit `safety_acknowledged = true` requirement, and execution delegated to `issueDeviceCommand()` (preserving offline checks, expiry TTL, deduplication, and EMQX REST ACLs).
4. **Usage Controls & Deterministic Operational Insights (`FR-13` + Phase 06 Intelligence):**
   - Quota visibility (`usage_daily`, global `5`-device beta headroom warning at `>= 80%`) and deterministic statistical health insights (ACK success/timeout ratio, stale/offline device detection, critical/unacknowledged alert count) computed locally without any paid AI/LLM API.
5. **Local Safety Policy (`PRD §11`):**
   - Explicit warning across schema, API, UI, and docs that FLUX cloud automations and schedules are non-safety-critical conveniences; physical hardware must maintain local failsafe logic offline.

## 2. Explicit Budget & Security Evaluation
- **₹0/month Compatibility:** Zero EMQX rules added (kept at 4-rule Serverless budget), zero paid external AI APIs, zero external webhook/email providers introduced.
- **Multi-Tenant Isolation:** Every rule, alert, and schedule enforces `is_project_member` / `is_project_owner` RLS and DB trigger checks (`42501`) rejecting cross-project device or datastream IDs.

## 3. Explicitly Excluded (Out of Scope)
- Secure OTA firmware updates.
- Browser WebSerial USB flashing.
- Final UX/landing redesign & public Phase 07 open-signup launch.
