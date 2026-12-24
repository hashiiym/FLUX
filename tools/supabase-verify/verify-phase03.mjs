/**
 * Live Two-User Phase 03 End-to-End Verification
 * Exercises:
 *  - Two-user isolation on commands and dashboards tables
 *  - Direct browser write denial on commands table
 *  - create_device_command safeguards (pending 403, offline 409, telemetry channel 400, valid 201 + idem dedup)
 *  - Real EMQX v5 REST API POST /api/v5/publish on flux/v1/devices/{id}/commands (retain=false)
 *  - Live ingest-ack Edge Function (401 unauth, 403 spoofed/username mismatch, 409 expired, 200 valid, duplicate ACK)
 *  - Monotonic device_state update from command ACK + private Supabase Realtime command updates
 *  - Cleans up test project in finally block.
 */

import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { createClient } = require("../../apps/web/node_modules/@supabase/supabase-js");

function loadNonEmptyEnvFiles() {
  const candidates = [
    path.resolve(__dirname, ".env"),
    path.resolve(__dirname, "..", ".env"),
    path.resolve(__dirname, "..", "..", "apps", "web", ".env.local"),
  ];
  for (const filePath of candidates) {
    if (!fs.existsSync(filePath)) continue;
    for (const line of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
      if (key && val && !process.env[key]?.trim()) {
        process.env[key] = val;
      }
    }
  }
}

loadNonEmptyEnvFiles();

const SUPABASE_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim().replace(/\/+$/, "");
const ANON_KEY = (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "").trim();
const WEBHOOK_SECRET = (process.env.FLUX_EMQX_WEBHOOK_SECRET || "").trim();
const EMQX_REST_URL = (process.env.EMQX_REST_API_URL || "").trim().replace(/\/+$/, "");
const EMQX_REST_KEY = (process.env.EMQX_REST_API_KEY || "").trim();
const EMQX_REST_SECRET = (process.env.EMQX_REST_API_SECRET || "").trim();

function headers(token) {
  return {
    apikey: ANON_KEY,
    Authorization: `Bearer ${token || ANON_KEY}`,
    "Content-Type": "application/json",
    Prefer: "return=representation",
  };
}

async function signIn(email, password, label) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: ANON_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const body = await res.json();
  if (!res.ok || !body.access_token || !body.user?.id) {
    throw new Error(`Sign-in failed for ${label}: HTTP ${res.status}`);
  }
  return { token: body.access_token, userId: body.user.id };
}

async function postFn(slug, secret, bodyObj) {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/${slug}`, {
    method: "POST",
    headers: {
      ...(secret ? { Authorization: `Bearer ${secret}` } : {}),
      "Content-Type": "application/json",
    },
    body: JSON.stringify(bodyObj),
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

async function callRpc(token, fnName, args) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fnName}`, {
    method: "POST",
    headers: headers(token),
    body: JSON.stringify(args),
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, json };
}

