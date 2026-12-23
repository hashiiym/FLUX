import React from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { DeviceManager } from "@/components/devices/device-manager";
import { ProjectSubnav } from "@/components/devices/project-subnav";
import { listDevicesForProject } from "@/lib/devices-service";
import { getProjectByIdForUser } from "@/lib/projects-service";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { Badge } from "@/components/ui/badge";

export const metadata = {
  title: "Project Devices",
};

interface DevicesPageProps {
  params: Promise<{ id: string }>;
}

export default async function ProjectDevicesPage({ params }: DevicesPageProps) {
  const { id } = await params;
  const supabase = await createServerSupabaseClient();
  if (!supabase) redirect("/login?reason=unconfigured");

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=/app/projects/${id}/devices`);

  const [projectRes, devicesRes] = await Promise.all([
    getProjectByIdForUser(supabase, id),
    listDevicesForProject(supabase, id),
  ]);

  if (!projectRes.success) {
    notFound();
  }

  const project = projectRes.data;
  const devices = devicesRes.success ? devicesRes.data : [];

  const { count: userActiveDevicesCount } = await supabase
    .from("devices")
    .select("*", { count: "exact", head: true })
    .neq("provisioning_status", "revoked")
    .eq("is_archived", false);

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/app/projects"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-secondary hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to projects
        </Link>

        <div className="mt-3 flex flex-wrap items-center gap-2.5">
          <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
            {project.name}
          </h1>
          <Badge variant={project.status === "active" ? "success" : "default"}>
            {project.status}
          </Badge>
        </div>
      </div>

      <ProjectSubnav projectId={project.id} />

      <DeviceManager
        projectId={project.id}
        projectArchived={project.status === "archived"}
        initialDevices={devices}
        globalActiveCount={userActiveDevicesCount ?? devices.length}
      />
    </div>
  );
}
