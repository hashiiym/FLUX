import { describe, expect, it, vi } from "vitest";
import { issueDeviceCommand } from "./commands-service";
import { createCommandSchema, createDashboardSchema, telemetryRangeSchema } from "./phase03-validation";
import { downsampleNumericSeries } from "./telemetry-history-service";
import { validateAckWebhookEnvelope } from "../../../../supabase/functions/ingest-ack/validator";

const SECRET = "flux-phase03-test-secret-0123456789";
const DEV_ID = "11111111-1111-4111-8111-111111111111";
const CMD_ID = "33333333-3333-4333-8333-333333333333";

describe("Phase 03 validation & downsampling", () => {
  it("validates command TTL, channel keys, dashboards, and history ranges", () => {
    expect(telemetryRangeSchema.safeParse("1h").success).toBe(true);
    expect(telemetryRangeSchema.safeParse("30d").success).toBe(false);

    expect(
      createCommandSchema.safeParse({ channelKey: "led", value: true, ttlSeconds: 30 }).success
    ).toBe(true);
    expect(
      createCommandSchema.safeParse({ channelKey: "led", value: true, ttlSeconds: 2 }).success
    ).toBe(false);

    expect(createDashboardSchema.safeParse({ name: "Bench" }).success).toBe(true);
    expect(createDashboardSchema.safeParse({ name: "A" }).success).toBe(false);
  });

  it("bounds chart series while preserving endpoints", () => {
    const pts = Array.from({ length: 300 }, (_, i) => ({
      recordedAt: `2026-12-24T00:${String(Math.floor(i / 60)).padStart(2, "0")}:${String(i % 60).padStart(2, "0")}Z`,
      value: i,
    }));
    const sampled = downsampleNumericSeries(pts, 60);
    expect(sampled).toHaveLength(60);
    expect(sampled[0]!.value).toBe(0);
    expect(sampled[59]!.value).toBe(299);
  });
});

describe("Phase 03 ingest-ack Edge Function validator", () => {
  const now = Date.parse("2026-12-24T12:00:00Z");

  function makeAckBody(overrides: Record<string, unknown> = {}) {
    return JSON.stringify({
      clientid: "flux_dev_01",
      username: "flux_dev_01",
      topic: `flux/v1/devices/${DEV_ID}/ack`,
      payload: {
        schema_version: 1,
        command_id: CMD_ID,
        status: "executed",
        reported_value: true,
        message: "GPIO LED HIGH",
        timestamp: "2026-12-24T11:59:58Z",
      },
      ...overrides,
    });
  }

  it("rejects unauthorized, spoofed device_id, and invalid command_id ACKs", () => {
    const unauth = validateAckWebhookEnvelope({
      method: "POST",
      expectedSecret: SECRET,
      authorizationHeader: "Bearer invalid",
      customSecretHeader: null,
      rawBody: makeAckBody(),
      nowMs: now,
    });
    expect(unauth.ok).toBe(false);
    if (!unauth.ok) expect(unauth.status).toBe(401);

    const spoof = validateAckWebhookEnvelope({
      method: "POST",
      expectedSecret: SECRET,
      authorizationHeader: `Bearer ${SECRET}`,
      customSecretHeader: null,
      rawBody: makeAckBody({
        payload: {
          schema_version: 1,
          device_id: "22222222-2222-4222-8222-222222222222",
          command_id: CMD_ID,
          status: "executed",
          reported_value: true,
          timestamp: "2026-12-24T11:59:58Z",
        },
      }),
      nowMs: now,
    });
    expect(spoof.ok).toBe(false);
    if (!spoof.ok) expect(spoof.status).toBe(403);

    const badCmd = validateAckWebhookEnvelope({
      method: "POST",
      expectedSecret: SECRET,
      authorizationHeader: `Bearer ${SECRET}`,
      customSecretHeader: null,
      rawBody: makeAckBody({
        payload: {
          schema_version: 1,
          command_id: "not-a-uuid",
          status: "executed",
        },
      }),
      nowMs: now,
    });
    expect(badCmd.ok).toBe(false);
    if (!badCmd.ok) expect(badCmd.status).toBe(400);
  });

  it("accepts canonical ACK envelopes", () => {
    const valid = validateAckWebhookEnvelope({
      method: "POST",
      expectedSecret: SECRET,
      authorizationHeader: `Bearer ${SECRET}`,
      customSecretHeader: null,
      rawBody: makeAckBody(),
      nowMs: now,
    });
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.data.deviceId).toBe(DEV_ID);
      expect(valid.data.commandId).toBe(CMD_ID);
      expect(valid.data.reportedValue).toBe(true);
    }
  });
});

describe("Phase 03 issueDeviceCommand server orchestration", () => {
  it("dispatches non-retained QoS 1 MQTT command via broker adapter and marks published", async () => {
    const fakeCmd = {
      id: CMD_ID,
      project_id: "44444444-4444-4444-8444-444444444444",
      device_id: DEV_ID,
      datastream_id: "55555555-5555-4555-8555-555555555555",
      requested_by: "66666666-6666-4666-8666-666666666666",
      idempotency_key: "idem-1",
      channel_key: "led",
      requested_value: true,
      reported_value: null,
      status: "queued" as const,
      ttl_seconds: 30,
      issued_at: "2026-12-24T12:00:00Z",
      expires_at: "2026-12-24T12:00:30Z",
      published_at: null,
      acknowledged_at: null,
      ack_message: "",
      error_code: null,
      created_at: "2026-12-24T12:00:00Z",
      updated_at: "2026-12-24T12:00:00Z",
    };

    const rpc = vi
      .fn()
      .mockResolvedValueOnce({
        data: { ok: true, status: 201, duplicate: false, command: fakeCmd },
        error: null,
      })
      .mockResolvedValueOnce({
        data: { ...fakeCmd, status: "published" },
        error: null,
      });

    const publishCommand = vi.fn().mockResolvedValue({
      success: true,
      status: 200,
      messageId: "emqx-1",
      noMatchingSubscribers: false,
    });

    const res = await issueDeviceCommand(
      { rpc } as unknown as Parameters<typeof issueDeviceCommand>[0],
      DEV_ID,
      { channelKey: "led", value: true, ttlSeconds: 30, idempotencyKey: "idem-1" },
      { publishCommand }
    );

    expect(res.success).toBe(true);
    expect(publishCommand).toHaveBeenCalledWith(
      expect.objectContaining({
        topic: `flux/v1/devices/${DEV_ID}/commands`,
        qos: 1,
        retain: false,
      })
    );
    if (res.success) {
      expect(res.data.command.status).toBe("published");
    }
  });
});
