import { cppBetaEnabled } from "@/lib/cpp-beta";
import React from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { FirmwareStudioWorkspace } from "@/components/firmware/firmware-studio-workspace";
import { getProjectByIdForUser } from "@/lib/projects-service";
import { getBrokerPublicConfigFromEnv } from "@/lib/provisioning-adapter";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { DeviceHardwareMappingRow, DeviceRow, FirmwareSketchRow } from "@/types/database";

export const metadata = {
  title: "Firmware Studio",
};

interface FirmwarePageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ deviceId?: string; example?: string }>;
}

export default async function ProjectFirmwarePage({
  params,
  searchParams,
}: FirmwarePageProps) {
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createServerSupabaseClient();
  if (!supabase) redirect("/login?reason=unconfigured");

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=/app/projects/${id}/firmware`);

  const projRes = await getProjectByIdForUser(supabase, id);
  if (!projRes.success) {
    notFound();
  }

  const [devRes, sketchRes, mapRes] = await Promise.all([
    supabase
      .from("devices")
      .select("*")
      .eq("project_id", id)
      .eq("is_archived", false)
      .order("created_at", { ascending: false }),
    supabase
      .from("firmware_sketches")
      .select("*")
      .eq("project_id", id)
      .order("updated_at", { ascending: false }),
    supabase
      .from("device_hardware_mappings")
      .select("*")
      .eq("project_id", id)
      .order("created_at", { ascending: true }),
  ]);

  const devices = (devRes.data ?? []) as DeviceRow[];
  const sketches = (sketchRes.data ?? []) as FirmwareSketchRow[];
  const mappings = (mapRes.data ?? []) as DeviceHardwareMappingRow[];
  const broker = getBrokerPublicConfigFromEnv();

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
          <h1 className="font-display text-2xl font-bold tracking-tight">Firmware Studio</h1>
          <p className="mt-1 text-sm text-secondary">
            Set up ready-made firmware over USB or build custom sketches in your browser or in the cloud.
          </p>
        </div>
      </div>

      <FirmwareStudioWorkspace
        accountId={user.id}
        cppEnabled={cppBetaEnabled(user.id, process.env.FLUX_CPP_BETA_USER_IDS)}
        key={user.id}
        projectId={id}
        devices={devices}
        initialSketches={sketches}
        initialMappings={mappings}
        initialDeviceId={sp.deviceId ?? devices[0]?.id ?? ""}
        initialExample={sp.example ?? "synthetic"}
        brokerHost={broker.host}
        brokerPort={broker.port}
      />
    </div>
  );
}
