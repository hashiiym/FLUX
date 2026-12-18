# AGENTS.md — FLUX Engineering Rules & Guardrails

This file defines mandatory architectural, security, design, and scope rules for all contributors and coding agents working in the FLUX repository.

## 1. Product Identity & Multi-Tenancy
- **FLUX is a public, multi-user IoT development platform** for independent makers, engineers, students, and researchers.
- **Never** hardcode founder-specific IDs, emails, personal project names, or single-user assumptions.
- Every new user receives an isolated, empty workspace with zero pre-populated production projects or fake telemetry.
- Multi-tenant isolation must be enforced at the database layer (PostgreSQL Row Level Security) and verified server-side, never solely in UI routes.

## 2. Phase Gate Discipline
- Follow `docs/PHASE_01.md` (and subsequent active phase specs). **Do not** build later-phase features prematurely (no device provisioning UI, production telemetry ingestion, charts, Dashboard Studio drag/drop, OTA, SDK, or payments in Phase 01).
- Future navigation items or pages that are not yet implemented must be omitted or clearly marked `Upcoming / Planned`. Never disguise nonfunctional controls as working features.
- Do not fabricate live sensor telemetry, online device counts, or mock success claims. Demo schematics on the landing page must be explicitly labeled as non-live demos.

## 3. Zero-Cost Infrastructure Policy
- Initial infrastructure budget is **₹0/month**.
- **Never** introduce paid dependencies, paid SaaS APIs, or billable cloud tiers without explicit owner approval.
- Configure strict spend limits ($0 on EMQX Cloud Serverless) and respect Supabase Free Tier boundaries (500 MB DB, 500k Edge Function invocations/month, 50k MAU, auth email rate limits).
- Keep dependencies lean; do not add libraries only needed for future phases.

## 4. Security & Secrets Rules
- **Never** commit `.env`, `.env.local`, service role keys, database passwords, broker admin keys, or device MQTT credentials.
- **Never** place `SUPABASE_SERVICE_ROLE_KEY` or broker admin credentials in `NEXT_PUBLIC_*` variables, client bundles, or firmware.
- Validate all mutations and redirects server-side with Zod.
- Sanitize `next` redirect parameters on auth routes to relative paths only (prevent open redirects).
- Never disable RLS or use the service role in the browser to work around authorization failures.
- For MQTT: TLS certificate validation required, deny-by-default username-bound ACLs, no anonymous/public broker fallbacks.

## 5. Design System Rules
- Follow `docs/DESIGN_SYSTEM.md`: **Industrial Minimalism × Engineering Blueprint**.
- Monochrome base (`#09090B` dark default, `#FAFAFA` coherent light mode), sparse Signal Orange (`#FF6326`).
- Typography: `Space Grotesk` (marketing headlines), `Geist` (UI), `Geist Mono` (technical/code/IDs).
- Use the supplied brand assets under `apps/web/public/brand/` via `BrandLogo`. Never recreate or distort the FLUX logo.
- Support `360px+` mobile viewports, WCAG 2.2 AA contrast, keyboard focus indicators, and `prefers-reduced-motion`.

## 6. Verification Integrity
- Run real `typecheck`, `lint`, unit tests, E2E tests, and production builds after edits.
- Report exact command results. Distinguish local/mocked checks from live external cloud tests. Mark unverified external tests as `Pending`—never invent passes.
