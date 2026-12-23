/**
 * Pure validation & auth logic for FLUX Phase 02 `ingest-telemetry` Edge Function.
 * Dependency-free TypeScript so it runs identically in Deno and Vitest.
 */

export const MAX_PAYLOAD_BYTES = 4096;
export const MAX_VALUES_PER_BATCH = 16;
export const MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;
export const MAX_PAST_AGE_MS = 7 * 24 * 60 * 60 * 1000;

const TELEMETRY_TOPIC_RE =
  /^flux\/v1\/devices\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/telemetry$/i;
const CHANNEL_KEY_RE = /^[a-z][a-z0-9_]{0,39}$/;

export type ValidationFailure = {
  ok: false;
  status: 400 | 401 | 403 | 405 | 413 | 503;
  error: { code: string; message: string };
};

export interface ValidatedTelemetryRequest {
  ok: true;
  data: {
    deviceId: string;
    trustedUsername: string;
    trustedClientId: string;
    topic: string;
    messageId: string;
    schemaVersion: 1;
    recordedAtIso: string;
    values: Record<string, number | boolean | string>;
    payloadBytes: number;
  };
}

export function constantTimeEqual(a: string, b: string): boolean {
  const maxLen = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < maxLen; i += 1) {
    const ca = i < a.length ? a.charCodeAt(i) : 0;
    const cb = i < b.length ? b.charCodeAt(i) : 0;
    diff |= ca ^ cb;
  }
  return diff === 0;
}

export function extractBearerOrSecret(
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

export function validateTimestampUtc(
  rawTimestamp: unknown,
  nowMs: number = Date.now()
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

export function validateTelemetryWebhookEnvelope(params: {
  method: string;
  expectedSecret: string | undefined;
  authorizationHeader: string | null;
  customSecretHeader: string | null;
  rawBody: string;
  nowMs?: number;
}): ValidatedTelemetryRequest | ValidationFailure {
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

  const topicMatch = TELEMETRY_TOPIC_RE.exec(topic);
  if (!topicMatch?.[1]) {
    return {
      ok: false,
      status: 403,
      error: {
        code: "UNTRUSTED_TOPIC",
        message: "Topic must match flux/v1/devices/{device_id}/telemetry.",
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
        error: { code: "INVALID_PAYLOAD_JSON", message: "Inner telemetry payload is not valid JSON." },
      };
    }
  }

  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return {
      ok: false,
      status: 400,
      error: { code: "INVALID_PAYLOAD", message: "Telemetry payload must be a JSON object." },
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

  const messageId = typeof body.message_id === "string" ? body.message_id.trim() : "";
  if (!messageId || messageId.length > 128) {
    return {
      ok: false,
      status: 400,
      error: { code: "INVALID_MESSAGE_ID", message: "message_id (1..128 chars) is required." },
    };
  }

  const ts = validateTimestampUtc(body.timestamp, params.nowMs);
  if (!ts.ok) {
    return {
      ok: false,
      status: 400,
      error: { code: ts.code, message: ts.message },
    };
  }

  if (!body.values || typeof body.values !== "object" || Array.isArray(body.values)) {
    return {
      ok: false,
      status: 400,
      error: { code: "MISSING_VALUES", message: "Telemetry payload must contain a values object." },
    };
  }

  const entries = Object.entries(body.values as Record<string, unknown>);
  if (entries.length === 0 || entries.length > MAX_VALUES_PER_BATCH) {
    return {
      ok: false,
      status: 400,
      error: {
        code: "INVALID_VALUE_COUNT",
        message: `values must contain between 1 and ${MAX_VALUES_PER_BATCH} entries.`,
      },
    };
  }

  const cleanValues: Record<string, number | boolean | string> = {};
  for (const [key, val] of entries) {
    if (!CHANNEL_KEY_RE.test(key)) {
      return {
        ok: false,
        status: 400,
        error: { code: "INVALID_CHANNEL_KEY", message: `Invalid channel key '${key}'.` },
      };
    }
    if (typeof val === "number") {
      if (!Number.isFinite(val)) {
        return {
          ok: false,
          status: 400,
          error: { code: "INVALID_VALUE", message: `Non-finite number for '${key}'.` },
        };
      }
      cleanValues[key] = val;
    } else if (typeof val === "boolean") {
      cleanValues[key] = val;
    } else if (typeof val === "string") {
      if (val.length > 256) {
        return {
          ok: false,
          status: 400,
          error: { code: "INVALID_VALUE", message: `String value too long for '${key}'.` },
        };
      }
      cleanValues[key] = val;
    } else {
      return {
        ok: false,
        status: 400,
        error: { code: "INVALID_VALUE", message: `Unsupported value type for '${key}'.` },
      };
    }
  }

  return {
    ok: true,
    data: {
      deviceId,
      trustedUsername: username,
      trustedClientId: clientid,
      topic,
      messageId,
      schemaVersion: 1,
      recordedAtIso: ts.iso,
      values: cleanValues,
      payloadBytes,
    },
  };
}
