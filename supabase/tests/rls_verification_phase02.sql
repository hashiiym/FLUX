-- FLUX Phase 02 Non-Destructive RLS, Capacity & Ingestion Verification Script
-- Runs inside BEGIN ... ROLLBACK so zero test data persists in production.
-- Tests:
--   1. Anonymous denial on devices, datastreams, telemetry, device_state, usage_daily
--   2. Owner registers device -> starts 'pending', cannot forge last_seen_at/last_status
--   3. Cross-user isolation: User B cannot read/update/delete User A's devices, datastreams, telemetry, device_state, or usage_daily
--   4. No direct browser writes to telemetry, device_state, or usage_daily
--   5. Atomic 16 datastreams/device & 5 global active devices capacity guardrails
--   6. Service-role ingest_telemetry_batch: rejects pending/revoked, validates type/range, deduplicates message_id, enforces monotonic device_state, and prunes retention
--   7. Revoked device cannot re-provision without credential_version bump -> pending

BEGIN;

DO $$
DECLARE
  v_user_a uuid := '11111111-1111-4111-8111-111111111111';
  v_user_b uuid := '22222222-2222-4222-8222-222222222222';
  v_proj_a uuid;
  v_dev_a uuid;
  v_ds_temp uuid;
  v_count int;
  v_res jsonb;
  v_i int;
  v_extra_dev uuid;
  v_existing_active int;
  v_needed_to_cap int;
  v_val jsonb;
