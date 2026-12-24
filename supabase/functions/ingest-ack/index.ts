import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { validateAckWebhookEnvelope } from "./validator.ts";

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request): Promise<Response> => {
  const rawBody = await req.text();
  const parsed = validateAckWebhookEnvelope({
    method: req.method,
    expectedSecret: Deno.env.get("FLUX_EMQX_WEBHOOK_SECRET"),
    authorizationHeader: req.headers.get("authorization"),
    customSecretHeader: req.headers.get("x-flux-webhook-secret"),
    rawBody,
  });

  if (!parsed.ok) {
    console.warn("[ingest-ack] rejected", {
      status: parsed.status,
      code: parsed.error.code,
    });
    return jsonResponse({ success: false, error: parsed.error }, parsed.status);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse(
      {
        success: false,
        error: { code: "SERVER_MISCONFIGURED", message: "Supabase runtime secrets missing." },
      },
      503
    );
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: device, error: devErr } = await admin
    .from("devices")
    .select("id, mqtt_username")
    .eq("id", parsed.data.deviceId)
    .maybeSingle();

  if (devErr) {
    return jsonResponse(
      { success: false, error: { code: "INTERNAL_ERROR", message: "Device lookup failed." } },
      500
    );
  }

  if (!device) {
    return jsonResponse(
      { success: false, error: { code: "DEVICE_NOT_FOUND", message: "Unknown device." } },
      404
    );
  }

  if (device.mqtt_username !== parsed.data.trustedUsername) {
    return jsonResponse(
      {
        success: false,
        error: {
          code: "USERNAME_DEVICE_MISMATCH",
          message: "Broker MQTT username is not bound to the target device.",
        },
      },
      403
    );
  }

  const { data: rpcRes, error: rpcErr } = await admin.rpc("ingest_command_ack", {
    p_device_id: parsed.data.deviceId,
    p_command_id: parsed.data.commandId,
    p_status: parsed.data.status,
    p_reported_value: parsed.data.reportedValue,
    p_ack_message: parsed.data.ackMessage,
    p_error_code: parsed.data.errorCode,
    p_recorded_at: parsed.data.recordedAtIso,
    p_payload_bytes: parsed.data.payloadBytes,
  });

  if (rpcErr || !rpcRes || typeof rpcRes !== "object") {
    return jsonResponse(
      { success: false, error: { code: "INGESTION_FAILED", message: "ACK persistence failed." } },
      500
    );
  }

  const result = rpcRes as {
    ok?: boolean;
    status?: number;
    code?: string;
    message?: string;
    [key: string]: unknown;
  };

  if (!result.ok) {
    return jsonResponse(
      {
        success: false,
        error: {
          code: result.code || "REJECTED",
          message: result.message || "ACK rejected.",
        },
      },
      result.status || 400
    );
  }

  return jsonResponse({ success: true, data: result }, result.status || 200);
});
