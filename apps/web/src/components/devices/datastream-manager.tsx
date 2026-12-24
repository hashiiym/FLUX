"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { GitBranch, Plus, Trash2 } from "lucide-react";
import type {
  DatastreamDataType,
  DatastreamDirection,
  DatastreamRow,
  DeviceRow,
} from "@/types/database";
import {
  BETA_MAX_DATASTREAMS_PER_DEVICE,
  DATASTREAM_DIRECTIONS,
  DATASTREAM_TYPES,
  parseDefaultValueForType,
} from "@/lib/iot-validation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

interface DatastreamManagerProps {
  projectId: string;
  devices: DeviceRow[];
  initialDatastreams: DatastreamRow[];
  initialDeviceId?: string;
}

export function DatastreamManager({
  projectId,
  devices,
  initialDatastreams,
  initialDeviceId,
}: DatastreamManagerProps) {
  const router = useRouter();
  const [selectedDeviceId, setSelectedDeviceId] = useState(
    initialDeviceId && devices.some((d) => d.id === initialDeviceId)
      ? initialDeviceId
      : devices[0]?.id ?? ""
  );
  const [datastreams, setDatastreams] = useState<DatastreamRow[]>(initialDatastreams);

  const [channelKey, setChannelKey] = useState("");
  const [name, setName] = useState("");
  const [dataType, setDataType] = useState<DatastreamDataType>("float");
  const [direction, setDirection] = useState<DatastreamDirection>("telemetry");
  const [unit, setUnit] = useState("");
  const [minValue, setMinValue] = useState("");
  const [maxValue, setMaxValue] = useState("");
  const [defaultRaw, setDefaultRaw] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const deviceStreams = useMemo(
    () => datastreams.filter((ds) => ds.device_id === selectedDeviceId),
    [datastreams, selectedDeviceId]
  );

  const isNumeric = dataType === "integer" || dataType === "float";

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedDeviceId) return;
    setError(null);

    const parsedDefault = parseDefaultValueForType(defaultRaw, dataType);
    if (!parsedDefault.ok) {
      setError(parsedDefault.message);
      return;
    }

    const parsedMin = isNumeric && minValue.trim() !== "" ? Number(minValue) : null;
    const parsedMax = isNumeric && maxValue.trim() !== "" ? Number(maxValue) : null;

    setSubmitting(true);
    try {
      const res = await fetch(
        `/api/v1/projects/${projectId}/devices/${selectedDeviceId}/datastreams`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            channelKey,
            name,
            dataType,
            direction,
            unit,
            minValue: parsedMin,
            maxValue: parsedMax,
            defaultValue: parsedDefault.value,
            enabled: true,
          }),
        }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.error?.message || "Could not create datastream.");
        return;
      }
      setDatastreams((prev) => [...prev, json.data]);
      setChannelKey("");
      setName("");
      setUnit("");
      setMinValue("");
      setMaxValue("");
      setDefaultRaw("");
      router.refresh();
    } catch {
      setError("Network error while creating datastream.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleEnabled(ds: DatastreamRow) {
    const res = await fetch(
      `/api/v1/projects/${projectId}/devices/${ds.device_id}/datastreams/${ds.id}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: !ds.enabled }),
      }
    );
    const json = await res.json();
    if (res.ok && json.success) {
      setDatastreams((prev) => prev.map((item) => (item.id === ds.id ? json.data : item)));
      router.refresh();
    }
  }

  async function handleDelete(ds: DatastreamRow) {
    const res = await fetch(
      `/api/v1/projects/${projectId}/devices/${ds.device_id}/datastreams/${ds.id}`,
      { method: "DELETE" }
    );
    if (res.ok) {
      setDatastreams((prev) => prev.filter((item) => item.id !== ds.id));
      router.refresh();
    }
  }

  if (devices.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Register a device first</CardTitle>
          <CardDescription>
            Datastreams belong to a specific device. Add a device in the Devices tab before
            configuring channels.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Link
            href={`/app/projects/${projectId}/devices`}
            className="inline-flex h-9 items-center rounded-md bg-brand px-4 text-sm font-semibold text-brand-foreground"
          >
            Go to Devices
          </Link>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-xl font-bold tracking-tight">Device Datastreams</h2>
          <p className="mt-1 text-sm text-secondary">
            Typed channel definitions ({deviceStreams.length} / {BETA_MAX_DATASTREAMS_PER_DEVICE}{" "}
            for selected device). Command channels enable remote device controls.{" "}
            <Link
              href="/docs/datastreams/what-is-a-datastream"
              className="font-medium text-accent-text underline decoration-brand/40 underline-offset-4 hover:decoration-brand"
            >
              Data types &amp; channel guide &rarr;
            </Link>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="ds-device-select" className="text-xs font-medium text-secondary">
            Device:
          </label>
          <select
            id="ds-device-select"
            value={selectedDeviceId}
            onChange={(e) => setSelectedDeviceId(e.target.value)}
            className="h-9 rounded-md border border-border bg-background px-3 text-sm text-foreground"
          >
            {devices.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({d.mqtt_username})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Create Datastream Form */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle>Add Datastream Channel</CardTitle>
          <CardDescription>
            Ingestion rejects unknown channels, type mismatches, disabled channels, or out-of-range
            values.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {error && (
              <div
                role="alert"
                className="sm:col-span-2 lg:col-span-4 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
              >
                {error}
              </div>
            )}

            <div className="space-y-1">
              <label htmlFor="ds-key" className="block text-xs font-medium text-secondary">
                Channel key
              </label>
              <Input
                id="ds-key"
                required
                pattern="^[a-z][a-z0-9_]{0,39}$"
                placeholder="temperature"
                value={channelKey}
                onChange={(e) => setChannelKey(e.target.value)}
                disabled={submitting}
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="ds-name" className="block text-xs font-medium text-secondary">
                Display name
              </label>
              <Input
                id="ds-name"
                required
                maxLength={64}
                placeholder="Ambient Temperature"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={submitting}
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="ds-type" className="block text-xs font-medium text-secondary">
                Data type
              </label>
              <select
                id="ds-type"
                value={dataType}
                onChange={(e) => setDataType(e.target.value as DatastreamDataType)}
                disabled={submitting}
                className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm text-foreground"
              >
                {DATASTREAM_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="ds-dir" className="block text-xs font-medium text-secondary">
                Direction
              </label>
              <select
                id="ds-dir"
                value={direction}
                onChange={(e) => setDirection(e.target.value as DatastreamDirection)}
                disabled={submitting}
                className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm text-foreground"
              >
                {DATASTREAM_DIRECTIONS.map((dir) => (
                  <option key={dir} value={dir}>
                    {dir}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="ds-unit" className="block text-xs font-medium text-secondary">
                Unit (optional)
              </label>
              <Input
                id="ds-unit"
                maxLength={24}
                placeholder="°C / % / V"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                disabled={submitting}
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="ds-min" className="block text-xs font-medium text-secondary">
                Min value
              </label>
              <Input
                id="ds-min"
                type="number"
                step="any"
                placeholder={isNumeric ? "-40" : "N/A"}
                value={minValue}
                onChange={(e) => setMinValue(e.target.value)}
                disabled={!isNumeric || submitting}
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="ds-max" className="block text-xs font-medium text-secondary">
                Max value
              </label>
              <Input
                id="ds-max"
                type="number"
                step="any"
                placeholder={isNumeric ? "85" : "N/A"}
                value={maxValue}
                onChange={(e) => setMaxValue(e.target.value)}
                disabled={!isNumeric || submitting}
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="ds-default" className="block text-xs font-medium text-secondary">
                Default value
              </label>
              <Input
                id="ds-default"
                placeholder={dataType === "boolean" ? "false" : "0"}
                value={defaultRaw}
                onChange={(e) => setDefaultRaw(e.target.value)}
                disabled={submitting}
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-4 flex justify-end">
              <Button
                type="submit"
                disabled={
                  submitting || deviceStreams.length >= BETA_MAX_DATASTREAMS_PER_DEVICE
                }
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                {submitting ? "Adding..." : "Add datastream"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Channel List */}
      {deviceStreams.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">No channels defined for this device</CardTitle>
            <CardDescription className="text-xs">
              Add at least one telemetry channel above before streaming readings from hardware.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <div className="grid gap-3">
          {deviceStreams.map((ds) => (
            <Card key={ds.id} className={!ds.enabled ? "opacity-70" : undefined}>
              <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <GitBranch className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
                    <span className="font-mono text-sm font-semibold">{ds.channel_key}</span>
                    <span className="text-sm text-secondary">— {ds.name}</span>
                    <Badge variant="default">{ds.data_type}</Badge>
                    <Badge variant={ds.direction === "command" ? "brand" : "default"}>
                      {ds.direction}
                    </Badge>
                    <Badge variant={ds.enabled ? "success" : "warning"}>
                      {ds.enabled ? "enabled" : "disabled"}
                    </Badge>
                  </div>
                  <p className="font-mono text-xs text-muted">
                    Unit: {ds.unit || "none"} · Bounds:{" "}
                    {ds.min_value !== null || ds.max_value !== null
                      ? `${ds.min_value ?? "-∞"} to ${ds.max_value ?? "+∞"}`
                      : "unbounded"}{" "}
                    · Default:{" "}
                    {ds.default_value !== null ? JSON.stringify(ds.default_value) : "null"}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => handleToggleEnabled(ds)}
                  >
                    {ds.enabled ? "Disable" : "Enable"}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`Delete ${ds.channel_key}`}
                    onClick={() => handleDelete(ds)}
                  >
                    <Trash2 className="h-4 w-4 text-destructive" aria-hidden="true" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
