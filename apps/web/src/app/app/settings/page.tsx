import React from "react";
import { redirect } from "next/navigation";
import { SettingsForms } from "@/components/workspace/settings-forms";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const metadata = {
  title: "Settings",
};

export default async function SettingsPage() {
  const supabase = await createServerSupabaseClient();
  if (!supabase) redirect("/login?reason=unconfigured");

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/app/settings");

  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name")
    .eq("id", user.id)
    .maybeSingle();

  const email = user.email ?? "unknown@flux.local";
  const displayName =
    profile?.display_name?.trim() ||
    (typeof user.user_metadata?.display_name === "string"
      ? user.user_metadata.display_name
      : "") ||
    email.split("@")[0] ||
    "Maker";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
          Account & Workspace Settings
        </h1>
        <p className="mt-1 text-sm text-secondary">
          Manage your profile identity, theme preference, and session controls.
        </p>
      </div>

      <SettingsForms
        initialDisplayName={displayName}
        email={email}
        userId={user.id}
      />
    </div>
  );
}
