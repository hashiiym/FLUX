import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import mqtt from "mqtt";
import {
  classifyWatchRevokeClose,
  evaluateAllowedSubscribe,
  evaluateDeniedConnect,
  evaluateDeniedPublish,
  evaluateDeniedSubscribe,
} from "./assertions.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const DEFAULT_HOST = "zc6ec5a1.aka.eu-central-1.emqxsl.com";
const DEFAULT_PORT = 8883;
const DEFAULT_TELEMETRY_TOPIC = "flux/test/device01/telemetry";
const DEFAULT_COMMAND_TOPIC = "flux/test/device01/commands";
const DEFAULT_UNAUTH_TELEMETRY_TOPIC = "flux/test/device02/telemetry";
const DEFAULT_UNAUTH_COMMAND_TOPIC = "flux/test/device02/commands";

/**
 * Loads local .env files if present and variables are not already set in process.env.
 * Never logs or exposes secret values.
 */
function loadLocalEnvFiles() {
  if (typeof process.loadEnvFile !== "function") return;
  const candidates = [
    path.resolve(__dirname, ".env"),
    path.resolve(__dirname, "..", ".env"),
  ];
  for (const filePath of candidates) {
    if (fs.existsSync(filePath)) {
      try {
        process.loadEnvFile(filePath);
      } catch {
        // Ignore malformed optional fallback files
      }
    }
  }
}

export function getConfig(env = process.env) {
  return {
    host: (env.EMQX_HOST || DEFAULT_HOST).trim(),
    port: Number(env.EMQX_PORT || DEFAULT_PORT),
    deviceUsername: (env.EMQX_DEVICE_USERNAME || "flux-test-device-01").trim(),
    devicePassword: (env.EMQX_DEVICE_PASSWORD || "").trim(),
    backendUsername: (env.EMQX_BACKEND_USERNAME || "flux-test-backend").trim(),
    backendPassword: (env.EMQX_BACKEND_PASSWORD || "").trim(),
    telemetryTopic: (env.EMQX_TELEMETRY_TOPIC || DEFAULT_TELEMETRY_TOPIC).trim(),
    commandTopic: (env.EMQX_COMMAND_TOPIC || DEFAULT_COMMAND_TOPIC).trim(),
    unauthorizedTelemetryTopic: (
      env.EMQX_UNAUTHORIZED_TELEMETRY_TOPIC || DEFAULT_UNAUTH_TELEMETRY_TOPIC
    ).trim(),
    unauthorizedCommandTopic: (
      env.EMQX_UNAUTHORIZED_COMMAND_TOPIC || DEFAULT_UNAUTH_COMMAND_TOPIC
    ).trim(),
    revokeDeviceUsername: (
      env.EMQX_REVOKE_DEVICE_USERNAME || "flux-test-device-revoke"
    ).trim(),
    revokeDevicePassword: (env.EMQX_REVOKE_DEVICE_PASSWORD || "").trim(),
    revokeTelemetryTopic: (
      env.EMQX_REVOKE_TELEMETRY_TOPIC || "flux/test/revoke/telemetry"
    ).trim(),
    caCertPath: (env.EMQX_CA_CERT_PATH || "").trim(),
    restApiUrl: (env.EMQX_REST_API_URL || "").trim(),
    restApiKey: (env.EMQX_REST_API_KEY || "").trim(),
    restApiSecret: (env.EMQX_REST_API_SECRET || "").trim(),
    webhookUrl: (env.FLUX_WEBHOOK_URL || "").trim(),
    webhookSecret: (env.FLUX_EMQX_WEBHOOK_SECRET || "").trim(),
  };
}

export function normalizeEmqxPublishUrl(rawUrl) {
  const trimmed = rawUrl.trim().replace(/\/+$/, "");
  if (trimmed.endsWith("/api/v5/publish")) return trimmed;
  if (trimmed.endsWith("/api/v5")) return `${trimmed}/publish`;
  return `${trimmed}/api/v5/publish`;
}

function getTlsOptions(caCertPath) {
  const opts = { rejectUnauthorized: true };
  if (caCertPath) {
    opts.ca = fs.readFileSync(caCertPath, "utf8");
  }
  return opts;
}

