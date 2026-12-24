-- FLUX Phase 10: Cloud Firmware Build Quotas & Visual Hardware Mappings
-- Zero-cost safe operation within Vercel Hobby & Supabase Free Tier limits.
-- Strict multi-tenant isolation via PostgreSQL RLS and SECURITY DEFINER RPCs.

-- ============================================================================
-- 1. Platform Cloud Build Safety Settings (Kill Switch & Hobby Quotas)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.platform_cloud_build_settings (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  cloud_compile_enabled boolean NOT NULL DEFAULT true,
  daily_user_limit int NOT NULL DEFAULT 10 CHECK (daily_user_limit BETWEEN 1 AND 50),
  monthly_user_limit int NOT NULL DEFAULT 30 CHECK (monthly_user_limit BETWEEN 1 AND 200),
  -- Vercel Hobby provides 4 CPU-hours (14,400,000 ms); cap at 60% (8,640,000 ms) for safety margin
  monthly_global_cpu_ms_limit bigint NOT NULL DEFAULT 8640000 CHECK (monthly_global_cpu_ms_limit >= 60000),
  -- Vercel Hobby provides 20 GB/mo egress; cap at 12 GB (60%) for safety margin
  monthly_global_egress_bytes_limit bigint NOT NULL DEFAULT 12884901888 CHECK (monthly_global_egress_bytes_limit >= 10485760),
  max_concurrent_global int NOT NULL DEFAULT 2 CHECK (max_concurrent_global BETWEEN 1 AND 10),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.platform_cloud_build_settings (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

REVOKE ALL ON TABLE public.platform_cloud_build_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.platform_cloud_build_settings TO service_role;

ALTER TABLE public.platform_cloud_build_settings ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- 2. Cloud Build Jobs & Quota Accounting
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.cloud_build_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  board_fqbn text NOT NULL DEFAULT 'esp32:esp32:esp32' CHECK (board_fqbn IN ('esp32:esp32:esp32')),
  status text NOT NULL CHECK (status IN ('queued', 'compiling', 'succeeded', 'failed', 'cancelled', 'quota_blocked')),
  sandbox_id text,
  snapshot_id text,
  wall_ms int NOT NULL DEFAULT 0 CHECK (wall_ms >= 0),
  active_cpu_ms int NOT NULL DEFAULT 0 CHECK (active_cpu_ms >= 0),
  memory_mb int NOT NULL DEFAULT 4096 CHECK (memory_mb >= 0),
  egress_bytes bigint NOT NULL DEFAULT 0 CHECK (egress_bytes >= 0),
  binary_bytes int NOT NULL DEFAULT 0 CHECK (binary_bytes >= 0),
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_cloud_build_jobs_project_created
  ON public.cloud_build_jobs (project_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_cloud_build_jobs_user_created
  ON public.cloud_build_jobs (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_cloud_build_jobs_status_created
  ON public.cloud_build_jobs (status, created_at DESC);

REVOKE ALL ON TABLE public.cloud_build_jobs FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.cloud_build_jobs TO authenticated, service_role;

ALTER TABLE public.cloud_build_jobs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Project members can view cloud build jobs" ON public.cloud_build_jobs;
CREATE POLICY "Project members can view cloud build jobs"
  ON public.cloud_build_jobs
  FOR SELECT
  TO authenticated
  USING (public.is_project_member(project_id));

-- Returns caller's usage + global quota safety status without exposing other users' identities
CREATE OR REPLACE FUNCTION public.get_cloud_build_quota_status()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_cfg public.platform_cloud_build_settings%ROWTYPE;
  v_day_start timestamptz := date_trunc('day', now() AT TIME ZONE 'utc') AT TIME ZONE 'utc';
  v_month_start timestamptz := date_trunc('month', now() AT TIME ZONE 'utc') AT TIME ZONE 'utc';
  v_user_today int := 0;
  v_user_month int := 0;
  v_global_active int := 0;
  v_global_cpu_ms bigint := 0;
  v_global_egress bigint := 0;
  v_global_builds_month int := 0;
  v_blocked_reason text := NULL;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_cfg FROM public.platform_cloud_build_settings WHERE id = 1;

  -- Expire stale stuck jobs older than 6 minutes as failed
  UPDATE public.cloud_build_jobs
  SET status = 'failed',
      error_message = COALESCE(error_message, 'Build session expired before completion.'),
      completed_at = COALESCE(completed_at, now())
  WHERE status IN ('queued', 'compiling')
    AND created_at < now() - interval '6 minutes';

  SELECT COUNT(*)::int INTO v_user_today
  FROM public.cloud_build_jobs
  WHERE user_id = v_uid
    AND created_at >= v_day_start
    AND status IN ('queued', 'compiling', 'succeeded', 'failed');

  SELECT COUNT(*)::int INTO v_user_month
  FROM public.cloud_build_jobs
  WHERE user_id = v_uid
    AND created_at >= v_month_start
    AND status IN ('queued', 'compiling', 'succeeded', 'failed');

  SELECT COUNT(*)::int INTO v_global_active
  FROM public.cloud_build_jobs
  WHERE status IN ('queued', 'compiling');

  SELECT
    COALESCE(SUM(active_cpu_ms), 0)::bigint,
    COALESCE(SUM(egress_bytes), 0)::bigint,
    COUNT(*)::int
  INTO v_global_cpu_ms, v_global_egress, v_global_builds_month
  FROM public.cloud_build_jobs
  WHERE created_at >= v_month_start
    AND status IN ('queued', 'compiling', 'succeeded', 'failed');

  IF NOT COALESCE(v_cfg.cloud_compile_enabled, true) THEN
    v_blocked_reason := 'Cloud compilation is temporarily paused by administrator.';
  ELSIF v_global_cpu_ms >= v_cfg.monthly_global_cpu_ms_limit OR v_global_egress >= v_cfg.monthly_global_egress_bytes_limit THEN
    v_blocked_reason := 'Monthly cloud build reserve reached.';
  ELSIF v_user_today >= v_cfg.daily_user_limit OR v_user_month >= v_cfg.monthly_user_limit THEN
    v_blocked_reason := 'Account cloud build limit reached.';
  ELSIF v_global_active >= v_cfg.max_concurrent_global THEN
    v_blocked_reason := 'Another cloud build is currently compiling. Try again in a few seconds.';
  END IF;

  RETURN jsonb_build_object(
    'available', v_blocked_reason IS NULL,
    'blockedReason', v_blocked_reason,
    'cloudCompileEnabled', COALESCE(v_cfg.cloud_compile_enabled, true),
    'userTodayCount', v_user_today,
    'userDailyLimit', v_cfg.daily_user_limit,
    'userMonthCount', v_user_month,
    'userMonthlyLimit', v_cfg.monthly_user_limit,
    'globalActiveCount', v_global_active,
    'maxConcurrentGlobal', v_cfg.max_concurrent_global,
    'globalCpuMsMonth', v_global_cpu_ms,
    'globalCpuMsLimit', v_cfg.monthly_global_cpu_ms_limit,
    'globalEgressBytesMonth', v_global_egress,
    'globalEgressBytesLimit', v_cfg.monthly_global_egress_bytes_limit,
    'globalBuildsMonth', v_global_builds_month
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_cloud_build_quota_status() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_cloud_build_quota_status() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.reserve_cloud_build_job(
  p_project_id uuid,
  p_board_fqbn text DEFAULT 'esp32:esp32:esp32'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_status jsonb;
  v_job_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  IF NOT public.is_project_owner(p_project_id) THEN
    RAISE EXCEPTION 'Project owner permissions required to compile firmware.' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('flux_cloud_build_reserve'));

  v_status := public.get_cloud_build_quota_status();
  IF COALESCE((v_status ->> 'available')::boolean, false) = false THEN
    RETURN jsonb_build_object(
      'ok', false,
      'reason', COALESCE(v_status ->> 'blockedReason', 'Cloud build limit reached.'),
      'quota', v_status
    );
  END IF;

  INSERT INTO public.cloud_build_jobs (project_id, user_id, board_fqbn, status)
  VALUES (p_project_id, v_uid, p_board_fqbn, 'compiling')
  RETURNING id INTO v_job_id;

  RETURN jsonb_build_object(
    'ok', true,
    'jobId', v_job_id,
    'quota', v_status
  );
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_cloud_build_job(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reserve_cloud_build_job(uuid, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.complete_cloud_build_job(
  p_job_id uuid,
  p_status text,
  p_sandbox_id text DEFAULT NULL,
  p_snapshot_id text DEFAULT NULL,
  p_wall_ms int DEFAULT 0,
  p_active_cpu_ms int DEFAULT 0,
  p_memory_mb int DEFAULT 4096,
  p_egress_bytes bigint DEFAULT 0,
  p_binary_bytes int DEFAULT 0,
  p_error_message text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  IF p_status NOT IN ('succeeded', 'failed', 'cancelled') THEN
    RAISE EXCEPTION 'Invalid completion status.' USING ERRCODE = '22023';
  END IF;

  UPDATE public.cloud_build_jobs
  SET status = p_status,
      sandbox_id = p_sandbox_id,
      snapshot_id = p_snapshot_id,
      wall_ms = GREATEST(0, COALESCE(p_wall_ms, 0)),
      active_cpu_ms = GREATEST(0, COALESCE(p_active_cpu_ms, 0)),
      memory_mb = GREATEST(0, COALESCE(p_memory_mb, 4096)),
      egress_bytes = GREATEST(0, COALESCE(p_egress_bytes, 0)),
      binary_bytes = GREATEST(0, COALESCE(p_binary_bytes, 0)),
      error_message = LEFT(p_error_message, 500),
      completed_at = now()
  WHERE id = p_job_id
    AND user_id = v_uid;
END;
$$;

REVOKE ALL ON FUNCTION public.complete_cloud_build_job(uuid, text, text, text, int, int, int, bigint, int, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_cloud_build_job(uuid, text, text, text, int, int, int, bigint, int, text) TO authenticated, service_role;

-- ============================================================================
-- 3. Visual Hardware & GPIO Mappings
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.device_hardware_mappings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  device_id uuid NOT NULL REFERENCES public.devices(id) ON DELETE CASCADE,
  datastream_id uuid REFERENCES public.datastreams(id) ON DELETE SET NULL,
  component_type text NOT NULL CHECK (
    component_type IN (
      'relay',
      'led',
      'pwm_dimmer',
      'rgb_led',
      'dht11',
      'dht22',
      'ultrasonic',
      'button_input',
      'analog_sensor'
    )
  ),
  display_name text NOT NULL CHECK (char_length(btrim(display_name)) BETWEEN 1 AND 64),
  channel_key text NOT NULL CHECK (channel_key ~ '^[a-z][a-z0-9_]{0,39}$'),
  gpio_pin int CHECK (gpio_pin IS NULL OR gpio_pin BETWEEN 0 AND 39),
  pins jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(pins) = 'array'),
  direction text NOT NULL CHECK (direction IN ('telemetry', 'command', 'reported_state')),
  data_type text NOT NULL CHECK (data_type IN ('integer', 'float', 'boolean', 'string')),
  active_low boolean NOT NULL DEFAULT false,
  initial_state text NOT NULL DEFAULT 'off' CHECK (initial_state IN ('off', 'on', 'restore_safe')),
  failsafe_mode text NOT NULL DEFAULT 'safe_off' CHECK (failsafe_mode IN ('safe_off', 'hold_last', 'low')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (device_id, channel_key)
);

CREATE INDEX IF NOT EXISTS idx_hardware_mappings_device
  ON public.device_hardware_mappings (device_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_hardware_mappings_project
  ON public.device_hardware_mappings (project_id);

DROP TRIGGER IF EXISTS trg_device_hardware_mappings_updated_at ON public.device_hardware_mappings;
CREATE TRIGGER trg_device_hardware_mappings_updated_at
  BEFORE UPDATE ON public.device_hardware_mappings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.enforce_hardware_mapping_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_dev_project uuid;
  v_count int;
BEGIN
  SELECT project_id INTO v_dev_project FROM public.devices WHERE id = NEW.device_id;
  IF v_dev_project IS NULL OR v_dev_project <> NEW.project_id THEN
    RAISE EXCEPTION 'Device must belong to the same project.' USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'UPDATE' AND (NEW.project_id IS DISTINCT FROM OLD.project_id OR NEW.device_id IS DISTINCT FROM OLD.device_id) THEN
    RAISE EXCEPTION 'Hardware mapping device or project cannot be reassigned.' USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'INSERT' THEN
    PERFORM pg_advisory_xact_lock(hashtext('hw_map_' || NEW.device_id::text));
    SELECT COUNT(*)::int INTO v_count FROM public.device_hardware_mappings WHERE device_id = NEW.device_id;
    IF v_count >= 16 THEN
      RAISE EXCEPTION 'Maximum 16 hardware mappings per device reached.' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_hardware_mapping_guard ON public.device_hardware_mappings;
CREATE TRIGGER trg_hardware_mapping_guard
  BEFORE INSERT OR UPDATE ON public.device_hardware_mappings
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_hardware_mapping_guard();

REVOKE ALL ON TABLE public.device_hardware_mappings FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.device_hardware_mappings TO authenticated, service_role;

ALTER TABLE public.device_hardware_mappings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Project members can read hardware mappings" ON public.device_hardware_mappings;
CREATE POLICY "Project members can read hardware mappings"
  ON public.device_hardware_mappings
  FOR SELECT
  TO authenticated
  USING (public.is_project_member(project_id));

DROP POLICY IF EXISTS "Project owners can create hardware mappings" ON public.device_hardware_mappings;
CREATE POLICY "Project owners can create hardware mappings"
  ON public.device_hardware_mappings
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_project_owner(project_id));

DROP POLICY IF EXISTS "Project owners can update hardware mappings" ON public.device_hardware_mappings;
CREATE POLICY "Project owners can update hardware mappings"
  ON public.device_hardware_mappings
  FOR UPDATE
  TO authenticated
  USING (public.is_project_owner(project_id))
  WITH CHECK (public.is_project_owner(project_id));

DROP POLICY IF EXISTS "Project owners can delete hardware mappings" ON public.device_hardware_mappings;
CREATE POLICY "Project owners can delete hardware mappings"
  ON public.device_hardware_mappings
  FOR DELETE
  TO authenticated
  USING (public.is_project_owner(project_id));
