import { NextResponse } from "next/server";
import { z } from "zod";
import {
  HARDWARE_COMPONENT_CATALOG,
  deriveDatastreamsFromMappings,
  generateHardwareSketchFiles,
  validateHardwareMappings,
  type HardwareMappingInput,
} from "@/lib/hardware-builder";
import { getProjectByIdForUser } from "@/lib/projects-service";
import { getBrokerPublicConfigFromEnv } from "@/lib/provisioning-adapter";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { DatastreamRow, DeviceHardwareMappingRow, DeviceRow, Json } from "@/types/database";

const uuidCheck = z.string().uuid();

const mappingItemSchema = z.object({
  id: z.string().uuid().optional(),
  componentType: z.enum([
    "relay",
    "led",
    "pwm_dimmer",
    "rgb_led",
    "dht11",
    "dht22",
    "ultrasonic",
    "button_input",
    "analog_sensor",
  ]),
  displayName: z.string().trim().min(1).max(64),
  channelKey: z
    .string()
    .trim()
    .regex(/^[a-z][a-z0-9_]{0,39}$/),
  gpioPin: z.number().int().min(0).max(39).nullable().optional().default(null),
  pins: z.array(z.number().int().min(0).max(39)).min(1).max(3),
  direction: z.enum(["telemetry", "command", "reported_state"]),
  dataType: z.enum(["integer", "float", "boolean", "string"]),
  activeLow: z.boolean().default(false),
  initialState: z.enum(["off", "on", "restore_safe"]).default("off"),
  failsafeMode: z.enum(["safe_off", "hold_last", "low"]).default("safe_off"),
});

