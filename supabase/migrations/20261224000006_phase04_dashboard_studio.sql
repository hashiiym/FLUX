-- FLUX Phase 04: Dashboard Studio Widgets, Cross-Project Binding Protection & Bounded Explorer Support
-- Target: PostgreSQL 15+ (Supabase Free Tier compatible)

-- ============================================================================
-- 1. Widgets Table
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.widgets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dashboard_id uuid NOT NULL REFERENCES public.dashboards(id) ON DELETE CASCADE,
  widget_type text NOT NULL CHECK (
    widget_type IN (
      'value',
      'gauge',
      'line_chart',
      'switch',
      'button',
      'slider',
      'status',
      'text',
      'terminal'
    )
  ),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 80),
  bindings jsonb NOT NULL DEFAULT '{}'::jsonb,
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  layout jsonb NOT NULL DEFAULT '{"w":1,"h":1}'::jsonb,
  sort_order integer NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_widgets_dashboard_order
  ON public.widgets (dashboard_id, sort_order ASC, created_at ASC);

DROP TRIGGER IF EXISTS trg_widgets_updated_at ON public.widgets;
CREATE TRIGGER trg_widgets_updated_at
  BEFORE UPDATE ON public.widgets
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 2. Capacity (20/dashboard) & Cross-Project Binding Enforcement Trigger
-- ============================================================================

CREATE OR REPLACE FUNCTION public.enforce_widget_limit_and_binding()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_dash_project_id uuid;
  v_dev_project_id uuid;
  v_ds_device_id uuid;
  v_raw_dev text;
  v_raw_ds text;
  v_dev_id uuid;
  v_ds_id uuid;
  v_count int;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.dashboard_id IS DISTINCT FROM OLD.dashboard_id THEN
    RAISE EXCEPTION 'Widget dashboard_id cannot be reassigned' USING ERRCODE = '42501';
  END IF;

  SELECT project_id INTO v_dash_project_id
  FROM public.dashboards
  WHERE id = NEW.dashboard_id;

  IF v_dash_project_id IS NULL THEN
    RAISE EXCEPTION 'Target dashboard does not exist' USING ERRCODE = 'P0002';
  END IF;

  IF TG_OP = 'INSERT' THEN
    PERFORM pg_advisory_xact_lock(hashtext('widgets_' || NEW.dashboard_id::text));
    SELECT count(*) INTO v_count FROM public.widgets WHERE dashboard_id = NEW.dashboard_id;
    IF v_count >= 20 THEN
      RAISE EXCEPTION 'Beta limit reached: maximum 20 widgets per dashboard' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF NEW.bindings IS NULL OR jsonb_typeof(NEW.bindings) <> 'object' THEN
    RAISE EXCEPTION 'Widget bindings must be a JSON object' USING ERRCODE = '22023';
  END IF;

  v_raw_dev := NULLIF(btrim(COALESCE(NEW.bindings ->> 'device_id', '')), '');
  v_raw_ds := NULLIF(btrim(COALESCE(NEW.bindings ->> 'datastream_id', '')), '');

  IF v_raw_ds IS NOT NULL AND v_raw_dev IS NULL THEN
    RAISE EXCEPTION 'datastream_id binding requires device_id' USING ERRCODE = '22023';
  END IF;

  IF v_raw_dev IS NOT NULL THEN
    BEGIN
      v_dev_id := v_raw_dev::uuid;
    EXCEPTION WHEN invalid_text_representation THEN
      RAISE EXCEPTION 'Invalid device_id UUID in widget bindings' USING ERRCODE = '22P02';
    END;

    SELECT project_id INTO v_dev_project_id
    FROM public.devices
    WHERE id = v_dev_id;

    IF v_dev_project_id IS NULL OR v_dev_project_id IS DISTINCT FROM v_dash_project_id THEN
      RAISE EXCEPTION 'Cross-project widget device binding denied' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF v_raw_ds IS NOT NULL THEN
    BEGIN
      v_ds_id := v_raw_ds::uuid;
    EXCEPTION WHEN invalid_text_representation THEN
      RAISE EXCEPTION 'Invalid datastream_id UUID in widget bindings' USING ERRCODE = '22P02';
    END;

    SELECT device_id INTO v_ds_device_id
    FROM public.datastreams
    WHERE id = v_ds_id;

    IF v_ds_device_id IS NULL OR v_ds_device_id IS DISTINCT FROM v_dev_id THEN
      RAISE EXCEPTION 'Cross-device widget datastream binding denied' USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_widgets_limit_binding ON public.widgets;
