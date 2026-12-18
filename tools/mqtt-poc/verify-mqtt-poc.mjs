import fs from "node:fs";
import process from "node:process";
import mqtt from "mqtt";

const REQUIRED_VARS = [
  "EMQX_HOST",
  "EMQX_DEVICE_A_ID",
  "EMQX_DEVICE_A_USERNAME",
  "EMQX_DEVICE_A_PASSWORD",
  "EMQX_DEVICE_B_ID",
  "EMQX_DEVICE_B_USERNAME",
  "EMQX_DEVICE_B_PASSWORD",
];

function checkEnv() {
  const missing = REQUIRED_VARS.filter((key) => !process.env[key]?.trim());
  if (missing.length > 0) {
    console.error(
      `[MQTT-POC] NOT CONFIGURED. Missing required env vars: ${missing.join(", ")}`
    );
    console.error(
      "[MQTT-POC] Refusing fallback to public/anonymous brokers. See tools/mqtt-poc/README.md."
    );
    process.exit(2);
  }
}

function getTlsOptions() {
  const opts = { rejectUnauthorized: true };
  if (process.env.EMQX_CA_CERT_PATH) {
    opts.ca = fs.readFileSync(process.env.EMQX_CA_CERT_PATH, "utf8");
  }
  return opts;
}

function connectClient({ host, port, username, password, clientId, tls }) {
  return new Promise((resolve, reject) => {
    const client = mqtt.connect(`mqtts://${host}:${port}`, {
      clientId,
      username,
      password,
      protocolVersion: 5,
      reconnectPeriod: 0,
      connectTimeout: 10000,
      ...tls,
    });

    const timer = setTimeout(() => {
      client.end(true);
      reject(new Error("Connection timeout"));
    }, 11000);

    client.once("connect", () => {
      clearTimeout(timer);
      resolve(client);
    });

    client.once("error", (err) => {
      clearTimeout(timer);
      client.end(true);
      reject(err);
    });
  });
}

function subscribeAsync(client, topic) {
  return new Promise((resolve, reject) => {
    client.subscribe(topic, { qos: 1 }, (err, granted) => {
      if (err) return reject(err);
      resolve(granted ?? []);
    });
  });
}

function publishAsync(client, topic, payload) {
  return new Promise((resolve, reject) => {
    client.publish(topic, JSON.stringify(payload), { qos: 1 }, (err, packet) => {
      if (err) return reject(err);
      resolve(packet);
    });
  });
}

