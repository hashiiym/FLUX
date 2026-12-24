import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const uuidCheck = z.string().uuid();

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string; templateId: string }> }
) {
  const { id, templateId } = await context.params;
  if (!uuidCheck.safeParse(id).success || !uuidCheck.safeParse(templateId).success) {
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
    .from("device_templates")
    .delete()
    .eq("id", templateId)
    .eq("project_id", id);

  if (error) {
    return NextResponse.json(
      { success: false, error: { code: error.code ?? "DELETE_FAILED", message: error.message } },
      { status: error.code === "42501" ? 403 : 400 }
    );
  }

  return NextResponse.json({ success: true }, { status: 200 });
}
