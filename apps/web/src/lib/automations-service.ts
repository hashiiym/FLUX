import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  AlertEventRow,
  AutomationExecutionRow,
  AutomationRuleRow,
  CommandRow,
  Database,
  DatastreamRow,
  DeviceRow,
  DeviceScheduleRow,
  Json,
} from "@/types/database";
import { issueDeviceCommand, type IssuedCommandResult } from "@/lib/commands-service";
import {
  computeProjectInsights,
  createAutomationRuleSchema,
  createDeviceScheduleSchema,
  toggleAutomationSchema,
  type ProjectOperationalInsights,
} from "@/lib/phase06-validation";
import { getProjectByIdForUser, type ServiceResult } from "@/lib/projects-service";
import { uuidSchema } from "@/lib/validation";

const GLOBAL_SCOPE_ID = "00000000-0000-0000-0000-000000000000";

export interface ProjectAutomationsBundle {
  projectId: string;
  rules: AutomationRuleRow[];
  alerts: AlertEventRow[];
  executions: AutomationExecutionRow[];
  schedules: DeviceScheduleRow[];
  devices: Pick<
    DeviceRow,
    | "id"
    | "name"
    | "hardware_type"
    | "mqtt_username"
    | "provisioning_status"
    | "is_archived"
    | "last_status"
    | "last_seen_at"
    | "heartbeat_timeout_seconds"
  >[];
  datastreams: Pick<
    DatastreamRow,
    "id" | "device_id" | "channel_key" | "name" | "data_type" | "direction" | "unit" | "enabled"
  >[];
  insights: ProjectOperationalInsights;
}

export async function loadProjectAutomations(
  supabase: SupabaseClient<Database>,
  projectId: string
): Promise<ServiceResult<ProjectAutomationsBundle>> {
  const pidCheck = uuidSchema.safeParse(projectId);
  if (!pidCheck.success) {
    return {
      success: false,
      status: 400,
      error: { code: "VALIDATION_ERROR", message: "Invalid project ID." },
    };
  }

  const projectRes = await getProjectByIdForUser(supabase, pidCheck.data);
  if (!projectRes.success) return projectRes;

  const todayUtc = new Date().toISOString().slice(0, 10);

  const [rulesRes, alertsRes, execRes, schedRes, devRes, dsRes, cmdRes, usageRes] = await Promise.all([
    supabase
      .from("automation_rules")
      .select("*")
      .eq("project_id", pidCheck.data)
      .order("created_at", { ascending: false }),
    supabase
      .from("alert_events")
      .select("*")
      .eq("project_id", pidCheck.data)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(60),
    supabase
      .from("automation_executions")
      .select("*")
      .eq("project_id", pidCheck.data)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(30),
    supabase
      .from("device_schedules")
      .select("*")
      .eq("project_id", pidCheck.data)
      .order("created_at", { ascending: false }),
    supabase
      .from("devices")
      .select(
        "id,name,hardware_type,mqtt_username,provisioning_status,is_archived,last_status,last_seen_at,heartbeat_timeout_seconds"
      )
      .eq("project_id", pidCheck.data)
      .order("name", { ascending: true }),
    supabase
      .from("datastreams")
      .select("id,device_id,channel_key,name,data_type,direction,unit,enabled")
      .order("channel_key", { ascending: true }),
    supabase
      .from("commands")
      .select("status")
      .eq("project_id", pidCheck.data)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("usage_daily")
      .select("telemetry_batches,status_events,command_events,ack_events")
      .eq("usage_date", todayUtc)
      .eq("scope_type", "global")
      .eq("scope_id", GLOBAL_SCOPE_ID)
      .maybeSingle(),
  ]);

  if (rulesRes.error || alertsRes.error || schedRes.error || devRes.error || dsRes.error || cmdRes.error) {
    return {
      success: false,
      status: 500,
      error: { code: "INTERNAL_ERROR", message: "Unable to load project automations and insights." },
    };
  }

  const devices = devRes.data ?? [];
  const deviceIds = new Set(devices.map((d) => d.id));
  const datastreams = (dsRes.data ?? []).filter((d) => deviceIds.has(d.device_id));
  const rules = rulesRes.data ?? [];
  const alerts = alertsRes.data ?? [];
  const executions = (execRes.data ?? []) as AutomationExecutionRow[];
  const schedules = schedRes.data ?? [];

  const insights = computeProjectInsights({
    usageDaily: usageRes.data ?? null,
    ruleCount: rules.length,
    scheduleCount: schedules.length,
    alerts,
    devices,
    recentCommands: (cmdRes.data ?? []) as Pick<CommandRow, "status">[],
  });

  return {
    success: true,
    data: {
      projectId: pidCheck.data,
      rules,
      alerts,
      executions,
      schedules,
      devices,
      datastreams,
      insights,
    },
  };
}

