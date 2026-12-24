import type { NextRequest } from "next/server";
import { requireApiAuth, serviceResultToResponse } from "@/lib/api-auth";
import { getDeviceTelemetryHistory } from "@/lib/telemetry-history-service";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(request: NextRequest, context: RouteContext) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const search = request.nextUrl.searchParams;
  const range = search.get("range") ?? "24h";
  const channelKey = search.get("channel");

  const result = await getDeviceTelemetryHistory(auth.supabase, id, {
    range,
    channelKey,
  });
  return serviceResultToResponse(result);
}
