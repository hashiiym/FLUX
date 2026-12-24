import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, DatastreamRow, Json, WidgetRow } from "@/types/database";
import { getDashboardByIdForProject } from "@/lib/dashboards-service";
import type { ServiceResult } from "@/lib/projects-service";
import {
  saveDashboardWidgetsSchema,
  validateWidgetCompatibility,
} from "@/lib/phase04-validation";

export async function listWidgetsForDashboard(
  supabase: SupabaseClient<Database>,
  projectId: string,
  dashboardId: string
): Promise<ServiceResult<WidgetRow[]>> {
  const dashRes = await getDashboardByIdForProject(supabase, projectId, dashboardId);
  if (!dashRes.success) return dashRes;

  const { data, error } = await supabase
    .from("widgets")
    .select("*")
    .eq("dashboard_id", dashRes.data.id)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });

  if (error) {
    return {
      success: false,
      status: 500,
      error: { code: "INTERNAL_ERROR", message: "Unable to load dashboard widgets." },
    };
  }

  return { success: true, data: data ?? [] };
}

export async function saveWidgetsForDashboard(
  supabase: SupabaseClient<Database>,
  projectId: string,
  dashboardId: string,
  input: unknown
): Promise<ServiceResult<WidgetRow[]>> {
  const dashRes = await getDashboardByIdForProject(supabase, projectId, dashboardId);
  if (!dashRes.success) return dashRes;

  const parsed = saveDashboardWidgetsSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      status: 400,
      error: {
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "Invalid widget layout configuration.",
      },
    };
  }

  // Load project devices and datastreams to validate same-project bindings cleanly before RPC
  const { data: projectDevices, error: devErr } = await supabase
    .from("devices")
    .select("id")
    .eq("project_id", projectId);

  if (devErr) {
    return {
      success: false,
      status: 500,
      error: { code: "INTERNAL_ERROR", message: "Unable to verify project devices." },
    };
  }

  const deviceIdSet = new Set((projectDevices ?? []).map((d) => d.id));
  const deviceIds = Array.from(deviceIdSet);

  const datastreamMap = new Map<string, DatastreamRow>();
  if (deviceIds.length > 0) {
    const { data: dsRows, error: dsErr } = await supabase
      .from("datastreams")
      .select("*")
      .in("device_id", deviceIds);
    if (dsErr) {
      return {
        success: false,
        status: 500,
        error: { code: "INTERNAL_ERROR", message: "Unable to verify device datastreams." },
      };
    }
    for (const ds of dsRows ?? []) {
      datastreamMap.set(ds.id, ds);
    }
  }

  for (const w of parsed.data) {
    const devId = w.bindings.device_id;
    const dsId = w.bindings.datastream_id;

    if (devId && !deviceIdSet.has(devId)) {
      return {
        success: false,
        status: 403,
        error: {
          code: "FORBIDDEN",
          message: `Cross-project device binding denied for widget "${w.title}".`,
        },
      };
    }

    const ds = dsId ? datastreamMap.get(dsId) ?? null : null;
    if (dsId && (!ds || ds.device_id !== devId)) {
      return {
        success: false,
        status: 403,
        error: {
          code: "FORBIDDEN",
          message: `Cross-device or unknown datastream binding denied for widget "${w.title}".`,
        },
      };
    }

    const compat = validateWidgetCompatibility(
      w.widget_type,
      devId,
      ds,
      w.bindings.channels?.length ?? 0
    );
    if (!compat.ok) {
      return {
        success: false,
        status: 400,
        error: { code: "VALIDATION_ERROR", message: `${w.title}: ${compat.message}` },
      };
    }

    if (w.bindings.channels && w.bindings.channels.length > 0) {
      for (const ch of w.bindings.channels) {
        if (!deviceIdSet.has(ch.device_id)) {
          return {
            success: false,
            status: 403,
            error: {
              code: "FORBIDDEN",
              message: `Cross-project channel binding denied for widget "${w.title}".`,
            },
          };
        }
        const chDs = datastreamMap.get(ch.datastream_id);
        if (!chDs || chDs.device_id !== ch.device_id) {
          return {
            success: false,
            status: 403,
            error: {
              code: "FORBIDDEN",
              message: `Cross-device multi-channel binding denied for widget "${w.title}".`,
            },
          };
        }
      }
    }
  }

  const rpcPayload = parsed.data.map((w) => ({
    ...(w.id ? { id: w.id } : {}),
    widget_type: w.widget_type,
    title: w.title,
    bindings: w.bindings,
    config: w.config,
    layout: w.layout,
  }));

  const { data: savedRows, error: rpcErr } = await supabase.rpc("save_dashboard_widgets", {
    p_dashboard_id: dashRes.data.id,
    p_widgets: rpcPayload as unknown as Json,
  });

  if (rpcErr) {
    const msg = rpcErr.message ?? "";
    if (rpcErr.code === "42501" || msg.includes("Cross-")) {
      return {
        success: false,
        status: 403,
        error: { code: "FORBIDDEN", message: msg || "Cross-project binding or permission denied." },
      };
    }
    if (msg.includes("Beta limit reached")) {
      return {
        success: false,
        status: 409,
        error: { code: "CONFLICT", message: "Maximum 20 widgets allowed per dashboard." },
      };
    }
    return {
      success: false,
      status: 500,
      error: { code: "INTERNAL_ERROR", message: "Failed to save dashboard layout." },
    };
  }

  return { success: true, data: (savedRows ?? []) as WidgetRow[] };
}
