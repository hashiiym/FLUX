import { describe, expect, it } from "vitest";
import {
  createAutomationRuleSchema,
  createDeviceScheduleSchema,
  notificationPreferencesSchema,
} from "./phase06-validation";

const DEV_ID = "11111111-1111-4111-8111-111111111111";
const DS_CMD_ID = "22222222-2222-4222-8222-222222222222";

describe("Phase 09E Intelligent Automation & Notification Preferences", () => {
  it("validates hysteresis and condition-to-action device command rules", () => {
    const valid = createAutomationRuleSchema.safeParse({
      deviceId: DEV_ID,
      name: "Overheat Fan Auto-On",
      ruleType: "telemetry_threshold",
      channelKey: "temperature",
      operator: "gt",
      thresholdValue: 32,
      hysteresis: 2.5,
      actionType: "device_command",
      actionDeviceId: DEV_ID,
      actionDatastreamId: DS_CMD_ID,
      actionValue: true,
      severity: "critical",
      cooldownSeconds: 120,
    });
    expect(valid.success).toBe(true);

    const incompleteAction = createAutomationRuleSchema.safeParse({
      deviceId: DEV_ID,
      name: "Broken Action",
      ruleType: "telemetry_threshold",
      channelKey: "temperature",
      operator: "gt",
      thresholdValue: 32,
      actionType: "device_command",
    });
    expect(incompleteAction.success).toBe(false);
  });

  it("validates schedule timezones and notification preferences", () => {
    expect(
      createDeviceScheduleSchema.safeParse({
        deviceId: DEV_ID,
        datastreamId: DS_CMD_ID,
        name: "Night Off",
        targetValue: false,
        intervalMinutes: 60,
        timezone: "Asia/Kolkata",
        safetyAcknowledged: true,
      }).success
    ).toBe(true);

    expect(
      notificationPreferencesSchema.safeParse({
        inAppEnabled: true,
        browserPushOptIn: true,
        minSeverity: "warn",
      }).success
    ).toBe(true);
  });
});
