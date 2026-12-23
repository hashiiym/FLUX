# FLUX Phase 01 — Isolated EMQX-to-Supabase Webhook (`poc-emqx-webhook`)

This Supabase Edge Function validates authenticated HTTP forwarding from EMQX Cloud Serverless on isolated Phase 01 test topics (`flux/test/{device}/telemetry` or `flux/poc/{device}/telemetry`) **without writing to production tables**.

## 1. Deploy Edge Function & Set Secret

`supabase/config.toml` already sets `project_id = "moqgxqtnbjxplapkuwxl"` and `[functions.poc-emqx-webhook] verify_jwt = false`.

```bash
# Authenticate Supabase CLI once in your terminal
npx supabase login

# Link project (if prompted)
npx supabase link --project-ref moqgxqtnbjxplapkuwxl

# Set FLUX_EMQX_WEBHOOK_SECRET using the generated value stored in tools/.env (never print/commit it)
npx supabase secrets set --env-file tools/.env

# Or set only the webhook secret explicitly:
# npx supabase secrets set FLUX_EMQX_WEBHOOK_SECRET="<value-from-tools/.env>"

# Deploy Edge Function
npx supabase functions deploy poc-emqx-webhook --no-verify-jwt
```

Your webhook endpoint will be:
`https://moqgxqtnbjxplapkuwxl.supabase.co/functions/v1/poc-emqx-webhook`

## 2. Configure EMQX Cloud Serverless Data Integration

1. Open **EMQX Cloud Console → Deployment → Data Integration**.
2. Create an **HTTP Server** connector:
   - **URL:** `https://moqgxqtnbjxplapkuwxl.supabase.co/functions/v1/poc-emqx-webhook`
   - **Method:** `POST`
   - **Headers:**
     - `Content-Type`: `application/json`
     - `Authorization`: `Bearer <FLUX_EMQX_WEBHOOK_SECRET from tools/.env>`
3. Create a **Rule** with SQL:
   ```sql
   SELECT
     clientid,
     username,
     topic,
     payload
   FROM
     "flux/test/+/telemetry"
   ```
4. Attach an **HTTP Server Action** with Request Body Template:
   ```json
   {
     "clientid": "${clientid}",
     "username": "${username}",
     "topic": "${topic}",
     "payload": ${payload}
   }
   ```
   *(If EMQX wraps `${payload}` as a quoted string `"${payload}"`, the webhook handles both raw JSON objects and JSON strings safely.)*

## 3. Validate End-to-End

1. Add `FLUX_WEBHOOK_URL` and `FLUX_EMQX_WEBHOOK_SECRET` to `tools/mqtt-poc/.env`.
2. Run:
   ```bash
   node --env-file=tools/mqtt-poc/.env tools/mqtt-poc/verify-mqtt-poc.mjs --test-webhook
   ```
3. Publish a canonical FLUX MQTT Protocol v1 message from `flux-test-device-01` to `flux/test/device01/telemetry` (note that readings must be nested inside `"values"`):
   ```json
   {
     "schema_version": 1,
     "message_id": "flux-webhook-001",
     "timestamp": "2026-12-23T15:34:00Z",
     "values": {
       "temperature": 32.5,
       "humidity": 68
     }
   }
   ```
4. Verify `200` (`accepted`) invocations in **Supabase Dashboard → Edge Functions → poc-emqx-webhook → Logs**.
