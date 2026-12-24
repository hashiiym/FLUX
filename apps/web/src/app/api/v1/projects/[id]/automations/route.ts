import { NextResponse, type NextRequest } from "next/server";
import { parseJsonBody, requireApiAuth, serviceResultToResponse } from "@/lib/api-auth";
import {
  createAutomationRuleForProject,
  createDeviceScheduleForProject,
  loadProjectAutomations,
} from "@/lib/automations-service";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: NextRequest, context: RouteContext) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const result = await loadProjectAutomations(auth.supabase, id);
  return serviceResultToResponse(result);
}

export async function POST(request: NextRequest, context: RouteContext) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const body = await parseJsonBody(request);
  if (!body.ok) return body.response;

  const rec =
    body.data && typeof body.data === "object" && !Array.isArray(body.data)
      ? (body.data as Record<string, unknown>)
      : null;
  const kind = rec?.kind;
  const { id } = await context.params;

  if (kind === "rule") {
    const result = await createAutomationRuleForProject(auth.supabase, id, auth.user.id, body.data);
    return serviceResultToResponse(result, 201);
  }

  if (kind === "schedule") {
    const result = await createDeviceScheduleForProject(auth.supabase, id, auth.user.id, body.data);
    return serviceResultToResponse(result, 201);
  }

  return NextResponse.json(
    {
      success: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Specify kind='rule' or kind='schedule'.",
      },
    },
    { status: 400 }
  );
}
