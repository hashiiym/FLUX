import { z } from "zod";

const emqxRestEnvSchema = z.object({
  EMQX_REST_API_URL: z
    .string()
    .url()
    .refine((url) => url.startsWith("https://"), {
      message: "EMQX_REST_API_URL must use HTTPS.",
    }),
  EMQX_REST_API_KEY: z.string().min(4),
  EMQX_REST_API_SECRET: z.string().min(8),
});

export const emqxPublishInputSchema = z.object({
  topic: z
    .string()
    .trim()
    .min(1)
    .max(256)
    .refine((topic) => !topic.includes("+") && !topic.includes("#"), {
      message: "Wildcards are not allowed when publishing commands.",
    }),
  payload: z.union([z.string().min(1), z.record(z.unknown())]),
  qos: z.union([z.literal(0), z.literal(1)]).default(1),
  // Commands must never be retained on the broker
  retain: z.literal(false).default(false),
});

export interface EmqxRestConfig {
  endpointUrl: string;
  basicAuthHeader: string;
}

export type EmqxPublishResult =
  | {
      success: true;
      status: 200 | 202;
      messageId: string | null;
      noMatchingSubscribers: boolean;
    }
  | {
      success: false;
      status: number;
      code:
        | "NOT_CONFIGURED"
        | "VALIDATION_ERROR"
        | "CLIENT_CONTEXT_FORBIDDEN"
        | "BROKER_UNAUTHORIZED"
        | "BROKER_ERROR";
      message: string;
    };

export function normalizeEmqxPublishEndpoint(baseOrFullUrl: string): string {
  const trimmed = baseOrFullUrl.trim().replace(/\/+$/, "");
  if (trimmed.endsWith("/api/v5/publish")) return trimmed;
  if (trimmed.endsWith("/api/v5")) return `${trimmed}/publish`;
  return `${trimmed}/api/v5/publish`;
}

export function getEmqxRestConfig(
  env: Record<string, string | undefined> = process.env
): EmqxRestConfig | null {
  const parsed = emqxRestEnvSchema.safeParse({
    EMQX_REST_API_URL: env.EMQX_REST_API_URL?.trim(),
    EMQX_REST_API_KEY: env.EMQX_REST_API_KEY?.trim(),
    EMQX_REST_API_SECRET: env.EMQX_REST_API_SECRET?.trim(),
  });

  if (!parsed.success) {
    return null;
  }

  const credentials = Buffer.from(
    `${parsed.data.EMQX_REST_API_KEY}:${parsed.data.EMQX_REST_API_SECRET}`
  ).toString("base64");

  return {
    endpointUrl: normalizeEmqxPublishEndpoint(parsed.data.EMQX_REST_API_URL),
    basicAuthHeader: `Basic ${credentials}`,
  };
}

export async function publishViaEmqxRestApi(
  rawInput: unknown,
  options?: {
    env?: Record<string, string | undefined>;
    fetchImpl?: typeof fetch;
  }
): Promise<EmqxPublishResult> {
  if (typeof window !== "undefined") {
    return {
      success: false,
      status: 403,
      code: "CLIENT_CONTEXT_FORBIDDEN",
      message: "EMQX REST publish is strictly server-side.",
    };
  }

  const config = getEmqxRestConfig(options?.env);
  if (!config) {
    return {
      success: false,
      status: 503,
      code: "NOT_CONFIGURED",
      message: "EMQX REST API credentials are not configured on the server.",
    };
  }

  const parsed = emqxPublishInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      success: false,
      status: 400,
      code: "VALIDATION_ERROR",
      message: parsed.error.issues[0]?.message ?? "Invalid EMQX publish input.",
    };
  }

  const serializedPayload =
    typeof parsed.data.payload === "string"
      ? parsed.data.payload
      : JSON.stringify(parsed.data.payload);

  if (Buffer.byteLength(serializedPayload, "utf8") > 4096) {
    return {
      success: false,
      status: 400,
      code: "VALIDATION_ERROR",
      message: "Command payload exceeds 4096 byte limit.",
    };
  }

  const fetchFn = options?.fetchImpl ?? fetch;

  try {
    const response = await fetchFn(config.endpointUrl, {
      method: "POST",
      headers: {
        Authorization: config.basicAuthHeader,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        topic: parsed.data.topic,
        payload: serializedPayload,
        qos: parsed.data.qos,
        retain: false,
      }),
    });

    const data = (await response.json().catch(() => ({}))) as {
      id?: string;
      reason_code?: number;
      message?: string;
    };

    if (response.status === 200) {
      return {
        success: true,
        status: 200,
        messageId: typeof data.id === "string" ? data.id : null,
        noMatchingSubscribers: false,
      };
    }

    if (response.status === 202) {
      return {
        success: true,
        status: 202,
        messageId: null,
        noMatchingSubscribers: true,
      };
    }

    if (response.status === 401 || response.status === 403) {
      return {
        success: false,
        status: response.status,
        code: "BROKER_UNAUTHORIZED",
        message: "EMQX REST API credentials were rejected.",
      };
    }

    return {
      success: false,
      status: response.status,
      code: "BROKER_ERROR",
      message: `EMQX REST publish failed with HTTP ${response.status}.`,
    };
  } catch {
    return {
      success: false,
      status: 503,
      code: "BROKER_ERROR",
      message: "Unable to reach EMQX REST API endpoint.",
    };
  }
}
