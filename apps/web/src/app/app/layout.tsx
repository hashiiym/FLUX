import React from "react";
import { redirect } from "next/navigation";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";
import { listProjectsForUser } from "@/lib/projects-service";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    redirect("/login?reason=unconfigured");
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login?next=/app");
  }

  const [{ data: profile }, projectsRes] = await Promise.all([
    supabase
      .from("profiles")
      .select("display_name")
      .eq("id", user.id)
      .maybeSingle(),
    listProjectsForUser(supabase, user.id, { limit: 30 }),
  ]);

  const email = user.email ?? "unknown@flux.local";
  const displayName =
    profile?.display_name?.trim() ||
    (typeof user.user_metadata?.display_name === "string"
      ? user.user_metadata.display_name
      : "") ||
    email.split("@")[0] ||
    "Maker";

  const projects = (projectsRes.success ? projectsRes.data : []).map((p) => ({
    id: p.id,
    name: p.name,
    status: p.status,
  }));

  return (
    <WorkspaceShell displayName={displayName} email={email} projects={projects}>
      {children}
    </WorkspaceShell>
  );
}
