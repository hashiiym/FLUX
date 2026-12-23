# FLUX Phase 01 — Live Supabase RLS & Multi-User Isolation Verifier

This tool verifies live Supabase security controls using only the public `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (never `service_role`).

## Checks Executed
1. **Anonymous denial**: Confirms unauthenticated requests to `projects`, `profiles`, and `project_members` fail with HTTP `401` (`42501`).
2. **Auth policy check**: Reads `/auth/v1/settings` to report whether `disable_signup` is enforced for invite-only Phase 01 beta.
3. **Two-user RLS isolation (when `FLUX_TEST_USER_A_*` and `FLUX_TEST_USER_B_*` are set)**:
   - Signs in User A and User B via Supabase Auth.
   - User A creates a project -> verifies atomic `owner` row in `project_members`.
   - User A updates and archives/restores own project.
   - User B attempts `SELECT`, `UPDATE`, `DELETE` on User A's project -> verifies 0 rows visible / 0 rows affected.
   - User B attempts direct `INSERT` into `project_members` (role escalation) -> verifies denied (`401`/`403`/`42501`).
   - User A attempts to reassign `owner_id` to User B -> verifies denied (`401`/`403`/`42501`).
   - User A deletes test project and verifies cleanup.

## Usage

```bash
# Anonymous + auth settings check (reads apps/web/.env.local):
node --env-file=apps/web/.env.local tools/supabase-verify/verify-rls.mjs

# Full two-user live RLS isolation check:
node --env-file=tools/supabase-verify/.env tools/supabase-verify/verify-rls.mjs
```
