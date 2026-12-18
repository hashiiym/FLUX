import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mockCreateServerSupabaseClient = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: () => mockCreateServerSupabaseClient(),
}));

import { GET, POST } from "./route";

describe("/api/v1/projects", () => {
  beforeEach(() => {
    mockCreateServerSupabaseClient.mockReset();
  });

  it("returns 503 when Supabase is not configured", async () => {
    mockCreateServerSupabaseClient.mockResolvedValue(null);

    const req = new NextRequest("http://localhost:3000/api/v1/projects");
    const res = await GET(req);
    const body = await res.json();

    expect(res.status).toBe(503);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("NOT_CONFIGURED");
  });

  it("returns 401 when request is unauthenticated", async () => {
    mockCreateServerSupabaseClient.mockResolvedValue({
      auth: {
        getUser: async () => ({ data: { user: null } }),
      },
    });

    const req = new NextRequest("http://localhost:3000/api/v1/projects");
    const res = await GET(req);
    const body = await res.json();

    expect(res.status).toBe(401);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("UNAUTHORIZED");
  });

  it("returns 400 on malformed JSON POST body", async () => {
    mockCreateServerSupabaseClient.mockResolvedValue({
      auth: {
        getUser: async () => ({ data: { user: { id: "user-1" } } }),
      },
    });

    const req = new NextRequest("http://localhost:3000/api/v1/projects", {
      method: "POST",
      body: "{bad-json",
    });
    const res = await POST(req);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error.code).toBe("VALIDATION_ERROR");
  });
});
