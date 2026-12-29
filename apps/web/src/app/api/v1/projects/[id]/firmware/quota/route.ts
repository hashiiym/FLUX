import { NextResponse } from "next/server";
import { z } from "zod";
import { isSandboxAuthConfigured } from "@/lib/cloud-compile";
import { getProjectByIdForUser } from "@/lib/projects-service";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const uuidCheck = z.string().uuid();

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!uuidCheck.safeParse(id).success) {
    return NextResponse.json(
      { success: false, error: { code: "INVALID_ID", message: "Invalid project ID." } },
      { status: 400 }
    );
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { success: false, error: { code: "UNCONFIGURED", message: "Auth unavailable." } },
      { status: 503 }
    );
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Sign in required." } },
      { status: 401 }
    );
  }

  const projRes = await getProjectByIdForUser(supabase, id);
  if (!projRes.success) {
    return NextResponse.json(
      { success: false, error: { code: "NOT_FOUND", message: "Project not found." } },
      { status: 404 }
    );
  }

  const sandboxCredentialsReady = isSandboxAuthConfigured();
  const { data: rpcQuota, error: rpcErr } = await supabase.rpc("get_cloud_build_quota_status");

  if (rpcErr || !rpcQuota || typeof rpcQuota !== "object") {
    return NextResponse.json(
      {
        success: true,
        data: {
          available: false,
          blockedReason: "Cannot read build limits. Check the database connection and Phase 10 migration.",
          cloudCompileEnabled: sandboxCredentialsReady,
          sandboxCredentialsReady,
          userTodayCount: 0,
          userDailyLimit: 10,
          userMonthCount: 0,
          userMonthlyLimit: 30,
          globalActiveCount: 0,
          maxConcurrentGlobal: 2,
          globalCpuMsMonth: 0,
          globalCpuMsLimit: 8640000,
          globalEgressBytesMonth: 0,
          globalEgressBytesLimit: 12884901888,
          globalBuildsMonth: 0,
        },
      },
      { status: 200 }
    );
  }

  const quotaObj = rpcQuota as Record<string, unknown>;
  const available = Boolean(quotaObj.available) && sandboxCredentialsReady;
  const blockedReason = available
    ? null
    : !sandboxCredentialsReady
      ? "Cloud compiler credentials are missing. Use Quick Setup or configure Sandbox."
      : typeof quotaObj.blockedReason === "string" && quotaObj.blockedReason
        ? quotaObj.blockedReason
        : "Cloud compilation is currently disabled.";

  return NextResponse.json(
    {
      success: true,
      data: {
        ...quotaObj,
        available,
        blockedReason,
        sandboxCredentialsReady,
      },
    },
    { status: 200 }
  );
}
