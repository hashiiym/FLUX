import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mockCreateServerSupabaseClient = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: () => mockCreateServerSupabaseClient(),
}));

import { GET, PUT } from "./route";

const P_ID = "11111111-1111-4111-8111-111111111111";
const D_ID = "22222222-2222-4222-8222-222222222222";

describe("/api/v1/projects/[id]/dashboards/[dashboardId]/widgets", () => {
  beforeEach(() => {
    mockCreateServerSupabaseClient.mockReset();
  });

  it("returns 503 when unconfigured, 401 when unauthenticated, and 400 on invalid JSON", async () => {
    mockCreateServerSupabaseClient.mockResolvedValueOnce(null);
    const r503 = await GET(
      new NextRequest(`http://localhost:3000/api/v1/projects/${P_ID}/dashboards/${D_ID}/widgets`),
      { params: Promise.resolve({ id: P_ID, dashboardId: D_ID }) }
    );
    expect(r503.status).toBe(503);

    mockCreateServerSupabaseClient.mockResolvedValueOnce({
      auth: { getUser: async () => ({ data: { user: null } }) },
    });
    const r401 = await GET(
      new NextRequest(`http://localhost:3000/api/v1/projects/${P_ID}/dashboards/${D_ID}/widgets`),
      { params: Promise.resolve({ id: P_ID, dashboardId: D_ID }) }
    );
    expect(r401.status).toBe(401);

    mockCreateServerSupabaseClient.mockResolvedValueOnce({
      auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) },
    });
    const r400 = await PUT(
      new NextRequest(`http://localhost:3000/api/v1/projects/${P_ID}/dashboards/${D_ID}/widgets`, {
        method: "PUT",
        body: "{bad-json",
      }),
      { params: Promise.resolve({ id: P_ID, dashboardId: D_ID }) }
    );
    expect(r400.status).toBe(400);
  });
});
