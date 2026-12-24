import type { NextRequest } from "next/server";
import { parseJsonBody, requireApiAuth, serviceResultToResponse } from "@/lib/api-auth";
import { issueDeviceCommand, listDeviceCommands } from "@/lib/commands-service";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(request: NextRequest, context: RouteContext) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const rawLimit = Number(request.nextUrl.searchParams.get("limit") ?? 25);
  const limit = Number.isFinite(rawLimit) ? rawLimit : 25;

  const result = await listDeviceCommands(auth.supabase, id, limit);
  return serviceResultToResponse(result);
}

export async function POST(request: NextRequest, context: RouteContext) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const body = await parseJsonBody(request);
  if (!body.ok) return body.response;

  const { id } = await context.params;
  const result = await issueDeviceCommand(auth.supabase, id, body.data);
  const status = result.success && !result.data.duplicate ? 201 : 200;
  return serviceResultToResponse(result, status);
}
