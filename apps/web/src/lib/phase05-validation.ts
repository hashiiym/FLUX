import { z } from "zod";
import type { EventSeverity, EventType, Json } from "@/types/database";
import { uuidSchema } from "@/lib/validation";

export const EVENT_TYPES = [
  "telemetry",
  "status",
  "command",
  "ack",
  "log",
  "system",
] as const satisfies readonly EventType[];

export const EVENT_SEVERITIES = [
  "info",
  "warn",
  "error",
] as const satisfies readonly EventSeverity[];

export const MIN_SIMULATOR_INTERVAL_SECONDS = 10;
export const MAX_SIMULATOR_INTERVAL_SECONDS = 86400;
export const EVENT_RETENTION_DAYS = 7;

export const eventsQuerySchema = z.object({
  deviceId: uuidSchema.optional(),
  type: z.union([z.literal("all"), z.enum(EVENT_TYPES)]).default("all"),
  severity: z.union([z.literal("all"), z.enum(EVENT_SEVERITIES)]).default("all"),
  limit: z.coerce.number().int().min(1).max(200).default(80),
});

export type SimulatorValue = number | boolean | string;

export const simulatorBurstSchema = z.object({
  deviceId: uuidSchema,
  mqttPassword: z
    .string()
    .min(8, "Device MQTT password is required (minimum 8 characters).")
    .max(256, "Device MQTT password is too long."),
  values: z
    .record(
      z
        .string()
        .trim()
        .min(1)
        .max(64)
        .regex(/^[a-z][a-z0-9_]*$/, "Channel keys must use lowercase letters, digits, or _."),
      z.union([z.number().finite(), z.boolean(), z.string().max(256)])
    )
    .refine((v) => Object.keys(v).length >= 1, {
      message: "Provide at least 1 telemetry channel value.",
    })
    .refine((v) => Object.keys(v).length <= 16, {
      message: "At most 16 telemetry values allowed per batch.",
    }),
  ackCommandId: uuidSchema.optional(),
  ackStatus: z.enum(["acknowledged", "rejected", "failed"]).optional().default("acknowledged"),
  ackMessage: z.string().trim().max(200).optional(),
  statusOverride: z.enum(["online", "offline"]).optional().default("online"),
});

export type SimulatorBurstInput = z.infer<typeof simulatorBurstSchema>;

export function clampSimulatorIntervalSeconds(intervalSeconds: number): number {
  if (!Number.isFinite(intervalSeconds)) return 60;
  return Math.min(
    MAX_SIMULATOR_INTERVAL_SECONDS,
    Math.max(MIN_SIMULATOR_INTERVAL_SECONDS, Math.round(intervalSeconds))
  );
}

const SENSITIVE_KEY_PATTERN =
  /password|secret|token|service_role|authorization|apikey|api_key|credential|private_key/i;

/**
 * Recursively strips secret-like fields before surfacing event payloads in the browser console.
 */
export function redactSensitiveJson(input: unknown, depth = 0): Json {
  if (depth > 8) return "[TRUNCATED]";
  if (
    input === null ||
    typeof input === "boolean" ||
    typeof input === "number" ||
    typeof input === "string"
  ) {
    return input;
  }
  if (Array.isArray(input)) {
    return input.slice(0, 32).map((item) => redactSensitiveJson(item, depth + 1));
  }
  if (typeof input === "object") {
    const out: Record<string, Json> = {};
    for (const [key, value] of Object.entries(input)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        out[key] = "[REDACTED]";
      } else {
        out[key] = redactSensitiveJson(value, depth + 1);
      }
    }
    return out;
  }
  return String(input);
}
