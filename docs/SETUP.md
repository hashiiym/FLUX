# FLUX — Phase 01 Setup & Verification Guide

This guide covers local development, Supabase database setup, invite-only Auth configuration, isolated EMQX Cloud Serverless MQTT POC testing, and zero-cost guardrails.

---

## 1. Prerequisites

- Node.js `>=20` (verified on `v24.14.0`) and npm `>=10` (verified on `11.9.0`)
- A free [Supabase](https://supabase.com) project (or local Supabase CLI + Docker)
- A free [EMQX Cloud Serverless](https://www.emqx.com/en/cloud) deployment for the isolated MQTT POC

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

> **Security Note:** Never place `SUPABASE_SERVICE_ROLE_KEY`, database passwords, or EMQX REST secrets in `NEXT_PUBLIC_*` variables or client code.

---

## 3. Supabase Database Migrations & RLS Verification

1. Apply `supabase/migrations/20261218000001_phase01_core.sql` in **Supabase Dashboard → SQL Editor** (or via `supabase db push` if using Supabase CLI).
2. Confirm in **Table Editor / Database → Tables** that Row Level Security (`RLS`) is **enabled** on:
   - `public.profiles`
   - `public.projects`
   - `public.project_members`
3. Verify RLS isolation by running `supabase/tests/rls_verification.sql` in SQL Editor (runs inside a `BEGIN ... ROLLBACK;` block so no test data persists).
4. Generate/refresh TypeScript types when modifying schema later:
   ```bash
   npx supabase gen types typescript --project-id <project-ref> > apps/web/src/types/database.ts
   ```

---

## 4. Supabase Auth & Invite-Only Configuration

1. **Invite-only mode (Phase 01 default):**
   - In **Supabase Dashboard → Authentication → Sign In / Providers → Email**, disable **Allow new users to sign up** (`Enable sign ups = OFF`) when inviting beta testers via **Authentication → Users → Invite user**.
   - Alternatively, if using controlled invite-code registration via `/signup`, set `FLUX_INVITE_CODE` in `apps/web/.env.local` and deployment environment variables.
2. **Redirect URLs:**
   In **Supabase Dashboard → Authentication → URL Configuration**:
   - **Site URL:** `http://localhost:3000` (or your Vercel Hobby URL)
   - **Redirect URLs:**
     - `http://localhost:3000/auth/callback`
     - `http://localhost:3000/reset-password`
     - `https://<your-deployment-domain>/auth/callback`
     - `https://<your-deployment-domain>/reset-password`
3. **Email delivery constraint:**
   - Supabase's built-in email provider enforces strict hourly rate limits and displays Supabase branding on Free plans. Configure custom SMTP (e.g., Resend free tier) before onboarding multiple testers.
4. **Future public signup transition:**
   - Before enabling public self-signup, turn on Turnstile/hCaptcha in Supabase Auth, configure custom SMTP, enforce per-user/global project quotas, and verify terms/privacy readiness.

---

## 5. Isolated EMQX Cloud Serverless MQTT POC

1. Create an **EMQX Cloud Serverless** deployment and immediately set **Spend Limit = $0** so the broker pauses rather than incurring charges if free allowances (`1M session minutes/mo`, `1 GB traffic/mo`, `1M rule actions/mo`) are reached.
2. Disable anonymous authentication.
3. Under **Access Control → Authentication**, create two test device credentials:
   - `flux_poc_dev_a` (client/device ID `poc-dev-a`)
   - `flux_poc_dev_b` (client/device ID `poc-dev-b`)
4. Under **Access Control → Authorization (ACL)**, configure **deny-by-default** username-bound rules:
   - Allow `flux_poc_dev_a` `publish` to `flux/poc/devices/poc-dev-a/telemetry`
   - Allow `flux_poc_dev_a` `subscribe` to `flux/poc/devices/poc-dev-a/commands`
   - Repeat symmetrically for `flux_poc_dev_b`
   - Deny `#` and cross-device topics.
5. Under **Data Integration**, create an HTTP Server rule forwarding `flux/poc/devices/+/telemetry` with a custom `Authorization` bearer secret and SQL extracting trusted `${username}`, `${clientid}`, `${topic}`, and `${payload}` (to verify metadata trust without production DB persistence).
6. Run the automated verification harness:
   ```bash
   cd tools/mqtt-poc
   npm install
   # Populate tools/mqtt-poc/.env (gitignored)
   node --env-file=.env verify-mqtt-poc.mjs
   ```
7. Revoke `flux_poc_dev_a` in EMQX Authentication, observe whether any already-connected session is disconnected or remains active until reconnect, and confirm new connections fail:
   ```bash
   node --env-file=.env verify-mqtt-poc.mjs --verify-revoked
   ```

---

## 6. Verification Commands

From `apps/web/`:
```bash
npm run typecheck
npm run lint
npm run test
npm run build
npx playwright install chromium
npm run test:e2e
```