export async function createAutomationRuleForProject(
  supabase: SupabaseClient<Database>,
  projectId: string,
  userId: string,
  rawBody: unknown
): Promise<ServiceResult<AutomationRuleRow>> {
  const pidCheck = uuidSchema.safeParse(projectId);
  if (!pidCheck.success) {
    return {
      success: false,
      status: 400,
      error: { code: "VALIDATION_ERROR", message: "Invalid project ID." },
    };
  }

  const parsed = createAutomationRuleSchema.safeParse(rawBody);
  if (!parsed.success) {
    return {
      success: false,
      status: 400,
      error: {
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "Invalid automation rule payload.",
      },
    };
  }

  const proj = await getProjectByIdForUser(supabase, pidCheck.data);
  if (!proj.success) return proj;

  const isThreshold = parsed.data.ruleType === "telemetry_threshold";
  const isCmdAction = parsed.data.actionType === "device_command";
  const { data, error } = await supabase
    .from("automation_rules")
    .insert({
      project_id: pidCheck.data,
      device_id: parsed.data.deviceId,
      name: parsed.data.name,
      rule_type: parsed.data.ruleType,
      channel_key: isThreshold ? parsed.data.channelKey ?? null : null,
      operator: isThreshold ? parsed.data.operator ?? null : null,
      threshold_value: isThreshold ? parsed.data.thresholdValue ?? null : null,
      hysteresis: isThreshold ? parsed.data.hysteresis : 0,
      action_type: parsed.data.actionType,
      action_device_id: isCmdAction ? parsed.data.actionDeviceId ?? null : null,
      action_datastream_id: isCmdAction ? parsed.data.actionDatastreamId ?? null : null,
      action_value: isCmdAction ? (parsed.data.actionValue as Json) : null,
      severity: parsed.data.severity,
      cooldown_seconds: parsed.data.cooldownSeconds,
      created_by: userId,
    })
    .select("*")
    .single();

  if (error) {
    const status = error.code === "42501" ? 403 : 400;
    return {
      success: false,
      status,
      error: {
        code: status === 403 ? "FORBIDDEN" : "VALIDATION_ERROR",
        message: error.message || "Unable to create automation rule.",
      },
    };
  }

  return { success: true, data };
}

