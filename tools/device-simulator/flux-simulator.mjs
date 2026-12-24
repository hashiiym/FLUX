#!/usr/bin/env node
import crypto from "node:crypto";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

function loadMqtt() {
  for (const candidate of [
    "mqtt",
    "../mqtt-poc/node_modules/mqtt",
    "../../apps/web/node_modules/mqtt",
  ]) {
    try {
      return require(candidate);
    } catch {
      // try next location
    }
  }
  throw new Error(
    "Unable to resolve 'mqtt' package. Run npm --prefix apps/web install or npm --prefix tools/mqtt-poc install."
  );
}

const mqtt = loadMqtt();

export const MIN_INTERVAL_SECONDS = 10;
export const MAX_INTERVAL_SECONDS = 86400;

export function clampIntervalSeconds(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 15;
  return Math.min(MAX_INTERVAL_SECONDS, Math.max(MIN_INTERVAL_SECONDS, Math.round(n)));
}

export function parseCliArgs(argv, env = process.env) {
  const opts = {
    host: env.FLUX_MQTT_BROKER_HOST || env.EMQX_HOST || "zc6ec5a1.aka.eu-central-1.emqxsl.com",
    port: Number(env.FLUX_MQTT_BROKER_PORT || env.EMQX_PORT || 8883),
    deviceId: env.FLUX_SIM_DEVICE_ID || "",
    username: env.FLUX_SIM_USERNAME || "",
    password: env.FLUX_SIM_PASSWORD || "",
    intervalSeconds: clampIntervalSeconds(env.FLUX_SIM_INTERVAL_SECONDS || 15),
    maxCount: Infinity,
    lwtTest: false,
    failCommands: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--host" && argv[i + 1]) opts.host = argv[++i];
    else if (arg === "--port" && argv[i + 1]) opts.port = Number(argv[++i]);
    else if (arg === "--device-id" && argv[i + 1]) opts.deviceId = argv[++i];
    else if (arg === "--username" && argv[i + 1]) opts.username = argv[++i];
    else if (arg === "--password" && argv[i + 1]) opts.password = argv[++i];
    else if (arg === "--interval" && argv[i + 1]) opts.intervalSeconds = clampIntervalSeconds(argv[++i]);
    else if (arg === "--count" && argv[i + 1]) opts.maxCount = Math.max(1, Number(argv[++i]));
    else if (arg === "--lwt-test") opts.lwtTest = true;
    else if (arg === "--fail-commands") opts.failCommands = true;
    else if (arg === "--help" || arg === "-h") opts.help = true;
  }

  return opts;
}

function buildTopics(deviceId) {
  const base = `flux/v1/devices/${deviceId}`;
  return {
    telemetry: `${base}/telemetry`,
    status: `${base}/status`,
    commands: `${base}/commands`,
    ack: `${base}/ack`,
    logs: `${base}/logs`,
  };
}

function printHelp() {
  console.log(`FLUX Virtual Device Simulator (MQTTS TLS port 8883, interval >= ${MIN_INTERVAL_SECONDS}s)

Usage:
  node tools/device-simulator/flux-simulator.mjs \\
    --device-id <UUID> \\
    --username <flux_dev_...> \\
    --password <MQTT_PASSWORD> \\
    [--interval 15] [--count 1] [--lwt-test] [--fail-commands]

Note: Interval values below ${MIN_INTERVAL_SECONDS}s are automatically clamped to ${MIN_INTERVAL_SECONDS}s to protect free-tier quotas.
`);
}

