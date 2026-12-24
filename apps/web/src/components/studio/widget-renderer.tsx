"use client";

import React, { useMemo, useState } from "react";
import { AlertTriangle, Power, Send, Terminal as TerminalIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { computeDeviceConnectivity } from "@/lib/connectivity";
import { WIDGET_LABELS } from "@/lib/phase04-validation";
import type { ChannelHistorySeries } from "@/lib/telemetry-history-service";
import type {
  CommandRow,
  DatastreamRow,
  DeviceRow,
  DeviceStateRow,
  TelemetryRow,
  WidgetRow,
} from "@/types/database";

export interface WidgetRuntimeContext {
  device: DeviceRow | null;
  datastream: DatastreamRow | null;
  state: DeviceStateRow | null;
  history: ChannelHistorySeries | null;
  commands: CommandRow[];
  recentTelemetry: Pick<TelemetryRow, "id" | "message_id" | "recorded_at" | "values">[];
}

interface WidgetRendererProps {
  widget: Pick<WidgetRow, "id" | "widget_type" | "title" | "bindings" | "config" | "layout">;
  runtime: WidgetRuntimeContext;
  nowMs: number;
  isPreview?: boolean;
  onCommandDispatched?: (cmd: CommandRow) => void;
}

export function WidgetRenderer({
  widget,
  runtime,
  nowMs,
  isPreview = false,
  onCommandDispatched,
}: WidgetRendererProps) {
  const { device, datastream, state, history, commands, recentTelemetry } = runtime;
  const cfg = (widget.config ?? {}) as Record<string, unknown>;

  const connectivity = useMemo(
    () => (device ? computeDeviceConnectivity(device, nowMs) : null),
    [device, nowMs]
  );

  const [busy, setBusy] = useState(false);
  const [sliderDraft, setSliderDraft] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const isStaleOrOffline =
    connectivity !== null &&
    (connectivity.state === "stale" || connectivity.state === "offline");
  const controlsDisabled =
    isPreview ||
    !device ||
    !datastream ||
    !datastream.enabled ||
    connectivity?.state !== "online" ||
    busy;

  const latestCmd = useMemo(
    () =>
      datastream
        ? commands.find((c) => c.channel_key === datastream.channel_key) ?? null
        : null,
    [commands, datastream]
  );

  async function dispatch(value: boolean | number | string) {
    if (!device || !datastream || controlsDisabled) return;
    setBusy(true);
    setMsg(null);
    try {
      const idem =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `${widget.id}-${Date.now()}`;
      const res = await fetch(`/api/v1/devices/${device.id}/commands`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channelKey: datastream.channel_key,
          value,
          ttlSeconds: 30,
          idempotencyKey: idem,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setMsg(json.error?.message || "Command rejected.");
        return;
      }
      if (json.data?.command && onCommandDispatched) {
        onCommandDispatched(json.data.command as CommandRow);
      }
      setMsg("Sent · awaiting ACK");
    } catch {
      setMsg("Network error");
    } finally {
      setBusy(false);
    }
  }

  const displayUnit =
    (typeof cfg.unit === "string" && cfg.unit.trim()) || datastream?.unit || "";

  return (
    <Card className="flex h-full flex-col justify-between overflow-hidden">
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate font-mono text-[10px] uppercase tracking-wider text-muted">
            {WIDGET_LABELS[widget.widget_type]}
            {device ? ` · ${device.name}` : ""}
          </span>
          {connectivity && isStaleOrOffline && widget.widget_type !== "status" && (
            <Badge variant="warning" className="shrink-0 text-[10px]">
              {connectivity.label}
            </Badge>
          )}
        </div>
        <CardTitle className="truncate text-sm">{widget.title}</CardTitle>
      </CardHeader>

      <CardContent className="flex flex-1 flex-col justify-between gap-2 pt-1">
        {widget.widget_type === "value" && (
          <div>
            {state ? (
              <>
                <div className="flex items-baseline gap-1.5 font-mono">
                  <span className="text-3xl font-bold text-foreground">
                    {String(state.value)}
                  </span>
                  {displayUnit && <span className="text-xs text-secondary">{displayUnit}</span>}
                </div>
                <p className="mt-1 font-mono text-[10px] text-muted">
                  Recorded {new Date(state.recorded_at).toLocaleString()}
                </p>
              </>
            ) : (
              <p className="font-mono text-xs text-muted">No reading received yet</p>
            )}
          </div>
        )}

        {widget.widget_type === "gauge" && (() => {
          const min =
            typeof cfg.min === "number" ? cfg.min : (datastream?.min_value ?? 0);
          const max =
            typeof cfg.max === "number" ? cfg.max : (datastream?.max_value ?? 100);
          const numVal = typeof state?.value === "number" ? state.value : null;
          const span = max > min ? max - min : 100;
          const pct = numVal === null ? 0 : Math.min(1, Math.max(0, (numVal - min) / span));
          const radius = 44;
          const circumference = Math.PI * radius;
          const dashOffset = circumference * (1 - pct);

          return (
            <div className="flex flex-col items-center">
              <svg viewBox="0 0 120 70" className="h-24 w-40" role="img" aria-label={widget.title}>
                <path
                  d="M 16 60 A 44 44 0 0 1 104 60"
                  fill="none"
                  className="stroke-border"
                  strokeWidth={8}
                  strokeLinecap="round"
                />
                {numVal !== null && (
                  <path
                    d="M 16 60 A 44 44 0 0 1 104 60"
                    fill="none"
                    className="stroke-brand"
                    strokeWidth={8}
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={dashOffset}
                  />
                )}
                <text
                  x="60"
                  y="54"
                  textAnchor="middle"
                  className="fill-foreground font-mono text-sm font-bold"
                >
                  {numVal !== null ? `${numVal}${displayUnit ? ` ${displayUnit}` : ""}` : "—"}
                </text>
              </svg>
              <div className="flex w-full justify-between font-mono text-[10px] text-muted">
                <span>{min}</span>
                <span>{max}</span>
              </div>
            </div>
          );
        })()}

        {widget.widget_type === "line_chart" && (() => {
          const pts = history?.points ?? [];
          if (pts.length === 0) {
            return (
              <div className="flex h-28 items-center justify-center rounded border border-dashed border-border font-mono text-xs text-muted">
                No chart points in range
              </div>
            );
          }
          const w = 320;
          const h = 96;
          const pad = 10;
          const vals = pts.map((p) => p.value);
          let minV = Math.min(...vals);
          let maxV = Math.max(...vals);
          if (minV === maxV) {
            minV -= 1;
            maxV += 1;
          }
          const poly = pts
            .map((p, i) => {
              const x = pts.length === 1 ? w / 2 : pad + (i / (pts.length - 1)) * (w - pad * 2);
              const y = pad + (h - pad * 2) - ((p.value - minV) / (maxV - minV)) * (h - pad * 2);
              return `${x.toFixed(1)},${y.toFixed(1)}`;
            })
            .join(" ");

          return (
            <div className="space-y-1">
              <svg viewBox={`0 0 ${w} ${h}`} className="h-28 w-full rounded border border-border bg-background/50 p-1">
                <polyline
                  fill="none"
                  className="stroke-brand"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={poly}
                />
              </svg>
              <div className="flex justify-between font-mono text-[10px] text-muted">
                <span>Min: {history?.min ?? "—"}</span>
                <span>Avg: {history?.avg ?? "—"}</span>
                <span>Max: {history?.max ?? "—"}</span>
              </div>
            </div>
          );
        })()}

        {widget.widget_type === "switch" && (
          <div className="space-y-2">
            <div className="flex items-center justify-between font-mono text-xs">
              <span className="text-muted">
                Reported: <strong className="text-foreground">{state ? String(state.value) : "—"}</strong>
              </span>
              {latestCmd && (
                <Badge variant={latestCmd.status === "acknowledged" ? "success" : "brand"}>
                  {latestCmd.status}
                </Badge>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                size="sm"
                variant={state?.value === true ? "primary" : "secondary"}
                disabled={controlsDisabled}
                aria-pressed={state?.value === true}
                aria-label={`Turn ${widget.title} ON`}
                onClick={() => void dispatch(true)}
              >
                <Power className="h-3.5 w-3.5" aria-hidden="true" />
                ON
              </Button>
              <Button
                type="button"
                size="sm"
                variant={state?.value === false ? "primary" : "secondary"}
                disabled={controlsDisabled}
                aria-pressed={state?.value === false}
                aria-label={`Turn ${widget.title} OFF`}
                onClick={() => void dispatch(false)}
              >
                OFF
              </Button>
            </div>
            {controlsDisabled && !isPreview && (
              <p className="font-mono text-[10px] text-muted">
                Controls locked unless device is online &amp; enabled.
              </p>
            )}
            {msg && (
              <p role="status" className="font-mono text-[10px] text-secondary">
                {msg}
              </p>
            )}
          </div>
        )}

        {widget.widget_type === "button" && (() => {
          const label =
            (typeof cfg.buttonLabel === "string" && cfg.buttonLabel.trim()) || "Trigger";
          const val =
            cfg.pressValue !== undefined
              ? (cfg.pressValue as boolean | number | string)
              : datastream?.data_type === "boolean"
                ? true
                : datastream?.data_type === "string"
                  ? "trigger"
                  : 1;
          return (
            <div className="space-y-2">
              <Button
                type="button"
                size="sm"
                disabled={controlsDisabled}
                aria-label={`${widget.title}: ${label}`}
                onClick={() => void dispatch(val)}
                className="w-full"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                {busy ? "Sending..." : label}
              </Button>
              <p className="font-mono text-[10px] text-muted">
                Payload: {JSON.stringify(val)} {msg ? `· ${msg}` : ""}
              </p>
            </div>
          );
        })()}

        {widget.widget_type === "slider" && (() => {
          const min = datastream?.min_value ?? 0;
          const max = datastream?.max_value ?? 100;
          const current =
            sliderDraft ??
            (typeof state?.value === "number" ? String(state.value) : String(min));
          return (
            <div className="space-y-2">
              <div className="flex items-center justify-between font-mono text-xs">
                <span className="text-foreground font-semibold">
                  {current}
                  {displayUnit ? ` ${displayUnit}` : ""}
                </span>
                <span className="text-[10px] text-muted">
                  Reported: {state ? String(state.value) : "—"}
                </span>
              </div>
              <input
                type="range"
                aria-label={widget.title}
                min={min}
                max={max}
                step={datastream?.data_type === "integer" ? 1 : 0.1}
                value={Number(current) || min}
                disabled={controlsDisabled}
                onChange={(e) => setSliderDraft(e.target.value)}
                className="w-full accent-[#FF6326]"
              />
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={controlsDisabled}
                onClick={() => {
                  const n = Number(current);
                  if (Number.isFinite(n)) void dispatch(n);
                }}
                className="w-full"
              >
                Apply Value
              </Button>
              {msg && <p className="font-mono text-[10px] text-secondary">{msg}</p>}
            </div>
          );
        })()}

        {widget.widget_type === "status" && (
          <div className="space-y-2">
            {connectivity ? (
              <>
                <div className="flex items-center gap-2">
                  <Badge variant={connectivity.badgeVariant}>{connectivity.label}</Badge>
                  <span className="font-mono text-xs text-secondary">{device?.mqtt_username}</span>
                </div>
                <p className="text-xs text-secondary">{connectivity.description}</p>
              </>
            ) : (
              <p className="flex items-center gap-1.5 font-mono text-xs text-warning">
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                No device bound
              </p>
            )}
          </div>
        )}

        {widget.widget_type === "text" && (
          <div className="space-y-1">
            <p className="font-mono text-sm text-foreground break-words">
              {state ? String(state.value) : typeof cfg.note === "string" && cfg.note ? cfg.note : "No text configured"}
            </p>
            {state && (
              <p className="font-mono text-[10px] text-muted">
                Updated {new Date(state.recorded_at).toLocaleString()}
              </p>
            )}
          </div>
        )}

        {widget.widget_type === "terminal" && (
          <div className="h-32 overflow-y-auto rounded border border-border bg-background/80 p-2 font-mono text-[11px] leading-relaxed">
            <div className="mb-1 flex items-center gap-1.5 text-[10px] text-muted">
              <TerminalIcon className="h-3 w-3 text-brand" aria-hidden="true" />
              <span>{device ? `${device.name} stream` : "Unbound"}</span>
            </div>
            {recentTelemetry.length === 0 && commands.length === 0 ? (
              <p className="text-muted">Waiting for device activity...</p>
            ) : (
              <div className="space-y-1">
                {commands.slice(0, 4).map((c) => (
                  <div key={c.id} className="text-secondary">
                    <span className="text-brand">CMD</span> {c.channel_key}=
                    {JSON.stringify(c.requested_value)} [{c.status}]
                  </div>
                ))}
                {recentTelemetry.slice(0, 6).map((t) => (
                  <div key={t.id} className="text-foreground">
                    <span className="text-muted">
                      {new Date(t.recorded_at).toLocaleTimeString()}
                    </span>{" "}
                    {JSON.stringify(t.values)}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
