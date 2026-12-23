/**
 * Pure validation & auth logic for the Phase 01 isolated EMQX-to-Supabase webhook POC.
 * Dependency-free TypeScript so it runs identically in Deno Edge Functions and Vitest.
 *
 * Security guarantees:
 * - Constant-time secret verification (fail closed if server secret is unset).
 * - Strict 4 KB payload cap matching FLUX MQTT Protocol v1.
 * - Rejects wildcards, missing/undefined broker metadata, and spoofed payload device IDs.
 * - Phase 01 POC only: validates and acknowledges without writing production telemetry.
 */

export const MAX_WEBHOOK_BYTES = 4096;
export const MAX_METRIC_KEYS = 16;

// Allows isolated Phase 01 test/poc telemetry topics such as flux/test/device01/telemetry
const ALLOWED_TELEMETRY_TOPIC_RE = /^flux\/(test|poc)\/([a-zA-Z0-9_-]{2,64})\/telemetry$/;

export interface WebhookValidationSuccess {
  ok: true;
  status: 200;
  data: {
    success: true;
    mode: "phase01_poc";
    persisted: false;
    trusted_clientid: string;
    trusted_username: string;
    topic: string;
    topic_device_segment: string;
    metric_keys: string[];
    received_at: string;
  };
}

export interface WebhookValidationError {
  ok: false;
  status: 400 | 401 | 403 | 405 | 413 | 503;
  error: {
    code: string;
    message: string;
  };
}

export type WebhookValidationResult = WebhookValidationSuccess | WebhookValidationError;

/**
 * Constant-time string comparison to avoid timing side-channels on bearer secrets.
 */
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

export function extractWebhookToken(
  authorizationHeader: string | null,
  customSecretHeader: string | null
): string | null {
  if (customSecretHeader && customSecretHeader.trim()) {
    return customSecretHeader.trim();
  }
  if (authorizationHeader) {
    const match = /^Bearer\s+(.+)$/i.exec(authorizationHeader.trim());
    if (match?.[1]) {
      return match[1].trim();
    }
  }
  return null;
}

function isAllowedMetricValue(val: unknown): boolean {
  if (typeof val === "number") return Number.isFinite(val);
  if (typeof val === "boolean") return true;
  if (typeof val === "string") return val.length <= 256;
  return false;
}

export function validateEmqxWebhookRequest(params: {
  method: string;
  expectedSecret: string | undefined;
  authorizationHeader: string | null;
  customSecretHeader: string | null;
  rawBody: string;
}): WebhookValidationResult {
  if (params.method.toUpperCase() !== "POST") {
    return {
      ok: false,
      status: 405,
      error: { code: "METHOD_NOT_ALLOWED", message: "Only POST requests are supported." },
    };
  }

  const expectedSecret = params.expectedSecret?.trim();
  if (!expectedSecret || expectedSecret.length < 16) {
    return {
      ok: false,
      status: 503,
      error: {
        code: "WEBHOOK_NOT_CONFIGURED",
        message: "Webhook secret is not configured on the server.",
      },
    };
  }

  const token = extractWebhookToken(params.authorizationHeader, params.customSecretHeader);
  if (!token || !constantTimeEqual(token, expectedSecret)) {
    return {
      ok: false,
      status: 401,
      error: { code: "UNAUTHORIZED", message: "Invalid or missing webhook secret." },
    };
  }

  const byteLength = new TextEncoder().encode(params.rawBody).length;
  if (byteLength > MAX_WEBHOOK_BYTES) {
    return {
      ok: false,
      status: 413,
      error: {
        code: "PAYLOAD_TOO_LARGE",
        message: `Payload exceeds ${MAX_WEBHOOK_BYTES} byte limit.`,
      },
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

  const record = envelope as Record<string, unknown>;
  const clientid = typeof record.clientid === "string" ? record.clientid.trim() : "";
  const username = typeof record.username === "string" ? record.username.trim() : "";
  const topic = typeof record.topic === "string" ? record.topic.trim() : "";

  if (!clientid || !username || username === "undefined" || clientid === "undefined") {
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

  const topicMatch = ALLOWED_TELEMETRY_TOPIC_RE.exec(topic);
  if (!topicMatch || !topicMatch[2]) {
    return {
      ok: false,
      status: 403,
      error: {
        code: "UNTRUSTED_TOPIC",
        message: "Topic does not match allowed isolated Phase 01 POC telemetry namespace.",
      },
    };
  }

  const topicDeviceSegment = topicMatch[2];

  // Parse inner MQTT payload (EMQX may forward stringified JSON or parsed object)
  let telemetry: unknown = record.payload;
  if (typeof telemetry === "string") {
    try {
      telemetry = JSON.parse(telemetry);
    } catch {
      return {
        ok: false,
        status: 400,
        error: { code: "INVALID_TELEMETRY_PAYLOAD", message: "MQTT payload is not valid JSON." },
      };
    }
  }

  if (!telemetry || typeof telemetry !== "object" || Array.isArray(telemetry)) {
    return {
      ok: false,
      status: 400,
      error: {
        code: "INVALID_TELEMETRY_PAYLOAD",
        message: "Telemetry payload must be a JSON object.",
      },
    };
  }

  const telObj = telemetry as Record<string, unknown>;

  // Reject payload identity spoofing if a payload tries to claim a different device_id
  if (typeof telObj.device_id === "string" && telObj.device_id.trim() !== topicDeviceSegment) {
    return {
      ok: false,
      status: 403,
      error: {
        code: "IDENTITY_MISMATCH",
        message: "Payload device_id contradicts broker-authenticated topic segment.",
      },
    };
  }

  if (telObj.schema_version !== undefined && telObj.schema_version !== 1) {
    return {
      ok: false,
      status: 400,
      error: { code: "UNSUPPORTED_SCHEMA", message: "Only schema_version 1 is supported." },
    };
  }

  const values = telObj.values;
  if (!values || typeof values !== "object" || Array.isArray(values)) {
    return {
      ok: false,
      status: 400,
      error: { code: "MISSING_VALUES", message: "Telemetry payload must contain a values object." },
    };
  }

  const entries = Object.entries(values as Record<string, unknown>);
  if (entries.length === 0 || entries.length > MAX_METRIC_KEYS) {
    return {
      ok: false,
      status: 400,
      error: {
        code: "INVALID_VALUE_COUNT",
        message: `Telemetry values must contain between 1 and ${MAX_METRIC_KEYS} metrics.`,
      },
    };
  }

  for (const [key, val] of entries) {
    if (!/^[a-zA-Z0-9_]{1,40}$/.test(key) || !isAllowedMetricValue(val)) {
      return {
        ok: false,
        status: 400,
        error: {
          code: "INVALID_METRIC",
          message: `Invalid metric key or value for '${key}'.`,
        },
      };
    }
  }

  return {
    ok: true,
    status: 200,
    data: {
      success: true,
      mode: "phase01_poc",
      persisted: false,
      trusted_clientid: clientid,
      trusted_username: username,
      topic,
      topic_device_segment: topicDeviceSegment,
      metric_keys: entries.map(([k]) => k),
      received_at: new Date().toISOString(),
    },
  };
}
