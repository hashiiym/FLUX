-- FLUX Phase 02 IoT Core Schema, Capacity Guardrails, Ingestion RPCs & Row Level Security
-- Tables: devices, datastreams, telemetry, device_state, usage_daily
-- Preserves all Phase 01 tables and data cleanly.

-- ============================================================================
-- 1. Tables & Constraints
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 80),
  hardware_type text NOT NULL CHECK (hardware_type IN ('esp32', 'esp32_s3', 'esp32_c3', 'virtual_simulator')),
  mqtt_username text NOT NULL UNIQUE CHECK (mqtt_username ~ '^[a-z0-9][a-z0-9_-]{4,62}$'),
  credential_version int NOT NULL DEFAULT 1 CHECK (credential_version >= 1),
  credential_hint text NOT NULL DEFAULT '' CHECK (char_length(credential_hint) <= 32),
  provisioning_status text NOT NULL DEFAULT 'pending' CHECK (provisioning_status IN ('pending', 'provisioned', 'revoked')),
  is_archived boolean NOT NULL DEFAULT false,
  firmware_version text NOT NULL DEFAULT '0.1.0' CHECK (char_length(firmware_version) <= 40),
  telemetry_interval_seconds int NOT NULL DEFAULT 60 CHECK (telemetry_interval_seconds BETWEEN 10 AND 86400),
  heartbeat_timeout_seconds int NOT NULL DEFAULT 180 CHECK (heartbeat_timeout_seconds BETWEEN 30 AND 86400),
  last_seen_at timestamptz,
  last_status text NOT NULL DEFAULT 'unknown' CHECK (last_status IN ('unknown', 'online', 'offline')),
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.datastreams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  device_id uuid NOT NULL REFERENCES public.devices(id) ON DELETE CASCADE,
  channel_key text NOT NULL CHECK (channel_key ~ '^[a-z][a-z0-9_]{0,39}$'),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 64),
  data_type text NOT NULL CHECK (data_type IN ('integer', 'float', 'boolean', 'string')),
  direction text NOT NULL CHECK (direction IN ('telemetry', 'command', 'reported_state')),
  unit text NOT NULL DEFAULT '' CHECK (char_length(unit) <= 24),
  min_value double precision,
  max_value double precision,
  default_value jsonb,
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (device_id, channel_key),
  CHECK (min_value IS NULL OR max_value IS NULL OR min_value <= max_value),
  CHECK (data_type IN ('integer', 'float') OR (min_value IS NULL AND max_value IS NULL))
);

CREATE TABLE IF NOT EXISTS public.telemetry (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  device_id uuid NOT NULL REFERENCES public.devices(id) ON DELETE CASCADE,
  message_id text NOT NULL CHECK (char_length(btrim(message_id)) BETWEEN 1 AND 128),
  schema_version int NOT NULL DEFAULT 1 CHECK (schema_version = 1),
  recorded_at timestamptz NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  values jsonb NOT NULL CHECK (jsonb_typeof(values) = 'object'),
  UNIQUE (device_id, message_id)
);

CREATE TABLE IF NOT EXISTS public.device_state (
  device_id uuid NOT NULL REFERENCES public.devices(id) ON DELETE CASCADE,
  datastream_id uuid NOT NULL REFERENCES public.datastreams(id) ON DELETE CASCADE,
  value jsonb NOT NULL,
  recorded_at timestamptz NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (device_id, datastream_id)
);

