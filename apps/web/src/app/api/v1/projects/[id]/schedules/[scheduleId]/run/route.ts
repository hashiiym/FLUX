import type { NextRequest } from "next/server";
import { requireApiAuth, serviceResultToResponse } from "@/lib/api-auth";
import { runDeviceScheduleNow } from "@/lib/automations-service";

interface RouteContext {
  params: Promise<{ id: string; scheduleId: string }>;
}

export async function POST(_request: NextRequest, context: RouteContext) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const { id, scheduleId } = await context.params;
  const result = await runDeviceScheduleNow(auth.supabase, id, scheduleId);
  return serviceResultToResponse(result, 200);
}
