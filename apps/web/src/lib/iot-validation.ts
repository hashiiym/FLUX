import { z } from "zod";
import type {
  DatastreamDataType,
  DatastreamDirection,
  HardwareType,
  Json,
} from "@/types/database";

export const HARDWARE_TYPES: readonly HardwareType[] = [
  "esp32",
  "esp32_s3",
  "esp32_c3",
  "virtual_simulator",
] as const;

export const HARDWARE_LABELS: Record<HardwareType, string> = {
  esp32: "ESP32 DevKit",
  esp32_s3: "ESP32-S3",
  esp32_c3: "ESP32-C3",
  virtual_simulator: "Simulated Device (Virtual)",
};

export const DATASTREAM_TYPES: readonly DatastreamDataType[] = [
  "integer",
  "float",
  "boolean",
  "string",
] as const;

export const DATASTREAM_DIRECTIONS: readonly DatastreamDirection[] = [
  "telemetry",
  "command",
  "reported_state",
] as const;

export const BETA_MAX_ACTIVE_DEVICES_GLOBAL = 5;
export const BETA_MAX_DATASTREAMS_PER_DEVICE = 16;
export const DEFAULT_TELEMETRY_INTERVAL_SECONDS = 60;
export const MIN_TELEMETRY_INTERVAL_SECONDS = 10;
export const DEFAULT_HEARTBEAT_TIMEOUT_SECONDS = 180;

export const createDeviceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Device name must be at least 2 characters.")
    .max(80, "Device name must be 80 characters or fewer."),
  hardwareType: z.enum(["esp32", "esp32_s3", "esp32_c3", "virtual_simulator"]),
  firmwareVersion: z
    .string()
    .trim()
    .min(1, "Firmware version is required.")
    .max(40, "Firmware version must be 40 characters or fewer.")
    .default("0.1.0"),
  telemetryIntervalSeconds: z.coerce
    .number()
    .int("Publish interval must be a whole number of seconds.")
    .min(
      MIN_TELEMETRY_INTERVAL_SECONDS,
      `Minimum publish interval is ${MIN_TELEMETRY_INTERVAL_SECONDS} seconds under beta quotas.`
    )
    .max(86400, "Publish interval must be 86400 seconds or less.")
    .default(DEFAULT_TELEMETRY_INTERVAL_SECONDS),
  heartbeatTimeoutSeconds: z.coerce
    .number()
    .int("Heartbeat timeout must be a whole number of seconds.")
    .min(30, "Heartbeat timeout must be at least 30 seconds.")
    .max(86400, "Heartbeat timeout must be 86400 seconds or less.")
    .default(DEFAULT_HEARTBEAT_TIMEOUT_SECONDS),
});

export const updateDeviceSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Device name must be at least 2 characters.")
      .max(80, "Device name must be 80 characters or fewer.")
      .optional(),
    hardwareType: z
      .enum(["esp32", "esp32_s3", "esp32_c3", "virtual_simulator"])
      .optional(),
    firmwareVersion: z
      .string()
      .trim()
      .min(1, "Firmware version cannot be empty.")
      .max(40, "Firmware version must be 40 characters or fewer.")
      .optional(),
    telemetryIntervalSeconds: z.coerce
      .number()
      .int()
      .min(MIN_TELEMETRY_INTERVAL_SECONDS)
      .max(86400)
      .optional(),
    heartbeatTimeoutSeconds: z.coerce.number().int().min(30).max(86400).optional(),
    isArchived: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided to update.",
  });

export const verifyDeviceBrokerSchema = z.object({
  mqttPassword: z
    .string()
    .min(12, "Enter the device MQTT password configured in EMQX Cloud.")
    .max(128),
});

