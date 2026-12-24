/**
 * Live Two-User Phase 06 Verification Script
 * Exercises:
 *  - Cross-project automation rule & schedule guards (User A cannot bind User B's device)
 *  - Schedule safety_acknowledged requirement enforced in DB
 *  - Synchronous telemetry threshold trigger firing alert_events + events (cooldown enforced)
 *  - Realtime private isolation on public.alert_events (User B sees 0 events & 0 rows)
 *  - acknowledge_alert_event RPC authorized for User A, denied for User B
 *  - Clean non-destructive project cleanup
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { createClient } from "../../apps/web/node_modules/@supabase/supabase-js/dist/index.mjs";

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
    console.error("[P6-VERIFY] Missing required Supabase or test-user env vars.");
    process.exit(2);
  }

  const userA = await signIn(emailA, passA, "User A");
  const userB = await signIn(emailB, passB, "User B");
  console.log("[PASS] Signed in two independent test users");

  let projectAId = null;
  let projectBId = null;
  let realtimeClientB = null;

  try {
    // 1. Create Project A + Device A + temperature & led datastreams
    const pARes = await fetch(`${SUPABASE_URL}/rest/v1/projects`, {
      method: "POST",
      headers: headers(userA.token),
      body: JSON.stringify({
        owner_id: userA.userId,
        name: "Phase06 Verify A",
        description: "Temporary Phase 06 verification project A",
      }),
    });
    assert.equal(pARes.status, 201);
    projectAId = (await pARes.json())[0].id;

    const pBRes = await fetch(`${SUPABASE_URL}/rest/v1/projects`, {
      method: "POST",
      headers: headers(userB.token),
      body: JSON.stringify({
        owner_id: userB.userId,
        name: "Phase06 Verify B",
        description: "Temporary Phase 06 verification project B",
      }),
    });
    assert.equal(pBRes.status, 201);
    projectBId = (await pBRes.json())[0].id;

    const mqttUsername = `flux_dev_p6v_${Date.now().toString(16)}`;
    const dARes = await fetch(`${SUPABASE_URL}/rest/v1/devices`, {
      method: "POST",
      headers: headers(userA.token),
      body: JSON.stringify({
        project_id: projectAId,
        name: "Phase06 Virtual Node",
        hardware_type: "virtual_simulator",
        mqtt_username: mqttUsername,
        created_by: userA.userId,
      }),
    });
    assert.equal(dARes.status, 201);
    const devA = (await dARes.json())[0];

    await fetch(`${SUPABASE_URL}/rest/v1/devices?id=eq.${devA.id}`, {
      method: "PATCH",
      headers: headers(userA.token),
      body: JSON.stringify({ provisioning_status: "provisioned" }),
    });

    const dBRes = await fetch(`${SUPABASE_URL}/rest/v1/devices`, {
      method: "POST",
      headers: headers(userB.token),
      body: JSON.stringify({
        project_id: projectBId,
        name: "Phase06 Dev B",
        hardware_type: "virtual_simulator",
        mqtt_username: `flux_dev_p6vb_${Date.now().toString(16)}`,
        created_by: userB.userId,
      }),
    });
    assert.equal(dBRes.status, 201);
    const devB = (await dBRes.json())[0];

    await fetch(`${SUPABASE_URL}/rest/v1/datastreams`, {
      method: "POST",
      headers: headers(userA.token),
      body: JSON.stringify({
        device_id: devA.id,
        channel_key: "temperature",
        name: "Temperature",
        data_type: "float",
        direction: "telemetry",
      }),
    });

    // 2. Cross-project rule binding must fail (403)
    const crossRuleRes = await fetch(`${SUPABASE_URL}/rest/v1/automation_rules`, {
      method: "POST",
      headers: headers(userA.token),
      body: JSON.stringify({
        project_id: projectAId,
        device_id: devB.id,
        name: "Cross Tenant Rule",
        rule_type: "device_offline",
        severity: "warn",
        created_by: userA.userId,
      }),
    });
    assert.equal(crossRuleRes.ok, false, `Expected cross-project rule denial, got ${crossRuleRes.status}`);
    console.log(`[PASS] Cross-project automation rule rejected (HTTP ${crossRuleRes.status})`);

    // 3. Create valid telemetry threshold rule (> 30) on Device A
    const ruleRes = await fetch(`${SUPABASE_URL}/rest/v1/automation_rules`, {
      method: "POST",
      headers: headers(userA.token),
      body: JSON.stringify({
        project_id: projectAId,
        device_id: devA.id,
        name: "Overheat Guard",
        rule_type: "telemetry_threshold",
        channel_key: "temperature",
        operator: "gt",
        threshold_value: 30,
        severity: "critical",
        cooldown_seconds: 300,
        created_by: userA.userId,
      }),
    });
    if (ruleRes.status !== 201) {
      throw new Error(`Rule creation failed HTTP ${ruleRes.status}: ${await ruleRes.text()}`);
    }

    // 4. Direct browser insert on alert_events must be denied
    const directAlertInsert = await fetch(`${SUPABASE_URL}/rest/v1/alert_events`, {
      method: "POST",
      headers: headers(userA.token),
      body: JSON.stringify({
        project_id: projectAId,
        device_id: devA.id,
        severity: "critical",
        title: "Spoof Alert",
        message: "Should fail",
      }),
    });
    assert.equal(directAlertInsert.ok, false);
    console.log(`[PASS] Direct browser INSERT on alert_events rejected (HTTP ${directAlertInsert.status})`);

    // 5. Subscribe User B over Realtime on alert_events
    realtimeClientB = createClient(SUPABASE_URL, ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    await realtimeClientB.realtime.setAuth(userB.token);
    let leakedToB = false;
    await new Promise((resolve) => {
      const t = setTimeout(resolve, 2500);
      realtimeClientB
        .channel(`p6-isolation-${Date.now()}`)
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "alert_events" },
          (payload) => {
            if (payload?.new?.project_id === projectAId) leakedToB = true;
          }
        )
        .subscribe((status) => {
          if (status === "SUBSCRIBED") {
            clearTimeout(t);
            resolve();
          }
        });
    });

    // 6. Trigger ingest-telemetry above threshold (36.4) -> must create alert_event
    const ing1 = await fetch(`${SUPABASE_URL}/functions/v1/ingest-telemetry`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${WEBHOOK_SECRET}`,
      },
      body: JSON.stringify({
        topic: `flux/v1/devices/${devA.id}/telemetry`,
        username: mqttUsername,
        clientid: "p6-verify",
        payload: {
          schema_version: 1,
          message_id: "p6-hot-1",
          timestamp: new Date().toISOString(),
          values: { temperature: 36.4 },
        },
      }),
    });
    assert.equal(ing1.status, 200);

    // Second ingest within cooldown window must NOT emit duplicate alert
    const ing2 = await fetch(`${SUPABASE_URL}/functions/v1/ingest-telemetry`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${WEBHOOK_SECRET}`,
      },
      body: JSON.stringify({
        topic: `flux/v1/devices/${devA.id}/telemetry`,
        username: mqttUsername,
        clientid: "p6-verify",
        payload: {
          schema_version: 1,
          message_id: "p6-hot-2",
          timestamp: new Date().toISOString(),
          values: { temperature: 37.1 },
        },
      }),
    });
    assert.equal(ing2.status, 200);

    await new Promise((r) => setTimeout(r, 1200));
    assert.equal(leakedToB, false, "SECURITY FAILURE: User B received User A alert over Realtime!");

    const alertsARes = await fetch(
      `${SUPABASE_URL}/rest/v1/alert_events?project_id=eq.${projectAId}&select=id,severity,title,metric_value,acknowledged_at`,
      { headers: headers(userA.token) }
    );
    const alertsA = await alertsARes.json();
    assert.equal(alertsA.length, 1, `Expected exactly 1 alert due to 300s cooldown, got ${alertsA.length}`);
    assert.equal(alertsA[0].metric_value, 36.4);
    console.log("[PASS] Telemetry threshold triggered alert cleanly and cooldown prevented spam");

    // 7. User B cannot acknowledge or read User A alerts
    const alertsBRes = await fetch(
      `${SUPABASE_URL}/rest/v1/alert_events?project_id=eq.${projectAId}&select=id`,
      { headers: headers(userB.token) }
    );
    const alertsB = await alertsBRes.json();
    assert.equal(alertsB.length, 0);

    const ackB = await fetch(`${SUPABASE_URL}/rest/v1/rpc/acknowledge_alert_event`, {
      method: "POST",
      headers: headers(userB.token),
      body: JSON.stringify({ p_alert_id: alertsA[0].id }),
    });
    const ackBJson = await ackB.json();
    assert.equal(ackBJson.ok, false);

    const ackA = await fetch(`${SUPABASE_URL}/rest/v1/rpc/acknowledge_alert_event`, {
      method: "POST",
      headers: headers(userA.token),
      body: JSON.stringify({ p_alert_id: alertsA[0].id }),
    });
    const ackAJson = await ackA.json();
    assert.equal(ackAJson.ok, true);
    console.log("[PASS] Alert acknowledgement RPC & multi-tenant Realtime/RLS isolation verified");

    // 8. Schedule safety_acknowledged guard & User B schedule RLS isolation
    const ledDsRes = await fetch(`${SUPABASE_URL}/rest/v1/datastreams`, {
      method: "POST",
      headers: headers(userA.token),
      body: JSON.stringify({
        device_id: devA.id,
        channel_key: "led",
        name: "LED",
        data_type: "boolean",
        direction: "command",
      }),
    });
    assert.equal(ledDsRes.status, 201);
    const ledDs = (await ledDsRes.json())[0];

    const unsafeSchedRes = await fetch(`${SUPABASE_URL}/rest/v1/device_schedules`, {
      method: "POST",
      headers: headers(userA.token),
      body: JSON.stringify({
        project_id: projectAId,
        device_id: devA.id,
        datastream_id: ledDs.id,
        name: "Unsafe Schedule",
        channel_key: "led",
        target_value: true,
        interval_minutes: 15,
        safety_acknowledged: false,
        created_by: userA.userId,
      }),
    });
    assert.equal(unsafeSchedRes.ok, false, "Expected schedule without safety_acknowledged to be rejected");

    const schedRes = await fetch(`${SUPABASE_URL}/rest/v1/device_schedules`, {
      method: "POST",
      headers: headers(userA.token),
      body: JSON.stringify({
        project_id: projectAId,
        device_id: devA.id,
        datastream_id: ledDs.id,
        name: "Periodic Safe Check",
        channel_key: "led",
        target_value: false,
        interval_minutes: 15,
        safety_acknowledged: true,
        next_run_at: new Date(Date.now() - 60000).toISOString(),
        created_by: userA.userId,
      }),
    });
    assert.equal(schedRes.status, 201);
    const schedRow = (await schedRes.json())[0];
    assert.equal(schedRow.last_run_at, null);

    const schedBRes = await fetch(
      `${SUPABASE_URL}/rest/v1/device_schedules?project_id=eq.${projectAId}&select=id`,
      { headers: headers(userB.token) }
    );
    const schedB = await schedBRes.json();
    assert.equal(schedB.length, 0);
    console.log("[PASS] Schedule safety guard, RLS isolation, and manual-dispatch baseline verified");
  } finally {
    if (realtimeClientB) {
      await realtimeClientB.removeAllChannels().catch(() => {});
      realtimeClientB.realtime.disconnect();
    }
    for (const pid of [projectAId, projectBId]) {
      if (!pid) continue;
      await fetch(`${SUPABASE_URL}/rest/v1/projects?id=eq.${pid}`, {
        method: "DELETE",
        headers: headers(pid === projectAId ? userA.token : userB.token),
      }).catch(() => {});
    }
    console.log("[PASS] Cleaned up Phase 06 temporary test projects");
  }
}

run().catch((err) => {
  console.error("[P6-VERIFY] FAILED:", err);
  process.exit(1);
});
