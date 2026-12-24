import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, DeviceRow, EventRow, Json } from "@/types/database";
import {
  EVENT_RETENTION_DAYS,
  eventsQuerySchema,
  redactSensitiveJson,
} from "@/lib/phase05-validation";
import { getProjectByIdForUser, type ServiceResult } from "@/lib/projects-service";
import { uuidSchema } from "@/lib/validation";

export type ConsoleDeviceSummary = Pick<
  DeviceRow,
  | "id"
  | "name"
  | "hardware_type"
  | "mqtt_username"
  | "provisioning_status"
  | "is_archived"
  | "telemetry_interval_seconds"
  | "last_status"
  | "last_seen_at"
>;

export interface ProjectEventsResult {
  projectId: string;
  events: EventRow[];
  devices: ConsoleDeviceSummary[];
  retentionDays: number;
}

export function sanitizeEventRow(row: EventRow): EventRow {
  const safePayload = redactSensitiveJson(row.payload);
  return {
    ...row,
    payload:
      safePayload && typeof safePayload === "object" && !Array.isArray(safePayload)
        ? (safePayload as Record<string, Json>)
        : {},
  };
}

export async function listProjectEvents(
  supabase: SupabaseClient<Database>,
  projectId: string,
  rawQuery: Record<string, unknown> = {}
): Promise<ServiceResult<ProjectEventsResult>> {
  const pidCheck = uuidSchema.safeParse(projectId);
  if (!pidCheck.success) {
    return {
      success: false,
      status: 400,
      error: { code: "VALIDATION_ERROR", message: "Invalid project ID." },
    };
  }

  const parsed = eventsQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    return {
      success: false,
      status: 400,
      error: {
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "Invalid console filter parameters.",
      },
    };
  }

  const projectRes = await getProjectByIdForUser(supabase, pidCheck.data);
  if (!projectRes.success) return projectRes;

  const { data: devRows, error: devErr } = await supabase
    .from("devices")
    .select(
      "id,name,hardware_type,mqtt_username,provisioning_status,is_archived,telemetry_interval_seconds,last_status,last_seen_at"
    )
    .eq("project_id", pidCheck.data)
    .order("name", { ascending: true });

  if (devErr) {
    return {
      success: false,
      status: 500,
      error: { code: "INTERNAL_ERROR", message: "Unable to load project devices." },
    };
  }

  let query = supabase
    .from("events")
    .select("*")
    .eq("project_id", pidCheck.data)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(parsed.data.limit);

  if (parsed.data.deviceId) {
    query = query.eq("device_id", parsed.data.deviceId);
  }
  if (parsed.data.type !== "all") {
    query = query.eq("event_type", parsed.data.type);
  }
  if (parsed.data.severity !== "all") {
    query = query.eq("severity", parsed.data.severity);
  }

  const { data: eventRows, error: evtErr } = await query;

  if (evtErr) {
    return {
      success: false,
      status: 500,
      error: { code: "INTERNAL_ERROR", message: "Unable to load developer events." },
    };
  }

  return {
    success: true,
    data: {
      projectId: pidCheck.data,
      events: (eventRows ?? []).map(sanitizeEventRow),
      devices: (devRows ?? []) as ConsoleDeviceSummary[],
      retentionDays: EVENT_RETENTION_DAYS,
    },
  };
}
