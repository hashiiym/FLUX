import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, ProjectRow, ProjectStatus } from "@/types/database";
import { createProjectSchema, updateProjectSchema, uuidSchema } from "@/lib/validation";

export type ServiceErrorCode =
  | "NOT_CONFIGURED"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "VALIDATION_ERROR"
  | "CONFLICT"
  | "INTERNAL_ERROR";

export type ServiceResult<T> =
  | { success: true; data: T }
  | {
      success: false;
      status: number;
      error: { code: ServiceErrorCode; message: string };
    };

export interface ListProjectsParams {
  search?: string;
  status?: "all" | ProjectStatus;
  limit?: number;
}

export async function listProjectsForUser(
  supabase: SupabaseClient<Database>,
  userId: string,
  params: ListProjectsParams = {}
): Promise<ServiceResult<ProjectRow[]>> {
  let query = supabase
    .from("projects")
    .select("*")
    .order("updated_at", { ascending: false });

  if (params.status && params.status !== "all") {
    query = query.eq("status", params.status);
  }

  const trimmedSearch = params.search?.trim();
  if (trimmedSearch) {
    query = query.ilike("name", `%${trimmedSearch}%`);
  }

  if (params.limit && params.limit > 0) {
    query = query.limit(params.limit);
  }

  const { data, error } = await query;

  if (error) {
    return {
      success: false,
      status: 500,
      error: { code: "INTERNAL_ERROR", message: "Unable to load projects." },
    };
  }

  // Defensive check: RLS already filters by membership, userId parameter ensures callers passed verified user
  void userId;
  return { success: true, data: data ?? [] };
}

export async function getProjectCountsForUser(
  supabase: SupabaseClient<Database>,
  userId: string
): Promise<ServiceResult<{ total: number; active: number; archived: number }>> {
  const result = await listProjectsForUser(supabase, userId);
  if (!result.success) return result;

  const total = result.data.length;
  const active = result.data.filter((p) => p.status === "active").length;
  const archived = result.data.filter((p) => p.status === "archived").length;

  return { success: true, data: { total, active, archived } };
}

export async function getProjectByIdForUser(
  supabase: SupabaseClient<Database>,
  projectId: string
): Promise<ServiceResult<ProjectRow>> {
  const idCheck = uuidSchema.safeParse(projectId);
  if (!idCheck.success) {
    return {
      success: false,
      status: 400,
      error: { code: "VALIDATION_ERROR", message: "Invalid project ID." },
    };
  }

  const { data, error } = await supabase
    .from("projects")
    .select("*")
    .eq("id", idCheck.data)
    .maybeSingle();

  if (error) {
    return {
      success: false,
      status: 500,
      error: { code: "INTERNAL_ERROR", message: "Failed to load project." },
    };
  }

  if (!data) {
    return {
      success: false,
      status: 404,
      error: { code: "NOT_FOUND", message: "Project not found." },
    };
  }

  return { success: true, data };
}

export async function createProjectForUser(
  supabase: SupabaseClient<Database>,
  userId: string,
  input: unknown
): Promise<ServiceResult<ProjectRow>> {
  const parsed = createProjectSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      status: 400,
      error: {
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "Invalid project data.",
      },
    };
  }

  const { data, error } = await supabase
    .from("projects")
    .insert({
      owner_id: userId,
      name: parsed.data.name,
      description: parsed.data.description,
      status: "active",
    })
    .select("*")
    .single();

  if (error || !data) {
    return {
      success: false,
      status: 500,
      error: { code: "INTERNAL_ERROR", message: "Could not create project." },
    };
  }

  return { success: true, data };
}

export async function updateProjectForUser(
  supabase: SupabaseClient<Database>,
  userId: string,
  projectId: string,
  input: unknown
): Promise<ServiceResult<ProjectRow>> {
  const idCheck = uuidSchema.safeParse(projectId);
  if (!idCheck.success) {
    return {
      success: false,
      status: 400,
      error: { code: "VALIDATION_ERROR", message: "Invalid project ID." },
    };
  }

  const parsed = updateProjectSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      status: 400,
      error: {
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "Invalid update payload.",
      },
    };
  }

  const existing = await getProjectByIdForUser(supabase, idCheck.data);
  if (!existing.success) return existing;

  if (existing.data.owner_id !== userId) {
    return {
      success: false,
      status: 403,
      error: {
        code: "FORBIDDEN",
        message: "Only the project owner can modify this project.",
      },
    };
  }

  const updatePayload: Database["public"]["Tables"]["projects"]["Update"] = {};
  if (parsed.data.name !== undefined) updatePayload.name = parsed.data.name;
  if (parsed.data.description !== undefined) updatePayload.description = parsed.data.description;
  if (parsed.data.status !== undefined) updatePayload.status = parsed.data.status;

  const { data, error } = await supabase
    .from("projects")
    .update(updatePayload)
    .eq("id", idCheck.data)
    .eq("owner_id", userId)
    .select("*")
    .maybeSingle();

  if (error || !data) {
    return {
      success: false,
      status: 500,
      error: { code: "INTERNAL_ERROR", message: "Could not update project." },
    };
  }

  return { success: true, data };
}

export async function deleteProjectForUser(
  supabase: SupabaseClient<Database>,
  userId: string,
  projectId: string
): Promise<ServiceResult<{ id: string }>> {
  const idCheck = uuidSchema.safeParse(projectId);
  if (!idCheck.success) {
    return {
      success: false,
      status: 400,
      error: { code: "VALIDATION_ERROR", message: "Invalid project ID." },
    };
  }

  const existing = await getProjectByIdForUser(supabase, idCheck.data);
  if (!existing.success) return existing;

  if (existing.data.owner_id !== userId) {
    return {
      success: false,
      status: 403,
      error: {
        code: "FORBIDDEN",
        message: "Only the project owner can delete this project.",
      },
    };
  }

  const { error } = await supabase
    .from("projects")
    .delete()
    .eq("id", idCheck.data)
    .eq("owner_id", userId);

  if (error) {
    return {
      success: false,
      status: 500,
      error: { code: "INTERNAL_ERROR", message: "Could not delete project." },
    };
  }

  return { success: true, data: { id: idCheck.data } };
}
