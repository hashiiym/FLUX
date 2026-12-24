"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Copy, LayoutGrid, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { DashboardRow } from "@/types/database";

interface ProjectDashboardsViewProps {
  projectId: string;
  projectArchived: boolean;
  initialDashboards: DashboardRow[];
}

export function ProjectDashboardsView({
  projectId,
  projectArchived,
  initialDashboards,
}: ProjectDashboardsViewProps) {
  const router = useRouter();
  const [dashboards, setDashboards] = useState<DashboardRow[]>(initialDashboards);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/projects/${projectId}/dashboards`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, description }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.error?.message || "Failed to create dashboard.");
        return;
      }
      setDashboards((prev) => [json.data as DashboardRow, ...prev]);
      setName("");
      setDescription("");
      router.refresh();
    } catch {
      setError("Network error while creating dashboard.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDuplicate(dashboardId: string) {
    setError(null);
    const res = await fetch(
      `/api/v1/projects/${projectId}/dashboards/${dashboardId}/duplicate`,
      { method: "POST" }
    );
    const json = await res.json();
    if (!res.ok || !json.success) {
      setError(json.error?.message || "Could not duplicate dashboard.");
      return;
    }
    setDashboards((prev) => [json.data as DashboardRow, ...prev]);
    router.refresh();
  }

  async function handleDelete(dashboardId: string) {
    const res = await fetch(`/api/v1/projects/${projectId}/dashboards/${dashboardId}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setDashboards((prev) => prev.filter((d) => d.id !== dashboardId));
      router.refresh();
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-xl font-bold tracking-tight">
            Dashboards
          </h2>
          <p className="mt-1 text-sm text-secondary">
            Live sensor charts and device controls ({dashboards.length}/5 per project).
          </p>
        </div>
      </div>

      {!projectArchived && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">Create Monitoring Dashboard</CardTitle>
            <CardDescription className="text-xs">
              Organize live telemetry trends and command controls for this project&apos;s devices.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreate} className="grid gap-3 sm:grid-cols-3">
              {error && (
                <div
                  role="alert"
                  className="sm:col-span-3 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
                >
                  {error}
                </div>
              )}

              <div className="space-y-1">
                <label htmlFor="dash-name" className="block text-xs font-medium text-secondary">
                  Dashboard name
                </label>
                <Input
                  id="dash-name"
                  required
                  minLength={2}
                  maxLength={80}
                  placeholder="e.g. Lab Bench Monitor"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  disabled={submitting || dashboards.length >= 5}
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="dash-desc" className="block text-xs font-medium text-secondary">
                  Description (optional)
                </label>
                <Input
                  id="dash-desc"
                  maxLength={240}
                  placeholder="Temperature, humidity, and LED control"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  disabled={submitting || dashboards.length >= 5}
                />
              </div>

              <div className="flex items-end">
                <Button
                  type="submit"
                  disabled={submitting || dashboards.length >= 5}
                  className="w-full sm:w-auto"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  {submitting ? "Creating..." : "Create dashboard"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {dashboards.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">No monitoring dashboards yet</CardTitle>
            <CardDescription className="text-xs">
              Create your first dashboard above, or open any registered device directly from
              the Devices tab for live readings and controls.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {dashboards.map((dash) => (
            <Card key={dash.id} className="flex flex-col justify-between">
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <LayoutGrid className="h-4 w-4 text-brand" aria-hidden="true" />
                  <Badge variant="success">Active</Badge>
                </div>
                <CardTitle className="text-base">{dash.name}</CardTitle>
                <CardDescription className="text-xs">
                  {dash.description || "Sensor history charts and device controls."}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex items-center justify-between gap-2 border-t border-border pt-3">
                <Link
                  href={`/app/projects/${projectId}/dashboards/${dash.id}`}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand hover:underline"
                >
                  Open monitor
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
                {!projectArchived && (
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={dashboards.length >= 5}
                      aria-label={`Duplicate ${dash.name}`}
                      onClick={() => void handleDuplicate(dash.id)}
                    >
                      <Copy className="h-3.5 w-3.5 text-secondary hover:text-foreground" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label={`Delete ${dash.name}`}
                      onClick={() => void handleDelete(dash.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-muted hover:text-destructive" />
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
