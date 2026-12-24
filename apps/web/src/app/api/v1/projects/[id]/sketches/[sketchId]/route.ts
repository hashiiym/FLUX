import { NextResponse } from "next/server";
import { z } from "zod";
import { updateSketchSchema } from "@/lib/firmware-studio";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";

const uuidCheck = z.string().uuid();

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string; sketchId: string }> }
) {
  const { id, sketchId } = await context.params;
  if (!uuidCheck.safeParse(id).success || !uuidCheck.safeParse(sketchId).success) {
    return NextResponse.json(
      { success: false, error: { code: "INVALID_ID", message: "Invalid identifier." } },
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

  const parsed = updateSketchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: parsed.error.issues[0]?.message ?? "Invalid sketch update.",
        },
      },
      { status: 400 }
    );
  }

  const patch: Database["public"]["Tables"]["firmware_sketches"]["Update"] = {};
  if (parsed.data.name !== undefined) patch.name = parsed.data.name;
  if (parsed.data.deviceId !== undefined) patch.device_id = parsed.data.deviceId;
  if (parsed.data.boardFqbn !== undefined) patch.board_fqbn = parsed.data.boardFqbn;
  if (parsed.data.files !== undefined) patch.files = parsed.data.files;

  const { data, error } = await supabase
    .from("firmware_sketches")
    .update(patch)
    .eq("id", sketchId)
    .eq("project_id", id)
    .select("*")
    .maybeSingle();

  if (error || !data) {
    return NextResponse.json(
      {
        success: false,
        error: { code: error?.code ?? "NOT_FOUND", message: error?.message ?? "Sketch not found." },
      },
      { status: error?.code === "42501" ? 403 : 404 }
    );
  }

  return NextResponse.json({ success: true, data }, { status: 200 });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string; sketchId: string }> }
) {
  const { id, sketchId } = await context.params;
  if (!uuidCheck.safeParse(id).success || !uuidCheck.safeParse(sketchId).success) {
    return NextResponse.json(
      { success: false, error: { code: "INVALID_ID", message: "Invalid identifier." } },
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

  const { error } = await supabase
    .from("firmware_sketches")
    .delete()
    .eq("id", sketchId)
    .eq("project_id", id);

  if (error) {
    return NextResponse.json(
      { success: false, error: { code: "DELETE_FAILED", message: error.message } },
      { status: error.code === "42501" ? 403 : 400 }
    );
  }

  return NextResponse.json({ success: true }, { status: 200 });
}