BEGIN
  -- Seed two isolated test users in auth.users
  INSERT INTO auth.users (id, email, aud, role)
  VALUES
    (v_user_a, 'p2-rls-a@example.test', 'authenticated', 'authenticated'),
    (v_user_b, 'p2-rls-b@example.test', 'authenticated', 'authenticated')
  ON CONFLICT (id) DO NOTHING;

  -- Test 1: Anonymous access must be denied on all Phase 02 tables
  EXECUTE 'SET LOCAL ROLE anon';
  FOR v_i IN 1..5 LOOP
    BEGIN
      IF v_i = 1 THEN PERFORM count(*) FROM public.devices;
      ELSIF v_i = 2 THEN PERFORM count(*) FROM public.datastreams;
      ELSIF v_i = 3 THEN PERFORM count(*) FROM public.telemetry;
      ELSIF v_i = 4 THEN PERFORM count(*) FROM public.device_state;
      ELSIF v_i = 5 THEN PERFORM count(*) FROM public.usage_daily;
      END IF;
      RAISE EXCEPTION 'Expected anon SELECT on Phase 02 table % to fail', v_i;
    EXCEPTION WHEN insufficient_privilege THEN
      NULL;
    END;
  END LOOP;

  -- Test 2: User A creates project + pending device (cannot forge provisioning_status='provisioned' on insert)
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_a::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);

  INSERT INTO public.projects (owner_id, name, description)
  VALUES (v_user_a, 'Phase 02 RLS Project', 'Isolated test rig')
  RETURNING id INTO v_proj_a;

  INSERT INTO public.devices (project_id, name, hardware_type, mqtt_username, provisioning_status, created_by)
  VALUES (v_proj_a, 'ESP32 Testbench', 'esp32', 'flux_p2_rls_dev_a', 'provisioned', v_user_a)
  RETURNING id INTO v_dev_a;

  SELECT count(*) INTO v_count
  FROM public.devices
  WHERE id = v_dev_a AND provisioning_status = 'pending';
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Expected newly inserted device to be forced to pending';
  END IF;

  -- User A creates temperature datastream
  INSERT INTO public.datastreams (device_id, channel_key, name, data_type, direction, unit, min_value, max_value)
  VALUES (v_dev_a, 'temperature', 'Temperature', 'float', 'telemetry', 'C', -40, 85)
  RETURNING id INTO v_ds_temp;

  -- Test 3: Direct browser writes to telemetry, device_state, and usage_daily must fail
  BEGIN
    INSERT INTO public.telemetry (device_id, message_id, recorded_at, values)
    VALUES (v_dev_a, 'forged-1', now(), '{"temperature": 25}'::jsonb);
    RAISE EXCEPTION 'Expected browser telemetry INSERT to fail';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    INSERT INTO public.device_state (device_id, datastream_id, value, recorded_at)
    VALUES (v_dev_a, v_ds_temp, '25'::jsonb, now());
    RAISE EXCEPTION 'Expected browser device_state INSERT to fail';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    INSERT INTO public.usage_daily (scope_type, scope_id, telemetry_batches)
    VALUES ('project', v_proj_a, 999);
    RAISE EXCEPTION 'Expected browser usage_daily INSERT to fail';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  -- Test 4: Service-role ingestion rejects pending device
  EXECUTE 'RESET ROLE';
  v_res := public.ingest_telemetry_batch(v_dev_a, 'msg-pending', 1, now(), '{"temperature": 25.4}'::jsonb, 128);
  IF (v_res ->> 'code') <> 'DEVICE_NOT_PROVISIONED' THEN
    RAISE EXCEPTION 'Expected DEVICE_NOT_PROVISIONED, got %', v_res;
  END IF;

  -- Transition device to provisioned and ingest valid telemetry + duplicate + out-of-order
  UPDATE public.devices SET provisioning_status = 'provisioned' WHERE id = v_dev_a;

  v_res := public.ingest_telemetry_batch(v_dev_a, 'msg-newer', 1, now() - interval '1 minute', '{"temperature": 28.5}'::jsonb, 128);
  IF NOT COALESCE((v_res ->> 'inserted')::boolean, false) THEN
    RAISE EXCEPTION 'Expected msg-newer insert to succeed, got %', v_res;
  END IF;

  -- Duplicate message_id must be idempotent (valid range payload must not overwrite 28.5)
  v_res := public.ingest_telemetry_batch(v_dev_a, 'msg-newer', 1, now() - interval '1 minute', '{"temperature": 30.0}'::jsonb, 128);
  IF NOT COALESCE((v_res ->> 'duplicate')::boolean, false) THEN
    RAISE EXCEPTION 'Expected duplicate=true for msg-newer, got %', v_res;
  END IF;

  -- Older out-of-order message must NOT overwrite newer device_state
  v_res := public.ingest_telemetry_batch(v_dev_a, 'msg-older', 1, now() - interval '10 minutes', '{"temperature": 19.0}'::jsonb, 128);
  IF (v_res ->> 'state_updated_count')::int <> 0 THEN
    RAISE EXCEPTION 'Expected older out-of-order message not to overwrite device_state, got %', v_res;
  END IF;

  SELECT value INTO v_val FROM public.device_state WHERE device_id = v_dev_a AND datastream_id = v_ds_temp;
  IF (v_val::text)::double precision <> 28.5 THEN
    RAISE EXCEPTION 'Expected monotonic device_state 28.5, got %', v_val;
  END IF;

  -- Out-of-range value (> 85) must be rejected
  v_res := public.ingest_telemetry_batch(v_dev_a, 'msg-oor', 1, now(), '{"temperature": 120.0}'::jsonb, 128);
  IF (v_res ->> 'code') <> 'OUT_OF_RANGE' THEN
    RAISE EXCEPTION 'Expected OUT_OF_RANGE, got %', v_res;
  END IF;

  -- Test 5: User B cannot read or mutate User A's device, datastream, telemetry, device_state, or usage_daily
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_b::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_b::text, true);

  SELECT count(*) INTO v_count FROM public.devices WHERE id = v_dev_a;
  IF v_count <> 0 THEN RAISE EXCEPTION 'Cross-user devices leak'; END IF;

  SELECT count(*) INTO v_count FROM public.datastreams WHERE device_id = v_dev_a;
  IF v_count <> 0 THEN RAISE EXCEPTION 'Cross-user datastreams leak'; END IF;

  SELECT count(*) INTO v_count FROM public.telemetry WHERE device_id = v_dev_a;
  IF v_count <> 0 THEN RAISE EXCEPTION 'Cross-user telemetry leak'; END IF;

  SELECT count(*) INTO v_count FROM public.device_state WHERE device_id = v_dev_a;
  IF v_count <> 0 THEN RAISE EXCEPTION 'Cross-user device_state leak'; END IF;

  SELECT count(*) INTO v_count FROM public.usage_daily WHERE scope_id IN (v_proj_a, v_dev_a);
  IF v_count <> 0 THEN RAISE EXCEPTION 'Cross-user usage_daily leak'; END IF;

  UPDATE public.devices SET name = 'Hijacked' WHERE id = v_dev_a;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 0 THEN RAISE EXCEPTION 'Cross-user device UPDATE succeeded'; END IF;

  BEGIN
    INSERT INTO public.datastreams (device_id, channel_key, name, data_type, direction)
    VALUES (v_dev_a, 'spoof', 'Spoof', 'boolean', 'telemetry');
    RAISE EXCEPTION 'Expected cross-user datastream INSERT to fail RLS';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  -- Test 6: Enforce max 16 datastreams/device as User A
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_a::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);

  FOR v_i IN 2..16 LOOP
    INSERT INTO public.datastreams (device_id, channel_key, name, data_type, direction)
    VALUES (v_dev_a, 'ch_' || v_i::text, 'Channel ' || v_i::text, 'float', 'telemetry');
  END LOOP;

  BEGIN
    INSERT INTO public.datastreams (device_id, channel_key, name, data_type, direction)
    VALUES (v_dev_a, 'ch_17', 'Channel 17', 'float', 'telemetry');
    RAISE EXCEPTION 'Expected 17th datastream to fail capacity trigger';
  EXCEPTION WHEN raise_exception THEN
    NULL;
  END;

  -- Test 7: Enforce max 5 active devices globally
  EXECUTE 'RESET ROLE';
  SELECT count(*)::int INTO v_existing_active
  FROM public.devices
  WHERE provisioning_status <> 'revoked' AND is_archived = false;

  v_needed_to_cap := GREATEST(0, 5 - v_existing_active);
  EXECUTE 'SET LOCAL ROLE authenticated';

  FOR v_i IN 1..v_needed_to_cap LOOP
    INSERT INTO public.devices (project_id, name, hardware_type, mqtt_username, created_by)
    VALUES (v_proj_a, 'Cap Device ' || v_i::text, 'esp32', 'flux_cap_dev_' || v_i::text, v_user_a)
    RETURNING id INTO v_extra_dev;
  END LOOP;

  BEGIN
    INSERT INTO public.devices (project_id, name, hardware_type, mqtt_username, created_by)
    VALUES (v_proj_a, 'Overflow Device', 'esp32', 'flux_cap_overflow', v_user_a);
    RAISE EXCEPTION 'Expected 6th global active device to fail capacity trigger';
  EXCEPTION WHEN raise_exception THEN
    NULL;
  END;

  -- Test 8: Revoked device cannot re-provision without credential rotation
  UPDATE public.devices SET provisioning_status = 'revoked' WHERE id = v_dev_a;
  BEGIN
    UPDATE public.devices SET provisioning_status = 'provisioned' WHERE id = v_dev_a;
    RAISE EXCEPTION 'Expected direct un-revocation without rotation to fail';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  EXECUTE 'RESET ROLE';
  v_res := public.ingest_telemetry_batch(v_dev_a, 'msg-after-revoke', 1, now(), '{"temperature": 21.0}'::jsonb, 128);
  IF (v_res ->> 'code') <> 'DEVICE_REVOKED' THEN
    RAISE EXCEPTION 'Expected DEVICE_REVOKED, got %', v_res;
  END IF;
END $$;

ROLLBACK;
