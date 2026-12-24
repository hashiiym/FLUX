import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, OnboardingLifecycleStatus, UserOnboardingState } from "@/types/database";

export const DEFAULT_USER_ONBOARDING_STATE: UserOnboardingState = {
  status: "not_started",
  step: 1,
  tourStep: 0,
  tourCompleted: false,
  projectId: null,
  deviceId: null,
  dismissedAt: null,
  completedAt: null,
};

const uuidOrNullSchema = z.string().uuid().nullable().optional();

export const patchOnboardingStateSchema = z
  .object({
    status: z.enum(["not_started", "in_progress", "skipped", "completed"]).optional(),
    step: z.number().int().min(1).max(7).optional(),
    tourStep: z.number().int().min(0).max(3).optional(),
    tourCompleted: z.boolean().optional(),
    projectId: uuidOrNullSchema,
    deviceId: uuidOrNullSchema,
    reset: z.boolean().optional(),
  })
  .strict();

export function normalizeOnboardingState(raw: unknown): UserOnboardingState {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ...DEFAULT_USER_ONBOARDING_STATE };
  }
  const obj = raw as Record<string, unknown>;
  const allowedStatus = ["not_started", "in_progress", "skipped", "completed"] as const;
  const status: OnboardingLifecycleStatus =
    typeof obj.status === "string" && (allowedStatus as readonly string[]).includes(obj.status)
      ? (obj.status as OnboardingLifecycleStatus)
      : "not_started";
  const step =
    typeof obj.step === "number" && Number.isInteger(obj.step) && obj.step >= 1 && obj.step <= 7
      ? obj.step
      : 1;
  const tourStep =
    typeof obj.tourStep === "number" &&
    Number.isInteger(obj.tourStep) &&
    obj.tourStep >= 0 &&
    obj.tourStep <= 3
      ? obj.tourStep
      : 0;

  return {
    status,
    step,
    tourStep,
    tourCompleted: Boolean(obj.tourCompleted),
    projectId: typeof obj.projectId === "string" ? obj.projectId : null,
    deviceId: typeof obj.deviceId === "string" ? obj.deviceId : null,
    dismissedAt: typeof obj.dismissedAt === "string" ? obj.dismissedAt : null,
    completedAt: typeof obj.completedAt === "string" ? obj.completedAt : null,
  };
}

export async function getUserOnboardingState(
  supabase: SupabaseClient<Database>,
  userId: string
): Promise<UserOnboardingState> {
  const { data } = await supabase
    .from("profiles")
    .select("onboarding_state")
    .eq("id", userId)
    .maybeSingle();

  return normalizeOnboardingState(data?.onboarding_state);
}

export async function updateUserOnboardingState(
  supabase: SupabaseClient<Database>,
  userId: string,
  patch: z.infer<typeof patchOnboardingStateSchema>
): Promise<{ success: true; data: UserOnboardingState } | { success: false; message: string }> {
  const current = await getUserOnboardingState(supabase, userId);
  const nowIso = new Date().toISOString();

  const nextState: UserOnboardingState = patch.reset
    ? { ...DEFAULT_USER_ONBOARDING_STATE }
    : {
        status: patch.status ?? current.status,
        step: patch.step ?? current.step,
        tourStep: patch.tourStep ?? current.tourStep,
        tourCompleted: patch.tourCompleted ?? current.tourCompleted,
        projectId: patch.projectId !== undefined ? patch.projectId : current.projectId,
        deviceId: patch.deviceId !== undefined ? patch.deviceId : current.deviceId,
        dismissedAt:
          patch.status === "skipped"
            ? nowIso
            : patch.status === "in_progress"
              ? null
              : current.dismissedAt,
        completedAt:
          patch.status === "completed"
            ? current.completedAt ?? nowIso
            : patch.status === "in_progress" || patch.status === "not_started"
              ? null
              : current.completedAt,
      };

  const { error } = await supabase
    .from("profiles")
    .upsert(
      {
        id: userId,
        onboarding_state: nextState,
      },
      { onConflict: "id" }
    );

  if (error) {
    return { success: false, message: error.message || "Could not save onboarding state." };
  }

  return { success: true, data: nextState };
}