const rawDatastreamSchema = z.object({
  channelKey: z
    .string()
    .trim()
    .regex(
      /^[a-z][a-z0-9_]{0,39}$/,
      "Channel key must start with a lowercase letter and contain only a-z, 0-9, or _ (max 40 chars)."
    ),
  name: z
    .string()
    .trim()
    .min(1, "Datastream name is required.")
    .max(64, "Datastream name must be 64 characters or fewer."),
  dataType: z.enum(["integer", "float", "boolean", "string"]),
  direction: z.enum(["telemetry", "command", "reported_state"]),
  unit: z.string().trim().max(24, "Unit must be 24 characters or fewer.").default(""),
  minValue: z.number().finite().nullable().optional().default(null),
  maxValue: z.number().finite().nullable().optional().default(null),
  defaultValue: z
    .union([z.number().finite(), z.boolean(), z.string().max(256), z.null()])
    .optional()
    .default(null),
  enabled: z.boolean().default(true),
});

export const createDatastreamSchema = rawDatastreamSchema.superRefine((data, ctx) => {
  const isNumeric = data.dataType === "integer" || data.dataType === "float";
  if (!isNumeric && (data.minValue !== null || data.maxValue !== null)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Minimum and maximum bounds apply only to integer and float datastreams.",
      path: ["minValue"],
    });
  }
  if (
    data.minValue !== null &&
    data.maxValue !== null &&
    data.minValue > data.maxValue
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Minimum value cannot exceed maximum value.",
      path: ["minValue"],
    });
  }
  if (data.defaultValue !== null) {
    const dv = data.defaultValue;
    if (data.dataType === "integer") {
      if (typeof dv !== "number" || !Number.isInteger(dv)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Default value must be an integer.",
          path: ["defaultValue"],
        });
      }
    } else if (data.dataType === "float") {
      if (typeof dv !== "number" || !Number.isFinite(dv)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Default value must be a finite number.",
          path: ["defaultValue"],
        });
      }
    } else if (data.dataType === "boolean") {
      if (typeof dv !== "boolean") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Default value must be true or false.",
          path: ["defaultValue"],
        });
      }
    } else if (data.dataType === "string") {
      if (typeof dv !== "string") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Default value must be a string.",
          path: ["defaultValue"],
        });
      }
    }

    if (isNumeric && typeof dv === "number") {
      if (data.minValue !== null && dv < data.minValue) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Default value cannot be less than minimum value.",
          path: ["defaultValue"],
        });
      }
      if (data.maxValue !== null && dv > data.maxValue) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Default value cannot exceed maximum value.",
          path: ["defaultValue"],
        });
      }
    }
  }
});

export const updateDatastreamSchema = z
  .object({
    name: z.string().trim().min(1).max(64).optional(),
    unit: z.string().trim().max(24).optional(),
    minValue: z.number().finite().nullable().optional(),
    maxValue: z.number().finite().nullable().optional(),
    defaultValue: z
      .union([z.number().finite(), z.boolean(), z.string().max(256), z.null()])
      .optional(),
    direction: z.enum(["telemetry", "command", "reported_state"]).optional(),
    enabled: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one datastream field must be provided to update.",
  });

export function parseDefaultValueForType(
  raw: string,
  dataType: DatastreamDataType
): { ok: true; value: Json } | { ok: false; message: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: true, value: null };
  }
  if (dataType === "integer") {
    const num = Number(trimmed);
    if (!Number.isInteger(num)) {
      return { ok: false, message: "Default value must be a whole integer." };
    }
    return { ok: true, value: num };
  }
  if (dataType === "float") {
    const num = Number(trimmed);
    if (!Number.isFinite(num)) {
      return { ok: false, message: "Default value must be a valid number." };
    }
    return { ok: true, value: num };
  }
  if (dataType === "boolean") {
    if (trimmed === "true") return { ok: true, value: true };
    if (trimmed === "false") return { ok: true, value: false };
    return { ok: false, message: "Default value must be 'true' or 'false'." };
  }
  if (trimmed.length > 256) {
    return { ok: false, message: "Default string must be 256 characters or fewer." };
  }
  return { ok: true, value: trimmed };
}
