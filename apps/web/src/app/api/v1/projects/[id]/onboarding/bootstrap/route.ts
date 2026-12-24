import { NextResponse, type NextRequest } from "next/server";
import { parseJsonBody, requireApiAuth, serviceResultToResponse } from "@/lib/api-auth";
import {
  bootstrapOnboardingDatastreams,
  createSuggestedOnboardingDashboard,
  onboardingBootstrapSchema,
} from "@/lib/onboarding-service";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: NextRequest, context: RouteContext) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const body = await parseJsonBody(request);
  if (!body.ok) return body.response;

  const parsed = onboardingBootstrapSchema.safeParse(body.data);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: parsed.error.issues[0]?.message ?? "Invalid onboarding action payload.",
        },
      },
      { status: 400 }
    );
  }

  const { id } = await context.params;

  if (parsed.data.action === "datastreams") {
    const res = await bootstrapOnboardingDatastreams(
      auth.supabase,
      auth.user.id,
      id,
      parsed.data.deviceId,
      parsed.data.sensorMode
    );
    return serviceResultToResponse(res, 200);
  }

  const dashRes = await createSuggestedOnboardingDashboard(
    auth.supabase,
    id,
    auth.user.id,
    parsed.data.deviceId,
    parsed.data.dashboardName
  );
  return serviceResultToResponse(dashRes, 201);
}
