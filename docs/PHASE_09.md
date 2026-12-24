# FLUX — Phase 09: Advanced IoT Platform & Firmware Studio

**Branch:** `feat/phase-09-platform-studio`  
**Base Commit:** `14ac2a3` (`main` after Phase 08 merge)  
**Target Spend:** ₹0 / $0 (Preserves Supabase Free Tier, EMQX Cloud Serverless $0 cap, Vercel Free, and zero paid external APIs)

---

## Architecture & Subphases

### 09A — First-Time Experience
- Remove permanent **Setup Wizard** entry from `WorkspaceShell` sidebar (`apps/web/src/components/workspace/workspace-shell.tsx`); keep guided setup accessible via **Add Device** (`DeviceManager`), **Overview** (`/app`), and **Help / Docs** (`/docs`).
- Migration `20261225000010_phase09a_user_onboarding.sql`: adds `onboarding_state jsonb` to `public.profiles` (self-owned RLS only) so onboarding status (`not_started | in_progress | skipped | completed`), step, and tour state persist per user.
- Endpoints `GET/PATCH /api/v1/profile/onboarding` (`Zod`-validated, strict user auth).
- Dismissible **Welcome Tour** on `/app` for first-time signed-in users with **Skip**, **Resume**, and **Continue**, redirecting back to the normal workspace upon completion.
- Refined [`OnboardingWizard`](file:///c:/Users/hashi/OneDrive/Documents/FLUX/apps/web/src/components/onboarding/onboarding-wizard.tsx) copy, step visual hierarchy, and DB-backed resume.

### 09B — Firmware Studio & Opt-In Local Companion
- New project tab **Firmware** (`/app/projects/[id]/firmware`) and `firmware_sketches` table (tenant RLS, bounded max sketches per project).
- Arduino IDE-style workspace: multi-tab C/C++ sketch editor with line numbers & lightweight syntax highlighting, examples (`FluxSyntheticQuickstart`, `FluxDhtLedNode`, `FluxRgbPwmNode`), `.ino`/`.h` import & export, board (`esp32:esp32:esp32`) & COM port selection, **Verify / Compile**, **Upload**, compiler diagnostics & cancellation, configurable-baud **Serial Monitor**, and separate **Precompiled `.bin` / WebSerial Flash** mode + **Arduino IDE** fallback.
- Opt-in local companion `tools/flux-companion/server.mjs`:
  - Strictly `127.0.0.1` loopback (`http://127.0.0.1:41935`), origin allowlist check, mandatory paired session token (`X-Flux-Companion-Token`), approved `fqbn` allowlist (`esp32:esp32:esp32`), sanitized filenames, isolated temporary build folders (`os.tmpdir()`), credential masking in build/serial logs, and explicit flash overwrite confirmation.
  - Invokes local `arduino-cli` directly on the user's workstation; never runs user code on FLUX cloud servers.

### 09C — Advanced Widgets & RGB Hardware Control
- Migration `20261225000011_phase09cd_studio_templates.sql`: expands `public.widgets.widget_type` CHECK and updates `enforce_widget_limit_and_binding()` to validate `bindings.channels` multi-channel bindings across tenant boundaries.
- New Dashboard Studio widgets: `rgb_control` (hue/saturation color picker + palette + `#RRGGBB`/`RGB` + brightness + presets + on/off), `joystick` (low-voltage bench X/Y with safe debounce), `numeric_input`, `vertical_slider`, `dropdown`, `segmented`, `momentary`, `led_indicator`, `progress_bar`, `multi_chart`, `event_list`, and `data_table`, plus color thresholds and widget palette categories + inline compatible datastream creation.
- Validated atomic `#RRGGBB` RGB commands with command ACK, reported vs requested state, debounce/rate limits, and safe offline lock.
- Reference ESP32 LEDC 3-PWM RGB example (`firmware/esp32/flux_esp32_rgb_pwm/`) supporting common-anode & common-cathode wiring using existing `FluxClient 0.1.0` without altering `0.1.0`.

### 09D — Reusable Device Templates & Dashboard Duplication
- Table `public.device_templates` (project/owner RLS) + 5 built-in starter templates (DHT Environmental Monitor, RGB PWM Lighting, Ultrasonic HC-SR04, RFID RC522 Event Counter, Home Bench Relay Demo).
- `/app/projects/[id]/templates` + JSON Import / Export + copy-on-instantiate APIs (`POST /api/v1/projects/[id]/templates/instantiate`) that preserve existing device/dashboard configurations when templates change, plus `POST /api/v1/projects/[id]/dashboards/[dashboardId]/duplicate`.

### 09E — Intelligent Automation, Action Commands & Alert Preferences
- Migration `20261225000012_phase09e_automation_alerts.sql`:
  - Hysteresis & duplicate suppression (`hysteresis`, `is_active_condition`), condition-to-action (`action_type`, `action_device_id`, `action_datastream_id`, `action_value`), `automation_executions` history table, schedule `timezone` + `last_execution_mode`, and `notification_preferences` (user RLS).
  - Header **In-App Alert Bell & Drawer** with unread count, severity, and 1-click acknowledgement (`GET /api/v1/alerts`, `PATCH /api/v1/alerts/[id]/ack`), plus honest zero-cost evaluation of Web Notification API vs deferred external Email/Push.

### 09F — Product Experience, PWA Evaluation & Release Polish
- Installable web manifest (`manifest.webmanifest`) + passive SW evaluation, responsive `360px+` audit across all new and existing routes, copy audit (zero filler/internal jargon), `FluxClient 0.1.0` & pending Library Manager check, and full `docs/PHASE_09_REPORT.md` + physical verification checklist.
