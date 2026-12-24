<p align="center">
  <img src="apps/web/public/brand/flux-horizontal-orange.svg" alt="FLUX — Where hardware meets software" width="240" />
</p>
<h1 align="center">Where hardware meets software.</h1>
<p align="center">An integrated IoT workspace for connecting devices, configuring hardware, compiling firmware in the cloud, flashing ESP32 boards over USB, visualizing telemetry, and controlling actuators.</p>
<p align="center">
  <a href="https://fluxiot.vercel.app">Website</a> ·
  <a href="https://fluxiot.vercel.app/docs">Documentation</a> ·
  <a href="https://github.com/hashiiym/FluxClient">FluxClient SDK</a> ·
  <a href="https://github.com/hashiiym/FLUX/issues">Issues</a>
</p>

---

## Overview

FLUX eliminates the fragmented boilerplate usually required to bring embedded hardware online. Instead of stitching together an external MQTT broker, authentication database, timeseries store, firmware provisioning pipeline, and dashboard frontend for each prototype, FLUX provides one coherent multi-tenant workspace.

### Problems FLUX solves

- **Infrastructure boilerplate:** Isolated projects, TLS MQTT messaging (`port 8883`), Row Level Security (RLS), and bounded 7-day telemetry retention are wired out of the box.
- **Credential leaks in firmware:** Cloud compilation explicitly rejects embedded Wi-Fi or MQTT passwords; compatible firmware receives credentials locally from the browser into ESP32 NVS over USB.
- **Mismatch between pins, channels, and widgets:** The visual Hardware Builder keeps ESP32 GPIO assignments, typed datastreams, generated C++ handlers, and starter dashboards aligned.
- **Slow local toolchains for simple checks:** Firmware Studio compiles sketches in isolated Vercel sandboxes and flashes verified ESP32-WROOM boards directly over Chrome/Edge Web Serial.

### Who FLUX is for

- **Embedded developers & makers** prototyping connected ESP32 hardware without standing up custom cloud infrastructure.
- **Students & educators** running reproducible lab exercises with clean multi-user isolation or the built-in **Virtual Device Simulator**.
- **Engineers & researchers** needing explicit requested-vs-acknowledged actuator states, CSV telemetry export, and inspectable MQTT event logs.

> [!NOTE]
> The hosted FLUX deployment operates as an **invite-only beta** on a strict ₹0/month free-tier architecture (`5` global active devices in beta, `16` datastreams per device). Firmware Studio cloud compilation, Hardware Builder, and the updated `/docs` portal on this feature branch are in **development preview** pending final bench verification and merge into `main`.

---

## Major Platform Capabilities

| Capability | Summary | Status |
| --- | --- | --- |
| **Workspace & Multi-Tenancy** | Invite-only auth, projects, PostgreSQL RLS isolation, member scoping | Production Verified |
| **Device Manager** | Unique device UUIDs, per-device MQTT usernames, rotation, archival/revocation | Production Verified |
| **Datastreams** | Typed channels (`boolean`, `integer`, `float`, `string`), units, bounds, up to 16/device | Production Verified |
| **Hardware Builder** | Visual ESP32 GPIO assignment, reserved/input-only guards, auto firmware & widgets | Development Preview |
| **Firmware Studio & Web Serial Flash** | Multi-file C++ editor, isolated cloud compile, Chrome/Edge Web Serial USB flash | Flash Verified (Runtime Pending) |
| **Local USB NVS Provisioning** | Browser-to-ESP32 NVS provisioning keeping secrets out of cloud build jobs | Pending Physical Verification |
| **Dashboard Studio & 21 Widgets** | Drag-and-drop layouts, gauges, charts, switches, RGB color wheel, joystick | Development Preview (Core Production Verified) |
| **Telemetry & Command ACKs** | MQTTS TLS ingestion, Realtime updates, command TTL & verified ACKs | Hardware Verified (Onboard LED & DHT11) |
| **Automations & Alerts** | Threshold triggers, hysteresis, cooldowns, in-app notifications, manual schedule run | Manual Execution Verified |
| **Virtual Device Simulator** | Interactive & CLI MQTTS simulation cleanly tagged `SIMULATED` | Production Verified |
| **FluxClient SDK (`0.1.0`)** | Standalone MIT-licensed ESP32 Arduino library (`FluxClient`) | Release `0.1.0` Ready (Library Manager Pending) |

See [docs/AUDIT_PHASE_11.md](docs/AUDIT_PHASE_11.md) for the complete verification matrix.

---

## Platform Showcase

All captures below are sanitized development workspace screenshots with redacted identifiers and zero live secrets.

| Device Manager | Hardware Builder |
| --- | --- |
| ![FLUX Device Manager](docs/screenshots/devices.png) | ![FLUX Hardware Builder](docs/screenshots/hardware-builder.png) |