function connectClient({ host, port, username, password, clientId, tls }) {
  return new Promise((resolve, reject) => {
    const client = mqtt.connect(`mqtts://${host}:${port}`, {
      clientId,
      ...(username ? { username } : {}),
      ...(password ? { password } : {}),
      protocolVersion: 5,
      reconnectPeriod: 0,
      connectTimeout: 10000,
      ...tls,
    });

    let settled = false;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn(value);
    };

    const timer = setTimeout(() => {
      client.end(true);
      finish(reject, new Error("Connection timeout"));
    }, 11000);

    client.once("connect", () => finish(resolve, client));

    client.once("error", (err) => {
      client.end(true);
      finish(reject, err);
    });

    client.once("close", () => {
      finish(reject, new Error("Connection closed by broker before CONNACK"));
    });
  });
}

function subscribeRaw(client, topic, timeoutMs = 8000) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      resolve({ err: new Error(`Subscribe timeout for ${topic}`), granted: null, packet: null });
    }, timeoutMs);

    client.subscribe(topic, { qos: 1 }, (err, granted, packet) => {
      clearTimeout(timer);
      resolve({ err: err || null, granted: granted ?? null, packet: packet ?? null });
    });
  });
}

function publishRaw(client, topic, payload, timeoutMs = 8000) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      resolve({ err: new Error(`Publish timeout for ${topic}`), packet: null });
    }, timeoutMs);

    const body = typeof payload === "string" ? payload : JSON.stringify(payload);
    client.publish(topic, body, { qos: 1, retain: false }, (err, packet) => {
      clearTimeout(timer);
      resolve({ err: err || null, packet: packet ?? null });
    });
  });
}

async function subscribeAllowed(client, topic) {
  const raw = await subscribeRaw(client, topic);
  const verdict = evaluateAllowedSubscribe(raw);
  if (!verdict.passed) {
    throw new Error(verdict.reason);
  }
  return verdict;
}

async function assertSubscribeDenied(client, topic, label) {
  const raw = await subscribeRaw(client, topic);
  const verdict = evaluateDeniedSubscribe(raw);
  if (!verdict.passed) {
    throw new Error(`${label}: ${verdict.reason}`);
  }
  return verdict;
}

async function publishAllowed(client, topic, payload) {
  const raw = await publishRaw(client, topic, payload);
  if (raw.err) {
    throw new Error(`Allowed publish to ${topic} failed: ${raw.err.message}`);
  }
  if (typeof raw.packet?.reasonCode === "number" && raw.packet.reasonCode >= 128) {
    throw new Error(`Allowed publish to ${topic} rejected (reasonCode=${raw.packet.reasonCode})`);
  }
  return raw.packet;
}

async function assertPublishDenied(client, topic, payload, label) {
  const raw = await publishRaw(client, topic, payload);
  const verdict = evaluateDeniedPublish(raw);
  if (!verdict.passed) {
    throw new Error(`${label}: ${verdict.reason}`);
  }
  return verdict;
}

function waitForMessage(client, expectedTopic, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      client.removeListener("message", onMessage);
      reject(new Error(`Timed out waiting for message on ${expectedTopic}`));
    }, timeoutMs);

    function onMessage(topic, payload) {
      if (topic === expectedTopic) {
        clearTimeout(timer);
        client.removeListener("message", onMessage);
        resolve({ topic, payload: payload.toString("utf8") });
      }
    }

    client.on("message", onMessage);
  });
}

async function checkAnonymousRejection(cfg, tls) {
  console.log(`[1/7] Verifying TLS + anonymous rejection at mqtts://${cfg.host}:${cfg.port}...`);
  let anon = null;
  try {
    anon = await connectClient({
      host: cfg.host,
      port: cfg.port,
      clientId: `flux-poc-anon-${Date.now()}`,
      tls,
    });
    anon.end(true);
    throw new Error("Broker unexpectedly permitted an anonymous connection!");
  } catch (err) {
    if (err.message.includes("unexpectedly permitted")) {
      throw err;
    }
    const verdict = evaluateDeniedConnect(err);
    if (!verdict.passed) {
      throw new Error(verdict.reason);
    }
    console.log(`[PASS] Anonymous connection rejected over TLS (${verdict.message})`);
  }
}

