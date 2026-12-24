-- FLUX Phase 09A: Per-User First-Time Welcome Tour & Onboarding Persistence
-- Additive migration; preserves all Phase 01-08 schema and RLS policies.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS onboarding_state jsonb NOT NULL DEFAULT jsonb_build_object(
    'status', 'not_started',
    'step', 1,
    'tourStep', 0,
    'tourCompleted', false,
    'projectId', null,
    'deviceId', null,
    'dismissedAt', null,
    'completedAt', null
  );

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'profiles_onboarding_state_object'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_onboarding_state_object
      CHECK (jsonb_typeof(onboarding_state) = 'object');
  END IF;
END
$$;
