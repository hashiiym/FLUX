import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mockCreateServerSupabaseClient = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: () => mockCreateServerSupabaseClient(),
}));

import { POST } from "./route";

const PROJECT_ID = "11111111-1111-4111-8111-111111111111";

describe("/api/v1/projects/[id]/onboarding/bootstrap", () => {
  beforeEach(() => {
    mockCreateServerSupabaseClient.mockReset();
  });

  it("returns 503 when unconfigured and 401 when unauthenticated", async () => {
    mockCreateServerSupabaseClient.mockResolvedValueOnce(null);
    const r503 = await POST(
      new NextRequest(`http://localhost:3000/api/v1/projects/${PROJECT_ID}/onboarding/bootstrap`, {
        method: "POST",
        body: JSON.stringify({}),
      }),
      { params: Promise.resolve({ id: PROJECT_ID }) }
    );
    expect(r503.status).toBe(503);

    mockCreateServerSupabaseClient.mockResolvedValueOnce({
      auth: { getUser: async () => ({ data: { user: null } }) },
    });
    const r401 = await POST(
      new NextRequest(`http://localhost:3000/api/v1/projects/${PROJECT_ID}/onboarding/bootstrap`, {
        method: "POST",
        body: JSON.stringify({}),
      }),
      { params: Promise.resolve({ id: PROJECT_ID }) }
    );
    expect(r401.status).toBe(401);
  });

  it("returns 400 on invalid onboarding bootstrap action", async () => {
    mockCreateServerSupabaseClient.mockResolvedValueOnce({
      auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) },
    });
    const r400 = await POST(
      new NextRequest(`http://localhost:3000/api/v1/projects/${PROJECT_ID}/onboarding/bootstrap`, {
        method: "POST",
        body: JSON.stringify({ action: "compile_ino" }),
      }),
      { params: Promise.resolve({ id: PROJECT_ID }) }
    );
    expect(r400.status).toBe(400);
  });
});