| Firmware Studio | Browser USB Flashing & NVS |
| --- | --- |
| ![FLUX Firmware Studio](docs/screenshots/firmware-studio.png) | ![FLUX Web Serial Flashing and NVS](docs/screenshots/quick-setup-usb.png) |

| Dashboard Studio | Developer Console |
| --- | --- |
| ![FLUX Dashboard Studio](docs/screenshots/dashboard-studio.png) | ![FLUX Developer Console](docs/screenshots/developer-console.png) |

| Documentation Portal |
| --- |
| ![FLUX Multi-Page Docs Portal](docs/screenshots/docs-portal.png) |

---

## System Architecture

```mermaid
flowchart LR
    HW["ESP32 / FluxClient 0.1.0"] <-->|"MQTT 5.0 over TLS (Port 8883)"| MQTT["EMQX Serverless (Deny-by-Default ACL)"]
    MQTT -->|"Bearer Webhooks (SQL Rules)"| EDGE["Supabase Edge Functions"]
    EDGE -->|"Atomic Dedupe & Retention"| DB[("PostgreSQL + RLS")]
    DB -->|"Tenant-Authorized Realtime"| WEB["FLUX Web Workspace (Next.js)"]
    WEB -->|"Validated REST + Commands"| API["Next.js Server API"]
    WEB <-->|"Web Serial API"| HW
    WEB -->|"Secret-Free Sketches"| SBX["Isolated Vercel Sandbox (arduino-cli)"]
    API -->|"REST Publish"| MQTT
```

---

## Quickstart

