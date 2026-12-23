import type { NextRequest } from "next/server";
import { parseJsonBody, requireApiAuth, serviceResultToResponse } from "@/lib/api-auth";
import {
  createDatastreamForDevice,
  listDatastreamsForDevice,
} from "@/lib/datastreams-service";

interface RouteContext {
  params: Promise<{ id: string; deviceId: string }>;
}

export async function GET(_request: NextRequest, context: RouteContext) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const { id, deviceId } = await context.params;
  const result = await listDatastreamsForDevice(auth.supabase, id, deviceId);
  return serviceResultToResponse(result);
}

export async function POST(request: NextRequest, context: RouteContext) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const body = await parseJsonBody(request);
  if (!body.ok) return body.response;

  const { id, deviceId } = await context.params;
  const result = await createDatastreamForDevice(
    auth.supabase,
    auth.user.id,
    id,
    deviceId,
    body.data
  );
  return serviceResultToResponse(result, 201);
}
