import React from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { DeviceDetailView } from "@/components/devices/device-detail-view";
import { ProjectSubnav } from "@/components/devices/project-subnav";
import { listDeviceCommands } from "@/lib/commands-service";
import { getDeviceLatestState, listDatastreamsForDevice } from "@/lib/datastreams-service";
import { getDeviceByIdForProject } from "@/lib/devices-service";
import { getProjectByIdForUser } from "@/lib/projects-service";
import { provisioningAdapter } from "@/lib/provisioning-adapter";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getDeviceTelemetryHistory } from "@/lib/telemetry-history-service";

export const metadata = {
  title: "Device Details",
};

interface DeviceDetailPageProps {
  params: Promise<{ id: string; deviceId: string }>;
}

export default async function DeviceDetailPage({ params }: DeviceDetailPageProps) {
  const { id, deviceId } = await params;
  const supabase = await createServerSupabaseClient();
  if (!supabase) redirect("/login?reason=unconfigured");

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=/app/projects/${id}/devices/${deviceId}`);

  const [projectRes, deviceRes] = await Promise.all([
    getProjectByIdForUser(supabase, id),
    getDeviceByIdForProject(supabase, id, deviceId),
  ]);

  if (!projectRes.success || !deviceRes.success) {
    notFound();
  }

  const device = deviceRes.data;
  const todayUtc = new Date().toISOString().slice(0, 10);

  const [streamsRes, statesRes, telemetryRes, usageRes, commandsRes, historyRes] =
    await Promise.all([
      listDatastreamsForDevice(supabase, id, deviceId),
      getDeviceLatestState(supabase, device.id),
      supabase
        .from("telemetry")
        .select("id, message_id, recorded_at, received_at, values")
        .eq("device_id", device.id)
        .order("received_at", { ascending: false })
        .limit(10),
      supabase
        .from("usage_daily")
        .select("*")
        .eq("scope_type", "device")
        .eq("scope_id", device.id)
        .eq("usage_date", todayUtc)
        .maybeSingle(),
      listDeviceCommands(supabase, device.id, 25),
      getDeviceTelemetryHistory(supabase, device.id, { range: "24h" }),
    ]);

  const provisioningBundle = provisioningAdapter.buildProvisioningBundle(
    device.id,
    device.mqtt_username,
    device.credential_hint
  );

  return (
    <div className="space-y-6">
      <div>
        <Link
          href={`/app/projects/${id}/devices`}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-secondary hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to project devices
        </Link>
        <h1 className="mt-2 font-display text-xl font-bold tracking-tight text-secondary">
          {projectRes.data.name}
        </h1>
      </div>

      <ProjectSubnav projectId={id} />

      <DeviceDetailView
        projectId={id}
        initialDevice={device}
        initialDatastreams={streamsRes.success ? streamsRes.data : []}
        initialStates={statesRes.success ? statesRes.data : []}
        initialTelemetry={telemetryRes.data ?? []}
        initialUsage={usageRes.data ?? null}
        initialCommands={commandsRes.success ? commandsRes.data : []}
        initialHistorySeries={historyRes.success ? historyRes.data.series : []}
        provisioningBundle={provisioningBundle}
      />
    </div>
  );
}