### 1. Access & Device Setup
1. Sign in to [FLUX](https://fluxiot.vercel.app) using an authorized beta account and create a project.
2. Open **Devices &rarr; Register device** to generate a unique device UUID and MQTT identity.
3. During the invite-only beta, EMQX broker credentials and device-specific topic ACLs are configured and verified by a platform administrator before transitioning from `Pending` to `Provisioned` (`Administrator-Assisted Authorization`).
4. Define your **Datastreams** (or apply a template / Hardware Builder mapping).

### 2. Connect Hardware (or Simulator)
- **Firmware Studio (Browser-Only Preview):** Configure pins in **Hardware Builder**, compile your credential-free sketch in **Code Studio**, flash your ESP32-WROOM via Web Serial, and provision Wi-Fi + MQTT credentials over local USB into ESP32 NVS.
- **Arduino IDE (`FluxClient` SDK):** Install [FluxClient 0.1.0](https://github.com/hashiiym/FluxClient/archive/refs/tags/0.1.0.zip) via **Sketch &rarr; Include Library &rarr; Add .ZIP Library**, install `PubSubClient` and `ArduinoJson`, keep credentials in a local `secrets.h`, and upload.
- **No Hardware Ready?** Use the **Virtual Device Simulator** in **Developer Console** to stream simulated telemetry and test command ACKs immediately.

### 3. Build & Control
1. Open **Dashboards**, bind switches, gauges, charts, or RGB controls to your channels.
2. Issue low-voltage actuator commands and confirm **Requested** transitions to **Acknowledged**.

Read the full portal at **[https://fluxiot.vercel.app/docs](https://fluxiot.vercel.app/docs)**.

---

## Technology Stack

- **Frontend & API:** Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS
- **Database, Auth & Realtime:** Supabase PostgreSQL, Row Level Security (RLS), Supabase Auth, Supabase Realtime, Deno Edge Functions
- **MQTT Broker:** EMQX Serverless (`mqtts` TLS port `8883`, username-bound deny-by-default ACLs)
- **Browser Hardware Integration:** Web Serial API (`ESP32-WROOM`), Vercel Sandbox (`@vercel/sandbox`) for isolated `arduino-cli` cloud builds
- **Embedded SDK:** C++ (`FluxClient` `0.1.0`, built on `PubSubClient` and `ArduinoJson`)
- **Testing:** Vitest, Playwright (Desktop & `360px` Mobile), PostgreSQL RLS integration checks, MQTT TLS/ACL verifier

---

## Security & Credential Handling

- **Credential-free cloud builds:** Firmware Studio rejects sketches containing Wi-Fi passwords, MQTT passwords, `WIFI_PASS`, or embedded secret strings so private credentials never enter shared build sandboxes or compiled artifacts.
- **Local USB & NVS separation:** Browser USB provisioning writes Wi-Fi and device MQTT credentials directly over the serial cable into the ESP32 NVS `flux` namespace. Note that NVS separation prevents accidental source leaks, and hardware flash/NVS encryption is **not** enabled by default in FLUX's starter configuration.
- **Strict transport & tenant trust:** TLS root CA validation is enforced on device connections, wildcard `#` subscriptions fail with MQTT reason code `135`, and browser clients cannot write directly to trusted telemetry, `device_state`, or event audit tables.

---

## Supported Hardware & Free-Tier Limits

- **Physically verified target:** `ESP32-WROOM` (CP210x / CH340 USB-to-UART, `esp32:esp32:esp32`). Browser flashing requires a desktop Chromium browser (`Chrome` or `Edge`) supporting Web Serial over HTTPS or `localhost`.
- **Beta limits (₹0/month policy):**
  - `5` active devices globally in beta
  - `16` datastreams per device and `16` values per telemetry batch (`4096` bytes max payload)
  - `60s` default publish interval (`10s` supported floor where capacity permits)
  - `7` days raw telemetry retention
  - Bounded daily/global cloud build quota with safe precompiled `.bin` fallback when exhausted

---

## FluxClient SDK Installation

Repository: [https://github.com/hashiiym/FluxClient](https://github.com/hashiiym/FluxClient) · Release ZIP: [FluxClient 0.1.0 (.zip)](https://github.com/hashiiym/FluxClient/archive/refs/tags/0.1.0.zip)

1. Download `FluxClient-0.1.0.zip` (Arduino Library Manager search indexing is currently **Pending Indexing**).
2. In Arduino IDE: **Sketch &rarr; Include Library &rarr; Add .ZIP Library...**.
3. Install **`PubSubClient` (2.8+)** and **`ArduinoJson` (7.x)** via Arduino IDE Library Manager.
4. See [the FluxClient SDK docs](https://fluxiot.vercel.app/docs/fluxclient-sdk/installation-and-setup) for verified methods (`begin`, `loop`, `publishSingle`, `publishBatch`, `onCommand`, `log`, `isConnected`, `isTimeSynced`).

---

## Repository Structure

```text
FLUX/
├── apps/web/               # Next.js 15 workspace, Hardware/Firmware/Dashboard Studios & /docs portal
├── supabase/
│   ├── migrations/         # Versioned SQL schema, capacity guards & RLS policies
│   ├── functions/          # Deno webhooks (ingest-telemetry, ingest-status, ingest-ack, ingest-log, evaluate-rules)
│   └── tests/              # Non-destructive database RLS verification suite
├── firmware/
│   ├── esp32/              # Verified ESP32 sketches & 2-LED + RGB template
│   ├── sdk/FluxClient/     # Standalone MIT-licensed Arduino SDK (v0.1.0)
│   └── webflash/           # Browser-flash firmware sources & NVS provisioning layout
├── tools/
│   ├── mqtt-poc/           # Live MQTTS TLS, ACL, revocation & webhook verifier
│   ├── supabase-verify/    # Two-user RLS isolation verifier
│   └── device-simulator/   # Headless virtual MQTTS simulator CLI
└── docs/                   # Architecture, setup, phase reports, audit matrix & sanitized screenshots
```

---

## Local Development

Inspect [docs/SETUP.md](docs/SETUP.md) and `.env.example` before connecting local builds to any cloud project.

```bash
cd apps/web
npm ci
cp ../../.env.example .env.local
npm run dev
```

Windows PowerShell: use `Copy-Item ../../.env.example .env.local` instead of `cp`. Open `http://localhost:3000`. Never commit `.env.local`, `.env.vercel`, `secrets.h`, or device credentials.

---

## Verification, Roadmap & Contributing

- **Current verification baseline:** Automated test suites pass locally for unit tests, Playwright desktop/mobile E2E flows, MQTT TLS/ACL checks, and companion regressions; live two-user Supabase RLS and EMQX broker webhook ingestion are verified. Physical runtime confirmation for the Hardware Builder Dual-LED + RGB example (`GPIO 25, 26, 27, 32, 13`) and local USB NVS provisioning remains **Pending Physical Verification**.
- **Upcoming roadmap:** Completing Dual-LED/RGB & Relay hardware verification, promoting Firmware Studio preview to production, secure OTA updates, and expanding non-ESP32 board support.
- **Contributing:** Open reproducible reports in [GitHub Issues](https://github.com/hashiiym/FLUX/issues) with sanitized logs, browser version, and board model. Never post passwords, keys, or private UUIDs. See [docs/DOCS_MAINTENANCE.md](docs/DOCS_MAINTENANCE.md) when updating features or documentation.

---

## Licensing & Safety

- **Platform Repository:** Subject to the repository's existing project terms; use low-voltage circuits (`<= 5V`) during bench testing and maintain local firmware failsafes for any actuators.
- **FluxClient SDK (`firmware/sdk/FluxClient`):** Released under the **MIT License** ([LICENSE](firmware/sdk/FluxClient/LICENSE)).

<p align="center"><strong>FLUX — Where hardware meets software.</strong></p>
