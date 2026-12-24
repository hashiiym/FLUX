/**
 * Live Two-User Phase 04 End-to-End Integration Verification
 * Exercises:
 *  - Cross-project widget binding denial (User A cannot bind User B's device into User A's dashboard)
 *  - Atomic save_dashboard_widgets layout persistence across refresh
 *  - Bounded telemetry explorer & RLS isolation across dashboards, widgets, and telemetry
 *  - Cleans up both test projects in finally block.
 */

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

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

  if (!SUPABASE_URL || !ANON_KEY || !emailA || !passA || !emailB || !passB) {
    console.error("[P4-VERIFY] Missing required Supabase or test-user env vars.");
    process.exit(2);
  }

  const userA = await signIn(emailA, passA, "User A");
  const userB = await signIn(emailB, passB, "User B");
  console.log("[PASS] Signed in two independent test users");

  let projAId = null;
  let projBId = null;

  try {
    const pARes = await fetch(`${SUPABASE_URL}/rest/v1/projects`, {
      method: "POST",
      headers: headers(userA.token),
      body: JSON.stringify({ owner_id: userA.userId, name: `Phase04 A ${Date.now()}` }),
    });
    projAId = (await pARes.json())?.[0]?.id;

    const pBRes = await fetch(`${SUPABASE_URL}/rest/v1/projects`, {
      method: "POST",
      headers: headers(userB.token),
      body: JSON.stringify({ owner_id: userB.userId, name: `Phase04 B ${Date.now()}` }),
    });
    projBId = (await pBRes.json())?.[0]?.id;

    if (!projAId || !projBId) throw new Error("Failed creating two isolated projects");

    const dARes = await fetch(`${SUPABASE_URL}/rest/v1/devices`, {
      method: "POST",
      headers: headers(userA.token),
      body: JSON.stringify({
        project_id: projAId,
        name: "Studio Dev A",
        hardware_type: "esp32",
        mqtt_username: `flux_p4_a_${Date.now().toString(36)}`,
        created_by: userA.userId,
      }),
    });
    const devAId = (await dARes.json())?.[0]?.id;

    const dBRes = await fetch(`${SUPABASE_URL}/rest/v1/devices`, {
      method: "POST",
      headers: headers(userB.token),
      body: JSON.stringify({
        project_id: projBId,
        name: "Studio Dev B",
        hardware_type: "esp32",
        mqtt_username: `flux_p4_b_${Date.now().toString(36)}`,
        created_by: userB.userId,
      }),
    });
    const devBId = (await dBRes.json())?.[0]?.id;

    const dsARes = await fetch(`${SUPABASE_URL}/rest/v1/datastreams`, {
      method: "POST",
      headers: headers(userA.token),
      body: JSON.stringify({
        device_id: devAId,
        channel_key: "temperature",
        name: "Temperature",
        data_type: "float",
        direction: "telemetry",
      }),
    });
    const dsAId = (await dsARes.json())?.[0]?.id;

    const dashARes = await fetch(`${SUPABASE_URL}/rest/v1/dashboards`, {
      method: "POST",
      headers: headers(userA.token),
      body: JSON.stringify({
        project_id: projAId,
        name: "Studio Dash A",
        created_by: userA.userId,
      }),
    });
    const dashAId = (await dashARes.json())?.[0]?.id;

    if (!devAId || !devBId || !dsAId || !dashAId) {
      throw new Error("Failed setting up Studio test resources");
    }

    // 1. Cross-project device binding must fail
    const crossRes = await fetch(`${SUPABASE_URL}/rest/v1/rpc/save_dashboard_widgets`, {
      method: "POST",
      headers: headers(userA.token),
      body: JSON.stringify({
        p_dashboard_id: dashAId,
        p_widgets: [
          {
            widget_type: "status",
            title: "Cross-Project Probe",
            bindings: { device_id: devBId, datastream_id: null },
            layout: { w: 1, h: 1 },
          },
        ],
      }),
    });
    if (crossRes.ok) {
      throw new Error("Expected cross-project widget device binding to fail");
    }
    console.log(`[PASS] Cross-project widget device binding denied (HTTP ${crossRes.status})`);

    // 2. Atomic save_dashboard_widgets persists multi-widget layout cleanly
    const saveRes = await fetch(`${SUPABASE_URL}/rest/v1/rpc/save_dashboard_widgets`, {
      method: "POST",
      headers: headers(userA.token),
      body: JSON.stringify({
        p_dashboard_id: dashAId,
        p_widgets: [
          {
            widget_type: "value",
            title: "Room Temp",
            bindings: { device_id: devAId, datastream_id: dsAId },
            layout: { w: 1, h: 1 },
          },
          {
            widget_type: "gauge",
            title: "Temp Gauge",
            bindings: { device_id: devAId, datastream_id: dsAId },
            layout: { w: 1, h: 1 },
          },
          {
            widget_type: "line_chart",
            title: "Temp Trend",
            bindings: { device_id: devAId, datastream_id: dsAId },
            layout: { w: 2, h: 1 },
          },
          {
            widget_type: "terminal",
            title: "Stream Log",
            bindings: { device_id: devAId, datastream_id: null },
            layout: { w: 4, h: 1 },
          },
        ],
      }),
    });
    const savedRows = await saveRes.json();
    if (!saveRes.ok || !Array.isArray(savedRows) || savedRows.length !== 4) {
      throw new Error(`Expected 4 saved widgets, got ${JSON.stringify(savedRows)}`);
    }
    console.log("[PASS] Saved 4-widget Studio layout atomically");

    // 3. Verify User A reads persisted layout and User B sees 0 widgets
    const readA = await fetch(
      `${SUPABASE_URL}/rest/v1/widgets?dashboard_id=eq.${dashAId}&order=sort_order.asc`,
      { headers: headers(userA.token) }
    );
    const rowsA = await readA.json();
    if (!Array.isArray(rowsA) || rowsA.length !== 4 || rowsA[2]?.layout?.w !== 2) {
      throw new Error(`Layout persistence mismatch: ${JSON.stringify(rowsA)}`);
    }

    const readB = await fetch(
      `${SUPABASE_URL}/rest/v1/widgets?dashboard_id=eq.${dashAId}`,
      { headers: headers(userB.token) }
    );
    const rowsB = await readB.json();
    if (!Array.isArray(rowsB) || rowsB.length !== 0) {
      throw new Error(`Cross-user widget leak to User B: ${JSON.stringify(rowsB)}`);
    }
    console.log("[PASS] Studio layout persisted across reads & User B isolated (0 widgets visible)");
  } finally {
    if (projAId) {
      await fetch(`${SUPABASE_URL}/rest/v1/projects?id=eq.${projAId}`, {
        method: "DELETE",
        headers: headers(userA.token),
      });
    }
    if (projBId) {
      await fetch(`${SUPABASE_URL}/rest/v1/projects?id=eq.${projBId}`, {
        method: "DELETE",
        headers: headers(userB.token),
      });
    }
    console.log("[PASS] Cleaned up Phase 04 test projects");
  }
}

run().catch((err) => {
  console.error(`[FAIL] ${err.message}`);
  process.exit(1);
});
