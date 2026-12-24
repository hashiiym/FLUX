-- FLUX Phase 09C & 09D: Expanded Studio Widgets, Multi-Channel Validation & Device Templates

-- ============================================================================
-- 1. Expand public.widgets widget_type constraint
-- ============================================================================

DO $$
DECLARE
  v_con text;
BEGIN
  SELECT conname INTO v_con
  FROM pg_constraint
  WHERE conrelid = 'public.widgets'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%widget_type%';

  IF v_con IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.widgets DROP CONSTRAINT %I', v_con);
  END IF;
END
$$;

ALTER TABLE public.widgets
  ADD CONSTRAINT widgets_widget_type_check
  CHECK (
    widget_type IN (
      'value',
      'gauge',
      'line_chart',
      'switch',
      'button',
      'slider',
      'status',
      'text',
      'terminal',
      'rgb_control',
      'joystick',
      'numeric_input',
      'vertical_slider',
      'dropdown',
      'segmented',
      'momentary',
      'led_indicator',
      'progress_bar',
      'multi_chart',
      'event_list',
      'data_table'
    )
  );

-- ============================================================================
-- 2. Extend Cross-Project Binding Trigger to Validate bindings.channels Arrays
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
  v_elem jsonb;
  v_ch_dev uuid;
  v_ch_ds uuid;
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

  IF NEW.bindings ? 'channels' AND jsonb_typeof(NEW.bindings -> 'channels') = 'array' THEN
    IF jsonb_array_length(NEW.bindings -> 'channels') > 4 THEN
      RAISE EXCEPTION 'Multi-channel widget supports at most 4 channels' USING ERRCODE = '22023';
    END IF;

    FOR v_elem IN SELECT * FROM jsonb_array_elements(NEW.bindings -> 'channels')
    LOOP
      IF jsonb_typeof(v_elem) <> 'object' THEN
        RAISE EXCEPTION 'Invalid channel binding entry' USING ERRCODE = '22023';
      END IF;
      BEGIN
        v_ch_dev := NULLIF(btrim(COALESCE(v_elem ->> 'device_id', '')), '')::uuid;
        v_ch_ds := NULLIF(btrim(COALESCE(v_elem ->> 'datastream_id', '')), '')::uuid;
      EXCEPTION WHEN invalid_text_representation THEN
        RAISE EXCEPTION 'Invalid channel binding UUID' USING ERRCODE = '22P02';
      END;

      IF v_ch_dev IS NULL OR v_ch_ds IS NULL THEN
        RAISE EXCEPTION 'Multi-channel entry requires device_id and datastream_id' USING ERRCODE = '22023';
      END IF;

      SELECT project_id INTO v_dev_project_id FROM public.devices WHERE id = v_ch_dev;
      IF v_dev_project_id IS NULL OR v_dev_project_id IS DISTINCT FROM v_dash_project_id THEN
        RAISE EXCEPTION 'Cross-project multi-channel device binding denied' USING ERRCODE = '42501';
      END IF;

      SELECT device_id INTO v_ds_device_id FROM public.datastreams WHERE id = v_ch_ds;
      IF v_ds_device_id IS NULL OR v_ds_device_id IS DISTINCT FROM v_ch_dev THEN
        RAISE EXCEPTION 'Cross-device multi-channel datastream binding denied' USING ERRCODE = '42501';
      END IF;
    END LOOP;
  END IF;

  RETURN NEW;
END;
$$;

-- ============================================================================
-- 3. Reusable Tenant-Isolated Device Templates Table
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.device_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 80),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 280),
  category text NOT NULL DEFAULT 'custom' CHECK (char_length(btrim(category)) BETWEEN 1 AND 40),
  hardware_type text NOT NULL DEFAULT 'esp32' CHECK (
    hardware_type IN ('esp32', 'esp32_s3', 'esp32_c3', 'virtual_simulator')
  ),
  datastreams_spec jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(datastreams_spec) = 'array'),
  widgets_spec jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(widgets_spec) = 'array'),
  firmware_example text,
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_device_templates_project_updated
  ON public.device_templates (project_id, updated_at DESC);

DROP TRIGGER IF EXISTS trg_device_templates_updated_at ON public.device_templates;
CREATE TRIGGER trg_device_templates_updated_at
  BEFORE UPDATE ON public.device_templates
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.enforce_device_template_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count integer;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.project_id IS DISTINCT FROM OLD.project_id THEN
    RAISE EXCEPTION 'Template project cannot be reassigned.' USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'INSERT' THEN
    PERFORM pg_advisory_xact_lock(hashtext('templates_' || NEW.project_id::text));
    SELECT COUNT(*) INTO v_count FROM public.device_templates WHERE project_id = NEW.project_id;
    IF v_count >= 20 THEN
      RAISE EXCEPTION 'Beta limit reached: maximum 20 templates per project.' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_device_templates_guard ON public.device_templates;
CREATE TRIGGER trg_device_templates_guard
  BEFORE INSERT OR UPDATE OF project_id ON public.device_templates
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_device_template_guard();

REVOKE ALL ON TABLE public.device_templates FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.device_templates TO authenticated, service_role;

ALTER TABLE public.device_templates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Project members can read device templates" ON public.device_templates;
CREATE POLICY "Project members can read device templates"
  ON public.device_templates
  FOR SELECT
  TO authenticated
  USING (public.is_project_member(project_id));

DROP POLICY IF EXISTS "Project owners can create device templates" ON public.device_templates;
CREATE POLICY "Project owners can create device templates"
  ON public.device_templates
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_project_owner(project_id)
    AND created_by = auth.uid()
  );

DROP POLICY IF EXISTS "Project owners can update device templates" ON public.device_templates;
CREATE POLICY "Project owners can update device templates"
  ON public.device_templates
  FOR UPDATE
  TO authenticated
  USING (public.is_project_owner(project_id))
  WITH CHECK (public.is_project_owner(project_id));

DROP POLICY IF EXISTS "Project owners can delete device templates" ON public.device_templates;
CREATE POLICY "Project owners can delete device templates"
  ON public.device_templates
  FOR DELETE
  TO authenticated
  USING (public.is_project_owner(project_id));
