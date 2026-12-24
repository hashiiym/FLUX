import type { DocsArticle } from "../types";

export const DATASTREAMS_ARTICLES: DocsArticle[] = [
  {
    category: "datastreams",
    slug: "what-is-a-datastream",
    title: "What is a datastream?",
    description: "Typed per-device data channels linking firmware keys to database validation and widgets.",
    status: "production",
    keywords: ["datastream", "channel", "schema"],
    blocks: [
      {
        type: "paragraph",
        text: "A datastream defines one named signal or control channel on a device—like `temperature`, `relay_1`, or `rgb`. Both Edge Function ingestion (`ingest-telemetry`) and Dashboard command dispatching validate payloads against each datastream's `data_type`, `direction`, bounds, and `enabled` flag.",
      },
    ],
  },
  {
    category: "datastreams",
    slug: "boolean-integer-float-and-string-types",
    title: "Boolean, integer, float and string types",
    description: "Choosing the right primitive type for switches, counters, sensors, and RGB strings.",
    status: "production",
    keywords: ["boolean", "integer", "float", "string", "types"],
    blocks: [
      {
        type: "table",
        headers: ["Type", "Example Values", "Bounds Support", "Typical Components"],
        rows: [
          ["`boolean`", "`true`, `false`", "None (`min/max` disallowed)", "Relays, LEDs, switches, motion flags"],
          ["`integer`", "`-42`, `0`, `4095`", "`min_value`, `max_value`", "Wi-Fi RSSI (`dBm`), PWM 0–100, counters, ADC"],
          ["`float`", "`26.4`, `68.2`", "`min_value`, `max_value`", "DHT temperature/humidity, distance (cm)"],
          ["`string`", "`\"#FF6326\"`, `\"0.5,-0.2\"`", "Max length 256 chars", "RGB hex colors, joystick coordinates, tag UIDs"],
        ],
      },
    ],
  },
  {
    category: "datastreams",
    slug: "channel-keys",
    title: "Channel keys",
    description: "Naming rules for immutable lowercase snake_case keys used in JSON payloads.",
    status: "production",
    keywords: ["channel_key", "snake_case", "regex"],
    blocks: [
      {
        type: "paragraph",
        text: "Every datastream on a device has a unique `channel_key` matching regex `^[a-z][a-z0-9_]{0,39}$` (lowercase start, alphanumeric or underscores, up to 40 characters). Firmware uses this exact key inside `values[channel]` or command callbacks.",
      },
      {
        type: "callout",
        variant: "tip",
        title: "UI Display Names vs. Channel Keys",
        body: "Rename a widget title (for example changing `relay_1` widget display text from `Output 1` to `Bedroom Light`) anytime in Dashboard Studio without touching `channel_key` or reflashing your ESP32.",
      },
    ],
  },
  {
    category: "datastreams",
    slug: "telemetry-versus-command-directions",
    title: "Telemetry versus command directions",
    description: "How `telemetry`, `command`, and `reported_state` directions govern ingestion and UI.",
    status: "production",
    keywords: ["direction", "telemetry", "command", "reported_state"],
    blocks: [
      {
        type: "table",
        headers: ["Direction", "Inbound MQTT Telemetry Allowed?", "Outbound Dashboard Commands Allowed?"],
        rows: [
          ["`telemetry`", "Yes (`flux/v1/devices/{id}/telemetry`)", "No (read-only sensor channels)"],
          ["`command`", "Yes (for reporting confirmed physical state)", "Yes (via `/api/v1/devices/[id]/commands`)"],
          ["`reported_state`", "Yes", "No (read-only device state mirror)"],
        ],
      },
    ],
  },
  {
    category: "datastreams",
    slug: "units-and-validation-ranges",
    title: "Units and validation ranges",
    description: "Applying physical units and rejecting out-of-range sensor glitches at ingestion time.",
    status: "production",
    keywords: ["unit", "min_value", "max_value", "range"],
    blocks: [
      {
        type: "paragraph",
        text: "For `integer` and `float` datastreams, setting optional `min_value` and `max_value` causes `ingest_telemetry_batch` and command dispatchers to reject out-of-bounds numbers (for example RSSI outside `-120..0 dBm`), preventing broken sensor reads (`-999`) from polluting historical charts.",
      },
    ],
  },
  {
    category: "datastreams",
    slug: "default-values",
    title: "Default values",
    description: "Initial channel defaults used as baseline configuration hints.",
    status: "production",
    keywords: ["default_value", "initial"],
    blocks: [
      {
        type: "paragraph",
        text: "You can assign a type-checked `default_value` when creating a datastream (such as `false` for safe-off relays or `#000000` for lamps). Defaults do **not** fabricate fake live telemetry; widgets clearly indicate `No reading yet` until the device transmits real data.",
      },
    ],
  },
  {
    category: "datastreams",
    slug: "widget-bindings",
    title: "Widget bindings",
    description: "Type and direction compatibility rules between datastreams and Dashboard Studio widgets.",
    status: "production",
    keywords: ["binding", "compatibility", "studio"],
    blocks: [
      {
        type: "paragraph",
        text: "Dashboard Studio and PostgreSQL triggers validate every binding: Switches require `boolean` + `command`; RGB controls require `string` + `command`; Gauges and Progress Bars require `integer` or `float`; cross-project device/datastream bindings are rejected with SQL error `42501`.",
      },
    ],
  },
  {
    category: "datastreams",
    slug: "datastream-limits",
    title: "Datastream limits",
    description: "Per-device datastream limits and batch size constraints on free infrastructure.",
    status: "production",
    keywords: ["limit", "16", "quota"],
    blocks: [
      {
        type: "list",
        items: [
          "**Maximum 16 datastreams per device**, enforced atomically via advisory-locked database trigger `enforce_datastream_limit()`.",
          "**Maximum 16 telemetry keys per MQTT batch**, within a `4096`-byte payload ceiling.",
          "**Disabled channels (`enabled = false`):** Blocked from receiving new telemetry or accepting dashboard commands until re-enabled.",
        ],
      },
    ],
  },
];
