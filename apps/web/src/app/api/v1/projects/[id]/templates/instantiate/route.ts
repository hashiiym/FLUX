import { NextResponse } from "next/server";
import { z } from "zod";
import { createDashboardForProject } from "@/lib/dashboards-service";
import { createDatastreamForDevice } from "@/lib/datastreams-service";
import {
  STARTER_DEVICE_TEMPLATES,
  instantiateTemplateSchema,
  type TemplateDatastreamSpec,
  type TemplateWidgetSpec,
} from "@/lib/device-templates";
import { createDeviceForProject } from "@/lib/devices-service";
import { getProjectByIdForUser } from "@/lib/projects-service";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { saveWidgetsForDashboard } from "@/lib/widgets-service";
import type { DatastreamRow, HardwareType } from "@/types/database";

const uuidCheck = z.string().uuid();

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
    return NextResponse.json({ success: false, error: projRes.error }, { status: projRes.status });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { success: false, error: { code: "INVALID_JSON", message: "Invalid JSON body." } },
      { status: 400 }
    );
  }

  const parsed = instantiateTemplateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: parsed.error.issues[0]?.message ?? "Invalid template instantiation payload.",
        },
      },
      { status: 400 }
    );
  }

  let templateName = "";
  let defaultHardware: HardwareType = "esp32";
  let datastreamsSpec: TemplateDatastreamSpec[] = [];
  let widgetsSpec: TemplateWidgetSpec[] = [];

  if (parsed.data.source === "builtin") {
    const found = STARTER_DEVICE_TEMPLATES.find((t) => t.id === parsed.data.templateId);
    if (!found) {
      return NextResponse.json(
        { success: false, error: { code: "NOT_FOUND", message: "Starter template not found." } },
        { status: 404 }
      );
    }
    templateName = found.name;
    defaultHardware = found.hardwareType;
    datastreamsSpec = found.datastreams;
    widgetsSpec = found.widgets;
  } else {
    const { data: custom, error } = await supabase
      .from("device_templates")
      .select("*")
      .eq("id", parsed.data.templateId)
      .eq("project_id", id)
      .maybeSingle();

    if (error || !custom) {
      return NextResponse.json(
        { success: false, error: { code: "NOT_FOUND", message: "Custom project template not found." } },
        { status: 404 }
      );
    }
    templateName = custom.name;
    defaultHardware = custom.hardware_type;
    datastreamsSpec = Array.isArray(custom.datastreams_spec)
      ? (custom.datastreams_spec as unknown as TemplateDatastreamSpec[])
      : [];
    widgetsSpec = Array.isArray(custom.widgets_spec)
      ? (custom.widgets_spec as unknown as TemplateWidgetSpec[])
      : [];
  }

  // Resolve existing device OR register new isolated device
  let targetDeviceId = parsed.data.deviceId ?? "";
  let createdBundle = null;

  if (!targetDeviceId) {
    const reg = await createDeviceForProject(supabase, user.id, id, {
      name: parsed.data.newDeviceName || `${templateName.slice(0, 48)} Node`,
      hardwareType: parsed.data.hardwareType || defaultHardware,
      firmwareVersion: "0.1.0",
      telemetryIntervalSeconds: 15,
      heartbeatTimeoutSeconds: 180,
    });
    if (!reg.success) {
      return NextResponse.json({ success: false, error: reg.error }, { status: reg.status });
    }
    targetDeviceId = reg.data.device.id;
    createdBundle = reg.data;
  }

  const { data: existingStreams } = await supabase
    .from("datastreams")
    .select("*")
    .eq("device_id", targetDeviceId);

  const streamByKey = new Map<string, DatastreamRow>();
  for (const s of existingStreams ?? []) {
    streamByKey.set(s.channel_key, s);
  }

  for (const spec of datastreamsSpec) {
    if (streamByKey.has(spec.channelKey)) continue;
    const dsRes = await createDatastreamForDevice(supabase, user.id, id, targetDeviceId, {
      channelKey: spec.channelKey,
      name: spec.name,
      dataType: spec.dataType,
      direction: spec.direction,
      unit: spec.unit,
      minValue: spec.minValue,
      maxValue: spec.maxValue,
      defaultValue: null,
      enabled: true,
    });
    if (dsRes.success) {
      streamByKey.set(dsRes.data.channel_key, dsRes.data);
    }
  }

  let createdDashboardId: string | null = null;
  if (parsed.data.createDashboard && widgetsSpec.length > 0) {
    const dashRes = await createDashboardForProject(supabase, user.id, id, {
      name: parsed.data.dashboardName || `${templateName.slice(0, 52)} Monitor`,
      description: `Instantiated from ${templateName} template`,
    });
    if (dashRes.success) {
      createdDashboardId = dashRes.data.id;
      const widgetInputs = widgetsSpec.map((w) => {
        const primaryDs = w.channelKey ? streamByKey.get(w.channelKey) ?? null : null;
        const channels =
          w.extraChannelKeys && w.extraChannelKeys.length > 0
            ? w.extraChannelKeys
                .map((ck) => streamByKey.get(ck))
                .filter((ds): ds is DatastreamRow => Boolean(ds))
                .map((ds) => ({ device_id: targetDeviceId, datastream_id: ds.id }))
            : undefined;

        return {
          widget_type: w.widget_type,
          title: w.title,
          bindings: {
            device_id: targetDeviceId,
            datastream_id: primaryDs?.id ?? null,
            ...(channels ? { channels } : {}),
          },
          config: w.config ?? {},
          layout: w.layout ?? { w: 1, h: 1 },
        };
      });

      await saveWidgetsForDashboard(supabase, id, dashRes.data.id, widgetInputs);
    }
  }

  return NextResponse.json(
    {
      success: true,
      data: {
        deviceId: targetDeviceId,
        bundle: createdBundle,
        dashboardId: createdDashboardId,
        datastreamsCount: streamByKey.size,
      },
    },
    { status: 201 }
  );
}
