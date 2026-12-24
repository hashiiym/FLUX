import type { NextRequest } from "next/server";
import { requireApiAuth, serviceResultToResponse } from "@/lib/api-auth";
import { getCommandByIdForUser } from "@/lib/commands-service";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: NextRequest, context: RouteContext) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const result = await getCommandByIdForUser(auth.supabase, id);
  return serviceResultToResponse(result);
}
