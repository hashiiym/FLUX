import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mockCreateServerSupabaseClient = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: () => mockCreateServerSupabaseClient(),
}));

import { GET, POST } from "./route";

const VALID_PROJECT_ID = "11111111-1111-4111-8111-111111111111";

describe("/api/v1/projects/[id]/devices", () => {
  beforeEach(() => {
    mockCreateServerSupabaseClient.mockReset();
  });

  it("returns 503 when Supabase is not configured", async () => {
    mockCreateServerSupabaseClient.mockResolvedValue(null);

    const req = new NextRequest(`http://localhost:3000/api/v1/projects/${VALID_PROJECT_ID}/devices`);
    const res = await GET(req, { params: Promise.resolve({ id: VALID_PROJECT_ID }) });
    const body = await res.json();

    expect(res.status).toBe(503);
    expect(body.error.code).toBe("NOT_CONFIGURED");
  });

  it("returns 401 when unauthenticated", async () => {
    mockCreateServerSupabaseClient.mockResolvedValue({
      auth: {
        getUser: async () => ({ data: { user: null } }),
      },
    });

    const req = new NextRequest(`http://localhost:3000/api/v1/projects/${VALID_PROJECT_ID}/devices`);
    const res = await GET(req, { params: Promise.resolve({ id: VALID_PROJECT_ID }) });
    const body = await res.json();

    expect(res.status).toBe(401);
    expect(body.error.code).toBe("UNAUTHORIZED");
  });

  it("returns 400 on malformed JSON or invalid project UUID", async () => {
    mockCreateServerSupabaseClient.mockResolvedValue({
      auth: {
        getUser: async () => ({ data: { user: { id: "user-1" } } }),
      },
    });

    const badJsonReq = new NextRequest(
      `http://localhost:3000/api/v1/projects/${VALID_PROJECT_ID}/devices`,
      { method: "POST", body: "{not-json" }
    );
    const badJsonRes = await POST(badJsonReq, {
      params: Promise.resolve({ id: VALID_PROJECT_ID }),
    });
    expect(badJsonRes.status).toBe(400);

    const badIdReq = new NextRequest("http://localhost:3000/api/v1/projects/not-a-uuid/devices", {
      method: "POST",
      body: JSON.stringify({ name: "Lab ESP32", hardwareType: "esp32" }),
    });
    const badIdRes = await POST(badIdReq, { params: Promise.resolve({ id: "not-a-uuid" }) });
    const badIdBody = await badIdRes.json();
    expect(badIdRes.status).toBe(400);
    expect(badIdBody.error.code).toBe("VALIDATION_ERROR");
  });
});
