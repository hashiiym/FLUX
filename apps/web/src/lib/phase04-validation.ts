import { z } from "zod";
import type { DatastreamRow, WidgetType } from "@/types/database";
import { TELEMETRY_RANGES } from "@/lib/phase03-validation";
import { uuidSchema } from "@/lib/validation";

export const WIDGET_TYPES = [
  "value",
  "gauge",
  "line_chart",
  "switch",
  "button",
  "slider",
  "status",
  "text",
  "terminal",
  "rgb_control",
  "joystick",
  "numeric_input",
  "vertical_slider",
  "dropdown",
  "segmented",
  "momentary",
  "led_indicator",
  "progress_bar",
  "multi_chart",
  "event_list",
  "data_table",
] as const;

export const WIDGET_LABELS: Record<WidgetType, string> = {
  value: "Value Card",
  gauge: "Radial Gauge",
  line_chart: "Line Chart",
  switch: "Actuator Switch",
  button: "Command Button",
  slider: "Numeric Slider",
  status: "Connectivity Status",
  text: "Text / Annotation",
  terminal: "Device Terminal",
  rgb_control: "RGB Color Control",
  joystick: "Bench Joystick",
  numeric_input: "Numeric Input",
  vertical_slider: "Vertical / Stepped Slider",
  dropdown: "Option Dropdown",
  segmented: "Segmented Control",
  momentary: "Momentary Button",
  led_indicator: "LED Indicator",
  progress_bar: "Level / Progress Bar",
  multi_chart: "Multi-Channel Chart",
  event_list: "Event List",
  data_table: "Telemetry Table",
};

export const WIDGET_CATEGORIES: { label: string; types: WidgetType[] }[] = [
  {
    label: "Sensors & Displays",
    types: ["value", "gauge", "progress_bar", "led_indicator", "status", "text"],
  },
  {
    label: "Controls & Actuators",
    types: [
      "switch",
      "rgb_control",
      "joystick",
      "slider",
      "vertical_slider",
      "numeric_input",
      "dropdown",
      "segmented",
      "momentary",
      "button",
    ],
  },
  {
    label: "Charts & Activity",
    types: ["line_chart", "multi_chart", "event_list", "data_table", "terminal"],
  },
];

export const BETA_MAX_WIDGETS_PER_DASHBOARD = 20;

export const widgetChannelBindingSchema = z.object({
  device_id: uuidSchema,
  datastream_id: uuidSchema,
});

export const widgetBindingsSchema = z.object({
  device_id: uuidSchema.nullable().optional().default(null),
  datastream_id: uuidSchema.nullable().optional().default(null),
  channels: z.array(widgetChannelBindingSchema).max(4).optional(),
});

export const widgetOptionSchema = z.object({
  label: z.string().trim().min(1).max(40),
  value: z.union([z.string().max(64), z.number().finite(), z.boolean()]),
});

export const WIDGET_ICON_OPTIONS = [
  "default",
  "lightbulb",
  "fan",
  "lamp",
  "power",
  "thermometer",
  "droplets",
  "gauge",
  "palette",
  "cpu",
  "zap",
  "activity",
] as const;

