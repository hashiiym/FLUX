import { describe, expect, it } from "vitest";
import {
  clampSimulatorIntervalSeconds,
  eventsQuerySchema,
  MIN_SIMULATOR_INTERVAL_SECONDS,
  redactSensitiveJson,
  simulatorBurstSchema,
} from "./phase05-validation";
import { sanitizeEventRow } from "./events-service";
import { validateLogWebhookEnvelope } from "../../../../supabase/functions/ingest-log/validator";

const SECRET = "flux-phase05-test-secret-0123456789";
const DEV_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_ID = "22222222-2222-4222-8222-222222222222";

describe("Phase 05 developer console & simulator validation", () => {
  it("clamps simulator interval to free-tier minimum (>= 10s)", () => {
    expect(clampSimulatorIntervalSeconds(1)).toBe(MIN_SIMULATOR_INTERVAL_SECONDS);
    expect(clampSimulatorIntervalSeconds(0)).toBe(MIN_SIMULATOR_INTERVAL_SECONDS);
    expect(clampSimulatorIntervalSeconds(-5)).toBe(MIN_SIMULATOR_INTERVAL_SECONDS);
    expect(clampSimulatorIntervalSeconds(30)).toBe(30);
    expect(clampSimulatorIntervalSeconds(100000)).toBe(86400);
  });

  it("redacts sensitive keys recursively before displaying events", () => {
    const cleaned = redactSensitiveJson({
      channel: "temperature",
      password: "super-secret-value",
      nested: {
        mqtt_password: "hidden",
        authorization: "Bearer abc",
        api_key: "xyz",
        safeValue: 24.5,
      },
    }) as Record<string, unknown>;

    expect(cleaned.channel).toBe("temperature");
    expect(cleaned.password).toBe("[REDACTED]");
    const nested = cleaned.nested as Record<string, unknown>;
    expect(nested.mqtt_password).toBe("[REDACTED]");
    expect(nested.authorization).toBe("[REDACTED]");
    expect(nested.api_key).toBe("[REDACTED]");
    expect(nested.safeValue).toBe(24.5);
  });

  it("sanitizes event rows cleanly", () => {
    const row = sanitizeEventRow({
      id: 42,
      project_id: DEV_ID,
      device_id: DEV_ID,
      event_type: "system",
      severity: "info",
      summary: "Broker check",
      payload: {
        token: "secret-token",
        client_id: "esp32-1",
      },
      created_at: "2026-12-24T10:00:00.000Z",
    });

    const payload = row.payload as Record<string, unknown>;
    expect(payload.token).toBe("[REDACTED]");
    expect(payload.client_id).toBe("esp32-1");
  });

  it("validates event query filters and simulator payloads", () => {
    expect(
      eventsQuerySchema.safeParse({
        type: "command",
        severity: "warn",
        limit: "50",
      }).success
    ).toBe(true);

    expect(
      eventsQuerySchema.safeParse({
        type: "bogus",
      }).success
    ).toBe(false);

    expect(
      simulatorBurstSchema.safeParse({
        deviceId: DEV_ID,
        mqttPassword: "StrongPassword1234",
        values: { temperature: 24.2, led: true },
      }).success
    ).toBe(true);

    expect(
      simulatorBurstSchema.safeParse({
        deviceId: DEV_ID,
        mqttPassword: "short",
        values: { temperature: 24.2 },
      }).success
    ).toBe(false);

    expect(
      simulatorBurstSchema.safeParse({
        deviceId: DEV_ID,
        mqttPassword: "StrongPassword1234",
        values: {},
      }).success
    ).toBe(false);
  });
});

describe("Phase 05 ingest-log Edge Function validator", () => {
  const validRawBody = JSON.stringify({
    topic: `flux/v1/devices/${DEV_ID}/logs`,
    username: "flux_dev_abc1234567",
    clientid: "esp32-lab-01",
    payload: {
      schema_version: 1,
      level: "info",
      message: "WiFi connected, RSSI -42 dBm",
      timestamp: "2026-12-24T10:00:00Z",
    },
  });

  it("rejects missing/invalid auth with 401 and oversized payloads with 413", () => {
    const r401Missing = validateLogWebhookEnvelope({
      method: "POST",
      expectedSecret: SECRET,
      authorizationHeader: null,
      customSecretHeader: null,
      rawBody: validRawBody,
      nowMs: Date.parse("2026-12-24T10:01:00Z"),
    });
    expect(r401Missing.ok).toBe(false);
    if (!r401Missing.ok) expect(r401Missing.status).toBe(401);

    const r401Bad = validateLogWebhookEnvelope({
      method: "POST",
      expectedSecret: SECRET,
      authorizationHeader: "Bearer wrong-secret-value-999999",
      customSecretHeader: null,
      rawBody: validRawBody,
      nowMs: Date.parse("2026-12-24T10:01:00Z"),
    });
    expect(r401Bad.ok).toBe(false);
    if (!r401Bad.ok) expect(r401Bad.status).toBe(401);

    const oversized = validateLogWebhookEnvelope({
      method: "POST",
      expectedSecret: SECRET,
      authorizationHeader: `Bearer ${SECRET}`,
      customSecretHeader: null,
      rawBody: "x".repeat(4100),
      nowMs: Date.parse("2026-12-24T10:01:00Z"),
    });
    expect(oversized.ok).toBe(false);
    if (!oversized.ok) expect(oversized.status).toBe(413);
  });

  it("rejects untrusted topics and contradictory device_id with 403", () => {
    const badTopic = validateLogWebhookEnvelope({
      method: "POST",
      expectedSecret: SECRET,
      authorizationHeader: `Bearer ${SECRET}`,
      customSecretHeader: null,
      rawBody: JSON.stringify({
        topic: `flux/v1/devices/${DEV_ID}/telemetry`,
        username: "flux_dev_abc",
        clientid: "c1",
        payload: { schema_version: 1, message: "hello" },
      }),
    });
    expect(badTopic.ok).toBe(false);
    if (!badTopic.ok) expect(badTopic.status).toBe(403);

    const mismatch = validateLogWebhookEnvelope({
      method: "POST",
      expectedSecret: SECRET,
      authorizationHeader: `Bearer ${SECRET}`,
      customSecretHeader: null,
      rawBody: JSON.stringify({
        topic: `flux/v1/devices/${DEV_ID}/logs`,
        username: "flux_dev_abc",
        clientid: "c1",
        payload: { schema_version: 1, device_id: OTHER_ID, message: "hello" },
      }),
    });
    expect(mismatch.ok).toBe(false);
    if (!mismatch.ok) expect(mismatch.status).toBe(403);
  });

  it("accepts valid authenticated log envelope and normalizes level", () => {
    const okRes = validateLogWebhookEnvelope({
      method: "POST",
      expectedSecret: SECRET,
      authorizationHeader: `Bearer ${SECRET}`,
      customSecretHeader: null,
      rawBody: validRawBody,
      nowMs: Date.parse("2026-12-24T10:01:00Z"),
    });
    expect(okRes.ok).toBe(true);
    if (okRes.ok) {
      expect(okRes.data.deviceId).toBe(DEV_ID);
      expect(okRes.data.level).toBe("info");
      expect(okRes.data.message).toBe("WiFi connected, RSSI -42 dBm");
    }
  });
});
