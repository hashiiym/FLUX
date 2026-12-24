-- FLUX Phase 06: Automation Rules, Alerts, Device Schedules, Retention & Deterministic Insights
-- Preserves zero-cost policy and existing Phase 01-05 schemas.

-- ============================================================================
-- 1. Automation Rules Table
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.automation_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  device_id uuid NOT NULL REFERENCES public.devices(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 80),
  rule_type text NOT NULL CHECK (rule_type IN ('telemetry_threshold', 'device_offline')),
  channel_key text CHECK (channel_key IS NULL OR channel_key ~ '^[a-z][a-z0-9_]{0,63}$'),
  operator text CHECK (operator IS NULL OR operator IN ('gt', 'gte', 'lt', 'lte', 'eq')),
  threshold_value double precision,
  severity text NOT NULL DEFAULT 'warn' CHECK (severity IN ('info', 'warn', 'critical')),
  cooldown_seconds integer NOT NULL DEFAULT 300 CHECK (cooldown_seconds BETWEEN 60 AND 86400),
  is_enabled boolean NOT NULL DEFAULT true,
  last_triggered_at timestamptz,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT automation_rules_condition_consistency CHECK (
    (rule_type = 'telemetry_threshold' AND channel_key IS NOT NULL AND operator IS NOT NULL AND threshold_value IS NOT NULL)
    OR
    (rule_type = 'device_offline' AND channel_key IS NULL AND operator IS NULL AND threshold_value IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_automation_rules_project_enabled
  ON public.automation_rules (project_id, is_enabled, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_automation_rules_device_enabled
  ON public.automation_rules (device_id, is_enabled);

DROP TRIGGER IF EXISTS trg_automation_rules_updated_at ON public.automation_rules;
CREATE TRIGGER trg_automation_rules_updated_at
  BEFORE UPDATE ON public.automation_rules
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.enforce_automation_rule_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_device_project uuid;
  v_rule_count integer;
BEGIN
  SELECT project_id INTO v_device_project
  FROM public.devices
  WHERE id = NEW.device_id;

  IF v_device_project IS NULL OR v_device_project <> NEW.project_id THEN
    RAISE EXCEPTION 'Automation rule device must belong to the same project.'
      USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'INSERT' THEN
    SELECT COUNT(*) INTO v_rule_count
    FROM public.automation_rules
    WHERE project_id = NEW.project_id;

    IF v_rule_count >= 10 THEN
      RAISE EXCEPTION 'Maximum 10 automation rules allowed per project during beta.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_automation_rules_guard ON public.automation_rules;
CREATE TRIGGER trg_automation_rules_guard
  BEFORE INSERT OR UPDATE OF project_id, device_id ON public.automation_rules
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_automation_rule_guard();

REVOKE ALL ON TABLE public.automation_rules FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.automation_rules TO authenticated, service_role;

ALTER TABLE public.automation_rules ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Project members can view automation rules" ON public.automation_rules;
CREATE POLICY "Project members can view automation rules"
  ON public.automation_rules
  FOR SELECT
  TO authenticated
  USING (public.is_project_member(project_id));

DROP POLICY IF EXISTS "Project owners can create automation rules" ON public.automation_rules;
CREATE POLICY "Project owners can create automation rules"
  ON public.automation_rules
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_project_owner(project_id)
    AND created_by = auth.uid()
  );

DROP POLICY IF EXISTS "Project owners can update automation rules" ON public.automation_rules;
CREATE POLICY "Project owners can update automation rules"
  ON public.automation_rules
  FOR UPDATE
  TO authenticated
  USING (public.is_project_owner(project_id))
  WITH CHECK (public.is_project_owner(project_id));

DROP POLICY IF EXISTS "Project owners can delete automation rules" ON public.automation_rules;
CREATE POLICY "Project owners can delete automation rules"
  ON public.automation_rules
  FOR DELETE
  TO authenticated
  USING (public.is_project_owner(project_id));

-- ============================================================================
-- 2. Alert Events Table (Trigger-Populated Only; Member Acknowledgement RPC)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.alert_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  rule_id uuid REFERENCES public.automation_rules(id) ON DELETE SET NULL,
  device_id uuid REFERENCES public.devices(id) ON DELETE CASCADE,
  severity text NOT NULL CHECK (severity IN ('info', 'warn', 'critical')),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  message text NOT NULL CHECK (char_length(btrim(message)) BETWEEN 1 AND 280),
  metric_value double precision,
  acknowledged_at timestamptz,
  acknowledged_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_alert_events_project_created
  ON public.alert_events (project_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_alert_events_created_at
  ON public.alert_events (created_at);

REVOKE ALL ON TABLE public.alert_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.alert_events TO authenticated;
GRANT ALL ON TABLE public.alert_events TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.alert_events_id_seq TO service_role;

ALTER TABLE public.alert_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Project members can read project alerts" ON public.alert_events;
CREATE POLICY "Project members can read project alerts"
  ON public.alert_events
  FOR SELECT
  TO authenticated
  USING (public.is_project_member(project_id));

CREATE OR REPLACE FUNCTION public.acknowledge_alert_event(p_alert_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_alert public.alert_events%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'status', 401, 'code', 'UNAUTHORIZED', 'message', 'Authentication required.');
  END IF;

  SELECT * INTO v_alert
  FROM public.alert_events
  WHERE id = p_alert_id;

  IF v_alert.id IS NULL OR NOT public.is_project_member(v_alert.project_id) THEN
    RETURN jsonb_build_object('ok', false, 'status', 404, 'code', 'NOT_FOUND', 'message', 'Alert not found.');
  END IF;

  UPDATE public.alert_events
  SET acknowledged_at = COALESCE(acknowledged_at, now()),
      acknowledged_by = COALESCE(acknowledged_by, v_uid)
  WHERE id = p_alert_id
  RETURNING * INTO v_alert;

  RETURN jsonb_build_object(
    'ok', true,
    'status', 200,
    'alert_id', v_alert.id,
    'acknowledged_at', v_alert.acknowledged_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.acknowledge_alert_event(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.acknowledge_alert_event(bigint) TO authenticated, service_role;

-- ============================================================================
-- 3. Synchronous Zero-Cost Rule Evaluators (Telemetry & Offline Transitions)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.evaluate_telemetry_rules()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rule RECORD;
  v_raw text;
  v_val double precision;
  v_matched boolean;
  v_dev_name text;
  v_title text;
  v_msg text;
  v_evt_sev text;
BEGIN
  SELECT name INTO v_dev_name FROM public.devices WHERE id = NEW.device_id;

  FOR v_rule IN
    SELECT *
    FROM public.automation_rules
    WHERE device_id = NEW.device_id
      AND rule_type = 'telemetry_threshold'
      AND is_enabled = true
      AND (
        last_triggered_at IS NULL
        OR NEW.received_at - last_triggered_at >= make_interval(secs => cooldown_seconds)
      )
  LOOP
    v_raw := NEW.values ->> v_rule.channel_key;
    IF v_raw IS NULL THEN
      CONTINUE;
    END IF;

    BEGIN
      v_val := v_raw::double precision;
    EXCEPTION WHEN others THEN
      CONTINUE;
    END;

    v_matched := CASE v_rule.operator
      WHEN 'gt' THEN v_val > v_rule.threshold_value
      WHEN 'gte' THEN v_val >= v_rule.threshold_value
      WHEN 'lt' THEN v_val < v_rule.threshold_value
      WHEN 'lte' THEN v_val <= v_rule.threshold_value
      WHEN 'eq' THEN v_val = v_rule.threshold_value
      ELSE false
    END;

    IF v_matched THEN
      v_title := LEFT(format('%s triggered (%s)', v_rule.name, COALESCE(v_dev_name, 'Device')), 120);
      v_msg := LEFT(format('Channel %s measured %s (%s %s).', v_rule.channel_key, v_val, v_rule.operator, v_rule.threshold_value), 280);

      INSERT INTO public.alert_events (project_id, rule_id, device_id, severity, title, message, metric_value)
      VALUES (v_rule.project_id, v_rule.id, NEW.device_id, v_rule.severity, v_title, v_msg, v_val);

      v_evt_sev := CASE WHEN v_rule.severity = 'critical' THEN 'error' WHEN v_rule.severity = 'warn' THEN 'warn' ELSE 'info' END;

      INSERT INTO public.events (project_id, device_id, event_type, severity, summary, payload)
      VALUES (
        v_rule.project_id,
        NEW.device_id,
        'system',
        v_evt_sev,
        LEFT(v_title, 240),
        jsonb_build_object(
          'rule_id', v_rule.id,
          'channel_key', v_rule.channel_key,
          'operator', v_rule.operator,
          'threshold', v_rule.threshold_value,
          'measured', v_val
        )
      );

      UPDATE public.automation_rules
      SET last_triggered_at = NEW.received_at
      WHERE id = v_rule.id;
    END IF;
  END LOOP;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_evaluate_rules_on_telemetry ON public.telemetry;
CREATE TRIGGER trg_evaluate_rules_on_telemetry
  AFTER INSERT ON public.telemetry
  FOR EACH ROW
  EXECUTE FUNCTION public.evaluate_telemetry_rules();

CREATE OR REPLACE FUNCTION public.evaluate_offline_rules()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rule RECORD;
  v_now timestamptz := now();
  v_title text;
  v_msg text;
  v_evt_sev text;
BEGIN
  IF NEW.last_status <> 'offline' OR OLD.last_status IS NOT DISTINCT FROM 'offline' THEN
    RETURN NEW;
  END IF;

  IF NEW.provisioning_status <> 'provisioned' OR NEW.is_archived THEN
    RETURN NEW;
  END IF;

  FOR v_rule IN
    SELECT *
    FROM public.automation_rules
    WHERE device_id = NEW.id
      AND rule_type = 'device_offline'
      AND is_enabled = true
      AND (
        last_triggered_at IS NULL
        OR v_now - last_triggered_at >= make_interval(secs => cooldown_seconds)
      )
  LOOP
    v_title := LEFT(format('%s: %s offline', v_rule.name, NEW.name), 120);
    v_msg := LEFT(format('Device %s (%s) reported offline or missed heartbeat.', NEW.name, NEW.mqtt_username), 280);

    INSERT INTO public.alert_events (project_id, rule_id, device_id, severity, title, message)
    VALUES (v_rule.project_id, v_rule.id, NEW.id, v_rule.severity, v_title, v_msg);

    v_evt_sev := CASE WHEN v_rule.severity = 'critical' THEN 'error' WHEN v_rule.severity = 'warn' THEN 'warn' ELSE 'info' END;

    INSERT INTO public.events (project_id, device_id, event_type, severity, summary, payload)
    VALUES (
      v_rule.project_id,
      NEW.id,
      'system',
      v_evt_sev,
      LEFT(v_title, 240),
      jsonb_build_object('rule_id', v_rule.id, 'rule_type', 'device_offline', 'last_status', NEW.last_status)
    );

    UPDATE public.automation_rules
    SET last_triggered_at = v_now
    WHERE id = v_rule.id;
  END LOOP;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_evaluate_rules_on_device_status ON public.devices;
CREATE TRIGGER trg_evaluate_rules_on_device_status
  AFTER UPDATE OF last_status ON public.devices
  FOR EACH ROW
  EXECUTE FUNCTION public.evaluate_offline_rules();

-- ============================================================================
-- 4. Device Schedules Table (Safety-Guarded Command Schedules)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.device_schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  device_id uuid NOT NULL REFERENCES public.devices(id) ON DELETE CASCADE,
  datastream_id uuid NOT NULL REFERENCES public.datastreams(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 80),
  channel_key text NOT NULL CHECK (channel_key ~ '^[a-z][a-z0-9_]{0,63}$'),
  target_value jsonb NOT NULL,
  interval_minutes integer NOT NULL DEFAULT 60 CHECK (interval_minutes BETWEEN 5 AND 10080),
  is_enabled boolean NOT NULL DEFAULT true,
  safety_acknowledged boolean NOT NULL DEFAULT false,
  next_run_at timestamptz NOT NULL DEFAULT now(),
  last_run_at timestamptz,
  last_command_id uuid REFERENCES public.commands(id) ON DELETE SET NULL,
  last_run_status text,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_device_schedules_project_next
  ON public.device_schedules (project_id, is_enabled, next_run_at);

DROP TRIGGER IF EXISTS trg_device_schedules_updated_at ON public.device_schedules;
CREATE TRIGGER trg_device_schedules_updated_at
  BEFORE UPDATE ON public.device_schedules
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.enforce_device_schedule_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_device_project uuid;
  v_ds public.datastreams%ROWTYPE;
  v_sched_count integer;
BEGIN
  IF NOT NEW.safety_acknowledged THEN
    RAISE EXCEPTION 'Local hardware failsafe acknowledgement is required for schedules.'
      USING ERRCODE = '22023';
  END IF;

  SELECT project_id INTO v_device_project
  FROM public.devices
  WHERE id = NEW.device_id;

  IF v_device_project IS NULL OR v_device_project <> NEW.project_id THEN
    RAISE EXCEPTION 'Scheduled device must belong to the same project.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_ds
  FROM public.datastreams
  WHERE id = NEW.datastream_id;

  IF v_ds.id IS NULL OR v_ds.device_id <> NEW.device_id OR v_ds.direction <> 'command' OR NOT v_ds.enabled THEN
    RAISE EXCEPTION 'Schedule requires an enabled command datastream on the target device.'
      USING ERRCODE = '42501';
  END IF;

  NEW.channel_key := v_ds.channel_key;

  IF TG_OP = 'INSERT' THEN
    SELECT COUNT(*) INTO v_sched_count
    FROM public.device_schedules
    WHERE project_id = NEW.project_id;

    IF v_sched_count >= 5 THEN
      RAISE EXCEPTION 'Maximum 5 device schedules allowed per project during beta.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_device_schedules_guard ON public.device_schedules;
CREATE TRIGGER trg_device_schedules_guard
  BEFORE INSERT OR UPDATE OF project_id, device_id, datastream_id, safety_acknowledged ON public.device_schedules
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_device_schedule_guard();

REVOKE ALL ON TABLE public.device_schedules FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.device_schedules TO authenticated, service_role;

ALTER TABLE public.device_schedules ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Project members can view schedules" ON public.device_schedules;
CREATE POLICY "Project members can view schedules"
  ON public.device_schedules
  FOR SELECT
  TO authenticated
  USING (public.is_project_member(project_id));

DROP POLICY IF EXISTS "Project owners can create schedules" ON public.device_schedules;
CREATE POLICY "Project owners can create schedules"
  ON public.device_schedules
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_project_owner(project_id)
    AND created_by = auth.uid()
  );

DROP POLICY IF EXISTS "Project owners can update schedules" ON public.device_schedules;
CREATE POLICY "Project owners can update schedules"
  ON public.device_schedules
  FOR UPDATE
  TO authenticated
  USING (public.is_project_owner(project_id))
  WITH CHECK (public.is_project_owner(project_id));

DROP POLICY IF EXISTS "Project owners can delete schedules" ON public.device_schedules;
CREATE POLICY "Project owners can delete schedules"
  ON public.device_schedules
  FOR DELETE
  TO authenticated
  USING (public.is_project_owner(project_id));

-- ============================================================================
-- 5. Alert Retention & Realtime Publication
-- ============================================================================

CREATE OR REPLACE FUNCTION public.prune_expired_alerts(p_retention_days int DEFAULT 30)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deleted bigint := 0;
BEGIN
  IF p_retention_days < 1 THEN
    RAISE EXCEPTION 'Alert retention days must be at least 1' USING ERRCODE = '22023';
  END IF;

  DELETE FROM public.alert_events
  WHERE created_at < now() - make_interval(days => p_retention_days);

  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;

REVOKE ALL ON FUNCTION public.prune_expired_alerts(int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prune_expired_alerts(int) TO service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'cron') THEN
    IF NOT EXISTS (
      SELECT 1 FROM cron.job WHERE jobname = 'flux_prune_expired_alerts_daily'
    ) THEN
      PERFORM cron.schedule(
        'flux_prune_expired_alerts_daily',
        '55 3 * * *',
        'SELECT public.prune_expired_alerts(30);'
      );
    END IF;
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'alert_events'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.alert_events;
    END IF;
  END IF;
END $$;