export async function runSimulator(opts) {
  if (!opts.deviceId || !opts.username || !opts.password) {
    throw new Error("Missing --device-id, --username, or --password (or FLUX_SIM_* env vars).");
  }

  const topics = buildTopics(opts.deviceId);
  const brokerUrl = `mqtts://${opts.host}:${opts.port}`;
  const seenCommandIds = new Set();
  let ledState = false;
  let seq = 0;

  console.log(`[SIMULATED] Connecting ${opts.username} (${opts.deviceId}) -> ${brokerUrl}`);
  console.log(`[SIMULATED] Publish interval: ${opts.intervalSeconds}s (minimum ${MIN_INTERVAL_SECONDS}s)`);

  const client = mqtt.connect(brokerUrl, {
    clientId: `flux-sim-cli-${opts.deviceId.slice(0, 8)}-${crypto.randomBytes(2).toString("hex")}`,
    username: opts.username,
    password: opts.password,
    protocolVersion: 5,
    rejectUnauthorized: true,
    clean: true,
    keepalive: 30,
    will: {
      topic: topics.status,
      payload: JSON.stringify({
        schema_version: 1,
        status: "offline",
        simulated: true,
      }),
      qos: 1,
      retain: false,
    },
  });

  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("MQTTS connect timed out")), 10000);
    client.once("connect", () => {
      clearTimeout(t);
      resolve();
    });
    client.once("error", (err) => {
      clearTimeout(t);
      reject(err);
    });
  });

  await new Promise((resolve, reject) => {
    client.subscribe(topics.commands, { qos: 1 }, (err, granted) => {
      if (err) return reject(err);
      const code = granted?.[0]?.qos ?? 128;
      if (code >= 128) return reject(new Error(`Command subscribe rejected (${code})`));
      resolve();
    });
  });

  // Publish online status
  await new Promise((resolve, reject) => {
    client.publish(
      topics.status,
      JSON.stringify({
        schema_version: 1,
        status: "online",
        timestamp: new Date().toISOString(),
        simulated: true,
      }),
      { qos: 1 },
      (err) => (err ? reject(err) : resolve())
    );
  });
  console.log(`[SIMULATED] Published ONLINE status -> ${topics.status}`);

  // Handle incoming actuator commands with expiry & deduplication
  client.on("message", (topic, buf) => {
    if (topic !== topics.commands) return;
    let doc;
    try {
      doc = JSON.parse(buf.toString("utf8"));
    } catch {
      console.warn("[SIMULATED] Ignoring malformed command JSON");
      return;
    }

    const commandId = typeof doc.command_id === "string" ? doc.command_id : "";
    if (!commandId) return;

    if (seenCommandIds.has(commandId)) {
      console.log(`[SIMULATED] Duplicate command ignored: ${commandId}`);
      return;
    }
    seenCommandIds.add(commandId);
    if (seenCommandIds.size > 64) {
      const oldest = seenCommandIds.values().next().value;
      if (oldest) seenCommandIds.delete(oldest);
    }

    const nowMs = Date.now();
    const expiresMs = typeof doc.expires_at === "string" ? Date.parse(doc.expires_at) : NaN;
    if (Number.isFinite(expiresMs) && expiresMs < nowMs) {
      const expiredAck = JSON.stringify({
        schema_version: 1,
        command_id: commandId,
        status: "rejected",
        timestamp: new Date().toISOString(),
        message: "Simulated command expired before delivery",
      });
      client.publish(topics.ack, expiredAck, { qos: 1 });
      console.log(`[SIMULATED] Rejected expired command ${commandId}`);
      return;
    }

    if (opts.failCommands) {
      const failAck = JSON.stringify({
        schema_version: 1,
        command_id: commandId,
        status: "failed",
        timestamp: new Date().toISOString(),
        message: "Simulated actuator execution failure (--fail-commands)",
      });
      client.publish(topics.ack, failAck, { qos: 1 });
      console.log(`[SIMULATED] Reported FAILED ACK for ${commandId}`);
      return;
    }

    if (doc.channel === "led" && typeof doc.value === "boolean") {
      ledState = doc.value;
    }

    const okAck = JSON.stringify({
      schema_version: 1,
      command_id: commandId,
      status: "acknowledged",
      timestamp: new Date().toISOString(),
      message: `Simulated actuator applied ${doc.channel}=${String(doc.value)}`,
    });
    client.publish(topics.ack, okAck, { qos: 1 });
    console.log(`[SIMULATED] Applied command ${commandId} (${doc.channel}=${String(doc.value)}) -> ACK`);
  });

  const publishTelemetryOnce = async () => {
    seq += 1;
    const temperature = Number((24.5 + Math.sin(seq * 0.45) * 2.2).toFixed(2));
    const humidity = Math.round(54 + Math.cos(seq * 0.3) * 8);
    const rssiDbm = Math.round(-44 + Math.sin(seq * 0.7) * 6);
    const msgId = `sim-${crypto.randomBytes(3).toString("hex")}-${String(seq).padStart(4, "0")}`;

    const payload = JSON.stringify({
      schema_version: 1,
      message_id: msgId,
      timestamp: new Date().toISOString(),
      simulated: true,
      values: {
        temperature,
        humidity,
        rssi_dbm: rssiDbm,
        led: ledState,
      },
    });

    await new Promise((resolve, reject) => {
      client.publish(topics.telemetry, payload, { qos: 1 }, (err) =>
        err ? reject(err) : resolve()
      );
    });
    console.log(`[SIMULATED] Published ${msgId} -> temperature=${temperature}, humidity=${humidity}, rssi_dbm=${rssiDbm}`);
  };

  await publishTelemetryOnce();

  if (opts.lwtTest) {
    console.log("[SIMULATED] --lwt-test active: forcing abrupt socket destruction so EMQX emits LWT offline...");
    await new Promise((r) => setTimeout(r, 800));
    if (client.stream && typeof client.stream.destroy === "function") {
      client.stream.destroy();
    } else {
      client.end(true);
    }
    return { publishedCount: seq, mode: "lwt_abrupt_disconnect" };
  }

  if (opts.maxCount <= 1) {
    await new Promise((r) => setTimeout(r, 600));
    await new Promise((resolve) => {
      client.publish(
        topics.status,
        JSON.stringify({
          schema_version: 1,
          status: "offline",
          timestamp: new Date().toISOString(),
          simulated: true,
        }),
        { qos: 1 },
        () => client.end(false, {}, () => resolve())
      );
    });
    return { publishedCount: seq, mode: "single_shot" };
  }

  await new Promise((resolve) => {
    const timer = setInterval(async () => {
      if (seq >= opts.maxCount) {
        clearInterval(timer);
        client.end(false, {}, () => resolve());
        return;
      }
      try {
        await publishTelemetryOnce();
        if (seq >= opts.maxCount) {
          clearInterval(timer);
          client.end(false, {}, () => resolve());
        }
      } catch (err) {
        console.error("[SIMULATED] Publish error:", err?.message || err);
      }
    }, opts.intervalSeconds * 1000);

    process.once("SIGINT", () => {
      clearInterval(timer);
      client.end(false, {}, () => resolve());
    });
  });

  return { publishedCount: seq, mode: "continuous" };
}

const isEntrypoint =
  typeof process !== "undefined" &&
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/").split("/").pop());

if (isEntrypoint) {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    process.exit(0);
  }
  runSimulator(opts)
    .then((res) => {
      console.log(`[SIMULATED] Completed cleanly (${res.publishedCount} packets, mode=${res.mode}).`);
      process.exit(0);
    })
    .catch((err) => {
      console.error("[SIMULATED] Fatal error:", err?.message || err);
      process.exit(1);
    });
}
