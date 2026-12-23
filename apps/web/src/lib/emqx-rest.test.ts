// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getEmqxRestConfig,
  normalizeEmqxPublishEndpoint,
  publishViaEmqxRestApi,
} from "./emqx-rest";

afterEach(() => {
  vi.unstubAllGlobals();
});

const VALID_ENV = {
  EMQX_REST_API_URL: "https://zc6ec5a1.aka.eu-central-1.emqxsl.com:8443/api/v5",
  EMQX_REST_API_KEY: "app_test_id",
  EMQX_REST_API_SECRET: "super_secret_app_key",
};

describe("emqx-rest server publisher", () => {
  it("normalizes base or v5 REST URLs to /api/v5/publish", () => {
    expect(normalizeEmqxPublishEndpoint("https://broker.emqx.cloud")).toBe(
      "https://broker.emqx.cloud/api/v5/publish"
    );
    expect(normalizeEmqxPublishEndpoint("https://broker.emqx.cloud/api/v5")).toBe(
      "https://broker.emqx.cloud/api/v5/publish"
    );
    expect(normalizeEmqxPublishEndpoint("https://broker.emqx.cloud/api/v5/publish")).toBe(
      "https://broker.emqx.cloud/api/v5/publish"
    );
  });

  it("rejects non-HTTPS REST API URLs", () => {
    expect(
      getEmqxRestConfig({
        ...VALID_ENV,
        EMQX_REST_API_URL: "http://insecure.emqx.cloud",
      })
    ).toBeNull();
  });

  it("fails closed when server REST credentials are missing", async () => {
    const res = await publishViaEmqxRestApi(
      { topic: "flux/test/device01/commands", payload: { led: true } },
      { env: {} }
    );
    expect(res.success).toBe(false);
    if (!res.success) {
      expect(res.code).toBe("NOT_CONFIGURED");
      expect(res.status).toBe(503);
    }
  });

  it("rejects wildcard topics and oversized payloads", async () => {
    const wildcardRes = await publishViaEmqxRestApi(
      { topic: "flux/test/+/commands", payload: { led: true } },
      { env: VALID_ENV }
    );
    expect(wildcardRes.success).toBe(false);
    if (!wildcardRes.success) expect(wildcardRes.code).toBe("VALIDATION_ERROR");

    const hugeRes = await publishViaEmqxRestApi(
      { topic: "flux/test/device01/commands", payload: "x".repeat(4097) },
      { env: VALID_ENV }
    );
    expect(hugeRes.success).toBe(false);
    if (!hugeRes.success) expect(hugeRes.code).toBe("VALIDATION_ERROR");
  });

  it("rejects browser execution context with CLIENT_CONTEXT_FORBIDDEN", async () => {
    vi.stubGlobal("window", {});
    const res = await publishViaEmqxRestApi(
      { topic: "flux/test/device01/commands", payload: { led: true } },
      { env: VALID_ENV }
    );
    expect(res.success).toBe(false);
    if (!res.success) {
      expect(res.code).toBe("CLIENT_CONTEXT_FORBIDDEN");
      expect(res.status).toBe(403);
    }
  });

  it("publishes with Basic Auth and handles 200 and 202 responses", async () => {
    const mockFetch200 = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: "msg-123" }), { status: 200 })
    );

    const res200 = await publishViaEmqxRestApi(
      {
        topic: "flux/test/device01/commands",
        payload: { schema_version: 1, command_id: "cmd-1", channel: "led", value: true },
        qos: 1,
      },
      { env: VALID_ENV, fetchImpl: mockFetch200 }
    );

    expect(res200).toEqual({
      success: true,
      status: 200,
      messageId: "msg-123",
      noMatchingSubscribers: false,
    });
    expect(mockFetch200).toHaveBeenCalledWith(
      "https://zc6ec5a1.aka.eu-central-1.emqxsl.com:8443/api/v5/publish",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          Authorization: expect.stringMatching(/^Basic /),
        }),
      })
    );

    const mockFetch202 = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ message: "no_matching_subscribers", reason_code: 16 }), {
        status: 202,
      })
    );
    const res202 = await publishViaEmqxRestApi(
      { topic: "flux/test/device01/commands", payload: { led: false } },
      { env: VALID_ENV, fetchImpl: mockFetch202 }
    );
    expect(res202).toEqual({
      success: true,
      status: 202,
      messageId: null,
      noMatchingSubscribers: true,
    });
  });
});
