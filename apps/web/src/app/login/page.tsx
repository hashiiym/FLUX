import React from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { LoginForm } from "@/components/auth/login-form";
import { getSupabaseEnv } from "@/lib/env";
import { sanitizeRedirectPath } from "@/lib/validation";

export const metadata = {
  title: "Sign in",
};

interface LoginPageProps {
  searchParams: Promise<{ next?: string; reason?: string; error?: string; message?: string }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  const env = getSupabaseEnv();
  const nextPath = sanitizeRedirectPath(params.next, "/app");

  let initialBanner: string | undefined;
  if (params.reason === "unconfigured") {
    initialBanner = "Workspace routes require Supabase environment configuration.";
  } else if (params.error) {
    initialBanner = params.error;
  } else if (params.message) {
    initialBanner = params.message;
  }

  return (
    <AuthShell
      title="Sign in to FLUX"
      description="Access your isolated IoT workspace and projects."
      configured={env.configured}
      missingEnv={env.missing}
    >
      <LoginForm
        nextPath={nextPath}
        configured={env.configured}
        initialBanner={initialBanner}
      />
    </AuthShell>
  );
}
