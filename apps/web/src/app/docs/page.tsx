import React from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, Download, Lock, Server, ShieldAlert } from "lucide-react";
import { PublicNavbar } from "@/components/landing/public-navbar";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata = {
  title: "Documentation",
  description:
    "FLUX developer guide: multi-tenant IoT platform, ESP32 Arduino SDK (FluxClient), Virtual Simulator, and EMQX TLS setup.",
};

export default function DocsPage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <PublicNavbar />

      <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14">
        <div className="border-b border-border pb-6">
          <Badge variant="brand">Developer Docs</Badge>
          <h1 className="mt-3 font-display text-3xl font-bold tracking-tight sm:text-4xl">
            FLUX Core Setup &amp; Architecture
          </h1>
          <p className="mt-2 text-base text-secondary">
            Step-by-step guide for connecting ESP32 boards via Browser USB Flashing or FluxClient
            0.1.0, testing with the Virtual Simulator, and inspecting traffic in the Console.
          </p>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-6">
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2 text-accent-text">
                <BookOpen className="h-4 w-4" aria-hidden="true" />
                <span className="font-mono text-xs uppercase tracking-wider">01 / Scope</span>
              </div>
              <CardTitle>Platform Architecture &amp; Scope</CardTitle>
              <CardDescription>
                Multi-tenant workspaces, device provisioning, live telemetry ingestion, device
                controls, Studio dashboards, guided USB flashing, and automation rules.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm text-secondary">
              <p>
                <strong className="text-foreground">Available Now:</strong> Guided Setup Wizard
                with Browser USB flashing (`ESP32-WROOM`) &amp; Arduino IDE quickstart, multi-tenant
                projects &amp; RLS, EMQX MQTTS provisioning, datastreams (up to 16/device), sensor
                history + CSV export, Device Controls + ACKs, Dashboard Studio, Developer Console,{" "}
                <code className="rounded bg-elevated px-1.5 py-0.5 font-mono text-xs">
                  FluxClient
                </code>{" "}
                SDK, Virtual Simulator, Automation Rules, and Quota Insights.
              </p>
              <p>
                <strong className="text-foreground">Planned Roadmap:</strong> Secure OTA firmware
                updates and expanded non-ESP32 board targets.
              </p>
              <div className="pt-1">
                <Link
                  href="/app/onboarding"
                  className="inline-flex h-8 items-center rounded-md border border-border bg-elevated px-3 text-xs font-medium text-foreground hover:border-brand/50"
                >
                  Open Guided Device Setup &rarr;
                </Link>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center gap-2 text-accent-text">
                <Lock className="h-4 w-4" aria-hidden="true" />
                <span className="font-mono text-xs uppercase tracking-wider">
                  02 / Auth & Invite Policy
                </span>
              </div>
              <CardTitle>Invite-only onboarding & public signup transition</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm text-secondary">
              <p>
                FLUX is designed as a multi-user public IoT platform, operating in invite-only beta
                to stay within ₹0/month free-tier limits.
              </p>
              <ul className="list-disc space-y-1.5 pl-5">
                <li>
                  Configure Supabase Auth with{" "}
                  <code className="rounded bg-elevated px-1.5 py-0.5 font-mono text-xs">
                    Enable sign ups = OFF
                  </code>{" "}
                  or set{" "}
                  <code className="rounded bg-elevated px-1.5 py-0.5 font-mono text-xs">
                    FLUX_INVITE_CODE
                  </code>{" "}
                  on the server.
                </li>
                <li>
                  Add{" "}
                  <code className="rounded bg-elevated px-1.5 py-0.5 font-mono text-xs">
                    /auth/callback
                  </code>{" "}
                  and{" "}
                  <code className="rounded bg-elevated px-1.5 py-0.5 font-mono text-xs">
                    /reset-password
                  </code>{" "}
                  to Supabase Auth Redirect URLs.
                </li>
                <li>
                  Do not open public signup until custom SMTP, bot protection, and per-tenant
                  quotas are enabled.
                </li>
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center gap-2 text-accent-text">
                <Server className="h-4 w-4" aria-hidden="true" />
                <span className="font-mono text-xs uppercase tracking-wider">
                  03 / Environment Variables
                </span>
              </div>
              <CardTitle>Required configuration (.env.local)</CardTitle>
            </CardHeader>
            <CardContent>
              <pre className="overflow-x-auto rounded-md border border-border bg-elevated p-4 font-mono text-xs text-foreground">
{`NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
NEXT_PUBLIC_APP_URL=http://localhost:3000
FLUX_INVITE_CODE=optional-server-invite-token`}
              </pre>
              <p className="mt-3 text-xs text-muted">
                Never expose <code className="font-mono">SUPABASE_SERVICE_ROLE_KEY</code> or broker
                admin secrets in <code className="font-mono">NEXT_PUBLIC_*</code> variables.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center gap-2 text-accent-text">
                <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                <span className="font-mono text-xs uppercase tracking-wider">
                  04 / Isolated MQTT POC
                </span>
              </div>
              <CardTitle>EMQX Cloud Serverless verification</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm text-secondary">
              <p>
                Use <code className="font-mono text-xs">tools/mqtt-poc/verify-mqtt-poc.mjs</code>{" "}
                against an EMQX Cloud Serverless deployment configured with a strict $0 spend limit.
                The script tests TLS certificate validation, anonymous denial, username-bound ACLs,
                cross-device topic isolation, REST command publish, and credential revocation on{" "}
                <code className="font-mono text-xs">flux/poc/devices/...</code>.
              </p>
              <p>
                Full operator steps are documented in{" "}
                <code className="font-mono text-xs">docs/SETUP.md</code> in the repository.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center gap-2 text-accent-text">
                <BookOpen className="h-4 w-4" aria-hidden="true" />
                <span className="font-mono text-xs uppercase tracking-wider">
                  05 / FLUX Arduino SDK (Beginner Quickstart)
                </span>
              </div>
              <CardTitle>Connect an ESP32 in 5 minutes with FluxClient</CardTitle>
              <CardDescription>
                Zero-copy canonical telemetry, NTP UTC timestamps, TLS root CA verification, and
                automatic command deduplication + ACK emission.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm text-secondary">
              <div className="flex flex-wrap items-center gap-2.5">
                <a
                  href="https://github.com/hashiiym/FluxClient/archive/refs/tags/0.1.0.zip"
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonVariants({ variant: "primary", size: "sm" })}
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Download FluxClient 0.1.0 (.zip)
                </a>
                <a
                  href="https://github.com/hashiiym/FluxClient"
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonVariants({ variant: "secondary", size: "sm" })}
                >
                  GitHub Repository
                </a>
                <Badge variant="warning">Library Manager: Pending Indexing</Badge>
              </div>
              <ol className="list-decimal space-y-1.5 pl-5">
                <li>
                  Register a device in your project and create datastreams (e.g.{" "}
                  <code className="rounded bg-elevated px-1 py-0.5 font-mono text-xs">
                    temperature
                  </code>
                  ,{" "}
                  <code className="rounded bg-elevated px-1 py-0.5 font-mono text-xs">
                    rssi_dbm
                  </code>
                  , and optional command{" "}
                  <code className="rounded bg-elevated px-1 py-0.5 font-mono text-xs">led</code>).
                </li>
                <li>
                  In Arduino IDE choose{" "}
                  <strong>Sketch &rarr; Include Library &rarr; Add .ZIP Library...</strong> using{" "}
                  <code className="font-mono text-xs">FluxClient-0.1.0.zip</code>, and install{" "}
                  <code className="font-mono text-xs">PubSubClient</code> +{" "}
                  <code className="font-mono text-xs">ArduinoJson</code> in Library Manager
                  *(official Library Manager indexing for FluxClient itself is pending submission
                  review)*.
                </li>
                <li>
                  Open <code className="font-mono text-xs">FluxSyntheticQuickstart</code> or{" "}
                  <code className="font-mono text-xs">FluxDhtLedNode</code>, copy{" "}
                  <code className="font-mono text-xs">secrets.example.h</code> to{" "}
                  <code className="font-mono text-xs">secrets.h</code>, and fill Wi-Fi, broker
                  host, Root CA, and device credentials.
                </li>
              </ol>
              <pre className="overflow-x-auto rounded-md border border-border bg-elevated p-4 font-mono text-xs text-foreground">
{`#include <FluxClient.h>
FluxClient flux;

void setup() {
  flux.setPublishInterval(30); // Enforced >= 10s free-tier floor
  flux.onCommand(handleCommand);
  flux.begin(cfg);
}

void loop() {
  flux.loop();
  if (flux.isConnected() && flux.shouldPublishNow()) {
    JsonDocument doc;
    JsonObject values = doc.to<JsonObject>();
    values["temperature"] = 25.4;
    values["rssi_dbm"] = WiFi.RSSI();
    flux.publishBatch(values);
  }
}`}
              </pre>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center gap-2 text-accent-text">
                <Server className="h-4 w-4" aria-hidden="true" />
                <span className="font-mono text-xs uppercase tracking-wider">
                  06 / Virtual Device Simulator
                </span>
              </div>
              <CardTitle>Test telemetry &amp; ACKs without physical hardware</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm text-secondary">
              <p>
                Open any project&apos;s <strong className="text-foreground">Console</strong> tab to
                inspect real-time <code className="font-mono text-xs">events</code> and run
                interactive Virtual Simulator MQTTS bursts, or launch the continuous CLI simulator:
              </p>
              <pre className="overflow-x-auto rounded-md border border-border bg-elevated p-4 font-mono text-xs text-foreground">
{`node tools/device-simulator/flux-simulator.mjs \\
  --device-id <VIRTUAL_DEVICE_UUID> \\
  --username <FLUX_DEV_USERNAME> \\
  --interval 15`}
              </pre>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center gap-2 text-accent-text">
                <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                <span className="font-mono text-xs uppercase tracking-wider">
                  07 / Automation, Schedules &amp; Local Safety
                </span>
              </div>
              <CardTitle>Zero-cost rules, alerts &amp; deterministic quota insights</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm text-secondary">
              <p>
                Telemetry threshold and offline connectivity rules evaluate directly inside
                PostgreSQL triggers (minimum 60s cooldown, 0 extra broker rules or paid AI APIs) and
                deliver real-time alerts into{" "}
                <code className="font-mono text-xs">/app/projects/[id]/automations</code>.
              </p>
              <p>
                <strong className="text-foreground">Safety Policy:</strong> Cloud rules and
                schedules (&ge; 5m interval) are non-safety-critical conveniences; embedded ESP32
                firmware must retain local failsafes offline.
              </p>
            </CardContent>
          </Card>
        </div>

        <div className="mt-10 flex flex-wrap items-center gap-3 border-t border-border pt-6">
          <Link href="/signup" className={buttonVariants({ variant: "primary", size: "md" })}>
            Start building
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
          <Link href="/login" className={buttonVariants({ variant: "secondary", size: "md" })}>
            Sign in to workspace
          </Link>
        </div>
      </main>
    </div>
  );
}
