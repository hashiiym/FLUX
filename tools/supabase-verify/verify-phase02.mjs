/**
 * Live Two-User Phase 02 End-to-End Integration Verification
 * Exercises:
 *  - Two-user isolation on devices, datastreams, telemetry, device_state, usage_daily
 *  - Direct browser write denial on telemetry, device_state, usage_daily
 *  - Live ingest-telemetry & ingest-status Edge Functions:
 *    - 401 unauthorized, 403 spoofed device_id, 403 pending device, 403 username mismatch
 *    - 413 oversized payload, 400 clock-skew, 400 out-of-range
 *    - 200 valid ingestion, message_id deduplication, out-of-order monotonic state protection
 *  - Cleans up all created test records in finally block.
 */

import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { createClient } = require("../../apps/web/node_modules/@supabase/supabase-js");

const __dirname = path.dirname(fileURLToPath(import.meta.url));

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
  return { token: body.access_token, refreshToken: body.refresh_token, userId: body.user.id };
}

async function postIngestion(fnSlug, secret, bodyObj) {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/${fnSlug}`, {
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

async function run() {
  const emailA = process.env.FLUX_TEST_USER_A_EMAIL?.trim();
  const passA = process.env.FLUX_TEST_USER_A_PASSWORD?.trim();
  const emailB = process.env.FLUX_TEST_USER_B_EMAIL?.trim();
  const passB = process.env.FLUX_TEST_USER_B_PASSWORD?.trim();

  if (!SUPABASE_URL || !ANON_KEY || !WEBHOOK_SECRET || !emailA || !passA || !emailB || !passB) {
    console.error("[P2-VERIFY] Missing required Supabase / test-user / webhook env vars.");
    process.exit(2);
  }

  const userA = await signIn(emailA, passA, "User A");
  const userB = await signIn(emailB, passB, "User B");
  console.log("[PASS] Signed in two independent test users");

  // Create isolated project for User A
  const projRes = await fetch(`${SUPABASE_URL}/rest/v1/projects`, {
    method: "POST",
    headers: headers(userA.token),
    body: JSON.stringify({
      owner_id: userA.userId,
      name: `Phase02 E2E ${Date.now()}`,
      description: "Automated Phase 02 integration test",
    }),
  });
  const projRows = await projRes.json();
  const projectId = projRows?.[0]?.id;
  if (!projRes.ok || !projectId) {
    throw new Error(`Project creation failed: ${JSON.stringify(projRows)}`);
  }

  try {
    // 1. User A registers a device (forced to pending)
    const mqttUsername = `flux_p2_e2e_${Date.now().toString(36)}`;
    const devRes = await fetch(`${SUPABASE_URL}/rest/v1/devices`, {
      method: "POST",
      headers: headers(userA.token),
      body: JSON.stringify({
        project_id: projectId,
        name: "E2E Simulated Sensor",
        hardware_type: "virtual_simulator",
        mqtt_username: mqttUsername,
        provisioning_status: "provisioned", // DB trigger must force 'pending'
        created_by: userA.userId,
      }),
    });
    const devRows = await devRes.json();
    const device = devRows?.[0];
    if (!devRes.ok || !device?.id || device.provisioning_status !== "pending") {
      throw new Error(`Device registration check failed: ${JSON.stringify(devRows)}`);
    }
    const deviceId = device.id;
    console.log(`[PASS] Registered device ${deviceId} (forced to pending)`);

    // 2. User A creates temperature datastream (-40..85)
    const dsRes = await fetch(`${SUPABASE_URL}/rest/v1/datastreams`, {
      method: "POST",
      headers: headers(userA.token),
      body: JSON.stringify({
        device_id: deviceId,
        channel_key: "temperature",
        name: "Temperature",
        data_type: "float",
        direction: "telemetry",
        unit: "C",
        min_value: -40,
        max_value: 85,
      }),
    });
    const dsRows = await dsRes.json();
    if (!dsRes.ok || !dsRows?.[0]?.id) {
      throw new Error(`Datastream creation failed: ${JSON.stringify(dsRows)}`);
    }
    console.log("[PASS] Created typed temperature datastream");

    // 3. Direct browser writes to telemetry / device_state / usage_daily denied
    for (const tbl of ["telemetry", "device_state", "usage_daily"]) {
      const writeRes = await fetch(`${SUPABASE_URL}/rest/v1/${tbl}`, {
        method: "POST",
        headers: headers(userA.token),
        body: JSON.stringify({ device_id: deviceId }),
      });
      if (writeRes.ok) {
        throw new Error(`Expected browser write to ${tbl} to be denied`);
      }
    }
    console.log("[PASS] Direct browser writes to telemetry, device_state, and usage_daily denied");

    // 4. Ingestion security checks before provisioning
    const telTopic = `flux/v1/devices/${deviceId}/telemetry`;
    const nowIso = new Date().toISOString();

    const unauth = await postIngestion("ingest-telemetry", null, {});
    if (unauth.status !== 401) throw new Error(`Expected 401, got ${unauth.status}`);

    const spoof = await postIngestion("ingest-telemetry", WEBHOOK_SECRET, {
      clientid: mqttUsername,
      username: mqttUsername,
      topic: telTopic,
      payload: {
        schema_version: 1,
        device_id: "22222222-2222-4222-8222-222222222222",
        message_id: "spoof-1",
        timestamp: nowIso,
        values: { temperature: 25 },
      },
    });
    if (spoof.status !== 403) throw new Error(`Expected 403 spoof, got ${spoof.status}`);

    const pendingIngest = await postIngestion("ingest-telemetry", WEBHOOK_SECRET, {
      clientid: mqttUsername,
      username: mqttUsername,
      topic: telTopic,
      payload: {
        schema_version: 1,
        message_id: "pending-1",
        timestamp: nowIso,
        values: { temperature: 25 },
      },
    });
    if (pendingIngest.status !== 403) {
      throw new Error(`Expected 403 for pending device, got ${pendingIngest.status}`);
    }
    console.log("[PASS] ingest-telemetry rejected unauthenticated (401), spoofed (403), and pending device (403)");

    // 5. Mark provisioned and test valid, username-mismatch, duplicate, out-of-order, out-of-range, and status
    const provRes = await fetch(`${SUPABASE_URL}/rest/v1/devices?id=eq.${deviceId}`, {
      method: "PATCH",
      headers: headers(userA.token),
      body: JSON.stringify({ provisioning_status: "provisioned" }),
    });
    if (!provRes.ok) throw new Error("Failed to mark test device provisioned");

    const userMismatch = await postIngestion("ingest-telemetry", WEBHOOK_SECRET, {
      clientid: "wrong-user",
      username: "flux_wrong_user",
      topic: telTopic,
      payload: {
        schema_version: 1,
        message_id: "mismatch-1",
        timestamp: nowIso,
        values: { temperature: 25 },
      },
    });
    if (userMismatch.status !== 403) {
      throw new Error(`Expected 403 username mismatch, got ${userMismatch.status}`);
    }

    const tNewer = new Date(Date.now() - 30_000).toISOString();
    const tOlder = new Date(Date.now() - 300_000).toISOString();

    const valid1 = await postIngestion("ingest-telemetry", WEBHOOK_SECRET, {
      clientid: mqttUsername,
      username: mqttUsername,
      topic: telTopic,
      payload: {
        schema_version: 1,
        message_id: "e2e-msg-1",
        timestamp: tNewer,
        values: { temperature: 29.4 },
      },
    });
    if (valid1.status !== 200 || !valid1.json?.data?.inserted) {
      throw new Error(`Valid ingestion failed: ${JSON.stringify(valid1)}`);
    }

    const dup = await postIngestion("ingest-telemetry", WEBHOOK_SECRET, {
      clientid: mqttUsername,
      username: mqttUsername,
      topic: telTopic,
      payload: {
        schema_version: 1,
        message_id: "e2e-msg-1",
        timestamp: tNewer,
        values: { temperature: 31.0 },
      },
    });
    if (dup.status !== 200 || !dup.json?.data?.duplicate) {
      throw new Error(`Deduplication failed: ${JSON.stringify(dup)}`);
    }

    const older = await postIngestion("ingest-telemetry", WEBHOOK_SECRET, {
      clientid: mqttUsername,
      username: mqttUsername,
      topic: telTopic,
      payload: {
        schema_version: 1,
        message_id: "e2e-msg-old",
        timestamp: tOlder,
        values: { temperature: 18.0 },
      },
    });
    if (older.status !== 200 || older.json?.data?.state_updated_count !== 0) {
      throw new Error(`Monotonic out-of-order protection failed: ${JSON.stringify(older)}`);
    }

    const oor = await postIngestion("ingest-telemetry", WEBHOOK_SECRET, {
      clientid: mqttUsername,
      username: mqttUsername,
      topic: telTopic,
      payload: {
        schema_version: 1,
        message_id: "e2e-msg-oor",
        timestamp: nowIso,
        values: { temperature: 150 },
      },
    });
    if (oor.status !== 400) {
      throw new Error(`Expected 400 out-of-range, got ${oor.status}`);
    }

    const skewed = await postIngestion("ingest-telemetry", WEBHOOK_SECRET, {
      clientid: mqttUsername,
      username: mqttUsername,
      topic: telTopic,
      payload: {
        schema_version: 1,
        message_id: "e2e-msg-skew",
        timestamp: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
        values: { temperature: 25 },
      },
    });
    if (skewed.status !== 400) {
      throw new Error(`Expected 400 clock-skew, got ${skewed.status}`);
    }

    const oversized = await postIngestion("ingest-telemetry", WEBHOOK_SECRET, {
      clientid: mqttUsername,
      username: mqttUsername,
      topic: telTopic,
      payload: {
        schema_version: 1,
        message_id: "e2e-msg-big",
        timestamp: nowIso,
        values: { temperature: 25 },
        padding: "x".repeat(4200),
      },
    });
    if (oversized.status !== 413) {
      throw new Error(`Expected 413 oversized payload, got ${oversized.status}`);
    }

    const statusRes = await postIngestion("ingest-status", WEBHOOK_SECRET, {
      clientid: mqttUsername,
      username: mqttUsername,
      topic: `flux/v1/devices/${deviceId}/status`,
      payload: { schema_version: 1, status: "offline" },
    });
    if (statusRes.status !== 200) {
      throw new Error(`ingest-status failed: ${JSON.stringify(statusRes)}`);
    }
    console.log("[PASS] Valid ingestion (200), dedup, monotonic state (29.4 preserved), range/skew (400), oversized (413), and status (200) verified");

    // 5b. Live Supabase Realtime tenant isolation check (User A receives device_state update, User B receives 0 events)
    const rtClientA = createClient(SUPABASE_URL, ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const rtClientB = createClient(SUPABASE_URL, ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    await rtClientA.realtime.setAuth(userA.token);
    await rtClientB.realtime.setAuth(userB.token);

    let receivedA = null;
    let receivedB = null;
    try {
      const waitSubscribed = (ch) =>
        new Promise((resolve, reject) => {
          let joined = false;
          let pgReady = false;
          const timer = setTimeout(() => {
            if (joined) resolve();
            else reject(new Error("Realtime subscribe timeout"));
          }, 10000);
          const checkReady = () => {
            if (joined && pgReady) {
              clearTimeout(timer);
              resolve();
            }
          };
          ch.on("system", {}, (msg) => {
            if (msg?.extension === "postgres_changes" && msg?.status === "ok") {
              pgReady = true;
              checkReady();
            } else if (msg?.status === "error") {
              clearTimeout(timer);
              reject(new Error(`Realtime system error: ${JSON.stringify(msg)}`));
            }
          });
          ch.subscribe((status, err) => {
            if (status === "SUBSCRIBED") {
              joined = true;
              checkReady();
            } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
              clearTimeout(timer);
              reject(new Error(`Realtime status: ${status} ${err?.message || ""}`));
            }
          });
        });

      const chA = rtClientA
        .channel(`verify-rt-a-${deviceId}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "device_state", filter: `device_id=eq.${deviceId}` },
          (payload) => {
            receivedA = payload;
          }
        );
      const chB = rtClientB
        .channel(`verify-rt-b-${deviceId}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "device_state", filter: `device_id=eq.${deviceId}` },
          (payload) => {
            receivedB = payload;
          }
        );

      await Promise.all([waitSubscribed(chA), waitSubscribed(chB)]);

      const rtIngest = await postIngestion("ingest-telemetry", WEBHOOK_SECRET, {
        clientid: mqttUsername,
        username: mqttUsername,
        topic: telTopic,
        payload: {
          schema_version: 1,
          message_id: "e2e-msg-rt",
          timestamp: new Date().toISOString(),
          values: { temperature: 29.9 },
        },
      });
      if (rtIngest.status !== 200) {
        throw new Error(`Realtime trigger ingest failed: ${JSON.stringify(rtIngest)}`);
      }

      const deadline = Date.now() + 8000;
      while (Date.now() < deadline && !receivedA) {
        await new Promise((r) => setTimeout(r, 200));
      }
      await new Promise((r) => setTimeout(r, 600));

      if (!receivedA || receivedA.new?.value !== 29.9) {
        throw new Error(`Expected User A Realtime device_state=29.9, got ${JSON.stringify(receivedA)}`);
      }
      if (receivedB !== null) {
        throw new Error(`Cross-tenant Realtime leak: User B received ${JSON.stringify(receivedB)}`);
      }
      console.log("[PASS] Supabase Realtime private authorization verified (User A received 29.9, User B received 0 events)");
    } finally {
      await rtClientA.removeAllChannels().catch(() => {});
      await rtClientB.removeAllChannels().catch(() => {});
      rtClientA.realtime.disconnect();
      rtClientB.realtime.disconnect();
    }

    // 6. Verify User A reads 29.9 in device_state while User B sees 0 rows across all Phase 02 tables
    const stateARes = await fetch(
      `${SUPABASE_URL}/rest/v1/device_state?device_id=eq.${deviceId}&select=value`,
      { headers: headers(userA.token) }
    );
    const stateARows = await stateARes.json();
    if (!Array.isArray(stateARows) || stateARows[0]?.value !== 29.9) {
      throw new Error(`Expected User A device_state=29.9, got ${JSON.stringify(stateARows)}`);
    }

    for (const [tbl, col] of [
      ["devices", "id"],
      ["datastreams", "device_id"],
      ["telemetry", "device_id"],
      ["device_state", "device_id"],
      ["usage_daily", "scope_id"],
    ]) {
      const bRes = await fetch(
        `${SUPABASE_URL}/rest/v1/${tbl}?${col}=eq.${deviceId}&select=*`,
        { headers: headers(userB.token) }
      );
      const bRows = await bRes.json();
      if (!Array.isArray(bRows) || bRows.length !== 0) {
        throw new Error(`Cross-user leak on ${tbl}: User B saw ${JSON.stringify(bRows)}`);
      }
    }
    console.log("[PASS] User B isolated (0 rows across devices, datastreams, telemetry, device_state, usage_daily)");
  } finally {
    await fetch(`${SUPABASE_URL}/rest/v1/projects?id=eq.${projectId}`, {
      method: "DELETE",
      headers: headers(userA.token),
    });
    console.log("[PASS] Cleaned up Phase 02 integration test project");
  }
}

run().catch((err) => {
  console.error(`[FAIL] ${err.message}`);
  process.exit(1);
});
