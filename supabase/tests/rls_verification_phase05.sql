-- FLUX Phase 05 Non-Destructive RLS, Automatic Event Stream & Log Ingestion Verification
-- Runs inside BEGIN ... ROLLBACK so zero test data persists.

BEGIN;

DO $$
DECLARE
  v_user_a uuid := '11111111-1111-4111-8111-111111111111';
  v_user_b uuid := '22222222-2222-4222-8222-222222222222';
  v_proj_a uuid;
  v_dev_a uuid;
  v_count int;
  v_res jsonb;
BEGIN
  INSERT INTO auth.users (id, email, aud, role)
  VALUES
    (v_user_a, 'p5-rls-a@example.test', 'authenticated', 'authenticated'),
    (v_user_b, 'p5-rls-b@example.test', 'authenticated', 'authenticated')
  ON CONFLICT (id) DO NOTHING;

  -- Test 1: Anonymous SELECT on events must fail
  EXECUTE 'SET LOCAL ROLE anon';
  BEGIN
    PERFORM count(*) FROM public.events;
    RAISE EXCEPTION 'Expected anon SELECT on events to fail';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Test 2: Setup User A project & provisioned device + direct write denial
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_a::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);

  INSERT INTO public.projects (owner_id, name) VALUES (v_user_a, 'P5 Proj A') RETURNING id INTO v_proj_a;
  INSERT INTO public.devices (project_id, name, hardware_type, mqtt_username, created_by)
  VALUES (v_proj_a, 'Sim A', 'virtual_simulator', 'flux_p5_sim_a', v_user_a) RETURNING id INTO v_dev_a;
  INSERT INTO public.datastreams (device_id, channel_key, name, data_type, direction)
  VALUES (v_dev_a, 'temperature', 'Temp', 'float', 'telemetry');

  BEGIN
    INSERT INTO public.events (project_id, device_id, event_type, summary)
    VALUES (v_proj_a, v_dev_a, 'log', 'forged browser log');
    RAISE EXCEPTION 'Expected browser INSERT on events to fail';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Trigger status + telemetry + log events via service_role
  EXECUTE 'SET LOCAL ROLE service_role';
  UPDATE public.devices SET provisioning_status = 'provisioned', last_status = 'online', last_seen_at = now()
  WHERE id = v_dev_a;

  PERFORM public.ingest_telemetry_batch(v_dev_a, 'p5-msg-1', 1, now(), '{"temperature": 25.1}'::jsonb, 120);
  v_res := public.ingest_device_log(v_dev_a, 'info', 'Simulator boot OK', now(), 80);
  IF (v_res ->> 'ok')::boolean IS NOT TRUE THEN
    RAISE EXCEPTION 'Expected ingest_device_log ok=true, got %', v_res;
  END IF;

  -- User A reads >= 3 events (status, telemetry, log); User B reads 0
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_a::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);

  SELECT count(*) INTO v_count FROM public.events WHERE project_id = v_proj_a;
  IF v_count < 3 THEN
    RAISE EXCEPTION 'Expected >= 3 events for User A, got %', v_count;
  END IF;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_b::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_b::text, true);

  SELECT count(*) INTO v_count FROM public.events WHERE project_id = v_proj_a;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Expected User B to see 0 events, got %', v_count;
  END IF;
END $$;

ROLLBACK;
