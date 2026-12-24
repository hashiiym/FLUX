import type { SupabaseClient } from "@supabase/supabase-js";
import type { DashboardRow, Database } from "@/types/database";
import { getProjectByIdForUser, type ServiceResult } from "@/lib/projects-service";
import { createDashboardSchema, updateDashboardSchema } from "@/lib/phase03-validation";
import { uuidSchema } from "@/lib/validation";

export async function listDashboardsForProject(
  supabase: SupabaseClient<Database>,
  projectId: string
): Promise<ServiceResult<DashboardRow[]>> {
  const idCheck = uuidSchema.safeParse(projectId);
  if (!idCheck.success) {
    return {
      success: false,
      status: 400,
      error: { code: "VALIDATION_ERROR", message: "Invalid project ID." },
    };
  }

  const proj = await getProjectByIdForUser(supabase, idCheck.data);
  if (!proj.success) return proj;

  const { data, error } = await supabase
    .from("dashboards")
    .select("*")
    .eq("project_id", idCheck.data)
    .order("updated_at", { ascending: false });

  if (error) {
    return {
      success: false,
      status: 500,
      error: { code: "INTERNAL_ERROR", message: "Unable to load dashboards." },
    };
  }

  return { success: true, data: data ?? [] };
}

export async function getDashboardByIdForProject(
  supabase: SupabaseClient<Database>,
  projectId: string,
  dashboardId: string
): Promise<ServiceResult<DashboardRow>> {
  const pidCheck = uuidSchema.safeParse(projectId);
  const didCheck = uuidSchema.safeParse(dashboardId);
  if (!pidCheck.success || !didCheck.success) {
    return {
      success: false,
      status: 400,
      error: { code: "VALIDATION_ERROR", message: "Invalid project or dashboard ID." },
    };
  }

  const { data, error } = await supabase
    .from("dashboards")
    .select("*")
    .eq("id", didCheck.data)
    .eq("project_id", pidCheck.data)
    .maybeSingle();

  if (error) {
    return {
      success: false,
      status: 500,
      error: { code: "INTERNAL_ERROR", message: "Unable to load dashboard." },
    };
  }
  if (!data) {
    return {
      success: false,
      status: 404,
      error: { code: "NOT_FOUND", message: "Dashboard not found." },
    };
  }

  return { success: true, data };
}

export async function createDashboardForProject(
  supabase: SupabaseClient<Database>,
  userId: string,
  projectId: string,
  input: unknown
): Promise<ServiceResult<DashboardRow>> {
  const pidCheck = uuidSchema.safeParse(projectId);
  if (!pidCheck.success) {
    return {
      success: false,
      status: 400,
      error: { code: "VALIDATION_ERROR", message: "Invalid project ID." },
    };
  }

  const parsed = createDashboardSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      status: 400,
      error: {
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "Invalid dashboard fields.",
      },
    };
  }

  const proj = await getProjectByIdForUser(supabase, pidCheck.data);
  if (!proj.success) return proj;
  if (proj.data.status !== "active") {
    return {
      success: false,
      status: 403,
      error: { code: "FORBIDDEN", message: "Cannot create dashboards in an archived project." },
    };
  }

  const { data, error } = await supabase
    .from("dashboards")
    .insert({
      project_id: pidCheck.data,
      name: parsed.data.name,
      description: parsed.data.description,
      created_by: userId,
    })
    .select("*")
    .single();

  if (error || !data) {
    const msg = error?.message ?? "";
    if (msg.includes("Beta limit reached")) {
      return {
        success: false,
        status: 409,
        error: { code: "CONFLICT", message: "Beta limit reached: max 5 dashboards per project." },
      };
    }
    if (error?.code === "42501") {
      return {
        success: false,
        status: 403,
        error: { code: "FORBIDDEN", message: "Only project owners can create dashboards." },
      };
    }
    return {
      success: false,
      status: 500,
      error: { code: "INTERNAL_ERROR", message: "Failed to create dashboard." },
    };
  }

  return { success: true, data };
}

export async function updateDashboardForProject(
  supabase: SupabaseClient<Database>,
  projectId: string,
  dashboardId: string,
  input: unknown
): Promise<ServiceResult<DashboardRow>> {
  const pidCheck = uuidSchema.safeParse(projectId);
  const didCheck = uuidSchema.safeParse(dashboardId);
  if (!pidCheck.success || !didCheck.success) {
    return {
      success: false,
      status: 400,
      error: { code: "VALIDATION_ERROR", message: "Invalid project or dashboard ID." },
    };
  }

  const parsed = updateDashboardSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      status: 400,
      error: {
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "Invalid dashboard update.",
      },
    };
  }

  const { data, error } = await supabase
    .from("dashboards")
    .update(parsed.data)
    .eq("id", didCheck.data)
    .eq("project_id", pidCheck.data)
    .select("*")
    .maybeSingle();

  if (error) {
    return {
      success: false,
      status: error.code === "42501" ? 403 : 500,
      error: {
        code: error.code === "42501" ? "FORBIDDEN" : "INTERNAL_ERROR",
        message: "Unable to update dashboard.",
      },
    };
  }
  if (!data) {
    return {
      success: false,
      status: 404,
      error: { code: "NOT_FOUND", message: "Dashboard not found." },
    };
  }

  return { success: true, data };
}

export async function deleteDashboardForProject(
  supabase: SupabaseClient<Database>,
  projectId: string,
  dashboardId: string
): Promise<ServiceResult<{ deleted: true }>> {
  const pidCheck = uuidSchema.safeParse(projectId);
  const didCheck = uuidSchema.safeParse(dashboardId);
  if (!pidCheck.success || !didCheck.success) {
    return {
      success: false,
      status: 400,
      error: { code: "VALIDATION_ERROR", message: "Invalid project or dashboard ID." },
    };
  }

  const { data, error } = await supabase
    .from("dashboards")
    .delete()
    .eq("id", didCheck.data)
    .eq("project_id", pidCheck.data)
    .select("id")
    .maybeSingle();

  if (error) {
    return {
      success: false,
      status: error.code === "42501" ? 403 : 500,
      error: {
        code: error.code === "42501" ? "FORBIDDEN" : "INTERNAL_ERROR",
        message: "Unable to delete dashboard.",
      },
    };
  }
  if (!data) {
    return {
      success: false,
      status: 404,
      error: { code: "NOT_FOUND", message: "Dashboard not found." },
    };
  }

  return { success: true, data: { deleted: true } };
}
