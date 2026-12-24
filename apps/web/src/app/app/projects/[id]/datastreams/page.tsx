import React from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { DatastreamManager } from "@/components/devices/datastream-manager";
import { ProjectSubnav } from "@/components/devices/project-subnav";
import { listDatastreamsForProject } from "@/lib/datastreams-service";
import { listDevicesForProject } from "@/lib/devices-service";
import { getProjectByIdForUser } from "@/lib/projects-service";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { Badge } from "@/components/ui/badge";

export const metadata = {
  title: "Project Datastreams",
};

interface DatastreamsPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ device?: string }>;
}

export default async function ProjectDatastreamsPage({
  params,
  searchParams,
}: DatastreamsPageProps) {
  const { id } = await params;
  const query = await searchParams;
  const supabase = await createServerSupabaseClient();
  if (!supabase) redirect("/login?reason=unconfigured");

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=/app/projects/${id}/datastreams`);

  const [projectRes, devicesRes, streamsRes] = await Promise.all([
    getProjectByIdForUser(supabase, id),
    listDevicesForProject(supabase, id),
    listDatastreamsForProject(supabase, id),
  ]);

  if (!projectRes.success) {
    notFound();
  }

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
            {projectRes.data.name}
          </h1>
          <Badge variant={projectRes.data.status === "active" ? "success" : "default"}>
            {projectRes.data.status}
          </Badge>
        </div>
      </div>

      <ProjectSubnav projectId={projectRes.data.id} />

      <DatastreamManager
        projectId={projectRes.data.id}
        devices={devicesRes.success ? devicesRes.data : []}
        initialDatastreams={streamsRes.success ? streamsRes.data : []}
        initialDeviceId={query.device}
      />
    </div>
  );
}