CREATE TABLE IF NOT EXISTS public.usage_daily (
  usage_date date NOT NULL DEFAULT (now() AT TIME ZONE 'utc')::date,
  scope_type text NOT NULL CHECK (scope_type IN ('global', 'project', 'device')),
  scope_id uuid NOT NULL,
  telemetry_batches bigint NOT NULL DEFAULT 0 CHECK (telemetry_batches >= 0),
  status_events bigint NOT NULL DEFAULT 0 CHECK (status_events >= 0),
  rejected_events bigint NOT NULL DEFAULT 0 CHECK (rejected_events >= 0),
  payload_bytes bigint NOT NULL DEFAULT 0 CHECK (payload_bytes >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (usage_date, scope_type, scope_id)
);

-- ============================================================================
-- 2. Indexes
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_devices_project_updated
  ON public.devices (project_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_devices_active_global
  ON public.devices (provisioning_status, is_archived)
  WHERE provisioning_status <> 'revoked' AND is_archived = false;

CREATE INDEX IF NOT EXISTS idx_datastreams_device_key
  ON public.datastreams (device_id, channel_key);

CREATE INDEX IF NOT EXISTS idx_telemetry_device_recorded
  ON public.telemetry (device_id, recorded_at DESC);

CREATE INDEX IF NOT EXISTS idx_telemetry_received_at
  ON public.telemetry (received_at);

CREATE INDEX IF NOT EXISTS idx_usage_daily_scope_date
  ON public.usage_daily (scope_type, scope_id, usage_date DESC);

-- ============================================================================
-- 3. Non-Recursive Membership Helper Functions
-- ============================================================================

CREATE OR REPLACE FUNCTION public.is_device_member(p_device_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.devices d
    JOIN public.project_members pm ON pm.project_id = d.project_id
    WHERE d.id = p_device_id
      AND pm.user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_device_owner(p_device_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.devices d
    JOIN public.project_members pm ON pm.project_id = d.project_id
    WHERE d.id = p_device_id
      AND pm.user_id = auth.uid()
      AND pm.role = 'owner'
  );
$$;

REVOKE ALL ON FUNCTION public.is_device_member(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_device_owner(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_device_member(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_device_owner(uuid) TO authenticated;

-- ============================================================================
-- 4. Triggers: Timestamps, Capacity Guardrails & Field Integrity
-- ============================================================================

DROP TRIGGER IF EXISTS trg_devices_updated_at ON public.devices;
CREATE TRIGGER trg_devices_updated_at
  BEFORE UPDATE ON public.devices
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_datastreams_updated_at ON public.datastreams;
CREATE TRIGGER trg_datastreams_updated_at
  BEFORE UPDATE ON public.datastreams
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_device_state_updated_at ON public.device_state;
CREATE TRIGGER trg_device_state_updated_at
  BEFORE UPDATE ON public.device_state
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_usage_daily_updated_at ON public.usage_daily;
CREATE TRIGGER trg_usage_daily_updated_at
  BEFORE UPDATE ON public.usage_daily
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.enforce_device_capacity_and_integrity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_project_status text;
  v_active_count int;
  v_is_service boolean;
BEGIN
  v_is_service := (
    current_setting('role', true) = 'service_role'
    OR COALESCE((current_setting('request.jwt.claims', true)::jsonb ->> 'role'), '') = 'service_role'
  );

  -- Verify parent project is active on insert or un-archive
  SELECT status INTO v_project_status
  FROM public.projects
  WHERE id = NEW.project_id;

  IF v_project_status IS NULL THEN
    RAISE EXCEPTION 'Parent project does not exist' USING ERRCODE = '23503';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF v_project_status <> 'active' THEN
      RAISE EXCEPTION 'Cannot register a device inside an archived project' USING ERRCODE = '42501';
    END IF;
    IF NOT v_is_service THEN
      NEW.provisioning_status := 'pending';
      NEW.is_archived := false;
      NEW.last_seen_at := NULL;
      NEW.last_status := 'unknown';
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.project_id IS DISTINCT FROM OLD.project_id THEN
      RAISE EXCEPTION 'Device project_id cannot be reassigned' USING ERRCODE = '42501';
    END IF;
    IF NEW.mqtt_username IS DISTINCT FROM OLD.mqtt_username THEN
      RAISE EXCEPTION 'Device mqtt_username is immutable' USING ERRCODE = '42501';
    END IF;
    IF NEW.created_by IS DISTINCT FROM OLD.created_by THEN
      RAISE EXCEPTION 'Device created_by cannot be reassigned' USING ERRCODE = '42501';
    END IF;

    -- Prevent non-service callers from forging trusted telemetry/connectivity timestamps
    IF NOT v_is_service THEN
      NEW.last_seen_at := OLD.last_seen_at;
      NEW.last_status := OLD.last_status;
    END IF;

    -- A revoked device cannot return to active/provisioned without credential rotation (credential_version bump -> pending)
    IF OLD.provisioning_status = 'revoked' AND NEW.provisioning_status <> 'revoked' THEN
      IF NEW.credential_version <= OLD.credential_version OR NEW.provisioning_status <> 'pending' THEN
        RAISE EXCEPTION 'Revoked devices require credential rotation to pending before re-provisioning'
          USING ERRCODE = '42501';
      END IF;
    END IF;

    -- Rotating credentials resets provisioned state back to pending until re-verified
    IF NEW.credential_version > OLD.credential_version AND NEW.provisioning_status = 'provisioned' THEN
      NEW.provisioning_status := 'pending';
    END IF;
  END IF;

  -- Enforce global 5 active-device beta cap atomically via transaction advisory lock
  IF NEW.provisioning_status <> 'revoked' AND NEW.is_archived = false THEN
    PERFORM pg_advisory_xact_lock(hashtext('flux_global_device_capacity'));

    SELECT count(*)::int INTO v_active_count
    FROM public.devices d
    WHERE d.provisioning_status <> 'revoked'
      AND d.is_archived = false
      AND d.id <> NEW.id;

    IF v_active_count >= 5 THEN
      RAISE EXCEPTION 'Global beta capacity limit reached (maximum 5 active devices)'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_devices_capacity_and_integrity ON public.devices;
CREATE TRIGGER trg_devices_capacity_and_integrity
  BEFORE INSERT OR UPDATE ON public.devices
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_device_capacity_and_integrity();

CREATE OR REPLACE FUNCTION public.enforce_datastream_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count int;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.device_id IS DISTINCT FROM OLD.device_id THEN
    RAISE EXCEPTION 'Datastream device_id cannot be reassigned' USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'INSERT' THEN
    PERFORM pg_advisory_xact_lock(hashtext('flux_datastreams_' || NEW.device_id::text));
    SELECT count(*)::int INTO v_count
    FROM public.datastreams
    WHERE device_id = NEW.device_id;

    IF v_count >= 16 THEN
      RAISE EXCEPTION 'Datastream limit reached (maximum 16 datastreams per device)'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_datastreams_limit ON public.datastreams;
CREATE TRIGGER trg_datastreams_limit
  BEFORE INSERT OR UPDATE ON public.datastreams
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_datastream_limit();

-- ============================================================================
-- 5. Enable Row Level Security & Restrict Grants
-- ============================================================================

ALTER TABLE public.devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.datastreams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.telemetry ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.device_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usage_daily ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  public.devices,
  public.datastreams,
  public.telemetry,
  public.device_state,
  public.usage_daily
FROM PUBLIC, anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.devices TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.datastreams TO authenticated;
-- No direct browser writes to telemetry, device_state, or usage_daily:
GRANT SELECT ON TABLE public.telemetry TO authenticated;
GRANT SELECT ON TABLE public.device_state TO authenticated;
GRANT SELECT ON TABLE public.usage_daily TO authenticated;
GRANT ALL ON TABLE
  public.devices,
  public.datastreams,
  public.telemetry,
  public.device_state,
  public.usage_daily
TO service_role;

-- ============================================================================
-- 6. RLS Policies
-- ============================================================================

-- Devices: member-scoped read; owner-only create, update, delete
DROP POLICY IF EXISTS devices_select_member ON public.devices;
CREATE POLICY devices_select_member
  ON public.devices
  FOR SELECT
  TO authenticated
  USING (public.is_project_member(project_id));

DROP POLICY IF EXISTS devices_insert_owner ON public.devices;
CREATE POLICY devices_insert_owner
  ON public.devices
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_project_owner(project_id)
    AND created_by = auth.uid()
  );

DROP POLICY IF EXISTS devices_update_owner ON public.devices;
CREATE POLICY devices_update_owner
  ON public.devices
  FOR UPDATE
  TO authenticated
  USING (public.is_project_owner(project_id))
  WITH CHECK (public.is_project_owner(project_id));

DROP POLICY IF EXISTS devices_delete_owner ON public.devices;
CREATE POLICY devices_delete_owner
  ON public.devices
  FOR DELETE
  TO authenticated
  USING (public.is_project_owner(project_id));

-- Datastreams: device member read; device owner write
DROP POLICY IF EXISTS datastreams_select_member ON public.datastreams;
CREATE POLICY datastreams_select_member
  ON public.datastreams
  FOR SELECT
  TO authenticated
  USING (public.is_device_member(device_id));

DROP POLICY IF EXISTS datastreams_insert_owner ON public.datastreams;
CREATE POLICY datastreams_insert_owner
  ON public.datastreams
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_device_owner(device_id));

DROP POLICY IF EXISTS datastreams_update_owner ON public.datastreams;
CREATE POLICY datastreams_update_owner
  ON public.datastreams
  FOR UPDATE
  TO authenticated
  USING (public.is_device_owner(device_id))
  WITH CHECK (public.is_device_owner(device_id));

DROP POLICY IF EXISTS datastreams_delete_owner ON public.datastreams;
CREATE POLICY datastreams_delete_owner
  ON public.datastreams
  FOR DELETE
  TO authenticated
  USING (public.is_device_owner(device_id));

-- Telemetry & Device State: read-only for authenticated project members
DROP POLICY IF EXISTS telemetry_select_member ON public.telemetry;
CREATE POLICY telemetry_select_member
  ON public.telemetry
  FOR SELECT
  TO authenticated
  USING (public.is_device_member(device_id));

DROP POLICY IF EXISTS device_state_select_member ON public.device_state;
CREATE POLICY device_state_select_member
  ON public.device_state
  FOR SELECT
  TO authenticated
  USING (public.is_device_member(device_id));

-- Usage Daily: project and device rows readable only by project members (global rows server-only)
DROP POLICY IF EXISTS usage_daily_select_member ON public.usage_daily;
CREATE POLICY usage_daily_select_member
  ON public.usage_daily
  FOR SELECT
  TO authenticated
  USING (
    (scope_type = 'project' AND public.is_project_member(scope_id))
    OR (scope_type = 'device' AND public.is_device_member(scope_id))
  );

-- ============================================================================
-- 7. Service-Only Ingestion & Retention RPCs
-- ============================================================================

CREATE OR REPLACE FUNCTION public.ingest_telemetry_batch(
  p_device_id uuid,
  p_message_id text,
  p_schema_version int,
  p_recorded_at timestamptz,
  p_values jsonb,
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
  v_today date := (now() AT TIME ZONE 'utc')::date;
  v_global_id uuid := '00000000-0000-0000-0000-000000000000';
  v_global_events bigint := 0;
  v_telemetry_id bigint;
  v_key text;
  v_val jsonb;
  v_ds public.datastreams%ROWTYPE;
  v_num double precision;
  v_val_type text;
  v_str_val text;
  v_key_count int := 0;
  v_state_updates int := 0;
  v_now timestamptz := now();
BEGIN
  IF p_schema_version IS DISTINCT FROM 1 THEN
    RETURN jsonb_build_object('ok', false, 'status', 400, 'code', 'UNSUPPORTED_SCHEMA', 'message', 'Only schema_version 1 is supported.');
  END IF;

  IF p_message_id IS NULL OR char_length(btrim(p_message_id)) NOT BETWEEN 1 AND 128 THEN
    RETURN jsonb_build_object('ok', false, 'status', 400, 'code', 'INVALID_MESSAGE_ID', 'message', 'Valid message_id is required.');
  END IF;

  IF p_recorded_at IS NULL OR p_recorded_at > v_now + interval '5 minutes' OR p_recorded_at < v_now - interval '7 days' THEN
    RETURN jsonb_build_object('ok', false, 'status', 400, 'code', 'INVALID_TIMESTAMP', 'message', 'Timestamp is outside allowed UTC clock-skew or 7-day retention window.');
  END IF;

  IF p_values IS NULL OR jsonb_typeof(p_values) <> 'object' THEN
    RETURN jsonb_build_object('ok', false, 'status', 400, 'code', 'INVALID_VALUES', 'message', 'Telemetry values must be a JSON object.');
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

  IF v_device.provisioning_status = 'revoked' THEN
    RETURN jsonb_build_object('ok', false, 'status', 403, 'code', 'DEVICE_REVOKED', 'message', 'Device credentials have been revoked.');
  END IF;

  IF v_device.provisioning_status <> 'provisioned' THEN
    RETURN jsonb_build_object('ok', false, 'status', 403, 'code', 'DEVICE_NOT_PROVISIONED', 'message', 'Device has not been verified as provisioned.');
  END IF;

  -- Early daily global quota check (fail closed to protect free-tier allowances)
  SELECT COALESCE(telemetry_batches + status_events, 0) INTO v_global_events
  FROM public.usage_daily
  WHERE usage_date = v_today AND scope_type = 'global' AND scope_id = v_global_id;

  IF COALESCE(v_global_events, 0) >= p_daily_global_limit THEN
    INSERT INTO public.usage_daily (usage_date, scope_type, scope_id, rejected_events)
    VALUES (v_today, 'global', v_global_id, 1)
    ON CONFLICT (usage_date, scope_type, scope_id)
    DO UPDATE SET rejected_events = public.usage_daily.rejected_events + 1;

    RETURN jsonb_build_object('ok', false, 'status', 429, 'code', 'QUOTA_EXCEEDED', 'message', 'Global daily beta ingestion budget reached.');
  END IF;

  -- Validate every channel and value before persisting
  FOR v_key, v_val IN SELECT * FROM jsonb_each(p_values) LOOP
    v_key_count := v_key_count + 1;
    IF v_key_count > 16 THEN
      RETURN jsonb_build_object('ok', false, 'status', 400, 'code', 'TOO_MANY_VALUES', 'message', 'Maximum 16 telemetry values allowed per batch.');
    END IF;

    SELECT * INTO v_ds
    FROM public.datastreams
    WHERE device_id = p_device_id AND channel_key = v_key;

    IF v_ds.id IS NULL THEN
      RETURN jsonb_build_object('ok', false, 'status', 400, 'code', 'UNKNOWN_CHANNEL', 'message', format('Unknown datastream channel: %s', v_key));
    END IF;

    IF NOT v_ds.enabled THEN
      RETURN jsonb_build_object('ok', false, 'status', 403, 'code', 'CHANNEL_DISABLED', 'message', format('Datastream channel is disabled: %s', v_key));
    END IF;

    IF v_ds.direction NOT IN ('telemetry', 'reported_state') THEN
      RETURN jsonb_build_object('ok', false, 'status', 400, 'code', 'INVALID_DIRECTION', 'message', format('Channel %s does not accept telemetry.', v_key));
    END IF;

    v_val_type := jsonb_typeof(v_val);

    IF v_ds.data_type IN ('integer', 'float') THEN
      IF v_val_type <> 'number' THEN
        RETURN jsonb_build_object('ok', false, 'status', 400, 'code', 'TYPE_MISMATCH', 'message', format('Channel %s expects %s.', v_key, v_ds.data_type));
      END IF;
      v_num := (v_val #>> '{}')::double precision;
      IF v_ds.data_type = 'integer' AND v_num <> trunc(v_num) THEN
        RETURN jsonb_build_object('ok', false, 'status', 400, 'code', 'TYPE_MISMATCH', 'message', format('Channel %s expects an integer.', v_key));
      END IF;
      IF v_ds.min_value IS NOT NULL AND v_num < v_ds.min_value THEN
        RETURN jsonb_build_object('ok', false, 'status', 400, 'code', 'OUT_OF_RANGE', 'message', format('Channel %s value below minimum.', v_key));
      END IF;
      IF v_ds.max_value IS NOT NULL AND v_num > v_ds.max_value THEN
        RETURN jsonb_build_object('ok', false, 'status', 400, 'code', 'OUT_OF_RANGE', 'message', format('Channel %s value above maximum.', v_key));
      END IF;
    ELSIF v_ds.data_type = 'boolean' THEN
      IF v_val_type <> 'boolean' THEN
        RETURN jsonb_build_object('ok', false, 'status', 400, 'code', 'TYPE_MISMATCH', 'message', format('Channel %s expects a boolean.', v_key));
      END IF;
    ELSIF v_ds.data_type = 'string' THEN
      IF v_val_type <> 'string' THEN
        RETURN jsonb_build_object('ok', false, 'status', 400, 'code', 'TYPE_MISMATCH', 'message', format('Channel %s expects a string.', v_key));
      END IF;
      v_str_val := v_val #>> '{}';
      IF char_length(v_str_val) > 256 THEN
        RETURN jsonb_build_object('ok', false, 'status', 400, 'code', 'OUT_OF_RANGE', 'message', format('Channel %s string exceeds 256 characters.', v_key));
      END IF;
    END IF;
  END LOOP;

  IF v_key_count = 0 THEN
    RETURN jsonb_build_object('ok', false, 'status', 400, 'code', 'EMPTY_VALUES', 'message', 'At least one telemetry value is required.');
  END IF;

  -- Idempotent insert
  INSERT INTO public.telemetry (device_id, message_id, schema_version, recorded_at, received_at, values)
  VALUES (p_device_id, btrim(p_message_id), p_schema_version, p_recorded_at, v_now, p_values)
  ON CONFLICT (device_id, message_id) DO NOTHING
  RETURNING id INTO v_telemetry_id;

  IF v_telemetry_id IS NULL THEN
    RETURN jsonb_build_object(
      'ok', true,
      'status', 200,
      'duplicate', true,
      'inserted', false,
      'device_id', p_device_id,
      'message_id', btrim(p_message_id)
    );
  END IF;

  -- Monotonic latest-state updates per datastream
  FOR v_key, v_val IN SELECT * FROM jsonb_each(p_values) LOOP
    SELECT id INTO v_ds.id
    FROM public.datastreams
    WHERE device_id = p_device_id AND channel_key = v_key;

    INSERT INTO public.device_state (device_id, datastream_id, value, recorded_at, received_at)
    VALUES (p_device_id, v_ds.id, v_val, p_recorded_at, v_now)
    ON CONFLICT (device_id, datastream_id)
    DO UPDATE SET
      value = EXCLUDED.value,
      recorded_at = EXCLUDED.recorded_at,
      received_at = EXCLUDED.received_at,
      updated_at = v_now
    WHERE EXCLUDED.recorded_at >= public.device_state.recorded_at;

    IF FOUND THEN
      v_state_updates := v_state_updates + 1;
    END IF;
  END LOOP;

  -- Update connectivity heartbeat
  UPDATE public.devices
  SET last_seen_at = v_now,
      last_status = 'online',
      updated_at = v_now
  WHERE id = p_device_id;

  -- Increment usage counters (global, project, device)
  INSERT INTO public.usage_daily (usage_date, scope_type, scope_id, telemetry_batches, payload_bytes)
  VALUES
    (v_today, 'global', v_global_id, 1, GREATEST(p_payload_bytes, 0)),
    (v_today, 'project', v_device.project_id, 1, GREATEST(p_payload_bytes, 0)),
    (v_today, 'device', p_device_id, 1, GREATEST(p_payload_bytes, 0))
  ON CONFLICT (usage_date, scope_type, scope_id)
  DO UPDATE SET
    telemetry_batches = public.usage_daily.telemetry_batches + 1,
    payload_bytes = public.usage_daily.payload_bytes + EXCLUDED.payload_bytes;

  RETURN jsonb_build_object(
    'ok', true,
    'status', 200,
    'duplicate', false,
    'inserted', true,
    'telemetry_id', v_telemetry_id,
    'state_updated_count', v_state_updates,
    'device_id', p_device_id,
    'received_at', v_now
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.ingest_device_status(
  p_device_id uuid,
  p_status text,
  p_recorded_at timestamptz,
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
  v_today date := (now() AT TIME ZONE 'utc')::date;
  v_global_id uuid := '00000000-0000-0000-0000-000000000000';
  v_global_events bigint := 0;
  v_now timestamptz := now();
BEGIN
  IF p_status NOT IN ('online', 'offline') THEN
    RETURN jsonb_build_object('ok', false, 'status', 400, 'code', 'INVALID_STATUS', 'message', 'Status must be online or offline.');
  END IF;

  IF p_recorded_at IS NULL OR p_recorded_at > v_now + interval '5 minutes' OR p_recorded_at < v_now - interval '7 days' THEN
    RETURN jsonb_build_object('ok', false, 'status', 400, 'code', 'INVALID_TIMESTAMP', 'message', 'Timestamp is outside allowed UTC clock-skew window.');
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

  IF v_device.provisioning_status = 'revoked' THEN
    RETURN jsonb_build_object('ok', false, 'status', 403, 'code', 'DEVICE_REVOKED', 'message', 'Device credentials have been revoked.');
  END IF;

  IF v_device.provisioning_status <> 'provisioned' THEN
    RETURN jsonb_build_object('ok', false, 'status', 403, 'code', 'DEVICE_NOT_PROVISIONED', 'message', 'Device has not been verified as provisioned.');
  END IF;

  SELECT COALESCE(telemetry_batches + status_events, 0) INTO v_global_events
  FROM public.usage_daily
  WHERE usage_date = v_today AND scope_type = 'global' AND scope_id = v_global_id;

  IF COALESCE(v_global_events, 0) >= p_daily_global_limit THEN
    RETURN jsonb_build_object('ok', false, 'status', 429, 'code', 'QUOTA_EXCEEDED', 'message', 'Global daily beta ingestion budget reached.');
  END IF;

  -- On 'online' heartbeat, refresh last_seen_at; on 'offline' LWT, preserve last_seen_at for diagnostics
  UPDATE public.devices
  SET last_status = p_status,
      last_seen_at = CASE WHEN p_status = 'online' THEN v_now ELSE last_seen_at END,
      updated_at = v_now
  WHERE id = p_device_id;

  INSERT INTO public.usage_daily (usage_date, scope_type, scope_id, status_events, payload_bytes)
  VALUES
    (v_today, 'global', v_global_id, 1, GREATEST(p_payload_bytes, 0)),
    (v_today, 'project', v_device.project_id, 1, GREATEST(p_payload_bytes, 0)),
    (v_today, 'device', p_device_id, 1, GREATEST(p_payload_bytes, 0))
  ON CONFLICT (usage_date, scope_type, scope_id)
  DO UPDATE SET
    status_events = public.usage_daily.status_events + 1,
    payload_bytes = public.usage_daily.payload_bytes + EXCLUDED.payload_bytes;

  RETURN jsonb_build_object(
    'ok', true,
    'status', 200,
    'device_id', p_device_id,
    'last_status', p_status,
    'received_at', v_now
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.prune_expired_telemetry(p_retention_days int DEFAULT 7)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deleted bigint := 0;
BEGIN
  IF p_retention_days < 1 THEN
    RAISE EXCEPTION 'Retention days must be at least 1' USING ERRCODE = '22023';
  END IF;

  DELETE FROM public.telemetry
  WHERE received_at < now() - make_interval(days => p_retention_days);

  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;

REVOKE ALL ON FUNCTION public.ingest_telemetry_batch(uuid, text, int, timestamptz, jsonb, int, bigint) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ingest_device_status(uuid, text, timestamptz, int, bigint) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.prune_expired_telemetry(int) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.ingest_telemetry_batch(uuid, text, int, timestamptz, jsonb, int, bigint) TO service_role;
GRANT EXECUTE ON FUNCTION public.ingest_device_status(uuid, text, timestamptz, int, bigint) TO service_role;
GRANT EXECUTE ON FUNCTION public.prune_expired_telemetry(int) TO service_role;

-- ============================================================================
-- 8. Enable Tenant-Authorized Supabase Realtime on devices & device_state
-- ============================================================================

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'devices'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.devices;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'device_state'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.device_state;
    END IF;
  END IF;
END $$;
