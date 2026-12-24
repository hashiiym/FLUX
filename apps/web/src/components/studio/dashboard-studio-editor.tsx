"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  GripVertical,
  Plus,
  Save,
  Trash2,
} from "lucide-react";
import { WidgetRenderer, type WidgetRuntimeContext } from "@/components/studio/widget-renderer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  BETA_MAX_WIDGETS_PER_DASHBOARD,
  WIDGET_LABELS,
  WIDGET_TYPES,
  validateWidgetCompatibility,
} from "@/lib/phase04-validation";
import type {
  DashboardRow,
  DatastreamRow,
  DeviceRow,
  DeviceStateRow,
  Json,
  WidgetRow,
  WidgetType,
} from "@/types/database";
import { cn } from "@/lib/utils";

interface StudioDraftWidget {
  clientId: string;
  id?: string;
  widget_type: WidgetType;
  title: string;
  bindings: {
    device_id: string | null;
    datastream_id: string | null;
  };
  config: Record<string, unknown>;
  layout: { w: number; h: number };
}

interface DashboardStudioEditorProps {
  projectId: string;
  dashboard: DashboardRow;
  initialWidgets: WidgetRow[];
  devices: DeviceRow[];
  datastreams: DatastreamRow[];
  states: DeviceStateRow[];
}

function toDraft(w: WidgetRow): StudioDraftWidget {
  const b = (w.bindings ?? {}) as { device_id?: string | null; datastream_id?: string | null };
  const l = (w.layout ?? {}) as { w?: number; h?: number };
  return {
    clientId: w.id,
    id: w.id,
    widget_type: w.widget_type,
    title: w.title,
    bindings: {
      device_id: b.device_id ?? null,
      datastream_id: b.datastream_id ?? null,
    },
    config: ((w.config ?? {}) as Record<string, unknown>) || {},
    layout: {
      w: Math.min(4, Math.max(1, Number(l.w) || 1)),
      h: Math.min(2, Math.max(1, Number(l.h) || 1)),
    },
  };
}

