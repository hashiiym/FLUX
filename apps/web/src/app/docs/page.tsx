import React from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, Lock, Server, ShieldAlert } from "lucide-react";
import { PublicNavbar } from "@/components/landing/public-navbar";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata = {
  title: "Documentation",
  description: "Getting started with FLUX Phase 01 architecture, setup, auth, and MQTT POC.",
};

export default function DocsPage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <PublicNavbar />

      <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14">
        <div className="border-b border-border pb-6">
          <Badge variant="brand">Phase 01 Documentation</Badge>
          <h1 className="mt-3 font-display text-3xl font-bold tracking-tight sm:text-4xl">
            FLUX Core Setup & Architecture
          </h1>
          <p className="mt-2 text-base text-secondary">
            Technical reference for Phase 01: multi-tenant authentication, PostgreSQL Row Level
            Security, environment variables, and the isolated EMQX Serverless MQTT proof of concept.
          </p>
        </div>

        <div className="mt-8 grid gap-6">
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2 text-accent-text">
                <BookOpen className="h-4 w-4" aria-hidden="true" />
                <span className="font-mono text-xs uppercase tracking-wider">01 / Scope</span>
              </div>
              <CardTitle>What is live in Phase 01</CardTitle>
              <CardDescription>
                Phase 01 delivers the public landing experience, Supabase SSR authentication,
                multi-user workspaces, project CRUD, strict RLS isolation, and isolated MQTT
                broker validation.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm text-secondary">
              <p>
                <strong className="text-foreground">Implemented:</strong> Landing page, Dark/Light
                themes, invite-only onboarding, email verification, password reset, protected{" "}
                <code className="rounded bg-elevated px-1.5 py-0.5 font-mono text-xs">/app</code>{" "}
                workspace, project creation/search/rename/description/archive/delete, and typed RLS
                migrations.
              </p>
              <p>
                <strong className="text-foreground">Upcoming (Phase 02+):</strong> Device
                provisioning, datastreams, live telemetry ingestion, charts, remote actuator
                commands, and Dashboard Studio.
              </p>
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
                during Phase 01 to stay within ₹0/month free-tier limits.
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
