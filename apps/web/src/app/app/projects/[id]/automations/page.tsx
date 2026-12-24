import React from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { AutomationsView } from "@/components/automations/automations-view";
import { ProjectSubnav } from "@/components/devices/project-subnav";
import { loadProjectAutomations } from "@/lib/automations-service";
import { getProjectByIdForUser } from "@/lib/projects-service";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const metadata = {
  title: "Automations & Insights",
};

interface ProjectAutomationsPageProps {
  params: Promise<{ id: string }>;
}

export default async function ProjectAutomationsPage({ params }: ProjectAutomationsPageProps) {
  const { id } = await params;
  const supabase = await createServerSupabaseClient();
  if (!supabase) redirect("/login?reason=unconfigured");

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=/app/projects/${id}/automations`);

  const [projectRes, autoRes] = await Promise.all([
    getProjectByIdForUser(supabase, id),
    loadProjectAutomations(supabase, id),
  ]);

  if (!projectRes.success || !autoRes.success) {
    notFound();
  }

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

      <AutomationsView initialData={autoRes.data} />
    </div>
  );
}
