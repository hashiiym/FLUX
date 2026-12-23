import { describe, expect, it } from "vitest";
import { validateEmqxWebhookRequest } from "../../../../supabase/functions/poc-emqx-webhook/validator";

const SECRET = "flux-poc-webhook-secret-2026";

function makeValidEnvelope(overrides: Record<string, unknown> = {}) {
  return JSON.stringify({
    clientid: "flux-test-device-01-client",
    username: "flux-test-device-01",
    topic: "flux/test/device01/telemetry",
    payload: {
      schema_version: 1,
      message_id: "boot01-0001",
      timestamp: "2026-12-23T12:00:00Z",
      values: { temperature: 27.5, humidity: 61.2 },
    },
    ...overrides,
  });
}

describe("poc-emqx-webhook validator", () => {
  it("fails closed when server secret is missing", () => {
    const res = validateEmqxWebhookRequest({
      method: "POST",
      expectedSecret: undefined,
      authorizationHeader: `Bearer ${SECRET}`,
      customSecretHeader: null,
      rawBody: makeValidEnvelope(),
    });
    expect(res.ok).toBe(false);
    expect(res.status).toBe(503);
  });

  it("rejects unauthorized or missing bearer secrets with 401", () => {
    const res = validateEmqxWebhookRequest({
      method: "POST",
      expectedSecret: SECRET,
      authorizationHeader: "Bearer wrong-secret",
      customSecretHeader: null,
      rawBody: makeValidEnvelope(),
    });
    expect(res.ok).toBe(false);
    expect(res.status).toBe(401);
  });

  it("rejects oversized payloads (> 4096 bytes) with 413", () => {
    const res = validateEmqxWebhookRequest({
      method: "POST",
      expectedSecret: SECRET,
      authorizationHeader: `Bearer ${SECRET}`,
      customSecretHeader: null,
      rawBody: makeValidEnvelope({ padding: "a".repeat(4200) }),
    });
    expect(res.ok).toBe(false);
    expect(res.status).toBe(413);
  });

  it("rejects missing broker identity, wildcard topics, and spoofed payload device_id", () => {
    const missingUser = validateEmqxWebhookRequest({
      method: "POST",
      expectedSecret: SECRET,
      authorizationHeader: `Bearer ${SECRET}`,
      customSecretHeader: null,
      rawBody: makeValidEnvelope({ username: "undefined" }),
    });
    expect(missingUser.ok).toBe(false);
    expect(missingUser.status).toBe(403);

    const wildcardTopic = validateEmqxWebhookRequest({
      method: "POST",
      expectedSecret: SECRET,
      authorizationHeader: `Bearer ${SECRET}`,
      customSecretHeader: null,
      rawBody: makeValidEnvelope({ topic: "flux/test/+/telemetry" }),
    });
    expect(wildcardTopic.ok).toBe(false);
    expect(wildcardTopic.status).toBe(403);

    const spoofedPayload = validateEmqxWebhookRequest({
      method: "POST",
      expectedSecret: SECRET,
      authorizationHeader: `Bearer ${SECRET}`,
      customSecretHeader: null,
      rawBody: makeValidEnvelope({
        payload: {
          schema_version: 1,
          device_id: "device99",
          values: { temperature: 25 },
        },
      }),
    });
    expect(spoofedPayload.ok).toBe(false);
    expect(spoofedPayload.status).toBe(403);
  });

  it("accepts authenticated EMQX metadata payload without production persistence", () => {
    const res = validateEmqxWebhookRequest({
      method: "POST",
      expectedSecret: SECRET,
      authorizationHeader: `Bearer ${SECRET}`,
      customSecretHeader: null,
      rawBody: makeValidEnvelope(),
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.persisted).toBe(false);
      expect(res.data.mode).toBe("phase01_poc");
      expect(res.data.trusted_username).toBe("flux-test-device-01");
      expect(res.data.topic_device_segment).toBe("device01");
      expect(res.data.metric_keys).toEqual(["temperature", "humidity"]);
    }
  });
});
