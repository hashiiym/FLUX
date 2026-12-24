import React from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { ProjectSubnav } from "@/components/devices/project-subnav";
import { DashboardStudioEditor } from "@/components/studio/dashboard-studio-editor";
import { getDashboardByIdForProject } from "@/lib/dashboards-service";
import { getDeviceLatestState, listDatastreamsForDevice } from "@/lib/datastreams-service";
import { listDevicesForProject } from "@/lib/devices-service";
import { getProjectByIdForUser } from "@/lib/projects-service";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { listWidgetsForDashboard } from "@/lib/widgets-service";

export const metadata = {
  title: "Dashboard Studio",
};

interface DashboardStudioPageProps {
  params: Promise<{ id: string; dashboardId: string }>;
}

export default async function DashboardStudioPage({ params }: DashboardStudioPageProps) {
  const { id, dashboardId } = await params;
  const supabase = await createServerSupabaseClient();
  if (!supabase) redirect("/login?reason=unconfigured");

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=/app/projects/${id}/dashboards/${dashboardId}/edit`);

  const [projectRes, dashRes, devicesRes, widgetsRes] = await Promise.all([
    getProjectByIdForUser(supabase, id),
    getDashboardByIdForProject(supabase, id, dashboardId),
    listDevicesForProject(supabase, id),
    listWidgetsForDashboard(supabase, id, dashboardId),
  ]);

  if (!projectRes.success || !dashRes.success) {
    notFound();
  }

  const devices = devicesRes.success ? devicesRes.data.filter((d) => !d.is_archived) : [];

  const deviceData = await Promise.all(
    devices.map(async (dev) => {
      const [dsRes, stRes] = await Promise.all([
        listDatastreamsForDevice(supabase, id, dev.id),
        getDeviceLatestState(supabase, dev.id),
      ]);
      return {
        datastreams: dsRes.success ? dsRes.data : [],
        states: stRes.success ? stRes.data : [],
      };
    })
  );

  const datastreams = deviceData.flatMap((d) => d.datastreams);
  const states = deviceData.flatMap((d) => d.states);

  return (
    <div className="space-y-6">
      <div>
        <Link
          href={`/app/projects/${id}/dashboards/${dashboardId}`}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-secondary hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to dashboard view
        </Link>
        <h1 className="mt-2 font-display text-xl font-bold tracking-tight text-secondary">
          {projectRes.data.name}
        </h1>
      </div>

      <ProjectSubnav projectId={id} />

      <DashboardStudioEditor
        projectId={id}
        dashboard={dashRes.data}
        initialWidgets={widgetsRes.success ? widgetsRes.data : []}
        devices={devices}
        datastreams={datastreams}
        states={states}
      />
    </div>
  );
}
