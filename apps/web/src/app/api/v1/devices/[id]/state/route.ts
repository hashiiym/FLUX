import { NextResponse, type NextRequest } from "next/server";
import { requireApiAuth } from "@/lib/api-auth";
import { computeDeviceConnectivity } from "@/lib/connectivity";
import { uuidSchema } from "@/lib/validation";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: NextRequest, context: RouteContext) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const idCheck = uuidSchema.safeParse(id);
  if (!idCheck.success) {
    return NextResponse.json(
      { success: false, error: { code: "VALIDATION_ERROR", message: "Invalid device ID." } },
      { status: 400 }
    );
  }

  const { data: device, error: devErr } = await auth.supabase
    .from("devices")
    .select("*")
    .eq("id", idCheck.data)
    .maybeSingle();

  if (devErr) {
    return NextResponse.json(
      { success: false, error: { code: "INTERNAL_ERROR", message: "Failed to load device." } },
      { status: 500 }
    );
  }

  if (!device) {
    return NextResponse.json(
      { success: false, error: { code: "NOT_FOUND", message: "Device not found." } },
      { status: 404 }
    );
  }

  const [streamsRes, stateRes, recentTelemetryRes] = await Promise.all([
    auth.supabase
      .from("datastreams")
      .select("*")
      .eq("device_id", device.id)
      .order("channel_key", { ascending: true }),
    auth.supabase
      .from("device_state")
      .select("*")
      .eq("device_id", device.id),
    auth.supabase
      .from("telemetry")
      .select("id, message_id, recorded_at, received_at, values")
      .eq("device_id", device.id)
      .order("received_at", { ascending: false })
      .limit(10),
  ]);

  return NextResponse.json({
    success: true,
    data: {
      device,
      connectivity: computeDeviceConnectivity(device),
      datastreams: streamsRes.data ?? [],
      states: stateRes.data ?? [],
      recentTelemetry: recentTelemetryRes.data ?? [],
    },
  });
}
