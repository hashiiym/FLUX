import { z } from "zod";
import type {
  AlertEventRow,
  AlertSeverity,
  AutomationOperator,
  AutomationRuleType,
  CommandRow,
  DeviceRow,
  UsageDailyRow,
} from "@/types/database";
import { computeDeviceConnectivity } from "@/lib/connectivity";
import { uuidSchema } from "@/lib/validation";

export const AUTOMATION_RULE_TYPES = [
  "telemetry_threshold",
  "device_offline",
] as const satisfies readonly AutomationRuleType[];

export const AUTOMATION_OPERATORS = [
  "gt",
  "gte",
  "lt",
  "lte",
  "eq",
] as const satisfies readonly AutomationOperator[];

export const OPERATOR_LABELS: Record<AutomationOperator, string> = {
  gt: ">",
  gte: ">=",
  lt: "<",
  lte: "<=",
  eq: "==",
};

export const ALERT_SEVERITIES = [
  "info",
  "warn",
  "critical",
] as const satisfies readonly AlertSeverity[];

export const MIN_RULE_COOLDOWN_SECONDS = 60;
export const MAX_RULE_COOLDOWN_SECONDS = 86400;
export const MAX_RULES_PER_PROJECT = 10;
export const MIN_SCHEDULE_INTERVAL_MINUTES = 5;
export const MAX_SCHEDULE_INTERVAL_MINUTES = 10080;
export const MAX_SCHEDULES_PER_PROJECT = 5;
export const BETA_DAILY_GLOBAL_EVENT_LIMIT = 12000;
export const QUOTA_WARNING_RATIO = 0.8;

export const createAutomationRuleSchema = z
  .object({
    deviceId: uuidSchema,
    name: z
      .string()
      .trim()
      .min(2, "Rule name must be at least 2 characters.")
      .max(80, "Rule name must be 80 characters or fewer."),
    ruleType: z.enum(AUTOMATION_RULE_TYPES),
    channelKey: z
      .string()
      .trim()
      .regex(/^[a-z][a-z0-9_]{0,63}$/, "Channel key must be lowercase alphanumeric/underscore.")
      .optional(),
    operator: z.enum(AUTOMATION_OPERATORS).optional(),
    thresholdValue: z.number().finite().optional(),
    hysteresis: z.number().finite().min(0).max(10000).default(0),
    actionType: z.enum(["alert_only", "device_command"]).default("alert_only"),
    actionDeviceId: uuidSchema.optional(),
    actionDatastreamId: uuidSchema.optional(),
    actionValue: z.union([z.boolean(), z.number().finite(), z.string().max(128)]).optional(),
    severity: z.enum(ALERT_SEVERITIES).default("warn"),
    cooldownSeconds: z
      .number()
      .int()
      .min(MIN_RULE_COOLDOWN_SECONDS, `Minimum cooldown is ${MIN_RULE_COOLDOWN_SECONDS}s.`)
      .max(MAX_RULE_COOLDOWN_SECONDS)
      .default(300),
  })
  .superRefine((data, ctx) => {
    if (data.ruleType === "telemetry_threshold") {
      if (!data.channelKey) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["channelKey"],
          message: "Select a telemetry channel key.",
        });
      }
      if (!data.operator) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["operator"],
          message: "Select a comparison operator.",
        });
      }
      if (data.thresholdValue === undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["thresholdValue"],
          message: "Provide a numeric threshold value.",
        });
      }
    }
    if (data.actionType === "device_command") {
      if (!data.actionDeviceId || !data.actionDatastreamId || data.actionValue === undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["actionValue"],
          message: "Condition-to-action rules require target device, command channel, and value.",
        });
      }
    }
  });

export const createDeviceScheduleSchema = z.object({
  deviceId: uuidSchema,
  datastreamId: uuidSchema,
  name: z
    .string()
    .trim()
    .min(2, "Schedule name must be at least 2 characters.")
    .max(80, "Schedule name must be 80 characters or fewer."),
  targetValue: z.union([z.boolean(), z.number().finite(), z.string().max(128)]),
  intervalMinutes: z
    .number()
    .int()
    .min(
      MIN_SCHEDULE_INTERVAL_MINUTES,
      `Minimum schedule interval is ${MIN_SCHEDULE_INTERVAL_MINUTES} minutes.`
    )
    .max(MAX_SCHEDULE_INTERVAL_MINUTES)
    .default(60),
  timezone: z.string().trim().min(1).max(64).default("UTC"),
  safetyAcknowledged: z.literal(true, {
    errorMap: () => ({
      message:
        "You must acknowledge that cloud schedules are non-safety-critical and firmware maintains local failsafes.",
    }),
  }),
});

export const toggleAutomationSchema = z.object({
  isEnabled: z.boolean(),
});

export const notificationPreferencesSchema = z.object({
  inAppEnabled: z.boolean().optional(),
  browserPushOptIn: z.boolean().optional(),
  minSeverity: z.enum(ALERT_SEVERITIES).optional(),
});

