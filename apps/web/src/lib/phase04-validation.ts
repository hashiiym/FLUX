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
};

export const BETA_MAX_WIDGETS_PER_DASHBOARD = 20;

export const widgetBindingsSchema = z.object({
  device_id: uuidSchema.nullable().optional().default(null),
  datastream_id: uuidSchema.nullable().optional().default(null),
});

export const widgetConfigSchema = z.object({
  unit: z.string().trim().max(24).optional(),
  min: z.number().finite().optional(),
  max: z.number().finite().optional(),
  range: z.enum(TELEMETRY_RANGES).optional(),
  pressValue: z.union([z.boolean(), z.number().finite(), z.string().max(128)]).optional(),
  buttonLabel: z.string().trim().max(40).optional(),
  note: z.string().trim().max(500).optional(),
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
  datastream: Pick<DatastreamRow, "id" | "data_type" | "direction"> | null
): { ok: true } | { ok: false; message: string } {
  if (widgetType === "status" || widgetType === "terminal") {
    if (!deviceId) {
      return { ok: false, message: `${WIDGET_LABELS[widgetType]} requires a bound device.` };
    }
    return { ok: true };
  }

  if (widgetType === "text") {
    return { ok: true };
  }

  if (!deviceId || !datastream) {
    return {
      ok: false,
      message: `${WIDGET_LABELS[widgetType]} requires both a device and a datastream channel.`,
    };
  }

  if (widgetType === "gauge" || widgetType === "line_chart") {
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

  if (widgetType === "button" && datastream.direction !== "command") {
    return {
      ok: false,
      message: "Command Button requires a command datastream.",
    };
  }

  if (widgetType === "slider") {
    if (
      datastream.direction !== "command" ||
      (datastream.data_type !== "integer" && datastream.data_type !== "float")
    ) {
      return {
        ok: false,
        message: "Numeric Slider requires an integer or float command datastream.",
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
