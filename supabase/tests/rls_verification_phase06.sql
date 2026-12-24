-- Non-destructive Phase 06 SQL Verification Test (Automation Rules, Alerts & Schedules)
BEGIN;

DO $$
DECLARE
  v_user_a uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
  v_user_b uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2';
  v_proj_a uuid;
  v_proj_b uuid;
  v_dev_a uuid;
  v_dev_b uuid;
  v_ds_cmd_a uuid;
  v_rule_id uuid;
  v_alert_count int;
  v_b_alerts int;
  v_caught boolean := false;
BEGIN
  INSERT INTO auth.users (id, email)
  VALUES (v_user_a, 'p6_rls_a@example.test'), (v_user_b, 'p6_rls_b@example.test')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.projects (owner_id, name, description)
  VALUES (v_user_a, 'P6 RLS A', 'Phase 06 RLS test A')
  RETURNING id INTO v_proj_a;

  INSERT INTO public.projects (owner_id, name, description)
  VALUES (v_user_b, 'P6 RLS B', 'Phase 06 RLS test B')
  RETURNING id INTO v_proj_b;

  INSERT INTO public.devices (project_id, name, hardware_type, mqtt_username, created_by)
  VALUES (v_proj_a, 'P6 Dev A', 'virtual_simulator', 'flux_p6_a', v_user_a)
  RETURNING id INTO v_dev_a;

  INSERT INTO public.devices (project_id, name, hardware_type, mqtt_username, created_by)
  VALUES (v_proj_b, 'P6 Dev B', 'virtual_simulator', 'flux_p6_b', v_user_b)
  RETURNING id INTO v_dev_b;

  INSERT INTO public.datastreams (device_id, channel_key, name, data_type, direction)
  VALUES (v_dev_a, 'led', 'LED', 'boolean', 'command')
  RETURNING id INTO v_ds_cmd_a;

  -- Cross-project rule creation must fail (42501)
  BEGIN
    INSERT INTO public.automation_rules (project_id, device_id, name, rule_type, severity, created_by)
    VALUES (v_proj_a, v_dev_b, 'Cross Tenant Rule', 'device_offline', 'warn', v_user_a);
  EXCEPTION WHEN insufficient_privilege THEN
    v_caught := true;
  END;
  IF NOT v_caught THEN
    RAISE EXCEPTION 'Expected cross-project automation rule guard failure!';
  END IF;

  -- Valid telemetry threshold rule + trigger evaluation
  INSERT INTO public.automation_rules (
    project_id, device_id, name, rule_type, channel_key, operator, threshold_value, severity, cooldown_seconds, created_by
  )
  VALUES (v_proj_a, v_dev_a, 'High Temp', 'telemetry_threshold', 'temperature', 'gt', 30.0, 'warn', 60, v_user_a)
  RETURNING id INTO v_rule_id;

  INSERT INTO public.telemetry (device_id, message_id, recorded_at, values)
  VALUES (v_dev_a, 'p6-sql-test-1', now(), '{"temperature": 35.5}'::jsonb);

  SELECT COUNT(*) INTO v_alert_count
  FROM public.alert_events
  WHERE project_id = v_proj_a AND rule_id = v_rule_id AND metric_value = 35.5;

  IF v_alert_count <> 1 THEN
    RAISE EXCEPTION 'Expected 1 triggered alert event, got %', v_alert_count;
  END IF;

  -- User B must see 0 alerts under RLS
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_b, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  SELECT COUNT(*) INTO v_b_alerts
  FROM public.alert_events
  WHERE project_id = v_proj_a;

  IF v_b_alerts <> 0 THEN
    RAISE EXCEPTION 'Cross-tenant alert leak detected for User B!';
  END IF;

  RESET ROLE;

  -- Valid schedule creation (with safety_acknowledged = true)
  INSERT INTO public.device_schedules (
    project_id, device_id, datastream_id, name, channel_key, target_value, interval_minutes, safety_acknowledged, created_by
  )
  VALUES (v_proj_a, v_dev_a, v_ds_cmd_a, 'Periodic LED', 'led', 'true'::jsonb, 15, true, v_user_a);
END $$;

ROLLBACK;
