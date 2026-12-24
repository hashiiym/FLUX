import React from "react";
import Image from "next/image";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  Cpu,
  Download,
  ExternalLink,
  FolderKanban,
  LayoutGrid,
  Lock,
  Radio,
  ShieldCheck,
  Terminal,
  Zap,
} from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { BlueprintCircuit } from "@/components/landing/blueprint-circuit";
import { CopyButton } from "@/components/landing/copy-button";
import { PublicNavbar } from "@/components/landing/public-navbar";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const FLUX_CLIENT_ZIP_URL =
  "https://github.com/hashiiym/FluxClient/archive/refs/tags/0.1.0.zip";
const FLUX_CLIENT_REPO_URL = "https://github.com/hashiiym/FluxClient";

const SDK_SAMPLE = `#include <FluxClient.h>
#include "secrets.h"

FluxClient flux;

void setup() {
  Serial.begin(115200);
  FluxConfig cfg;
  cfg.wifiSsid = WIFI_SSID;
  cfg.wifiPassword = WIFI_PASSWORD;
  cfg.brokerHost = FLUX_MQTT_HOST;
  cfg.rootCaPem = FLUX_ROOT_CA_PEM;
  cfg.deviceId = FLUX_DEVICE_ID;
  cfg.mqttUsername = FLUX_MQTT_USERNAME;
  cfg.mqttPassword = FLUX_MQTT_PASSWORD;
  cfg.publishIntervalSeconds = 60; // Enforced >= 10s free-tier floor
  flux.begin(cfg);
}

void loop() {
  flux.loop();
  if (flux.isConnected() && flux.shouldPublishNow()) {
    flux.publishSingle("rssi_dbm", (long)WiFi.RSSI());
  }
}`;

const SHOWCASE_ITEMS = [
  {
    src: "/showcase/devices.png",
    title: "Device Manager",
    description: "Register ESP32 or virtual devices, verify provisioning, and manage per-device credentials.",
  },
  {
    src: "/showcase/hardware-builder.png",
    title: "Hardware Builder",
    description: "Assign ESP32-WROOM GPIO pins visually with conflict guards and automatic channel synchronization.",
  },
  {
    src: "/showcase/firmware-studio.png",
    title: "Firmware Studio",
    description: "Multi-file Arduino C++ editor with cloud build quota protection and serial output.",
  },
  {
    src: "/showcase/quick-setup-usb.png",
    title: "Browser USB Flashing & NVS",
    description: "Flash ESP32-WROOM firmware and provision Wi-Fi and MQTT secrets locally over Web Serial.",
  },
  {
    src: "/showcase/dashboard-studio.png",
    title: "Dashboard Studio",
    description: "Build custom monitoring views with live charts, switches, gauges, and RGB controls.",
  },
  {
    src: "/showcase/developer-console.png",
    title: "Developer Console",
    description: "Inspect live MQTT telemetry, commands, acknowledgements, and Virtual Simulator bursts.",
  },
];

const CAPABILITIES = [
  {
    icon: ShieldCheck,
    title: "Multi-tenant workspaces",
    status: "Security",
    available: true,
    description:
      "Invite-only onboarding, email verification, password recovery, and isolated user workspaces.",
  },
  {
    icon: Lock,
    title: "PostgreSQL row-level isolation",
    status: "Isolation",
    available: true,
    description:
      "Project ownership and PostgreSQL RLS isolate every user's devices, telemetry, and schedules.",
  },
  {
    icon: Cpu,
    title: "Hardware builder & cloud compile",
    status: "Hardware",
    available: true,
    description:
      "Map ESP32 GPIOs visually, compile sketches in isolated sandboxes, and flash over browser USB.",
  },
  {
    icon: Activity,
    title: "Live readings & sensor history",
    status: "Telemetry",
    available: true,
    description:
      "Idempotent ingestion, monotonic latest state, stale/offline heartbeats, and CSV export.",
  },
  {
    icon: Radio,
    title: "Authorized device controls",
    status: "Commands",
    available: true,
    description:
      "Server-authorized actuator publishing with 30s expiry and requested-vs-confirmed ACK tracking.",
  },
  {
    icon: Zap,
    title: "Dashboards, console & rules",
    status: "Workspace",
    available: true,
    description:
      "Drag-and-drop widget studio, reusable templates, live event console, and threshold automations.",
  },
];

