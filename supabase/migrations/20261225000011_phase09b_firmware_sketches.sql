-- FLUX Phase 09B: Project Firmware Studio Sketches
-- Preserves zero-cost policy and strict project tenant isolation.

CREATE TABLE IF NOT EXISTS public.firmware_sketches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  device_id uuid REFERENCES public.devices(id) ON DELETE SET NULL,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 80),
  board_fqbn text NOT NULL DEFAULT 'esp32:esp32:esp32' CHECK (board_fqbn IN ('esp32:esp32:esp32')),
  files jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(files) = 'array'),
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_firmware_sketches_project_updated
  ON public.firmware_sketches (project_id, updated_at DESC);

DROP TRIGGER IF EXISTS trg_firmware_sketches_updated_at ON public.firmware_sketches;
CREATE TRIGGER trg_firmware_sketches_updated_at
  BEFORE UPDATE ON public.firmware_sketches
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.enforce_firmware_sketch_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_dev_project uuid;
  v_count integer;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.project_id IS DISTINCT FROM OLD.project_id THEN
    RAISE EXCEPTION 'Sketch project cannot be reassigned.' USING ERRCODE = '42501';
  END IF;

  IF NEW.device_id IS NOT NULL THEN
    SELECT project_id INTO v_dev_project FROM public.devices WHERE id = NEW.device_id;
    IF v_dev_project IS NULL OR v_dev_project <> NEW.project_id THEN
      RAISE EXCEPTION 'Target device must belong to the same project.' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF TG_OP = 'INSERT' THEN
    PERFORM pg_advisory_xact_lock(hashtext('sketches_' || NEW.project_id::text));
    SELECT COUNT(*) INTO v_count FROM public.firmware_sketches WHERE project_id = NEW.project_id;
    IF v_count >= 15 THEN
      RAISE EXCEPTION 'Beta limit reached: maximum 15 sketches per project.' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_firmware_sketches_guard ON public.firmware_sketches;
CREATE TRIGGER trg_firmware_sketches_guard
  BEFORE INSERT OR UPDATE OF project_id, device_id ON public.firmware_sketches
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_firmware_sketch_guard();

REVOKE ALL ON TABLE public.firmware_sketches FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.firmware_sketches TO authenticated, service_role;

ALTER TABLE public.firmware_sketches ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Project members can read sketches" ON public.firmware_sketches;
CREATE POLICY "Project members can read sketches"
  ON public.firmware_sketches
  FOR SELECT
  TO authenticated
  USING (public.is_project_member(project_id));

DROP POLICY IF EXISTS "Project owners can create sketches" ON public.firmware_sketches;
CREATE POLICY "Project owners can create sketches"
  ON public.firmware_sketches
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_project_owner(project_id)
    AND created_by = auth.uid()
  );

DROP POLICY IF EXISTS "Project owners can update sketches" ON public.firmware_sketches;
CREATE POLICY "Project owners can update sketches"
  ON public.firmware_sketches
  FOR UPDATE
  TO authenticated
  USING (public.is_project_owner(project_id))
  WITH CHECK (public.is_project_owner(project_id));

DROP POLICY IF EXISTS "Project owners can delete sketches" ON public.firmware_sketches;
CREATE POLICY "Project owners can delete sketches"
  ON public.firmware_sketches
  FOR DELETE
  TO authenticated
  USING (public.is_project_owner(project_id));
