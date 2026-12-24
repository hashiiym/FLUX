import { NextResponse } from "next/server";
import { z } from "zod";
import { createSketchSchema } from "@/lib/firmware-studio";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const uuidCheck = z.string().uuid();

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!uuidCheck.safeParse(id).success) {
    return NextResponse.json(
      { success: false, error: { code: "INVALID_ID", message: "Invalid project ID." } },
      { status: 400 }
    );
  }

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

  const { data, error } = await supabase
    .from("firmware_sketches")
    .select("*")
    .eq("project_id", id)
    .order("updated_at", { ascending: false });

  if (error) {
    return NextResponse.json(
      { success: false, error: { code: "QUERY_FAILED", message: error.message } },
      { status: 500 }
    );
  }

  return NextResponse.json({ success: true, data: data ?? [] }, { status: 200 });
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!uuidCheck.safeParse(id).success) {
    return NextResponse.json(
      { success: false, error: { code: "INVALID_ID", message: "Invalid project ID." } },
      { status: 400 }
    );
  }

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

  const parsed = createSketchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: parsed.error.issues[0]?.message ?? "Invalid sketch payload.",
        },
      },
      { status: 400 }
    );
  }

  const { data, error } = await supabase
    .from("firmware_sketches")
    .insert({
      project_id: id,
      device_id: parsed.data.deviceId ?? null,
      name: parsed.data.name,
      board_fqbn: parsed.data.boardFqbn,
      files: parsed.data.files,
      created_by: user.id,
    })
    .select("*")
    .single();

  if (error || !data) {
    const status = error?.code === "42501" ? 403 : 400;
    return NextResponse.json(
      {
        success: false,
        error: { code: error?.code ?? "INSERT_FAILED", message: error?.message ?? "Save failed." },
      },
      { status }
    );
  }

  return NextResponse.json({ success: true, data }, { status: 201 });
}