export async function createDeviceScheduleForProject(
  supabase: SupabaseClient<Database>,
  projectId: string,
  userId: string,
  rawBody: unknown
): Promise<ServiceResult<DeviceScheduleRow>> {
  const pidCheck = uuidSchema.safeParse(projectId);
  if (!pidCheck.success) {
    return {
      success: false,
      status: 400,
      error: { code: "VALIDATION_ERROR", message: "Invalid project ID." },
    };
  }

  const parsed = createDeviceScheduleSchema.safeParse(rawBody);
  if (!parsed.success) {
    return {
      success: false,
      status: 400,
      error: {
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "Invalid schedule payload.",
      },
    };
  }

  const proj = await getProjectByIdForUser(supabase, pidCheck.data);
  if (!proj.success) return proj;

  const { data: ds, error: dsErr } = await supabase
    .from("datastreams")
    .select("id,device_id,channel_key,direction,enabled")
    .eq("id", parsed.data.datastreamId)
    .eq("device_id", parsed.data.deviceId)
    .maybeSingle();

  if (dsErr || !ds || ds.direction !== "command" || !ds.enabled) {
    return {
      success: false,
      status: 400,
      error: {
        code: "VALIDATION_ERROR",
        message: "Schedule requires an enabled command datastream on the selected device.",
      },
    };
  }

  const nextRunIso = new Date(Date.now() + parsed.data.intervalMinutes * 60 * 1000).toISOString();

  const { data, error } = await supabase
    .from("device_schedules")
    .insert({
      project_id: pidCheck.data,
      device_id: parsed.data.deviceId,
      datastream_id: parsed.data.datastreamId,
      name: parsed.data.name,
      channel_key: ds.channel_key,
      target_value: parsed.data.targetValue as Json,
      interval_minutes: parsed.data.intervalMinutes,
      timezone: parsed.data.timezone,
      safety_acknowledged: true,
      next_run_at: nextRunIso,
      created_by: userId,
    })
    .select("*")
    .single();

  if (error) {
    const status = error.code === "42501" ? 403 : 400;
    return {
      success: false,
      status,
      error: {
        code: status === 403 ? "FORBIDDEN" : "VALIDATION_ERROR",
        message: error.message || "Unable to create device schedule.",
      },
    };
  }

  return { success: true, data };
}

export async function toggleRuleOrSchedule(
  supabase: SupabaseClient<Database>,
  projectId: string,
  itemId: string,
  kind: "rule" | "schedule",
  rawBody: unknown
): Promise<ServiceResult<{ id: string; is_enabled: boolean }>> {
  const pidCheck = uuidSchema.safeParse(projectId);
  const iidCheck = uuidSchema.safeParse(itemId);
  if (!pidCheck.success || !iidCheck.success) {
    return {
      success: false,
      status: 400,
      error: { code: "VALIDATION_ERROR", message: "Invalid resource identifier." },
    };
  }

  const parsed = toggleAutomationSchema.safeParse(rawBody);
  if (!parsed.success) {
    return {
      success: false,
      status: 400,
      error: { code: "VALIDATION_ERROR", message: "isEnabled boolean is required." },
    };
  }

  const table = kind === "rule" ? "automation_rules" : "device_schedules";
  const { data, error } = await supabase
    .from(table)
    .update({ is_enabled: parsed.data.isEnabled })
    .eq("project_id", pidCheck.data)
    .eq("id", iidCheck.data)
    .select("id,is_enabled")
    .maybeSingle();

  if (error) {
    return {
      success: false,
      status: 403,
      error: { code: "FORBIDDEN", message: "Only project owners may modify automations." },
    };
  }
  if (!data) {
    return {
      success: false,
      status: 404,
      error: { code: "NOT_FOUND", message: "Automation item not found." },
    };
  }

  return { success: true, data };
}

export async function deleteRuleOrSchedule(
  supabase: SupabaseClient<Database>,
  projectId: string,
  itemId: string,
  kind: "rule" | "schedule"
): Promise<ServiceResult<{ deleted: true }>> {
  const pidCheck = uuidSchema.safeParse(projectId);
  const iidCheck = uuidSchema.safeParse(itemId);
  if (!pidCheck.success || !iidCheck.success) {
    return {
      success: false,
      status: 400,
      error: { code: "VALIDATION_ERROR", message: "Invalid resource identifier." },
    };
  }

  const table = kind === "rule" ? "automation_rules" : "device_schedules";
  const { error, count } = await supabase
    .from(table)
    .delete({ count: "exact" })
    .eq("project_id", pidCheck.data)
    .eq("id", iidCheck.data);

  if (error) {
    return {
      success: false,
      status: 403,
      error: { code: "FORBIDDEN", message: "Only project owners may delete automations." },
    };
  }
  if (!count) {
    return {
      success: false,
      status: 404,
      error: { code: "NOT_FOUND", message: "Automation item not found." },
    };
  }

  return { success: true, data: { deleted: true } };
}

