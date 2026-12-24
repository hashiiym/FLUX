/**
 * Pure validation & auth logic for FLUX Phase 03 `ingest-ack` Edge Function.
 * Self-contained TypeScript so it runs identically in Deno and Vitest.
 */

const MAX_PAYLOAD_BYTES = 4096;
const MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;
const MAX_PAST_AGE_MS = 7 * 24 * 60 * 60 * 1000;

const ACK_TOPIC_RE =
  /^flux\/v1\/devices\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/ack$/i;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type AckValidationFailure = {
  ok: false;
  status: 400 | 401 | 403 | 405 | 413 | 503;
  error: { code: string; message: string };
};

export interface ValidatedAckRequest {
  ok: true;
  data: {
    deviceId: string;
    commandId: string;
    trustedUsername: string;
    trustedClientId: string;
    topic: string;
    status: "executed" | "failed" | "rejected";
    reportedValue: number | boolean | string | null;
    ackMessage: string;
    errorCode: string | null;
    recordedAtIso: string;
    payloadBytes: number;
  };
}

function constantTimeEqual(a: string, b: string): boolean {
  const maxLen = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < maxLen; i += 1) {
    const ca = i < a.length ? a.charCodeAt(i) : 0;
    const cb = i < b.length ? b.charCodeAt(i) : 0;
    diff |= ca ^ cb;
  }
  return diff === 0;
}

function extractBearerOrSecret(
  authorizationHeader: string | null,
  customSecretHeader: string | null
): string | null {
  if (customSecretHeader?.trim()) return customSecretHeader.trim();
  if (authorizationHeader) {
    const m = /^Bearer\s+(.+)$/i.exec(authorizationHeader.trim());
    if (m?.[1]) return m[1].trim();
  }
  return null;
}

function validateTimestampUtc(
  rawTimestamp: unknown,
  nowMs: number
): { ok: true; iso: string } | { ok: false; code: string; message: string } {
  if (typeof rawTimestamp !== "string" || !rawTimestamp.trim()) {
    return { ok: false, code: "MISSING_TIMESTAMP", message: "UTC ISO timestamp is required." };
  }
  const parsedMs = Date.parse(rawTimestamp);
  if (!Number.isFinite(parsedMs)) {
    return { ok: false, code: "INVALID_TIMESTAMP", message: "Timestamp is not valid ISO-8601." };
  }
  if (parsedMs > nowMs + MAX_FUTURE_SKEW_MS) {
    return {
      ok: false,
      code: "INVALID_TIMESTAMP",
      message: "Timestamp exceeds +5 minute UTC clock-skew allowance.",
    };
  }
  if (parsedMs < nowMs - MAX_PAST_AGE_MS) {
    return {
      ok: false,
      code: "INVALID_TIMESTAMP",
      message: "Timestamp is older than the 7-day retention window.",
    };
  }
  return { ok: true, iso: new Date(parsedMs).toISOString() };
}

