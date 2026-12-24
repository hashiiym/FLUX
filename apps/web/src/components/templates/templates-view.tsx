"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Copy,
  Download,
  Layers,
  Plus,
  Rocket,
  Trash2,
  Upload,
} from "lucide-react";
import type { StarterDeviceTemplate } from "@/lib/device-templates";
import type { DashboardRow, DeviceRow, DeviceTemplateRow } from "@/types/database";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

interface TemplatesViewProps {
  projectId: string;
  projectArchived: boolean;
  starters: StarterDeviceTemplate[];
  initialCustom: DeviceTemplateRow[];
  devices: DeviceRow[];
  dashboards: DashboardRow[];
}

export function TemplatesView({
  projectId,
  projectArchived,
  starters,
  initialCustom,
  devices,
  dashboards,
}: TemplatesViewProps) {
  const router = useRouter();
  const importRef = useRef<HTMLInputElement | null>(null);
  const [customTemplates, setCustomTemplates] = useState<DeviceTemplateRow[]>(initialCustom);
  const [targetDeviceId, setTargetDeviceId] = useState<string>(devices[0]?.id ?? "");
  const [newDeviceName, setNewDeviceName] = useState<string>("");
  const [createDashboard, setCreateDashboard] = useState<boolean>(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [createdResult, setCreatedResult] = useState<{
    deviceId: string;
    dashboardId: string | null;
    mqttUsername?: string;
    generatedPassword?: string;
  } | null>(null);

  // Save current device/dashboard as reusable template
  const [saveName, setSaveName] = useState("");
  const [saveDesc, setSaveDesc] = useState("");
  const [saveSourceDeviceId, setSaveSourceDeviceId] = useState(devices[0]?.id ?? "");
  const [saveSourceDashId, setSaveSourceDashId] = useState(dashboards[0]?.id ?? "");
  const [savingCustom, setSavingCustom] = useState(false);

  async function handleInstantiate(templateId: string, source: "builtin" | "custom") {
    setBusyId(templateId);
    setError(null);
    setFeedback(null);
    setCreatedResult(null);
    try {
      const res = await fetch(`/api/v1/projects/${projectId}/templates/instantiate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          templateId,
          source,
          deviceId: targetDeviceId || undefined,
          newDeviceName: !targetDeviceId && newDeviceName.trim() ? newDeviceName.trim() : undefined,
          createDashboard,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.error?.message || "Template instantiation failed.");
        return;
      }
      setCreatedResult({
        deviceId: json.data.deviceId,
        dashboardId: json.data.dashboardId,
        mqttUsername: json.data.bundle?.device?.mqtt_username,
        generatedPassword: json.data.bundle?.generatedPassword,
      });
      setFeedback(
        `Applied template cleanly (${json.data.datastreamsCount} channels configured).`
      );
      router.refresh();
    } catch {
      setError("Network error applying template.");
    } finally {
      setBusyId(null);
    }
  }

  function exportTemplateJson(payload: Record<string, unknown>, filenameSlug: string) {
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const href = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = href;
    a.download = `${filenameSlug.toLowerCase().replace(/[^a-z0-9_-]+/g, "-")}.flux-template.json`;
    a.click();
    URL.revokeObjectURL(href);
  }

  async function handleImportJson(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    setError(null);
    setFeedback(null);
    try {
      const rawText = await f.text();
      const json = JSON.parse(rawText);
      const res = await fetch(`/api/v1/projects/${projectId}/templates`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(json),
      });
      const out = await res.json();
      if (!res.ok || !out.success) {
        setError(out.error?.message || "Invalid template JSON.");
        return;
      }
      setCustomTemplates((prev) => [out.data as DeviceTemplateRow, ...prev]);
      setFeedback(`Imported template "${out.data.name}".`);
    } catch {
      setError("Could not parse template JSON file.");
    } finally {
      e.target.value = "";
    }
  }

  async function handleSaveFromDevice(e: React.FormEvent) {
    e.preventDefault();
    if (!saveSourceDeviceId) {
      setError("Select a source device first.");
      return;
    }
    setSavingCustom(true);
    setError(null);
    setFeedback(null);
    try {
      const [stateRes, dashWidgetsRes] = await Promise.all([
        fetch(`/api/v1/devices/${saveSourceDeviceId}/state`, { cache: "no-store" }),
        saveSourceDashId
          ? fetch(`/api/v1/projects/${projectId}/dashboards/${saveSourceDashId}/widgets`, {
              cache: "no-store",
            })
          : Promise.resolve(null),
      ]);
      const stateJson = await stateRes.json();
      const streams = (stateJson?.data?.datastreams ?? []) as Array<{
        id: string;
        channel_key: string;
        name: string;
        data_type: "integer" | "float" | "boolean" | "string";
        direction: "telemetry" | "command" | "reported_state";
        unit: string;
        min_value: number | null;
        max_value: number | null;
      }>;
      if (streams.length === 0) {
        setError("Selected device has no datastreams yet to capture as a template.");
        return;
      }

      const keyByDsId = new Map(streams.map((s) => [s.id, s.channel_key]));
      let widgetsSpec: unknown[] = [];
      if (dashWidgetsRes && dashWidgetsRes.ok) {
        const wJson = await dashWidgetsRes.json();
        const rawWidgets = (wJson?.data ?? []) as Array<{
          widget_type: string;
          title: string;
          bindings?: { datastream_id?: string | null };
          config?: Record<string, unknown>;
          layout?: { w?: number; h?: number };
        }>;
        widgetsSpec = rawWidgets.map((w) => ({
          widget_type: w.widget_type,
          title: w.title,
          channelKey: w.bindings?.datastream_id
            ? keyByDsId.get(w.bindings.datastream_id) ?? null
            : null,
          config: w.config ?? {},
          layout: { w: w.layout?.w ?? 1, h: w.layout?.h ?? 1 },
        }));
      }

      const srcDev = devices.find((d) => d.id === saveSourceDeviceId);
      const createRes = await fetch(`/api/v1/projects/${projectId}/templates`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: saveName,
          description: saveDesc,
          category: "custom",
          hardwareType: srcDev?.hardware_type ?? "esp32",
          datastreamsSpec: streams.map((s) => ({
            channelKey: s.channel_key,
            name: s.name,
            dataType: s.data_type,
            direction: s.direction,
            unit: s.unit ?? "",
            minValue: s.min_value,
            maxValue: s.max_value,
          })),
          widgetsSpec,
        }),
      });
      const createdJson = await createRes.json();
      if (!createRes.ok || !createdJson.success) {
        setError(createdJson.error?.message || "Could not save custom template.");
        return;
      }
      setCustomTemplates((prev) => [createdJson.data as DeviceTemplateRow, ...prev]);
      setSaveName("");
      setSaveDesc("");
      setFeedback(`Saved reusable template "${createdJson.data.name}".`);
    } catch {
      setError("Network error capturing template.");
    } finally {
      setSavingCustom(false);
    }
  }

  async function handleDeleteCustom(templateId: string) {
    const res = await fetch(`/api/v1/projects/${projectId}/templates/${templateId}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setCustomTemplates((prev) => prev.filter((t) => t.id !== templateId));
      setFeedback("Deleted custom template (existing devices/dashboards preserved).");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-xl font-bold tracking-tight">Device Templates</h2>
          <p className="mt-1 text-sm text-secondary">
            Deploy preconfigured datastreams, dashboards, and firmware blueprints without altering existing devices.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <input
            ref={importRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportJson}
            className="hidden"
          />
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={projectArchived}
            onClick={() => importRef.current?.click()}
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            Import Template JSON
          </Button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-xs text-destructive">
          {error}
        </div>
      )}
      {feedback && (
        <div role="status" className="rounded-md border border-success/40 bg-success/10 px-4 py-2.5 text-xs text-success">
          {feedback}
        </div>
      )}

      {createdResult && (
        <Card className="border-brand/50 bg-brand/5">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Template Instantiated</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            <div className="flex flex-wrap gap-2">
              <Link
                href={`/app/projects/${projectId}/devices/${createdResult.deviceId}`}
                className="font-semibold text-brand underline"
              >
                Open Device &rarr;
              </Link>
              {createdResult.dashboardId && (
                <Link
                  href={`/app/projects/${projectId}/dashboards/${createdResult.dashboardId}`}
                  className="font-semibold text-brand underline"
                >
                  Open Monitoring Dashboard &rarr;
                </Link>
              )}
            </div>
            {createdResult.generatedPassword && (
              <div className="rounded border border-border bg-background p-2.5 font-mono text-[11px]">
                Username: <strong>{createdResult.mqttUsername}</strong> · One-time Password:{" "}
                <strong>{createdResult.generatedPassword}</strong>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Target Selection Bar */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Instantiation Target</CardTitle>
          <CardDescription className="text-xs">
            Choose an existing device to enrich with template channels, or leave unselected to register a new node.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-3 text-xs">
          <div>
            <label htmlFor="tpl-target-dev" className="mb-1 block font-medium text-secondary">
              Target Device
            </label>
            <select
              id="tpl-target-dev"
              value={targetDeviceId}
              onChange={(e) => setTargetDeviceId(e.target.value)}
              className="h-9 w-full rounded-md border border-border bg-surface px-2.5 text-xs text-foreground"
            >
              <option value="">Register a new device</option>
              {devices.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.mqtt_username})
                </option>
              ))}
            </select>
          </div>

          {!targetDeviceId && (
            <div>
              <label htmlFor="tpl-new-name" className="mb-1 block font-medium text-secondary">
                New Device Name (optional)
              </label>
              <Input
                id="tpl-new-name"
                value={newDeviceName}
                onChange={(e) => setNewDeviceName(e.target.value)}
                placeholder="Template Sensor Node"
                className="h-9 text-xs"
              />
            </div>
          )}

          <label className="flex items-center gap-2 pt-4 text-xs text-secondary">
            <input
              type="checkbox"
              checked={createDashboard}
              onChange={(e) => setCreateDashboard(e.target.checked)}
            />
            <span>Create bound monitoring dashboard</span>
          </label>
        </CardContent>
      </Card>

      {/* Starter Templates Grid */}
      <section className="space-y-3">
        <h3 className="font-mono text-xs uppercase tracking-wider text-secondary">
          Starter IoT Blueprints ({starters.length})
        </h3>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {starters.map((tpl) => (
            <Card key={tpl.id} className="flex flex-col justify-between">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2">
                  <Badge variant="brand">{tpl.category}</Badge>
                  <span className="font-mono text-[10px] text-muted">
                    {tpl.datastreams.length} channels · {tpl.widgets.length} widgets
                  </span>
                </div>
                <CardTitle className="mt-1 text-base">{tpl.name}</CardTitle>
                <CardDescription className="text-xs">{tpl.description}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="flex flex-wrap gap-1 font-mono text-[10px]">
                  {tpl.datastreams.map((ds) => (
                    <span key={ds.channelKey} className="rounded border border-border bg-elevated/50 px-1.5 py-0.5">
                      {ds.channelKey}
                    </span>
                  ))}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5">
                  <Button
                    type="button"
                    size="sm"
                    disabled={projectArchived || busyId === tpl.id}
                    onClick={() => void handleInstantiate(tpl.id, "builtin")}
                  >
                    <Rocket className="h-3.5 w-3.5" aria-hidden="true" />
                    {busyId === tpl.id ? "Applying..." : "Apply Template"}
                  </Button>
                  <div className="flex gap-1">
                    <Link
                      href={`/app/projects/${projectId}/firmware?example=${tpl.firmwareExampleKey}`}
                      className="inline-flex h-8 items-center rounded border border-border px-2 text-[11px] text-secondary hover:text-foreground"
                    >
                      Firmware
                    </Link>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      aria-label={`Export ${tpl.name}`}
                      onClick={() =>
                        exportTemplateJson(
                          {
                            name: tpl.name,
                            description: tpl.description,
                            category: tpl.category,
                            hardwareType: tpl.hardwareType,
                            datastreamsSpec: tpl.datastreams,
                            widgetsSpec: tpl.widgets,
                            firmwareExample: tpl.firmwareSnippet,
                          },
                          tpl.id
                        )
                      }
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      {/* Project Custom Templates */}
      <section className="space-y-3">
        <h3 className="font-mono text-xs uppercase tracking-wider text-secondary">
          Project Custom Templates ({customTemplates.length}/20)
        </h3>
        {customTemplates.length === 0 ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">No custom project templates yet</CardTitle>
              <CardDescription className="text-xs">
                Save an existing device + dashboard below or import a `.flux-template.json` file.
              </CardDescription>
            </CardHeader>
          </Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {customTemplates.map((tpl) => {
              const dsCount = Array.isArray(tpl.datastreams_spec) ? tpl.datastreams_spec.length : 0;
              const wCount = Array.isArray(tpl.widgets_spec) ? tpl.widgets_spec.length : 0;
              return (
                <Card key={tpl.id} className="flex flex-col justify-between">
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="default">v{tpl.version} · {tpl.category}</Badge>
                      <span className="font-mono text-[10px] text-muted">
                        {dsCount} ch · {wCount} widgets
                      </span>
                    </div>
                    <CardTitle className="text-base">{tpl.name}</CardTitle>
                    <CardDescription className="text-xs">
                      {tpl.description || "Custom reusable blueprint"}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex items-center justify-between gap-2 border-t border-border pt-2.5">
                    <Button
                      type="button"
                      size="sm"
                      disabled={projectArchived || busyId === tpl.id}
                      onClick={() => void handleInstantiate(tpl.id, "custom")}
                    >
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      Apply
                    </Button>
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-label={`Export ${tpl.name}`}
                        onClick={() =>
                          exportTemplateJson(
                            {
                              name: tpl.name,
                              description: tpl.description,
                              category: tpl.category,
                              hardwareType: tpl.hardware_type,
                              datastreamsSpec: tpl.datastreams_spec,
                              widgetsSpec: tpl.widgets_spec,
                              firmwareExample: tpl.firmware_example,
                            },
                            tpl.name
                          )
                        }
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-label={`Delete ${tpl.name}`}
                        onClick={() => void handleDeleteCustom(tpl.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-destructive" aria-hidden="true" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {/* Capture existing device + dashboard as reusable template */}
      {!projectArchived && devices.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Layers className="h-4 w-4 text-brand" aria-hidden="true" />
              Save Existing Device &amp; Dashboard as Template
            </CardTitle>
            <CardDescription className="text-xs">
              Creates a reusable copy-on-instantiate snapshot. Editing or deleting a template never modifies existing devices.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveFromDevice} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Input
                required
                minLength={2}
                maxLength={80}
                placeholder="Template name"
                value={saveName}
                onChange={(e) => setSaveName(e.target.value)}
              />
              <Input
                maxLength={240}
                placeholder="Short description (optional)"
                value={saveDesc}
                onChange={(e) => setSaveDesc(e.target.value)}
              />
              <select
                value={saveSourceDeviceId}
                onChange={(e) => setSaveSourceDeviceId(e.target.value)}
                aria-label="Source device"
                className="h-9 rounded-md border border-border bg-surface px-2.5 text-xs text-foreground"
              >
                {devices.map((d) => (
                  <option key={d.id} value={d.id}>
                    Device: {d.name}
                  </option>
                ))}
              </select>
              <select
                value={saveSourceDashId}
                onChange={(e) => setSaveSourceDashId(e.target.value)}
                aria-label="Source dashboard"
                className="h-9 rounded-md border border-border bg-surface px-2.5 text-xs text-foreground"
              >
                <option value="">No dashboard widgets</option>
                {dashboards.map((dash) => (
                  <option key={dash.id} value={dash.id}>
                    Dashboard: {dash.name}
                  </option>
                ))}
              </select>
              <div className="sm:col-span-2 lg:col-span-4">
                <Button type="submit" size="sm" disabled={savingCustom}>
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  {savingCustom ? "Saving Template..." : "Save Reusable Template"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
