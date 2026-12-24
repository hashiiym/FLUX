import React from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { HardwareBuilderView } from "@/components/hardware/hardware-builder-view";
import { getProjectByIdForUser } from "@/lib/projects-service";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { DeviceHardwareMappingRow, DeviceRow } from "@/types/database";

export const metadata = {
  title: "Hardware Builder",
};

interface HardwarePageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ deviceId?: string }>;
}

export default async function ProjectHardwarePage({
  params,
  searchParams,
}: HardwarePageProps) {
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createServerSupabaseClient();
  if (!supabase) redirect("/login?reason=unconfigured");

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=/app/projects/${id}/hardware`);

  const projRes = await getProjectByIdForUser(supabase, id);
  if (!projRes.success) {
    notFound();
  }

  const [devRes, mapRes] = await Promise.all([
    supabase
      .from("devices")
      .select("*")
      .eq("project_id", id)
      .eq("is_archived", false)
      .order("created_at", { ascending: false }),
    supabase
      .from("device_hardware_mappings")
      .select("*")
      .eq("project_id", id)
      .order("created_at", { ascending: true }),
  ]);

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
          <h1 className="font-display text-2xl font-bold tracking-tight">Hardware Builder</h1>
          <p className="mt-1 text-sm text-secondary">
            Map ESP32 GPIO pins to relays, LEDs, and sensors. FLUX keeps datastreams, dashboards, and firmware synchronized.
          </p>
        </div>
      </div>

      <HardwareBuilderView
        projectId={id}
        devices={(devRes.data ?? []) as DeviceRow[]}
        initialMappings={(mapRes.data ?? []) as DeviceHardwareMappingRow[]}
        initialDeviceId={sp.deviceId}
      />
    </div>
  );
}
