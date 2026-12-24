-- FLUX Phase 02 — Automated 7-Day Telemetry Retention Schedule (pg_cron)
-- Preserves zero-cost policy by using Supabase Free Tier's built-in pg_cron extension.

CREATE EXTENSION IF NOT EXISTS pg_cron;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'cron') THEN
    IF NOT EXISTS (
      SELECT 1 FROM cron.job WHERE jobname = 'flux_prune_expired_telemetry_daily'
    ) THEN
      PERFORM cron.schedule(
        'flux_prune_expired_telemetry_daily',
        '15 3 * * *',
        'SELECT public.prune_expired_telemetry(7);'
      );
    END IF;
  END IF;
END $$;
