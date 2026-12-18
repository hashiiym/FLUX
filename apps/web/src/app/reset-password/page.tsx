import React from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { getSupabaseEnv } from "@/lib/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const metadata = {
  title: "Set new password",
};

export default async function ResetPasswordPage() {
  const env = getSupabaseEnv();
  let hasSession = false;

  if (env.configured) {
    const supabase = await createServerSupabaseClient();
    if (supabase) {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      hasSession = Boolean(user);
    }
  }

  return (
    <AuthShell
      title="Choose a new password"
      description="Enter a strong password for your FLUX workspace."
      configured={env.configured}
      missingEnv={env.missing}
    >
      <ResetPasswordForm configured={env.configured} hasSession={hasSession} />
    </AuthShell>
  );
}
