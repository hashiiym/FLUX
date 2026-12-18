-- FLUX Phase 01 RLS & Isolation Verification Script
-- Run inside a rolled-back transaction against a Supabase PostgreSQL instance after applying 20261218000001_phase01_core.sql.
-- Tests:
--   1. Profile auto-creation for two independent users
--   2. Atomic project + owner membership creation
--   3. Cross-user read/update/delete denial
--   4. Anonymous access denial
--   5. Direct role escalation & owner_id reassignment denial
--   6. Owner-only archive and deletion

BEGIN;

DO $$
DECLARE
  v_user_a uuid := '11111111-1111-4111-8111-111111111111';
  v_user_b uuid := '22222222-2222-4222-8222-222222222222';
  v_proj_a uuid;
  v_count int;
  v_role text;
BEGIN
  -- Seed two test users in auth.users (service context)
  INSERT INTO auth.users (id, email, aud, role)
  VALUES
    (v_user_a, 'rls-test-a@example.test', 'authenticated', 'authenticated'),
    (v_user_b, 'rls-test-b@example.test', 'authenticated', 'authenticated')
  ON CONFLICT (id) DO NOTHING;

  -- Verify profiles auto-created
  SELECT count(*) INTO v_count FROM public.profiles WHERE id IN (v_user_a, v_user_b);
  IF v_count <> 2 THEN
    RAISE EXCEPTION 'Expected 2 auto-created profiles, got %', v_count;
  END IF;

  -- Test 1: Anonymous access must be denied
  EXECUTE 'SET LOCAL ROLE anon';
  BEGIN
    PERFORM count(*) FROM public.projects;
    RAISE EXCEPTION 'Expected anon SELECT on projects to fail';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    PERFORM count(*) FROM public.profiles;
    RAISE EXCEPTION 'Expected anon SELECT on profiles to fail';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  -- Test 2: User A creates a project -> atomic owner membership created
  EXECUTE 'SET LOCAL ROLE authenticated';
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_a::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);

  INSERT INTO public.projects (owner_id, name, description)
  VALUES (v_user_a, 'Alpha Sensor Rig', 'Isolated test project')
  RETURNING id INTO v_proj_a;

  SELECT role INTO v_role
  FROM public.project_members
  WHERE project_id = v_proj_a AND user_id = v_user_a;

  IF v_role IS DISTINCT FROM 'owner' THEN
    RAISE EXCEPTION 'Expected atomic owner membership, got %', v_role;
  END IF;

  -- Test 3: User A cannot spoof owner_id on insert
  BEGIN
    INSERT INTO public.projects (owner_id, name) VALUES (v_user_b, 'Spoofed Project');
    RAISE EXCEPTION 'Expected spoofed owner_id insert to fail RLS';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  -- Test 4: User A cannot reassign owner_id on update
  BEGIN
    UPDATE public.projects SET owner_id = v_user_b WHERE id = v_proj_a;
    RAISE EXCEPTION 'Expected owner_id reassignment to fail';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  -- Test 5: User B cannot read, update, archive, or delete User A's project
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_b::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_b::text, true);

  SELECT count(*) INTO v_count FROM public.projects WHERE id = v_proj_a;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Cross-user project leak: User B saw % rows', v_count;
  END IF;

  UPDATE public.projects SET name = 'Hijacked' WHERE id = v_proj_a;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Cross-user update succeeded unexpectedly';
  END IF;

  DELETE FROM public.projects WHERE id = v_proj_a;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'Cross-user delete succeeded unexpectedly';
  END IF;

  -- Test 6: User B cannot escalate role by inserting into project_members
  BEGIN
    INSERT INTO public.project_members (project_id, user_id, role)
    VALUES (v_proj_a, v_user_b, 'owner');
    RAISE EXCEPTION 'Expected direct project_members insert to be denied';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  -- Test 7: User A can archive and delete own project
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_a::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);

  UPDATE public.projects SET status = 'archived' WHERE id = v_proj_a;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Owner archive failed';
  END IF;

  DELETE FROM public.projects WHERE id = v_proj_a;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Owner delete failed';
  END IF;
END $$;

ROLLBACK;
