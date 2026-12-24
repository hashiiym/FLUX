import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { DashboardRow, Database, DatastreamRow, Json, WidgetRow } from "@/types/database";
import { createDashboardForProject } from "@/lib/dashboards-service";
import { createDatastreamForDevice } from "@/lib/datastreams-service";
import { getDeviceByIdForProject } from "@/lib/devices-service";
import { getProjectByIdForUser, type ServiceResult } from "@/lib/projects-service";
import { uuidSchema } from "@/lib/validation";
import { saveWidgetsForDashboard } from "@/lib/widgets-service";

export const onboardingBootstrapSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("datastreams"),
    deviceId: uuidSchema,
    sensorMode: z.enum(["synthetic", "dht11", "dht22"]).default("synthetic"),
  }),
  z.object({
    action: z.literal("dashboard"),
    deviceId: uuidSchema,
    dashboardName: z.string().trim().min(2).max(80).default("Starter Dashboard"),
  }),
]);

export async function bootstrapOnboardingDatastreams(
  supabase: SupabaseClient<Database>,
  userId: string,
  projectId: string,
  deviceId: string,
  sensorMode: "synthetic" | "dht11" | "dht22"
): Promise<ServiceResult<{ created: number; datastreams: DatastreamRow[] }>> {
  const proj = await getProjectByIdForUser(supabase, projectId);
  if (!proj.success) return proj;

  const dev = await getDeviceByIdForProject(supabase, projectId, deviceId);
  if (!dev.success) return dev;

  const { data: existingRows, error: exErr } = await supabase
    .from("datastreams")
    .select("*")
    .eq("device_id", deviceId);

  if (exErr) {
    return {
      success: false,
      status: 500,
      error: { code: "INTERNAL_ERROR", message: "Unable to inspect existing datastreams." },
    };
  }

  const existingKeys = new Set((existingRows ?? []).map((d) => d.channel_key));

  const desired: {
    channelKey: string;
    name: string;
    dataType: "float" | "integer" | "boolean";
    direction: "telemetry" | "command";
    unit: string;
    minValue: number | null;
    maxValue: number | null;
    defaultValue?: string;
  }[] = [
    {
      channelKey: "temperature",
      name: "Temperature",
      dataType: "float",
      direction: "telemetry",
      unit: "°C",
      minValue: -40,
      maxValue: 85,
    },
    ...(sensorMode === "dht11" || sensorMode === "dht22"
      ? [
          {
            channelKey: "humidity",
            name: "Humidity",
            dataType: "float" as const,
            direction: "telemetry" as const,
            unit: "%",
            minValue: 0,
            maxValue: 100,
          },
        ]
      : []),
    {
      channelKey: "rssi_dbm",
      name: "Wi-Fi Signal",
      dataType: "integer",
      direction: "telemetry",
      unit: "dBm",
      minValue: -120,
      maxValue: 0,
    },
    {
      channelKey: "led",
      name: "Onboard LED",
      dataType: "boolean",
      direction: "command",
      unit: "",
      minValue: null,
      maxValue: null,
      defaultValue: "false",
    },
  ];

  let created = 0;
  for (const item of desired) {
    if (existingKeys.has(item.channelKey)) continue;
    const res = await createDatastreamForDevice(supabase, userId, projectId, deviceId, item);
    if (res.success) {
      created += 1;
    }
  }

  const { data: finalRows } = await supabase
    .from("datastreams")
    .select("*")
    .eq("device_id", deviceId)
    .order("channel_key", { ascending: true });

  return {
    success: true,
    data: {
      created,
      datastreams: finalRows ?? [],
    },
  };
}

export async function createSuggestedOnboardingDashboard(
  supabase: SupabaseClient<Database>,
  projectId: string,
  userId: string,
  deviceId: string,
  dashboardName: string
): Promise<ServiceResult<{ dashboard: DashboardRow; widgets: WidgetRow[] }>> {
  const proj = await getProjectByIdForUser(supabase, projectId);
  if (!proj.success) return proj;

  const dev = await getDeviceByIdForProject(supabase, projectId, deviceId);
  if (!dev.success) return dev;

  const { data: dsRows } = await supabase
    .from("datastreams")
    .select("*")
    .eq("device_id", deviceId);

  const byKey = new Map<string, DatastreamRow>();
  for (const row of dsRows ?? []) {
    byKey.set(row.channel_key, row);
  }

  const dashRes = await createDashboardForProject(supabase, userId, projectId, {
    name: `${dashboardName} (${dev.data.name})`.slice(0, 80),
    description: `Quickstart dashboard for ${dev.data.name}`,
  });
  if (!dashRes.success) return dashRes;

  const widgetsPayload: {
    widget_type: WidgetRow["widget_type"];
    title: string;
    bindings: { device_id: string; datastream_id: string | null };
    config: Record<string, Json>;
    layout: { w: number; h: number };
  }[] = [
    {
      widget_type: "status",
      title: `${dev.data.name} Status`,
      bindings: { device_id: deviceId, datastream_id: null },
      config: {},
      layout: { w: 1, h: 1 },
    },
  ];

  const tempDs = byKey.get("temperature");
  if (tempDs) {
    widgetsPayload.push({
      widget_type: "value",
      title: "Temperature",
      bindings: { device_id: deviceId, datastream_id: tempDs.id },
      config: { unit: tempDs.unit || "°C" },
      layout: { w: 1, h: 1 },
    });
    widgetsPayload.push({
      widget_type: "line_chart",
      title: "Temperature History",
      bindings: { device_id: deviceId, datastream_id: tempDs.id },
      config: { range: "24h", unit: tempDs.unit || "°C" },
      layout: { w: 2, h: 1 },
    });
  }

  const humDs = byKey.get("humidity");
  if (humDs) {
    widgetsPayload.push({
      widget_type: "gauge",
      title: "Humidity",
      bindings: { device_id: deviceId, datastream_id: humDs.id },
      config: { min: 0, max: 100, unit: "%" },
      layout: { w: 1, h: 1 },
    });
  }

  const rssiDs = byKey.get("rssi_dbm");
  if (rssiDs) {
    widgetsPayload.push({
      widget_type: "value",
      title: "Wi-Fi Signal",
      bindings: { device_id: deviceId, datastream_id: rssiDs.id },
      config: { unit: "dBm" },
      layout: { w: 1, h: 1 },
    });
  }

  const ledDs = byKey.get("led");
  if (ledDs) {
    widgetsPayload.push({
      widget_type: "switch",
      title: "Onboard LED",
      bindings: { device_id: deviceId, datastream_id: ledDs.id },
      config: {},
      layout: { w: 1, h: 1 },
    });
  }

  const saveRes = await saveWidgetsForDashboard(
    supabase,
    projectId,
    dashRes.data.id,
    widgetsPayload
  );
  if (!saveRes.success) return saveRes;

  return {
    success: true,
    data: {
      dashboard: dashRes.data,
      widgets: saveRes.data,
    },
  };
}
