import React from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  Cpu,
  FolderKanban,
  LayoutGrid,
  Lock,
  Radio,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { BlueprintCircuit } from "@/components/landing/blueprint-circuit";
import { CopyButton } from "@/components/landing/copy-button";
import { PublicNavbar } from "@/components/landing/public-navbar";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const MQTT_SAMPLE = `#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <PubSubClient.h>

// Standard MQTT over TLS 1.2+ (no proprietary SDK required)
const char* MQTT_HOST = "your-broker-host.emqxsl.com";
const int   MQTT_PORT = 8883;
const char* DEVICE_ID = "esp32-lab-01";
const char* TELEMETRY_TOPIC = "flux/v1/devices/esp32-lab-01/telemetry";

WiFiClientSecure tlsClient;
PubSubClient mqtt(tlsClient);

void publishTelemetry(float tempC, float humidityPct) {
  // Validated Root CA trust is required in production firmware
  String payload = String("{\\"schema_version\\":1,") +
    "\\"message_id\\":\\"boot01-000128\\"," +
    "\\"timestamp\\":\\"2026-12-18T10:30:00Z\\"," +
    "\\"values\\":{\\"temperature\\":" + String(tempC, 1) +
    ",\\"humidity\\":" + String(humidityPct, 1) + "}}";

  mqtt.publish(TELEMETRY_TOPIC, payload.c_str(), false);
}`;

const CAPABILITIES = [
  {
    icon: ShieldCheck,
    title: "Multi-tenant workspaces & auth",
    status: "Available · Phase 01",
    available: true,
    description:
      "Invite-only onboarding, email verification, password recovery, and isolated user workspaces powered by Supabase SSR.",
  },
  {
    icon: Lock,
    title: "PostgreSQL row-level isolation",
    status: "Available · Phase 01",
    available: true,
    description:
      "Atomic project ownership and strict RLS policies isolate every user's projects by default at the database layer.",
  },
  {
    icon: Cpu,
    title: "Device provisioning & datastreams",
    status: "Planned · Phase 02",
    available: false,
    description:
      "Unique revocable MQTT credentials, username-bound broker ACLs, and typed integer, float, boolean, and string channels.",
  },
  {
    icon: Activity,
    title: "Live telemetry & bounded charts",
    status: "Planned · Phase 03",
    available: false,
    description:
      "Idempotent HTTPS ingestion, monotonic latest state, stale/offline detection, and 1h/24h/7d history views.",
  },
  {
    icon: Radio,
    title: "Authorized commands & ACKs",
    status: "Planned · Phase 03",
    available: false,
    description:
      "Server-authorized actuator publishing with command expiry, requested vs reported state tracking, and ACK verification.",
  },
  {
    icon: LayoutGrid,
    title: "Dashboard Studio & simulator",
    status: "Planned · Phase 04–05",
    available: false,
    description:
      "Configurable responsive widget grids, CSV export, event inspection console, and virtual hardware simulator.",
  },
];

