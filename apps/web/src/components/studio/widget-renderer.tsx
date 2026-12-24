"use client";

import React, { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Cpu,
  Droplets,
  Fan,
  Gauge,
  Lamp,
  Lightbulb,
  Palette,
  Power,
  Send,
  Terminal as TerminalIcon,
  Thermometer,
  Zap,
} from "lucide-react";
import { JoystickWidget } from "@/components/studio/joystick-widget";
import { RgbColorWidget } from "@/components/studio/rgb-color-widget";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { computeDeviceConnectivity } from "@/lib/connectivity";
import type { ChannelHistorySeries } from "@/lib/telemetry-history-service";
import type {
  CommandRow,
  DatastreamRow,
  DeviceRow,
  DeviceStateRow,
  EventRow,
  TelemetryRow,
  WidgetRow,
} from "@/types/database";

const WIDGET_ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  lightbulb: Lightbulb,
  fan: Fan,
  lamp: Lamp,
  power: Power,
  thermometer: Thermometer,
  droplets: Droplets,
  gauge: Gauge,
  palette: Palette,
  cpu: Cpu,
  zap: Zap,
  activity: Activity,
};

export interface WidgetRuntimeContext {
  device: DeviceRow | null;
  datastream: DatastreamRow | null;
  state: DeviceStateRow | null;
  history: ChannelHistorySeries | null;
  extraSeries?: ChannelHistorySeries[];
  projectEvents?: EventRow[];
  commands: CommandRow[];
  recentTelemetry: Pick<TelemetryRow, "id" | "message_id" | "recorded_at" | "values">[];
}

