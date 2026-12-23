import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, DeviceRow } from "@/types/database";
import { getProjectByIdForUser, type ServiceResult } from "@/lib/projects-service";
import { createDeviceSchema, updateDeviceSchema } from "@/lib/iot-validation";
import { provisioningAdapter, type ProvisioningBundle } from "@/lib/provisioning-adapter";
import { uuidSchema } from "@/lib/validation";

export interface CreatedDeviceResult {
  device: DeviceRow;
  provisioning: ProvisioningBundle;
}

export async function listDevicesForProject(
  supabase: SupabaseClient<Database>,
  projectId: string
): Promise<ServiceResult<DeviceRow[]>> {
  const idCheck = uuidSchema.safeParse(projectId);
  if (!idCheck.success) {
    return {
      success: false,
      status: 400,
      error: { code: "VALIDATION_ERROR", message: "Invalid project ID." },
    };
  }

  const projectRes = await getProjectByIdForUser(supabase, idCheck.data);
  if (!projectRes.success) return projectRes;

  const { data, error } = await supabase
    .from("devices")
    .select("*")
    .eq("project_id", idCheck.data)
    .order("updated_at", { ascending: false });

  if (error) {
    return {
      success: false,
      status: 500,
      error: { code: "INTERNAL_ERROR", message: "Unable to load project devices." },
    };
  }

  return { success: true, data: data ?? [] };
}

export async function getDeviceByIdForProject(
  supabase: SupabaseClient<Database>,
  projectId: string,
  deviceId: string
): Promise<ServiceResult<DeviceRow>> {
  const pidCheck = uuidSchema.safeParse(projectId);
  const didCheck = uuidSchema.safeParse(deviceId);
  if (!pidCheck.success || !didCheck.success) {
    return {
      success: false,
      status: 400,
      error: { code: "VALIDATION_ERROR", message: "Invalid project or device ID." },
    };
  }

  const { data, error } = await supabase
    .from("devices")
    .select("*")
    .eq("id", didCheck.data)
    .eq("project_id", pidCheck.data)
    .maybeSingle();

  if (error) {
    return {
      success: false,
      status: 500,
      error: { code: "INTERNAL_ERROR", message: "Unable to load device." },
    };
  }

  if (!data) {
    return {
      success: false,
      status: 404,
      error: { code: "NOT_FOUND", message: "Device not found." },
    };
  }

  return { success: true, data };
}

export async function createDeviceForProject(
  supabase: SupabaseClient<Database>,
  userId: string,
  projectId: string,
  input: unknown
): Promise<ServiceResult<CreatedDeviceResult>> {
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

  if (projectRes.data.owner_id !== userId) {
    return {
      success: false,
      status: 403,
      error: { code: "FORBIDDEN", message: "Only project owners can register devices." },
    };
  }

  if (projectRes.data.status !== "active") {
    return {
      success: false,
      status: 409,
      error: {
        code: "CONFLICT",
        message: "Cannot register devices in an archived project.",
      },
    };
  }

  const parsed = createDeviceSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      status: 400,
      error: {
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "Invalid device configuration.",
      },
    };
  }

  const creds = provisioningAdapter.generateCredentials();

  const { data, error } = await supabase
    .from("devices")
    .insert({
      project_id: pidCheck.data,
      name: parsed.data.name,
      hardware_type: parsed.data.hardwareType,
      mqtt_username: creds.mqttUsername,
      credential_version: 1,
      credential_hint: creds.credentialHint,
      provisioning_status: "pending",
      firmware_version: parsed.data.firmwareVersion,
      telemetry_interval_seconds: parsed.data.telemetryIntervalSeconds,
      heartbeat_timeout_seconds: parsed.data.heartbeatTimeoutSeconds,
      created_by: userId,
    })
    .select("*")
    .single();

  if (error || !data) {
    const msg = error?.message || "Could not register device.";
    if (/capacity limit|maximum 5/i.test(msg)) {
      return {
        success: false,
        status: 409,
        error: {
          code: "CONFLICT",
          message:
            "Global beta limit reached (maximum 5 active devices across deployment). Archive or revoke an unused device first.",
        },
      };
    }
    return {
      success: false,
      status: 500,
      error: { code: "INTERNAL_ERROR", message: "Could not register device." },
    };
  }

  const provisioning = provisioningAdapter.buildProvisioningBundle(
    data.id,
    data.mqtt_username,
    data.credential_hint,
    creds.password
  );

  return { success: true, data: { device: data, provisioning } };
}

