import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { validateTelemetryWebhookEnvelope } from "./validator.ts";

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request): Promise<Response> => {
  const rawBody = await req.text();
  const parsed = validateTelemetryWebhookEnvelope({
    method: req.method,
    expectedSecret: Deno.env.get("FLUX_EMQX_WEBHOOK_SECRET"),
    authorizationHeader: req.headers.get("authorization"),
    customSecretHeader: req.headers.get("x-flux-webhook-secret"),
    rawBody,
  });

  if (!parsed.ok) {
    console.warn("[ingest-telemetry] rejected", {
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

  // Verify broker-authenticated username matches registered device.mqtt_username
  const { data: device, error: devErr } = await admin
    .from("devices")
    .select("id, mqtt_username, provisioning_status, is_archived")
    .eq("id", parsed.data.deviceId)
    .maybeSingle();

  if (devErr) {
    console.error("[ingest-telemetry] device lookup error");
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
    console.warn("[ingest-telemetry] username mismatch", {
      deviceId: device.id,
      username: parsed.data.trustedUsername,
    });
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

  const { data: rpcRes, error: rpcErr } = await admin.rpc("ingest_telemetry_batch", {
    p_device_id: parsed.data.deviceId,
    p_message_id: parsed.data.messageId,
    p_schema_version: parsed.data.schemaVersion,
    p_recorded_at: parsed.data.recordedAtIso,
    p_values: parsed.data.values,
    p_payload_bytes: parsed.data.payloadBytes,
  });

  if (rpcErr || !rpcRes || typeof rpcRes !== "object") {
    console.error("[ingest-telemetry] rpc failure");
    return jsonResponse(
      { success: false, error: { code: "INGESTION_FAILED", message: "Telemetry persistence failed." } },
      500
    );
  }

  const resObj = rpcRes as {
    ok?: boolean;
    status?: number;
    code?: string;
    message?: string;
    duplicate?: boolean;
    inserted?: boolean;
  };

  if (!resObj.ok) {
    const status = typeof resObj.status === "number" ? resObj.status : 400;
    return jsonResponse(
      {
        success: false,
        error: {
          code: resObj.code || "INGESTION_REJECTED",
          message: resObj.message || "Telemetry batch rejected.",
        },
      },
      status
    );
  }

  // Dispatch any safe condition-to-action queued commands via EMQX REST if configured on Edge
  const restUrl = Deno.env.get("EMQX_REST_API_URL");
  const restKey = Deno.env.get("EMQX_REST_API_KEY");
  const restSecret = Deno.env.get("EMQX_REST_API_SECRET");
  if (restUrl && restKey && restSecret) {
    const { data: queuedExecs } = await admin
      .from("automation_executions")
      .select("id, command_id")
      .eq("status", "action_queued")
      .not("command_id", "is", null)
      .gte("created_at", new Date(Date.now() - 10000).toISOString())
      .limit(5);

    for (const exec of queuedExecs ?? []) {
      const { data: cmd } = await admin
        .from("commands")
        .select("id, device_id, channel_key, requested_value, expires_at")
        .eq("id", exec.command_id)
        .eq("status", "queued")
        .maybeSingle();

      if (!cmd) continue;
      const endpoint = `${restUrl.replace(/\/+$/, "")}/publish`;
      const auth = btoa(`${restKey}:${restSecret}`);
      try {
        const resp = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Basic ${auth}`,
          },
          body: JSON.stringify({
            topic: `flux/v1/devices/${cmd.device_id}/commands`,
            qos: 1,
            retain: false,
            payload: JSON.stringify({
              schema_version: 1,
              command_id: cmd.id,
              channel: cmd.channel_key,
              value: cmd.requested_value,
              expires_at: cmd.expires_at,
            }),
          }),
        });
        await admin.rpc("mark_device_command_dispatch", {
          p_command_id: cmd.id,
          p_success: resp.ok,
          p_error_code: resp.ok ? null : `HTTP_${resp.status}`,
        });
        await admin
          .from("automation_executions")
          .update({ status: resp.ok ? "action_dispatched" : "failed" })
          .eq("id", exec.id);
      } catch {
        await admin
          .from("automation_executions")
          .update({ status: "failed", message: "Broker dispatch network error." })
          .eq("id", exec.id);
      }
    }
  }

  console.info("[ingest-telemetry] accepted", {
    deviceId: parsed.data.deviceId,
    duplicate: Boolean(resObj.duplicate),
  });

  return jsonResponse({ success: true, data: resObj }, 200);
});
