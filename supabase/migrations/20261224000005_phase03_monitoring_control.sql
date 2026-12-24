-- FLUX Phase 03: Monitoring Charts, Dashboards Metadata & Actuator Command / ACK Lifecycle
-- Target: PostgreSQL 15+ (Supabase Free Tier compatible, zero paid extensions)

-- ============================================================================
-- 1. Extend usage_daily for Command & ACK Budget Accounting
-- ============================================================================

ALTER TABLE public.usage_daily
  ADD COLUMN IF NOT EXISTS command_events bigint NOT NULL DEFAULT 0 CHECK (command_events >= 0),
  ADD COLUMN IF NOT EXISTS ack_events bigint NOT NULL DEFAULT 0 CHECK (ack_events >= 0);

-- ============================================================================
-- 2. Dashboards Table (Phase 03 Monitoring & Control Container)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.dashboards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 80),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 240),
  layout_version integer NOT NULL DEFAULT 1 CHECK (layout_version >= 1),
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_dashboards_project_updated
  ON public.dashboards (project_id, updated_at DESC);

DROP TRIGGER IF EXISTS trg_dashboards_updated_at ON public.dashboards;
CREATE TRIGGER trg_dashboards_updated_at
  BEFORE UPDATE ON public.dashboards
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.enforce_dashboard_limit_and_integrity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count int;
  v_proj_status text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT status INTO v_proj_status FROM public.projects WHERE id = NEW.project_id;
    IF v_proj_status IS DISTINCT FROM 'active' THEN
      RAISE EXCEPTION 'Cannot create dashboard in an archived or missing project' USING ERRCODE = '42501';
    END IF;

    PERFORM pg_advisory_xact_lock(hashtext('dash_' || NEW.project_id::text));
    SELECT count(*) INTO v_count FROM public.dashboards WHERE project_id = NEW.project_id;
    IF v_count >= 5 THEN
      RAISE EXCEPTION 'Beta limit reached: maximum 5 dashboards per project' USING ERRCODE = 'P0001';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.project_id IS DISTINCT FROM OLD.project_id THEN
    RAISE EXCEPTION 'Dashboard project_id cannot be reassigned' USING ERRCODE = '42501';
  END IF;
  IF NEW.created_by IS DISTINCT FROM OLD.created_by THEN
    RAISE EXCEPTION 'Dashboard created_by cannot be reassigned' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_dashboards_limit_integrity ON public.dashboards;
CREATE TRIGGER trg_dashboards_limit_integrity
  BEFORE INSERT OR UPDATE ON public.dashboards
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_dashboard_limit_and_integrity();

REVOKE ALL ON TABLE public.dashboards FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.dashboards TO authenticated;
GRANT ALL ON TABLE public.dashboards TO service_role;

ALTER TABLE public.dashboards ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Project members can read dashboards" ON public.dashboards;
CREATE POLICY "Project members can read dashboards"
  ON public.dashboards
  FOR SELECT
  TO authenticated
  USING (public.is_project_member(project_id));

DROP POLICY IF EXISTS "Project owners can create dashboards" ON public.dashboards;
CREATE POLICY "Project owners can create dashboards"
  ON public.dashboards
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_project_owner(project_id)
    AND created_by = auth.uid()
  );

DROP POLICY IF EXISTS "Project owners can update dashboards" ON public.dashboards;
CREATE POLICY "Project owners can update dashboards"
  ON public.dashboards
  FOR UPDATE
  TO authenticated
  USING (public.is_project_owner(project_id))
  WITH CHECK (public.is_project_owner(project_id));

DROP POLICY IF EXISTS "Project owners can delete dashboards" ON public.dashboards;
CREATE POLICY "Project owners can delete dashboards"
  ON public.dashboards
  FOR DELETE
  TO authenticated
  USING (public.is_project_owner(project_id));