CREATE TRIGGER trg_widgets_limit_binding
  BEFORE INSERT OR UPDATE ON public.widgets
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_widget_limit_and_binding();

-- ============================================================================
-- 3. Strict Row Level Security on widgets
-- ============================================================================

REVOKE ALL ON TABLE public.widgets FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.widgets TO authenticated;
GRANT ALL ON TABLE public.widgets TO service_role;

ALTER TABLE public.widgets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Project members can read widgets" ON public.widgets;
CREATE POLICY "Project members can read widgets"
  ON public.widgets
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.dashboards d
      WHERE d.id = dashboard_id AND public.is_project_member(d.project_id)
    )
  );

DROP POLICY IF EXISTS "Project owners can create widgets" ON public.widgets;
CREATE POLICY "Project owners can create widgets"
  ON public.widgets
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.dashboards d
      WHERE d.id = dashboard_id AND public.is_project_owner(d.project_id)
    )
  );

DROP POLICY IF EXISTS "Project owners can update widgets" ON public.widgets;
CREATE POLICY "Project owners can update widgets"
  ON public.widgets
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.dashboards d
      WHERE d.id = dashboard_id AND public.is_project_owner(d.project_id)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.dashboards d
      WHERE d.id = dashboard_id AND public.is_project_owner(d.project_id)
    )
  );

DROP POLICY IF EXISTS "Project owners can delete widgets" ON public.widgets;
CREATE POLICY "Project owners can delete widgets"
  ON public.widgets
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.dashboards d
      WHERE d.id = dashboard_id AND public.is_project_owner(d.project_id)
    )
  );

-- ============================================================================
-- 4. Atomic Dashboard Studio Layout Save RPC
-- ============================================================================

CREATE OR REPLACE FUNCTION public.save_dashboard_widgets(
  p_dashboard_id uuid,
  p_widgets jsonb
)
RETURNS SETOF public.widgets
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_project_id uuid;
  v_proj_status text;
  v_elem jsonb;
  v_idx int := 0;
  v_wid uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT d.project_id, p.status INTO v_project_id, v_proj_status
  FROM public.dashboards d
  JOIN public.projects p ON p.id = d.project_id
  WHERE d.id = p_dashboard_id;

  IF v_project_id IS NULL THEN
    RAISE EXCEPTION 'Dashboard not found' USING ERRCODE = 'P0002';
  END IF;

  IF NOT public.is_project_owner(v_project_id) THEN
    RAISE EXCEPTION 'Only project owners can modify dashboard layouts' USING ERRCODE = '42501';
  END IF;

  IF v_proj_status <> 'active' THEN
    RAISE EXCEPTION 'Archived projects reject layout modifications' USING ERRCODE = '42501';
  END IF;

  IF p_widgets IS NULL OR jsonb_typeof(p_widgets) <> 'array' THEN
    RAISE EXCEPTION 'Widgets payload must be a JSON array' USING ERRCODE = '22023';
  END IF;

  IF jsonb_array_length(p_widgets) > 20 THEN
    RAISE EXCEPTION 'Beta limit reached: maximum 20 widgets per dashboard' USING ERRCODE = 'P0001';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('widgets_' || p_dashboard_id::text));

  DELETE FROM public.widgets WHERE dashboard_id = p_dashboard_id;

  FOR v_elem IN SELECT * FROM jsonb_array_elements(p_widgets) LOOP
    v_wid := COALESCE(NULLIF(btrim(COALESCE(v_elem ->> 'id', '')), '')::uuid, gen_random_uuid());

    INSERT INTO public.widgets (
      id,
      dashboard_id,
      widget_type,
      title,
      bindings,
      config,
      layout,
      sort_order
    )
    VALUES (
      v_wid,
      p_dashboard_id,
      v_elem ->> 'widget_type',
      btrim(COALESCE(v_elem ->> 'title', '')),
      COALESCE(v_elem -> 'bindings', '{}'::jsonb),
      COALESCE(v_elem -> 'config', '{}'::jsonb),
      COALESCE(v_elem -> 'layout', '{"w":1,"h":1}'::jsonb),
      v_idx
    );
    v_idx := v_idx + 1;
  END LOOP;

  UPDATE public.dashboards
  SET updated_at = now()
  WHERE id = p_dashboard_id;

  RETURN QUERY
  SELECT * FROM public.widgets
  WHERE dashboard_id = p_dashboard_id
  ORDER BY sort_order ASC, created_at ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.save_dashboard_widgets(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_dashboard_widgets(uuid, jsonb) TO authenticated, service_role;
