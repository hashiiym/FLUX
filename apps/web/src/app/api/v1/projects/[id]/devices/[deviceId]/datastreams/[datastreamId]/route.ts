import type { NextRequest } from "next/server";
import { parseJsonBody, requireApiAuth, serviceResultToResponse } from "@/lib/api-auth";
import {
  deleteDatastreamForDevice,
  updateDatastreamForDevice,
} from "@/lib/datastreams-service";

interface RouteContext {
  params: Promise<{ id: string; deviceId: string; datastreamId: string }>;
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const body = await parseJsonBody(request);
  if (!body.ok) return body.response;

  const { id, deviceId, datastreamId } = await context.params;
  const result = await updateDatastreamForDevice(
    auth.supabase,
    auth.user.id,
    id,
    deviceId,
    datastreamId,
    body.data
  );
  return serviceResultToResponse(result);
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const { id, deviceId, datastreamId } = await context.params;
  const result = await deleteDatastreamForDevice(
    auth.supabase,
    auth.user.id,
    id,
    deviceId,
    datastreamId
  );
  return serviceResultToResponse(result);
}