export const widgetConfigSchema = z.object({
  icon: z.enum(WIDGET_ICON_OPTIONS).optional(),
  unit: z.string().trim().max(24).optional(),
  min: z.number().finite().optional(),
  max: z.number().finite().optional(),
  step: z.number().positive().finite().optional(),
  range: z.enum(TELEMETRY_RANGES).optional(),
  pressValue: z.union([z.boolean(), z.number().finite(), z.string().max(128)]).optional(),
  releaseValue: z.union([z.boolean(), z.number().finite(), z.string().max(128)]).optional(),
  buttonLabel: z.string().trim().max(40).optional(),
  note: z.string().trim().max(500).optional(),
  options: z.array(widgetOptionSchema).max(12).optional(),
  presets: z.array(z.string().regex(/^#[0-9A-Fa-f]{6}$/)).max(8).optional(),
  warnAbove: z.number().finite().optional(),
  criticalAbove: z.number().finite().optional(),
  warnBelow: z.number().finite().optional(),
  criticalBelow: z.number().finite().optional(),
});

export const widgetLayoutSchema = z.object({
  w: z.number().int().min(1).max(4).default(1),
  h: z.number().int().min(1).max(2).default(1),
});

export const studioWidgetInputSchema = z.object({
  id: uuidSchema.optional(),
  widget_type: z.enum(WIDGET_TYPES),
  title: z.string().trim().min(1, "Widget title is required.").max(80),
  bindings: widgetBindingsSchema.default({ device_id: null, datastream_id: null }),
  config: widgetConfigSchema.default({}),
  layout: widgetLayoutSchema.default({ w: 1, h: 1 }),
});

export const saveDashboardWidgetsSchema = z
  .array(studioWidgetInputSchema)
  .max(BETA_MAX_WIDGETS_PER_DASHBOARD, "Maximum 20 widgets allowed per dashboard.");

export function validateWidgetCompatibility(
  widgetType: WidgetType,
  deviceId: string | null | undefined,
  datastream: Pick<DatastreamRow, "id" | "data_type" | "direction"> | null,
  extraChannelsCount = 0
): { ok: true } | { ok: false; message: string } {
  if (widgetType === "status" || widgetType === "terminal" || widgetType === "event_list" || widgetType === "data_table") {
    if (!deviceId) {
      return { ok: false, message: `${WIDGET_LABELS[widgetType]} requires a bound device.` };
    }
    return { ok: true };
  }

  if (widgetType === "text") {
    return { ok: true };
  }

  if (widgetType === "multi_chart") {
    if (extraChannelsCount > 0) {
      return { ok: true };
    }
    if (!deviceId || !datastream) {
      return { ok: false, message: "Multi-Channel Chart requires at least 1 numeric channel binding." };
    }
    if (datastream.data_type !== "integer" && datastream.data_type !== "float") {
      return { ok: false, message: "Multi-Channel Chart requires numeric channels." };
    }
    return { ok: true };
  }

  if (!deviceId || !datastream) {
    return {
      ok: false,
      message: `${WIDGET_LABELS[widgetType]} requires both a device and a datastream channel.`,
    };
  }

  if (widgetType === "gauge" || widgetType === "line_chart" || widgetType === "progress_bar") {
    if (datastream.data_type !== "integer" && datastream.data_type !== "float") {
      return {
        ok: false,
        message: `${WIDGET_LABELS[widgetType]} requires an integer or float datastream.`,
      };
    }
  }

  if (widgetType === "line_chart" && datastream.direction === "command") {
    return {
      ok: false,
      message: "Line Chart cannot bind exclusively to a command-only channel.",
    };
  }

  if (widgetType === "switch") {
    if (datastream.direction !== "command" || datastream.data_type !== "boolean") {
      return {
        ok: false,
        message: "Actuator Switch requires a boolean command datastream.",
      };
    }
  }

  if (widgetType === "rgb_control") {
    if (datastream.direction !== "command" || datastream.data_type !== "string") {
      return {
        ok: false,
        message: "RGB Color Control requires a string command datastream (e.g. channel 'rgb').",
      };
    }
  }

  if (widgetType === "joystick") {
    if (datastream.direction !== "command" || datastream.data_type !== "string") {
      return {
        ok: false,
        message: "Bench Joystick requires a string command datastream emitting 'x,y' coordinates.",
      };
    }
  }

  if (widgetType === "button" || widgetType === "momentary" || widgetType === "dropdown" || widgetType === "segmented") {
    if (datastream.direction !== "command") {
      return {
        ok: false,
        message: `${WIDGET_LABELS[widgetType]} requires a command datastream.`,
      };
    }
  }

  if (widgetType === "slider" || widgetType === "vertical_slider" || widgetType === "numeric_input") {
    if (
      datastream.direction !== "command" ||
      (datastream.data_type !== "integer" && datastream.data_type !== "float")
    ) {
      return {
        ok: false,
        message: `${WIDGET_LABELS[widgetType]} requires an integer or float command datastream.`,
      };
    }
  }

  return { ok: true };
}

export const telemetryExplorerQuerySchema = z.object({
  range: z.enum(TELEMETRY_RANGES).default("24h"),
  deviceId: uuidSchema.optional(),
  channelKey: z
    .string()
    .trim()
    .regex(/^[a-z][a-z0-9_]{0,39}$/)
    .optional(),
  page: z.coerce.number().int().min(1).max(100).default(1),
  limit: z.coerce.number().int().min(10).max(100).default(50),
  format: z.enum(["json", "csv"]).default("json"),
});

export function sanitizeCsvCell(raw: unknown): string {
  const str = raw === null || raw === undefined ? "" : String(raw);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export interface ExplorerExportRow {
  device_name: string;
  device_id: string;
  message_id: string;
  recorded_at: string;
  received_at: string;
  values: Record<string, unknown>;
}

export function formatTelemetryCsv(
  rows: ExplorerExportRow[],
  channelKeys: string[]
): string {
  const headers = [
    "recorded_at_utc",
    "received_at_utc",
    "device_name",
    "device_id",
    "message_id",
    ...channelKeys,
  ];
  const lines = [headers.map(sanitizeCsvCell).join(",")];

  for (const r of rows) {
    const base = [r.recorded_at, r.received_at, r.device_name, r.device_id, r.message_id];
    const metrics = channelKeys.map((k) => {
      const val = r.values?.[k];
      return val === undefined || val === null ? "" : val;
    });
    lines.push([...base, ...metrics].map(sanitizeCsvCell).join(","));
  }

  return `${lines.join("\r\n")}\r\n`;
}
