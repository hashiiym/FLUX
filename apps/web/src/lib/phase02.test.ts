import { describe, expect, it } from "vitest";
import { computeDeviceConnectivity, buildDeviceTopics } from "./connectivity";
import {
  createDatastreamSchema,
  createDeviceSchema,
  parseDefaultValueForType,
} from "./iot-validation";
import { EmqxManualAdminProvisioningAdapter } from "./provisioning-adapter";
import { validateTelemetryWebhookEnvelope } from "../../../../supabase/functions/ingest-telemetry/validator";
import { validateStatusWebhookEnvelope } from "../../../../supabase/functions/ingest-status/validator";

const SECRET = "flux-phase02-test-secret-0123456789";
const DEV_ID = "11111111-1111-4111-8111-111111111111";

describe("Phase 02 IoT validation & connectivity", () => {
  it("enforces beta interval bounds (>= 10s) on device registration", () => {
    expect(
      createDeviceSchema.safeParse({
        name: "Lab ESP32",
        hardwareType: "esp32",
        telemetryIntervalSeconds: 5,
      }).success
    ).toBe(false);

    expect(
      createDeviceSchema.safeParse({
        name: "Lab ESP32",
        hardwareType: "esp32",
        telemetryIntervalSeconds: 60,
      }).success
    ).toBe(true);
  });

  it("validates datastream types, numeric bounds, and default values", () => {
    expect(
      createDatastreamSchema.safeParse({
        channelKey: "temperature",
        name: "Temperature",
        dataType: "float",
        direction: "telemetry",
        unit: "°C",
        minValue: 50,
        maxValue: 10,
      }).success
    ).toBe(false);

    expect(
      createDatastreamSchema.safeParse({
        channelKey: "led",
        name: "Status LED",
        dataType: "boolean",
        direction: "command",
        minValue: 0,
        maxValue: 1,
      }).success
    ).toBe(false);

    expect(parseDefaultValueForType("42", "integer")).toEqual({ ok: true, value: 42 });
    expect(parseDefaultValueForType("42.5", "integer").ok).toBe(false);
    expect(parseDefaultValueForType("true", "boolean")).toEqual({ ok: true, value: true });
  });

  it("computes pending, revoked, archived, online, stale, and offline connectivity states", () => {
    const now = Date.parse("2026-12-23T12:00:00Z");

    expect(
      computeDeviceConnectivity(
        {
          provisioning_status: "pending",
          is_archived: false,
          last_status: "unknown",
          last_seen_at: null,
          heartbeat_timeout_seconds: 180,
        },
        now
      ).state
    ).toBe("pending");

    expect(
      computeDeviceConnectivity(
        {
          provisioning_status: "revoked",
          is_archived: false,
          last_status: "online",
          last_seen_at: "2026-12-23T11:59:50Z",
          heartbeat_timeout_seconds: 180,
        },
        now
      ).state
    ).toBe("revoked");

    expect(
      computeDeviceConnectivity(
        {
          provisioning_status: "provisioned",
          is_archived: false,
          last_status: "online",
          last_seen_at: "2026-12-23T11:58:00Z",
          heartbeat_timeout_seconds: 180,
        },
        now
      ).state
    ).toBe("online");

    expect(
      computeDeviceConnectivity(
        {
          provisioning_status: "provisioned",
          is_archived: false,
          last_status: "online",
          last_seen_at: "2026-12-23T11:50:00Z",
          heartbeat_timeout_seconds: 180,
        },
        now
      ).state
    ).toBe("stale");

    expect(
      computeDeviceConnectivity(
        {
          provisioning_status: "provisioned",
          is_archived: false,
          last_status: "offline",
          last_seen_at: "2026-12-23T11:59:50Z",
          heartbeat_timeout_seconds: 180,
        },
        now
      ).state
    ).toBe("offline");
  });

  it("builds unique provisioning credentials and canonical v1 ACL topics", () => {
    const adapter = new EmqxManualAdminProvisioningAdapter();
    const credsA = adapter.generateCredentials();
    const credsB = adapter.generateCredentials();
    expect(credsA.mqttUsername).not.toBe(credsB.mqttUsername);
    expect(credsA.password).not.toBe(credsB.password);

    const bundle = adapter.buildProvisioningBundle(
      DEV_ID,
      credsA.mqttUsername,
      credsA.credentialHint,
      credsA.password
    );
    expect(bundle.topics).toEqual(buildDeviceTopics(DEV_ID));
    expect(bundle.emqxRules.publishAllow).toContain(`flux/v1/devices/${DEV_ID}/telemetry`);
    expect(bundle.emqxRules.subscribeAllow).toEqual([`flux/v1/devices/${DEV_ID}/commands`]);
  });
});

