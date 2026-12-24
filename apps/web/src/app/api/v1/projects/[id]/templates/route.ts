import { NextResponse } from "next/server";
import { z } from "zod";
import {
  STARTER_DEVICE_TEMPLATES,
  createDeviceTemplateSchema,
} from "@/lib/device-templates";
import { getProjectByIdForUser } from "@/lib/projects-service";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { Json } from "@/types/database";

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

  const projRes = await getProjectByIdForUser(supabase, id);
  if (!projRes.success) {
    return NextResponse.json(
      { success: false, error: projRes.error },
      { status: projRes.status }
    );
  }

  const { data: customTemplates, error } = await supabase
    .from("device_templates")
    .select("*")
    .eq("project_id", id)
    .order("updated_at", { ascending: false });

  if (error) {
    return NextResponse.json(
      { success: false, error: { code: "QUERY_FAILED", message: error.message } },
      { status: 500 }
    );
  }

  return NextResponse.json(
    {
      success: true,
      data: {
        starters: STARTER_DEVICE_TEMPLATES,
        custom: customTemplates ?? [],
      },
    },
    { status: 200 }
  );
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

  const parsed = createDeviceTemplateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: parsed.error.issues[0]?.message ?? "Invalid template schema.",
        },
      },
      { status: 400 }
    );
  }

  const { data, error } = await supabase
    .from("device_templates")
    .insert({
      project_id: id,
      name: parsed.data.name,
      description: parsed.data.description,
      category: parsed.data.category,
      hardware_type: parsed.data.hardwareType,
      datastreams_spec: parsed.data.datastreamsSpec as unknown as Json,
      widgets_spec: parsed.data.widgetsSpec as unknown as Json,
      firmware_example: parsed.data.firmwareExample ?? null,
      created_by: user.id,
    })
    .select("*")
    .single();

  if (error || !data) {
    return NextResponse.json(
      {
        success: false,
        error: { code: error?.code ?? "INSERT_FAILED", message: error?.message ?? "Save failed." },
      },
      { status: error?.code === "42501" ? 403 : 400 }
    );
  }

  return NextResponse.json({ success: true, data }, { status: 201 });
}