function resolveThresholdTone(
  val: number | null,
  cfg: Record<string, unknown>
): "normal" | "warn" | "critical" {
  if (val === null) return "normal";
  if (typeof cfg.criticalAbove === "number" && val >= cfg.criticalAbove) return "critical";
  if (typeof cfg.criticalBelow === "number" && val <= cfg.criticalBelow) return "critical";
  if (typeof cfg.warnAbove === "number" && val >= cfg.warnAbove) return "warn";
  if (typeof cfg.warnBelow === "number" && val <= cfg.warnBelow) return "warn";
  return "normal";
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
  const iconKey = typeof cfg.icon === "string" ? cfg.icon : "default";
  const HeaderIcon = WIDGET_ICON_MAP[iconKey] ?? null;

  const isCommandPendingAck = Boolean(
    latestCmd && (latestCmd.status === "queued" || latestCmd.status === "published")
  );

  return (
    <Card className="flex h-full flex-col justify-between overflow-hidden transition-colors duration-150 motion-reduce:transition-none">
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            {HeaderIcon && (
              <HeaderIcon className="h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
            )}
            <CardTitle className="truncate text-sm font-medium">{widget.title}</CardTitle>
          </div>
          {connectivity && isStaleOrOffline && widget.widget_type !== "status" && (
            <Badge variant="warning" className="shrink-0 text-[10px]">
              {connectivity.label}
            </Badge>
          )}
        </div>
        {(device || datastream) && (
          <p className="truncate text-[11px] text-secondary">
            {device?.name}
            {datastream ? ` · ${datastream.channel_key}` : ""}
          </p>
        )}
      </CardHeader>

      <CardContent className="flex flex-1 flex-col justify-between gap-2 pt-1">
        {widget.widget_type === "value" && (() => {
          const numVal = typeof state?.value === "number" ? state.value : null;
          const tone = resolveThresholdTone(numVal, cfg);
          const toneClass =
            tone === "critical"
              ? "text-destructive"
              : tone === "warn"
                ? "text-warning"
                : "text-foreground";
          return (
            <div>
              {state ? (
                <>
                  <div className="flex items-baseline gap-1.5 font-mono transition-opacity duration-200 motion-reduce:transition-none">
                    <span className={`text-3xl font-bold ${toneClass}`}>
                      {String(state.value)}
                    </span>
                    {displayUnit && <span className="text-xs text-secondary">{displayUnit}</span>}
                  </div>
                  <p className="mt-1 font-mono text-[10px] text-muted">
                    Updated {new Date(state.recorded_at).toLocaleString()}
                  </p>
                </>
              ) : (
                <p className="font-mono text-xs text-muted">No reading yet</p>
              )}
            </div>
          );
        })()}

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
                    className="stroke-brand transition-[stroke-dashoffset] duration-300 motion-reduce:transition-none"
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
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-mono text-secondary">
                Confirmed:{" "}
                <strong className="text-foreground">
                  {state ? (state.value === true ? "ON" : state.value === false ? "OFF" : String(state.value)) : "—"}
                </strong>
              </span>
              {isCommandPendingAck && latestCmd ? (
                <span className="inline-flex items-center gap-1.5 font-mono text-[10px] text-brand">
                  <span className="h-1.5 w-1.5 rounded-full bg-brand animate-pulse motion-reduce:animate-none" />
                  Req: {latestCmd.requested_value === true ? "ON" : "OFF"} · pending
                </span>
              ) : latestCmd ? (
                <span className="font-mono text-[10px] text-muted">{latestCmd.status}</span>
              ) : null}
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
                className="transition-colors duration-150 motion-reduce:transition-none"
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
                className="transition-colors duration-150 motion-reduce:transition-none"
              >
                OFF
              </Button>
            </div>
            {controlsDisabled && !isPreview && (
              <p className="font-mono text-[10px] text-muted">
                {busy ? "Dispatching command..." : "Locked until device is online"}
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

        {widget.widget_type === "rgb_control" && (
          <RgbColorWidget
            title={widget.title}
            reportedHex={typeof state?.value === "string" ? state.value : null}
            latestCommand={latestCmd}
            presets={Array.isArray(cfg.presets) ? (cfg.presets as string[]) : undefined}
            disabled={controlsDisabled}
            busy={busy}
            statusText={msg}
            onSendHex={(hex) => void dispatch(hex)}
          />
        )}

        {widget.widget_type === "joystick" && (
          <JoystickWidget
            title={widget.title}
            reportedText={state ? String(state.value) : null}
            disabled={controlsDisabled}
            statusText={msg}
            onSendCoords={(xy) => void dispatch(xy)}
          />
        )}

        {widget.widget_type === "numeric_input" && (() => {
          const min = typeof cfg.min === "number" ? cfg.min : (datastream?.min_value ?? 0);
          const max = typeof cfg.max === "number" ? cfg.max : (datastream?.max_value ?? 100);
          const step = typeof cfg.step === "number" ? cfg.step : datastream?.data_type === "integer" ? 1 : 0.5;
          const current =
            sliderDraft ??
            (typeof state?.value === "number" ? String(state.value) : String(min));
          const num = Number(current) || min;
          return (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={controlsDisabled}
                  onClick={() => {
                    const nextVal = Math.max(min, Math.min(max, Number((num - step).toFixed(3))));
                    setSliderDraft(String(nextVal));
                    void dispatch(nextVal);
                  }}
                >
                  -
                </Button>
                <Input
                  type="number"
                  min={min}
                  max={max}
                  step={step}
                  disabled={controlsDisabled}
                  value={current}
                  aria-label={widget.title}
                  onChange={(e) => setSliderDraft(e.target.value)}
                  className="h-8 text-center font-mono text-xs"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={controlsDisabled}
                  onClick={() => {
                    const nextVal = Math.max(min, Math.min(max, Number((num + step).toFixed(3))));
                    setSliderDraft(String(nextVal));
                    void dispatch(nextVal);
                  }}
                >
                  +
                </Button>
              </div>
              <Button
                type="button"
                size="sm"
                disabled={controlsDisabled}
                onClick={() => {
                  if (Number.isFinite(num)) void dispatch(Math.max(min, Math.min(max, num)));
                }}
                className="w-full"
              >
                Send {displayUnit ? `(${displayUnit})` : ""}
              </Button>
              {msg && <p className="font-mono text-[10px] text-secondary">{msg}</p>}
            </div>
          );
        })()}

        {widget.widget_type === "vertical_slider" && (() => {
          const min = typeof cfg.min === "number" ? cfg.min : (datastream?.min_value ?? 0);
          const max = typeof cfg.max === "number" ? cfg.max : (datastream?.max_value ?? 100);
          const step = typeof cfg.step === "number" ? cfg.step : datastream?.data_type === "integer" ? 1 : 0.5;
          const current =
            sliderDraft ??
            (typeof state?.value === "number" ? String(state.value) : String(min));
          return (
            <div className="flex flex-col items-center gap-2">
              <div className="flex h-28 items-center justify-center">
                <input
                  type="range"
                  aria-label={widget.title}
                  min={min}
                  max={max}
                  step={step}
                  disabled={controlsDisabled}
                  value={Number(current) || min}
                  onChange={(e) => setSliderDraft(e.target.value)}
                  className="h-2 w-24 -rotate-90 accent-[#FF6326] touch-none"
                />
              </div>
              <div className="font-mono text-xs text-foreground">
                {current}
                {displayUnit ? ` ${displayUnit}` : ""}
              </div>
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
                Apply
              </Button>
            </div>
          );
        })()}

        {(widget.widget_type === "dropdown" || widget.widget_type === "segmented") && (() => {
          const opts = Array.isArray(cfg.options) && cfg.options.length > 0
            ? (cfg.options as { label: string; value: string | number | boolean }[])
            : [
                { label: "Off", value: datastream?.data_type === "boolean" ? false : datastream?.data_type === "string" ? "off" : 0 },
                { label: "Low", value: datastream?.data_type === "boolean" ? true : datastream?.data_type === "string" ? "low" : 25 },
                { label: "High", value: datastream?.data_type === "boolean" ? true : datastream?.data_type === "string" ? "high" : 100 },
              ];
          return widget.widget_type === "dropdown" ? (
            <div className="space-y-2">
              <select
                aria-label={widget.title}
                disabled={controlsDisabled}
                defaultValue=""
                onChange={(e) => {
                  const chosen = opts[Number(e.target.value)];
                  if (chosen) void dispatch(chosen.value);
                }}
                className="h-9 w-full rounded-md border border-border bg-surface px-2.5 text-xs text-foreground"
              >
                <option value="" disabled>
                  Select option...
                </option>
                {opts.map((o, idx) => (
                  <option key={o.label} value={idx}>
                    {o.label} ({String(o.value)})
                  </option>
                ))}
              </select>
              <p className="font-mono text-[10px] text-muted">
                Reported: {state ? String(state.value) : "—"} {msg ? `· ${msg}` : ""}
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-1">
                {opts.map((o) => {
                  const active = state && String(state.value) === String(o.value);
                  return (
                    <Button
                      key={o.label}
                      type="button"
                      size="sm"
                      variant={active ? "primary" : "secondary"}
                      disabled={controlsDisabled}
                      onClick={() => void dispatch(o.value)}
                      className="flex-1 text-xs"
                    >
                      {o.label}
                    </Button>
                  );
                })}
              </div>
              {msg && <p className="font-mono text-[10px] text-secondary">{msg}</p>}
            </div>
          );
        })()}

        {widget.widget_type === "momentary" && (() => {
          const onVal =
            cfg.pressValue !== undefined
              ? (cfg.pressValue as boolean | number | string)
              : datastream?.data_type === "boolean"
                ? true
                : 1;
          const offVal =
            cfg.releaseValue !== undefined
              ? (cfg.releaseValue as boolean | number | string)
              : datastream?.data_type === "boolean"
                ? false
                : 0;
          const label = (typeof cfg.buttonLabel === "string" && cfg.buttonLabel) || "Hold to Trigger";
          return (
            <div className="space-y-2">
              <Button
                type="button"
                size="sm"
                disabled={controlsDisabled}
                onPointerDown={() => void dispatch(onVal)}
                onPointerUp={() => void dispatch(offVal)}
                onPointerCancel={() => void dispatch(offVal)}
                className="w-full touch-none select-none"
              >
                {label}
              </Button>
              <p className="font-mono text-[10px] text-muted">
                Press: {JSON.stringify(onVal)} · Release: {JSON.stringify(offVal)}
              </p>
            </div>
          );
        })()}

        {widget.widget_type === "led_indicator" && (() => {
          const rawVal = state?.value;
          const isNum = typeof rawVal === "number";
          const tone = resolveThresholdTone(isNum ? rawVal : null, cfg);
          const active =
            typeof rawVal === "boolean"
              ? rawVal
              : typeof rawVal === "number"
                ? rawVal > 0
                : typeof rawVal === "string" && rawVal !== "false" && rawVal !== "0" && rawVal !== "#000000";
          const dotColor =
            tone === "critical"
              ? "#EF4444"
              : tone === "warn"
                ? "#F59E0B"
                : active
                  ? "#22C55E"
                  : "#3F3F46";
          return (
            <div className="flex items-center gap-3 py-1">
              <span
                className="h-5 w-5 shrink-0 rounded-full border border-border transition-shadow"
                style={{
                  backgroundColor: dotColor,
                  boxShadow: active || tone !== "normal" ? `0 0 12px ${dotColor}80` : "none",
                }}
              />
              <div className="font-mono text-xs">
                <div className="font-semibold text-foreground">
                  {state ? String(state.value) : "No signal"}
                </div>
                <div className="text-[10px] text-muted">
                  {tone !== "normal" ? `Threshold: ${tone}` : active ? "Active" : "Inactive"}
                </div>
              </div>
            </div>
          );
        })()}

        {widget.widget_type === "progress_bar" && (() => {
          const min = typeof cfg.min === "number" ? cfg.min : (datastream?.min_value ?? 0);
          const max = typeof cfg.max === "number" ? cfg.max : (datastream?.max_value ?? 100);
          const numVal = typeof state?.value === "number" ? state.value : null;
          const span = max > min ? max - min : 100;
          const pct = numVal === null ? 0 : Math.min(100, Math.max(0, ((numVal - min) / span) * 100));
          const tone = resolveThresholdTone(numVal, cfg);
          const barClass =
            tone === "critical"
              ? "bg-destructive"
              : tone === "warn"
                ? "bg-warning"
                : "bg-brand";
          return (
            <div className="space-y-2">
              <div className="flex items-baseline justify-between font-mono text-xs">
                <span className="text-lg font-bold text-foreground">
                  {numVal !== null ? `${numVal}${displayUnit ? ` ${displayUnit}` : ""}` : "—"}
                </span>
                <span className="text-[10px] text-muted">{Math.round(pct)}%</span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-elevated">
                <div
                  className={`h-full transition-[width] duration-300 motion-reduce:transition-none ${barClass}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
              <div className="flex justify-between font-mono text-[10px] text-muted">
                <span>{min}</span>
                <span>{max}</span>
              </div>
            </div>
          );
        })()}

        {widget.widget_type === "multi_chart" && (() => {
          const seriesList =
            runtime.extraSeries && runtime.extraSeries.length > 0
              ? runtime.extraSeries
              : history
                ? [history]
                : [];
          const colors = ["#FF6326", "#22C55E", "#38BDF8", "#A855F7"];
          const allValues = seriesList.flatMap((s) => s.points.map((p) => p.value));
          if (allValues.length === 0) {
            return (
              <div className="flex h-28 items-center justify-center rounded border border-dashed border-border font-mono text-xs text-muted">
                No multi-channel data points yet
              </div>
            );
          }
          let minV = Math.min(...allValues);
          let maxV = Math.max(...allValues);
          if (minV === maxV) {
            minV -= 1;
            maxV += 1;
          }
          const w = 320;
          const h = 96;
          const pad = 10;
          return (
            <div className="space-y-1.5">
              <svg viewBox={`0 0 ${w} ${h}`} className="h-28 w-full rounded border border-border bg-background/50 p-1">
                {seriesList.slice(0, 4).map((s, sIdx) => {
                  const pts = s.points;
                  if (pts.length === 0) return null;
                  const poly = pts
                    .map((p, i) => {
                      const x = pts.length === 1 ? w / 2 : pad + (i / (pts.length - 1)) * (w - pad * 2);
                      const y = pad + (h - pad * 2) - ((p.value - minV) / (maxV - minV)) * (h - pad * 2);
                      return `${x.toFixed(1)},${y.toFixed(1)}`;
                    })
                    .join(" ");
                  return (
                    <polyline
                      key={s.datastreamId}
                      fill="none"
                      stroke={colors[sIdx % colors.length]}
                      strokeWidth={2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={poly}
                    />
                  );
                })}
              </svg>
              <div className="flex flex-wrap gap-3 font-mono text-[10px]">
                {seriesList.slice(0, 4).map((s, idx) => (
                  <span key={s.datastreamId} className="inline-flex items-center gap-1 text-secondary">
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: colors[idx % colors.length] }}
                    />
                    {s.channelKey}
                  </span>
                ))}
              </div>
            </div>
          );
        })()}

        {widget.widget_type === "event_list" && (() => {
          const evts = (runtime.projectEvents ?? []).filter(
            (e) => !device || e.device_id === device.id
          );
          return (
            <div className="max-h-36 space-y-1.5 overflow-y-auto font-mono text-[11px]">
              {evts.length === 0 ? (
                <p className="text-muted">No recent events for this device.</p>
              ) : (
                evts.slice(0, 8).map((ev) => (
                  <div key={ev.id} className="flex items-start justify-between gap-2 border-b border-border/50 pb-1">
                    <span className="truncate text-foreground">{ev.summary}</span>
                    <span className="shrink-0 text-[10px] text-muted">
                      {new Date(ev.created_at).toLocaleTimeString()}
                    </span>
                  </div>
                ))
              )}
            </div>
          );
        })()}

        {widget.widget_type === "data_table" && (
          <div className="max-h-40 overflow-x-auto font-mono text-[11px]">
            {recentTelemetry.length === 0 ? (
              <p className="text-muted">No recent telemetry records.</p>
            ) : (
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-border text-[10px] text-muted">
                    <th className="py-1 pr-2">Time</th>
                    <th className="py-1">Values</th>
                  </tr>
                </thead>
                <tbody>
                  {recentTelemetry.slice(0, 6).map((t) => (
                    <tr key={t.id} className="border-b border-border/40">
                      <td className="py-1 pr-2 whitespace-nowrap text-muted">
                        {new Date(t.recorded_at).toLocaleTimeString()}
                      </td>
                      <td className="py-1 text-foreground break-all">{JSON.stringify(t.values)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