async function checkRevokeReady(cfg, tls) {
  if (!cfg.revokeDevicePassword) {
    console.error("[MQTT-POC] Missing EMQX_REVOKE_DEVICE_PASSWORD for --check-revoke-ready.");
    process.exit(2);
  }
  console.log(
    `[REVOKE-PRE] Verifying disposable credential ${cfg.revokeDeviceUsername} before revocation...`
  );
  const client = await connectClient({
    host: cfg.host,
    port: cfg.port,
    username: cfg.revokeDeviceUsername,
    password: cfg.revokeDevicePassword,
    clientId: `${cfg.revokeDeviceUsername}-pre-${Date.now()}`,
    tls,
  });
  try {
    await publishAllowed(client, cfg.revokeTelemetryTopic, {
      schema_version: 1,
      message_id: `revoke-pre-${Date.now()}`,
      timestamp: new Date().toISOString(),
      values: { revoke_test: 1 },
    });
    console.log(
      `[PASS] Disposable ${cfg.revokeDeviceUsername} authenticated and published to ${cfg.revokeTelemetryTopic}`
    );

    const crossDeny = await assertPublishDenied(
      client,
      cfg.telemetryTopic,
      { cross_device: true },
      `Disposable ${cfg.revokeDeviceUsername} publish to ${cfg.telemetryTopic}`
    );
    console.log(
      `[PASS] Disposable ${cfg.revokeDeviceUsername} denied cross-topic publish to ${cfg.telemetryTopic} (reasonCode=${crossDeny.reasonCode})`
    );
  } finally {
    client.end(true);
  }
}

async function verifyRevokedDevice(cfg, tls) {
  if (!cfg.revokeDevicePassword) {
    console.error("[MQTT-POC] Missing EMQX_REVOKE_DEVICE_PASSWORD for --verify-revoked.");
    process.exit(2);
  }
  console.log(`[REVOCATION] Testing revoked disposable credentials for ${cfg.revokeDeviceUsername}...`);
  try {
    const client = await connectClient({
      host: cfg.host,
      port: cfg.port,
      username: cfg.revokeDeviceUsername,
      password: cfg.revokeDevicePassword,
      clientId: `${cfg.revokeDeviceUsername}-revoked-${Date.now()}`,
      tls,
    });
    client.end(true);
    console.error(`[FAIL] Revoked ${cfg.revokeDeviceUsername} was still permitted to connect.`);
    process.exit(1);
  } catch (err) {
    const verdict = evaluateDeniedConnect(err);
    if (!verdict.passed) {
      console.error(`[FAIL] ${verdict.reason}`);
      process.exit(1);
    }
    console.log(`[PASS] Revoked ${cfg.revokeDeviceUsername} rejected (${verdict.message})`);
  }
}

async function watchActiveRevocation(cfg, tls) {
  if (!cfg.revokeDevicePassword) {
    console.error("[MQTT-POC] Missing EMQX_REVOKE_DEVICE_PASSWORD for --watch-revoke.");
    process.exit(2);
  }
  console.log(`[WATCH-REVOKE] Connecting disposable ${cfg.revokeDeviceUsername} and holding session open for 45s...`);
  console.log("[WATCH-REVOKE] Delete/disable this user (and observe if administrative client kick is needed) in EMQX Console now.");
  const client = await connectClient({
    host: cfg.host,
    port: cfg.port,
    username: cfg.revokeDeviceUsername,
    password: cfg.revokeDevicePassword,
    clientId: `${cfg.revokeDeviceUsername}-watch-${Date.now()}`,
    tls,
  });

  await new Promise((resolve) => {
    let settled = false;
    let initiatedLocalClose = false;
    let disconnectPacket = null;
    let lastError = null;

    const finish = (outcome) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      client.removeListener("close", onClose);
      client.removeListener("disconnect", onDisconnect);
      client.removeListener("error", onError);

      if (outcome.brokerDisconnected) {
        console.log(`[PASS] ${outcome.message}`);
      } else {
        console.log(`[INFO] ${outcome.message}`);
      }
      resolve();
    };

    const onDisconnect = (packet) => {
      disconnectPacket = packet || {};
    };

    const onError = (err) => {
      lastError = err;
    };

    const onClose = () => {
      const outcome = classifyWatchRevokeClose({
        initiatedLocalClose,
        disconnectPacket,
        hadError: lastError,
      });
      finish(outcome);
    };

    client.on("disconnect", onDisconnect);
    client.on("error", onError);
    client.once("close", onClose);

    const timer = setTimeout(() => {
      initiatedLocalClose = true;
      const outcome = classifyWatchRevokeClose({
        initiatedLocalClose: true,
        disconnectPacket: null,
        hadError: null,
      });
      client.removeListener("close", onClose);
      client.end(true);
      finish(outcome);
    }, 45000);
  });
}

