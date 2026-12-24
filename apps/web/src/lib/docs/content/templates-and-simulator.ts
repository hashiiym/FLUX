import type { DocsArticle } from "../types";

export const TEMPLATES_SIMULATOR_ARTICLES: DocsArticle[] = [
  {
    category: "templates-and-simulator",
    slug: "built-in-templates",
    title: "Built-in templates",
    description: "Starter blueprints for DHT monitoring, RGB lighting, ultrasonic range, RFID, and relay nodes.",
    status: "preview",
    keywords: ["templates", "dht", "rgb", "ultrasonic", "rfid", "home automation"],
    blocks: [
      {
        type: "paragraph",
        text: "Open **Project -> Templates** (`/app/projects/[id]/templates`) to browse built-in starter templates: **DHT Environmental Monitor**, **RGB PWM Lighting Controller**, **Ultrasonic Distance Monitor**, **RFID Event Counter**, and **Home Automation Switchboard**.",
      },
    ],
  },
  {
    category: "templates-and-simulator",
    slug: "creating-projects-from-templates",
    title: "Deploying a template into your project",
    description: "Instantiating devices, datastreams, and pre-bound dashboards in one click.",
    status: "preview",
    keywords: ["instantiate", "deploy", "dashboard"],
    blocks: [
      {
        type: "paragraph",
        text: "Click **Deploy Template** (`/api/v1/projects/[id]/templates/instantiate`) to create a pending device (subject to the 5-device global cap) or apply channels onto an existing device, plus generate its bound starter dashboard without modifying existing unrelated devices.",
      },
    ],
  },
  {
    category: "templates-and-simulator",
    slug: "template-import-export",
    title: "Template import and export",
    description: "Saving custom device blueprints and exporting sanitized JSON templates across projects.",
    status: "preview",
    keywords: ["import", "export", "json", "device_templates"],
    blocks: [
      {
        type: "paragraph",
        text: "Save custom device specifications (datastreams, widgets, and credential-free code snippets) into `public.device_templates` or export/import JSON blueprints. Templates never include device passwords or project secrets.",
      },
    ],
  },
  {
    category: "templates-and-simulator",
    slug: "virtual-devices",
    title: "Virtual devices",
    description: "Testing FLUX workflows end-to-end with the `virtual_simulator` device type.",
    status: "production",
    keywords: ["virtual_simulator", "no hardware"],
    blocks: [
      {
        type: "paragraph",
        text: "A `virtual_simulator` device behaves identically at the MQTT TLS and PostgreSQL ingestion layers as a physical ESP32—except its badge clearly identifies it as simulated, and Hardware Builder warns before attempting USB flashing.",
      },
    ],
  },
  {
    category: "templates-and-simulator",
    slug: "simulated-telemetry",
    title: "Simulated telemetry",
    description: "Generating realistic telemetry bursts through the Console or CLI simulator.",
    status: "production",
    keywords: ["simulator", "mqtts", "flux-simulator"],
    blocks: [
      {
        type: "code",
        language: "bash",
        filename: "CLI Simulator (Optional)",
        code: `node tools/device-simulator/flux-simulator.mjs \\
  --device-id <DEVICE_UUID> \\
  --username <FLUX_DEV_USERNAME> \\
  --password <DEVICE_MQTT_PASSWORD> \\
  --interval 15`,
      },
    ],
  },
  {
    category: "templates-and-simulator",
    slug: "simulated-command-responses",
    title: "Simulated command responses",
    description: "Dispatching real ACKs from Developer Console to verify switches and dashboards.",
    status: "production",
    keywords: ["ack", "simulator", "command_id"],
    blocks: [
      {
        type: "paragraph",
        text: "Inside **Developer Console**, paste a pending `command_id` (or use `flux-simulator.mjs`) to send an `executed` ACK packet over MQTTS back into `ingest-ack`, watching your Dashboard Switch transition cleanly from Pending to Confirmed.",
      },
    ],
  },
  {
    category: "templates-and-simulator",
    slug: "differences-between-simulated-and-physical-devices",
    title: "Simulated versus physical devices",
    description: "Key differences in firmware, hardware pins, and verification labels.",
    status: "production",
    keywords: ["simulated vs physical", "transparency"],
    blocks: [
      {
        type: "paragraph",
        text: "FLUX never fabricates telemetry or passes simulated readings off as physical sensor verification. Virtual simulators test cloud ingestion, dashboards, alerts, and command round-trips; physical verification still requires flashing and measuring a real ESP32 board.",
      },
    ],
  },
];
