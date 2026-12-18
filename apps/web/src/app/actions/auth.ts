"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getAppUrl, verifyServerInviteCode } from "@/lib/env";
import {
  forgotPasswordSchema,
  loginSchema,
  profileUpdateSchema,
  resetPasswordSchema,
  sanitizeRedirectPath,
  signupSchema,
} from "@/lib/validation";

export interface ActionState {
  status: "idle" | "error" | "success";
  message: string;
}

async function resolveOrigin(): Promise<string> {
  const headerStore = await headers();
  const host = headerStore.get("x-forwarded-host") ?? headerStore.get("host");
  const proto = headerStore.get("x-forwarded-proto") ?? "http";
  const fallback = host ? `${proto}://${host}` : "http://localhost:3000";
  return getAppUrl(fallback);
}

export async function loginAction(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return {
      status: "error",
      message:
        "Authentication is unavailable because Supabase environment variables are not configured.",
    };
  }

  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Check your login credentials.",
    };
  }

  const { error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (error) {
    return {
      status: "error",
      message: error.message || "Invalid email or password.",
    };
  }

  const nextPath = sanitizeRedirectPath(
    typeof formData.get("next") === "string" ? (formData.get("next") as string) : null,
    "/app"
  );

  revalidatePath("/app");
  redirect(nextPath);
}

export async function signupAction(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return {
      status: "error",
      message:
        "Registration is unavailable because Supabase environment variables are not configured.",
    };
  }

  const parsed = signupSchema.safeParse({
    displayName: formData.get("displayName"),
    email: formData.get("email"),
    password: formData.get("password"),
    inviteCode: formData.get("inviteCode") ?? "",
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Invalid registration details.",
    };
  }

  if (!verifyServerInviteCode(parsed.data.inviteCode)) {
    return {
      status: "error",
      message: "Invalid or missing invite code for Phase 01 beta onboarding.",
    };
  }

  const origin = await resolveOrigin();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      emailRedirectTo: `${origin}/auth/callback?next=/app`,
      data: {
        display_name: parsed.data.displayName,
      },
    },
  });

  if (error) {
    return {
      status: "error",
      message:
        error.message ||
        "Sign up could not be completed. Confirm invite access or Supabase Auth configuration.",
    };
  }

  if (data.session) {
    revalidatePath("/app");
    redirect("/app");
  }

  return {
    status: "success",
    message:
      "Check your inbox for a verification link to activate your workspace before signing in.",
  };
}

export async function forgotPasswordAction(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return {
      status: "error",
      message:
        "Password recovery is unavailable because Supabase environment variables are not configured.",
    };
  }

  const parsed = forgotPasswordSchema.safeParse({
    email: formData.get("email"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Enter a valid email address.",
    };
  }

  const origin = await resolveOrigin();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${origin}/auth/callback?next=/reset-password`,
  });

  if (error) {
    return {
      status: "error",
      message: error.message || "Unable to send recovery email.",
    };
  }

  return {
    status: "success",
    message:
      "If an account exists for that email, a password recovery link has been dispatched.",
  };
}

export async function resetPasswordAction(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return {
      status: "error",
      message:
        "Password update is unavailable because Supabase environment variables are not configured.",
    };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      status: "error",
      message: "Your recovery session has expired. Request a new password reset link.",
    };
  }

  const parsed = resetPasswordSchema.safeParse({
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Invalid password.",
    };
  }

  const { error } = await supabase.auth.updateUser({
    password: parsed.data.password,
  });

  if (error) {
    return {
      status: "error",
      message: error.message || "Could not update password.",
    };
  }

  revalidatePath("/app");
  redirect("/app");
}

export async function updateProfileAction(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return {
      status: "error",
      message: "Supabase environment is not configured.",
    };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      status: "error",
      message: "Authentication required.",
    };
  }

  const parsed = profileUpdateSchema.safeParse({
    displayName: formData.get("displayName"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Invalid display name.",
    };
  }

  const { error } = await supabase
    .from("profiles")
    .upsert(
      { id: user.id, display_name: parsed.data.displayName },
      { onConflict: "id" }
    );

  if (error) {
    return {
      status: "error",
      message: "Could not save profile changes.",
    };
  }

  revalidatePath("/app");
  revalidatePath("/app/settings");
  return {
    status: "success",
    message: "Profile updated.",
  };
}

export async function logoutAction() {
  const supabase = await createServerSupabaseClient();
  if (supabase) {
    await supabase.auth.signOut();
  }
  redirect("/login");
}
