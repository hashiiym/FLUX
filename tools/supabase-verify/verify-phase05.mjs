/**
 * Live Two-User Phase 05 Verification Script
 * Exercises:
 *  - ingest-log Edge Function auth gates (401 missing/bad auth, 403 untrusted topic/spoof, 413 oversized, 200 valid)
 *  - PostgreSQL events RLS multi-tenant isolation (User A sees event; User B gets 0 rows; direct browser REST write rejected)
 *  - Private Supabase Realtime authorization on public.events (User B does NOT receive User A's inserted event)
 *  - Virtual Simulator CLI interval floor (>= 10s) and argument parser sanity check
 *  - Complete non-destructive cleanup of temporary test projects & devices
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { createClient } from "../../apps/web/node_modules/@supabase/supabase-js/dist/index.mjs";
import { clampIntervalSeconds, parseCliArgs } from "../device-simulator/flux-simulator.mjs";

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
  return { token: body.access_token, userId: body.user.id };
}

async function run() {
  const emailA = process.env.FLUX_TEST_USER_A_EMAIL?.trim();
  const passA = process.env.FLUX_TEST_USER_A_PASSWORD?.trim();
  const emailB = process.env.FLUX_TEST_USER_B_EMAIL?.trim();
  const passB = process.env.FLUX_TEST_USER_B_PASSWORD?.trim();

  if (!SUPABASE_URL || !ANON_KEY || !WEBHOOK_SECRET || !emailA || !passA || !emailB || !passB) {
    console.error("[P5-VERIFY] Missing required Supabase, webhook secret, or test-user env vars.");
    process.exit(2);
  }

  // 1. CLI simulator interval floor check
  assert.equal(clampIntervalSeconds(1), 10);
  assert.equal(clampIntervalSeconds(25), 25);
  const parsed = parseCliArgs(["--device-id", "dev-1", "--username", "flux_dev_1", "--password", "pw", "--interval", "3"]);
  assert.equal(parsed.intervalSeconds, 10);
  console.log("[PASS] Simulator CLI interval clamping enforced (>= 10s)");

  const userA = await signIn(emailA, passA, "User A");
  const userB = await signIn(emailB, passB, "User B");
  console.log("[PASS] Signed in two independent test users");

  let projectAId = null;
  let realtimeClientB = null;
  let channelB = null;

  try {
    // 2. Create User A temporary project & virtual simulator device
    const projRes = await fetch(`${SUPABASE_URL}/rest/v1/projects`, {
      method: "POST",
      headers: headers(userA.token),
      body: JSON.stringify({
        owner_id: userA.userId,
        name: "Phase05 Verify Temp Project",
        description: "Temporary automated Phase 05 RLS/Realtime verification",
      }),
    });
    assert.equal(projRes.status, 201, `Create project failed: HTTP ${projRes.status}`);
    projectAId = (await projRes.json())[0].id;

    const mqttUsername = `flux_dev_p5v_${Date.now().toString(16)}`;
    const devRes = await fetch(`${SUPABASE_URL}/rest/v1/devices`, {
      method: "POST",
      headers: headers(userA.token),
      body: JSON.stringify({
        project_id: projectAId,
        name: "Phase05 Virtual Sim",
        hardware_type: "virtual_simulator",
        mqtt_username: mqttUsername,
        credential_hint: "••••test",
        created_by: userA.userId,
      }),
    });
    assert.equal(devRes.status, 201, `Create virtual device failed: HTTP ${devRes.status}`);
    const deviceA = (await devRes.json())[0];

    const provRes = await fetch(`${SUPABASE_URL}/rest/v1/devices?id=eq.${deviceA.id}`, {
      method: "PATCH",
      headers: headers(userA.token),
      body: JSON.stringify({ provisioning_status: "provisioned" }),
    });
    assert.equal(provRes.status, 200, `Failed to mark virtual device provisioned: HTTP ${provRes.status}`);
    console.log(`[PASS] Created & provisioned disposable Virtual Simulator device ${deviceA.id}`);

    // 3. Direct browser REST write to events must be rejected by REVOKE/RLS
    const directInsert = await fetch(`${SUPABASE_URL}/rest/v1/events`, {
      method: "POST",
      headers: headers(userA.token),
      body: JSON.stringify({
        project_id: projectAId,
        device_id: deviceA.id,
        event_type: "system",
        severity: "info",
        summary: "Spoofed client event",
      }),
    });
    assert.equal(
      directInsert.ok,
      false,
      `Expected REVOKE/RLS denial for direct POST /events, got HTTP ${directInsert.status}`
    );
    console.log(`[PASS] Direct browser INSERT on public.events rejected (HTTP ${directInsert.status})`);

    // 4. Subscribe User B via Realtime to public.events (must NOT receive User A events)
    realtimeClientB = createClient(SUPABASE_URL, ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    await realtimeClientB.realtime.setAuth(userB.token);

    let leakedToUserB = false;
    await new Promise((resolve) => {
      const timeout = setTimeout(resolve, 2500);
      channelB = realtimeClientB
        .channel(`p5-isolation-${Date.now()}`)
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "events" },
          (payload) => {
            if (payload?.new?.project_id === projectAId) {
              leakedToUserB = true;
            }
          }
        )
        .subscribe((status) => {
          if (status === "SUBSCRIBED") {
            clearTimeout(timeout);
            resolve();
          }
        });
    });

    // 5. Exercise ingest-log Edge Function auth gates
    const fnUrl = `${SUPABASE_URL}/functions/v1/ingest-log`;
    const validEnvelope = {
      topic: `flux/v1/devices/${deviceA.id}/logs`,
      username: mqttUsername,
      clientid: "p5-verify-client",
      payload: {
        schema_version: 1,
        level: "info",
        message: "Phase05 live verify heartbeat",
        timestamp: new Date().toISOString(),
      },
    };

    const r401Missing = await fetch(fnUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(validEnvelope),
    });
    assert.equal(r401Missing.status, 401, `Expected 401 for missing secret, got ${r401Missing.status}`);

    const r401Bad = await fetch(fnUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer wrong-secret-token-value-1234",
      },
      body: JSON.stringify(validEnvelope),
    });
    assert.equal(r401Bad.status, 401, `Expected 401 for wrong secret, got ${r401Bad.status}`);

    const r403Spoof = await fetch(fnUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${WEBHOOK_SECRET}`,
      },
      body: JSON.stringify({
        ...validEnvelope,
        username: "flux_dev_spoofed_identity",
      }),
    });
    assert.equal(r403Spoof.status, 403, `Expected 403 for spoofed username, got ${r403Spoof.status}`);

    const r413Big = await fetch(fnUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${WEBHOOK_SECRET}`,
      },
      body: "a".repeat(4200),
    });
    assert.equal(r413Big.status, 413, `Expected 413 for oversized payload, got ${r413Big.status}`);

    const r200 = await fetch(fnUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${WEBHOOK_SECRET}`,
      },
      body: JSON.stringify(validEnvelope),
    });
    assert.equal(r200.status, 200, `Expected 200 for valid ingest-log, got ${r200.status}`);
    console.log("[PASS] Live ingest-log gates verified (401, 401, 403, 413, 200)");

    // Allow Realtime a moment to deliver any leaked event if RLS were broken
    await new Promise((r) => setTimeout(r, 1500));
    assert.equal(leakedToUserB, false, "SECURITY FAILURE: User B received User A event over Realtime!");
    console.log("[PASS] Private Supabase Realtime isolation verified (User B received 0 events)");

    // 6. Verify User A reads the event via RLS while User B reads 0 rows
    const evtARes = await fetch(
      `${SUPABASE_URL}/rest/v1/events?project_id=eq.${projectAId}&select=id,event_type,severity,summary`,
      { headers: headers(userA.token) }
    );
    assert.equal(evtARes.status, 200);
    const evtA = await evtARes.json();
    assert.ok(
      evtA.some((e) => e.event_type === "log" && e.summary.includes("Phase05 live verify heartbeat")),
      "Expected User A to read ingested log event"
    );

    const evtBRes = await fetch(
      `${SUPABASE_URL}/rest/v1/events?project_id=eq.${projectAId}&select=id,event_type,summary`,
      { headers: headers(userB.token) }
    );
    assert.equal(evtBRes.status, 200);
    const evtB = await evtBRes.json();
    assert.equal(evtB.length, 0, "Expected User B to see 0 events from User A's project");
    console.log("[PASS] Multi-tenant events RLS verified (User A sees event, User B sees 0 rows)");
  } finally {
    if (realtimeClientB) {
      await realtimeClientB.removeAllChannels().catch(() => {});
      realtimeClientB.realtime.disconnect();
    }
    if (projectAId) {
      await fetch(`${SUPABASE_URL}/rest/v1/projects?id=eq.${projectAId}`, {
        method: "DELETE",
        headers: headers(userA.token),
      }).catch(() => {});
      console.log("[PASS] Cleaned up Phase 05 temporary verification project");
    }
  }
}

run().catch((err) => {
  console.error("[P5-VERIFY] FAILED:", err);
  process.exit(1);
});
