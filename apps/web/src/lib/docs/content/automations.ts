import type { DocsArticle } from "../types";

export const AUTOMATIONS_ARTICLES: DocsArticle[] = [
  {
    category: "automations",
    slug: "creating-an-automation",
    title: "Creating an automation",
    description: "Setting up threshold rules and offline monitors inside Project -> Automations.",
    status: "preview",
    keywords: ["automations", "rules", "alerts"],
    blocks: [
      {
        type: "paragraph",
        text: "Each project supports up to **10 automation rules** and **5 schedules**. Open **Project -> Automations**, select a device, choose `telemetry_threshold` or `device_offline`, set cooldown (`>= 60s`), and save.",
      },
    ],
  },
  {
    category: "automations",
    slug: "conditions-and-actions",
    title: "Conditions and actions",
    description: "Supported rule triggers and alert vs. device-command responses.",
    status: "preview",
    keywords: ["conditions", "operators", "alert_only", "device_command"],
    blocks: [
      {
        type: "table",
        headers: ["Trigger / Action", "Supported Options"],
        rows: [
          ["Trigger Types", "`telemetry_threshold` (on live ingest), `device_offline` (connectivity transition)"],
          ["Operators", "`gt` (`>`), `gte` (`>=`), `lt` (`<`), `lte` (`<=`), `eq` (`==`)"],
          ["Action Types", "`alert_only` (creates `alert_events` notification), `device_command` (dispatches command to a boolean/numeric/string channel)"],
        ],
      },
    ],
  },
  {
    category: "automations",
    slug: "thresholds",
    title: "Thresholds",
    description: "Evaluating numeric sensor readings in the ingestion pipeline without polling loops.",
    status: "preview",
    keywords: ["threshold", "temperature", "ingest-telemetry"],
    blocks: [
      {
        type: "paragraph",
        text: "`ingest-telemetry` evaluates enabled threshold rules immediately inside PostgreSQL whenever a matching `integer` or `float` channel arrives.",
      },
    ],
  },
  {
    category: "automations",
    slug: "hysteresis",
    title: "Hysteresis",
    description: "Preventing noisy sensor jitter from repeatedly firing alerts near a boundary.",
    status: "preview",
    keywords: ["hysteresis", "debounce", "cooldown"],
    blocks: [
      {
        type: "paragraph",
        text: "Combining **hysteresis** (dead-band margin `0–10000`) with a **cooldown** (`60–86400` seconds) stops fluctuating readings around a threshold (e.g., `29.9°C <-> 30.1°C`) from spamming alerts or oscillating relays.",
      },
    ],
  },
  {
    category: "automations",
    slug: "scheduling-and-timezone-behavior",
    title: "Scheduling and timezone behavior",
    description: "Manual Run Now execution, intervals, IANA timezones, and free-tier cron realities.",
    status: "preview",
    keywords: ["schedules", "timezone", "cron", "run now"],
    blocks: [
      {
        type: "callout",
        variant: "info",
        title: "Honest Free-Tier Schedule Behavior",
        body: "FLUX clearly distinguishes manual **Run Now** execution (`/api/v1/projects/[id]/schedules/[scheduleId]/run`) from unattended background ticks. Without an external free cron webhook hitting the scheduled runner, schedules do not execute automatically on an idle serverless free tier.",
      },
    ],
  },
  {
    category: "automations",
    slug: "notifications",
    title: "Notifications",
    description: "In-app header bell unread counts, acknowledgement, and severity filtering.",
    status: "preview",
    keywords: ["bell", "notifications", "preferences", "severity"],
    blocks: [
      {
        type: "paragraph",
        text: "Triggered alerts appear in both **Project -> Automations** and the header **Alerts bell menu** (`/api/v1/alerts`) with `info`, `warn`, or `critical` severity, one-click acknowledgement, and per-user preferences (`Settings` / `/api/v1/profile/notifications`). Browser Web Push requires HTTPS opt-in.",
      },
    ],
  },
  {
    category: "automations",
    slug: "execution-history",
    title: "Execution history",
    description: "Auditing every automation trigger, skipped cooldown, or command dispatch result.",
    status: "preview",
    keywords: ["automation_executions", "audit"],
    blocks: [
      {
        type: "paragraph",
        text: "Every evaluation writes a structured row to `public.automation_executions` recording timestamp, trigger metric value, action status, and any linked command UUID.",
      },
    ],
  },
  {
    category: "automations",
    slug: "device-command-actions",
    title: "Device command actions",
    description: "Triggering safe low-voltage actuator commands automatically when sensor rules trip.",
    status: "preview",
    keywords: ["device_command", "actuator", "relay"],
    blocks: [
      {
        type: "paragraph",
        text: "Rules can dispatch commands to any enabled `command` datastream inside the same project. Cross-project rule actions are rejected at the PostgreSQL trigger layer.",
      },
    ],
  },
  {
    category: "automations",
    slug: "safety-considerations",
    title: "Safety considerations",
    description: "Why hardware interlocks and local ESP32 failsafes must never depend solely on cloud rules.",
    status: "production",
    keywords: ["safety", "failsafe", "offline", "low-voltage"],
    blocks: [
      {
        type: "callout",
        variant: "security",
        title: "Non-Safety-Critical Cloud Automations",
        body: "Cloud alerts and automated commands depend on Wi-Fi, EMQX broker uptime, and free-tier quotas. Never rely on cloud rules for life safety, thermal cutoff, or mains high-voltage switching—enforce local watchdogs and hardware cutoffs directly in firmware.",
      },
    ],
  },
];
