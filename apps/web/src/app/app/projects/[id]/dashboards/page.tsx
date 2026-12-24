import React from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { ProjectSubnav } from "@/components/devices/project-subnav";
import { ProjectDashboardsView } from "@/components/monitoring/project-dashboards-view";
import { listDashboardsForProject } from "@/lib/dashboards-service";
import { getProjectByIdForUser } from "@/lib/projects-service";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const metadata = {
  title: "Project Dashboards",
};

interface ProjectDashboardsPageProps {
  params: Promise<{ id: string }>;
}

export default async function ProjectDashboardsPage({ params }: ProjectDashboardsPageProps) {
  const { id } = await params;
  const supabase = await createServerSupabaseClient();
  if (!supabase) redirect("/login?reason=unconfigured");

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=/app/projects/${id}/dashboards`);

  const [projectRes, dashRes] = await Promise.all([
    getProjectByIdForUser(supabase, id),
    listDashboardsForProject(supabase, id),
  ]);

  if (!projectRes.success) {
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

      <ProjectDashboardsView
        projectId={id}
        projectArchived={projectRes.data.status !== "active"}
        initialDashboards={dashRes.success ? dashRes.data : []}
      />
    </div>
  );
}
