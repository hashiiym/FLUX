import React from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { ProjectSubnav } from "@/components/devices/project-subnav";
import { OnboardingWizard } from "@/components/onboarding/onboarding-wizard";
import { getProjectByIdForUser, listProjectsForUser } from "@/lib/projects-service";
import { getBrokerPublicConfigFromEnv } from "@/lib/provisioning-adapter";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const metadata = {
  title: "Setup Wizard",
};

interface ProjectOnboardingPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ deviceId?: string; step?: string }>;
}

export default async function ProjectOnboardingPage({
  params,
  searchParams,
}: ProjectOnboardingPageProps) {
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createServerSupabaseClient();
  if (!supabase) redirect("/login?reason=unconfigured");

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=/app/projects/${id}/onboarding`);

  const [projectRes, allProjectsRes] = await Promise.all([
    getProjectByIdForUser(supabase, id),
    listProjectsForUser(supabase, user.id, { limit: 25 }),
  ]);

  if (!projectRes.success) notFound();

  const projects = allProjectsRes.success ? allProjectsRes.data : [projectRes.data];
  const broker = getBrokerPublicConfigFromEnv();
  const parsedStep = sp.step ? Number(sp.step) : sp.deviceId ? 4 : 2;

  return (
    <div className="space-y-6">
      <div>
        <Link
          href={`/app/projects/${id}`}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-secondary hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to {projectRes.data.name}
        </Link>
        <h1 className="mt-2 font-display text-2xl font-bold tracking-tight">
          {projectRes.data.name}
        </h1>
      </div>

      <ProjectSubnav projectId={id} />

      <OnboardingWizard
        initialProjects={projects}
        initialProjectId={id}
        initialDeviceId={sp.deviceId ?? ""}
        initialStep={Number.isFinite(parsedStep) ? parsedStep : 2}
        brokerHost={broker.host}
        brokerPort={broker.port}
      />
    </div>
  );
}
