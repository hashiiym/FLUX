-- FLUX Phase 05: Developer Event Console, Sanitized Event Triggers, Device Logs & 7-Day Retention
-- Preserves zero-cost policy and existing Phase 01-04 schemas.

-- ============================================================================
-- 1. Events Table (Redacted Project & Device Audit Stream)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  device_id uuid REFERENCES public.devices(id) ON DELETE CASCADE,
  event_type text NOT NULL CHECK (
    event_type IN ('telemetry', 'status', 'command', 'ack', 'log', 'system')
  ),
  severity text NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warn', 'error')),
  summary text NOT NULL CHECK (char_length(btrim(summary)) BETWEEN 1 AND 240),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_events_project_created
  ON public.events (project_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_events_device_created
  ON public.events (device_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_events_created_at
  ON public.events (created_at);

-- Strict browser lockdown: members read authorized project events; writes via service_role / triggers only
REVOKE ALL ON TABLE public.events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.events TO authenticated;
GRANT ALL ON TABLE public.events TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.events_id_seq TO service_role;

ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Project members can read project events" ON public.events;
CREATE POLICY "Project members can read project events"
  ON public.events
  FOR SELECT
  TO authenticated
  USING (public.is_project_member(project_id));

-- ============================================================================
-- 2. Sanitized Automatic Event Capture Triggers (Zero Extra Edge Calls)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.log_telemetry_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_project_id uuid;
  v_keys jsonb;
BEGIN
  SELECT project_id INTO v_project_id FROM public.devices WHERE id = NEW.device_id;
  IF v_project_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(jsonb_agg(k ORDER BY k), '[]'::jsonb)
  INTO v_keys
  FROM jsonb_object_keys(COALESCE(NEW.values, '{}'::jsonb)) AS k;

  INSERT INTO public.events (project_id, device_id, event_type, severity, summary, payload)
  VALUES (
    v_project_id,
    NEW.device_id,
    'telemetry',
    'info',
    LEFT(format('Telemetry ingested (%s)', NEW.message_id), 240),
    jsonb_build_object(
      'message_id', NEW.message_id,
      'recorded_at', NEW.recorded_at,
      'channels', v_keys,
      'values', NEW.values
    )
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_events_on_telemetry ON public.telemetry;
CREATE TRIGGER trg_events_on_telemetry
  AFTER INSERT ON public.telemetry
  FOR EACH ROW
  EXECUTE FUNCTION public.log_telemetry_event();

CREATE OR REPLACE FUNCTION public.log_command_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_type text;
  v_sev text;
  v_summary text;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;

  IF NEW.status IN ('acknowledged', 'failed', 'rejected', 'timed_out') THEN
    v_type := 'ack';
    v_sev := CASE WHEN NEW.status = 'acknowledged' THEN 'info' ELSE 'warn' END;
  ELSE
    v_type := 'command';
    v_sev := 'info';
  END IF;

  v_summary := format('Command %s (%s -> %s)', NEW.channel_key, COALESCE(NEW.requested_value::text, 'null'), NEW.status);

  INSERT INTO public.events (project_id, device_id, event_type, severity, summary, payload)
  VALUES (
    NEW.project_id,
    NEW.device_id,
    v_type,
    v_sev,
    LEFT(v_summary, 240),
    jsonb_strip_nulls(
      jsonb_build_object(
        'command_id', NEW.id,
        'channel_key', NEW.channel_key,
        'status', NEW.status,
        'requested_value', NEW.requested_value,
        'reported_value', NEW.reported_value,
        'error_code', NEW.error_code
      )
    )
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_events_on_command ON public.commands;
CREATE TRIGGER trg_events_on_command
  AFTER INSERT OR UPDATE OF status ON public.commands
  FOR EACH ROW
  EXECUTE FUNCTION public.log_command_event();

CREATE OR REPLACE FUNCTION public.log_device_status_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.last_status IS NOT DISTINCT FROM OLD.last_status
     AND NEW.provisioning_status IS NOT DISTINCT FROM OLD.provisioning_status THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.events (project_id, device_id, event_type, severity, summary, payload)
  VALUES (
    NEW.project_id,
    NEW.id,
    'status',
    CASE
      WHEN NEW.provisioning_status = 'revoked' OR NEW.last_status = 'offline' THEN 'warn'
      ELSE 'info'
    END,
    LEFT(format('%s status=%s provisioning=%s', NEW.name, NEW.last_status, NEW.provisioning_status), 240),
    jsonb_build_object(
      'last_status', NEW.last_status,
      'provisioning_status', NEW.provisioning_status,
      'last_seen_at', NEW.last_seen_at
    )
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_events_on_device_status ON public.devices;
CREATE TRIGGER trg_events_on_device_status
  AFTER UPDATE OF last_status, provisioning_status ON public.devices
  FOR EACH ROW
  EXECUTE FUNCTION public.log_device_status_event();

-- ============================================================================
-- 3. Service-Only Device Log Ingestion & 7-Day Event Retention
-- ============================================================================

CREATE OR REPLACE FUNCTION public.ingest_device_log(
  p_device_id uuid,
  p_level text,
  p_message text,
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
  v_now timestamptz := now();
  v_today date := (v_now AT TIME ZONE 'utc')::date;
  v_global_id uuid := '00000000-0000-0000-0000-000000000000';
  v_global_events bigint := 0;
  v_sev text;
  v_msg text := LEFT(btrim(COALESCE(p_message, '')), 220);
  v_event_id bigint;
BEGIN
  IF v_msg = '' THEN
    RETURN jsonb_build_object('ok', false, 'status', 400, 'code', 'MISSING_MESSAGE', 'message', 'Log message is required.');
  END IF;

  v_sev := CASE LOWER(COALESCE(p_level, 'info'))
    WHEN 'error' THEN 'error'
    WHEN 'warn' THEN 'warn'
    WHEN 'warning' THEN 'warn'
    ELSE 'info'
  END;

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
    RETURN jsonb_build_object('ok', false, 'status', 404, 'code', 'DEVICE_NOT_FOUND', 'message', 'Unknown device.');
  END IF;

  IF v_project_status <> 'active' OR v_device.is_archived OR v_device.provisioning_status <> 'provisioned' THEN
    RETURN jsonb_build_object('ok', false, 'status', 403, 'code', 'DEVICE_NOT_ACTIVE', 'message', 'Device is not active and provisioned.');
  END IF;

  SELECT COALESCE(telemetry_batches + status_events + command_events + ack_events, 0)
  INTO v_global_events
  FROM public.usage_daily
  WHERE usage_date = v_today AND scope_type = 'global' AND scope_id = v_global_id;

  IF COALESCE(v_global_events, 0) >= p_daily_global_limit THEN
    RETURN jsonb_build_object('ok', false, 'status', 429, 'code', 'QUOTA_EXCEEDED', 'message', 'Daily beta event quota reached.');
  END IF;

  INSERT INTO public.events (project_id, device_id, event_type, severity, summary, payload)
  VALUES (
    v_device.project_id,
    p_device_id,
    'log',
    v_sev,
    v_msg,
    jsonb_build_object('level', v_sev, 'message', v_msg, 'recorded_at', COALESCE(p_recorded_at, v_now))
  )
  RETURNING id INTO v_event_id;

  INSERT INTO public.usage_daily (usage_date, scope_type, scope_id, payload_bytes)
  VALUES (v_today, 'global', v_global_id, GREATEST(0, p_payload_bytes))
  ON CONFLICT (usage_date, scope_type, scope_id)
  DO UPDATE SET payload_bytes = public.usage_daily.payload_bytes + EXCLUDED.payload_bytes;

  RETURN jsonb_build_object('ok', true, 'status', 200, 'event_id', v_event_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.prune_expired_events(p_retention_days int DEFAULT 7)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deleted bigint := 0;
BEGIN
  IF p_retention_days < 1 THEN
    RAISE EXCEPTION 'Event retention days must be at least 1' USING ERRCODE = '22023';
  END IF;

  DELETE FROM public.events
  WHERE created_at < now() - make_interval(days => p_retention_days);

  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;

REVOKE ALL ON FUNCTION public.ingest_device_log(uuid, text, text, timestamptz, int, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ingest_device_log(uuid, text, text, timestamptz, int, bigint) TO service_role;

REVOKE ALL ON FUNCTION public.prune_expired_events(int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prune_expired_events(int) TO service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'cron') THEN
    IF NOT EXISTS (
      SELECT 1 FROM cron.job WHERE jobname = 'flux_prune_expired_events_daily'
    ) THEN
      PERFORM cron.schedule(
        'flux_prune_expired_events_daily',
        '45 3 * * *',
        'SELECT public.prune_expired_events(7);'
      );
    END IF;
  END IF;
END $$;

-- ============================================================================
-- 4. Enable Tenant-Authorized Supabase Realtime on events
-- ============================================================================

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'events'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.events;
    END IF;
  END IF;
END $$;
