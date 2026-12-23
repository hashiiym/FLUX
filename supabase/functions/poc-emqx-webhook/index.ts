import { validateEmqxWebhookRequest } from "./validator.ts";

Deno.serve(async (req: Request): Promise<Response> => {
  const rawBody = await req.text();
  const result = validateEmqxWebhookRequest({
    method: req.method,
    expectedSecret: Deno.env.get("FLUX_EMQX_WEBHOOK_SECRET"),
    authorizationHeader: req.headers.get("authorization"),
    customSecretHeader: req.headers.get("x-flux-webhook-secret"),
    rawBody,
  });

  if (!result.ok) {
    console.warn("[poc-emqx-webhook] rejected", {
      status: result.status,
      code: result.error.code,
    });
    return new Response(
      JSON.stringify({ success: false, error: result.error }),
      {
        status: result.status,
        headers: { "Content-Type": "application/json" },
      }
    );
  }

  // Log only redacted metadata (never secrets or tokens)
  console.info("[poc-emqx-webhook] accepted", {
    username: result.data.trusted_username,
    topic: result.data.topic,
    metrics: result.data.metric_keys.length,
  });

  return new Response(JSON.stringify(result.data), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
});
