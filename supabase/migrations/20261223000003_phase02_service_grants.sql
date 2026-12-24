-- Ensure Supabase Edge Functions (running as service_role) can query Phase 02 tables
-- while keeping anon and authenticated client privileges strictly locked down.

GRANT ALL ON TABLE
  public.devices,
  public.datastreams,
  public.telemetry,
  public.device_state,
  public.usage_daily
TO service_role;

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO service_role;
