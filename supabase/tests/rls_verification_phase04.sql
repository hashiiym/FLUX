-- FLUX Phase 04 Non-Destructive RLS, Widget Binding & Capacity Verification
-- Runs inside BEGIN ... ROLLBACK so zero test data persists.

BEGIN;

DO $$
DECLARE
  v_user_a uuid := '11111111-1111-4111-8111-111111111111';
  v_user_b uuid := '22222222-2222-4222-8222-222222222222';
  v_proj_a uuid;
  v_proj_b uuid;
  v_dev_a uuid;
  v_dev_b uuid;
  v_ds_a uuid;
  v_ds_b uuid;
  v_dash_a uuid;
  v_count int;
  v_i int;
BEGIN
  INSERT INTO auth.users (id, email, aud, role)
  VALUES
    (v_user_a, 'p4-rls-a@example.test', 'authenticated', 'authenticated'),
    (v_user_b, 'p4-rls-b@example.test', 'authenticated', 'authenticated')
  ON CONFLICT (id) DO NOTHING;

  -- Test 1: Anonymous SELECT on widgets must fail
  EXECUTE 'SET LOCAL ROLE anon';
  BEGIN
    PERFORM count(*) FROM public.widgets;
    RAISE EXCEPTION 'Expected anon SELECT on widgets to fail';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Setup User B project/device
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_b::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_b::text, true);

  INSERT INTO public.projects (owner_id, name) VALUES (v_user_b, 'P4 Proj B') RETURNING id INTO v_proj_b;
  INSERT INTO public.devices (project_id, name, hardware_type, mqtt_username, created_by)
  VALUES (v_proj_b, 'Dev B', 'esp32', 'flux_p4_b', v_user_b) RETURNING id INTO v_dev_b;
  INSERT INTO public.datastreams (device_id, channel_key, name, data_type, direction)
  VALUES (v_dev_b, 'temperature', 'Temp B', 'float', 'telemetry') RETURNING id INTO v_ds_b;

  -- Setup User A project/device/dashboard
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_a::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);

  INSERT INTO public.projects (owner_id, name) VALUES (v_user_a, 'P4 Proj A') RETURNING id INTO v_proj_a;
  INSERT INTO public.devices (project_id, name, hardware_type, mqtt_username, created_by)
  VALUES (v_proj_a, 'Dev A', 'esp32', 'flux_p4_a', v_user_a) RETURNING id INTO v_dev_a;
  INSERT INTO public.datastreams (device_id, channel_key, name, data_type, direction)
  VALUES (v_dev_a, 'temperature', 'Temp A', 'float', 'telemetry') RETURNING id INTO v_ds_a;
  INSERT INTO public.dashboards (project_id, name, created_by)
  VALUES (v_proj_a, 'P4 Dash A', v_user_a) RETURNING id INTO v_dash_a;

  -- Test 2: Cross-project widget device binding denied
  BEGIN
    INSERT INTO public.widgets (dashboard_id, widget_type, title, bindings)
    VALUES (
      v_dash_a,
      'value',
      'Cross-Project Leak',
      jsonb_build_object('device_id', v_dev_b::text, 'datastream_id', v_ds_b::text)
    );
    RAISE EXCEPTION 'Expected cross-project widget device binding to fail';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Test 3: Cross-device datastream binding denied even within User A
  BEGIN
    INSERT INTO public.widgets (dashboard_id, widget_type, title, bindings)
    VALUES (
      v_dash_a,
      'value',
      'Mismatched Datastream',
      jsonb_build_object('device_id', v_dev_a::text, 'datastream_id', v_ds_b::text)
    );
    RAISE EXCEPTION 'Expected cross-device datastream binding to fail';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Test 4: Valid widgets & 20-widget dashboard cap
  FOR v_i IN 1..20 LOOP
    INSERT INTO public.widgets (dashboard_id, widget_type, title, bindings, sort_order)
    VALUES (
      v_dash_a,
      'value',
      format('Widget %s', v_i),
      jsonb_build_object('device_id', v_dev_a::text, 'datastream_id', v_ds_a::text),
      v_i - 1
    );
  END LOOP;

  BEGIN
    INSERT INTO public.widgets (dashboard_id, widget_type, title, bindings, sort_order)
    VALUES (v_dash_a, 'text', 'Widget 21', '{}'::jsonb, 20);
    RAISE EXCEPTION 'Expected 21st widget insert to fail capacity trigger';
  EXCEPTION WHEN raise_exception THEN NULL;
  END;

  -- Test 5: Atomic save_dashboard_widgets replaces layout cleanly
  PERFORM public.save_dashboard_widgets(
    v_dash_a,
    jsonb_build_array(
      jsonb_build_object(
        'widget_type', 'gauge',
        'title', 'Temp Gauge',
        'bindings', jsonb_build_object('device_id', v_dev_a::text, 'datastream_id', v_ds_a::text),
        'layout', jsonb_build_object('w', 2, 'h', 1)
      )
    )
  );
  SELECT count(*) INTO v_count FROM public.widgets WHERE dashboard_id = v_dash_a;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Expected 1 widget after atomic save, got %', v_count;
  END IF;

  -- Test 6: User B cannot read or overwrite User A widgets
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_b::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_b::text, true);

  SELECT count(*) INTO v_count FROM public.widgets WHERE dashboard_id = v_dash_a;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Expected User B to see 0 widgets, got %', v_count;
  END IF;

  BEGIN
    PERFORM public.save_dashboard_widgets(v_dash_a, '[]'::jsonb);
    RAISE EXCEPTION 'Expected User B save_dashboard_widgets to fail';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;

ROLLBACK;
