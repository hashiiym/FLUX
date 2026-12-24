import type { NextRequest } from "next/server";
import { parseJsonBody, requireApiAuth, serviceResultToResponse } from "@/lib/api-auth";
import {
  createDashboardForProject,
  listDashboardsForProject,
} from "@/lib/dashboards-service";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: NextRequest, context: RouteContext) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const result = await listDashboardsForProject(auth.supabase, id);
  return serviceResultToResponse(result);
}

export async function POST(request: NextRequest, context: RouteContext) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const body = await parseJsonBody(request);
  if (!body.ok) return body.response;

  const { id } = await context.params;
  const result = await createDashboardForProject(auth.supabase, auth.user.id, id, body.data);
  return serviceResultToResponse(result, 201);
}
