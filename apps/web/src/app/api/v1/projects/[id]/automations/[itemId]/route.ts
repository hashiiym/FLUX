import { NextResponse, type NextRequest } from "next/server";
import { parseJsonBody, requireApiAuth, serviceResultToResponse } from "@/lib/api-auth";
import {
  acknowledgeProjectAlert,
  deleteRuleOrSchedule,
  toggleRuleOrSchedule,
} from "@/lib/automations-service";

interface RouteContext {
  params: Promise<{ id: string; itemId: string }>;
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const { id, itemId } = await context.params;
  const kind = request.nextUrl.searchParams.get("kind");

  if (kind === "ack_alert") {
    const result = await acknowledgeProjectAlert(auth.supabase, id, itemId);
    return serviceResultToResponse(result);
  }

  if (kind === "rule" || kind === "schedule") {
    const body = await parseJsonBody(request);
    if (!body.ok) return body.response;
    const result = await toggleRuleOrSchedule(auth.supabase, id, itemId, kind, body.data);
    return serviceResultToResponse(result);
  }

  return NextResponse.json(
    {
      success: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Specify query parameter kind=rule|schedule|ack_alert.",
      },
    },
    { status: 400 }
  );
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const { id, itemId } = await context.params;
  const kind = request.nextUrl.searchParams.get("kind");

  if (kind === "rule" || kind === "schedule") {
    const result = await deleteRuleOrSchedule(auth.supabase, id, itemId, kind);
    return serviceResultToResponse(result);
  }

  return NextResponse.json(
    {
      success: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Specify query parameter kind=rule|schedule.",
      },
    },
    { status: 400 }
  );
}
