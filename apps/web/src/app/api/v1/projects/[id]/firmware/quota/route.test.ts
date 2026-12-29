import { expect, it, vi } from "vitest";
import { GET } from "./route";

const { rpc, ready } = vi.hoisted(() => ({rpc: vi.fn(), ready: vi.fn()}));
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: async () => ({
    auth: { getUser: async () => ({data: {user: {id:"test"}}}) }, rpc,
  }),
}));
vi.mock("@/lib/projects-service", () => ({getProjectByIdForUser: async () => ({success:true})}));
vi.mock("@/lib/cloud-compile", () => ({isSandboxAuthConfigured: ready}));

it.each([
  [true, true, "database"],
  [false, false, "credentials"],
  [true, false, "Another cloud build"],
] as const)("explains compiler readiness %s and database failure %s", async (configured, error, reason) => {
  ready.mockReturnValue(configured);
  rpc.mockResolvedValue({data:{available:false, blockedReason:"Another cloud build is currently compiling."}, error});
  const res = await GET(new Request("http://localhost/"), {
    params: Promise.resolve({id:"11111111-1111-4111-8111-111111111111"}),
  });
  const {data} = await res.json();
  expect(data.available).toBe(false);
  expect(data.blockedReason).toContain(reason);
});
