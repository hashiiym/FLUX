"use client";

import React, { useActionState, useState, useTransition } from "react";
import { Archive, RotateCcw, Trash2 } from "lucide-react";
import type { ActionState } from "@/app/actions/auth";
import {
  deleteProjectAction,
  toggleProjectArchiveAction,
  updateProjectAction,
} from "@/app/actions/projects";
import type { ProjectRow } from "@/types/database";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

const INITIAL_STATE: ActionState = { status: "idle", message: "" };

export function ProjectDetailControls({ project }: { project: ProjectRow }) {
  const [updateState, updateFormAction, isUpdating] = useActionState(
    updateProjectAction,
    INITIAL_STATE
  );
  const [deleteState, deleteFormAction, isDeleting] = useActionState(
    deleteProjectAction,
    INITIAL_STATE
  );
  const [archiveFeedback, setArchiveFeedback] = useState<ActionState>(INITIAL_STATE);
  const [isArchiving, startArchiveTransition] = useTransition();
  const [deleteInput, setDeleteInput] = useState("");

  const isArchived = project.status === "archived";
  const canConfirmDelete = deleteInput.trim() === project.name.trim();

  function handleArchiveToggle() {
    startArchiveTransition(async () => {
      const result = await toggleProjectArchiveAction(
        project.id,
        isArchived ? "active" : "archived"
      );
      setArchiveFeedback(result);
    });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Rename & Description */}
      <Card className="lg:col-span-7">
        <CardHeader>
          <CardTitle>Project configuration</CardTitle>
          <CardDescription>
            Update the project name and description. Changes are protected by owner-only RLS.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form action={updateFormAction} className="space-y-4">
            <input type="hidden" name="projectId" value={project.id} />

            {updateState.status !== "idle" && (
              <div
                role={updateState.status === "error" ? "alert" : "status"}
                className={
                  updateState.status === "error"
                    ? "rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
                    : "rounded-md border border-success/40 bg-success/10 px-3 py-2 text-xs text-success"
                }
              >
                {updateState.message}
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="edit-project-name" className="block text-xs font-medium text-secondary">
                Project name
              </label>
              <Input
                id="edit-project-name"
                name="name"
                required
                minLength={2}
                maxLength={80}
                defaultValue={project.name}
                disabled={isUpdating}
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="edit-project-description"
                className="block text-xs font-medium text-secondary"
              >
                Description
              </label>
              <textarea
                id="edit-project-description"
                name="description"
                rows={4}
                maxLength={500}
                defaultValue={project.description}
                disabled={isUpdating}
                className="flex w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50"
              />
            </div>

            <Button type="submit" disabled={isUpdating}>
              {isUpdating ? "Saving..." : "Save changes"}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Lifecycle: Archive & Confirmed Delete */}
      <div className="space-y-6 lg:col-span-5">
        <Card>
          <CardHeader>
            <CardTitle>{isArchived ? "Restore project" : "Archive project"}</CardTitle>
            <CardDescription>
              {isArchived
                ? "Restore this project to active status in your workspace."
                : "Archived projects are read-only for future device control operations."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {archiveFeedback.status !== "idle" && (
              <div
                role={archiveFeedback.status === "error" ? "alert" : "status"}
                className={
                  archiveFeedback.status === "error"
                    ? "rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
                    : "rounded-md border border-success/40 bg-success/10 px-3 py-2 text-xs text-success"
                }
              >
                {archiveFeedback.message}
              </div>
            )}
            <Button
              type="button"
              variant="secondary"
              onClick={handleArchiveToggle}
              disabled={isArchiving}
            >
              {isArchived ? (
                <>
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  {isArchiving ? "Restoring..." : "Restore project"}
                </>
              ) : (
                <>
                  <Archive className="h-4 w-4" aria-hidden="true" />
                  {isArchiving ? "Archiving..." : "Archive project"}
                </>
              )}
            </Button>
          </CardContent>
        </Card>

        <Card className="border-destructive/40">
          <CardHeader>
            <CardTitle className="text-destructive">Delete project</CardTitle>
            <CardDescription>
              Permanently deletes this project and its membership records. This action cannot be
              undone.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form action={deleteFormAction} className="space-y-3">
              <input type="hidden" name="projectId" value={project.id} />
              <input type="hidden" name="expectedName" value={project.name} />

              {deleteState.status === "error" && (
                <div
                  role="alert"
                  className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
                >
                  {deleteState.message}
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="confirm-delete-name"
                  className="block text-xs text-secondary"
                >
                  Type <strong className="font-mono text-foreground">{project.name}</strong> to
                  confirm:
                </label>
                <Input
                  id="confirm-delete-name"
                  name="confirmation"
                  value={deleteInput}
                  onChange={(e) => setDeleteInput(e.target.value)}
                  placeholder={project.name}
                  autoComplete="off"
                  disabled={isDeleting}
                />
              </div>

              <Button
                type="submit"
                variant="destructive"
                disabled={!canConfirmDelete || isDeleting}
                className="w-full"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                {isDeleting ? "Deleting..." : "Delete project permanently"}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
