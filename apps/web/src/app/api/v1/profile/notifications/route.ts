import { NextResponse } from "next/server";
import { notificationPreferencesSchema } from "@/lib/phase06-validation";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const DEFAULT_PREFS = {
  in_app_enabled: true,
  browser_push_opt_in: false,
  min_severity: "warn" as const,
};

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

  const { data } = await supabase
    .from("notification_preferences")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();

  return NextResponse.json(
    { success: true, data: data ?? { user_id: user.id, ...DEFAULT_PREFS } },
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

  const parsed = notificationPreferencesSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: parsed.error.issues[0]?.message ?? "Invalid notification preferences.",
        },
      },
      { status: 400 }
    );
  }

  const { data: existing } = await supabase
    .from("notification_preferences")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();

  const { data, error } = await supabase
    .from("notification_preferences")
    .upsert(
      {
        user_id: user.id,
        in_app_enabled: parsed.data.inAppEnabled ?? existing?.in_app_enabled ?? true,
        browser_push_opt_in:
          parsed.data.browserPushOptIn ?? existing?.browser_push_opt_in ?? false,
        min_severity: parsed.data.minSeverity ?? existing?.min_severity ?? "warn",
      },
      { onConflict: "user_id" }
    )
    .select("*")
    .single();

  if (error || !data) {
    return NextResponse.json(
      { success: false, error: { code: "UPDATE_FAILED", message: error?.message ?? "Save failed." } },
      { status: 500 }
    );
  }

  return NextResponse.json({ success: true, data }, { status: 200 });
}