const STEPS = [
  {
    step: "01",
    title: "Create a project",
    status: "Available now",
    available: true,
    description:
      "Sign in to your isolated workspace and organize hardware experiments into dedicated, RLS-protected projects.",
  },
  {
    step: "02",
    title: "Connect hardware",
    status: "Planned · Phase 02",
    available: false,
    description:
      "Provision an ESP32 with unique TLS MQTT credentials and map typed datastreams on the flux/v1 topic namespace.",
  },
  {
    step: "03",
    title: "Build a dashboard",
    status: "Planned · Phase 04",
    available: false,
    description:
      "Bind telemetry cards, time-series charts, and acknowledged actuator switches without writing a custom backend.",
  },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <PublicNavbar />

      <main>
        {/* Industrial Blueprint Hero */}
        <section className="blueprint-grid relative border-b border-border">
          <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16 lg:py-20">
            <div className="grid items-center gap-10 lg:grid-cols-12">
              <div className="lg:col-span-6">
                <div className="mb-4 inline-flex items-center gap-2 rounded-md border border-border bg-surface px-2.5 py-1">
                  <span className="h-1.5 w-1.5 rounded-full bg-brand" aria-hidden="true" />
                  <span className="font-mono text-[11px] uppercase tracking-wider text-secondary">
                    FLUX Core v0.1 · Public IoT Infrastructure
                  </span>
                </div>

                <h1 className="font-display text-3xl font-bold tracking-tight text-foreground sm:text-5xl lg:leading-[1.08]">
                  The infrastructure behind{" "}
                  <span className="text-brand">what&apos;s next.</span>
                </h1>

                <p className="mt-4 max-w-xl text-base leading-relaxed text-secondary sm:text-lg">
                  Connect hardware, stream data and control the physical world. One workspace for
                  everything you build.
                </p>

                <div className="mt-7 flex flex-wrap items-center gap-3">
                  <Link
                    href="/signup"
                    className={buttonVariants({ variant: "primary", size: "lg" })}
                  >
                    Start building
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                  <Link
                    href="/docs"
                    className={buttonVariants({ variant: "secondary", size: "lg" })}
                  >
                    Read the docs
                  </Link>
                </div>

                <dl className="mt-8 grid grid-cols-3 gap-4 border-t border-border pt-5">
                  <div>
                    <dt className="font-mono text-[11px] uppercase tracking-wider text-muted">
                      Isolation
                    </dt>
                    <dd className="mt-1 font-mono text-sm font-medium text-foreground">
                      PostgreSQL RLS
                    </dd>
                  </div>
                  <div>
                    <dt className="font-mono text-[11px] uppercase tracking-wider text-muted">
                      Transport
                    </dt>
                    <dd className="mt-1 font-mono text-sm font-medium text-foreground">
                      MQTT / TLS 1.2+
                    </dd>
                  </div>
                  <div>
                    <dt className="font-mono text-[11px] uppercase tracking-wider text-muted">
                      Phase
                    </dt>
                    <dd className="mt-1 font-mono text-sm font-medium text-accent-text">
                      01 Foundation
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="lg:col-span-6">
                <BlueprintCircuit />
              </div>
            </div>
          </div>
        </section>

        {/* Compatibility Strip */}
        <section
          aria-label="Hardware and protocol compatibility"
          className="border-b border-border bg-surface/60"
        >
          <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-6 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs uppercase tracking-wider text-secondary">
                Primary Target:
              </span>
              <Badge variant="brand">ESP32 (Phase 02)</Badge>
              <Badge variant="success">MQTT over TLS 1.2+</Badge>
              <Badge variant="default">Standard PubSubClient</Badge>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs uppercase tracking-wider text-muted">
                Planned Support:
              </span>
              <Badge variant="default">ESP8266</Badge>
              <Badge variant="default">RP2040 W</Badge>
              <Badge variant="default">STM32 + Wi-Fi</Badge>
              <Badge variant="default">LoRaWAN Gateways</Badge>
            </div>
          </div>
        </section>

        {/* Capabilities Bento */}
        <section id="platform" className="border-b border-border py-14 sm:py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="mb-8 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="font-mono text-xs uppercase tracking-wider text-accent-text">
                  Platform Architecture
                </p>
                <h2 className="mt-1 font-display text-2xl font-bold tracking-tight sm:text-3xl">
                  Everything connected.
                </h2>
              </div>
              <p className="max-w-md text-sm text-secondary">
                Built incrementally in verified phases. Phase 01 establishes secure accounts,
                multi-tenant projects, and validated broker transport.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {CAPABILITIES.map((cap) => {
                const Icon = cap.icon;
                return (
                  <Card key={cap.title} className="flex flex-col justify-between">
                    <CardHeader className="pb-3">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <div className="flex h-8 w-8 items-center justify-center rounded-md border border-border bg-elevated text-foreground">
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </div>
                        <Badge variant={cap.available ? "success" : "default"}>
                          {cap.status}
                        </Badge>
                      </div>
                      <CardTitle>{cap.title}</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <CardDescription className="leading-relaxed">
                        {cap.description}
                      </CardDescription>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </div>
        </section>

        {/* Concept Workspace Preview */}
        <section className="border-b border-border bg-surface/40 py-14 sm:py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="mb-8 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="font-mono text-xs uppercase tracking-wider text-accent-text">
                  Workspace Preview
                </p>
                <h2 className="mt-1 font-display text-2xl font-bold tracking-tight sm:text-3xl">
                  Built for calm engineering focus.
                </h2>
              </div>
              <Badge variant="warning">Concept Workspace Preview · No Fake Telemetry</Badge>
            </div>

            <div className="overflow-hidden rounded-lg border border-border bg-background">
              <div className="flex items-center justify-between border-b border-border bg-elevated px-4 py-2.5">
                <div className="flex items-center gap-2">
                  <BrandLogo variant="symbol" size="sm" decorative />
                  <span className="font-mono text-xs text-secondary">
                    /app/projects/flux-lab
                  </span>
                </div>
                <span className="font-mono text-[11px] uppercase tracking-wider text-muted">
                  Tenant-Isolated Session
                </span>
              </div>

              <div className="grid md:grid-cols-12">
                <div className="border-b border-border bg-surface p-4 md:col-span-3 md:border-b-0 md:border-r">
                  <p className="font-mono text-[11px] uppercase tracking-wider text-muted">
                    Workspace
                  </p>
                  <ul className="mt-3 space-y-1.5 text-sm">
                    <li className="flex items-center gap-2 rounded-md bg-elevated px-2.5 py-1.5 font-medium text-foreground">
                      <FolderKanban className="h-4 w-4 text-brand" aria-hidden="true" />
                      Projects
                    </li>
                    <li className="flex items-center justify-between rounded-md px-2.5 py-1.5 text-muted">
                      <span>Devices</span>
                      <span className="font-mono text-[10px]">Ph 02</span>
                    </li>
                    <li className="flex items-center justify-between rounded-md px-2.5 py-1.5 text-muted">
                      <span>Dashboards</span>
                      <span className="font-mono text-[10px]">Ph 03</span>
                    </li>
                    <li className="flex items-center justify-between rounded-md px-2.5 py-1.5 text-muted">
                      <span>Console</span>
                      <span className="font-mono text-[10px]">Ph 05</span>
                    </li>
                  </ul>
                </div>

                <div className="p-5 md:col-span-9">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-semibold">Environmental Testbench</h3>
                        <Badge variant="success">Active</Badge>
                      </div>
                      <p className="mt-1 text-sm text-secondary">
                        Owner-managed workspace container ready for Phase 02 device registration.
                      </p>
                    </div>
                    <span className="rounded-md border border-border bg-elevated px-2.5 py-1 font-mono text-xs text-secondary">
                      Role: Owner
                    </span>
                  </div>

                  <div className="mt-5 grid gap-3 sm:grid-cols-3">
                    <div className="rounded-md border border-border bg-surface p-3.5">
                      <p className="font-mono text-[11px] uppercase text-muted">Devices</p>
                      <p className="mt-1 font-mono text-sm text-secondary">
                        Awaiting Phase 02
                      </p>
                    </div>
                    <div className="rounded-md border border-border bg-surface p-3.5">
                      <p className="font-mono text-[11px] uppercase text-muted">Telemetry</p>
                      <p className="mt-1 font-mono text-sm text-secondary">
                        Awaiting Phase 02–03
                      </p>
                    </div>
                    <div className="rounded-md border border-border bg-surface p-3.5">
                      <p className="font-mono text-[11px] uppercase text-muted">Security</p>
                      <p className="mt-1 font-mono text-sm text-success">RLS Enforced</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Developer Section */}
        <section id="developers" className="border-b border-border py-14 sm:py-16">
          <div className="mx-auto grid max-w-6xl gap-8 px-4 sm:px-6 lg:grid-cols-12 lg:items-start">
            <div className="lg:col-span-5">
              <div className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-wider text-accent-text">
                <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
                Developer Protocol v1
              </div>
              <h2 className="mt-2 font-display text-2xl font-bold tracking-tight sm:text-3xl">
                Standard MQTT. Zero vendor lock-in.
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-secondary">
                Connect any TLS-capable embedded client using standard MQTT v3.1.1 or v5.0 over
                port 8883. No proprietary binary protocol or mandatory client SDK is required.
              </p>
              <ul className="mt-5 space-y-2 font-mono text-xs text-secondary">
                <li>• Namespace: flux/v1/devices/&#123;device_id&#125;/telemetry</li>
                <li>• Identity: Username-bound deny-by-default broker ACLs</li>
                <li>• Payload: Versioned JSON with idempotent message_id</li>
                <li>• Status: Protocol specification active; ingestion ships in Phase 02</li>
              </ul>
            </div>

            <div className="overflow-hidden rounded-lg border border-border bg-surface lg:col-span-7">
              <div className="flex items-center justify-between border-b border-border bg-elevated px-4 py-2.5">
                <span className="font-mono text-xs text-secondary">
                  esp32-mqtt-tls-sample.ino (Standard PubSubClient)
                </span>
                <CopyButton value={MQTT_SAMPLE} />
              </div>
              <pre className="overflow-x-auto p-4 font-mono text-xs leading-relaxed text-foreground">
                <code>{MQTT_SAMPLE}</code>
              </pre>
            </div>
          </div>
        </section>

        {/* Three-step onboarding */}
        <section className="border-b border-border bg-surface/40 py-14 sm:py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="mb-8">
              <p className="font-mono text-xs uppercase tracking-wider text-accent-text">
                Workflow
              </p>
              <h2 className="mt-1 font-display text-2xl font-bold tracking-tight sm:text-3xl">
                From prototype to controlled hardware in three steps.
              </h2>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              {STEPS.map((item) => (
                <Card key={item.step}>
                  <CardHeader>
                    <div className="mb-2 flex items-center justify-between">
                      <span className="font-mono text-xs font-semibold text-accent-text">
                        STEP {item.step}
                      </span>
                      <Badge variant={item.available ? "success" : "default"}>
                        {item.status}
                      </Badge>
                    </div>
                    <CardTitle>{item.title}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <CardDescription className="leading-relaxed">
                      {item.description}
                    </CardDescription>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        </section>

        {/* Final CTA */}
        <section className="blueprint-dots py-16 sm:py-20">
          <div className="mx-auto max-w-3xl px-4 text-center sm:px-6">
            <h2 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">
              Build something connected.
            </h2>
            <p className="mt-3 text-sm text-secondary sm:text-base">
              Start your Phase 01 workspace now with isolated projects, strict database security,
              and transparent documentation.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <Link href="/signup" className={buttonVariants({ variant: "primary", size: "lg" })}>
                Start building
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link href="/docs" className={buttonVariants({ variant: "secondary", size: "lg" })}>
                Read the docs
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border bg-surface">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex flex-col gap-1.5">
            <BrandLogo variant="horizontal" size="sm" />
            <p className="text-xs text-muted">
              Where hardware meets software. · IoT infrastructure for everyone.
            </p>
          </div>

          <nav className="flex flex-wrap items-center gap-5 text-sm text-secondary" aria-label="Footer">
            <Link href="/#platform" className="hover:text-foreground">
              Platform
            </Link>
            <Link href="/#developers" className="hover:text-foreground">
              Developers
            </Link>
            <Link href="/docs" className="hover:text-foreground">
              Docs
            </Link>
            <Link href="/login" className="hover:text-foreground">
              Sign in
            </Link>
            <Link href="/signup" className="hover:text-foreground">
              Get started
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
