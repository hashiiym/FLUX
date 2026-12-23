# FLUX Phase 01 — Isolated EMQX Cloud Serverless POC Verification

This directory validates EMQX Cloud Serverless security capabilities on **isolated test topics** with **no production persistence** and **$0 spend limit**.

## Aligned Broker Configuration (Verified Manually 2026-12-23)
- **Host:** `zc6ec5a1.aka.eu-central-1.emqxsl.com`
- **Port / Protocol:** `8883` (`mqtts`, TLS, MQTT `5.0`)
- **Device username:** `flux-test-device-01`
- **Backend username:** `flux-test-backend`
- **Telemetry topic:** `flux/test/device01/telemetry`
- **Command topic:** `flux/test/device01/commands`

## Checks Covered
1. **TLS + Anonymous denial** (`--check-anonymous` can run without passwords).
2. **Client authentication** for `flux-test-device-01` and `flux-test-backend`.
3. **Device-to-backend telemetry** delivery on `flux/test/device01/telemetry`.
4. **Backend-to-device command** delivery on `flux/test/device01/commands`.
5. **Wildcard `#` rejection** (MQTT 5.0 reason code `135` Not authorized).
6. **Unauthorized command publish & cross-device telemetry/command denial**.
7. **Server-side EMQX REST API publish** (`POST /api/v5/publish`, optional `--check-rest`).
8. **Secured EMQX-to-Supabase webhook test** (optional `--test-webhook`).
9. **Credential revocation & active session behavior** (`--watch-revoke` and `--verify-revoked`).

## Usage

```bash
cd tools/mqtt-poc
npm install
cp .env.example .env
# Fill EMQX_DEVICE_PASSWORD and EMQX_BACKEND_PASSWORD in tools/mqtt-poc/.env (gitignored)

# 1. Verify TLS + anonymous denial (no passwords needed):
node verify-mqtt-poc.mjs --check-anonymous

# 2. Run full MQTT + optional REST/webhook suite:
node --env-file=.env verify-mqtt-poc.mjs

# 3. Test disposable credential revocation (never revokes flux-test-device-01):
#    a) Confirm flux-test-device-revoke connects & publishes to flux/test/revoke/telemetry:
node --env-file=.env verify-mqtt-poc.mjs --check-revoke-ready
#    b) Watch active session behavior while deleting/kicking flux-test-device-revoke in EMQX Console:
node --env-file=.env verify-mqtt-poc.mjs --watch-revoke
#    c) Confirm reconnection is rejected after revocation:
node --env-file=.env verify-mqtt-poc.mjs --verify-revoked
```
