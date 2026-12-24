import React from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { ProjectSubnav } from "@/components/devices/project-subnav";
import { TemplatesView } from "@/components/templates/templates-view";
import { STARTER_DEVICE_TEMPLATES } from "@/lib/device-templates";
import { listDashboardsForProject } from "@/lib/dashboards-service";
import { listDevicesForProject } from "@/lib/devices-service";
import { getProjectByIdForUser } from "@/lib/projects-service";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { DeviceTemplateRow } from "@/types/database";

export const metadata = {
  title: "Device Templates",
};

interface TemplatesPageProps {
  params: Promise<{ id: string }>;
}

export default async function ProjectTemplatesPage({ params }: TemplatesPageProps) {
  const { id } = await params;
  const supabase = await createServerSupabaseClient();
  if (!supabase) redirect("/login?reason=unconfigured");

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=/app/projects/${id}/templates`);

  const [projRes, devRes, dashRes, tplRes] = await Promise.all([
    getProjectByIdForUser(supabase, id),
    listDevicesForProject(supabase, id),
    listDashboardsForProject(supabase, id),
    supabase
      .from("device_templates")
      .select("*")
      .eq("project_id", id)
      .order("updated_at", { ascending: false }),
  ]);

  if (!projRes.success) {
    notFound();
  }

  const devices = devRes.success ? devRes.data.filter((d) => !d.is_archived) : [];
  const dashboards = dashRes.success ? dashRes.data : [];

  return (
    <div className="space-y-6">
      <div>
        <Link
          href={`/app/projects/${id}`}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-secondary hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to {projRes.data.name}
        </Link>
        <div className="mt-2">
          <h1 className="font-display text-2xl font-bold tracking-tight">Templates</h1>
        </div>
      </div>

      <ProjectSubnav projectId={id} />

      <TemplatesView
        projectId={id}
        projectArchived={projRes.data.status === "archived"}
        starters={STARTER_DEVICE_TEMPLATES}
        initialCustom={(tplRes.data ?? []) as DeviceTemplateRow[]}
        devices={devices}
        dashboards={dashboards}
      />
    </div>
  );
}
