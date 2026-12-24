import { NextResponse } from "next/server";
import { z } from "zod";
import { createDashboardForProject, getDashboardByIdForProject } from "@/lib/dashboards-service";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { listWidgetsForDashboard, saveWidgetsForDashboard } from "@/lib/widgets-service";

const uuidCheck = z.string().uuid();

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string; dashboardId: string }> }
) {
  const { id, dashboardId } = await context.params;
  if (!uuidCheck.safeParse(id).success || !uuidCheck.safeParse(dashboardId).success) {
    return NextResponse.json(
      { success: false, error: { code: "INVALID_ID", message: "Invalid identifier." } },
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

  const [sourceDashRes, sourceWidgetsRes] = await Promise.all([
    getDashboardByIdForProject(supabase, id, dashboardId),
    listWidgetsForDashboard(supabase, id, dashboardId),
  ]);

  if (!sourceDashRes.success) {
    return NextResponse.json(
      { success: false, error: sourceDashRes.error },
      { status: sourceDashRes.status }
    );
  }

  const nextName = `${sourceDashRes.data.name.slice(0, 68)} Copy`;
  const createdDash = await createDashboardForProject(supabase, user.id, id, {
    name: nextName,
    description: sourceDashRes.data.description,
  });

  if (!createdDash.success) {
    return NextResponse.json(
      { success: false, error: createdDash.error },
      { status: createdDash.status }
    );
  }

  if (sourceWidgetsRes.success && sourceWidgetsRes.data.length > 0) {
    const clonedWidgets = sourceWidgetsRes.data.map((w) => ({
      widget_type: w.widget_type,
      title: w.title,
      bindings: w.bindings,
      config: w.config,
      layout: w.layout,
    }));
    await saveWidgetsForDashboard(supabase, id, createdDash.data.id, clonedWidgets);
  }

  return NextResponse.json({ success: true, data: createdDash.data }, { status: 201 });
}
