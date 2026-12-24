import type { DocsArticle } from "../types";

export const PLATFORM_LIMITS_ARTICLES: DocsArticle[] = [
  {
    category: "platform-limits",
    slug: "hardware-and-browser-support",
    title: "Hardware & browser support",
    description: "Verified boards, Web Serial browser requirements, and planned non-ESP32 targets.",
    status: "production",
    keywords: ["esp32", "chrome", "edge", "browser", "hardware"],
    blocks: [
      {
        type: "table",
        headers: ["Surface", "Supported Now", "Fallback / Planned"],
        rows: [
          ["Hardware Flashing & Cloud Builds", "`ESP32-WROOM` (`esp32:esp32:esp32`)", "ESP32-S3 / C3 MQTT profiles exist; ESP8266 / RP2040 / STM32 planned"],
          ["Browser USB Flashing & Serial Monitor", "Desktop Chrome & Edge (`navigator.serial` over HTTPS / `localhost`)", "Arduino IDE + `FluxClient` 0.1.0 ZIP for Firefox, Safari & mobile"],
          ["Dashboards & Workspace UI", "All modern desktop & mobile browsers (`360px+`)", "PWA installable manifest (`/manifest.webmanifest`)"],
        ],
      },
    ],
  },
  {
    category: "platform-limits",
    slug: "beta-quotas-and-retention",
    title: "Beta quotas and telemetry retention",
    description: "Zero-cost operational boundaries across devices, datastreams, cloud compiles, and data retention.",
    status: "production",
    keywords: ["quotas", "limits", "retention", "free tier", "hobby"],
    blocks: [
      {
        type: "table",
        headers: ["Resource", "Enforced Limit", "When Reached"],
        rows: [
          ["Global Active Devices", "`5` active devices globally (unarchived, unrevoked)", "Registration blocked (`HTTP 400`); archive an unused device first."],
          ["Datastreams / Mappings per Device", "`16` channels", "Creation blocked cleanly by PostgreSQL trigger."],
          ["Minimum Telemetry Interval", "`>= 10s` (`60s` default)", "`FluxClient` & Simulator clamp intervals `< 10s` to `10s`."],
          ["Telemetry Payload Size", "`4096` bytes max, `16` values/batch", "Oversized packets rejected (`HTTP 413`)."],
          ["Daily Event Ceiling", "`12,000` events/day global guardrail", "Warning emitted at `80%`; ingestion throttled to protect free tier."],
          ["Raw Telemetry Retention", "`7 days`", "Daily cleanup drops expired batches while preserving latest `device_state`."],
          ["Cloud Compilations (Preview)", "`10`/user/day · `30`/user/mo · `2.4` global CPU-hr/mo · `12 GB` egress · `2` concurrent", "Only cloud compile disables (`Cloud build limit reached. You can still flash a compiled firmware file.`)."],
          ["Dashboards / Widgets / Sketches / Rules", "`10` dashboards, `20` widgets/dash, `15` sketches, `10` rules, `5` schedules per project", "Enforced atomically by PostgreSQL advisory triggers."],
        ],
      },
    ],
  },
];
