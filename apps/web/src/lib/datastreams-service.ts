import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, DatastreamRow, DeviceStateRow } from "@/types/database";
import { getDeviceByIdForProject } from "@/lib/devices-service";
import {
  BETA_MAX_DATASTREAMS_PER_DEVICE,
  createDatastreamSchema,
  updateDatastreamSchema,
} from "@/lib/iot-validation";
import { getProjectByIdForUser, type ServiceResult } from "@/lib/projects-service";
import { uuidSchema } from "@/lib/validation";

export interface DatastreamWithDevice extends DatastreamRow {
  device_name: string;
}

export async function listDatastreamsForDevice(
  supabase: SupabaseClient<Database>,
  projectId: string,
  deviceId: string
): Promise<ServiceResult<DatastreamRow[]>> {
  const deviceRes = await getDeviceByIdForProject(supabase, projectId, deviceId);
  if (!deviceRes.success) return deviceRes;

  const { data, error } = await supabase
    .from("datastreams")
    .select("*")
    .eq("device_id", deviceRes.data.id)
    .order("channel_key", { ascending: true });

  if (error) {
    return {
      success: false,
      status: 500,
      error: { code: "INTERNAL_ERROR", message: "Unable to load datastreams." },
    };
  }

  return { success: true, data: data ?? [] };
}

export async function listDatastreamsForProject(
  supabase: SupabaseClient<Database>,
  projectId: string
): Promise<ServiceResult<DatastreamWithDevice[]>> {
  const projectRes = await getProjectByIdForUser(supabase, projectId);
  if (!projectRes.success) return projectRes;

  const { data: devices, error: devErr } = await supabase
    .from("devices")
    .select("id, name")
    .eq("project_id", projectRes.data.id);

  if (devErr) {
    return {
      success: false,
      status: 500,
      error: { code: "INTERNAL_ERROR", message: "Unable to load project devices." },
    };
  }

  if (!devices || devices.length === 0) {
    return { success: true, data: [] };
  }

  const deviceMap = new Map(devices.map((d) => [d.id, d.name]));
  const deviceIds = devices.map((d) => d.id);

  const { data: streams, error: streamErr } = await supabase
    .from("datastreams")
    .select("*")
    .in("device_id", deviceIds)
    .order("channel_key", { ascending: true });

  if (streamErr) {
    return {
      success: false,
      status: 500,
      error: { code: "INTERNAL_ERROR", message: "Unable to load project datastreams." },
    };
  }

  const merged: DatastreamWithDevice[] = (streams ?? []).map((ds) => ({
    ...ds,
    device_name: deviceMap.get(ds.device_id) ?? "Unknown device",
  }));

  return { success: true, data: merged };
}

export async function createDatastreamForDevice(
  supabase: SupabaseClient<Database>,
  userId: string,
  projectId: string,
  deviceId: string,
  input: unknown
): Promise<ServiceResult<DatastreamRow>> {
  const projectRes = await getProjectByIdForUser(supabase, projectId);
  if (!projectRes.success) return projectRes;

  if (projectRes.data.owner_id !== userId) {
    return {
      success: false,
      status: 403,
      error: { code: "FORBIDDEN", message: "Only project owners can configure datastreams." },
    };
  }

  const deviceRes = await getDeviceByIdForProject(supabase, projectId, deviceId);
  if (!deviceRes.success) return deviceRes;

  const parsed = createDatastreamSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      status: 400,
      error: {
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "Invalid datastream definition.",
      },
    };
  }

  const { data, error } = await supabase
    .from("datastreams")
    .insert({
      device_id: deviceRes.data.id,
      channel_key: parsed.data.channelKey,
      name: parsed.data.name,
      data_type: parsed.data.dataType,
      direction: parsed.data.direction,
      unit: parsed.data.unit,
      min_value: parsed.data.minValue,
      max_value: parsed.data.maxValue,
      default_value: parsed.data.defaultValue,
      enabled: parsed.data.enabled,
    })
    .select("*")
    .single();

  if (error || !data) {
    const msg = error?.message || "";
    if (/maximum 16/i.test(msg)) {
      return {
        success: false,
        status: 409,
        error: {
          code: "CONFLICT",
          message: `Maximum ${BETA_MAX_DATASTREAMS_PER_DEVICE} datastreams per device reached.`,
        },
      };
    }
    if (error?.code === "23505" || /duplicate key/i.test(msg)) {
      return {
        success: false,
        status: 409,
        error: {
          code: "CONFLICT",
          message: `Channel key '${parsed.data.channelKey}' already exists on this device.`,
        },
      };
    }
    return {
      success: false,
      status: 500,
      error: { code: "INTERNAL_ERROR", message: "Could not create datastream." },
    };
  }

  return { success: true, data };
}

