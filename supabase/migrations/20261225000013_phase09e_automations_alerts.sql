-- FLUX Phase 09E: Smart Automation Rules (Hysteresis & Actions), Execution History,
-- Schedule Timezones/Modes & Per-User Notification Preferences

-- ============================================================================
-- 1. Extend public.automation_rules with Hysteresis & Command Action Fields
-- ============================================================================

ALTER TABLE public.automation_rules
  ADD COLUMN IF NOT EXISTS hysteresis double precision NOT NULL DEFAULT 0 CHECK (hysteresis >= 0),
  ADD COLUMN IF NOT EXISTS is_active_condition boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS action_type text NOT NULL DEFAULT 'alert_only'
    CHECK (action_type IN ('alert_only', 'device_command')),
  ADD COLUMN IF NOT EXISTS action_device_id uuid REFERENCES public.devices(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS action_datastream_id uuid REFERENCES public.datastreams(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS action_value jsonb;

CREATE OR REPLACE FUNCTION public.enforce_automation_rule_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_device_project uuid;
  v_action_dev_project uuid;
  v_action_ds public.datastreams%ROWTYPE;
  v_rule_count integer;
BEGIN
  SELECT project_id INTO v_device_project
  FROM public.devices
  WHERE id = NEW.device_id;

  IF v_device_project IS NULL OR v_device_project <> NEW.project_id THEN
    RAISE EXCEPTION 'Automation rule device must belong to the same project.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.action_type = 'device_command' THEN
    IF NEW.action_device_id IS NULL OR NEW.action_datastream_id IS NULL OR NEW.action_value IS NULL THEN
      RAISE EXCEPTION 'Condition-to-action rules require target device, command datastream, and value.'
        USING ERRCODE = '22023';
    END IF;

    SELECT project_id INTO v_action_dev_project
    FROM public.devices
    WHERE id = NEW.action_device_id;

    IF v_action_dev_project IS NULL OR v_action_dev_project <> NEW.project_id THEN
      RAISE EXCEPTION 'Action target device must belong to the same project.'
        USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_action_ds
    FROM public.datastreams
    WHERE id = NEW.action_datastream_id;

    IF v_action_ds.id IS NULL OR v_action_ds.device_id <> NEW.action_device_id OR v_action_ds.direction <> 'command' OR NOT v_action_ds.enabled THEN
      RAISE EXCEPTION 'Action target must be an enabled command datastream on the target device.'
        USING ERRCODE = '42501';
    END IF;
  ELSE
    NEW.action_device_id := NULL;
    NEW.action_datastream_id := NULL;
    NEW.action_value := NULL;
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
  BEFORE INSERT OR UPDATE OF project_id, device_id, action_type, action_device_id, action_datastream_id, action_value
  ON public.automation_rules
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_automation_rule_guard();

-- ============================================================================
-- 2. Automation Executions History Table (System/Trigger Populated Only)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.automation_executions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  rule_id uuid REFERENCES public.automation_rules(id) ON DELETE SET NULL,
  device_id uuid REFERENCES public.devices(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (
    status IN (
      'triggered',
      'action_queued',
      'action_dispatched',
      'suppressed_cooldown',
      'suppressed_hysteresis',
      'failed'
    )
  ),
  trigger_value double precision,
  command_id uuid REFERENCES public.commands(id) ON DELETE SET NULL,
  message text NOT NULL DEFAULT '' CHECK (char_length(message) <= 280),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_automation_executions_project_created
  ON public.automation_executions (project_id, created_at DESC, id DESC);

REVOKE ALL ON TABLE public.automation_executions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.automation_executions TO authenticated;
GRANT ALL ON TABLE public.automation_executions TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.automation_executions_id_seq TO service_role;

ALTER TABLE public.automation_executions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Project members can view automation executions" ON public.automation_executions;
CREATE POLICY "Project members can view automation executions"
  ON public.automation_executions
  FOR SELECT
  TO authenticated
  USING (public.is_project_member(project_id));

-- ============================================================================
-- 3. Updated Telemetry Rule Evaluator (Cooldown + Hysteresis + Optional Command)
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
  v_reset boolean;
  v_dev_name text;
  v_title text;
  v_msg text;
  v_evt_sev text;
  v_cmd_id uuid;
  v_action_dev public.devices%ROWTYPE;
  v_action_ds public.datastreams%ROWTYPE;
  v_exec_status text;
  v_exec_msg text;
BEGIN
  SELECT name INTO v_dev_name FROM public.devices WHERE id = NEW.device_id;

  FOR v_rule IN
    SELECT *
    FROM public.automation_rules
    WHERE device_id = NEW.device_id
      AND rule_type = 'telemetry_threshold'
      AND is_enabled = true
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

    v_reset := CASE v_rule.operator
      WHEN 'gt' THEN v_val <= (v_rule.threshold_value - v_rule.hysteresis)
      WHEN 'gte' THEN v_val < (v_rule.threshold_value - v_rule.hysteresis)
      WHEN 'lt' THEN v_val >= (v_rule.threshold_value + v_rule.hysteresis)
      WHEN 'lte' THEN v_val > (v_rule.threshold_value + v_rule.hysteresis)
      WHEN 'eq' THEN v_val <> v_rule.threshold_value
      ELSE true
    END;

    IF v_rule.is_active_condition AND v_reset THEN
      UPDATE public.automation_rules
      SET is_active_condition = false
      WHERE id = v_rule.id;
      CONTINUE;
    END IF;

    IF NOT v_matched THEN
      CONTINUE;
    END IF;

    IF v_rule.hysteresis > 0 AND v_rule.is_active_condition THEN
      CONTINUE;
    END IF;

    IF v_rule.last_triggered_at IS NOT NULL
       AND (NEW.received_at - v_rule.last_triggered_at) < make_interval(secs => v_rule.cooldown_seconds) THEN
      CONTINUE;
    END IF;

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
        'measured', v_val,
        'hysteresis', v_rule.hysteresis
      )
    );

    v_cmd_id := NULL;
    v_exec_status := 'triggered';
    v_exec_msg := v_msg;

    IF v_rule.action_type = 'device_command' AND v_rule.action_device_id IS NOT NULL AND v_rule.action_datastream_id IS NOT NULL THEN
      SELECT * INTO v_action_dev FROM public.devices WHERE id = v_rule.action_device_id;
      SELECT * INTO v_action_ds FROM public.datastreams WHERE id = v_rule.action_datastream_id;

      IF v_action_dev.id IS NULL OR v_action_dev.is_archived OR v_action_dev.provisioning_status <> 'provisioned' THEN
        v_exec_status := 'failed';
        v_exec_msg := 'Target device is not provisioned or is archived.';
      ELSIF v_action_ds.id IS NULL OR NOT v_action_ds.enabled OR v_action_ds.direction <> 'command' THEN
        v_exec_status := 'failed';
        v_exec_msg := 'Target command datastream is disabled.';
      ELSE
        INSERT INTO public.commands (
          project_id,
          device_id,
          datastream_id,
          channel_key,
          requested_value,
          status,
          ttl_seconds,
          expires_at,
          idempotency_key,
          created_by
        )
        VALUES (
          v_rule.project_id,
          v_action_dev.id,
          v_action_ds.id,
          v_action_ds.channel_key,
          v_rule.action_value,
          'queued',
          30,
          now() + interval '30 seconds',
          LEFT('auto:' || v_rule.id::text || ':' || NEW.id::text, 64),
          v_rule.created_by
        )
        ON CONFLICT (device_id, idempotency_key) WHERE idempotency_key IS NOT NULL
        DO NOTHING
        RETURNING id INTO v_cmd_id;

        IF v_cmd_id IS NOT NULL THEN
          v_exec_status := 'action_queued';
          v_exec_msg := LEFT(format('Queued %s=%s on %s', v_action_ds.channel_key, v_rule.action_value::text, v_action_dev.name), 280);
        END IF;
      END IF;
    END IF;

    INSERT INTO public.automation_executions (project_id, rule_id, device_id, status, trigger_value, command_id, message)
    VALUES (v_rule.project_id, v_rule.id, NEW.device_id, v_exec_status, v_val, v_cmd_id, v_exec_msg);

    UPDATE public.automation_rules
    SET last_triggered_at = NEW.received_at,
        is_active_condition = (v_rule.hysteresis > 0)
    WHERE id = v_rule.id;
  END LOOP;

  RETURN NEW;
END;
$$;

-- ============================================================================
-- 4. Schedule Timezone & Honest Execution Mode Tracking
-- ============================================================================

ALTER TABLE public.device_schedules
  ADD COLUMN IF NOT EXISTS timezone text NOT NULL DEFAULT 'UTC' CHECK (char_length(btrim(timezone)) BETWEEN 1 AND 64),
  ADD COLUMN IF NOT EXISTS last_execution_mode text CHECK (last_execution_mode IS NULL OR last_execution_mode IN ('manual', 'cron_dispatch'));

-- ============================================================================
-- 5. Per-User Notification Preferences (Self-Owned RLS Only)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.notification_preferences (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  in_app_enabled boolean NOT NULL DEFAULT true,
  browser_push_opt_in boolean NOT NULL DEFAULT false,
  min_severity text NOT NULL DEFAULT 'warn' CHECK (min_severity IN ('info', 'warn', 'critical')),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_notification_preferences_updated_at ON public.notification_preferences;
CREATE TRIGGER trg_notification_preferences_updated_at
  BEFORE UPDATE ON public.notification_preferences
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

REVOKE ALL ON TABLE public.notification_preferences FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.notification_preferences TO authenticated, service_role;

ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own notification preferences" ON public.notification_preferences;
CREATE POLICY "Users can view own notification preferences"
  ON public.notification_preferences
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Users can insert own notification preferences" ON public.notification_preferences;
CREATE POLICY "Users can insert own notification preferences"
  ON public.notification_preferences
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Users can update own notification preferences" ON public.notification_preferences;
CREATE POLICY "Users can update own notification preferences"
  ON public.notification_preferences
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());
