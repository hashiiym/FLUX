import type { NextRequest } from "next/server";
import { parseJsonBody, requireApiAuth, serviceResultToResponse } from "@/lib/api-auth";
import {
  deleteDashboardForProject,
  getDashboardByIdForProject,
  updateDashboardForProject,
} from "@/lib/dashboards-service";

interface RouteContext {
  params: Promise<{ id: string; dashboardId: string }>;
}

export async function GET(_request: NextRequest, context: RouteContext) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const { id, dashboardId } = await context.params;
  const result = await getDashboardByIdForProject(auth.supabase, id, dashboardId);
  return serviceResultToResponse(result);
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const body = await parseJsonBody(request);
  if (!body.ok) return body.response;

  const { id, dashboardId } = await context.params;
  const result = await updateDashboardForProject(auth.supabase, id, dashboardId, body.data);
  return serviceResultToResponse(result);
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const { id, dashboardId } = await context.params;
  const result = await deleteDashboardForProject(auth.supabase, id, dashboardId);
  return serviceResultToResponse(result);
}
