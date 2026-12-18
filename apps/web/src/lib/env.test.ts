import { afterEach, describe, expect, it } from "vitest";
import { getAppUrl, getSupabaseEnv, verifyServerInviteCode } from "./env";

const ORIGINAL_ENV = { ...process.env };

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

describe("env helpers", () => {
  it("reports unconfigured when Supabase vars are missing", () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

    const status = getSupabaseEnv();
    expect(status.configured).toBe(false);
    expect(status.missing).toContain("NEXT_PUBLIC_SUPABASE_URL");
    expect(status.missing).toContain("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
  });

  it("rejects malformed Supabase URL", () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "not-a-url";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_abcdefghijklmnopqrstuvwxyz";

    const status = getSupabaseEnv();
    expect(status.configured).toBe(false);
  });

  it("accepts valid Supabase public config", () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_abcdefghijklmnopqrstuvwxyz";

    const status = getSupabaseEnv();
    expect(status.configured).toBe(true);
    expect(status.url).toBe("https://example.supabase.co");
  });

  it("resolves canonical app URL or safe fallback", () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://flux.example.org/ignored-path";
    expect(getAppUrl()).toBe("https://flux.example.org");

    delete process.env.NEXT_PUBLIC_APP_URL;
    expect(getAppUrl("http://127.0.0.1:3000")).toBe("http://127.0.0.1:3000");
  });

  it("enforces server invite code when FLUX_INVITE_CODE is configured", () => {
    process.env.FLUX_INVITE_CODE = "FLUX-BETA-2026";
    expect(verifyServerInviteCode("FLUX-BETA-2026")).toBe(true);
    expect(verifyServerInviteCode("wrong-code")).toBe(false);
    expect(verifyServerInviteCode("")).toBe(false);

    delete process.env.FLUX_INVITE_CODE;
    expect(verifyServerInviteCode("")).toBe(true);
  });
});
