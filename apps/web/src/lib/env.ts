import { z } from "zod";

const publicEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(20),
});

export interface SupabaseEnvStatus {
  configured: boolean;
  url: string | null;
  publishableKey: string | null;
  missing: string[];
}

export function getSupabaseEnv(): SupabaseEnvStatus {
  const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || "";
  const rawKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() || "";

  const missing: string[] = [];
  if (!rawUrl) missing.push("NEXT_PUBLIC_SUPABASE_URL");
  if (!rawKey) missing.push("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");

  const parsed = publicEnvSchema.safeParse({
    NEXT_PUBLIC_SUPABASE_URL: rawUrl,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: rawKey,
  });

  if (!parsed.success) {
    return {
      configured: false,
      url: null,
      publishableKey: null,
      missing:
        missing.length > 0
          ? missing
          : ["Valid NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"],
    };
  }

  return {
    configured: true,
    url: parsed.data.NEXT_PUBLIC_SUPABASE_URL,
    publishableKey: parsed.data.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    missing: [],
  };
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseEnv().configured;
}

export function getAppUrl(fallbackOrigin?: string): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) {
    try {
      const parsed = new URL(configured);
      return parsed.origin;
    } catch {
      // Fall through to fallback
    }
  }
  return fallbackOrigin || "http://localhost:3000";
}

export function getServerInvitePolicy(): {
  inviteCodeConfigured: boolean;
} {
  const code = process.env.FLUX_INVITE_CODE?.trim();
  return {
    inviteCodeConfigured: Boolean(code && code.length > 0),
  };
}

export function verifyServerInviteCode(submittedCode: string | undefined): boolean {
  const expected = process.env.FLUX_INVITE_CODE?.trim();
  if (!expected) {
    // When FLUX_INVITE_CODE is unset, Supabase's own invite-only / disabled-signup
    // setting governs onboarding; /signup still proceeds to Supabase Auth which enforces
    // "Enable sign ups = OFF" server-side if configured in Supabase.
    return true;
  }
  return Boolean(submittedCode && submittedCode.trim() === expected);
}