export interface DeterministicInsight {
  level: "info" | "warn" | "critical";
  title: string;
  detail: string;
}

export interface ProjectOperationalInsights {
  dailyGlobalEvents: number;
  dailyGlobalLimit: number;
  dailyUsagePercent: number;
  quotaWarning: boolean;
  ruleCount: number;
  maxRules: number;
  scheduleCount: number;
  maxSchedules: number;
  unacknowledgedAlerts: number;
  criticalAlerts: number;
  offlineOrStaleDevices: number;
  totalRecentCommands: number;
  ackSuccessRatePercent: number | null;
  insights: DeterministicInsight[];
}

export function computeProjectInsights(params: {
  usageDaily: Pick<
    UsageDailyRow,
    "telemetry_batches" | "status_events" | "command_events" | "ack_events"
  > | null;
  ruleCount: number;
  scheduleCount: number;
  alerts: Pick<AlertEventRow, "severity" | "acknowledged_at">[];
  devices: Pick<
    DeviceRow,
    | "provisioning_status"
    | "is_archived"
    | "last_status"
    | "last_seen_at"
    | "heartbeat_timeout_seconds"
  >[];
  recentCommands: Pick<CommandRow, "status">[];
  nowMs?: number;
}): ProjectOperationalInsights {
  const dailyGlobalEvents = params.usageDaily
    ? params.usageDaily.telemetry_batches +
      params.usageDaily.status_events +
      params.usageDaily.command_events +
      params.usageDaily.ack_events
    : 0;
  const dailyUsagePercent = Math.min(
    100,
    Math.round((dailyGlobalEvents / BETA_DAILY_GLOBAL_EVENT_LIMIT) * 100)
  );
  const quotaWarning =
    dailyGlobalEvents >= Math.floor(BETA_DAILY_GLOBAL_EVENT_LIMIT * QUOTA_WARNING_RATIO);

  const unacknowledgedAlerts = params.alerts.filter((a) => !a.acknowledged_at).length;
  const criticalAlerts = params.alerts.filter(
    (a) => !a.acknowledged_at && a.severity === "critical"
  ).length;

  const activeProvisioned = params.devices.filter(
    (d) => !d.is_archived && d.provisioning_status === "provisioned"
  );
  const nowMs = params.nowMs ?? Date.now();
  const offlineOrStaleDevices = activeProvisioned.filter((d) => {
    const conn = computeDeviceConnectivity(d, nowMs);
    return conn.state === "offline" || conn.state === "stale";
  }).length;

  const totalRecentCommands = params.recentCommands.length;
  const ackedCommands = params.recentCommands.filter((c) => c.status === "acknowledged").length;
  const ackSuccessRatePercent =
    totalRecentCommands > 0 ? Math.round((ackedCommands / totalRecentCommands) * 100) : null;

  const insights: DeterministicInsight[] = [];

  if (quotaWarning) {
    insights.push({
      level: "warn",
      title: `Daily free-tier quota at ${dailyUsagePercent}%`,
      detail: `Global event volume (${dailyGlobalEvents}/${BETA_DAILY_GLOBAL_EVENT_LIMIT}) exceeded 80%. Increase publish intervals (>= 30s) to prevent 429 fail-closed throttling.`,
    });
  }

  if (criticalAlerts > 0) {
    insights.push({
      level: "critical",
      title: `${criticalAlerts} unacknowledged critical alert(s)`,
      detail: "Inspect triggering device readings below and verify hardware state before acknowledging.",
    });
  }

  if (offlineOrStaleDevices > 0) {
    insights.push({
      level: "warn",
      title: `${offlineOrStaleDevices} provisioned device(s) offline or stale`,
      detail: "Check Wi-Fi/power stability or LWT heartbeats. Offline devices safely reject queued remote commands.",
    });
  }

  if (ackSuccessRatePercent !== null && totalRecentCommands >= 3 && ackSuccessRatePercent < 80) {
    insights.push({
      level: "warn",
      title: `Command ACK rate degraded (${ackSuccessRatePercent}%)`,
      detail: "Recent remote commands experienced timeouts or failures. Check MQTT keepalive and command expiry TTL.",
    });
  }

  if (insights.length === 0) {
    insights.push({
      level: "info",
      title: "Project automations & quotas healthy",
      detail: `Zero-cost telemetry pipelines, ${params.ruleCount} rule(s), and ${params.scheduleCount} schedule(s) are operating cleanly within free-tier bounds.`,
    });
  }

  return {
    dailyGlobalEvents,
    dailyGlobalLimit: BETA_DAILY_GLOBAL_EVENT_LIMIT,
    dailyUsagePercent,
    quotaWarning,
    ruleCount: params.ruleCount,
    maxRules: MAX_RULES_PER_PROJECT,
    scheduleCount: params.scheduleCount,
    maxSchedules: MAX_SCHEDULES_PER_PROJECT,
    unacknowledgedAlerts,
    criticalAlerts,
    offlineOrStaleDevices,
    totalRecentCommands,
    ackSuccessRatePercent,
    insights,
  };
}