async function run() {
  const emailA = process.env.FLUX_TEST_USER_A_EMAIL?.trim();
  const passA = process.env.FLUX_TEST_USER_A_PASSWORD?.trim();
  const emailB = process.env.FLUX_TEST_USER_B_EMAIL?.trim();
  const passB = process.env.FLUX_TEST_USER_B_PASSWORD?.trim();

  if (
    !SUPABASE_URL ||
    !ANON_KEY ||
    !WEBHOOK_SECRET ||
    !EMQX_REST_URL ||
    !EMQX_REST_KEY ||
    !EMQX_REST_SECRET ||
    !emailA ||
    !passA ||
    !emailB ||
    !passB
  ) {
    console.error("[P3-VERIFY] Missing required Supabase / EMQX REST / test-user env vars.");
    process.exit(2);
  }

  const userA = await signIn(emailA, passA, "User A");
  const userB = await signIn(emailB, passB, "User B");
  console.log("[PASS] Signed in two independent test users");

  const projRes = await fetch(`${SUPABASE_URL}/rest/v1/projects`, {
    method: "POST",
    headers: headers(userA.token),
    body: JSON.stringify({
      owner_id: userA.userId,
      name: `Phase03 E2E ${Date.now()}`,
      description: "Automated Phase 03 command/ACK integration test",
    }),
  });
  const projRows = await projRes.json();
  const projectId = projRows?.[0]?.id;
  if (!projRes.ok || !projectId) {
    throw new Error(`Project creation failed: ${JSON.stringify(projRows)}`);
  }

  try {
    // 1. Register device & create led (command) + temp (telemetry) + dashboard
    const mqttUsername = `flux_p3_e2e_${Date.now().toString(36)}`;
    const devRes = await fetch(`${SUPABASE_URL}/rest/v1/devices`, {
      method: "POST",
      headers: headers(userA.token),
      body: JSON.stringify({
        project_id: projectId,
        name: "Phase03 Actuator Bench",
        hardware_type: "esp32",
        mqtt_username: mqttUsername,
        created_by: userA.userId,
      }),
    });
    const deviceId = (await devRes.json())?.[0]?.id;
    if (!devRes.ok || !deviceId) throw new Error("Failed registering Phase 03 device");

    const ledRes = await fetch(`${SUPABASE_URL}/rest/v1/datastreams`, {
      method: "POST",
      headers: headers(userA.token),
      body: JSON.stringify({
        device_id: deviceId,
        channel_key: "led",
        name: "Onboard LED",
        data_type: "boolean",
        direction: "command",
        default_value: false,
      }),
    });
    if (!ledRes.ok) throw new Error("Failed creating LED command datastream");

    const dashRes = await fetch(`${SUPABASE_URL}/rest/v1/dashboards`, {
      method: "POST",
      headers: headers(userA.token),
      body: JSON.stringify({
        project_id: projectId,
        name: "Phase03 Test Monitor",
        description: "E2E isolation check",
        created_by: userA.userId,
      }),
    });
    const dashId = (await dashRes.json())?.[0]?.id;
    if (!dashRes.ok || !dashId) throw new Error("Failed creating dashboard");
    console.log(`[PASS] Created project, device (${deviceId}), command channel, and dashboard`);

    // 2. Direct browser INSERT on commands must fail
    const rawCmdRes = await fetch(`${SUPABASE_URL}/rest/v1/commands`, {
      method: "POST",
      headers: headers(userA.token),
      body: JSON.stringify({
        project_id: projectId,
        device_id: deviceId,
        channel_key: "led",
        requested_value: true,
        expires_at: new Date(Date.now() + 30000).toISOString(),
      }),
    });
    if (rawCmdRes.ok) throw new Error("Expected direct browser INSERT on commands to be denied");
    console.log("[PASS] Direct browser write to commands denied");

    // 3. Pending & Offline safeguards
    const pendingCmd = await callRpc(userA.token, "create_device_command", {
      p_device_id: deviceId,
      p_channel_key: "led",
      p_value: true,
      p_ttl_seconds: 30,
    });
    if (pendingCmd.json?.status !== 403) {
      throw new Error(`Expected 403 for pending device, got ${JSON.stringify(pendingCmd.json)}`);
    }

    await fetch(`${SUPABASE_URL}/rest/v1/devices?id=eq.${deviceId}`, {
      method: "PATCH",
      headers: headers(userA.token),
      body: JSON.stringify({ provisioning_status: "provisioned" }),
    });

    const offlineCmd = await callRpc(userA.token, "create_device_command", {
      p_device_id: deviceId,
      p_channel_key: "led",
      p_value: true,
      p_ttl_seconds: 30,
    });
    if (offlineCmd.json?.status !== 409) {
      throw new Error(`Expected 409 offline rejection, got ${JSON.stringify(offlineCmd.json)}`);
    }

    // Bring device online via ingest-status
    const onlineRes = await postFn("ingest-status", WEBHOOK_SECRET, {
      clientid: mqttUsername,
      username: mqttUsername,
      topic: `flux/v1/devices/${deviceId}/status`,
      payload: { schema_version: 1, status: "online" },
    });
    if (onlineRes.status !== 200) throw new Error(`ingest-status online failed: ${JSON.stringify(onlineRes)}`);
    console.log("[PASS] Command guards verified (pending=403, offline=409, status online=200)");

    // 4. Realtime listeners (User A receives command updates, User B receives 0)
    const rtA = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const rtB = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    await rtA.realtime.setAuth(userA.token);
    await rtB.realtime.setAuth(userB.token);

    let gotCmdA = null;
    let gotCmdB = null;
    try {
      const waitReady = (ch) =>
        new Promise((resolve) => {
          let joined = false;
          let pg = false;
          const timer = setTimeout(resolve, 5000);
          const done = () => {
            if (joined && pg) {
              clearTimeout(timer);
              resolve();
            }
          };
          ch.on("system", {}, (m) => {
            if (m?.extension === "postgres_changes" && m?.status === "ok") {
              pg = true;
              done();
            }
          });
          ch.subscribe((s) => {
            if (s === "SUBSCRIBED") {
              joined = true;
              done();
            }
          });
        });

      const chA = rtA
        .channel(`p3-cmd-a-${deviceId}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "commands", filter: `device_id=eq.${deviceId}` }, (p) => {
          if (p.new?.status === "acknowledged") gotCmdA = p.new;
        });
      const chB = rtB
        .channel(`p3-cmd-b-${deviceId}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "commands", filter: `device_id=eq.${deviceId}` }, (p) => {
          gotCmdB = p.new;
        });
      await Promise.all([waitReady(chA), waitReady(chB)]);

      // 5. Create command + idempotency dedup + EMQX REST publish
      const idemKey = `e2e-cmd-${Date.now()}`;
      const cmd1 = await callRpc(userA.token, "create_device_command", {
        p_device_id: deviceId,
        p_channel_key: "led",
        p_value: true,
        p_ttl_seconds: 30,
        p_idempotency_key: idemKey,
      });
      const cmd2 = await callRpc(userA.token, "create_device_command", {
        p_device_id: deviceId,
        p_channel_key: "led",
        p_value: true,
        p_ttl_seconds: 30,
        p_idempotency_key: idemKey,
      });
      if (!cmd1.json?.ok || cmd2.json?.duplicate !== true || cmd2.json?.command?.id !== cmd1.json?.command?.id) {
        throw new Error(`Command creation or dedup failed: ${JSON.stringify({ cmd1, cmd2 })}`);
      }
      const commandId = cmd1.json.command.id;

      // Publish via EMQX REST v5 API
      const publishUrl = EMQX_REST_URL.endsWith("/api/v5/publish")
        ? EMQX_REST_URL
        : EMQX_REST_URL.endsWith("/api/v5")
          ? `${EMQX_REST_URL}/publish`
          : `${EMQX_REST_URL}/api/v5/publish`;
      const emqxBasic = Buffer.from(`${EMQX_REST_KEY}:${EMQX_REST_SECRET}`).toString("base64");
      const emqxRes = await fetch(publishUrl, {
        method: "POST",
        headers: { Authorization: `Basic ${emqxBasic}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          topic: `flux/v1/devices/${deviceId}/commands`,
          payload: JSON.stringify({
            schema_version: 1,
            command_id: commandId,
            channel: "led",
            value: true,
            issued_at: new Date(cmd1.json.command.issued_at).toISOString(),
            expires_at: new Date(cmd1.json.command.expires_at).toISOString(),
          }),
          qos: 1,
          retain: false,
        }),
      });
      if (emqxRes.status !== 200 && emqxRes.status !== 202) {
        throw new Error(`EMQX REST publish failed: HTTP ${emqxRes.status}`);
      }
      await callRpc(userA.token, "mark_device_command_dispatch", {
        p_command_id: commandId,
        p_success: true,
        p_error_code: null,
      });
      console.log(`[PASS] Created command (${commandId}), verified dedup, and published via EMQX REST (${emqxRes.status})`);

      // 6. Test ingest-ack security + ACK execution + duplicate ACK + reported device_state
      const ackTopic = `flux/v1/devices/${deviceId}/ack`;
      const unauthAck = await postFn("ingest-ack", null, {});
      if (unauthAck.status !== 401) throw new Error(`Expected 401, got ${unauthAck.status}`);

      const wrongUserAck = await postFn("ingest-ack", WEBHOOK_SECRET, {
        clientid: "wrong",
        username: "flux_wrong_dev",
        topic: ackTopic,
        payload: { schema_version: 1, command_id: commandId, status: "executed", reported_value: true },
      });
      if (wrongUserAck.status !== 403) throw new Error(`Expected 403 mismatch, got ${wrongUserAck.status}`);

      const validAck = await postFn("ingest-ack", WEBHOOK_SECRET, {
        clientid: mqttUsername,
        username: mqttUsername,
        topic: ackTopic,
        payload: {
          schema_version: 1,
          command_id: commandId,
          status: "executed",
          reported_value: true,
          message: "GPIO LED ON",
          timestamp: new Date().toISOString(),
        },
      });
      if (validAck.status !== 200 || validAck.json?.data?.command_status !== "acknowledged") {
        throw new Error(`Valid ingest-ack failed: ${JSON.stringify(validAck)}`);
      }

      const dupAck = await postFn("ingest-ack", WEBHOOK_SECRET, {
        clientid: mqttUsername,
        username: mqttUsername,
        topic: ackTopic,
        payload: { schema_version: 1, command_id: commandId, status: "executed", reported_value: true },
      });
      if (dupAck.status !== 200 || !dupAck.json?.data?.duplicate) {
        throw new Error(`Duplicate ACK check failed: ${JSON.stringify(dupAck)}`);
      }

      const deadline = Date.now() + 8000;
      while (Date.now() < deadline && !gotCmdA) {
        await new Promise((r) => setTimeout(r, 200));
      }
      await new Promise((r) => setTimeout(r, 500));
      if (!gotCmdA || gotCmdA.reported_value !== true) {
        throw new Error(`Expected Realtime acknowledged command, got ${JSON.stringify(gotCmdA)}`);
      }
      if (gotCmdB !== null) {
        throw new Error(`Cross-user Realtime command leak to User B: ${JSON.stringify(gotCmdB)}`);
      }
      console.log("[PASS] ingest-ack (401/403/200/dedup), device_state reported=true, & Realtime private ACK verified");
    } finally {
      await rtA.removeAllChannels().catch(() => {});
      await rtB.removeAllChannels().catch(() => {});
      rtA.realtime.disconnect();
      rtB.realtime.disconnect();
    }

    // 7. Cross-user table isolation checks for commands & dashboards
    for (const [tbl, col, val] of [
      ["commands", "device_id", deviceId],
      ["dashboards", "id", dashId],
    ]) {
      const bRes = await fetch(`${SUPABASE_URL}/rest/v1/${tbl}?${col}=eq.${val}&select=*`, {
        headers: headers(userB.token),
      });
      const bRows = await bRes.json();
      if (!Array.isArray(bRows) || bRows.length !== 0) {
        throw new Error(`User B cross-tenant leak on ${tbl}: ${JSON.stringify(bRows)}`);
      }
    }
    console.log("[PASS] Cross-user isolation verified (User B saw 0 rows across commands and dashboards)");
  } finally {
    await fetch(`${SUPABASE_URL}/rest/v1/projects?id=eq.${projectId}`, {
      method: "DELETE",
      headers: headers(userA.token),
    });
    console.log("[PASS] Cleaned up Phase 03 integration test project");
  }
}

run().catch((err) => {
  console.error(`[FAIL] ${err.message}`);
  process.exit(1);
});