describe("Phase 02 Edge Function validators", () => {
  const now = Date.parse("2026-12-23T12:00:00Z");

  function makeTelemetryEnvelope(overrides: Record<string, unknown> = {}) {
    return JSON.stringify({
      clientid: "flux_dev_01",
      username: "flux_dev_01",
      topic: `flux/v1/devices/${DEV_ID}/telemetry`,
      payload: {
        schema_version: 1,
        message_id: "b001-00001",
        timestamp: "2026-12-23T11:59:30Z",
        values: { temperature: 25.4, humidity: 61 },
      },
      ...overrides,
    });
  }

  it("rejects unauthorized, oversized, spoofed, and clock-skewed telemetry", () => {
    expect(
      validateTelemetryWebhookEnvelope({
        method: "POST",
        expectedSecret: SECRET,
        authorizationHeader: "Bearer wrong",
        customSecretHeader: null,
        rawBody: makeTelemetryEnvelope(),
        nowMs: now,
      }).ok
    ).toBe(false);

    expect(
      validateTelemetryWebhookEnvelope({
        method: "POST",
        expectedSecret: SECRET,
        authorizationHeader: `Bearer ${SECRET}`,
        customSecretHeader: null,
        rawBody: makeTelemetryEnvelope({ extra: "x".repeat(4200) }),
        nowMs: now,
      }).ok
    ).toBe(false);

    const spoof = validateTelemetryWebhookEnvelope({
      method: "POST",
      expectedSecret: SECRET,
      authorizationHeader: `Bearer ${SECRET}`,
      customSecretHeader: null,
      rawBody: makeTelemetryEnvelope({
        payload: {
          schema_version: 1,
          device_id: "22222222-2222-4222-8222-222222222222",
          message_id: "m1",
          timestamp: "2026-12-23T11:59:30Z",
          values: { temperature: 22 },
        },
      }),
      nowMs: now,
    });
    expect(spoof.ok).toBe(false);
    if (!spoof.ok) expect(spoof.status).toBe(403);

    const futureSkew = validateTelemetryWebhookEnvelope({
      method: "POST",
      expectedSecret: SECRET,
      authorizationHeader: `Bearer ${SECRET}`,
      customSecretHeader: null,
      rawBody: makeTelemetryEnvelope({
        payload: {
          schema_version: 1,
          message_id: "m2",
          timestamp: "2026-12-23T12:20:00Z",
          values: { temperature: 22 },
        },
      }),
      nowMs: now,
    });
    expect(futureSkew.ok).toBe(false);
    if (!futureSkew.ok) expect(futureSkew.error.code).toBe("INVALID_TIMESTAMP");
  });

  it("accepts valid canonical telemetry and LWT status payloads", () => {
    const tel = validateTelemetryWebhookEnvelope({
      method: "POST",
      expectedSecret: SECRET,
      authorizationHeader: `Bearer ${SECRET}`,
      customSecretHeader: null,
      rawBody: makeTelemetryEnvelope(),
      nowMs: now,
    });
    expect(tel.ok).toBe(true);
    if (tel.ok) {
      expect(tel.data.deviceId).toBe(DEV_ID);
      expect(tel.data.values).toEqual({ temperature: 25.4, humidity: 61 });
    }

    // LWT offline payload without explicit timestamp
    const lwt = validateStatusWebhookEnvelope({
      method: "POST",
      expectedSecret: SECRET,
      authorizationHeader: `Bearer ${SECRET}`,
      customSecretHeader: null,
      rawBody: JSON.stringify({
        clientid: "flux_dev_01",
        username: "flux_dev_01",
        topic: `flux/v1/devices/${DEV_ID}/status`,
        payload: { schema_version: 1, status: "offline" },
      }),
      nowMs: now,
    });
    expect(lwt.ok).toBe(true);
    if (lwt.ok) {
      expect(lwt.data.status).toBe("offline");
    }
  });
});