export async function updateDeviceForProject(
  supabase: SupabaseClient<Database>,
  userId: string,
  projectId: string,
  deviceId: string,
  input: unknown
): Promise<ServiceResult<DeviceRow>> {
  const projectRes = await getProjectByIdForUser(supabase, projectId);
  if (!projectRes.success) return projectRes;

  if (projectRes.data.owner_id !== userId) {
    return {
      success: false,
      status: 403,
      error: { code: "FORBIDDEN", message: "Only project owners can configure devices." },
    };
  }

  const parsed = updateDeviceSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      status: 400,
      error: {
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "Invalid device update.",
      },
    };
  }

  const existing = await getDeviceByIdForProject(supabase, projectId, deviceId);
  if (!existing.success) return existing;

  const updatePayload: Database["public"]["Tables"]["devices"]["Update"] = {};
  if (parsed.data.name !== undefined) updatePayload.name = parsed.data.name;
  if (parsed.data.hardwareType !== undefined) updatePayload.hardware_type = parsed.data.hardwareType;
  if (parsed.data.firmwareVersion !== undefined) {
    updatePayload.firmware_version = parsed.data.firmwareVersion;
  }
  if (parsed.data.telemetryIntervalSeconds !== undefined) {
    updatePayload.telemetry_interval_seconds = parsed.data.telemetryIntervalSeconds;
  }
  if (parsed.data.heartbeatTimeoutSeconds !== undefined) {
    updatePayload.heartbeat_timeout_seconds = parsed.data.heartbeatTimeoutSeconds;
  }
  if (parsed.data.isArchived !== undefined) {
    updatePayload.is_archived = parsed.data.isArchived;
  }

  const { data, error } = await supabase
    .from("devices")
    .update(updatePayload)
    .eq("id", existing.data.id)
    .eq("project_id", projectRes.data.id)
    .select("*")
    .maybeSingle();

  if (error || !data) {
    if (/capacity limit|maximum 5/i.test(error?.message || "")) {
      return {
        success: false,
        status: 409,
        error: {
          code: "CONFLICT",
          message: "Global beta limit reached (maximum 5 active devices).",
        },
      };
    }
    return {
      success: false,
      status: 500,
      error: { code: "INTERNAL_ERROR", message: "Could not update device." },
    };
  }

  return { success: true, data };
}

export async function revokeDeviceForProject(
  supabase: SupabaseClient<Database>,
  userId: string,
  projectId: string,
  deviceId: string
): Promise<ServiceResult<DeviceRow>> {
  const projectRes = await getProjectByIdForUser(supabase, projectId);
  if (!projectRes.success) return projectRes;

  if (projectRes.data.owner_id !== userId) {
    return {
      success: false,
      status: 403,
      error: { code: "FORBIDDEN", message: "Only project owners can revoke devices." },
    };
  }

  const existing = await getDeviceByIdForProject(supabase, projectId, deviceId);
  if (!existing.success) return existing;

  const { data, error } = await supabase
    .from("devices")
    .update({ provisioning_status: "revoked" })
    .eq("id", existing.data.id)
    .eq("project_id", projectRes.data.id)
    .select("*")
    .maybeSingle();

  if (error || !data) {
    return {
      success: false,
      status: 500,
      error: { code: "INTERNAL_ERROR", message: "Could not revoke device." },
    };
  }

  return { success: true, data };
}

