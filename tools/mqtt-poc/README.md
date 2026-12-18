# FLUX Phase 01 — Isolated EMQX Cloud Serverless POC Verification

This directory validates EMQX Cloud Serverless security capabilities on **isolated test topics** (`flux/poc/devices/...`) with **no production persistence** and **$0 spend limit**.

## Required Checks
1. **EMQX Serverless zero-spend setup**: Confirm deployment spend limit is set to `$0`.
2. **TLS verification**: Connects over `mqtts://` port `8883` with `rejectUnauthorized: true`.
3. **Anonymous denial**: Confirms broker rejects unauthenticated connections.
4. **Username-bound deny-by-default ACLs**:
   - Device A can publish to `flux/poc/devices/{deviceA}/telemetry` and subscribe to `flux/poc/devices/{deviceA}/commands`.
   - Device A is denied publishing to `flux/poc/devices/{deviceB}/telemetry`, subscribing to `flux/poc/devices/{deviceB}/commands`, or subscribing to `#`.
5. **Server-side REST publish**: Publishes a test command payload via EMQX Cloud REST API and verifies delivery to Device A.
6. **HTTP forwarding rule**: Configured in EMQX Cloud Data Integration to forward `flux/poc/devices/+/telemetry` with trusted broker metadata (`username`, `clientid`, `topic`) and shared bearer/HMAC header to a test webhook receiver.
7. **Credential revocation**: Disable/delete Device A in EMQX Authentication, then run with `--verify-revoked` (and observe active session kick behavior).

## Usage

```bash
cd tools/mqtt-poc
npm install
# Copy and fill local .env (ignored by git)
node --env-file=.env verify-mqtt-poc.mjs
# After revoking Device A credentials in EMQX Cloud:
node --env-file=.env verify-mqtt-poc.mjs --verify-revoked
```

## Required Environment Variables (Local `.env` only, never commit)
- `EMQX_HOST` (e.g., `xxxxx.ala.us-east-1.emqxsl.com`)
- `EMQX_PORT=8883`
- `EMQX_DEVICE_A_ID`
- `EMQX_DEVICE_A_USERNAME`
- `EMQX_DEVICE_A_PASSWORD`
- `EMQX_DEVICE_B_ID`
- `EMQX_DEVICE_B_USERNAME`
- `EMQX_DEVICE_B_PASSWORD`
- Optional `EMQX_CA_CERT_PATH` (if testing custom/downloaded EMQX CA cert)
- Optional REST publish test: `EMQX_REST_API_URL`, `EMQX_REST_API_KEY`, `EMQX_REST_API_SECRET`
