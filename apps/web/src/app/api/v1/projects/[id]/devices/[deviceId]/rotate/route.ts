import type { NextRequest } from "next/server";
import { requireApiAuth, serviceResultToResponse } from "@/lib/api-auth";
import { rotateDeviceCredentialsForProject } from "@/lib/devices-service";

interface RouteContext {
  params: Promise<{ id: string; deviceId: string }>;
}

export async function POST(_request: NextRequest, context: RouteContext) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const { id, deviceId } = await context.params;
  const result = await rotateDeviceCredentialsForProject(
    auth.supabase,
    auth.user.id,
    id,
    deviceId
  );
  return serviceResultToResponse(result);
}
