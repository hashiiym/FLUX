import React from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { DeveloperConsoleView } from "@/components/console/developer-console-view";
import { ProjectSubnav } from "@/components/devices/project-subnav";
import { listProjectEvents } from "@/lib/events-service";
import { getProjectByIdForUser } from "@/lib/projects-service";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const metadata = {
  title: "Developer Console",
};

interface ProjectConsolePageProps {
  params: Promise<{ id: string }>;
}

export default async function ProjectConsolePage({ params }: ProjectConsolePageProps) {
  const { id } = await params;
  const supabase = await createServerSupabaseClient();
  if (!supabase) redirect("/login?reason=unconfigured");

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=/app/projects/${id}/console`);

  const [projectRes, eventsRes] = await Promise.all([
    getProjectByIdForUser(supabase, id),
    listProjectEvents(supabase, id, { limit: 80 }),
  ]);

  if (!projectRes.success || !eventsRes.success) {
    notFound();
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          href={`/app/projects/${id}`}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-secondary hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to {projectRes.data.name}
        </Link>
        <h1 className="mt-2 font-display text-2xl font-bold tracking-tight">
          {projectRes.data.name}
        </h1>
      </div>

      <ProjectSubnav projectId={id} />

      <DeveloperConsoleView initialData={eventsRes.data} />
    </div>
  );
}
