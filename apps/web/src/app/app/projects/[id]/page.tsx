import React from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, Code2, Cpu, GitBranch, History, Layers, LayoutGrid, Sliders, Terminal, Zap } from "lucide-react";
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
            </div>
            <p className="mt-1 font-mono text-xs text-muted">ID: {project.id}</p>
          </div>

          <div className="font-mono text-xs text-muted">
            Created {new Date(project.created_at).toLocaleDateString()} · Updated{" "}
            {new Date(project.updated_at).toLocaleDateString()}
          </div>
        </div>
      </div>

      <ProjectDetailControls project={project} />

      <section aria-label="Project workspace tools" className="space-y-3 border-t border-border pt-5">
        <h2 className="font-mono text-xs uppercase tracking-wider text-secondary">
          Project Workspace
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Link href={`/app/projects/${project.id}/devices`} className="group block">
            <Card className="h-full transition-colors group-hover:border-brand/50">
              <CardHeader className="p-4">
                <Cpu className="mb-1 h-4 w-4 text-brand" aria-hidden="true" />
                <CardTitle className="text-sm">Devices</CardTitle>
                <CardDescription className="text-xs">
                  Register hardware nodes, inspect connectivity, and manage credentials.
                </CardDescription>
              </CardHeader>
            </Card>
          </Link>

          <Link href={`/app/projects/${project.id}/datastreams`} className="group block">
            <Card className="h-full transition-colors group-hover:border-brand/50">
              <CardHeader className="p-4">
                <GitBranch className="mb-1 h-4 w-4 text-brand" aria-hidden="true" />
                <CardTitle className="text-sm">Datastreams</CardTitle>
                <CardDescription className="text-xs">
                  Define typed channels, units, and limits.
                </CardDescription>
              </CardHeader>
            </Card>
          </Link>

          <Link href={`/app/projects/${project.id}/dashboards`} className="group block">
            <Card className="h-full transition-colors group-hover:border-brand/50">
              <CardHeader className="p-4">
                <LayoutGrid className="mb-1 h-4 w-4 text-brand" aria-hidden="true" />
                <CardTitle className="text-sm">Dashboards</CardTitle>
                <CardDescription className="text-xs">
                  Monitor live sensors and control connected hardware.
                </CardDescription>
              </CardHeader>
            </Card>
          </Link>

          <Link href={`/app/projects/${project.id}/automations`} className="group block">
            <Card className="h-full transition-colors group-hover:border-brand/50">
              <CardHeader className="p-4">
                <Zap className="mb-1 h-4 w-4 text-brand" aria-hidden="true" />
                <CardTitle className="text-sm">Automations</CardTitle>
                <CardDescription className="text-xs">
                  Threshold triggers, actuator actions, and alerts.
                </CardDescription>
              </CardHeader>
            </Card>
          </Link>

          <Link href={`/app/projects/${project.id}/hardware`} className="group block">
            <Card className="h-full transition-colors group-hover:border-brand/50">
              <CardHeader className="p-4">
                <Sliders className="mb-1 h-4 w-4 text-brand" aria-hidden="true" />
                <CardTitle className="text-sm">Hardware Builder</CardTitle>
                <CardDescription className="text-xs">
                  Map ESP32 GPIO pins to relays, LEDs, and sensors.
                </CardDescription>
              </CardHeader>
            </Card>
          </Link>

          <Link href={`/app/projects/${project.id}/firmware`} className="group block">
            <Card className="h-full transition-colors group-hover:border-brand/50">
              <CardHeader className="p-4">
                <Code2 className="mb-1 h-4 w-4 text-brand" aria-hidden="true" />
                <CardTitle className="text-sm">Firmware Studio</CardTitle>
                <CardDescription className="text-xs">
                  Write, compile, monitor serial, and upload ESP32 sketches.
                </CardDescription>
              </CardHeader>
            </Card>
          </Link>

          <Link href={`/app/projects/${project.id}/templates`} className="group block">
            <Card className="h-full transition-colors group-hover:border-brand/50">
              <CardHeader className="p-4">
                <Layers className="mb-1 h-4 w-4 text-brand" aria-hidden="true" />
                <CardTitle className="text-sm">Templates</CardTitle>
                <CardDescription className="text-xs">
                  Deploy reusable device and dashboard blueprints.
                </CardDescription>
              </CardHeader>
            </Card>
          </Link>

          <Link href={`/app/projects/${project.id}/telemetry`} className="group block">
            <Card className="h-full transition-colors group-hover:border-brand/50">
              <CardHeader className="p-4">
                <History className="mb-1 h-4 w-4 text-brand" aria-hidden="true" />
                <CardTitle className="text-sm">Data Explorer</CardTitle>
                <CardDescription className="text-xs">
                  Query historical sensor batches and export CSV.
                </CardDescription>
              </CardHeader>
            </Card>
          </Link>

          <Link href={`/app/projects/${project.id}/console`} className="group block">
            <Card className="h-full transition-colors group-hover:border-brand/50">
              <CardHeader className="p-4">
                <Terminal className="mb-1 h-4 w-4 text-brand" aria-hidden="true" />
                <CardTitle className="text-sm">Developer Console</CardTitle>
                <CardDescription className="text-xs">
                  Inspect event logs, ACKs, and test with virtual devices.
                </CardDescription>
              </CardHeader>
            </Card>
          </Link>
        </div>
      </section>
    </div>
  );
}
