import React from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { ArrowRight, BookOpen, Cpu, Download, ShieldCheck, Terminal, Wrench } from "lucide-react";
import { DocsShell } from "@/components/docs/docs-shell";
import { ALL_DOCS_ARTICLES, DOCS_CATEGORIES, getArticlesForCategory } from "@/lib/docs";

export const metadata: Metadata = {
  title: "Documentation",
  description:
    "FLUX developer documentation: Getting Started, Hardware Builder, Firmware Studio, NVS Security, Widgets, FluxClient SDK, and ESP32 project tutorials.",
};

const QUICK_START_CARDS = [
  {
    href: "/docs/getting-started/introduction-to-flux",
    title: "Getting Started",
    detail: "Beta access, projects, devices, and connecting your first ESP32.",
    icon: BookOpen,
  },
  {
    href: "/docs/hardware-builder/introduction",
    title: "Hardware Builder",
    detail: "Map GPIOs visually with reserved-pin validation and auto-generated firmware.",
    icon: Cpu,
  },
  {
    href: "/docs/security-and-secrets/why-cloud-compilation-rejects-passwords",
    title: "Security & Secrets",
    detail: "Why cloud builds stay secret-free and how local USB writes ESP32 NVS.",
    icon: ShieldCheck,
  },
  {
    href: "/docs/tutorials/two-leds-and-rgb-lighting-studio",
    title: "Project Tutorials",
    detail: "Six practical builds: Dual LED + RGB, DHT sensors, relays, and simulator.",
    icon: Wrench,
  },
];

export default function DocsHomePage() {
  return (
    <DocsShell breadcrumbs={[{ label: "Docs" }]}>
      <div className="space-y-8">
        <header className="border-b border-border pb-6">
          <p className="font-mono text-xs uppercase tracking-wider text-accent-text">
            FLUX Developer Documentation
          </p>
          <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            Where hardware meets software
          </h1>
          <p className="mt-3 text-base leading-7 text-secondary">
            Complete reference across all {ALL_DOCS_ARTICLES.length} articles in{" "}
            {DOCS_CATEGORIES.length} sections — covering ESP32-WROOM onboarding, cloud firmware
            compilation, Web Serial USB flashing, local NVS credential provisioning, widgets, and{" "}
            <strong className="font-semibold text-foreground">FluxClient</strong>.
          </p>
        </header>

        {/* Quick Start Paths */}
        <section aria-labelledby="quick-paths-heading" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <h2 id="quick-paths-heading" className="sr-only">
            Recommended entry points
          </h2>
          {QUICK_START_CARDS.map((card) => {
            const Icon = card.icon;
            return (
              <Link
                key={card.href}
                href={card.href}
                className="group rounded-lg border border-border bg-surface p-4 transition-colors hover:border-brand/50"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-foreground group-hover:text-accent-text">
                    <Icon className="h-4 w-4 text-accent-text" aria-hidden="true" />
                    <span>{card.title}</span>
                  </div>
                  <ArrowRight
                    className="h-3.5 w-3.5 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-accent-text"
                    aria-hidden="true"
                  />
                </div>
                <p className="mt-1.5 text-xs leading-5 text-secondary">{card.detail}</p>
              </Link>
            );
          })}
        </section>

        {/* FluxClient SDK & Virtual Device Simulator Strip (Preserved SDK Distribution Contract) */}
        <section
          aria-labelledby="sdk-and-sim-heading"
          className="grid min-w-0 grid-cols-1 gap-4 rounded-lg border border-border bg-surface p-5 sm:grid-cols-2"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-accent-text">
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Arduino ESP32 SDK</span>
            </div>
            <h2 id="sdk-and-sim-heading" className="mt-1.5 text-base font-semibold text-foreground">
              FluxClient 0.1.0 Library
            </h2>
            <p className="mt-1 text-xs leading-5 text-secondary">
              MIT-licensed ESP32 Arduino library wrapping TLS MQTT, SNTP sync, telemetry batching,
              and command ACKs.
            </p>
            <p className="mt-2 font-mono text-[11px] text-amber-500">
              Library Manager: Pending Indexing
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <a
                href="https://github.com/hashiiym/FluxClient/archive/refs/tags/0.1.0.zip"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 items-center gap-1.5 rounded-md bg-brand px-3 text-xs font-medium text-white hover:bg-brand/90"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Download FluxClient 0.1.0
              </a>
              <Link
                href="/docs/fluxclient-sdk/installation-and-setup"
                className="text-xs font-medium text-secondary underline decoration-border underline-offset-4 hover:text-foreground"
              >
                SDK Reference &rarr;
              </Link>
            </div>
          </div>

          <div className="border-t border-border pt-4 sm:border-l sm:border-t-0 sm:pl-5 sm:pt-0">
            <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-accent-text">
              <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Hardware-Free Testing</span>
            </div>
            <h3 className="mt-1.5 text-base font-semibold text-foreground">
              Virtual Device Simulator
            </h3>
            <p className="mt-1 text-xs leading-5 text-secondary">
              Test datastreams, dashboards, command ACKs, and automation thresholds in real time
              without physical ESP32 hardware.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <Link
                href="/docs/getting-started/simulator-only-quickstart"
                className="inline-flex h-8 items-center rounded-md border border-border bg-elevated px-3 text-xs font-medium text-foreground hover:border-brand/50"
              >
                Simulator Quickstart &rarr;
              </Link>
              <Link
                href="/docs/templates-and-simulator/virtual-devices"
                className="text-xs font-medium text-secondary underline decoration-border underline-offset-4 hover:text-foreground"
              >
                Simulated vs Physical &rarr;
              </Link>
            </div>
          </div>
        </section>

        {/* All 17 Documentation Categories */}
        <section aria-labelledby="all-sections-heading" className="space-y-4">
          <div>
            <h2 id="all-sections-heading" className="font-display text-xl font-semibold text-foreground">
              FLUX Core Setup &amp; Architecture
            </h2>
            <p className="mt-1 text-xs text-secondary">
              Browse all {DOCS_CATEGORIES.length} documentation categories across the workspace, SDK, security model, and reference guides.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {DOCS_CATEGORIES.map((cat) => {
              const articles = getArticlesForCategory(cat.slug);
              return (
                <Link
                  key={cat.slug}
                  href={`/docs/${cat.slug}`}
                  className="flex flex-col justify-between rounded-lg border border-border bg-surface p-4 transition-colors hover:border-brand/50"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-foreground">{cat.title}</h3>
                      <span className="font-mono text-[11px] text-muted">
                        {articles.length} {articles.length === 1 ? "guide" : "guides"}
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-5 text-secondary">{cat.description}</p>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      </div>
    </DocsShell>
  );
}
