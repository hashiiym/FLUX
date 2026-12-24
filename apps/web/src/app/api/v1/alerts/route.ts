import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const ackSchema = z.object({
  alertId: z.number().int().positive(),
});

export async function GET() {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { success: false, error: { code: "UNCONFIGURED", message: "Auth unavailable." } },
      { status: 503 }
    );
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Sign in required." } },
      { status: 401 }
    );
  }

  const [alertsRes, countRes] = await Promise.all([
    supabase
      .from("alert_events")
      .select("*")
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(15),
    supabase
      .from("alert_events")
      .select("*", { count: "exact", head: true })
      .is("acknowledged_at", null),
  ]);

  if (alertsRes.error) {
    return NextResponse.json(
      { success: false, error: { code: "QUERY_FAILED", message: alertsRes.error.message } },
      { status: 500 }
    );
  }

  return NextResponse.json(
    {
      success: true,
      data: {
        alerts: alertsRes.data ?? [],
        unreadCount: countRes.count ?? 0,
      },
    },
    { status: 200 }
  );
}

export async function PATCH(req: Request) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { success: false, error: { code: "UNCONFIGURED", message: "Auth unavailable." } },
      { status: 503 }
    );
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Sign in required." } },
      { status: 401 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { success: false, error: { code: "INVALID_JSON", message: "Invalid JSON body." } },
      { status: 400 }
    );
  }

  const parsed = ackSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: { code: "VALIDATION_ERROR", message: "Valid alertId required." } },
      { status: 400 }
    );
  }

  const { data: rpcRaw, error } = await supabase.rpc("acknowledge_alert_event", {
    p_alert_id: parsed.data.alertId,
  });

  if (error || !rpcRaw || typeof rpcRaw !== "object" || Array.isArray(rpcRaw)) {
    return NextResponse.json(
      { success: false, error: { code: "ACK_FAILED", message: "Unable to acknowledge alert." } },
      { status: 400 }
    );
  }

  return NextResponse.json({ success: true, data: rpcRaw }, { status: 200 });
}
