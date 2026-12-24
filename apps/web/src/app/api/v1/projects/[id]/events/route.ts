import type { NextRequest } from "next/server";
import { requireApiAuth, serviceResultToResponse } from "@/lib/api-auth";
import { listProjectEvents } from "@/lib/events-service";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(request: NextRequest, context: RouteContext) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const sp = request.nextUrl.searchParams;

  const result = await listProjectEvents(auth.supabase, id, {
    deviceId: sp.get("deviceId") || undefined,
    type: sp.get("type") ?? "all",
    severity: sp.get("severity") ?? "all",
    limit: sp.get("limit") ?? "80",
  });

  return serviceResultToResponse(result);
}
