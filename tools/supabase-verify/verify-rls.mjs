import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Loads non-empty values from local env files into process.env without
 * letting blank entries override already-populated values.
 */
function loadNonEmptyEnvFiles() {
  const candidates = [
    path.resolve(__dirname, ".env"),
    path.resolve(__dirname, "..", ".env"),
    path.resolve(__dirname, "..", "..", "apps", "web", ".env.local"),
  ];
  for (const filePath of candidates) {
    if (!fs.existsSync(filePath)) continue;
    const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
    for (const line of lines) {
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
    throw new Error(`Sign-in failed for ${label}: HTTP ${res.status} ${body.error_description || body.msg || ""}`);
  }
  return { token: body.access_token, userId: body.user.id };
}

async function run() {
  if (!SUPABASE_URL || !ANON_KEY) {
    console.error("[RLS-VERIFY] Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.");
    process.exit(2);
  }

  // 1. Anonymous denial checks
  for (const table of ["projects", "profiles", "project_members"]) {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}?select=*`, {
      headers: headers(null),
    });
    if (res.status !== 401 && res.status !== 403) {
      throw new Error(`Expected 401/403 for anonymous SELECT on ${table}, got HTTP ${res.status}`);
    }
    console.log(`[PASS] Anonymous SELECT on ${table} denied (HTTP ${res.status})`);
  }

  // 2. Auth settings check
  const settingsRes = await fetch(`${SUPABASE_URL}/auth/v1/settings`, {
    headers: { apikey: ANON_KEY },
  });
  if (!settingsRes.ok) {
    throw new Error(`Failed to fetch /auth/v1/settings: HTTP ${settingsRes.status}`);
  }
  const settings = await settingsRes.json();
  console.log(
    `[INFO] Auth settings: disable_signup=${Boolean(settings.disable_signup)}, email_enabled=${Boolean(settings.external?.email)}`
  );
  if (!settings.disable_signup && !process.env.FLUX_INVITE_CODE?.trim()) {
    console.log(
      "[WARN] Public signup is enabled in Supabase and FLUX_INVITE_CODE is unset. Disable signups in Supabase Auth for Phase 01 invite-only enforcement."
    );
  }

  // 3. Optional two-user live RLS isolation tests
  const emailA = process.env.FLUX_TEST_USER_A_EMAIL?.trim();
  const passA = process.env.FLUX_TEST_USER_A_PASSWORD?.trim();
  const emailB = process.env.FLUX_TEST_USER_B_EMAIL?.trim();
  const passB = process.env.FLUX_TEST_USER_B_PASSWORD?.trim();

  if (!emailA || !passA || !emailB || !passB) {
    console.log(
      "[INFO] Two-user live isolation skipped (set FLUX_TEST_USER_A_* and FLUX_TEST_USER_B_* in tools/supabase-verify/.env)."
    );
    return;
  }

  const userA = await signIn(emailA, passA, "User A");
  const userB = await signIn(emailB, passB, "User B");
  console.log("[PASS] Signed in two independent test users");

  // User A creates a project -> atomic owner membership
  const createRes = await fetch(`${SUPABASE_URL}/rest/v1/projects`, {
    method: "POST",
    headers: headers(userA.token),
    body: JSON.stringify({
      owner_id: userA.userId,
      name: `RLS Verify ${Date.now()}`,
      description: "Automated multi-tenant verification",
    }),
  });
  const created = await createRes.json();
  if (!createRes.ok || !Array.isArray(created) || !created[0]?.id) {
    throw new Error(`Project creation failed: HTTP ${createRes.status} ${JSON.stringify(created)}`);
  }
  const projectId = created[0].id;
  console.log(`[PASS] User A created project ${projectId}`);

  try {
    // Verify atomic owner membership
    const memRes = await fetch(
      `${SUPABASE_URL}/rest/v1/project_members?project_id=eq.${projectId}&user_id=eq.${userA.userId}&select=role`,
      { headers: headers(userA.token) }
    );
    const memRows = await memRes.json();
    if (!Array.isArray(memRows) || memRows[0]?.role !== "owner") {
      throw new Error(`Expected atomic owner membership, got ${JSON.stringify(memRows)}`);
    }
    console.log("[PASS] Atomic owner membership verified in project_members");

    // User A cannot reassign owner_id
    const reassignRes = await fetch(`${SUPABASE_URL}/rest/v1/projects?id=eq.${projectId}`, {
      method: "PATCH",
      headers: headers(userA.token),
      body: JSON.stringify({ owner_id: userB.userId }),
    });
    if (reassignRes.ok) {
      throw new Error("Expected owner_id reassignment to be rejected");
    }
    console.log(`[PASS] Direct owner_id reassignment rejected (HTTP ${reassignRes.status})`);

    // User B cannot read User A's project
    const readBRes = await fetch(`${SUPABASE_URL}/rest/v1/projects?id=eq.${projectId}&select=*`, {
      headers: headers(userB.token),
    });
    const readBRows = await readBRes.json();
    if (!Array.isArray(readBRows) || readBRows.length !== 0) {
      throw new Error(`Cross-user SELECT leak: User B saw ${JSON.stringify(readBRows)}`);
    }
    console.log("[PASS] Cross-user SELECT isolated (0 rows returned to User B)");

    // User B cannot update or delete User A's project
    const updateBRes = await fetch(`${SUPABASE_URL}/rest/v1/projects?id=eq.${projectId}`, {
      method: "PATCH",
      headers: headers(userB.token),
      body: JSON.stringify({ name: "Hijacked" }),
    });
    const updatedBRows = await updateBRes.json();
    if (Array.isArray(updatedBRows) && updatedBRows.length > 0) {
      throw new Error("Cross-user UPDATE affected rows!");
    }
    console.log("[PASS] Cross-user UPDATE denied");

    const deleteBRes = await fetch(`${SUPABASE_URL}/rest/v1/projects?id=eq.${projectId}`, {
      method: "DELETE",
      headers: headers(userB.token),
    });
    const deletedBRows = await deleteBRes.json();
    if (Array.isArray(deletedBRows) && deletedBRows.length > 0) {
      throw new Error("Cross-user DELETE affected rows!");
    }
    console.log("[PASS] Cross-user DELETE denied");

    // User B cannot escalate role by inserting into project_members
    const escalateRes = await fetch(`${SUPABASE_URL}/rest/v1/project_members`, {
      method: "POST",
      headers: headers(userB.token),
      body: JSON.stringify({
        project_id: projectId,
        user_id: userB.userId,
        role: "owner",
      }),
    });
    if (escalateRes.ok) {
      throw new Error("Role escalation INSERT into project_members succeeded unexpectedly!");
    }
    console.log(`[PASS] Direct project_members role escalation denied (HTTP ${escalateRes.status})`);

    // User A can archive & restore own project
    const archiveRes = await fetch(`${SUPABASE_URL}/rest/v1/projects?id=eq.${projectId}`, {
      method: "PATCH",
      headers: headers(userA.token),
      body: JSON.stringify({ status: "archived" }),
    });
    const archivedRows = await archiveRes.json();
    if (!archiveRes.ok || archivedRows[0]?.status !== "archived") {
      throw new Error("Owner archive failed");
    }
    console.log("[PASS] Owner archive verified");
  } finally {
    // Cleanup: delete test project as User A
    const delRes = await fetch(`${SUPABASE_URL}/rest/v1/projects?id=eq.${projectId}`, {
      method: "DELETE",
      headers: headers(userA.token),
    });
    if (!delRes.ok) {
      console.error(`[WARN] Failed to clean up test project ${projectId}`);
    } else {
      console.log("[PASS] Owner project deletion & cleanup verified");
    }
  }
}

run().catch((err) => {
  console.error(`[FAIL] ${err.message}`);
  process.exit(1);
});
