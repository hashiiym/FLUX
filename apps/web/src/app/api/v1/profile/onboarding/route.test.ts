import { describe, expect, it, vi, beforeEach } from "vitest";
import { GET, PATCH } from "./route";
import { normalizeOnboardingState } from "@/lib/onboarding-profile";

const mockGetUser = vi.fn();
const mockMaybeSingle = vi.fn();
const mockUpsert = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: vi.fn(async () => ({
    auth: { getUser: mockGetUser },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: mockMaybeSingle,
        }),
      }),
      upsert: mockUpsert,
    }),
  })),
}));

describe("profile onboarding API & state normalization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects unauthenticated requests with 401", async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });
    const res = await GET();
    expect(res.status).toBe(401);

    const patchRes = await PATCH(
      new Request("http://localhost/api/v1/profile/onboarding", {
        method: "PATCH",
        body: JSON.stringify({ status: "skipped" }),
      })
    );
    expect(patchRes.status).toBe(401);
  });

  it("normalizes partial/invalid stored JSON safely without throwing", () => {
    const clean = normalizeOnboardingState({ status: "bogus", step: 99, tourStep: -2 });
    expect(clean.status).toBe("not_started");
    expect(clean.step).toBe(1);
    expect(clean.tourStep).toBe(0);
    expect(clean.tourCompleted).toBe(false);
  });

  it("persists validated skip/resume updates for authenticated users", async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: "user-123" } } });
    mockMaybeSingle.mockResolvedValue({
      data: { onboarding_state: { status: "not_started", step: 1, tourStep: 0, tourCompleted: false } },
    });
    mockUpsert.mockResolvedValue({ error: null });

    const res = await PATCH(
      new Request("http://localhost/api/v1/profile/onboarding", {
        method: "PATCH",
        body: JSON.stringify({ status: "in_progress", step: 4, tourStep: 2 }),
      })
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.data.status).toBe("in_progress");
    expect(json.data.step).toBe(4);
    expect(json.data.tourStep).toBe(2);
  });

  it("rejects invalid step out-of-range values with 400", async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: "user-123" } } });
    const res = await PATCH(
      new Request("http://localhost/api/v1/profile/onboarding", {
        method: "PATCH",
        body: JSON.stringify({ step: 99 }),
      })
    );
    expect(res.status).toBe(400);
  });
});
