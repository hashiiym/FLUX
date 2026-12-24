import { z } from "zod";

export const TELEMETRY_RANGES = ["1h", "24h", "7d"] as const;
export type TelemetryRange = (typeof TELEMETRY_RANGES)[number];

export const telemetryRangeSchema = z.enum(TELEMETRY_RANGES).default("24h");

export const RANGE_DURATION_MS: Record<TelemetryRange, number> = {
  "1h": 60 * 60 * 1000,
  "24h": 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
};

export const createCommandSchema = z.object({
  channelKey: z
    .string()
    .trim()
    .regex(/^[a-z][a-z0-9_]{0,39}$/, "Channel key must match lowercase snake_case."),
  value: z.union([
    z.boolean(),
    z.number().finite(),
    z.string().max(256, "String command value must be <= 256 characters."),
  ]),
  ttlSeconds: z
    .number()
    .int()
    .min(5, "Command TTL must be at least 5 seconds.")
    .max(300, "Command TTL cannot exceed 300 seconds.")
    .default(30),
  idempotencyKey: z
    .string()
    .trim()
    .min(1)
    .max(128)
    .optional(),
});

export const createDashboardSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Dashboard name must be at least 2 characters.")
    .max(80, "Dashboard name must be at most 80 characters."),
  description: z
    .string()
    .trim()
    .max(240, "Description must be at most 240 characters.")
    .optional()
    .default(""),
});

export const updateDashboardSchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    description: z.string().trim().max(240).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Provide at least one dashboard field to update.",
  });