export async function updateDatastreamForDevice(
  supabase: SupabaseClient<Database>,
  userId: string,
  projectId: string,
  deviceId: string,
  datastreamId: string,
  input: unknown
): Promise<ServiceResult<DatastreamRow>> {
  const dsIdCheck = uuidSchema.safeParse(datastreamId);
  if (!dsIdCheck.success) {
    return {
      success: false,
      status: 400,
      error: { code: "VALIDATION_ERROR", message: "Invalid datastream ID." },
    };
  }

  const projectRes = await getProjectByIdForUser(supabase, projectId);
  if (!projectRes.success) return projectRes;

  if (projectRes.data.owner_id !== userId) {
    return {
      success: false,
      status: 403,
      error: { code: "FORBIDDEN", message: "Only project owners can update datastreams." },
    };
  }

  const deviceRes = await getDeviceByIdForProject(supabase, projectId, deviceId);
  if (!deviceRes.success) return deviceRes;

  const parsed = updateDatastreamSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      status: 400,
      error: {
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "Invalid datastream update.",
      },
    };
  }

  const { data: existing, error: fetchErr } = await supabase
    .from("datastreams")
    .select("*")
    .eq("id", dsIdCheck.data)
    .eq("device_id", deviceRes.data.id)
    .maybeSingle();

  if (fetchErr || !existing) {
    return {
      success: false,
      status: 404,
      error: { code: "NOT_FOUND", message: "Datastream not found." },
    };
  }

  const nextMin =
    parsed.data.minValue !== undefined ? parsed.data.minValue : existing.min_value;
  const nextMax =
    parsed.data.maxValue !== undefined ? parsed.data.maxValue : existing.max_value;
  const isNumeric = existing.data_type === "integer" || existing.data_type === "float";

  if (!isNumeric && (nextMin !== null || nextMax !== null)) {
    return {
      success: false,
      status: 400,
      error: {
        code: "VALIDATION_ERROR",
        message: "Numeric bounds apply only to integer and float datastreams.",
      },
    };
  }

  if (nextMin !== null && nextMax !== null && nextMin > nextMax) {
    return {
      success: false,
      status: 400,
      error: {
        code: "VALIDATION_ERROR",
        message: "Minimum value cannot exceed maximum value.",
      },
    };
  }

  const updatePayload: Database["public"]["Tables"]["datastreams"]["Update"] = {};
  if (parsed.data.name !== undefined) updatePayload.name = parsed.data.name;
  if (parsed.data.unit !== undefined) updatePayload.unit = parsed.data.unit;
  if (parsed.data.minValue !== undefined) updatePayload.min_value = parsed.data.minValue;
  if (parsed.data.maxValue !== undefined) updatePayload.max_value = parsed.data.maxValue;
  if (parsed.data.defaultValue !== undefined) {
    updatePayload.default_value = parsed.data.defaultValue;
  }
  if (parsed.data.direction !== undefined) updatePayload.direction = parsed.data.direction;
  if (parsed.data.enabled !== undefined) updatePayload.enabled = parsed.data.enabled;

  const { data, error } = await supabase
    .from("datastreams")
    .update(updatePayload)
    .eq("id", existing.id)
    .eq("device_id", deviceRes.data.id)
    .select("*")
    .maybeSingle();

  if (error || !data) {
    return {
      success: false,
      status: 500,
      error: { code: "INTERNAL_ERROR", message: "Could not update datastream." },
    };
  }

  return { success: true, data };
}

export async function deleteDatastreamForDevice(
  supabase: SupabaseClient<Database>,
  userId: string,
  projectId: string,
  deviceId: string,
  datastreamId: string
): Promise<ServiceResult<{ id: string }>> {
  const dsIdCheck = uuidSchema.safeParse(datastreamId);
  if (!dsIdCheck.success) {
    return {
      success: false,
      status: 400,
      error: { code: "VALIDATION_ERROR", message: "Invalid datastream ID." },
    };
  }

  const projectRes = await getProjectByIdForUser(supabase, projectId);
  if (!projectRes.success) return projectRes;

  if (projectRes.data.owner_id !== userId) {
    return {
      success: false,
      status: 403,
      error: { code: "FORBIDDEN", message: "Only project owners can delete datastreams." },
    };
  }

  const deviceRes = await getDeviceByIdForProject(supabase, projectId, deviceId);
  if (!deviceRes.success) return deviceRes;

  const { error } = await supabase
    .from("datastreams")
    .delete()
    .eq("id", dsIdCheck.data)
    .eq("device_id", deviceRes.data.id);

  if (error) {
    return {
      success: false,
      status: 500,
      error: { code: "INTERNAL_ERROR", message: "Could not delete datastream." },
    };
  }

  return { success: true, data: { id: dsIdCheck.data } };
}

export async function getDeviceLatestState(
  supabase: SupabaseClient<Database>,
  deviceId: string
): Promise<ServiceResult<DeviceStateRow[]>> {
  const didCheck = uuidSchema.safeParse(deviceId);
  if (!didCheck.success) {
    return {
      success: false,
      status: 400,
      error: { code: "VALIDATION_ERROR", message: "Invalid device ID." },
    };
  }

  const { data, error } = await supabase
    .from("device_state")
    .select("*")
    .eq("device_id", didCheck.data);

  if (error) {
    return {
      success: false,
      status: 500,
      error: { code: "INTERNAL_ERROR", message: "Unable to load device latest state." },
    };
  }

  return { success: true, data: data ?? [] };
}
