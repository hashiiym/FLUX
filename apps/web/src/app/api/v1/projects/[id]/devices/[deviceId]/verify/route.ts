import { NextResponse, type NextRequest } from "next/server";
import { parseJsonBody, requireApiAuth } from "@/lib/api-auth";
import {
  getDeviceByIdForProject,
  markDeviceProvisionedAfterVerification,
} from "@/lib/devices-service";
import { verifyDeviceBrokerSchema } from "@/lib/iot-validation";
import { getProjectByIdForUser } from "@/lib/projects-service";
import { provisioningAdapter } from "@/lib/provisioning-adapter";

interface RouteContext {
  params: Promise<{ id: string; deviceId: string }>;
}

export async function POST(request: NextRequest, context: RouteContext) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const { id, deviceId } = await context.params;

  const projectRes = await getProjectByIdForUser(auth.supabase, id);
  if (!projectRes.success) {
    return NextResponse.json(
      { success: false, error: projectRes.error },
      { status: projectRes.status }
    );
  }
  if (projectRes.data.owner_id !== auth.user.id) {
    return NextResponse.json(
      {
        success: false,
        error: { code: "FORBIDDEN", message: "Only project owners can verify device brokers." },
      },
      { status: 403 }
    );
  }

  const deviceRes = await getDeviceByIdForProject(auth.supabase, id, deviceId);
  if (!deviceRes.success) {
    return NextResponse.json(
      { success: false, error: deviceRes.error },
      { status: deviceRes.status }
    );
  }
  if (deviceRes.data.provisioning_status === "revoked") {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: "CONFLICT",
          message: "Rotate credentials before re-verifying a revoked device.",
        },
      },
      { status: 409 }
    );
  }

  const body = await parseJsonBody(request);
  if (!body.ok) return body.response;

  const parsed = verifyDeviceBrokerSchema.safeParse(body.data);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: parsed.error.issues[0]?.message ?? "MQTT password is required.",
        },
      },
      { status: 400 }
    );
  }

  const verification = await provisioningAdapter.verifyBrokerCredentials({
    deviceId: deviceRes.data.id,
    mqttUsername: deviceRes.data.mqtt_username,
    mqttPassword: parsed.data.mqttPassword,
  });

  if (!verification.verified) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: "BROKER_VERIFICATION_FAILED",
          message:
            verification.error ||
            "Broker authentication or topic ACL verification failed. Confirm EMQX Authn & ACL rules.",
        },
        checks: verification.checks,
      },
      { status: 422 }
    );
  }

  const updated = await markDeviceProvisionedAfterVerification(
    auth.supabase,
    auth.user.id,
    id,
    deviceId
  );

  if (!updated.success) {
    return NextResponse.json(
      { success: false, error: updated.error },
      { status: updated.status }
    );
  }

  return NextResponse.json({
    success: true,
    data: {
      device: updated.data,
      checks: verification.checks,
    },
  });
}
