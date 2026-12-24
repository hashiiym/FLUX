/**
 * FLUX Phase 09 Live Multi-Tenant & RLS Verification
 * Verifies onboarding_state, firmware_sketches, device_templates,
 * automation_executions, and notification_preferences isolation cleanly.
 */
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { createClient } from "../../apps/web/node_modules/@supabase/supabase-js/dist/index.mjs";

function loadEnv(p) {
  if (!fs.existsSync(p)) return;
  for (const l of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = l.match(/^\s*([^#=]+?)=(.*)$/);
    if (m) {
      const k = m[1].trim();
      const v = m[2].trim().replace(/^["']|["']$/g, "");
      if (k && v && !process.env[k]) process.env[k] = v;
    }
  }
}

loadEnv(path.resolve("tools/supabase-verify/.env"));
loadEnv(path.resolve("apps/web/.env.local"));

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const userAEmail = process.env.FLUX_TEST_USER_A_EMAIL;
const userAPass = process.env.FLUX_TEST_USER_A_PASSWORD;
const userBEmail = process.env.FLUX_TEST_USER_B_EMAIL;
const userBPass = process.env.FLUX_TEST_USER_B_PASSWORD;

if (!url || !anonKey || !userAEmail || !userAPass || !userBEmail || !userBPass) {
  console.error("[PHASE09-VERIFY] Missing Supabase URL, key, or two-user test credentials.");
  process.exit(1);
}

const clientA = createClient(url, anonKey, { auth: { persistSession: false } });
const clientB = createClient(url, anonKey, { auth: { persistSession: false } });

const authA = await clientA.auth.signInWithPassword({ email: userAEmail, password: userAPass });
const authB = await clientB.auth.signInWithPassword({ email: userBEmail, password: userBPass });
assert.equal(authA.error, null, "User A sign-in failed");
assert.equal(authB.error, null, "User B sign-in failed");
const uidA = authA.data.user.id;
const uidB = authB.data.user.id;
console.log("[PASS] Signed in two independent test users");

let projectAId = null;

try {
  // 1. User A creates temporary project
  const projRes = await clientA
    .from("projects")
    .insert({ owner_id: uidA, name: `Phase09 Verify ${Date.now()}`, description: "Temp verification" })
    .select("id")
    .single();
  assert.equal(projRes.error, null, "Project A creation failed");
  projectAId = projRes.data.id;

  // 2. Profiles onboarding_state self-only update & isolation
  const profAUpd = await clientA
    .from("profiles")
    .upsert({ id: uidA, onboarding_state: { status: "in_progress", step: 3, tourStep: 1, tourCompleted: false } }, { onConflict: "id" })
    .select("onboarding_state")
    .single();
  assert.equal(profAUpd.error, null, "User A onboarding upsert failed");

  const crossProfUpd = await clientB
    .from("profiles")
    .update({ onboarding_state: { status: "skipped", step: 1 } })
    .eq("id", uidA)
    .select("id");
  assert.equal((crossProfUpd.data ?? []).length, 0, "User B must not modify User A profile");
  console.log("[PASS] Per-user profiles.onboarding_state isolation verified");

  // 3. Firmware sketches creation + cross-tenant denial
  const sketchRes = await clientA
    .from("firmware_sketches")
    .insert({
      project_id: projectAId,
      name: "Verify RGB Sketch",
      board_fqbn: "esp32:esp32:esp32",
      files: [{ name: "rgb.ino", content: "void setup(){} void loop(){}" }],
      created_by: uidA,
    })
    .select("id")
    .single();
  assert.equal(sketchRes.error, null, "Sketch creation failed");

  const sketchBRead = await clientB
    .from("firmware_sketches")
    .select("id")
    .eq("project_id", projectAId);
  assert.equal((sketchBRead.data ?? []).length, 0, "User B saw User A sketch");

  const sketchBInsert = await clientB
    .from("firmware_sketches")
    .insert({
      project_id: projectAId,
      name: "Injected",
      files: [{ name: "x.ino", content: "void setup(){}" }],
      created_by: uidB,
    });
  assert.notEqual(sketchBInsert.error, null, "User B insert into Project A sketches must fail");
  console.log("[PASS] firmware_sketches tenant isolation verified");

  // 4. Device templates creation + cross-tenant denial
  const tplRes = await clientA
    .from("device_templates")
    .insert({
      project_id: projectAId,
      name: "Verify Temp Template",
      category: "test",
      hardware_type: "esp32",
      datastreams_spec: [{ channelKey: "temp", name: "Temp", dataType: "float", direction: "telemetry" }],
      widgets_spec: [],
      created_by: uidA,
    })
    .select("id")
    .single();
  assert.equal(tplRes.error, null, "Template creation failed");

  const tplBRead = await clientB
    .from("device_templates")
    .select("id")
    .eq("project_id", projectAId);
  assert.equal((tplBRead.data ?? []).length, 0, "User B saw User A device template");
  console.log("[PASS] device_templates tenant isolation verified");

  // 5. automation_executions direct browser INSERT denied + notification_preferences isolation
  const execInsert = await clientA.from("automation_executions").insert({
    project_id: projectAId,
    status: "triggered",
    message: "forged",
  });
  assert.notEqual(execInsert.error, null, "Direct browser INSERT into automation_executions must fail");

  const prefA = await clientA
    .from("notification_preferences")
    .upsert({ user_id: uidA, in_app_enabled: true, browser_push_opt_in: false, min_severity: "warn" }, { onConflict: "user_id" })
    .select("user_id")
    .single();
  assert.equal(prefA.error, null, "Notification preferences upsert failed");

  const prefCross = await clientB.from("notification_preferences").select("*").eq("user_id", uidA);
  assert.equal((prefCross.data ?? []).length, 0, "User B must not read User A notification preferences");
  console.log("[PASS] automation_executions write-lock & notification_preferences RLS verified");
} finally {
  if (projectAId) {
    await clientA.from("projects").delete().eq("id", projectAId);
  }
  await clientA
    .from("profiles")
    .update({
      onboarding_state: {
        status: "not_started",
        step: 1,
        tourStep: 0,
        tourCompleted: false,
        projectId: null,
        deviceId: null,
        dismissedAt: null,
        completedAt: null,
      },
    })
    .eq("id", uidA);
  console.log("[PASS] Cleaned up Phase 09 verification project & reset test profile state");
}
