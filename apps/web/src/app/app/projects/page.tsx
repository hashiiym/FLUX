import React from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { FolderKanban, Search } from "lucide-react";
import { CreateProjectForm } from "@/components/workspace/create-project-form";
import { listProjectsForUser } from "@/lib/projects-service";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

export const metadata = {
  title: "Projects",
};

interface ProjectsPageProps {
  searchParams: Promise<{ q?: string; status?: string; new?: string }>;
}

export default async function ProjectsPage({ searchParams }: ProjectsPageProps) {
  const params = await searchParams;
  const supabase = await createServerSupabaseClient();
  if (!supabase) redirect("/login?reason=unconfigured");

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/app/projects");

  const q = params.q?.trim() ?? "";
  const statusFilter =
    params.status === "active" || params.status === "archived" ? params.status : "all";

  const result = await listProjectsForUser(supabase, user.id, {
    search: q || undefined,
    status: statusFilter,
  });

  const projects = result.success ? result.data : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
            Projects
          </h1>
          <p className="mt-1 text-sm text-secondary">
            Manage your isolated IoT workspaces, descriptions, and lifecycle status.
          </p>
        </div>
      </div>

      <CreateProjectForm defaultOpen={params.new === "1"} />

      {/* Search & Status Filters */}
      <form method="GET" action="/app/projects" className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
            aria-hidden="true"
          />
          <Input
            name="q"
            defaultValue={q}
            placeholder="Search projects by name..."
            aria-label="Search projects"
            className="pl-9"
          />
        </div>

        <select
          name="status"
          defaultValue={statusFilter}
          aria-label="Filter by project status"
          className="h-9 rounded-md border border-border bg-background px-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-brand"
        >
          <option value="all">All statuses</option>
          <option value="active">Active</option>
          <option value="archived">Archived</option>
        </select>

        <Button type="submit" variant="secondary">
          Filter
        </Button>

        {(q || statusFilter !== "all") && (
          <Link href="/app/projects" className={buttonVariants({ variant: "ghost", size: "md" })}>
            Clear
          </Link>
        )}
      </form>

      {!result.success ? (
        <Card className="border-destructive/40">
          <CardHeader>
            <CardTitle className="text-destructive">Unable to load projects</CardTitle>
            <CardDescription>{result.error.message}</CardDescription>
          </CardHeader>
        </Card>
      ) : projects.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>
              {q || statusFilter !== "all" ? "No matching projects" : "No projects yet"}
            </CardTitle>
            <CardDescription>
              {q || statusFilter !== "all"
                ? "Try adjusting your search query or status filter."
                : "Create a project above to start organizing your hardware builds."}
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((project) => (
            <Link
              key={project.id}
              href={`/app/projects/${project.id}`}
              className="group block rounded-lg focus-visible:outline-2 focus-visible:outline-brand"
            >
              <Card className="h-full transition-colors group-hover:border-brand/50">
                <CardHeader>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <FolderKanban className="h-4 w-4 text-brand" aria-hidden="true" />
                    <Badge variant={project.status === "active" ? "success" : "default"}>
                      {project.status}
                    </Badge>
                  </div>
                  <CardTitle className="truncate">{project.name}</CardTitle>
                  <CardDescription className="line-clamp-2 min-h-[2.5rem]">
                    {project.description || "No description provided."}
                  </CardDescription>
                </CardHeader>
                <CardContent className="pt-0">
                  <p className="font-mono text-[11px] text-muted">
                    Updated {new Date(project.updated_at).toLocaleDateString()}
                  </p>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
