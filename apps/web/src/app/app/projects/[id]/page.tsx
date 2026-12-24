import React from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, Code2, Compass, Cpu, GitBranch, History, Layers, LayoutGrid, Terminal, Zap } from "lucide-react";
import { ProjectSubnav } from "@/components/devices/project-subnav";
import { ProjectDetailControls } from "@/components/workspace/project-detail-controls";
import { getProjectByIdForUser } from "@/lib/projects-service";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata = {
  title: "Project Details",
};

interface ProjectDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function ProjectDetailPage({ params }: ProjectDetailPageProps) {
  const { id } = await params;
  const supabase = await createServerSupabaseClient();
  if (!supabase) redirect("/login?reason=unconfigured");

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=/app/projects/${id}`);

  const result = await getProjectByIdForUser(supabase, id);
  if (!result.success) {
    notFound();
  }

  const project = result.data;

  return (
    <div className="space-y-8">
      <div>
        <Link
          href="/app/projects"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-secondary hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to projects
        </Link>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
                {project.name}
              </h1>
              <Badge variant={project.status === "active" ? "success" : "default"}>
                {project.status}
              </Badge>
              <Badge variant="brand">Owner</Badge>
            </div>
            <p className="mt-1 font-mono text-xs text-muted">ID: {project.id}</p>
          </div>

          <div className="font-mono text-xs text-muted">
            Created {new Date(project.created_at).toLocaleDateString()} · Updated{" "}
            {new Date(project.updated_at).toLocaleDateString()}
          </div>
        </div>
      </div>

      <ProjectSubnav projectId={project.id} />

      <ProjectDetailControls project={project} />

      <section aria-label="Project modules" className="space-y-3 border-t border-border pt-6">
        <h2 className="font-mono text-xs uppercase tracking-wider text-secondary">
          Project Modules
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Link href={`/app/projects/${project.id}/onboarding`} className="group block">
            <Card className="h-full border-brand/40 transition-colors group-hover:border-brand">
              <CardHeader>
                <div className="mb-1 flex items-center justify-between">
                  <Compass className="h-4 w-4 text-brand" aria-hidden="true" />
                  <Badge variant="brand">Guided</Badge>
                </div>
                <CardTitle className="text-sm">Setup Wizard</CardTitle>
                <CardDescription className="text-xs">
                  Flash ESP32-WROOM over USB or set up FluxClient SDK step-by-step.
                </CardDescription>
              </CardHeader>
            </Card>
          </Link>

          <Link href={`/app/projects/${project.id}/devices`} className="group block">
            <Card className="h-full transition-colors group-hover:border-brand/50">
              <CardHeader>
                <div className="mb-1 flex items-center justify-between">
                  <Cpu className="h-4 w-4 text-brand" aria-hidden="true" />
                  <Badge variant="success">Hardware</Badge>
                </div>
                <CardTitle className="text-sm">Devices</CardTitle>
                <CardDescription className="text-xs">
                  Register ESP32 hardware, verify broker ACLs, and view live status.
                </CardDescription>
              </CardHeader>
            </Card>
          </Link>

          <Link href={`/app/projects/${project.id}/datastreams`} className="group block">
            <Card className="h-full transition-colors group-hover:border-brand/50">
              <CardHeader>
                <div className="mb-1 flex items-center justify-between">
                  <GitBranch className="h-4 w-4 text-brand" aria-hidden="true" />
                  <Badge variant="success">Channels</Badge>
                </div>
                <CardTitle className="text-sm">Datastreams</CardTitle>
                <CardDescription className="text-xs">
                  Configure typed channels, units, and numeric bounds (up to 16/device).
                </CardDescription>
              </CardHeader>
            </Card>
          </Link>

          <Link href={`/app/projects/${project.id}/dashboards`} className="group block">
            <Card className="h-full transition-colors group-hover:border-brand/50">
              <CardHeader>
                <div className="mb-1 flex items-center justify-between">
                  <LayoutGrid className="h-4 w-4 text-brand" aria-hidden="true" />
                  <Badge variant="success">Views</Badge>
                </div>
                <CardTitle className="text-sm">Dashboards</CardTitle>
                <CardDescription className="text-xs">
                  Monitor sensor history charts and use remote device controls.
                </CardDescription>
              </CardHeader>
            </Card>
          </Link>

          <Link href={`/app/projects/${project.id}/firmware`} className="group block">
            <Card className="h-full transition-colors group-hover:border-brand/50">
              <CardHeader>
                <div className="mb-1 flex items-center justify-between">
                  <Code2 className="h-4 w-4 text-brand" aria-hidden="true" />
                  <Badge variant="success">Studio</Badge>
                </div>
                <CardTitle className="text-sm">Firmware Studio</CardTitle>
                <CardDescription className="text-xs">
                  Edit sketches, compile locally with Arduino CLI, monitor serial, or flash via USB.
                </CardDescription>
              </CardHeader>
            </Card>
          </Link>

          <Link href={`/app/projects/${project.id}/templates`} className="group block">
            <Card className="h-full transition-colors group-hover:border-brand/50">
              <CardHeader>
                <div className="mb-1 flex items-center justify-between">
                  <Layers className="h-4 w-4 text-brand" aria-hidden="true" />
                  <Badge variant="success">Blueprints</Badge>
                </div>
                <CardTitle className="text-sm">Device Templates</CardTitle>
                <CardDescription className="text-xs">
                  Reuse starter or custom sensor, RGB, and automation device blueprints.
                </CardDescription>
              </CardHeader>
            </Card>
          </Link>

          <Link href={`/app/projects/${project.id}/telemetry`} className="group block">
            <Card className="h-full transition-colors group-hover:border-brand/50">
              <CardHeader>
                <div className="mb-1 flex items-center justify-between">
                  <History className="h-4 w-4 text-brand" aria-hidden="true" />
                  <Badge variant="success">Data</Badge>
                </div>
                <CardTitle className="text-sm">Sensor Explorer</CardTitle>
                <CardDescription className="text-xs">
                  Inspect 1H/24H/7D batches, summary stats, and export CSV files.
                </CardDescription>
              </CardHeader>
            </Card>
          </Link>

          <Link href={`/app/projects/${project.id}/console`} className="group block">
            <Card className="h-full transition-colors group-hover:border-brand/50">
              <CardHeader>
                <div className="mb-1 flex items-center justify-between">
                  <Terminal className="h-4 w-4 text-brand" aria-hidden="true" />
                  <Badge variant="success">Logs</Badge>
                </div>
                <CardTitle className="text-sm">Developer Console</CardTitle>
                <CardDescription className="text-xs">
                  Inspect live event logs, ACKs, and run Virtual Simulator bursts.
                </CardDescription>
              </CardHeader>
            </Card>
          </Link>

          <Link href={`/app/projects/${project.id}/automations`} className="group block">
            <Card className="h-full transition-colors group-hover:border-brand/50">
              <CardHeader>
                <div className="mb-1 flex items-center justify-between">
                  <Zap className="h-4 w-4 text-brand" aria-hidden="true" />
                  <Badge variant="success">Rules</Badge>
                </div>
                <CardTitle className="text-sm">Automations &amp; Alerts</CardTitle>
                <CardDescription className="text-xs">
                  Threshold rules, offline alerts, safety-guarded schedules, and quota insights.
                </CardDescription>
              </CardHeader>
            </Card>
          </Link>
        </div>
      </section>
    </div>
  );
}