async function testRestPublish(cfg, listeningClient) {
  if (!cfg.restApiUrl || !cfg.restApiKey || !cfg.restApiSecret) {
    console.log("[7/7] EMQX REST publish skipped (EMQX_REST_API_URL / KEY / SECRET not set).");
    return "skipped";
  }

  const endpoint = normalizeEmqxPublishUrl(cfg.restApiUrl);
  const authHeader = Buffer.from(`${cfg.restApiKey}:${cfg.restApiSecret}`).toString("base64");
  const cmdId = `poc-rest-${Date.now()}`;
  const msgPromise = listeningClient
    ? waitForMessage(listeningClient, cfg.commandTopic, 8000)
    : null;

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Basic ${authHeader}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      topic: cfg.commandTopic,
      payload: JSON.stringify({
        schema_version: 1,
        command_id: cmdId,
        channel: "poc_led",
        value: true,
        issued_at: new Date().toISOString(),
      }),
      qos: 1,
      retain: false,
    }),
  });

  const text = await res.text();
  if (res.status !== 200 && res.status !== 202) {
    throw new Error(`EMQX REST publish failed: HTTP ${res.status} — ${text.slice(0, 200)}`);
  }

  console.log(`[PASS] EMQX REST API publish accepted (HTTP ${res.status})`);
  if (msgPromise) {
    const received = await msgPromise;
    if (!received.payload.includes(cmdId)) {
      throw new Error("Device received command on topic, but command_id did not match REST publish");
    }
    console.log(`[PASS] Device ${cfg.deviceUsername} received server REST command (${cmdId})`);
  }
  return "passed";
}

async function testWebhook(cfg) {
  if (!cfg.webhookUrl || !cfg.webhookSecret) {
    console.log("[WEBHOOK] Skipped (FLUX_WEBHOOK_URL / FLUX_EMQX_WEBHOOK_SECRET not set).");
    return "skipped";
  }

  console.log(`[WEBHOOK] Testing secured EMQX-to-Supabase webhook at ${cfg.webhookUrl}...`);

  // 1. Missing auth must return 401
  const unauthRes = await fetch(cfg.webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  if (unauthRes.status !== 401) {
    throw new Error(`Expected 401 for unauthenticated webhook request, got ${unauthRes.status}`);
  }
  console.log("[PASS] Webhook rejected unauthenticated request (HTTP 401)");

  // 2. Wrong secret must return 401
  const badAuthRes = await fetch(cfg.webhookUrl, {
    method: "POST",
    headers: {
      Authorization: "Bearer invalid-secret-token",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({}),
  });
  if (badAuthRes.status !== 401) {
    throw new Error(`Expected 401 for invalid webhook secret, got ${badAuthRes.status}`);
  }
  console.log("[PASS] Webhook rejected invalid bearer token (HTTP 401)");

  // 3. Spoofed payload device_id must return 403
  const spoofRes = await fetch(cfg.webhookUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.webhookSecret}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      clientid: cfg.deviceUsername,
      username: cfg.deviceUsername,
      topic: cfg.telemetryTopic,
      payload: {
        schema_version: 1,
        device_id: "device99",
        values: { temperature: 27.4 },
      },
    }),
  });
  if (spoofRes.status !== 403) {
    throw new Error(`Expected 403 for spoofed payload device_id, got ${spoofRes.status}`);
  }
  console.log("[PASS] Webhook rejected spoofed payload device_id (HTTP 403)");

  // 4. Oversized payload (> 4096 bytes) must return 413
  const oversizedRes = await fetch(cfg.webhookUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.webhookSecret}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      clientid: cfg.deviceUsername,
      username: cfg.deviceUsername,
      topic: cfg.telemetryTopic,
      payload: { schema_version: 1, values: { note: "x".repeat(4200) } },
    }),
  });
  if (oversizedRes.status !== 413) {
    throw new Error(`Expected 413 for oversized webhook payload, got ${oversizedRes.status}`);
  }
  console.log("[PASS] Webhook rejected oversized payload > 4 KB (HTTP 413)");

  // 5. Authenticated valid EMQX metadata payload must return 200 (persisted=false)
  const validRes = await fetch(cfg.webhookUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.webhookSecret}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      clientid: cfg.deviceUsername,
      username: cfg.deviceUsername,
      topic: cfg.telemetryTopic,
      payload: JSON.stringify({
        schema_version: 1,
        message_id: `webhook-poc-${Date.now()}`,
        timestamp: new Date().toISOString(),
        values: { temperature: 27.4, poc_ping: 1 },
      }),
    }),
  });
  const validBody = await validRes.json();
  if (!validRes.ok || !validBody.success || validBody.persisted !== false) {
    throw new Error(`Webhook valid payload failed: HTTP ${validRes.status} ${JSON.stringify(validBody)}`);
  }
  console.log("[PASS] Webhook accepted authenticated EMQX metadata payload (persisted=false)");
  return "passed";
}

