import React from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import { getSupabaseEnv } from "@/lib/env";

export const metadata = {
  title: "Forgot password",
};

export default function ForgotPasswordPage() {
  const env = getSupabaseEnv();

  return (
    <AuthShell
      title="Reset your password"
      description="We will send a secure recovery link to your registered email."
      configured={env.configured}
      missingEnv={env.missing}
    >
      <ForgotPasswordForm configured={env.configured} />
    </AuthShell>
  );
}
