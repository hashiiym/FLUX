"use client";

import React, { useActionState, useState } from "react";
import { Plus, X } from "lucide-react";
import { createProjectAction } from "@/app/actions/projects";
import type { ActionState } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

const INITIAL_STATE: ActionState = { status: "idle", message: "" };

export function CreateProjectForm({ defaultOpen = false }: { defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const [state, formAction, isPending] = useActionState(createProjectAction, INITIAL_STATE);

  if (!open) {
    return (
      <Button onClick={() => setOpen(true)} size="md">
        <Plus className="h-4 w-4" aria-hidden="true" />
        New project
      </Button>
    );
  }

  return (
    <Card className="border-brand/40">
      <CardHeader className="flex-row items-start justify-between gap-4 pb-3">
        <div>
          <CardTitle>Create a project</CardTitle>
          <CardDescription>
            Creates a tenant-isolated project with atomic owner membership.
          </CardDescription>
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Close new project form"
          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-secondary hover:bg-elevated hover:text-foreground"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </CardHeader>
      <CardContent>
        <form action={formAction} className="space-y-4">
          {state.status === "error" && (
            <div
              role="alert"
              className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              {state.message}
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="project-name" className="block text-xs font-medium text-secondary">
              Project name
            </label>
            <Input
              id="project-name"
              name="name"
              required
              minLength={2}
              maxLength={80}
              placeholder="e.g. Lab Environmental Node"
              disabled={isPending}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="project-description" className="block text-xs font-medium text-secondary">
              Description (optional)
            </label>
            <textarea
              id="project-description"
              name="description"
              rows={3}
              maxLength={500}
              placeholder="Hardware goals, sensor targets, or experiment notes..."
              disabled={isPending}
              className="flex w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50"
            />
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setOpen(false)}
              disabled={isPending}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? "Creating..." : "Create project"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