const STEPS = [
  {
    step: "01",
    title: "Create a project",
    status: "Available now",
    available: true,
    description:
      "Sign in to your isolated workspace and organize hardware nodes into dedicated, RLS-protected projects.",
  },
  {
    step: "02",
    title: "Connect hardware or simulator",
    status: "Available now",
    available: true,
    description:
      "Provision an ESP32 (via FluxClient 0.1.0) or Virtual Simulator with unique MQTTS TLS credentials on flux/v1.",
  },
  {
    step: "03",
    title: "Monitor, automate & control",
    status: "Available now",
    available: true,
    description:
      "Build responsive widget dashboards, dispatch acknowledged actuator commands, and enable threshold alerts.",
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
                    FLUX · Open Multi-Tenant IoT Platform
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
                      SDK Release
                    </dt>
                    <dd className="mt-1 font-mono text-sm font-medium text-accent-text">
                      FluxClient 0.1.0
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
              <Badge variant="brand">ESP32 · S3 · C3</Badge>
              <Badge variant="success">MQTT over TLS 1.2+</Badge>
              <Badge variant="default">FluxClient 0.1.0 SDK</Badge>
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
                Verified end-to-end across telemetry ingestion, remote command ACKs, Studio
                dashboards, Developer Console, and zero-cost automation rules.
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
                        <span className="font-mono text-[11px] text-muted">{cap.status}</span>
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

        {/* Illustrative Workspace Preview */}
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
              <Badge variant="warning">Illustrative Preview · Zero Fake Telemetry</Badge>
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
                    Project Tabs
                  </p>
                  <ul className="mt-3 space-y-1.5 text-sm">
                    <li className="flex items-center gap-2 rounded-md bg-elevated px-2.5 py-1.5 font-medium text-foreground">
                      <FolderKanban className="h-4 w-4 text-brand" aria-hidden="true" />
                      Overview
                    </li>
                    <li className="flex items-center justify-between rounded-md px-2.5 py-1.5 text-secondary">
                      <span>Devices &amp; Channels</span>
                      <Cpu className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                    </li>
                    <li className="flex items-center justify-between rounded-md px-2.5 py-1.5 text-secondary">
                      <span>Dashboards</span>
                      <LayoutGrid className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                    </li>
                    <li className="flex items-center justify-between rounded-md px-2.5 py-1.5 text-secondary">
                      <span>Console &amp; Automations</span>
                      <Terminal className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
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
                        Empty new workspaces start clean with zero pre-populated telemetry.
                      </p>
                    </div>
                    <span className="rounded-md border border-border bg-elevated px-2.5 py-1 font-mono text-xs text-secondary">
                      Role: Owner
                    </span>
                  </div>

                  <div className="mt-5 grid gap-3 sm:grid-cols-3">
                    <div className="rounded-md border border-border bg-surface p-3.5">
                      <p className="font-mono text-[11px] uppercase text-muted">Ingestion</p>
                      <p className="mt-1 font-mono text-sm text-foreground">
                        MQTTS TLS :8883
                      </p>
                    </div>
                    <div className="rounded-md border border-border bg-surface p-3.5">
                      <p className="font-mono text-[11px] uppercase text-muted">Rules &amp; Alerts</p>
                      <p className="mt-1 font-mono text-sm text-foreground">
                        SQL Triggers + Realtime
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

        {/* Sanitized Platform Showcase Gallery */}
        <section id="showcase" className="border-b border-border py-14 sm:py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="font-mono text-xs uppercase tracking-wider text-accent-text">
                  Product Showcase
                </p>
                <h2 className="mt-1 font-display text-2xl font-bold tracking-tight sm:text-3xl">
                  Inside the FLUX workspace.
                </h2>
                <p className="mt-2 max-w-2xl text-sm text-secondary">
                  Sanitized workspace captures from development preview and verified core workflows.
                  Device identifiers and account emails are redacted.
                </p>
              </div>
              <Link
                href="/docs/getting-started/understanding-the-workspace"
                className={buttonVariants({ variant: "secondary", size: "sm" })}
              >
                Explore Documentation
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>

            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {SHOWCASE_ITEMS.map((item) => (
                <figure
                  key={item.title}
                  className="overflow-hidden rounded-lg border border-border bg-surface"
                >
                  <div className="aspect-[16/10] w-full overflow-hidden border-b border-border bg-background">
                    <Image
                      src={item.src}
                      alt={`${item.title} workspace interface screenshot`}
                      width={1366}
                      height={820}
                      loading="eager"
                      unoptimized
                      className="h-full w-full object-cover object-top"
                    />
                  </div>
                  <figcaption className="p-4">
                    <h3 className="text-sm font-semibold text-foreground">{item.title}</h3>
                    <p className="mt-1 text-xs leading-5 text-secondary">{item.description}</p>
                  </figcaption>
                </figure>
              ))}
            </div>
          </div>
        </section>

        {/* Developer Section + FluxClient 0.1.0 Download & Install */}
        <section id="developers" className="border-b border-border py-14 sm:py-16">
          <div className="mx-auto grid max-w-6xl gap-8 px-4 sm:px-6 lg:grid-cols-12 lg:items-start">
            <div className="space-y-4 lg:col-span-5">
              <div className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-wider text-accent-text">
                <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
                FLUX Arduino SDK &amp; Protocol v1
              </div>
              <h2 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
                Connect an ESP32 in minutes with FluxClient 0.1.0.
              </h2>
              <p className="text-sm leading-relaxed text-secondary">
                Use the open-source MIT-licensed <code className="font-mono text-foreground">FluxClient</code>{" "}
                library or connect directly with any standard MQTT TLS v3.1.1 / v5.0 client on port
                8883.
              </p>

              <div className="flex flex-wrap items-center gap-2.5">
                <a
                  href={FLUX_CLIENT_ZIP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonVariants({ variant: "primary", size: "md" })}
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  Download FluxClient 0.1.0 (.zip)
                </a>
                <a
                  href={FLUX_CLIENT_REPO_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonVariants({ variant: "secondary", size: "md" })}
                >
                  GitHub Repo
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              </div>

              <div className="rounded-md border border-border bg-surface p-3.5 text-xs text-secondary space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-foreground">
                    Arduino IDE Quick Install
                  </span>
                  <Badge variant="warning">Library Manager: Pending Indexing</Badge>
                </div>
                <ol className="list-decimal space-y-1 pl-4">
                  <li>
                    Download <code className="font-mono text-foreground">FluxClient-0.1.0.zip</code> above.
                  </li>
                  <li>
                    In Arduino IDE: <strong>Sketch &rarr; Include Library &rarr; Add .ZIP Library...</strong>
                  </li>
                  <li>
                    Install <code className="font-mono text-foreground">PubSubClient</code> and{" "}
                    <code className="font-mono text-foreground">ArduinoJson</code> in Library Manager.
                  </li>
                </ol>
                <p className="text-[11px] text-muted">
                  Submitted artifacts are ready; official Arduino Library Manager search indexing
                  is pending registry review.
                </p>
              </div>
            </div>

            <div className="overflow-hidden rounded-lg border border-border bg-surface lg:col-span-7">
              <div className="flex items-center justify-between border-b border-border bg-elevated px-4 py-2.5">
                <span className="font-mono text-xs text-secondary">
                  FluxSyntheticQuickstart.ino (FluxClient 0.1.0)
                </span>
                <CopyButton value={SDK_SAMPLE} />
              </div>
              <pre className="overflow-x-auto p-4 font-mono text-xs leading-relaxed text-foreground">
                <code>{SDK_SAMPLE}</code>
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
                      <Badge variant="success">{item.status}</Badge>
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
              Start in an isolated workspace with real MQTTS telemetry, Dashboard Studio,
              acknowledged actuator commands, and zero-cost automation rules.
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
              Where hardware meets software. &middot; IoT infrastructure for everyone.
            </p>
          </div>

          <nav className="flex flex-wrap items-center gap-5 text-sm text-secondary" aria-label="Footer">
            <Link href="/#platform" className="hover:text-foreground">
              Platform
            </Link>
            <Link href="/#developers" className="hover:text-foreground">
              Developers
            </Link>
            <a
              href={FLUX_CLIENT_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-foreground"
            >
              FluxClient SDK
            </a>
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
