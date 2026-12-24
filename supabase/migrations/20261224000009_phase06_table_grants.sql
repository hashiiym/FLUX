-- Grant explicit authenticated & service_role privileges on Phase 06 user-managed tables
REVOKE ALL ON TABLE public.automation_rules FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.automation_rules TO authenticated, service_role;

REVOKE ALL ON TABLE public.device_schedules FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.device_schedules TO authenticated, service_role;
