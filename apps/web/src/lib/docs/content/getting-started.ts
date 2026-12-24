import type { DocsArticle } from "../types";

export const GETTING_STARTED_ARTICLES: DocsArticle[] = [
  {
    category: "getting-started",
    slug: "introduction-to-flux",
    title: "Introduction to FLUX",
    description:
      "What FLUX solves, how the multi-tenant workspace fits together, and what you can build today.",
    status: "production",
    keywords: ["overview", "architecture", "iot platform", "esp32", "mqtt"],
    blocks: [
      {
        type: "paragraph",
        text: "FLUX combines device identity, TLS MQTT ingestion, typed datastreams, visual hardware mapping, browser-based ESP32 firmware compilation/flashing, and live dashboards in one workspace. You can go from registering a device to controlling physical hardware without building a custom backend or message broker.",
      },
      {
        type: "diagram",
        kind: "architecture",
        caption: "End-to-end FLUX data and command path (MQTT over TLS -> Supabase Edge Functions -> PostgreSQL RLS -> Web Workspace).",
      },
      { type: "heading", level: 2, text: "Problems FLUX removes", id: "problems-solved" },
      {
        type: "list",
        items: [
          "**Fragmented infrastructure:** Replace separate scripts, public insecure brokers, and ad-hoc JSON parsing with one MQTT v1 contract.",
          "**Tenant leakage risk:** Every project, device, telemetry batch, and command is scoped by PostgreSQL Row Level Security (RLS).",
          "**Local IDE friction:** Configure ESP32 GPIOs visually in **Hardware Builder**, compile safely in an offline cloud sandbox, and flash directly via browser Web Serial.",
          "**Credential exposure:** Keep Wi-Fi and MQTT passwords out of cloud builds by writing them locally over USB into ESP32 NVS.",
        ],
      },
      { type: "heading", level: 2, text: "Who FLUX is built for", id: "target-users" },
      {
        type: "table",
        headers: ["Audience", "Primary Workflow"],
        rows: [
          ["Students & Makers", "Flash ESP32 firmware in Chrome/Edge and control bench relays or LEDs within minutes."],
          ["Embedded Developers", "Use the MIT-licensed FluxClient Arduino C++ SDK with strict TLS verification and ACK tracking."],
          ["Researchers & Educators", "Collect bounded historical telemetry, inspect JSON events, and export sanitized CSV datasets."],
        ],
      },
    ],
  },
  {
    category: "getting-started",
    slug: "what-you-need",
    title: "What you need",
    description: "Required hardware, browser capabilities, network conditions, and software prerequisites.",
    status: "production",
    keywords: ["requirements", "chrome", "edge", "usb", "cp210x", "2.4ghz"],
    blocks: [
      { type: "heading", level: 2, text: "For physical ESP32 hardware", id: "physical-requirements" },
      {
        type: "list",
        items: [
          "**Microcontroller:** Verified on **ESP32-WROOM** DevKit boards (`esp32:esp32:esp32`). ESP32-S3 and ESP32-C3 MQTT device profiles exist, while Browser USB flashing currently targets ESP32-WROOM.",
          "**USB Data Cable & Driver:** A charge-only USB cable will not expose a COM port. Install **Silicon Labs CP210x** or **WCH CH340** drivers if Windows Device Manager marks the adapter unknown.",
          "**Desktop Browser:** **Google Chrome** or **Microsoft Edge** (Web Serial API support is required for in-browser flashing, USB NVS provisioning, and the USB Serial Monitor).",
          "**2.4 GHz Wi-Fi Network:** ESP32 radios do not support 5 GHz-only SSIDs. Outbound TCP port **8883** (MQTTS) must be allowed.",
        ],
      },
      { type: "heading", level: 2, text: "Without physical hardware", id: "without-hardware" },
      {
        type: "paragraph",
        text: "You can test telemetry, dashboards, alerts, and command flows with no microcontroller using the built-in **Virtual Simulator** (`virtual_simulator` device profile) inside Developer Console or `tools/device-simulator/flux-simulator.mjs`.",
      },
    ],
  },
  {
    category: "getting-started",
    slug: "beta-account-access",
    title: "Beta account access",
    description: "Why FLUX runs in invite-only beta and how accounts are provisioned cleanly.",
    status: "production",
    keywords: ["invite", "signup", "beta", "login"],
    blocks: [
      {
        type: "paragraph",
        text: "FLUX operates at ₹0/month infrastructure cost using free tiers on Supabase, EMQX Cloud Serverless, and Vercel Hobby. To keep shared quotas reliable for active testers, self-service public signup is currently disabled at the authentication layer.",
      },
      {
        type: "steps",
        steps: [
          { title: "Receive invite or invite code", detail: "Ask the workspace administrator for an invited Supabase account or an active server `FLUX_INVITE_CODE`." },
          { title: "Sign in via /login", detail: "Each user gets an empty, RLS-isolated personal workspace with zero pre-populated projects or fake telemetry." },
          { title: "Password recovery", detail: "Use `/forgot-password` -> email confirmation link -> `/reset-password` whenever you need to rotate your account password." },
        ],
      },
    ],
  },
  {
    category: "getting-started",
    slug: "understanding-the-workspace",
    title: "Understanding the workspace",
    description: "Navigating Overview, Projects, Active Project tools, Developer Tools, and Settings.",
    status: "production",
    keywords: ["sidebar", "navigation", "workspace", "switcher"],
    blocks: [
      {
        type: "paragraph",
        text: "FLUX uses a contextual sidebar divided into four logical areas so switching projects preserves your active workflow:",
      },
      {
        type: "table",
        headers: ["Section", "Routes", "Purpose"],
        rows: [
          ["Workspace", "`Overview`, `Projects`", "Account-wide metrics, Welcome Tour state, and project creation/archiving."],
          ["Active project", "`Overview`, `Devices`, `Hardware`, `Datastreams`, `Dashboards`, `Automations`", "Switch projects anytime via the dropdown while keeping the same sub-view open."],
          ["Developer tools", "`Firmware Studio`, `Templates`, `Data Explorer`, `Developer Console`", "Cloud compile/USB flash, reusable blueprints, 7-day history/CSV, live events, and simulator."],
          ["General", "`Settings`, `Help & Docs`, `Sign out`", "Display name, Dark/Light theme, notifications, and public documentation."],
        ],
      },
    ],
  },
  {
    category: "getting-started",
    slug: "creating-your-first-project",
    title: "Creating your first project",
    description: "How projects isolate devices, telemetry, dashboards, and automation rules.",
    status: "production",
    keywords: ["projects", "create project", "isolation", "archive"],
    blocks: [
      {
        type: "steps",
        steps: [
          { title: "Open Projects", detail: "Navigate to `/app/projects` or click **New project** on the Workspace Overview." },
          { title: "Enter name and description", detail: "Choose a concise project name (2–80 characters, e.g., `Bench Lighting`)." },
          { title: "Atomic owner assignment", detail: "PostgreSQL triggers immediately record you in `project_members` as `owner`. Archiving a project later blocks write/command mutations until restored." },
        ],
      },
    ],
  },
  {
    category: "getting-started",
    slug: "registering-your-first-device",
    title: "Registering your first device",
    description: "Creating an ESP32 node, storing the one-time MQTT password, and broker verification.",
    status: "production",
    keywords: ["register", "mqtt_username", "uuid", "pending", "provisioned"],
    blocks: [
      {
        type: "paragraph",
        text: "Every device starts in **`pending`** status until its broker username, one-time password, and topic ACLs are verified over TLS against EMQX.",
      },
      {
        type: "steps",
        steps: [
          { title: "Click Register device", detail: "Open **Project -> Devices** and choose **ESP32 DevKit** (or **Simulated Device**)." },
          { title: "Save one-time MQTT password", detail: "Copy the displayed UUID, `flux_dev_...` username, and generated password immediately. FLUX only retains a masked hint afterward." },
          { title: "Administrator broker setup (Beta)", detail: "During the EMQX Serverless beta, an administrator creates the client credentials and 5 topic ACLs in EMQX Console, then you click **Verify Broker Credentials** to promote the device to `provisioned`." },
        ],
      },
    ],
  },
  {
    category: "getting-started",
    slug: "connecting-your-first-esp32",
    title: "Connecting your first ESP32",
    description: "End-to-end checklist from Hardware Builder or Code Studio to live MQTTS connection.",
    status: "preview",
    keywords: ["esp32", "flash", "usb provisioning", "connect"],
    blocks: [
      {
        type: "steps",
        steps: [
          { title: "Map hardware pins (optional)", detail: "In **Project -> Hardware**, pick a preset (such as **2-Relay + Bench LED**) or add LEDs/sensors and click **Save Hardware & Generate Firmware**." },
          { title: "Compile in Code Studio", detail: "Open **Project -> Firmware**, select your ESP32 device, and click **Compile**. FLUX compiles offline inside an isolated Vercel Sandbox." },
          { title: "Flash over USB Web Serial", detail: "Click **Flash USB**, confirm the overwrite dialog, select your CP210x/CH340 COM port, and hold **BOOT** if bootloader sync stalls." },
          { title: "Provision Wi-Fi & MQTT via Quick Setup", detail: "Open **Quick Setup -> USB Serial NVS Configuration**, enter Wi-Fi + Device UUID + MQTT credentials + Root CA PEM, and send. Never embed secrets in cloud code!" },
        ],
      },
    ],
  },
  {
    category: "getting-started",
    slug: "your-first-dashboard",
    title: "Your first dashboard",
    description: "Creating a dashboard, binding widgets, and verifying Confirmed actuator ACKs.",
    status: "production",
    keywords: ["dashboard", "widgets", "ack", "switch", "gauge"],
    blocks: [
      {
        type: "paragraph",
        text: "Hardware Builder can generate a bound dashboard automatically (`Create matching dashboard`). You can also create and customize layouts manually in **Dashboards -> New Dashboard -> Edit in Studio**.",
      },
      {
        type: "callout",
        variant: "info",
        title: "Requested vs. Confirmed State",
        body: "When you toggle a Switch or RGB control, FLUX displays `Pending ACK` until your ESP32 executes the hardware change and returns an ACK packet on `flux/v1/devices/{id}/ack`. Buttons never fake an `ON` state prematurely.",
      },
    ],
  },
  {
    category: "getting-started",
    slug: "simulator-only-quickstart",
    title: "Simulator-only quickstart",
    description: "Run real MQTTS telemetry, dashboard charts, and command ACKs without owning an ESP32.",
    status: "production",
    keywords: ["virtual simulator", "no hardware", "cli"],
    blocks: [
      {
        type: "steps",
        steps: [
          { title: "Register a Virtual Simulator device", detail: "Under **Devices**, choose hardware type `Simulated Device (Virtual)`, configure EMQX credentials, and verify to `provisioned`." },
          { title: "Create numeric and switch datastreams", detail: "Add `temperature` (`float`, `telemetry`), `rssi_dbm` (`integer`, `telemetry`), and `led` (`boolean`, `command`)." },
          { title: "Publish bursts from Developer Console", detail: "Open **Developer Console -> Virtual Simulator Burst**, enter the device MQTT password (held in browser state only, never saved server-side), and emit real MQTTS telemetry bursts respecting the 10-second floor." },
        ],
      },
    ],
  },
];
