-- FLUX Phase 03 Non-Destructive RLS, Command & ACK Lifecycle Verification
-- Runs inside BEGIN ... ROLLBACK so zero test data persists in production.

BEGIN;

DO $$
DECLARE
  v_user_a uuid := '11111111-1111-4111-8111-111111111111';
  v_user_b uuid := '22222222-2222-4222-8222-222222222222';
  v_proj_a uuid;
  v_dev_a uuid;
  v_ds_led uuid;
  v_ds_temp uuid;
  v_cmd_res jsonb;
  v_cmd_id uuid;
  v_ack_res jsonb;
  v_count int;
  v_dash_id uuid;
BEGIN
  INSERT INTO auth.users (id, email, aud, role)
  VALUES
    (v_user_a, 'p3-rls-a@example.test', 'authenticated', 'authenticated'),
    (v_user_b, 'p3-rls-b@example.test', 'authenticated', 'authenticated')
  ON CONFLICT (id) DO NOTHING;

  -- Test 1: Anonymous access denied on commands and dashboards
  EXECUTE 'SET LOCAL ROLE anon';
  BEGIN
    PERFORM count(*) FROM public.commands;
    RAISE EXCEPTION 'Expected anon SELECT on commands to fail';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM count(*) FROM public.dashboards;
    RAISE EXCEPTION 'Expected anon SELECT on dashboards to fail';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Test 2: User A creates project, provisioned online device, LED command & temp channels
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_a::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);

  INSERT INTO public.projects (owner_id, name, description)
  VALUES (v_user_a, 'Phase 03 RLS Project', 'Control test')
  RETURNING id INTO v_proj_a;

  INSERT INTO public.devices (project_id, name, hardware_type, mqtt_username, created_by)
  VALUES (v_proj_a, 'ESP32 LED Rig', 'esp32', 'flux_p3_rls_dev_a', v_user_a)
  RETURNING id INTO v_dev_a;

  INSERT INTO public.datastreams (device_id, channel_key, name, data_type, direction, default_value)
  VALUES (v_dev_a, 'led', 'Onboard LED', 'boolean', 'command', 'false'::jsonb)
  RETURNING id INTO v_ds_led;

  INSERT INTO public.datastreams (device_id, channel_key, name, data_type, direction, unit, min_value, max_value)
  VALUES (v_dev_a, 'temperature', 'Temp', 'float', 'telemetry', 'C', -40, 85)
  RETURNING id INTO v_ds_temp;

  -- Direct browser INSERT on commands must fail
  BEGIN
    INSERT INTO public.commands (project_id, device_id, datastream_id, requested_by, channel_key, requested_value, expires_at)
    VALUES (v_proj_a, v_dev_a, v_ds_led, v_user_a, 'led', 'true'::jsonb, now() + interval '30 seconds');
    RAISE EXCEPTION 'Expected direct browser INSERT on commands to fail';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Pending/offline device must reject create_device_command
  v_cmd_res := public.create_device_command(v_dev_a, 'led', 'true'::jsonb, 30, 'idem-pending');
  IF (v_cmd_res ->> 'ok')::boolean IS DISTINCT FROM false OR (v_cmd_res ->> 'status')::int <> 403 THEN
    RAISE EXCEPTION 'Expected 403 for pending device command, got %', v_cmd_res;
  END IF;

  -- Mark provisioned + online via service_role
  EXECUTE 'SET LOCAL ROLE service_role';
  UPDATE public.devices
  SET provisioning_status = 'provisioned',
      last_status = 'online',
      last_seen_at = now()
  WHERE id = v_dev_a;

  -- User B cannot create command or dashboard in User A's project
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_b::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_b::text, true);

  v_cmd_res := public.create_device_command(v_dev_a, 'led', 'true'::jsonb, 30, 'idem-b');
  IF (v_cmd_res ->> 'status')::int <> 404 THEN
    RAISE EXCEPTION 'Expected User B command creation to return 404, got %', v_cmd_res;
  END IF;

  BEGIN
    INSERT INTO public.dashboards (project_id, name, description, created_by)
    VALUES (v_proj_a, 'Hijacked Dash', 'Nope', v_user_b);
    RAISE EXCEPTION 'Expected User B dashboard creation to fail RLS';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- User A creates valid dashboard + valid command + dispatch + ACK + duplicate ACK check
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_a::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);

  INSERT INTO public.dashboards (project_id, name, description, created_by)
  VALUES (v_proj_a, 'Lab Monitor', 'Primary control panel', v_user_a)
  RETURNING id INTO v_dash_id;

  -- Reject sending command to telemetry-only channel
  v_cmd_res := public.create_device_command(v_dev_a, 'temperature', '25'::jsonb, 30, 'idem-tel');
  IF (v_cmd_res ->> 'status')::int <> 400 THEN
    RAISE EXCEPTION 'Expected 400 for telemetry channel command, got %', v_cmd_res;
  END IF;

  -- Create valid LED command
  v_cmd_res := public.create_device_command(v_dev_a, 'led', 'true'::jsonb, 30, 'idem-led-1');
  IF (v_cmd_res ->> 'ok')::boolean IS NOT TRUE THEN
    RAISE EXCEPTION 'Expected command creation ok=true, got %', v_cmd_res;
  END IF;
  v_cmd_id := ((v_cmd_res -> 'command') ->> 'id')::uuid;

  PERFORM public.mark_device_command_dispatch(v_cmd_id, true, NULL);

  -- Service-role ingests executed ACK + verifies reported device_state & duplicate ACK idempotency
  EXECUTE 'SET LOCAL ROLE service_role';
  v_ack_res := public.ingest_command_ack(v_dev_a, v_cmd_id, 'executed', 'true'::jsonb, 'LED ON', NULL, now(), 120);
  IF (v_ack_res ->> 'ok')::boolean IS NOT TRUE OR (v_ack_res ->> 'command_status') <> 'acknowledged' THEN
    RAISE EXCEPTION 'Expected ACK ok/acknowledged, got %', v_ack_res;
  END IF;

  -- Duplicate ACK must return duplicate=true
  v_ack_res := public.ingest_command_ack(v_dev_a, v_cmd_id, 'executed', 'true'::jsonb, 'LED ON', NULL, now(), 120);
  IF (v_ack_res ->> 'duplicate')::boolean IS NOT TRUE THEN
    RAISE EXCEPTION 'Expected duplicate ACK detection, got %', v_ack_res;
  END IF;

  -- Verify User B sees 0 rows on commands & dashboards
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_b::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_b::text, true);

  SELECT count(*) INTO v_count FROM public.commands WHERE device_id = v_dev_a;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Expected User B to see 0 commands, got %', v_count;
  END IF;

  SELECT count(*) INTO v_count FROM public.dashboards WHERE id = v_dash_id;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Expected User B to see 0 dashboards, got %', v_count;
  END IF;
END $$;

ROLLBACK;
