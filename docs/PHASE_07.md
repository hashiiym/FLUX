# FLUX Phase 07 — Polished UI, Onboarding & Release Readiness

**Branch:** `feat/phase-07-ui-polish-release`  
**PRD Baseline:** `docs/PRD.md` (`§06`, `§13`, `§15` Phase 07 UI Polish & Documentation)  
**Target Spend:** ₹0 / $0 per month

---

## 1. Scope Implemented
1. **Refreshed Public Landing Page (`apps/web/src/app/page.tsx`):**
   - Updated capability bento cards, hardware compatibility strip (`ESP32`, `ESP32-S3`, `ESP32-C3`, `FluxClient 0.1.0`, `MQTTS TLS 1.2+`), workspace preview tabs (`Devices`, `Dashboards`, `Console`, `Automations` — keeping zero fake telemetry), and 3-step onboarding to accurately match verified Phases 01–06.
   - Updated Developer section with beginner-friendly `FluxClient 0.1.0` quickstart snippet, direct downloadable release link (`https://github.com/hashiiym/FluxClient/archive/refs/tags/0.1.0.zip`), `.zip` installation steps, and an explicit note that official Arduino Library Manager indexing is **pending** submission review.
2. **Clear Device Onboarding & Useful Empty/Error States:**
   - Added a 3-step Device Onboarding Strip & actionable empty-state CTA in `DeviceManager` (`apps/web/src/components/devices/device-manager.tsx`).
   - Updated `/app` overview empty state copy cleanly (`apps/web/src/app/app/page.tsx`).
3. **Grouped Advanced Settings (`device-detail-view.tsx`, `project-detail-controls.tsx`):**
   - Grouped canonical topic/credential rotation/revoke controls and destructive archive/delete actions under accessible `<details>` disclosures with clear keyboard focus indicators.
4. **Simple Dashboard Widgets & Accessibility (`widget-renderer.tsx`, `workspace-shell.tsx`):**
   - Added descriptive `aria-label`s, `aria-pressed` states on boolean switches, clear offline/stale lock explanations on actuator controls, and `FLUX v0.1` workspace header badge.
5. **Documentation & Verification:**
   - Updated `/docs` with `FluxClient 0.1.0` download link & honest indexing status; added Playwright Phase 07 landing/SDK/mobile/accessibility verification (`apps/web/e2e/phase07.spec.ts`).

## 2. Preserved Safeguards & Excluded Features
- Preserved all Supabase SSR auth, RLS policies, invite-only beta (`disable_signup=true`), telemetry/ACK ingestion triggers, automation rules/schedules, and ₹0/month free-tier caps.
- Kept OTA firmware updates, browser WebSerial USB flashing, and open public self-serve signup **out of scope**.
