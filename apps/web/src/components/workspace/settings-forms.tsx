"use client";

import React, { useActionState } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { updateProfileAction, type ActionState } from "@/app/actions/auth";
import { useTheme, type ThemePreference } from "@/components/theme-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const INITIAL_STATE: ActionState = { status: "idle", message: "" };

const THEME_OPTIONS: { value: ThemePreference; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { value: "dark", label: "Dark (Default)", icon: Moon },
  { value: "light", label: "Light", icon: Sun },
  { value: "system", label: "System", icon: Monitor },
];

export function SettingsForms({
  initialDisplayName,
  email,
  userId,
}: {
  initialDisplayName: string;
  email: string;
  userId: string;
}) {
  const [state, formAction, isPending] = useActionState(updateProfileAction, INITIAL_STATE);
  const { theme, setTheme } = useTheme();

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <Card className="lg:col-span-6">
        <CardHeader>
          <CardTitle>Profile</CardTitle>
          <CardDescription>
            Your display name is scoped to your account profile under RLS.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form action={formAction} className="space-y-4">
            {state.status !== "idle" && (
              <div
                role={state.status === "error" ? "alert" : "status"}
                className={
                  state.status === "error"
                    ? "rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
                    : "rounded-md border border-success/40 bg-success/10 px-3 py-2 text-xs text-success"
                }
              >
                {state.message}
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="settings-display-name" className="block text-xs font-medium text-secondary">
                Display name
              </label>
              <Input
                id="settings-display-name"
                name="displayName"
                defaultValue={initialDisplayName}
                required
                minLength={2}
                maxLength={80}
                disabled={isPending}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="settings-email" className="block text-xs font-medium text-secondary">
                Email address
              </label>
              <Input id="settings-email" value={email} disabled readOnly />
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-secondary">Account ID</span>
              <p className="rounded-md border border-border bg-elevated px-3 py-2 font-mono text-xs text-secondary break-all">
                {userId}
              </p>
            </div>

            <Button type="submit" disabled={isPending}>
              {isPending ? "Saving..." : "Save profile"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <div className="space-y-6 lg:col-span-6">
        <Card>
          <CardHeader>
            <CardTitle>Appearance</CardTitle>
            <CardDescription>
              Switch between Industrial Dark (default) and accessible Light mode.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Theme preference">
              {THEME_OPTIONS.map((option) => {
                const Icon = option.icon;
                const selected = theme === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setTheme(option.value)}
                    className={cn(
                      "flex flex-col items-center justify-center gap-2 rounded-md border p-3 text-xs font-medium transition-colors",
                      selected
                        ? "border-brand bg-brand/10 text-foreground"
                        : "border-border bg-background text-secondary hover:bg-elevated hover:text-foreground"
                    )}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    <span>{option.label}</span>
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Account deletion</CardTitle>
            <CardDescription>
              Self-service account deletion is pending safe cascading device and telemetry cleanup
              rules in a later phase. Contact your deployment administrator for manual removal.
            </CardDescription>
          </CardHeader>
        </Card>
      </div>
    </div>
  );
}