export function DashboardStudioEditor({
  projectId,
  dashboard,
  initialWidgets,
  devices,
  datastreams,
  states,
}: DashboardStudioEditorProps) {
  const router = useRouter();
  const [widgets, setWidgets] = useState<StudioDraftWidget[]>(() =>
    initialWidgets.map(toDraft)
  );
  const [selectedClientId, setSelectedClientId] = useState<string | null>(
    initialWidgets[0]?.id ?? null
  );
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const selectedWidget = useMemo(
    () => widgets.find((w) => w.clientId === selectedClientId) ?? null,
    [widgets, selectedClientId]
  );

  const deviceMap = useMemo(() => new Map(devices.map((d) => [d.id, d])), [devices]);
  const datastreamMap = useMemo(
    () => new Map(datastreams.map((ds) => [ds.id, ds])),
    [datastreams]
  );
  const stateMap = useMemo(() => {
    const m = new Map<string, DeviceStateRow>();
    for (const s of states) m.set(`${s.device_id}:${s.datastream_id}`, s);
    return m;
  }, [states]);

  function addWidget(type: WidgetType) {
    if (widgets.length >= BETA_MAX_WIDGETS_PER_DASHBOARD) return;
    const defaultDeviceId = devices[0]?.id ?? null;
    const compatibleStream = defaultDeviceId
      ? datastreams.find((ds) => {
          if (ds.device_id !== defaultDeviceId) return false;
          return validateWidgetCompatibility(type, defaultDeviceId, ds).ok;
        })
      : undefined;

    const clientId =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `w-${Date.now()}`;

    const next: StudioDraftWidget = {
      clientId,
      widget_type: type,
      title: WIDGET_LABELS[type],
      bindings: {
        device_id: type === "text" ? null : defaultDeviceId,
        datastream_id:
          type === "status" || type === "terminal" || type === "text"
            ? null
            : (compatibleStream?.id ?? null),
      },
      config: type === "text" ? { note: "Studio status note" } : {},
      layout: {
        w: type === "line_chart" || type === "terminal" ? 2 : 1,
        h: 1,
      },
    };

    setWidgets((prev) => [...prev, next]);
    setSelectedClientId(clientId);
    setDirty(true);
    setFeedback(null);
  }

  function updateSelected(updater: (curr: StudioDraftWidget) => StudioDraftWidget) {
    if (!selectedClientId) return;
    setWidgets((prev) => prev.map((w) => (w.clientId === selectedClientId ? updater(w) : w)));
    setDirty(true);
    setFeedback(null);
  }

  function moveWidget(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= widgets.length) return;
    setWidgets((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item!);
      return copy;
    });
    setDirty(true);
  }

  function removeWidget(clientId: string) {
    setWidgets((prev) => prev.filter((w) => w.clientId !== clientId));
    if (selectedClientId === clientId) setSelectedClientId(null);
    setDirty(true);
  }

  async function handleSave() {
    setSaving(true);
    setFeedback(null);
    try {
      const payload = widgets.map((w) => ({
        ...(w.id ? { id: w.id } : {}),
        widget_type: w.widget_type,
        title: w.title,
        bindings: w.bindings,
        config: w.config,
        layout: w.layout,
      }));

      const res = await fetch(
        `/api/v1/projects/${projectId}/dashboards/${dashboard.id}/widgets`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setFeedback({
          ok: false,
          text: json.error?.message || "Failed to save dashboard layout.",
        });
        return;
      }

      const saved = (json.data as WidgetRow[]).map(toDraft);
      setWidgets(saved);
      setDirty(false);
      setFeedback({ ok: true, text: "Studio layout saved to database." });
      router.refresh();
    } catch {
      setFeedback({ ok: false, text: "Network error while saving layout." });
    } finally {
      setSaving(false);
    }
  }

  const selectedDeviceStreams = useMemo(() => {
    if (!selectedWidget?.bindings.device_id) return [];
    return datastreams.filter((ds) => ds.device_id === selectedWidget.bindings.device_id);
  }, [datastreams, selectedWidget?.bindings.device_id]);

  return (
    <div className="space-y-6">
      {/* Studio Toolbar */}
      <div className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-xl font-bold tracking-tight">
              Studio: {dashboard.name}
            </h2>
            <Badge variant={dirty ? "warning" : "success"}>
              {dirty ? "Unsaved changes" : "Saved"}
            </Badge>
            <span className="font-mono text-xs text-muted">
              {widgets.length}/{BETA_MAX_WIDGETS_PER_DASHBOARD} widgets
            </span>
          </div>
          <p className="mt-1 text-xs text-secondary">
            Drag cards or use keyboard arrows to reorder, adjust column spans (1–4 cols), and bind
            channels within this project.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/app/projects/${projectId}/dashboards/${dashboard.id}`}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium text-secondary hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            View Mode
          </Link>
          <Button type="button" onClick={() => void handleSave()} disabled={saving}>
            <Save className="h-4 w-4" aria-hidden="true" />
            {saving ? "Saving..." : "Save Layout"}
          </Button>
        </div>
      </div>

      {feedback && (
        <div
          role={feedback.ok ? "status" : "alert"}
          className={
            feedback.ok
              ? "rounded-md border border-success/40 bg-success/10 px-4 py-2 text-xs text-success"
              : "rounded-md border border-destructive/40 bg-destructive/10 px-4 py-2 text-xs text-destructive"
          }
        >
          {feedback.text}
        </div>
      )}

      {/* Widget Palette */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Widget Library</CardTitle>
          <CardDescription className="text-xs">
            Click a widget type to add it to the dashboard canvas.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {WIDGET_TYPES.map((type) => (
            <Button
              key={type}
              type="button"
              size="sm"
              variant="secondary"
              disabled={widgets.length >= BETA_MAX_WIDGETS_PER_DASHBOARD}
              onClick={() => addWidget(type)}
            >
              <Plus className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
              {WIDGET_LABELS[type]}
            </Button>
          ))}
        </CardContent>
      </Card>

      {/* Main Split: Canvas (Left) + Inspector (Right) */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8">
          {widgets.length === 0 ? (
            <Card className="border-dashed">
              <CardHeader>
                <CardTitle className="text-sm">Empty Studio Canvas</CardTitle>
                <CardDescription className="text-xs">
                  Add widgets from the Widget Library above, configure their device/channel
                  bindings, and save your layout.
                </CardDescription>
              </CardHeader>
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {widgets.map((w, idx) => {
                const dev = w.bindings.device_id ? deviceMap.get(w.bindings.device_id) ?? null : null;
                const ds = w.bindings.datastream_id
                  ? datastreamMap.get(w.bindings.datastream_id) ?? null
                  : null;
                const st =
                  dev && ds ? stateMap.get(`${dev.id}:${ds.id}`) ?? null : null;

                const runtime: WidgetRuntimeContext = {
                  device: dev,
                  datastream: ds,
                  state: st,
                  history: null,
                  commands: [],
                  recentTelemetry: [],
                };

                const colClass =
                  w.layout.w >= 4
                    ? "lg:col-span-4 sm:col-span-2"
                    : w.layout.w === 3
                      ? "lg:col-span-3 sm:col-span-2"
                      : w.layout.w === 2
                        ? "lg:col-span-2 sm:col-span-2"
                        : "col-span-1";

                const isSelected = w.clientId === selectedClientId;

                return (
                  <div
                    key={w.clientId}
                    draggable
                    onDragStart={() => setDragIndex(idx)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (dragIndex !== null && dragIndex !== idx) {
                        setWidgets((prev) => {
                          const copy = [...prev];
                          const [moved] = copy.splice(dragIndex, 1);
                          copy.splice(idx, 0, moved!);
                          return copy;
                        });
                        setDirty(true);
                      }
                      setDragIndex(null);
                    }}
                    onClick={() => setSelectedClientId(w.clientId)}
                    className={cn(
                      colClass,
                      "group relative cursor-pointer rounded-lg ring-offset-background transition-all",
                      isSelected ? "ring-2 ring-brand" : "hover:ring-1 hover:ring-border"
                    )}
                  >
                    <div className="mb-1 flex items-center justify-between gap-1 px-1">
                      <span className="inline-flex items-center gap-1 font-mono text-[10px] text-muted">
                        <GripVertical className="h-3 w-3" aria-hidden="true" />
                        W{w.layout.w}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          aria-label={`Move ${w.title} earlier`}
                          disabled={idx === 0}
                          onClick={(e) => {
                            e.stopPropagation();
                            moveWidget(idx, -1);
                          }}
                          className="rounded p-0.5 text-muted hover:text-foreground disabled:opacity-30"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Move ${w.title} later`}
                          disabled={idx === widgets.length - 1}
                          onClick={(e) => {
                            e.stopPropagation();
                            moveWidget(idx, 1);
                          }}
                          className="rounded p-0.5 text-muted hover:text-foreground disabled:opacity-30"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove ${w.title}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            removeWidget(w.clientId);
                          }}
                          className="rounded p-0.5 text-muted hover:text-destructive"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>

                    <WidgetRenderer
                      widget={{
                        id: w.id ?? w.clientId,
                        widget_type: w.widget_type,
                        title: w.title,
                        bindings: w.bindings as Json,
                        config: w.config as Json,
                        layout: w.layout as Json,
                      }}
                      runtime={runtime}
                      nowMs={Date.now()}
                      isPreview={true}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Widget Configuration Inspector */}
        <Card className="lg:col-span-4 h-fit">
          <CardHeader>
            <CardTitle className="text-sm">Widget Configuration</CardTitle>
            <CardDescription className="text-xs">
              Select a widget card to edit title, grid span, and channel binding.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!selectedWidget ? (
              <p className="font-mono text-xs text-muted">No widget selected.</p>
            ) : (
              <div className="space-y-4">
                <div className="space-y-1">
                  <label htmlFor="w-title" className="block text-xs font-medium text-secondary">
                    Widget title
                  </label>
                  <Input
                    id="w-title"
                    maxLength={80}
                    value={selectedWidget.title}
                    onChange={(e) =>
                      updateSelected((curr) => ({ ...curr, title: e.target.value }))
                    }
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="w-span" className="block text-xs font-medium text-secondary">
                    Column span (desktop 4-col grid)
                  </label>
                  <select
                    id="w-span"
                    value={selectedWidget.layout.w}
                    onChange={(e) =>
                      updateSelected((curr) => ({
                        ...curr,
                        layout: { ...curr.layout, w: Number(e.target.value) },
                      }))
                    }
                    className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground"
                  >
                    <option value={1}>1 column (Compact)</option>
                    <option value={2}>2 columns (Half width)</option>
                    <option value={3}>3 columns (Wide)</option>
                    <option value={4}>4 columns (Full row)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label htmlFor="w-device" className="block text-xs font-medium text-secondary">
                    Bound project device
                  </label>
                  <select
                    id="w-device"
                    value={selectedWidget.bindings.device_id ?? ""}
                    onChange={(e) => {
                      const nextDev = e.target.value || null;
                      updateSelected((curr) => ({
                        ...curr,
                        bindings: { device_id: nextDev, datastream_id: null },
                      }));
                    }}
                    className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground"
                  >
                    <option value="">None (Unbound)</option>
                    {devices.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>

                {selectedWidget.widget_type !== "status" &&
                  selectedWidget.widget_type !== "terminal" && (
                    <div className="space-y-1">
                      <label htmlFor="w-ds" className="block text-xs font-medium text-secondary">
                        Bound datastream
                      </label>
                      <select
                        id="w-ds"
                        value={selectedWidget.bindings.datastream_id ?? ""}
                        onChange={(e) => {
                          const nextDs = e.target.value || null;
                          updateSelected((curr) => ({
                            ...curr,
                            bindings: { ...curr.bindings, datastream_id: nextDs },
                          }));
                        }}
                        className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground"
                      >
                        <option value="">None</option>
                        {selectedDeviceStreams.map((ds) => {
                          const compat = validateWidgetCompatibility(
                            selectedWidget.widget_type,
                            selectedWidget.bindings.device_id,
                            ds
                          );
                          return (
                            <option key={ds.id} value={ds.id} disabled={!compat.ok}>
                              {ds.channel_key} ({ds.data_type} · {ds.direction})
                              {!compat.ok ? " — incompatible" : ""}
                            </option>
                          );
                        })}
                      </select>
                    </div>
                  )}

                {selectedWidget.widget_type === "button" && (
                  <div className="space-y-1">
                    <label htmlFor="w-btn-label" className="block text-xs font-medium text-secondary">
                      Button label
                    </label>
                    <Input
                      id="w-btn-label"
                      maxLength={40}
                      value={
                        typeof selectedWidget.config.buttonLabel === "string"
                          ? selectedWidget.config.buttonLabel
                          : ""
                      }
                      placeholder="Trigger"
                      onChange={(e) =>
                        updateSelected((curr) => ({
                          ...curr,
                          config: { ...curr.config, buttonLabel: e.target.value },
                        }))
                      }
                    />
                  </div>
                )}

                {selectedWidget.widget_type === "text" && (
                  <div className="space-y-1">
                    <label htmlFor="w-note" className="block text-xs font-medium text-secondary">
                      Static fallback note
                    </label>
                    <Input
                      id="w-note"
                      maxLength={500}
                      value={
                        typeof selectedWidget.config.note === "string"
                          ? selectedWidget.config.note
                          : ""
                      }
                      onChange={(e) =>
                        updateSelected((curr) => ({
                          ...curr,
                          config: { ...curr.config, note: e.target.value },
                        }))
                      }
                    />
                  </div>
                )}

                {(() => {
                  const devId = selectedWidget.bindings.device_id;
                  const ds = selectedWidget.bindings.datastream_id
                    ? datastreamMap.get(selectedWidget.bindings.datastream_id) ?? null
                    : null;
                  const compat = validateWidgetCompatibility(
                    selectedWidget.widget_type,
                    devId,
                    ds
                  );
                  return !compat.ok ? (
                    <div
                      role="alert"
                      className="rounded border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-warning"
                    >
                      {compat.message}
                    </div>
                  ) : null;
                })()}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
