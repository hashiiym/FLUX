import type { NextRequest } from "next/server";
import { parseJsonBody, requireApiAuth, serviceResultToResponse } from "@/lib/api-auth";
import {
  deleteDeviceForProject,
  getDeviceByIdForProject,
  revokeDeviceForProject,
  updateDeviceForProject,
} from "@/lib/devices-service";

interface RouteContext {
  params: Promise<{ id: string; deviceId: string }>;
}

export async function GET(_request: NextRequest, context: RouteContext) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const { id, deviceId } = await context.params;
  const result = await getDeviceByIdForProject(auth.supabase, id, deviceId);
  return serviceResultToResponse(result);
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const body = await parseJsonBody(request);
  if (!body.ok) return body.response;

  const { id, deviceId } = await context.params;
  const payload = body.data as Record<string, unknown> | null;

  if (payload && payload.action === "revoke") {
    const revokeRes = await revokeDeviceForProject(
      auth.supabase,
      auth.user.id,
      id,
      deviceId
    );
    return serviceResultToResponse(revokeRes);
  }

  const result = await updateDeviceForProject(
    auth.supabase,
    auth.user.id,
    id,
    deviceId,
    body.data
  );
  return serviceResultToResponse(result);
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const { id, deviceId } = await context.params;
  const result = await deleteDeviceForProject(auth.supabase, auth.user.id, id, deviceId);
  return serviceResultToResponse(result);
}
