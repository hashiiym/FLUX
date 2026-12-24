import React from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, Cpu, FolderKanban, Plus, ShieldCheck } from "lucide-react";
import { WelcomeTour } from "@/components/onboarding/welcome-tour";
import { getUserOnboardingState } from "@/lib/onboarding-profile";
import { getProjectCountsForUser, listProjectsForUser } from "@/lib/projects-service";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata = {
  title: "Workspace Overview",
};

export default async function WorkspaceOverviewPage() {
  const supabase = await createServerSupabaseClient();
  if (!supabase) redirect("/login?reason=unconfigured");

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/app");

  const [countsResult, recentResult, deviceCountRes, onboardingState] = await Promise.all([
    getProjectCountsForUser(supabase, user.id),
    listProjectsForUser(supabase, user.id, { limit: 5 }),
    supabase
      .from("devices")
      .select("*", { count: "exact", head: true })
      .neq("provisioning_status", "revoked")
      .eq("is_archived", false),
    getUserOnboardingState(supabase, user.id),
  ]);

  const counts = countsResult.success
    ? countsResult.data
    : { total: 0, active: 0, archived: 0 };
  const recentProjects = recentResult.success ? recentResult.data : [];
  const activeDeviceCount = deviceCountRes.count ?? 0;

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
            Workspace Overview
          </h1>
          <p className="mt-1 text-sm text-secondary">
            Your private, RLS-isolated project container on FLUX.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href="/app/onboarding"
            className={buttonVariants({ variant: "secondary", size: "md" })}
          >
            <Cpu className="h-4 w-4" aria-hidden="true" />
            Add device
          </Link>
          <Link
            href="/app/projects?new=1"
            className={buttonVariants({ variant: "primary", size: "md" })}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            New project
          </Link>
        </div>
      </div>

      <WelcomeTour initialState={onboardingState} hasProjects={counts.total > 0} />

      {/* Real Database Counts + Honest Upcoming Module Status */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="font-mono text-xs uppercase tracking-wider">
              Total Projects
            </CardDescription>
            <CardTitle className="font-mono text-2xl">{counts.total}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted">
            Scoped to your user membership
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="font-mono text-xs uppercase tracking-wider">
              Active Projects
            </CardDescription>
            <CardTitle className="font-mono text-2xl text-success">{counts.active}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted">
            {counts.archived} archived
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="font-mono text-xs uppercase tracking-wider">
              Active Devices
            </CardDescription>
            <CardTitle className="font-mono text-2xl text-foreground">
              {activeDeviceCount}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted">
            Scoped to your projects
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="font-mono text-xs uppercase tracking-wider">
              Tenant Security
            </CardDescription>
            <CardTitle className="flex items-center gap-1.5 font-mono text-base text-foreground">
              <ShieldCheck className="h-4 w-4 text-success" aria-hidden="true" />
              RLS Active
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted">
            Owner-isolated database access
          </CardContent>
        </Card>
      </div>

      {/* Onboarding Empty State OR Recent Projects */}
      {counts.total === 0 ? (
        <Card className="blueprint-dots">
          <CardHeader>
            <Badge variant="brand" className="w-fit">
              Getting Started
            </Badge>
            <CardTitle className="mt-2 font-display text-xl">
              Your workspace is clean and ready
            </CardTitle>
            <CardDescription className="max-w-xl">
              New FLUX accounts start with zero sample projects or fabricated telemetry. Create
              your first project to register ESP32 or Virtual Simulator devices, build dashboards,
              and set up automation rules.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-3">
            <Link
              href="/app/onboarding"
              className={buttonVariants({ variant: "primary", size: "md" })}
            >
              Add First Device (Guided)
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              href="/app/projects?new=1"
              className={buttonVariants({ variant: "secondary", size: "md" })}
            >
              Create project manually
            </Link>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader className="flex-row items-center justify-between gap-4">
            <div>
              <CardTitle>Recent projects</CardTitle>
              <CardDescription>Most recently updated projects in your workspace.</CardDescription>
            </div>
            <Link
              href="/app/projects"
              className={buttonVariants({ variant: "ghost", size: "sm" })}
            >
              View all
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </CardHeader>
          <CardContent className="divide-y divide-border p-0">
            {recentProjects.map((project) => (
              <Link
                key={project.id}
                href={`/app/projects/${project.id}`}
                className="flex items-center justify-between gap-4 px-5 py-3.5 transition-colors hover:bg-elevated/60"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <FolderKanban className="h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
                    <span className="truncate text-sm font-medium text-foreground">
                      {project.name}
                    </span>
                    <Badge variant={project.status === "active" ? "success" : "default"}>
                      {project.status}
                    </Badge>
                  </div>
                  {project.description && (
                    <p className="mt-1 truncate text-xs text-secondary">{project.description}</p>
                  )}
                </div>
                <span className="shrink-0 font-mono text-xs text-muted">
                  {new Date(project.updated_at).toLocaleDateString()}
                </span>
              </Link>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
