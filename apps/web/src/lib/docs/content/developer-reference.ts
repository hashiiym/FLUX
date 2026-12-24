import type { DocsArticle } from "../types";

export const DEVELOPER_REFERENCE_ARTICLES: DocsArticle[] = [
  {
    category: "developer-reference",
    slug: "architecture",
    title: "System Architecture",
    description: "Event-driven multi-tenant architecture connecting ESP32 nodes, EMQX Serverless, Supabase, and Next.js.",
    status: "production",
    keywords: ["architecture", "nextjs", "supabase", "emqx"],
    blocks: [
      {
        type: "diagram",
        kind: "architecture",
        caption: "Zero-worker event-driven FLUX architecture across EMQX, Supabase, and Next.js.",
      },
      {
        type: "paragraph",
        text: "FLUX avoids paid background workers by pairing EMQX Cloud Serverless HTTP Data Integration rules with Supabase PostgreSQL RLS + `SECURITY DEFINER` RPCs and Fluid Compute Next.js Route Handlers.",
      },
    ],
  },
  {
    category: "developer-reference",
    slug: "mqtt-protocol-v1",
    title: "MQTT Protocol v1",
    description: "Canonical topic namespace, JSON envelopes, QoS, and timestamp validation.",
    status: "production",
    keywords: ["mqtt v1", "topics", "telemetry", "commands", "ack"],
    blocks: [
      {
        type: "diagram",
        kind: "mqtt-topics",
        caption: "Strict username-bound publish/subscribe topic ACLs under flux/v1/devices/{device_id}/.",
      },
      {
        type: "code",
        language: "json",
        filename: "Telemetry, Command & ACK Envelopes",
        code: `// Publish: flux/v1/devices/{device_id}/telemetry (QoS 0)
{"schema_version":1,"message_id":"boot01-000128","timestamp":"2026-12-25T10:30:00Z","values":{"temperature":28.6,"rssi_dbm":-42}}

// Subscribe: flux/v1/devices/{device_id}/commands (QoS 1, never retained)
{"schema_version":1,"command_id":"uuid","channel":"relay_1","value":true,"issued_at":"...Z","expires_at":"...Z"}

// Publish: flux/v1/devices/{device_id}/ack (QoS 1)
{"schema_version":1,"command_id":"uuid","status":"executed","reported_value":true,"timestamp":"...Z"}`,
      },
    ],
  },
  {
    category: "developer-reference",
    slug: "rest-api-reference",
    title: "REST API Reference",
    description: "Verified App Router endpoints under `/api/v1/*`.",
    status: "production",
    keywords: ["api", "rest", "endpoints", "v1"],
    blocks: [
      {
        type: "table",
        headers: ["Endpoint", "Methods", "Auth / Purpose"],
        rows: [
          ["`/api/v1/projects` & `/api/v1/projects/[id]`", "GET, POST, PATCH, DELETE", "User SSR session; project CRUD."],
          ["`/api/v1/projects/[id]/devices` & `.../[deviceId]`", "GET, POST, PATCH, DELETE", "Device CRUD, `rotate`, and `verify` broker connectivity."],
          ["`/api/v1/projects/[id]/hardware-mappings`", "GET, POST", "GPIO validation, datastream/dashboard sync, codegen (Phase 10 preview)."],
          ["`/api/v1/projects/[id]/firmware/compile` & `/quota`", "POST / GET", "Sandbox compiler stream & Hobby quota check (Phase 10 preview)."],
          ["`/api/v1/projects/[id]/sketches` & `.../[sketchId]`", "GET, POST, PATCH, DELETE", "Saved sketches CRUD (max 15/project)."],
          ["`/api/v1/devices/[id]/commands` & `/telemetry` & `/state`", "POST / GET", "Authorized command dispatch, bounded history (`json`/`csv`), latest state."],
          ["`/api/v1/projects/[id]/dashboards` & `.../widgets` & `.../duplicate`", "GET, POST, PUT, PATCH, DELETE", "Dashboard Studio layout save & cloning."],
          ["`/api/v1/projects/[id]/automations`, `/schedules/[id]/run`, `/events`, `/templates`, `/alerts`", "Various", "Automation rules, manual schedule triggers, Realtime console events, templates, alerts."],
        ],
      },
    ],
  },
  {
    category: "developer-reference",
    slug: "webhook-contracts",
    title: "Webhook Contracts",
    description: "Supabase Edge Function ingestion contracts for EMQX HTTP Server actions.",
    status: "production",
    keywords: ["webhooks", "ingest-telemetry", "ingest-status", "ingest-ack", "ingest-log"],
    blocks: [
      {
        type: "paragraph",
        text: "Deployed Edge Functions (`ingest-telemetry`, `ingest-status`, `ingest-ack`, `ingest-log`) run with `--no-verify-jwt` and enforce dedicated `Bearer <FLUX_EMQX_WEBHOOK_SECRET>` authentication, verifying trusted broker metadata (`username` + topic `device_id`) rather than trusting payload IDs.",
      },
    ],
  },
  {
    category: "developer-reference",
    slug: "supabase-migrations-and-rls",
    title: "Supabase Migrations & Row Level Security",
    description: "Versioned SQL migrations (`01` through `14`) and multi-tenant isolation model.",
    status: "production",
    keywords: ["supabase", "migrations", "rls", "sql"],
    blocks: [
      {
        type: "paragraph",
        text: "All `14` migrations live under `supabase/migrations/`. Every user-accessible table enables RLS using non-recursive `SECURITY DEFINER` helpers (`is_project_member`, `is_project_owner`, `is_device_member`). Direct client writes to `telemetry`, `device_state`, `usage_daily`, `platform_cloud_build_settings`, and `automation_executions` are revoked.",
      },
    ],
  },
  {
    category: "developer-reference",
    slug: "self-hosting-and-environment",
    title: "Self-Hosting, Environment Variables & EMQX",
    description: "Environment variables, Vercel deployment, EMQX configuration, and contributing safely.",
    status: "production",
    keywords: ["self-host", "env", "vercel", "emqx", "contributing"],
    blocks: [
      {
        type: "table",
        headers: ["Variable", "Scope", "Purpose"],
        rows: [
          ["`NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`", "Web App (Public/SSR)", "Supabase project connection"],
          ["`FLUX_INVITE_CODE`", "Web Server Only", "Optional server-side invite code gate on `/signup`"],
          ["`EMQX_REST_API_URL` / `KEY` / `SECRET`", "Web Server Only", "Server-side command publish to EMQX `/api/v5/publish`"],
          ["`FLUX_EMQX_WEBHOOK_SECRET`", "Edge Functions Only", "Shared bearer token verifying EMQX HTTP forwarding rules"],
          ["`VERCEL_OIDC_TOKEN` / `FLUX_VERCEL_SANDBOX_SNAPSHOT_ID` / `FLUX_CLOUD_COMPILE_DISABLED`", "Web Server Only", "Cloud Firmware Studio Vercel Sandbox auth, snapshot ID & kill switch"],
        ],
      },
      {
        type: "paragraph",
        text: "Never commit `.env`, `.env.local`, `.env.vercel`, `.vercel/`, or `secrets.h`. Open pull requests against feature branches via GitHub Issues with passing `typecheck`, `lint`, `vitest`, and `playwright` outputs.",
      },
    ],
  },
];
