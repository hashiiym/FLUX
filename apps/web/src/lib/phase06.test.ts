import { describe, expect, it } from "vitest";
import {
  BETA_DAILY_GLOBAL_EVENT_LIMIT,
  computeProjectInsights,
  createAutomationRuleSchema,
  createDeviceScheduleSchema,
} from "./phase06-validation";

const DEV_ID = "11111111-1111-4111-8111-111111111111";
const DS_ID = "22222222-2222-4222-8222-222222222222";

describe("Phase 06 automation rules, schedules & deterministic insights", () => {
  it("enforces threshold condition consistency and cooldown >= 60s", () => {
    expect(
      createAutomationRuleSchema.safeParse({
        deviceId: DEV_ID,
        name: "High Temp",
        ruleType: "telemetry_threshold",
        channelKey: "temperature",
        operator: "gt",
        thresholdValue: 30,
        severity: "warn",
        cooldownSeconds: 60,
      }).success
    ).toBe(true);

    expect(
      createAutomationRuleSchema.safeParse({
        deviceId: DEV_ID,
        name: "Too Fast Cooldown",
        ruleType: "telemetry_threshold",
        channelKey: "temperature",
        operator: "gt",
        thresholdValue: 30,
        cooldownSeconds: 15,
      }).success
    ).toBe(false);

    expect(
      createAutomationRuleSchema.safeParse({
        deviceId: DEV_ID,
        name: "Missing Threshold Value",
        ruleType: "telemetry_threshold",
        channelKey: "temperature",
        operator: "gt",
      }).success
    ).toBe(false);

    expect(
      createAutomationRuleSchema.safeParse({
        deviceId: DEV_ID,
        name: "Node Offline",
        ruleType: "device_offline",
        severity: "critical",
        cooldownSeconds: 300,
      }).success
    ).toBe(true);
  });

  it("enforces schedule safety acknowledgement and minimum 5m interval", () => {
    expect(
      createDeviceScheduleSchema.safeParse({
        deviceId: DEV_ID,
        datastreamId: DS_ID,
        name: "Night LED Off",
        targetValue: false,
        intervalMinutes: 15,
        safetyAcknowledged: false,
      }).success
    ).toBe(false);

    expect(
      createDeviceScheduleSchema.safeParse({
        deviceId: DEV_ID,
        datastreamId: DS_ID,
        name: "Too Frequent Schedule",
        targetValue: false,
        intervalMinutes: 1,
        safetyAcknowledged: true,
      }).success
    ).toBe(false);

    expect(
      createDeviceScheduleSchema.safeParse({
        deviceId: DEV_ID,
        datastreamId: DS_ID,
        name: "Night LED Off",
        targetValue: false,
        intervalMinutes: 30,
        safetyAcknowledged: true,
      }).success
    ).toBe(true);
  });

  it("computes quota warnings, ACK rate, and offline insights deterministically", () => {
    const insights = computeProjectInsights({
      usageDaily: {
        telemetry_batches: Math.floor(BETA_DAILY_GLOBAL_EVENT_LIMIT * 0.85),
        status_events: 0,
        command_events: 0,
        ack_events: 0,
      },
      ruleCount: 2,
      scheduleCount: 1,
      alerts: [
        { severity: "critical", acknowledged_at: null },
        { severity: "warn", acknowledged_at: "2026-12-24T10:00:00Z" },
      ],
      devices: [
        {
          provisioning_status: "provisioned",
          is_archived: false,
          last_status: "offline",
          last_seen_at: "2026-12-24T09:00:00Z",
          heartbeat_timeout_seconds: 180,
        },
      ],
      recentCommands: [
        { status: "acknowledged" },
        { status: "timed_out" },
        { status: "failed" },
      ],
      nowMs: Date.parse("2026-12-24T10:15:00Z"),
    });

    expect(insights.quotaWarning).toBe(true);
    expect(insights.dailyUsagePercent).toBe(85);
    expect(insights.unacknowledgedAlerts).toBe(1);
    expect(insights.criticalAlerts).toBe(1);
    expect(insights.offlineOrStaleDevices).toBe(1);
    expect(insights.ackSuccessRatePercent).toBe(33);
    expect(insights.insights.some((i) => i.title.includes("quota at 85%"))).toBe(true);
    expect(insights.insights.some((i) => i.level === "critical")).toBe(true);
    expect(insights.insights.some((i) => i.title.includes("Command ACK rate degraded"))).toBe(true);
  });
});