-- ============================================================================
-- 3. Commands Audit & ACK State Table
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.commands (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  device_id uuid NOT NULL REFERENCES public.devices(id) ON DELETE CASCADE,
  datastream_id uuid NOT NULL REFERENCES public.datastreams(id) ON DELETE CASCADE,
  requested_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  idempotency_key text CHECK (
    idempotency_key IS NULL OR char_length(btrim(idempotency_key)) BETWEEN 1 AND 128
  ),
  channel_key text NOT NULL CHECK (channel_key ~ '^[a-z][a-z0-9_]{0,39}$'),
  requested_value jsonb NOT NULL,
  reported_value jsonb,
  status text NOT NULL DEFAULT 'queued' CHECK (
    status IN ('queued', 'published', 'acknowledged', 'failed', 'rejected', 'timed_out')
  ),
  ttl_seconds integer NOT NULL DEFAULT 30 CHECK (ttl_seconds BETWEEN 5 AND 300),
  issued_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  published_at timestamptz,
  acknowledged_at timestamptz,
  ack_message text NOT NULL DEFAULT '' CHECK (char_length(ack_message) <= 240),
  error_code text CHECK (error_code IS NULL OR char_length(error_code) <= 64),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (device_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_commands_device_created
  ON public.commands (device_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_commands_status_expires
  ON public.commands (status, expires_at)
  WHERE status IN ('queued', 'published');

DROP TRIGGER IF EXISTS trg_commands_updated_at ON public.commands;
CREATE TRIGGER trg_commands_updated_at
  BEFORE UPDATE ON public.commands
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Strict browser write lockdown: reads only for device members, mutations via validated RPCs only
REVOKE ALL ON TABLE public.commands FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.commands TO authenticated;
GRANT ALL ON TABLE public.commands TO service_role;

ALTER TABLE public.commands ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Device members can read device commands" ON public.commands;
CREATE POLICY "Device members can read device commands"
  ON public.commands
  FOR SELECT
  TO authenticated
  USING (public.is_device_member(device_id));

-- ============================================================================
-- 4. Server-Authorized Command Creation, Dispatch, Expiration & ACK Ingestion
-- ============================================================================

CREATE OR REPLACE FUNCTION public.expire_overdue_commands(p_device_id uuid)
RETURNS int
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_service boolean;
  v_updated int := 0;
BEGIN
  v_is_service := (
    current_setting('role', true) = 'service_role'
    OR COALESCE((current_setting('request.jwt.claims', true)::jsonb ->> 'role'), '') = 'service_role'
  );

  IF NOT v_is_service THEN
    IF p_device_id IS NULL OR NOT public.is_device_member(p_device_id) THEN
      RAISE EXCEPTION 'Unauthorized device command expiration call' USING ERRCODE = '42501';
    END IF;
  END IF;

  UPDATE public.commands
  SET status = 'timed_out',
      error_code = COALESCE(error_code, 'ACK_TIMEOUT')
  WHERE (p_device_id IS NULL OR device_id = p_device_id)
    AND status IN ('queued', 'published')
    AND expires_at < now();

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_device_command(
  p_device_id uuid,
  p_channel_key text,
  p_value jsonb,
  p_ttl_seconds int DEFAULT 30,
  p_idempotency_key text DEFAULT NULL,
  p_daily_global_limit bigint DEFAULT 12000
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_role text;
  v_device public.devices%ROWTYPE;
  v_proj_status text;
  v_ds public.datastreams%ROWTYPE;
  v_val_type text;
  v_num double precision;
  v_now timestamptz := now();
  v_today date := (v_now AT TIME ZONE 'utc')::date;
  v_global_id uuid := '00000000-0000-0000-0000-000000000000';
  v_global_events bigint := 0;
  v_idem text := NULLIF(btrim(COALESCE(p_idempotency_key, '')), '');
  v_existing public.commands%ROWTYPE;
  v_cmd public.commands%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'status', 401, 'code', 'UNAUTHORIZED', 'message', 'Authentication required.');
  END IF;

  IF p_ttl_seconds IS NULL OR p_ttl_seconds < 5 OR p_ttl_seconds > 300 THEN
    RETURN jsonb_build_object('ok', false, 'status', 400, 'code', 'INVALID_TTL', 'message', 'Command TTL must be between 5 and 300 seconds.');
  END IF;

  SELECT d.*, p.status, pm.role
  INTO v_device.id, v_device.project_id, v_device.name, v_device.hardware_type,
       v_device.mqtt_username, v_device.credential_version, v_device.credential_hint,
       v_device.provisioning_status, v_device.is_archived, v_device.firmware_version,
       v_device.telemetry_interval_seconds, v_device.heartbeat_timeout_seconds,
       v_device.last_seen_at, v_device.last_status, v_device.created_by,
       v_device.created_at, v_device.updated_at, v_proj_status, v_role
  FROM public.devices d
  JOIN public.projects p ON p.id = d.project_id
  JOIN public.project_members pm ON pm.project_id = d.project_id AND pm.user_id = v_uid
  WHERE d.id = p_device_id;

  IF v_device.id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'status', 404, 'code', 'NOT_FOUND', 'message', 'Device not found.');
  END IF;

  IF v_role NOT IN ('owner', 'editor') THEN
    RETURN jsonb_build_object('ok', false, 'status', 403, 'code', 'FORBIDDEN', 'message', 'You do not have permission to send commands to this device.');
  END IF;

  IF v_proj_status <> 'active' OR v_device.is_archived THEN
    RETURN jsonb_build_object('ok', false, 'status', 403, 'code', 'DEVICE_ARCHIVED', 'message', 'Archived devices or projects reject commands.');
  END IF;

  IF v_device.provisioning_status = 'revoked' THEN
    RETURN jsonb_build_object('ok', false, 'status', 403, 'code', 'DEVICE_REVOKED', 'message', 'Device credentials have been revoked.');
  END IF;

  IF v_device.provisioning_status <> 'provisioned' THEN
    RETURN jsonb_build_object('ok', false, 'status', 403, 'code', 'DEVICE_NOT_PROVISIONED', 'message', 'Device must be broker-verified before receiving commands.');
  END IF;

  -- Expire any overdue commands on this device first
  UPDATE public.commands
  SET status = 'timed_out',
      error_code = COALESCE(error_code, 'ACK_TIMEOUT')
  WHERE device_id = p_device_id
    AND status IN ('queued', 'published')
    AND expires_at < v_now;

  -- Idempotency check (after authorization)
  IF v_idem IS NOT NULL THEN
    SELECT * INTO v_existing
    FROM public.commands
    WHERE device_id = p_device_id AND idempotency_key = v_idem;
    IF v_existing.id IS NOT NULL THEN
      RETURN jsonb_build_object(
        'ok', true,
        'status', 200,
        'duplicate', true,
        'command', to_jsonb(v_existing)
      );
    END IF;
  END IF;

  -- Fail closed if device is offline or heartbeat stale (FR-07: no blind queued command backlog)
  IF v_device.last_status = 'offline'
     OR v_device.last_seen_at IS NULL
     OR v_device.last_seen_at < v_now - make_interval(secs => v_device.heartbeat_timeout_seconds) THEN
    RETURN jsonb_build_object(
      'ok', false,
      'status', 409,
      'code', 'DEVICE_OFFLINE',
      'message', 'Target device is offline or stale. Commands can only be sent to an online device.'
    );
  END IF;

  -- Validate target command datastream
  SELECT * INTO v_ds
  FROM public.datastreams
  WHERE device_id = p_device_id AND channel_key = btrim(COALESCE(p_channel_key, ''));

  IF v_ds.id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'status', 400, 'code', 'UNKNOWN_CHANNEL', 'message', 'Target datastream channel does not exist.');
  END IF;

  IF NOT v_ds.enabled THEN
    RETURN jsonb_build_object('ok', false, 'status', 403, 'code', 'CHANNEL_DISABLED', 'message', 'Target command channel is disabled.');
  END IF;

  IF v_ds.direction <> 'command' THEN
    RETURN jsonb_build_object('ok', false, 'status', 400, 'code', 'INVALID_DIRECTION', 'message', 'Selected channel is not configured as a command actuator.');
  END IF;

  v_val_type := jsonb_typeof(p_value);
  IF v_ds.data_type IN ('integer', 'float') THEN
    IF v_val_type <> 'number' THEN
      RETURN jsonb_build_object('ok', false, 'status', 400, 'code', 'TYPE_MISMATCH', 'message', format('Channel %s expects %s.', v_ds.channel_key, v_ds.data_type));
    END IF;
    v_num := (p_value #>> '{}')::double precision;
    IF v_ds.data_type = 'integer' AND v_num <> trunc(v_num) THEN
      RETURN jsonb_build_object('ok', false, 'status', 400, 'code', 'TYPE_MISMATCH', 'message', format('Channel %s expects an integer.', v_ds.channel_key));
    END IF;
    IF (v_ds.min_value IS NOT NULL AND v_num < v_ds.min_value) OR (v_ds.max_value IS NOT NULL AND v_num > v_ds.max_value) THEN
      RETURN jsonb_build_object('ok', false, 'status', 400, 'code', 'OUT_OF_RANGE', 'message', format('Value out of configured bounds for %s.', v_ds.channel_key));
    END IF;
  ELSIF v_ds.data_type = 'boolean' THEN
    IF v_val_type <> 'boolean' THEN
      RETURN jsonb_build_object('ok', false, 'status', 400, 'code', 'TYPE_MISMATCH', 'message', format('Channel %s expects a boolean.', v_ds.channel_key));
    END IF;
  ELSIF v_ds.data_type = 'string' THEN
    IF v_val_type <> 'string' OR char_length(p_value #>> '{}') > 256 THEN
      RETURN jsonb_build_object('ok', false, 'status', 400, 'code', 'TYPE_MISMATCH', 'message', format('Channel %s expects a string (<= 256 chars).', v_ds.channel_key));
    END IF;
  END IF;

  -- Global daily beta quota check
  SELECT COALESCE(telemetry_batches + status_events + command_events + ack_events, 0)
  INTO v_global_events
  FROM public.usage_daily
  WHERE usage_date = v_today AND scope_type = 'global' AND scope_id = v_global_id;

  IF COALESCE(v_global_events, 0) >= p_daily_global_limit THEN
    INSERT INTO public.usage_daily (usage_date, scope_type, scope_id, rejected_events)
    VALUES (v_today, 'global', v_global_id, 1)
    ON CONFLICT (usage_date, scope_type, scope_id)
    DO UPDATE SET rejected_events = public.usage_daily.rejected_events + 1;

    RETURN jsonb_build_object('ok', false, 'status', 429, 'code', 'QUOTA_EXCEEDED', 'message', 'Global daily beta event budget reached.');
  END IF;

  INSERT INTO public.commands (
    project_id,
    device_id,
    datastream_id,
    requested_by,
    idempotency_key,
    channel_key,
    requested_value,
    status,
    ttl_seconds,
    issued_at,
    expires_at
  )
  VALUES (
    v_device.project_id,
    p_device_id,
    v_ds.id,
    v_uid,
    v_idem,
    v_ds.channel_key,
    p_value,
    'queued',
    p_ttl_seconds,
    v_now,
    v_now + make_interval(secs => p_ttl_seconds)
  )
  RETURNING * INTO v_cmd;

  INSERT INTO public.usage_daily (usage_date, scope_type, scope_id, command_events)
  VALUES
    (v_today, 'global', v_global_id, 1),
    (v_today, 'project', v_device.project_id, 1),
    (v_today, 'device', p_device_id, 1)
  ON CONFLICT (usage_date, scope_type, scope_id)
  DO UPDATE SET command_events = public.usage_daily.command_events + 1;

  RETURN jsonb_build_object(
    'ok', true,
    'status', 201,
    'duplicate', false,
    'command', to_jsonb(v_cmd)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.mark_device_command_dispatch(
  p_command_id uuid,
  p_success boolean,
  p_error_code text DEFAULT NULL
)
RETURNS public.commands
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_cmd public.commands%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_cmd
  FROM public.commands
  WHERE id = p_command_id;

  IF v_cmd.id IS NULL THEN
    RAISE EXCEPTION 'Command not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_cmd.requested_by <> v_uid AND NOT public.is_device_owner(v_cmd.device_id) THEN
    RAISE EXCEPTION 'Unauthorized command dispatch update' USING ERRCODE = '42501';
  END IF;

  IF v_cmd.status <> 'queued' THEN
    RETURN v_cmd;
  END IF;

  UPDATE public.commands
  SET status = CASE WHEN p_success THEN 'published' ELSE 'failed' END,
      published_at = CASE WHEN p_success THEN now() ELSE NULL END,
      error_code = CASE WHEN p_success THEN NULL ELSE LEFT(COALESCE(p_error_code, 'BROKER_DISPATCH_FAILED'), 64) END
  WHERE id = p_command_id
  RETURNING * INTO v_cmd;

  RETURN v_cmd;
END;
$$;

CREATE OR REPLACE FUNCTION public.ingest_command_ack(
  p_device_id uuid,
  p_command_id uuid,
  p_status text,
  p_reported_value jsonb DEFAULT NULL,
  p_ack_message text DEFAULT '',
  p_error_code text DEFAULT NULL,
  p_recorded_at timestamptz DEFAULT now(),
  p_payload_bytes int DEFAULT 0,
  p_daily_global_limit bigint DEFAULT 12000
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_device public.devices%ROWTYPE;
  v_project_status text;
  v_cmd public.commands%ROWTYPE;
  v_ds public.datastreams%ROWTYPE;
  v_now timestamptz := now();
  v_today date := (v_now AT TIME ZONE 'utc')::date;
  v_global_id uuid := '00000000-0000-0000-0000-000000000000';
  v_global_events bigint := 0;
  v_next_status text;
  v_val_type text;
  v_num double precision;
  v_ack_ts timestamptz := COALESCE(p_recorded_at, v_now);
BEGIN
  IF p_status NOT IN ('executed', 'failed', 'rejected') THEN
    RETURN jsonb_build_object('ok', false, 'status', 400, 'code', 'INVALID_ACK_STATUS', 'message', 'ACK status must be executed, failed, or rejected.');
  END IF;

  IF v_ack_ts > v_now + interval '5 minutes' OR v_ack_ts < v_now - interval '7 days' THEN
    RETURN jsonb_build_object('ok', false, 'status', 400, 'code', 'INVALID_TIMESTAMP', 'message', 'ACK timestamp exceeds allowed UTC clock-skew window.');
  END IF;

  SELECT d.*, p.status INTO v_device.id, v_device.project_id, v_device.name, v_device.hardware_type,
         v_device.mqtt_username, v_device.credential_version, v_device.credential_hint,
         v_device.provisioning_status, v_device.is_archived, v_device.firmware_version,
         v_device.telemetry_interval_seconds, v_device.heartbeat_timeout_seconds,
         v_device.last_seen_at, v_device.last_status, v_device.created_by,
         v_device.created_at, v_device.updated_at, v_project_status
  FROM public.devices d
  JOIN public.projects p ON p.id = d.project_id
  WHERE d.id = p_device_id;

  IF v_device.id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'status', 404, 'code', 'DEVICE_NOT_FOUND', 'message', 'Target device does not exist.');
  END IF;

  IF v_project_status <> 'active' OR v_device.is_archived THEN
    RETURN jsonb_build_object('ok', false, 'status', 403, 'code', 'DEVICE_ARCHIVED', 'message', 'Device or parent project is archived.');
  END IF;

  IF v_device.provisioning_status <> 'provisioned' THEN
    RETURN jsonb_build_object('ok', false, 'status', 403, 'code', 'DEVICE_NOT_PROVISIONED', 'message', 'Device is not provisioned.');
  END IF;

  SELECT * INTO v_cmd
  FROM public.commands
  WHERE id = p_command_id AND device_id = p_device_id;

  IF v_cmd.id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'status', 404, 'code', 'COMMAND_NOT_FOUND', 'message', 'Command does not exist for this device.');
  END IF;

  -- Idempotent duplicate ACK handling
  IF v_cmd.status IN ('acknowledged', 'failed', 'rejected') THEN
    RETURN jsonb_build_object(
      'ok', true,
      'status', 200,
      'duplicate', true,
      'command_status', v_cmd.status
    );
  END IF;

  -- Reject late ACKs for expired commands cleanly
  IF v_cmd.status = 'timed_out' OR v_ack_ts > v_cmd.expires_at OR v_now > v_cmd.expires_at + interval '5 seconds' THEN
    UPDATE public.commands
    SET status = 'timed_out',
        error_code = COALESCE(error_code, 'ACK_TIMEOUT')
    WHERE id = v_cmd.id AND status IN ('queued', 'published');

    RETURN jsonb_build_object('ok', false, 'status', 409, 'code', 'COMMAND_EXPIRED', 'message', 'Command expired before ACK arrived.');
  END IF;

  SELECT COALESCE(telemetry_batches + status_events + command_events + ack_events, 0)
  INTO v_global_events
  FROM public.usage_daily
  WHERE usage_date = v_today AND scope_type = 'global' AND scope_id = v_global_id;

  IF COALESCE(v_global_events, 0) >= p_daily_global_limit THEN
    INSERT INTO public.usage_daily (usage_date, scope_type, scope_id, rejected_events)
    VALUES (v_today, 'global', v_global_id, 1)
    ON CONFLICT (usage_date, scope_type, scope_id)
    DO UPDATE SET rejected_events = public.usage_daily.rejected_events + 1;

    RETURN jsonb_build_object('ok', false, 'status', 429, 'code', 'QUOTA_EXCEEDED', 'message', 'Global daily beta event budget reached.');
  END IF;

  v_next_status := CASE p_status
    WHEN 'executed' THEN 'acknowledged'
    WHEN 'failed' THEN 'failed'
    ELSE 'rejected'
  END;

  IF v_next_status = 'acknowledged' AND p_reported_value IS NOT NULL THEN
    SELECT * INTO v_ds FROM public.datastreams WHERE id = v_cmd.datastream_id;
    IF v_ds.id IS NOT NULL THEN
      v_val_type := jsonb_typeof(p_reported_value);
      IF v_ds.data_type IN ('integer', 'float') AND v_val_type = 'number' THEN
        v_num := (p_reported_value #>> '{}')::double precision;
        IF (v_ds.data_type = 'float' OR v_num = trunc(v_num))
           AND (v_ds.min_value IS NULL OR v_num >= v_ds.min_value)
           AND (v_ds.max_value IS NULL OR v_num <= v_ds.max_value) THEN
          INSERT INTO public.device_state (device_id, datastream_id, value, recorded_at, received_at)
          VALUES (p_device_id, v_ds.id, p_reported_value, v_ack_ts, v_now)
          ON CONFLICT (device_id, datastream_id) DO UPDATE
          SET value = EXCLUDED.value,
              recorded_at = EXCLUDED.recorded_at,
              received_at = EXCLUDED.received_at
          WHERE EXCLUDED.recorded_at >= public.device_state.recorded_at;
        END IF;
      ELSIF (v_ds.data_type = 'boolean' AND v_val_type = 'boolean')
            OR (v_ds.data_type = 'string' AND v_val_type = 'string') THEN
        INSERT INTO public.device_state (device_id, datastream_id, value, recorded_at, received_at)
        VALUES (p_device_id, v_ds.id, p_reported_value, v_ack_ts, v_now)
        ON CONFLICT (device_id, datastream_id) DO UPDATE
        SET value = EXCLUDED.value,
            recorded_at = EXCLUDED.recorded_at,
            received_at = EXCLUDED.received_at
        WHERE EXCLUDED.recorded_at >= public.device_state.recorded_at;
      END IF;
    END IF;
  END IF;

  UPDATE public.commands
  SET status = v_next_status,
      reported_value = p_reported_value,
      acknowledged_at = v_now,
      ack_message = LEFT(COALESCE(p_ack_message, ''), 240),
      error_code = CASE WHEN v_next_status = 'acknowledged' THEN NULL ELSE LEFT(COALESCE(p_error_code, UPPER(v_next_status)), 64) END
  WHERE id = v_cmd.id;

  UPDATE public.devices
  SET last_seen_at = GREATEST(COALESCE(last_seen_at, v_now), v_now),
      last_status = 'online'
  WHERE id = p_device_id;

  INSERT INTO public.usage_daily (usage_date, scope_type, scope_id, ack_events, payload_bytes)
  VALUES
    (v_today, 'global', v_global_id, 1, GREATEST(0, p_payload_bytes)),
    (v_today, 'project', v_device.project_id, 1, GREATEST(0, p_payload_bytes)),
    (v_today, 'device', p_device_id, 1, GREATEST(0, p_payload_bytes))
  ON CONFLICT (usage_date, scope_type, scope_id)
  DO UPDATE SET
    ack_events = public.usage_daily.ack_events + 1,
    payload_bytes = public.usage_daily.payload_bytes + EXCLUDED.payload_bytes;

  RETURN jsonb_build_object(
    'ok', true,
    'status', 200,
    'duplicate', false,
    'command_id', v_cmd.id,
    'command_status', v_next_status
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.prune_expired_commands(p_retention_days int DEFAULT 30)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deleted bigint := 0;
BEGIN
  IF p_retention_days < 1 THEN
    RAISE EXCEPTION 'Command retention days must be at least 1' USING ERRCODE = '22023';
  END IF;

  DELETE FROM public.commands
  WHERE created_at < now() - make_interval(days => p_retention_days);

  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;

REVOKE ALL ON FUNCTION public.expire_overdue_commands(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.expire_overdue_commands(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.create_device_command(uuid, text, jsonb, int, text, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_device_command(uuid, text, jsonb, int, text, bigint) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.mark_device_command_dispatch(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_device_command_dispatch(uuid, boolean, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.ingest_command_ack(uuid, uuid, text, jsonb, text, text, timestamptz, int, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ingest_command_ack(uuid, uuid, text, jsonb, text, text, timestamptz, int, bigint) TO service_role;

REVOKE ALL ON FUNCTION public.prune_expired_commands(int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prune_expired_commands(int) TO service_role;

-- Schedule daily 30-day command retention cleanup if pg_cron is active
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'cron') THEN
    IF NOT EXISTS (
      SELECT 1 FROM cron.job WHERE jobname = 'flux_prune_expired_commands_daily'
    ) THEN
      PERFORM cron.schedule(
        'flux_prune_expired_commands_daily',
        '30 3 * * *',
        'SELECT public.prune_expired_commands(30);'
      );
    END IF;
  END IF;
END $$;

-- ============================================================================
-- 5. Enable Tenant-Authorized Supabase Realtime on commands
-- ============================================================================

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'commands'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.commands;
    END IF;
  END IF;
END $$;