export function validateAckWebhookEnvelope(params: {
  method: string;
  expectedSecret: string | undefined;
  authorizationHeader: string | null;
  customSecretHeader: string | null;
  rawBody: string;
  nowMs?: number;
}): ValidatedAckRequest | AckValidationFailure {
  if (params.method.toUpperCase() !== "POST") {
    return {
      ok: false,
      status: 405,
      error: { code: "METHOD_NOT_ALLOWED", message: "Only POST is supported." },
    };
  }

  const expectedSecret = params.expectedSecret?.trim();
  if (!expectedSecret || expectedSecret.length < 16) {
    return {
      ok: false,
      status: 503,
      error: { code: "WEBHOOK_NOT_CONFIGURED", message: "Ingestion secret not configured." },
    };
  }

  const token = extractBearerOrSecret(params.authorizationHeader, params.customSecretHeader);
  if (!token || !constantTimeEqual(token, expectedSecret)) {
    return {
      ok: false,
      status: 401,
      error: { code: "UNAUTHORIZED", message: "Invalid or missing webhook secret." },
    };
  }

  const payloadBytes = new TextEncoder().encode(params.rawBody).length;
  if (payloadBytes > MAX_PAYLOAD_BYTES) {
    return {
      ok: false,
      status: 413,
      error: { code: "PAYLOAD_TOO_LARGE", message: "Payload exceeds 4096 byte limit." },
    };
  }

  let envelope: unknown;
  try {
    envelope = JSON.parse(params.rawBody);
  } catch {
    return {
      ok: false,
      status: 400,
      error: { code: "INVALID_JSON", message: "Request body is not valid JSON." },
    };
  }

  if (!envelope || typeof envelope !== "object" || Array.isArray(envelope)) {
    return {
      ok: false,
      status: 400,
      error: { code: "INVALID_ENVELOPE", message: "Webhook body must be a JSON object." },
    };
  }

  const rec = envelope as Record<string, unknown>;
  const clientid = typeof rec.clientid === "string" ? rec.clientid.trim() : "";
  const username = typeof rec.username === "string" ? rec.username.trim() : "";
  const topic = typeof rec.topic === "string" ? rec.topic.trim() : "";

  if (!clientid || !username || clientid === "undefined" || username === "undefined") {
    return {
      ok: false,
      status: 403,
      error: {
        code: "MISSING_BROKER_IDENTITY",
        message: "Trusted broker username and clientid metadata are required.",
      },
    };
  }

  if (topic.includes("+") || topic.includes("#")) {
    return {
      ok: false,
      status: 403,
      error: { code: "WILDCARD_TOPIC_REJECTED", message: "Wildcard topics are rejected." },
    };
  }

  const topicMatch = ACK_TOPIC_RE.exec(topic);
  if (!topicMatch?.[1]) {
    return {
      ok: false,
      status: 403,
      error: {
        code: "UNTRUSTED_TOPIC",
        message: "Topic must match flux/v1/devices/{device_id}/ack.",
      },
    };
  }
  const deviceId = topicMatch[1].toLowerCase();

  let payload: unknown = rec.payload;
  if (typeof payload === "string") {
    try {
      payload = JSON.parse(payload);
    } catch {
      return {
        ok: false,
        status: 400,
        error: { code: "INVALID_PAYLOAD_JSON", message: "ACK payload is not valid JSON." },
      };
    }
  }

  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return {
      ok: false,
      status: 400,
      error: { code: "INVALID_PAYLOAD", message: "ACK payload must be a JSON object." },
    };
  }

  const body = payload as Record<string, unknown>;
  if (typeof body.device_id === "string" && body.device_id.trim().toLowerCase() !== deviceId) {
    return {
      ok: false,
      status: 403,
      error: {
        code: "IDENTITY_MISMATCH",
        message: "Payload device_id contradicts authenticated topic device UUID.",
      },
    };
  }

  if (body.schema_version !== 1) {
    return {
      ok: false,
      status: 400,
      error: { code: "UNSUPPORTED_SCHEMA", message: "schema_version must equal 1." },
    };
  }

  const commandId = typeof body.command_id === "string" ? body.command_id.trim().toLowerCase() : "";
  if (!UUID_RE.test(commandId)) {
    return {
      ok: false,
      status: 400,
      error: { code: "INVALID_COMMAND_ID", message: "Valid UUID command_id is required." },
    };
  }

  if (body.status !== "executed" && body.status !== "failed" && body.status !== "rejected") {
    return {
      ok: false,
      status: 400,
      error: {
        code: "INVALID_ACK_STATUS",
        message: "ACK status must be executed, failed, or rejected.",
      },
    };
  }

  let reportedValue: number | boolean | string | null = null;
  if (body.reported_value !== undefined && body.reported_value !== null) {
    const t = typeof body.reported_value;
    if (t === "number") {
      if (!Number.isFinite(body.reported_value as number)) {
        return {
          ok: false,
          status: 400,
          error: { code: "INVALID_REPORTED_VALUE", message: "Non-finite reported_value." },
        };
      }
      reportedValue = body.reported_value as number;
    } else if (t === "boolean") {
      reportedValue = body.reported_value as boolean;
    } else if (t === "string") {
      if ((body.reported_value as string).length > 256) {
        return {
          ok: false,
          status: 400,
          error: { code: "INVALID_REPORTED_VALUE", message: "reported_value string exceeds 256 chars." },
        };
      }
      reportedValue = body.reported_value as string;
    } else {
      return {
        ok: false,
        status: 400,
        error: { code: "INVALID_REPORTED_VALUE", message: "Unsupported reported_value type." },
      };
    }
  }

  const nowMs = params.nowMs ?? Date.now();
  let recordedAtIso = new Date(nowMs).toISOString();
  if (body.timestamp !== undefined) {
    const ts = validateTimestampUtc(body.timestamp, nowMs);
    if (!ts.ok) {
      return {
        ok: false,
        status: 400,
        error: { code: ts.code, message: ts.message },
      };
    }
    recordedAtIso = ts.iso;
  }

  const ackMessage = typeof body.message === "string" ? body.message.trim().slice(0, 240) : "";
  const errorCode =
    typeof body.error_code === "string" && body.error_code.trim()
      ? body.error_code.trim().slice(0, 64)
      : null;

  return {
    ok: true,
    data: {
      deviceId,
      commandId,
      trustedUsername: username,
      trustedClientId: clientid,
      topic,
      status: body.status,
      reportedValue,
      ackMessage,
      errorCode,
      recordedAtIso,
      payloadBytes,
    },
  };
}