export async function rotateDeviceCredentialsForProject(
  supabase: SupabaseClient<Database>,
  userId: string,
  projectId: string,
  deviceId: string
): Promise<ServiceResult<CreatedDeviceResult>> {
  const projectRes = await getProjectByIdForUser(supabase, projectId);
  if (!projectRes.success) return projectRes;

  if (projectRes.data.owner_id !== userId) {
    return {
      success: false,
      status: 403,
      error: {
        code: "FORBIDDEN",
        message: "Only project owners can rotate device credentials.",
      },
    };
  }

  const existing = await getDeviceByIdForProject(supabase, projectId, deviceId);
  if (!existing.success) return existing;

  const rotated = provisioningAdapter.generateRotatedPassword();

  const { data, error } = await supabase
    .from("devices")
    .update({
      credential_version: existing.data.credential_version + 1,
      credential_hint: rotated.credentialHint,
      provisioning_status: "pending",
    })
    .eq("id", existing.data.id)
    .eq("project_id", projectRes.data.id)
    .select("*")
    .maybeSingle();

  if (error || !data) {
    if (/capacity limit|maximum 5/i.test(error?.message || "")) {
      return {
        success: false,
        status: 409,
        error: {
          code: "CONFLICT",
          message: "Global beta limit reached (maximum 5 active devices).",
        },
      };
    }
    return {
      success: false,
      status: 500,
      error: { code: "INTERNAL_ERROR", message: "Could not rotate credentials." },
    };
  }

  const provisioning = provisioningAdapter.buildProvisioningBundle(
    data.id,
    data.mqtt_username,
    data.credential_hint,
    rotated.password
  );

  return { success: true, data: { device: data, provisioning } };
}

export async function markDeviceProvisionedAfterVerification(
  supabase: SupabaseClient<Database>,
  userId: string,
  projectId: string,
  deviceId: string
): Promise<ServiceResult<DeviceRow>> {
  const projectRes = await getProjectByIdForUser(supabase, projectId);
  if (!projectRes.success) return projectRes;

  if (projectRes.data.owner_id !== userId) {
    return {
      success: false,
      status: 403,
      error: { code: "FORBIDDEN", message: "Only project owners can verify devices." },
    };
  }

  const existing = await getDeviceByIdForProject(supabase, projectId, deviceId);
  if (!existing.success) return existing;

  if (existing.data.provisioning_status === "revoked") {
    return {
      success: false,
      status: 409,
      error: {
        code: "CONFLICT",
        message: "Rotate credentials before re-verifying a revoked device.",
      },
    };
  }

  const { data, error } = await supabase
    .from("devices")
    .update({ provisioning_status: "provisioned" })
    .eq("id", existing.data.id)
    .eq("project_id", projectRes.data.id)
    .select("*")
    .maybeSingle();

  if (error || !data) {
    return {
      success: false,
      status: 500,
      error: { code: "INTERNAL_ERROR", message: "Could not mark device provisioned." },
    };
  }

  return { success: true, data };
}

export async function deleteDeviceForProject(
  supabase: SupabaseClient<Database>,
  userId: string,
  projectId: string,
  deviceId: string
): Promise<ServiceResult<{ id: string }>> {
  const projectRes = await getProjectByIdForUser(supabase, projectId);
  if (!projectRes.success) return projectRes;

  if (projectRes.data.owner_id !== userId) {
    return {
      success: false,
      status: 403,
      error: { code: "FORBIDDEN", message: "Only project owners can delete devices." },
    };
  }

  const existing = await getDeviceByIdForProject(supabase, projectId, deviceId);
  if (!existing.success) return existing;

  const { error } = await supabase
    .from("devices")
    .delete()
    .eq("id", existing.data.id)
    .eq("project_id", projectRes.data.id);

  if (error) {
    return {
      success: false,
      status: 500,
      error: { code: "INTERNAL_ERROR", message: "Could not delete device." },
    };
  }

  return { success: true, data: { id: existing.data.id } };
}
