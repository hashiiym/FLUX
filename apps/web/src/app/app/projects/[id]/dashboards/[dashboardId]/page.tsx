import React from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { ProjectSubnav } from "@/components/devices/project-subnav";
import { DashboardDetailView } from "@/components/monitoring/dashboard-detail-view";
import { listDeviceCommands } from "@/lib/commands-service";
import { getDashboardByIdForProject } from "@/lib/dashboards-service";
import { getDeviceLatestState, listDatastreamsForDevice } from "@/lib/datastreams-service";
import { listDevicesForProject } from "@/lib/devices-service";
import { getProjectByIdForUser } from "@/lib/projects-service";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getDeviceTelemetryHistory } from "@/lib/telemetry-history-service";
import { listWidgetsForDashboard } from "@/lib/widgets-service";
import type { EventRow } from "@/types/database";

export const metadata = {
  title: "Monitoring Dashboard",
};

interface DashboardDetailPageProps {
  params: Promise<{ id: string; dashboardId: string }>;
}

export default async function DashboardDetailPage({ params }: DashboardDetailPageProps) {
  const { id, dashboardId } = await params;
  const supabase = await createServerSupabaseClient();
  if (!supabase) redirect("/login?reason=unconfigured");

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=/app/projects/${id}/dashboards/${dashboardId}`);

  const [projectRes, dashRes, devicesRes, widgetsRes, eventsRes] = await Promise.all([
    getProjectByIdForUser(supabase, id),
    getDashboardByIdForProject(supabase, id, dashboardId),
    listDevicesForProject(supabase, id),
    listWidgetsForDashboard(supabase, id, dashboardId),
    supabase
      .from("events")
      .select("*")
      .eq("project_id", id)
      .order("created_at", { ascending: false })
      .limit(12),
  ]);

  if (!projectRes.success || !dashRes.success) {
    notFound();
  }

  const devices = devicesRes.success ? devicesRes.data.filter((d) => !d.is_archived) : [];
  const snapshots = await Promise.all(
    devices.map(async (device) => {
      const [streamsRes, statesRes, cmdsRes, histRes, telRes] = await Promise.all([
        listDatastreamsForDevice(supabase, id, device.id),
        getDeviceLatestState(supabase, device.id),
        listDeviceCommands(supabase, device.id, 15),
        getDeviceTelemetryHistory(supabase, device.id, { range: "24h" }),
        supabase
          .from("telemetry")
          .select("id, message_id, recorded_at, values")
          .eq("device_id", device.id)
          .order("received_at", { ascending: false })
          .limit(8),
      ]);
      return {
        device,
        datastreams: streamsRes.success ? streamsRes.data : [],
        states: statesRes.success ? statesRes.data : [],
        commands: cmdsRes.success ? cmdsRes.data : [],
        historySeries: histRes.success ? histRes.data.series : [],
        recentTelemetry: telRes.data ?? [],
      };
    })
  );

  return (
    <div className="space-y-6">
      <div>
        <Link
          href={`/app/projects/${id}/dashboards`}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-secondary hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to project dashboards
        </Link>
        <h1 className="mt-2 font-display text-xl font-bold tracking-tight text-secondary">
          {projectRes.data.name}
        </h1>
      </div>

      <ProjectSubnav projectId={id} />

      <DashboardDetailView
        projectId={id}
        dashboard={dashRes.data}
        initialWidgets={widgetsRes.success ? widgetsRes.data : []}
        initialSnapshots={snapshots}
        initialEvents={(eventsRes.data ?? []) as EventRow[]}
      />
    </div>
  );
}
