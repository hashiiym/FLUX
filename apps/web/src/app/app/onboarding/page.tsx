import React from "react";
import { redirect } from "next/navigation";
import { OnboardingWizard } from "@/components/onboarding/onboarding-wizard";
import { listProjectsForUser } from "@/lib/projects-service";
import { getBrokerPublicConfigFromEnv } from "@/lib/provisioning-adapter";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const metadata = {
  title: "Device Setup Wizard",
};

interface OnboardingPageProps {
  searchParams: Promise<{ projectId?: string; deviceId?: string; step?: string }>;
}

export default async function GlobalOnboardingPage({ searchParams }: OnboardingPageProps) {
  const sp = await searchParams;
  const supabase = await createServerSupabaseClient();
  if (!supabase) redirect("/login?reason=unconfigured");

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/app/onboarding");

  const projRes = await listProjectsForUser(supabase, user.id, { limit: 25 });
  const projects = projRes.success ? projRes.data : [];
  const broker = getBrokerPublicConfigFromEnv();
  const parsedStep = sp.step ? Number(sp.step) : 1;

  return (
    <OnboardingWizard
      initialProjects={projects}
      initialProjectId={sp.projectId ?? ""}
      initialDeviceId={sp.deviceId ?? ""}
      initialStep={Number.isFinite(parsedStep) ? parsedStep : 1}
      brokerHost={broker.host}
      brokerPort={broker.port}
    />
  );
}
