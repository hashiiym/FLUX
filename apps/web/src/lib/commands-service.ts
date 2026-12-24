import type { SupabaseClient } from "@supabase/supabase-js";
import type { CommandRow, Database, Json } from "@/types/database";
import type { ServiceErrorCode, ServiceResult } from "@/lib/projects-service";
import { buildDeviceTopics } from "@/lib/connectivity";
import { publishViaEmqxRestApi } from "@/lib/emqx-rest";
import { createCommandSchema } from "@/lib/phase03-validation";
import { uuidSchema } from "@/lib/validation";

function mapCommandRpcError(status: number | undefined, code: string | undefined): ServiceErrorCode {
  if (status === 401) return "UNAUTHORIZED";
  if (status === 403) return "FORBIDDEN";
  if (status === 404) return "NOT_FOUND";
  if (status === 409 || status === 429 || code === "QUOTA_EXCEEDED") return "CONFLICT";
  if (status === 400) return "VALIDATION_ERROR";
  return "INTERNAL_ERROR";
}

function mapBrokerErrorCode(code: string): ServiceErrorCode {
  if (code === "NOT_CONFIGURED") return "NOT_CONFIGURED";
  if (code === "VALIDATION_ERROR") return "VALIDATION_ERROR";
  if (code === "CLIENT_CONTEXT_FORBIDDEN" || code === "BROKER_UNAUTHORIZED") return "FORBIDDEN";
  return "INTERNAL_ERROR";
}

export interface IssuedCommandResult {
  command: CommandRow;
  duplicate: boolean;
  brokerWarning?: string;
}

export async function listDeviceCommands(
  supabase: SupabaseClient<Database>,
  deviceId: string,
  limit = 25
): Promise<ServiceResult<CommandRow[]>> {
  const idCheck = uuidSchema.safeParse(deviceId);
  if (!idCheck.success) {
    return {
      success: false,
      status: 400,
      error: { code: "VALIDATION_ERROR", message: "Invalid device ID." },
    };
  }

  const boundedLimit = Math.min(Math.max(1, Math.trunc(limit)), 50);

  // Verify device access first so non-members get 404 consistently
  const { data: device, error: devErr } = await supabase
    .from("devices")
    .select("id")
    .eq("id", idCheck.data)
    .maybeSingle();

  if (devErr) {
    return {
      success: false,
      status: 500,
      error: { code: "INTERNAL_ERROR", message: "Unable to verify device access." },
    };
  }
  if (!device) {
    return {
      success: false,
      status: 404,
      error: { code: "NOT_FOUND", message: "Device not found." },
    };
  }

  await supabase.rpc("expire_overdue_commands", { p_device_id: idCheck.data });

  const { data, error } = await supabase
    .from("commands")
    .select("*")
    .eq("device_id", idCheck.data)
    .order("created_at", { ascending: false })
    .limit(boundedLimit);

  if (error) {
    return {
      success: false,
      status: 500,
      error: { code: "INTERNAL_ERROR", message: "Unable to load command history." },
    };
  }

  return { success: true, data: data ?? [] };
}

export async function getCommandByIdForUser(
  supabase: SupabaseClient<Database>,
  commandId: string
): Promise<ServiceResult<CommandRow>> {
  const idCheck = uuidSchema.safeParse(commandId);
  if (!idCheck.success) {
    return {
      success: false,
      status: 400,
      error: { code: "VALIDATION_ERROR", message: "Invalid command ID." },
    };
  }

  const { data, error } = await supabase
    .from("commands")
    .select("*")
    .eq("id", idCheck.data)
    .maybeSingle();

  if (error) {
    return {
      success: false,
      status: 500,
      error: { code: "INTERNAL_ERROR", message: "Unable to load command." },
    };
  }
  if (!data) {
    return {
      success: false,
      status: 404,
      error: { code: "NOT_FOUND", message: "Command not found." },
    };
  }

  if (
    (data.status === "queued" || data.status === "published") &&
    Date.parse(data.expires_at) < Date.now()
  ) {
    await supabase.rpc("expire_overdue_commands", { p_device_id: data.device_id });
    const { data: refreshed } = await supabase
      .from("commands")
      .select("*")
      .eq("id", idCheck.data)
      .maybeSingle();
    if (refreshed) return { success: true, data: refreshed };
  }

  return { success: true, data };
}

export async function issueDeviceCommand(
  supabase: SupabaseClient<Database>,
  deviceId: string,
  input: unknown,
  options?: {
    publishCommand?: typeof publishViaEmqxRestApi;
  }
): Promise<ServiceResult<IssuedCommandResult>> {
  const idCheck = uuidSchema.safeParse(deviceId);
  if (!idCheck.success) {
    return {
      success: false,
      status: 400,
      error: { code: "VALIDATION_ERROR", message: "Invalid device ID." },
    };
  }

  const parsed = createCommandSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      status: 400,
      error: {
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "Invalid command payload.",
      },
    };
  }

  const { data: rpcRaw, error: rpcErr } = await supabase.rpc("create_device_command", {
    p_device_id: idCheck.data,
    p_channel_key: parsed.data.channelKey,
    p_value: parsed.data.value as Json,
    p_ttl_seconds: parsed.data.ttlSeconds,
    p_idempotency_key: (parsed.data.idempotencyKey ?? null) as unknown as string | undefined,
  });

  if (rpcErr || !rpcRaw || typeof rpcRaw !== "object" || Array.isArray(rpcRaw)) {
    return {
      success: false,
      status: 500,
      error: { code: "INTERNAL_ERROR", message: "Failed to authorize device command." },
    };
  }

  const resObj = rpcRaw as {
    ok?: boolean;
    status?: number;
    code?: string;
    message?: string;
    duplicate?: boolean;
    command?: CommandRow;
  };

  if (!resObj.ok || !resObj.command) {
    return {
      success: false,
      status: resObj.status || 400,
      error: {
        code: mapCommandRpcError(resObj.status, resObj.code),
        message: resObj.message || "Device rejected the command request.",
      },
    };
  }

  const cmd = resObj.command;
  if (resObj.duplicate) {
    return {
      success: true,
      data: { command: cmd, duplicate: true },
    };
  }

  const publisher = options?.publishCommand ?? publishViaEmqxRestApi;
  const topics = buildDeviceTopics(idCheck.data);
  const mqttPayload = {
    schema_version: 1,
    command_id: cmd.id,
    channel: cmd.channel_key,
    value: cmd.requested_value,
    issued_at: new Date(cmd.issued_at).toISOString(),
    expires_at: new Date(cmd.expires_at).toISOString(),
  };

  const pubResult = await publisher({
    topic: topics.commands,
    payload: mqttPayload,
    qos: 1,
    retain: false,
  });

  const { data: finalizedCmd } = await supabase.rpc("mark_device_command_dispatch", {
    p_command_id: cmd.id,
    p_success: pubResult.success,
    p_error_code: pubResult.success ? null : pubResult.code,
  });

  if (!pubResult.success) {
    return {
      success: false,
      status: pubResult.status >= 400 ? pubResult.status : 502,
      error: {
        code: mapBrokerErrorCode(pubResult.code),
        message: pubResult.message,
      },
    };
  }

  return {
    success: true,
    data: {
      command: (finalizedCmd as CommandRow | null) ?? {
        ...cmd,
        status: "published",
      },
      duplicate: false,
      ...(pubResult.noMatchingSubscribers
        ? {
            brokerWarning:
              "Broker accepted the command, but reported zero active MQTT subscribers on the command topic.",
          }
        : {}),
    },
  };
}