const syncHardwareSchema = z.object({
  deviceId: z.string().uuid(),
  mappings: z.array(mappingItemSchema).min(1).max(16),
  syncDatastreams: z.boolean().default(true),
  createDashboard: z.boolean().default(false),
  dashboardName: z.string().trim().min(2).max(80).optional(),
  saveSketch: z.boolean().default(true),
  sketchName: z.string().trim().min(2).max(80).optional(),
});

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!uuidCheck.safeParse(id).success) {
    return NextResponse.json(
      { success: false, error: { code: "INVALID_ID", message: "Invalid project ID." } },
      { status: 400 }
    );
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { success: false, error: { code: "UNCONFIGURED", message: "Auth unavailable." } },
      { status: 503 }
    );
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Sign in required." } },
      { status: 401 }
    );
  }

  const url = new URL(req.url);
  const deviceId = url.searchParams.get("deviceId");

  let q = supabase
    .from("device_hardware_mappings")
    .select("*")
    .eq("project_id", id)
    .order("created_at", { ascending: true });

  if (deviceId && uuidCheck.safeParse(deviceId).success) {
    q = q.eq("device_id", deviceId);
  }

  const { data, error } = await q;
  if (error) {
    return NextResponse.json(
      { success: false, error: { code: "QUERY_FAILED", message: error.message } },
      { status: 500 }
    );
  }

  return NextResponse.json({ success: true, data: (data ?? []) as DeviceHardwareMappingRow[] });
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!uuidCheck.safeParse(id).success) {
    return NextResponse.json(
      { success: false, error: { code: "INVALID_ID", message: "Invalid project ID." } },
      { status: 400 }
    );
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { success: false, error: { code: "UNCONFIGURED", message: "Auth unavailable." } },
      { status: 503 }
    );
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Sign in required." } },
      { status: 401 }
    );
  }

  const projRes = await getProjectByIdForUser(supabase, id);
  if (!projRes.success) {
    return NextResponse.json(
      { success: false, error: { code: "NOT_FOUND", message: "Project not found." } },
      { status: 404 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { success: false, error: { code: "INVALID_JSON", message: "Invalid JSON payload." } },
      { status: 400 }
    );
  }

  const parsed = syncHardwareSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: parsed.error.issues[0]?.message ?? "Invalid hardware mapping configuration.",
        },
      },
      { status: 400 }
    );
  }

  const inputMappings: HardwareMappingInput[] = parsed.data.mappings.map((m) => ({
    ...m,
    gpioPin: m.pins[0] ?? m.gpioPin ?? null,
  }));

  const validation = validateHardwareMappings(inputMappings);
  if (!validation.ok) {
    return NextResponse.json(
      { success: false, error: { code: "PIN_CONFLICT", message: validation.message } },
      { status: 400 }
    );
  }

  const { data: devData, error: devErr } = await supabase
    .from("devices")
    .select("*")
    .eq("id", parsed.data.deviceId)
    .eq("project_id", id)
    .single();

  if (devErr || !devData) {
    return NextResponse.json(
      { success: false, error: { code: "DEVICE_NOT_FOUND", message: "Device not found in project." } },
      { status: 404 }
    );
  }
  const device = devData as DeviceRow;

  const datastreamByKey = new Map<string, DatastreamRow>();
  if (parsed.data.syncDatastreams) {
    const derived = deriveDatastreamsFromMappings(inputMappings);
    const { data: existingStreams } = await supabase
      .from("datastreams")
      .select("*")
      .eq("device_id", device.id);

    for (const s of (existingStreams ?? []) as DatastreamRow[]) {
      datastreamByKey.set(s.channel_key, s);
    }

    for (const spec of derived) {
      const existing = datastreamByKey.get(spec.channelKey);
      if (!existing) {
        const { data: inserted, error: insErr } = await supabase
          .from("datastreams")
          .insert({
            device_id: device.id,
            channel_key: spec.channelKey,
            name: spec.name,
            data_type: spec.dataType,
            direction: spec.direction,
            unit: spec.unit,
            min_value: spec.minValue,
            max_value: spec.maxValue,
            default_value: spec.defaultValue,
            enabled: true,
          })
          .select("*")
          .single();
        if (insErr) {
          return NextResponse.json(
            { success: false, error: { code: "DATASTREAM_SYNC_ERROR", message: insErr.message } },
            { status: 400 }
          );
        }
        datastreamByKey.set(spec.channelKey, inserted as DatastreamRow);
      } else if (existing.name !== spec.name || !existing.enabled) {
        const { data: updated } = await supabase
          .from("datastreams")
          .update({ name: spec.name, enabled: true })
          .eq("id", existing.id)
          .select("*")
          .single();
        if (updated) {
          datastreamByKey.set(spec.channelKey, updated as DatastreamRow);
        }
      }
    }
  }

  // Replace device hardware mappings cleanly
  await supabase.from("device_hardware_mappings").delete().eq("device_id", device.id);

  const insertRows = inputMappings.map((m) => ({
    project_id: id,
    device_id: device.id,
    datastream_id: datastreamByKey.get(m.channelKey)?.id ?? null,
    component_type: m.componentType,
    display_name: m.displayName,
    channel_key: m.channelKey,
    gpio_pin: m.pins[0] ?? m.gpioPin ?? null,
    pins: m.pins,
    direction: m.direction,
    data_type: m.dataType,
    active_low: m.activeLow,
    initial_state: m.initialState,
    failsafe_mode: m.failsafeMode,
  }));

  const { data: savedMappings, error: mapErr } = await supabase
    .from("device_hardware_mappings")
    .insert(insertRows)
    .select("*");

  if (mapErr) {
    return NextResponse.json(
      { success: false, error: { code: "MAPPING_SAVE_ERROR", message: mapErr.message } },
      { status: 400 }
    );
  }

  // Generate credential-free USB-NVS Arduino firmware
  const broker = getBrokerPublicConfigFromEnv();
  const generatedFiles = generateHardwareSketchFiles({
    deviceName: device.name,
    brokerHost: broker.host,
    brokerPort: broker.port,
    deviceId: device.id,
    mqttUsername: device.mqtt_username,
    mappings: inputMappings,
    provisioningMode: "usb_nvs",
  });

  let savedSketchId: string | null = null;
  if (parsed.data.saveSketch) {
    const { data: sketchRow } = await supabase
      .from("firmware_sketches")
      .insert({
        project_id: id,
        device_id: device.id,
        name: parsed.data.sketchName || `${device.name} Hardware`,
        board_fqbn: "esp32:esp32:esp32",
        files: generatedFiles,
        created_by: user.id,
      })
      .select("id")
      .single();
    savedSketchId = sketchRow?.id ?? null;
  }

  let createdDashboardId: string | null = null;
  if (parsed.data.createDashboard) {
    const { data: dashRow, error: dashErr } = await supabase
      .from("dashboards")
      .insert({
        project_id: id,
        name: parsed.data.dashboardName || `${device.name} Control`,
        description: "Auto-generated from Hardware Builder GPIO configuration.",
        created_by: user.id,
      })
      .select("id")
      .single();

    if (!dashErr && dashRow) {
      createdDashboardId = dashRow.id;
      const widgetsPayload: Json[] = [
        {
          widget_type: "status",
          title: "Connection Status",
          bindings: { device_id: device.id, datastream_id: null },
          config: { icon: "cpu" },
          layout: { w: 1, h: 1 },
        },
      ];

      for (const m of inputMappings) {
        const ds = datastreamByKey.get(m.channelKey);
        if (!ds) continue;
        const catalog = HARDWARE_COMPONENT_CATALOG[m.componentType];
        widgetsPayload.push({
          widget_type: catalog.defaultWidgetType,
          title: m.displayName,
          bindings: { device_id: device.id, datastream_id: ds.id },
          config: { icon: catalog.defaultIcon },
          layout: {
            w: catalog.defaultWidgetType === "rgb_control" ? 2 : 1,
            h: 1,
          },
        });
      }

      const rssiDs = datastreamByKey.get("rssi_dbm");
      if (rssiDs) {
        widgetsPayload.push({
          widget_type: "value",
          title: "Wi-Fi Signal",
          bindings: { device_id: device.id, datastream_id: rssiDs.id },
          config: { icon: "activity" },
          layout: { w: 1, h: 1 },
        });
      }

      await supabase.rpc("save_dashboard_widgets", {
        p_dashboard_id: dashRow.id,
        p_widgets: widgetsPayload,
      });
    }
  }

  return NextResponse.json(
    {
      success: true,
      data: {
        mappings: (savedMappings ?? []) as DeviceHardwareMappingRow[],
        datastreams: Array.from(datastreamByKey.values()),
        generatedFiles,
        savedSketchId,
        createdDashboardId,
        firmwareNeedsRebuild: true,
      },
    },
    { status: 200 }
  );
}