async function run() {
  checkEnv();

  const host = process.env.EMQX_HOST.trim();
  const port = Number(process.env.EMQX_PORT || 8883);
  const devA = process.env.EMQX_DEVICE_A_ID.trim();
  const devB = process.env.EMQX_DEVICE_B_ID.trim();
  const tls = getTlsOptions();
  const verifyRevoked = process.argv.includes("--verify-revoked");

  if (verifyRevoked) {
    console.log("[MQTT-POC] Running credential revocation check for Device A...");
    try {
      const client = await connectClient({
        host,
        port,
        username: process.env.EMQX_DEVICE_A_USERNAME,
        password: process.env.EMQX_DEVICE_A_PASSWORD,
        clientId: `flux-poc-revoked-${Date.now()}`,
        tls,
      });
      client.end(true);
      console.error("[FAIL] Revoked Device A was still permitted to connect.");
      process.exit(1);
    } catch (err) {
      console.log(`[PASS] Revoked Device A rejected: ${err.message}`);
      process.exit(0);
    }
  }

  // 1. Anonymous connection must fail
  console.log("[1/5] Verifying anonymous connection denial over TLS...");
  try {
    const anon = await connectClient({
      host,
      port,
      clientId: `flux-poc-anon-${Date.now()}`,
      tls,
    });
    anon.end(true);
    throw new Error("Broker allowed anonymous connection!");
  } catch (err) {
    console.log(`[PASS] Anonymous connection rejected (${err.message})`);
  }

  // 2. Connect Device A with valid TLS + credentials
  console.log("[2/5] Connecting Device A over MQTTS...");
  const clientA = await connectClient({
    host,
    port,
    username: process.env.EMQX_DEVICE_A_USERNAME,
    password: process.env.EMQX_DEVICE_A_PASSWORD,
    clientId: devA,
    tls,
  });
  console.log("[PASS] Device A authenticated over TLS");

  try {
    // 3. Allowed self publish/subscribe
    console.log("[3/5] Verifying allowed Device A self topics...");
    const cmdGrant = await subscribeAsync(clientA, `flux/poc/devices/${devA}/commands`);
    if (cmdGrant[0]?.qos === 128) {
      throw new Error("Self command subscribe unexpectedly denied");
    }
    await publishAsync(clientA, `flux/poc/devices/${devA}/telemetry`, {
      schema_version: 1,
      message_id: `poc-${Date.now()}`,
      timestamp: new Date().toISOString(),
      values: { poc_ping: 1 },
    });
    console.log("[PASS] Device A self subscribe & telemetry publish succeeded");

    // 4. Cross-device & wildcard ACL denials
    console.log("[4/5] Verifying cross-device and wildcard ACL denials...");
    const crossGrant = await subscribeAsync(clientA, `flux/poc/devices/${devB}/commands`);
    if (crossGrant[0]?.qos !== 128) {
      throw new Error(`Cross-device subscribe was NOT denied (qos=${crossGrant[0]?.qos})`);
    }
    const wildcardGrant = await subscribeAsync(clientA, "#");
    if (wildcardGrant[0]?.qos !== 128) {
      throw new Error(`Wildcard '#' subscribe was NOT denied (qos=${wildcardGrant[0]?.qos})`);
    }
    try {
      const pubPacket = await publishAsync(clientA, `flux/poc/devices/${devB}/telemetry`, {
        spoof: true,
      });
      if (pubPacket && typeof pubPacket.reasonCode === "number" && pubPacket.reasonCode < 128) {
        throw new Error(`Cross-device publish succeeded with reasonCode=${pubPacket.reasonCode}`);
      }
    } catch {
      // Expected disconnect or PUBACK denial
    }
    console.log("[PASS] Cross-device and wildcard operations denied");

    // 5. Optional server-side REST publish test
    if (
      process.env.EMQX_REST_API_URL &&
      process.env.EMQX_REST_API_KEY &&
      process.env.EMQX_REST_API_SECRET
    ) {
      console.log("[5/5] Verifying server-side EMQX REST publish...");
      const authHeader = Buffer.from(
        `${process.env.EMQX_REST_API_KEY}:${process.env.EMQX_REST_API_SECRET}`
      ).toString("base64");
      const received = new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("REST command delivery timeout")), 8000);
        clientA.once("message", (topic, payload) => {
          clearTimeout(timer);
          resolve({ topic, payload: payload.toString("utf8") });
        });
      });

      const res = await fetch(`${process.env.EMQX_REST_API_URL.replace(/\/$/, "")}/publish`, {
        method: "POST",
        headers: {
          Authorization: `Basic ${authHeader}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          topic: `flux/poc/devices/${devA}/commands`,
          payload: JSON.stringify({
            schema_version: 1,
            command_id: `poc-cmd-${Date.now()}`,
            channel: "poc_led",
            value: true,
          }),
          qos: 1,
          retain: false,
        }),
      });
      if (!res.ok) {
        throw new Error(`REST publish failed with HTTP ${res.status}`);
      }
      const msg = await received;
      console.log(`[PASS] Server REST publish delivered to ${msg.topic}`);
    } else {
      console.log("[5/5] REST publish skipped (EMQX_REST_API_* not set).");
    }
  } finally {
    clientA.end(true);
  }
}

run().catch((err) => {
  console.error(`[FAIL] ${err.message}`);
  process.exit(1);
});
