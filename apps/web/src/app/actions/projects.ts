"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  createProjectForUser,
  deleteProjectForUser,
  updateProjectForUser,
} from "@/lib/projects-service";
import type { ActionState } from "@/app/actions/auth";

export async function createProjectAction(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return { status: "error", message: "Supabase environment is not configured." };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { status: "error", message: "Authentication required." };
  }

  const result = await createProjectForUser(supabase, user.id, {
    name: formData.get("name"),
    description: formData.get("description") ?? "",
  });

  if (!result.success) {
    return { status: "error", message: result.error.message };
  }

  revalidatePath("/app");
  revalidatePath("/app/projects");
  redirect(`/app/projects/${result.data.id}`);
}

export async function updateProjectAction(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return { status: "error", message: "Supabase environment is not configured." };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { status: "error", message: "Authentication required." };
  }

  const projectId = String(formData.get("projectId") ?? "");
  const name = formData.get("name");
  const description = formData.get("description");
  const status = formData.get("status");

  const result = await updateProjectForUser(supabase, user.id, projectId, {
    ...(typeof name === "string" ? { name } : {}),
    ...(typeof description === "string" ? { description } : {}),
    ...(status === "active" || status === "archived" ? { status } : {}),
  });

  if (!result.success) {
    return { status: "error", message: result.error.message };
  }

  revalidatePath("/app");
  revalidatePath("/app/projects");
  revalidatePath(`/app/projects/${projectId}`);
  return { status: "success", message: "Project updated." };
}

export async function toggleProjectArchiveAction(
  projectId: string,
  nextStatus: "active" | "archived"
): Promise<ActionState> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return { status: "error", message: "Supabase environment is not configured." };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { status: "error", message: "Authentication required." };
  }

  const result = await updateProjectForUser(supabase, user.id, projectId, {
    status: nextStatus,
  });

  if (!result.success) {
    return { status: "error", message: result.error.message };
  }

  revalidatePath("/app");
  revalidatePath("/app/projects");
  revalidatePath(`/app/projects/${projectId}`);
  return {
    status: "success",
    message: nextStatus === "archived" ? "Project archived." : "Project restored.",
  };
}

export async function deleteProjectAction(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return { status: "error", message: "Supabase environment is not configured." };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { status: "error", message: "Authentication required." };
  }

  const projectId = String(formData.get("projectId") ?? "");
  const expectedName = String(formData.get("expectedName") ?? "");
  const confirmation = String(formData.get("confirmation") ?? "");

  if (!expectedName || confirmation.trim() !== expectedName.trim()) {
    return {
      status: "error",
      message: "Type the exact project name to confirm permanent deletion.",
    };
  }

  const result = await deleteProjectForUser(supabase, user.id, projectId);
  if (!result.success) {
    return { status: "error", message: result.error.message };
  }

  revalidatePath("/app");
  revalidatePath("/app/projects");
  redirect("/app/projects");
}
