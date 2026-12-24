import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mockCreateServerSupabaseClient = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: () => mockCreateServerSupabaseClient(),
}));

import { GET, POST } from "./route";

const VALID_DEVICE_ID = "11111111-1111-4111-8111-111111111111";

describe("/api/v1/devices/[id]/commands", () => {
  beforeEach(() => {
    mockCreateServerSupabaseClient.mockReset();
  });

  it("returns 503 when Supabase is unconfigured", async () => {
    mockCreateServerSupabaseClient.mockResolvedValue(null);
    const req = new NextRequest(`http://localhost:3000/api/v1/devices/${VALID_DEVICE_ID}/commands`);
    const res = await GET(req, { params: Promise.resolve({ id: VALID_DEVICE_ID }) });
    expect(res.status).toBe(503);
  });

  it("returns 401 when unauthenticated", async () => {
    mockCreateServerSupabaseClient.mockResolvedValue({
      auth: { getUser: async () => ({ data: { user: null } }) },
    });
    const req = new NextRequest(`http://localhost:3000/api/v1/devices/${VALID_DEVICE_ID}/commands`);
    const res = await GET(req, { params: Promise.resolve({ id: VALID_DEVICE_ID }) });
    expect(res.status).toBe(401);
  });

  it("returns 400 on malformed JSON or invalid device UUID", async () => {
    mockCreateServerSupabaseClient.mockResolvedValue({
      auth: { getUser: async () => ({ data: { user: { id: "user-1" } } }) },
    });

    const badJson = new NextRequest(
      `http://localhost:3000/api/v1/devices/${VALID_DEVICE_ID}/commands`,
      { method: "POST", body: "{broken" }
    );
    expect((await POST(badJson, { params: Promise.resolve({ id: VALID_DEVICE_ID }) })).status).toBe(
      400
    );

    const badUuid = new NextRequest("http://localhost:3000/api/v1/devices/bad-id/commands", {
      method: "POST",
      body: JSON.stringify({ channelKey: "led", value: true }),
    });
    const res = await POST(badUuid, { params: Promise.resolve({ id: "bad-id" }) });
    expect(res.status).toBe(400);
  });
});
