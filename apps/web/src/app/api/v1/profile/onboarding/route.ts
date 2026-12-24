import { NextResponse } from "next/server";
import {
  getUserOnboardingState,
  patchOnboardingStateSchema,
  updateUserOnboardingState,
} from "@/lib/onboarding-profile";
import { createServerSupabaseClient } from "@/lib/supabase/server";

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

  const state = await getUserOnboardingState(supabase, user.id);
  return NextResponse.json({ success: true, data: state }, { status: 200 });
}

export async function PATCH(request: Request) {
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
    body = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, error: { code: "INVALID_JSON", message: "Invalid JSON body." } },
      { status: 400 }
    );
  }

  const parsed = patchOnboardingStateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: parsed.error.issues[0]?.message ?? "Invalid onboarding state update.",
        },
      },
      { status: 400 }
    );
  }

  const res = await updateUserOnboardingState(supabase, user.id, parsed.data);
  if (!res.success) {
    return NextResponse.json(
      { success: false, error: { code: "UPDATE_FAILED", message: res.message } },
      { status: 500 }
    );
  }

  return NextResponse.json({ success: true, data: res.data }, { status: 200 });
}
