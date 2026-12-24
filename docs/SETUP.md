# FLUX — Phase 01 Setup & Verification Guide

This guide covers local development, Supabase database setup, invite-only Auth configuration, isolated EMQX Cloud Serverless MQTT POC testing, EMQX-to-Supabase webhook integration, EMQX REST API publishing, and zero-cost guardrails.

---

## 1. Prerequisites

- Node.js `>=20` (verified on `v24.14.0`) and npm `>=10` (verified on `11.9.0`)
- A free [Supabase](https://supabase.com) project
- A free [EMQX Cloud Serverless](https://www.emqx.com/en/cloud) deployment with **$0 spend limit** (currently running at `zc6ec5a1.aka.eu-central-1.emqxsl.com:8883`)

---

## 2. Web Application Local Setup

1. Install dependencies:
   ```bash
   cd apps/web
   npm install
   ```
2. Copy `.env.example` to `apps/web/.env.local` (never commit `.env.local`):
   ```bash
   cp ../../.env.example .env.local
   ```
3. Fill in the public Supabase variables from **Supabase Dashboard → Project Settings → API**:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (the `anon` / publishable key)
   - `NEXT_PUBLIC_APP_URL=http://localhost:3000`
   - Optional: `FLUX_INVITE_CODE` (server-side invite token gate for `/signup`)
4. Run locally:
   ```bash
   npm run dev
   ```

> **Security Note:** Never place `SUPABASE_SERVICE_ROLE_KEY`, database passwords, or EMQX REST/webhook secrets in `NEXT_PUBLIC_*` variables or client code.

---

## 3. Supabase Database Migrations & RLS Verification

1. Apply `supabase/migrations/20261218000001_phase01_core.sql`, `supabase/migrations/20261223000002_phase02_iot_core.sql`, and `supabase/migrations/20261223000003_phase02_service_grants.sql` via `supabase db push` or SQL Editor.
2. Confirm Row Level Security (`RLS`) is **enabled** on:
   - Phase 01: `public.profiles`, `public.projects`, `public.project_members`
   - Phase 02: `public.devices`, `public.datastreams`, `public.telemetry`, `public.device_state`, `public.usage_daily`
3. Verify SQL-level RLS isolation by running `supabase/tests/rls_verification.sql` and `supabase/tests/rls_verification_phase02.sql` (both execute inside `BEGIN ... ROLLBACK;`).
4. Run the automated live Supabase verifiers:
   ```bash
   # Anonymous denial & Auth settings check:
   node --env-file=apps/web/.env.local tools/supabase-verify/verify-rls.mjs

   # Phase 01 two-user cross-tenant check:
   cp tools/supabase-verify/.env.example tools/supabase-verify/.env
   node --env-file=tools/supabase-verify/.env tools/supabase-verify/verify-rls.mjs

   # Phase 03 two-user command dispatch, EMQX REST, ACK & Realtime check:
   node --env-file=tools/.env tools/supabase-verify/verify-phase03.mjs

   # Phase 04 cross-project widget binding, Studio save & isolation check:
   node --env-file=tools/.env tools/supabase-verify/verify-phase04.mjs
   ```

---

## 4. Supabase Auth & Invite-Only Configuration

1. **Invite-only mode (Phase 01 default):**
   - In **Supabase Dashboard → Authentication → Sign In / Providers → Email**, turn **OFF** **"Allow new users to sign up"** (`disable_signup = true`) when inviting beta testers via **Authentication → Users → Invite user**.
   - Alternatively, set `FLUX_INVITE_CODE` in `apps/web/.env.local` to gate `/signup` server-side.
2. **Redirect URLs:**
   In **Supabase Dashboard → Authentication → URL Configuration**:
   - **Site URL:** `http://localhost:3000` (or your deployment origin)
   - **Redirect URLs:**
     - `http://localhost:3000/auth/callback`
     - `http://localhost:3000/reset-password`
     - `https://<your-deployment-domain>/auth/callback`
     - `https://<your-deployment-domain>/reset-password`
3. **Email delivery constraint:**
   - Supabase's built-in email provider enforces strict hourly rate limits on the Free plan. Configure custom SMTP (e.g., Resend free tier) before onboarding multiple testers.
4. **Future public signup transition:**
   - Before enabling public self-signup, enable Turnstile/hCaptcha in Supabase Auth, configure custom SMTP, enforce per-user/global quotas, and confirm terms/privacy readiness.

---

## 5. Isolated EMQX Cloud Serverless POC, Webhook & REST Publish

### Existing Broker Configuration (`$0` Spend Limit)
- **Host / Port:** `zc6ec5a1.aka.eu-central-1.emqxsl.com:8883` (`mqtts`, MQTT `5.0`)
- **Clients:** `flux-test-device-01`, `flux-test-backend`
- **Topics:** `flux/test/device01/telemetry`, `flux/test/device01/commands`

### A. Automated MQTT + REST + Revocation Verification
1. Install dependencies & prepare local ignored `.env`:
   ```bash
   cd tools/mqtt-poc
   npm install
   cp .env.example .env
   ```
2. Populate `EMQX_DEVICE_PASSWORD`, `EMQX_BACKEND_PASSWORD`, and optionally `EMQX_REST_API_URL`, `EMQX_REST_API_KEY`, `EMQX_REST_API_SECRET` (from **EMQX Cloud → Deployment → API Keys / App ID & Secret**).
3. Run checks:
   ```bash
   # TLS + anonymous denial (no passwords required):
   node verify-mqtt-poc.mjs --check-anonymous

   # Full MQTT 5.0 + ACL + REST publish verification:
   node --env-file=.env verify-mqtt-poc.mjs

   # Watch active session behavior & verify disposable credential revocation:
   # (Always use a disposable credential such as flux-test-device-revoke, never flux-test-device-01.)
   # Note: Revoking/deleting credentials blocks new connections immediately, while already-connected
   # MQTT sessions may remain open until keepalive expiry unless an administrative client kick is issued.
   node --env-file=.env verify-mqtt-poc.mjs --check-revoke-ready
   node --env-file=.env verify-mqtt-poc.mjs --watch-revoke
   # Delete/disable the disposable credential in EMQX Console (and kick active client if testing immediate drop), then:
   node --env-file=.env verify-mqtt-poc.mjs --verify-revoked
   # After testing, remove the disposable ACL rule from EMQX Console and temporary EMQX_REVOKE_* vars from .env.
   ```

### B. Secured EMQX-to-Supabase Webhook (`poc-emqx-webhook`)
See `supabase/functions/poc-emqx-webhook/README.md` for full deployment commands, Rule SQL, and HTTP Server Action body template. Note that EMQX Cloud Serverless Deployment API keys return `HTTP 403` on `/api/v5/connectors`, `/rules`, `/authentication`, and `/authorization/sources`, so Data Integration and device credential creation/revocation are managed in the EMQX Cloud Console:
```bash
npx supabase login
npx supabase link --project-ref moqgxqtnbjxplapkuwxl
# Set only FLUX_EMQX_WEBHOOK_SECRET from tools/.env (do not upload unrelated env vars)
npx supabase functions deploy poc-emqx-webhook --no-verify-jwt
```
Then verify via:
```bash
node --env-file=tools/mqtt-poc/.env tools/mqtt-poc/verify-mqtt-poc.mjs --test-webhook
```

---

## 6. Phase 02 Production Edge Functions & EMQX Rules

### A. Deploy `ingest-telemetry` and `ingest-status`
`poc-emqx-webhook` remains intact for Phase 01 regression testing. Deploy the Phase 02 production ingestion functions using the existing `FLUX_EMQX_WEBHOOK_SECRET` secret:
```bash
npx supabase functions deploy ingest-telemetry --no-verify-jwt
npx supabase functions deploy ingest-status --no-verify-jwt
```

### B. Configure EMQX Cloud Console Data Integration Rules (Manual Console Action)
Note: EMQX Serverless Free supports up to 4 rules. Add two rules reusing your verified HTTP Server Connector (base URL `https://moqgxqtnbjxplapkuwxl.supabase.co/functions/v1` with `Authorization: Bearer <FLUX_EMQX_WEBHOOK_SECRET>`):

1. **Rule 1 — Telemetry (`flux_v1_ingest_telemetry`):**
   - **Rule SQL:**
     ```sql
     SELECT
       clientid,
       username,
       topic,
       payload
     FROM
       "flux/v1/devices/+/telemetry"
     ```
   - **Action URL Path / Endpoint:** `/ingest-telemetry` (full URL: `https://moqgxqtnbjxplapkuwxl.supabase.co/functions/v1/ingest-telemetry`)
   - **Request Body Template:**
     ```json
     {
       "clientid": "${clientid}",
       "username": "${username}",
       "topic": "${topic}",
       "payload": ${payload}
     }
     ```
2. **Rule 2 — Connectivity / LWT Status (`flux_v1_ingest_status`):**
   - **Rule SQL:**
     ```sql
     SELECT
       clientid,
       username,
       topic,
       payload
     FROM
       "flux/v1/devices/+/status"
     ```
   - **Action URL Path / Endpoint:** `/ingest-status` (full URL: `https://moqgxqtnbjxplapkuwxl.supabase.co/functions/v1/ingest-status`)
   - **Request Body Template:** same JSON wrapper as Telemetry above.

### C. ESP32 Reference Firmware
See `firmware/esp32/README.md` for library prerequisites, TLS Root CA setup, NTP UTC sync, and physical hardware verification instructions.

---

## 7. Phase 03 ACK Edge Function & EMQX Rule

### A. Deploy `ingest-ack`
```bash
npx supabase functions deploy ingest-ack --no-verify-jwt
```

### B. Configure EMQX ACK Forwarding Rule (4th Serverless Rule Slot)
EMQX Cloud Serverless Free supports up to 4 rules (3 slots used by `poc-emqx-webhook`, `ingest-telemetry`, and `ingest-status`). Reuse your verified HTTP Server Connector (`https://moqgxqtnbjxplapkuwxl.supabase.co/functions/v1` with `Authorization: Bearer <FLUX_EMQX_WEBHOOK_SECRET>`) to add the 4th rule:
- **Rule ID / Name:** `flux_v1_ingest_ack`
- **Rule SQL:**
  ```sql
  SELECT
    clientid,
    username,
    topic,
    payload
  FROM
    "flux/v1/devices/+/ack"
  ```
- **Action URL Path / Endpoint:** `/ingest-ack` (full URL: `https://moqgxqtnbjxplapkuwxl.supabase.co/functions/v1/ingest-ack`)
- **Request Body Template:**
  ```json
  {
    "clientid": "${clientid}",
    "username": "${username}",
    "topic": "${topic}",
    "payload": ${payload}
  }
  ```

### C. Web Server Command Publishing Env Vars
Ensure `EMQX_REST_API_URL`, `EMQX_REST_API_KEY`, and `EMQX_REST_API_SECRET` are configured in `apps/web/.env.local` and Vercel server environment variables (never `NEXT_PUBLIC_*`).

---

## 8. Web & Phase 05 Developer Tools Verification Commands

From `apps/web/`:
```bash
npm run typecheck
npm run lint
npm run test
npm run build
npm run test:e2e -- --workers=1 --reporter=list
```

### Phase 05 Additional Commands
```bash
# Deploy dedicated device log Edge Function (keeps 4 EMQX rule budget intact)
npx supabase functions deploy ingest-log --no-verify-jwt

# Run live Phase 05 verification (events RLS, ingest-log gates, private Realtime, CLI interval floor)
node tools/supabase-verify/verify-phase05.mjs

# Run Virtual Device Simulator CLI (>= 10s interval floor, real MQTTS TLS 8883)
node tools/device-simulator/flux-simulator.mjs --device-id <UUID> --username <FLUX_DEV> --password <PW> --interval 15
```

### Phase 06 Automation & Intelligence Verification
```bash
# Run Phase 06 live two-user RLS, threshold alert cooldown & Realtime isolation test
node tools/supabase-verify/verify-phase06.mjs
```

### Phase 08 Guided Onboarding & Browser USB Flashing
- Open `/app/onboarding` (desktop Chrome or Edge required for WebSerial USB flashing; all other browsers/boards use the built-in Arduino IDE + `FluxClient 0.1.0` fallback).
- Rebuild the verified credential-free `ESP32-WROOM` binary when modifying `firmware/webflash/flux_wroom_universal/` per `firmware/webflash/README.md`.

### Phase 09 Firmware Studio & Legacy Local Companion
- Superseded in Phase 10 by the **Cloud Firmware Studio** (`@vercel/sandbox`), removing companion setup from the user workflow. `tools/flux-companion/server.mjs` remains in the repository solely as an optional local CLI bridge.

### Phase 10 Cloud Firmware Studio & Hardware Builder
1. Push the Phase 10 database migration (with consent):
   ```bash
   npx supabase db push --remote
   ```
2. Ensure Vercel OIDC / Sandbox access is linked for cloud compilation (`vercel link && vercel env pull` on development machines; automatic on Vercel deployments):
   - Optional override: `FLUX_VERCEL_SANDBOX_SNAPSHOT_ID` (defaults to `snap_194a140821d5c2037e10fa88004b`)
   - Emergency admin kill switch: `FLUX_CLOUD_COMPILE_DISABLED=1` (disables cloud builds immediately while keeping binary flashing, Quick Setup, dashboards, and controls operational)
3. Open **Project -> Hardware Builder** (`/app/projects/[id]/hardware`) to map GPIOs visually, sync datastreams/dashboards, and generate credential-free USB-NVS C++ sketches, then open **Firmware Studio** (`/app/projects/[id]/firmware`) to compile in the cloud and flash via Web Serial.