async function run() {
  loadLocalEnvFiles();
  const cfg = getConfig();
  const tls = getTlsOptions(cfg.caCertPath);
  const args = new Set(process.argv.slice(2));

  if (args.has("--check-anonymous")) {
    await checkAnonymousRejection(cfg, tls);
    return;
  }

  if (args.has("--check-revoke-ready")) {
    await checkRevokeReady(cfg, tls);
    return;
  }

  if (args.has("--verify-revoked")) {
    await verifyRevokedDevice(cfg, tls);
    return;
  }

  if (args.has("--watch-revoke")) {
    await watchActiveRevocation(cfg, tls);
    return;
  }

  if (args.has("--test-webhook")) {
    await testWebhook(cfg);
    return;
  }

  if (args.has("--check-rest")) {
    await testRestPublish(cfg, null);
    return;
  }

  if (!cfg.devicePassword || !cfg.backendPassword) {
    console.error(
      "[MQTT-POC] NOT CONFIGURED. Set EMQX_DEVICE_PASSWORD and EMQX_BACKEND_PASSWORD in tools/mqtt-poc/.env (or tools/.env)."
    );
    console.error(
      "[MQTT-POC] Tip: Run with --check-anonymous to verify TLS + anonymous denial without device passwords."
    );
    process.exit(2);
  }

  // 1. Anonymous denial over TLS
  await checkAnonymousRejection(cfg, tls);

  // 2. Connect device & backend clients over MQTTS (MQTT 5.0)
  console.log(`[2/7] Connecting ${cfg.deviceUsername} and ${cfg.backendUsername} over MQTTS...`);
  const deviceClient = await connectClient({
    host: cfg.host,
    port: cfg.port,
    username: cfg.deviceUsername,
    password: cfg.devicePassword,
    clientId: `${cfg.deviceUsername}-poc-${Date.now()}`,
    tls,
  });

  const backendClient = await connectClient({
    host: cfg.host,
    port: cfg.port,
    username: cfg.backendUsername,
    password: cfg.backendPassword,
    clientId: `${cfg.backendUsername}-poc-${Date.now()}`,
    tls,
  });
  console.log("[PASS] Both MQTT 5.0 TLS clients authenticated");

  let restStatus = "skipped";
  let webhookStatus = "skipped";

  try {
    // 3. Device-to-backend telemetry delivery
    console.log(`[3/7] Verifying telemetry delivery (${cfg.telemetryTopic})...`);
    await subscribeAllowed(backendClient, cfg.telemetryTopic);
    const telemetryWait = waitForMessage(backendClient, cfg.telemetryTopic);
    const telemetryMsgId = `poc-tel-${Date.now()}`;
    await publishAllowed(deviceClient, cfg.telemetryTopic, {
      schema_version: 1,
      message_id: telemetryMsgId,
      timestamp: new Date().toISOString(),
      values: { temperature: 26.8, humidity: 58.2 },
    });
    const deliveredTel = await telemetryWait;
    if (!deliveredTel.payload.includes(telemetryMsgId)) {
      throw new Error("Backend telemetry payload mismatch");
    }
    console.log("[PASS] Device-to-backend telemetry delivered");

    // 4. Backend-to-device command delivery
    console.log(`[4/7] Verifying command delivery (${cfg.commandTopic})...`);
    await subscribeAllowed(deviceClient, cfg.commandTopic);
    const cmdWait = waitForMessage(deviceClient, cfg.commandTopic);
    const cmdId = `poc-cmd-${Date.now()}`;
    await publishAllowed(backendClient, cfg.commandTopic, {
      schema_version: 1,
      command_id: cmdId,
      channel: "led",
      value: true,
      issued_at: new Date().toISOString(),
    });
    const deliveredCmd = await cmdWait;
    if (!deliveredCmd.payload.includes(cmdId)) {
      throw new Error("Device command payload mismatch");
    }
    console.log("[PASS] Backend-to-device command delivered");

    // 5. Wildcard subscription rejection (MQTT 5.0 reason code 135)
    console.log("[5/7] Verifying wildcard '#' subscription denial...");
    const wildcardDenial = await assertSubscribeDenied(
      deviceClient,
      "#",
      "Wildcard '#' subscribe"
    );
    console.log(`[PASS] Wildcard '#' rejected (${wildcardDenial.message}, reasonCode=${wildcardDenial.reasonCode})`);

    // 6. Unauthorized command publish & cross-device telemetry/command denials
    console.log("[6/7] Verifying unauthorized command publish & cross-device denials...");
    const crossCmdDenial = await assertSubscribeDenied(
      deviceClient,
      cfg.unauthorizedCommandTopic,
      "Cross-device command subscribe"
    );
    console.log(
      `[PASS] Cross-device command subscribe rejected (${crossCmdDenial.message}, reasonCode=${crossCmdDenial.reasonCode})`
    );

    const unauthCmdPubDenial = await assertPublishDenied(
      deviceClient,
      cfg.commandTopic,
      { unauthorized: true },
      "Device publish to command topic"
    );
    console.log(
      `[PASS] Unauthorized command publish rejected (${unauthCmdPubDenial.message}, reasonCode=${unauthCmdPubDenial.reasonCode})`
    );

    const crossTelPubDenial = await assertPublishDenied(
      deviceClient,
      cfg.unauthorizedTelemetryTopic,
      { spoofed: true },
      "Cross-device telemetry publish"
    );
    console.log(
      `[PASS] Cross-device telemetry publish rejected (${crossTelPubDenial.message}, reasonCode=${crossTelPubDenial.reasonCode})`
    );

    // 7. Server-side EMQX REST publish & optional webhook test
    console.log("[7/7] Checking server-side EMQX REST publish...");
    restStatus = await testRestPublish(cfg, deviceClient);
    webhookStatus = await testWebhook(cfg);

    console.log(
      `[SUMMARY] TLS+Anon=PASS | Auth=PASS | Telemetry=PASS | Command=PASS | WildcardDeny=PASS(${wildcardDenial.reasonCode}) | CrossDeviceSubDeny=PASS(${crossCmdDenial.reasonCode}) | UnauthCmdPubDeny=PASS(${unauthCmdPubDenial.reasonCode}) | CrossTelPubDeny=PASS(${crossTelPubDenial.reasonCode}) | REST=${restStatus.toUpperCase()} | Webhook=${webhookStatus.toUpperCase()}`
    );
  } finally {
    deviceClient.end(true);
    backendClient.end(true);
  }
}

if (
  import.meta.url === `file://${process.argv[1]?.replace(/\\/g, "/")}` ||
  process.argv[1]?.endsWith("verify-mqtt-poc.mjs")
) {
  run().catch((err) => {
    console.error(`[FAIL] ${err.message}`);
    process.exit(1);
  });
}
