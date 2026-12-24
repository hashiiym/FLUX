import type { DocsArticle } from "../types";

export const EXPLORER_CONSOLE_ARTICLES: DocsArticle[] = [
  {
    category: "explorer-and-console",
    slug: "historical-telemetry",
    title: "Historical telemetry",
    description: "Querying persisted telemetry batches inside bounded 7-day storage.",
    status: "production",
    keywords: ["data explorer", "telemetry", "history"],
    blocks: [
      {
        type: "paragraph",
        text: "**Project -> Data Explorer** (`/app/projects/[id]/telemetry`) inspects persisted telemetry batches stored in `public.telemetry` within the active 7-day retention window.",
      },
    ],
  },
  {
    category: "explorer-and-console",
    slug: "filters-and-time-ranges",
    title: "Filters and time ranges",
    description: "Filtering by 1h, 24h, 7d ranges, device, and channel key with paginated results.",
    status: "production",
    keywords: ["1h", "24h", "7d", "pagination"],
    blocks: [
      {
        type: "paragraph",
        text: "All queries require a bounded time range (`1h`, `24h`, or `7d`) and paginate 10–100 rows per page (`telemetryExplorerQuerySchema`) so PostgreSQL Free Tier memory stays well within bounds.",
      },
    ],
  },
  {
    category: "explorer-and-console",
    slug: "csv-export",
    title: "CSV export",
    description: "Safe spreadsheet-friendly CSV download with formula-injection neutralization.",
    status: "production",
    keywords: ["csv", "export", "formula injection"],
    blocks: [
      {
        type: "paragraph",
        text: "Clicking **Export CSV** streams UTF-8 rows via `formatTelemetryCsv()`. Any cell starting with `=`, `+`, `-`, `@`, `\\t`, or `\\r` is sanitized with a leading `'` via `sanitizeCsvCell()` to prevent Excel/Google Sheets CSV injection.",
      },
    ],
  },
  {
    category: "explorer-and-console",
    slug: "device-logs",
    title: "Device logs",
    description: "Sending structured `info`, `warn`, and `error` device logs over MQTT.",
    status: "production",
    keywords: ["ingest-log", "logs", "flux.log"],
    blocks: [
      {
        type: "paragraph",
        text: "Firmware calls `flux.log(\"warn\", \"DHT sensor returned NaN\")` to publish to `flux/v1/devices/{id}/logs`, persisted via the `ingest-log` Edge Function (note: `ingest-log` stays capped cleanly under EMQX rule budgets).",
      },
    ],
  },
  {
    category: "explorer-and-console",
    slug: "mqtt-message-inspection",
    title: "MQTT message inspection",
    description: "Viewing real-time sanitized JSON event payloads in Developer Console.",
    status: "production",
    keywords: ["developer console", "events", "inspect"],
    blocks: [
      {
        type: "paragraph",
        text: "Open **Project -> Developer Console** (`/app/projects/[id]/console`) to stream `telemetry`, `status`, `command`, `ack`, `log`, and `system` events via Realtime. Expand any row to inspect sanitized JSON payloads without credential exposure.",
      },
    ],
  },
  {
    category: "explorer-and-console",
    slug: "command-lifecycle",
    title: "Command lifecycle",
    description: "Tracking `queued`, `published`, `acknowledged`, `failed`, `rejected`, and `timed_out` states.",
    status: "production",
    keywords: ["command lifecycle", "queued", "published", "acknowledged"],
    blocks: [
      {
        type: "table",
        headers: ["State", "Meaning"],
        rows: [
          ["`queued`", "Authorized by RLS and inserted into `public.commands`."],
          ["`published`", "Dispatched cleanly to EMQX Cloud REST API (`/api/v5/publish`)."],
          ["`acknowledged`", "ESP32 returned `executed` ACK via `ingest-ack` with `reported_value`."],
          ["`rejected` / `failed`", "Broker dispatch failed or firmware rejected invalid/expired command."],
          ["`timed_out`", "`expires_at` passed without ACK; expired automatically by DB RPC."],
        ],
      },
    ],
  },
  {
    category: "explorer-and-console",
    slug: "acknowledgements",
    title: "Acknowledgements",
    description: "How `ingest-ack` validates command ownership and updates confirmed `device_state`.",
    status: "production",
    keywords: ["ingest-ack", "reported_value", "device_state"],
    blocks: [
      {
        type: "paragraph",
        text: "When firmware executes a command, `FluxClient` publishes `{\"schema_version\":1,\"command_id\":\"...\",\"status\":\"executed\",\"reported_value\":...}` to `flux/v1/devices/{id}/ack`. `ingest-ack` verifies broker username binding and marks the command `acknowledged`.",
      },
    ],
  },
  {
    category: "explorer-and-console",
    slug: "debugging-communication-problems",
    title: "Debugging communication problems",
    description: "Isolating Wi-Fi, EMQX ACLs, webhook auth, and datastream mismatches step by step.",
    status: "production",
    keywords: ["debug", "webhook", "acl", "console"],
    blocks: [
      {
        type: "steps",
        steps: [
          { title: "Check Serial Monitor first", detail: "Verify Wi-Fi IP, NTP UTC sync, and `[FLUX] MQTTS connected.` before blaming the web app." },
          { title: "Check Device Verification status", detail: "Make sure the device is `provisioned` (not `pending` or `revoked`)." },
          { title: "Inspect Developer Console events", detail: "Look for `rejected` / `system` events showing unknown channel keys or out-of-range numeric values." },
        ],
      },
    ],
  },
];