export async function acknowledgeProjectAlert(
  supabase: SupabaseClient<Database>,
  projectId: string,
  alertIdRaw: string
): Promise<ServiceResult<{ alertId: number; acknowledgedAt: string | null }>> {
  const pidCheck = uuidSchema.safeParse(projectId);
  const alertId = Number(alertIdRaw);
  if (!pidCheck.success || !Number.isInteger(alertId) || alertId <= 0) {
    return {
      success: false,
      status: 400,
      error: { code: "VALIDATION_ERROR", message: "Invalid project or alert identifier." },
    };
  }

  const { data: alertRow } = await supabase
    .from("alert_events")
    .select("id,project_id")
    .eq("id", alertId)
    .eq("project_id", pidCheck.data)
    .maybeSingle();

  if (!alertRow) {
    return {
      success: false,
      status: 404,
      error: { code: "NOT_FOUND", message: "Alert not found in this project." },
    };
  }

  const { data: rpcRaw, error: rpcErr } = await supabase.rpc("acknowledge_alert_event", {
    p_alert_id: alertId,
  });

  if (rpcErr || !rpcRaw || typeof rpcRaw !== "object" || Array.isArray(rpcRaw)) {
    return {
      success: false,
      status: 500,
      error: { code: "INTERNAL_ERROR", message: "Unable to acknowledge alert." },
    };
  }

  const res = rpcRaw as { ok?: boolean; status?: number; message?: string; acknowledged_at?: string };
  if (!res.ok) {
    return {
      success: false,
      status: res.status || 400,
      error: { code: "FORBIDDEN", message: res.message || "Unable to acknowledge alert." },
    };
  }

  return {
    success: true,
    data: {
      alertId,
      acknowledgedAt: res.acknowledged_at ?? null,
    },
  };
}

export async function runDeviceScheduleNow(
  supabase: SupabaseClient<Database>,
  projectId: string,
  scheduleId: string
): Promise<ServiceResult<{ schedule: DeviceScheduleRow; command: IssuedCommandResult }>> {
  const pidCheck = uuidSchema.safeParse(projectId);
  const sidCheck = uuidSchema.safeParse(scheduleId);
  if (!pidCheck.success || !sidCheck.success) {
    return {
      success: false,
      status: 400,
      error: { code: "VALIDATION_ERROR", message: "Invalid project or schedule ID." },
    };
  }

  const proj = await getProjectByIdForUser(supabase, pidCheck.data);
  if (!proj.success) return proj;

  const { data: schedule, error: schedErr } = await supabase
    .from("device_schedules")
    .select("*")
    .eq("project_id", pidCheck.data)
    .eq("id", sidCheck.data)
    .maybeSingle();

  if (schedErr || !schedule) {
    return {
      success: false,
      status: 404,
      error: { code: "NOT_FOUND", message: "Schedule not found." },
    };
  }

  if (!schedule.safety_acknowledged) {
    return {
      success: false,
      status: 400,
      error: {
        code: "VALIDATION_ERROR",
        message: "Schedule lacks local failsafe safety acknowledgement.",
      },
    };
  }

  if (!schedule.is_enabled) {
    return {
      success: false,
      status: 409,
      error: { code: "CONFLICT", message: "Enable this schedule before running it." },
    };
  }

  const cmdRes = await issueDeviceCommand(supabase, schedule.device_id, {
    channelKey: schedule.channel_key,
    value: schedule.target_value,
    ttlSeconds: 30,
  });

  const now = new Date();
  const nextRunIso = new Date(now.getTime() + schedule.interval_minutes * 60 * 1000).toISOString();

  if (!cmdRes.success) {
    await supabase
      .from("device_schedules")
      .update({
        last_run_at: now.toISOString(),
        last_execution_mode: "manual",
        last_run_status: `error:${cmdRes.error.code}`,
      })
      .eq("id", schedule.id);
    return cmdRes;
  }

  const { data: updatedSched } = await supabase
    .from("device_schedules")
    .update({
      last_run_at: now.toISOString(),
      next_run_at: nextRunIso,
      last_command_id: cmdRes.data.command.id,
      last_execution_mode: "manual",
      last_run_status: cmdRes.data.command.status,
    })
    .eq("id", schedule.id)
    .select("*")
    .single();

  return {
    success: true,
    data: {
      schedule: updatedSched ?? schedule,
      command: cmdRes.data,
    },
  };
}
