import React from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { SignupForm } from "@/components/auth/signup-form";
import { getServerInvitePolicy, getSupabaseEnv } from "@/lib/env";

export const metadata = {
  title: "Create account",
};

export default function SignupPage() {
  const env = getSupabaseEnv();
  const invitePolicy = getServerInvitePolicy();

  return (
    <AuthShell
      title="Start building on FLUX"
      description="Invite-only beta onboarding. Every account starts with an isolated workspace."
      configured={env.configured}
      missingEnv={env.missing}
    >
      <SignupForm
        configured={env.configured}
        inviteCodeRequired={invitePolicy.inviteCodeConfigured}
      />
    </AuthShell>
  );
}
