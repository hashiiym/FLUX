import { NextResponse, type NextRequest } from "next/server";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { ServiceResult } from "@/lib/projects-service";

export type ApiContext =
  | { ok: true; supabase: SupabaseClient<Database>; user: User }
  | { ok: false; response: NextResponse };

export async function requireApiAuth(): Promise<ApiContext> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          success: false,
          error: {
            code: "NOT_CONFIGURED",
            message: "Supabase environment variables are not configured.",
          },
        },
        { status: 503 }
      ),
    };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          success: false,
          error: { code: "UNAUTHORIZED", message: "Authentication required." },
        },
        { status: 401 }
      ),
    };
  }

  return { ok: true, supabase, user };
}

export async function parseJsonBody(
  request: NextRequest
): Promise<{ ok: true; data: unknown } | { ok: false; response: NextResponse }> {
  try {
    const data = await request.json();
    return { ok: true, data };
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        {
          success: false,
          error: { code: "VALIDATION_ERROR", message: "Invalid JSON request body." },
        },
        { status: 400 }
      ),
    };
  }
}

export function serviceResultToResponse<T>(
  result: ServiceResult<T>,
  successStatus = 200
): NextResponse {
  if (!result.success) {
    return NextResponse.json(
      { success: false, error: result.error },
      { status: result.status }
    );
  }
  return NextResponse.json({ success: true, data: result.data }, { status: successStatus });
}
