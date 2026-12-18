# FLUX

> **Where hardware meets software.** Public, multi-user IoT infrastructure designed for everyone.

## Overview

FLUX removes the boilerplate of building custom websites, databases, and messaging pipelines for every hardware prototype. Users own isolated projects, devices, telemetry streams, and dashboards on shared multi-tenant infrastructure.

**Current Stage:** Phase 01 (Foundation — Brand, Landing Page, Authentication, Multi-Tenant Workspaces, Project CRUD, PostgreSQL RLS, and Isolated MQTT POC Tooling).

## Repository Layout

- `apps/web/` — Next.js App Router web application (TypeScript, Tailwind CSS, Lucide, Zod, Supabase SSR)
- `apps/web/public/brand/` — Supplied FLUX logo assets, favicons, and `brand-tokens.css`
- `supabase/migrations/` — Versioned PostgreSQL schema and Row Level Security policies
- `supabase/tests/` — Database RLS isolation and role escalation test suite
- `tools/mqtt-poc/` — Isolated EMQX Cloud Serverless TLS/ACL/revocation proof-of-concept verifier
- `docs/` — [PRD](docs/PRD.md), [Phase 01 Spec](docs/PHASE_01.md), [Design System](docs/DESIGN_SYSTEM.md), [Architecture](docs/ARCHITECTURE.md), [Setup Guide](docs/SETUP.md), and [Phase 01 Report](docs/PHASE_01_REPORT.md)
- `supabase/functions/`, `firmware/esp32/`, `tools/device-simulator/` — Reserved for Phase 02+

## Quick Start

```bash
cd apps/web
npm install
cp ../../.env.example .env.local
npm run dev
```

See [docs/SETUP.md](docs/SETUP.md) for full Supabase, EMQX Cloud Serverless POC, migration, and verification instructions.
