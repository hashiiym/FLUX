import type { DocsArticle } from "../types";

export const DASHBOARD_STUDIO_ARTICLES: DocsArticle[] = [
  {
    category: "dashboard-studio",
    slug: "creating-a-dashboard",
    title: "Creating a dashboard",
    description: "Building dedicated monitoring and control panels per project.",
    status: "production",
    keywords: ["dashboard", "create", "project"],
    blocks: [
      {
        type: "paragraph",
        text: "Open **Project -> Dashboards -> New Dashboard** (up to 10 dashboards per project, each holding up to 20 widgets) or let Hardware Builder / Templates auto-create a pre-bound dashboard for you.",
      },
    ],
  },
  {
    category: "dashboard-studio",
    slug: "editing-dashboard-layouts",
    title: "Editing dashboard layouts",
    description: "Switching into Studio edit mode to reorder and size cards.",
    status: "production",
    keywords: ["edit studio", "reorder", "drag", "drop"],
    blocks: [
      {
        type: "paragraph",
        text: "Click **Edit in Studio** (`/app/projects/[id]/dashboards/[dashboardId]/edit`). Reorder cards via drag-and-drop handles or accessible **Move Up / Move Down** buttons, adjust widths, then click **Save Layout**.",
      },
    ],
  },
  {
    category: "dashboard-studio",
    slug: "adding-and-removing-widgets",
    title: "Adding and removing widgets",
    description: "Browsing widget categories and cleanly removing obsolete panels.",
    status: "production",
    keywords: ["add widget", "palette", "remove"],
    blocks: [
      {
        type: "paragraph",
        text: "Inside **Edit in Studio**, browse widgets grouped into **Sensors & Displays**, **Controls & Actuators**, and **Charts & Activity**. Clicking a widget adds a preview card immediately to your draft layout until saved.",
      },
    ],
  },
  {
    category: "dashboard-studio",
    slug: "binding-widgets-to-datastreams",
    title: "Binding widgets to datastreams",
    description: "Selecting project devices, filtering compatible channels, and creating missing channels inline.",
    status: "production",
    keywords: ["binding", "channel", "inline create"],
    blocks: [
      {
        type: "paragraph",
        text: "Select any widget to inspect its **Bound project device** and **Bound datastream**. Incompatible channel types are disabled automatically with a clear explanation. You can also create a missing channel inline via **+ Create Compatible Channel**.",
      },
    ],
  },
  {
    category: "dashboard-studio",
    slug: "widget-sizing-and-icons",
    title: "Widget sizing and icons",
    description: "Customizing widget titles, desktop 4-column spans, and semantic Lucide icons.",
    status: "preview",
    keywords: ["icon", "span", "width", "rename"],
    blocks: [
      {
        type: "paragraph",
        text: "Set width (`1`, `2`, `3`, or `4` columns on desktop) and choose from 12 hardware-oriented icons (`lightbulb`, `fan`, `lamp`, `power`, `thermometer`, `droplets`, `gauge`, `palette`, `cpu`, `zap`, `activity`) without modifying your firmware or breaking datastream bindings.",
      },
    ],
  },
  {
    category: "dashboard-studio",
    slug: "responsive-dashboard-layouts",
    title: "Responsive dashboard layouts",
    description: "How 4-column desktop Studio grids adapt smoothly down to 360px mobile screens.",
    status: "production",
    keywords: ["responsive", "mobile", "360px", "grid"],
    blocks: [
      {
        type: "paragraph",
        text: "On mobile viewports (`< 640px`), multi-column widget spans automatically stack cleanly at full width (`1` column) with touch-friendly sliders, joysticks (`touch-none`), and readable labels without horizontal overflow.",
      },
    ],
  },
  {
    category: "dashboard-studio",
    slug: "requested-versus-confirmed-actuator-state",
    title: "Requested versus confirmed actuator state",
    description: "Why FLUX never toggles a physical switch UI as changed before its hardware ACK arrives.",
    status: "preview",
    keywords: ["requested", "confirmed", "ack", "safety"],
    blocks: [
      {
        type: "paragraph",
        text: "Actuator widgets render the **Confirmed** `device_state` value separately from any active command. While awaiting confirmation from your ESP32, the widget displays a calm `Req: ... · pending` indicator and preserves the last confirmed button highlight until `ingest-ack` confirms execution.",
      },
    ],
  },
  {
    category: "dashboard-studio",
    slug: "command-acknowledgement-and-timeout-behavior",
    title: "Command acknowledgement and timeout behavior",
    description: "Default 30-second command TTL expiry and offline command rejection.",
    status: "production",
    keywords: ["ttl", "30s", "expired", "command"],
    blocks: [
      {
        type: "paragraph",
        text: "Commands carry a default `30s` `expires_at` timestamp (configurable 5–300s via API). If an offline ESP32 reconnects late and sees an expired command on `flux/v1/devices/{id}/commands`, `FluxClient` discards it and publishes a `rejected` ACK (`COMMAND_EXPIRED`) rather than toggling an unattended relay.",
      },
    ],
  },
  {
    category: "dashboard-studio",
    slug: "dashboard-duplication",
    title: "Dashboard duplication",
    description: "Cloning an entire layout and widget configuration to customize safely.",
    status: "preview",
    keywords: ["duplicate", "clone"],
    blocks: [
      {
        type: "paragraph",
        text: "Use `POST /api/v1/projects/[id]/dashboards/[dashboardId]/duplicate` (or the Duplicate action on Dashboards) to copy a layout, widgets, bindings, and icon settings cleanly into a new draft dashboard.",
      },
    ],
  },
];
