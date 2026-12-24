"use client";

import React, { useMemo, useState } from "react";
import { LineChart, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { TelemetryRange } from "@/lib/phase03-validation";
import type { ChannelHistorySeries } from "@/lib/telemetry-history-service";
import { cn } from "@/lib/utils";

interface TelemetryLineChartProps {
  series: ChannelHistorySeries[];
  range: TelemetryRange;
  onRangeChange: (nextRange: TelemetryRange) => void;
  onRefresh?: () => void;
  loading?: boolean;
  error?: string | null;
}

const RANGE_OPTIONS: { value: TelemetryRange; label: string }[] = [
  { value: "1h", label: "1H" },
  { value: "24h", label: "24H" },
  { value: "7d", label: "7D" },
];

function formatNumber(val: number | null, unit: string): string {
  if (val === null || !Number.isFinite(val)) return "—";
  const formatted = Number.isInteger(val) ? String(val) : val.toFixed(2).replace(/\.?0+$/, "");
  return unit ? `${formatted} ${unit}` : formatted;
}

function formatShortTime(iso: string, range: TelemetryRange): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  if (range === "7d") {
    return d.toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  }
  return d.toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function ChannelChartCard({
  channel,
  range,
}: {
  channel: ChannelHistorySeries;
  range: TelemetryRange;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const geometry = useMemo(() => {
    const pts = channel.points;
    if (pts.length === 0) return null;

    const width = 560;
    const height = 160;
    const padX = 16;
    const padY = 18;
    const innerW = width - padX * 2;
    const innerH = height - padY * 2;

    const values = pts.map((p) => p.value);
    let minV = Math.min(...values);
    let maxV = Math.max(...values);
    if (minV === maxV) {
      minV -= 1;
      maxV += 1;
    }

    const coords = pts.map((pt, i) => {
      const x =
        pts.length === 1
          ? padX + innerW / 2
          : padX + (i / (pts.length - 1)) * innerW;
      const y = padY + innerH - ((pt.value - minV) / (maxV - minV)) * innerH;
      return { x, y, pt };
    });

    const polyline = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
    const areaPath =
      coords.length >= 2
        ? `M ${coords[0]!.x.toFixed(1)},${(padY + innerH).toFixed(1)} ` +
          coords.map((c) => `L ${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ") +
          ` L ${coords[coords.length - 1]!.x.toFixed(1)},${(padY + innerH).toFixed(1)} Z`
        : "";

    return { width, height, padX, padY, innerW, innerH, coords, polyline, areaPath, minV, maxV };
  }, [channel.points]);

  const activeIdx =
    hoveredIdx !== null && geometry && hoveredIdx < geometry.coords.length
      ? hoveredIdx
      : geometry
        ? geometry.coords.length - 1
        : null;
  const activeCoord =
    activeIdx !== null && geometry ? geometry.coords[activeIdx] ?? null : null;

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="font-mono text-xs text-secondary">{channel.channelKey}</span>
            <CardTitle className="text-sm">{channel.name}</CardTitle>
          </div>
          <div className="text-right font-mono text-xs">
            <div className="font-semibold text-foreground">
              {activeCoord
                ? formatNumber(activeCoord.pt.value, channel.unit)
                : formatNumber(channel.latest, channel.unit)}
            </div>
            <div className="text-[10px] text-muted">
              {activeCoord
                ? formatShortTime(activeCoord.pt.recordedAt, range)
                : `${channel.sampleCount} samples`}
            </div>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        {!geometry ? (
          <div className="flex h-40 items-center justify-center rounded-md border border-dashed border-border bg-elevated/20 px-4 text-center font-mono text-xs text-muted">
            No numeric telemetry recorded in this {range.toUpperCase()} window.
          </div>
        ) : (
          <div className="rounded-md border border-border bg-background/60 p-2">
            <svg
              viewBox={`0 0 ${geometry.width} ${geometry.height}`}
              className="h-40 w-full overflow-visible"
              role="img"
              aria-label={`${channel.name} historical telemetry chart (${channel.sampleCount} samples)`}
              onMouseLeave={() => setHoveredIdx(null)}
            >
              {/* Horizontal blueprint gridlines */}
              {[0, 0.5, 1].map((frac) => {
                const y = geometry.padY + geometry.innerH * frac;
                return (
                  <line
                    key={frac}
                    x1={geometry.padX}
                    x2={geometry.width - geometry.padX}
                    y1={y}
                    y2={y}
                    className="stroke-border"
                    strokeDasharray="3 3"
                    strokeWidth={1}
                  />
                );
              })}

              {geometry.areaPath && (
                <path d={geometry.areaPath} className="fill-brand/10" />
              )}

              {geometry.coords.length >= 2 && (
                <polyline
                  fill="none"
                  className="stroke-brand"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={geometry.polyline}
                />
              )}

              {activeCoord && (
                <line
                  x1={activeCoord.x}
                  x2={activeCoord.x}
                  y1={geometry.padY}
                  y2={geometry.padY + geometry.innerH}
                  className="stroke-brand/40"
                  strokeDasharray="2 2"
                  strokeWidth={1}
                />
              )}

              {geometry.coords.map((c, idx) => {
                const isSelected = idx === activeIdx;
                return (
                  <g key={`${c.pt.recordedAt}-${idx}`}>
                    <circle
                      cx={c.x}
                      cy={c.y}
                      r={isSelected ? 4.5 : geometry.coords.length <= 24 ? 2.5 : 0}
                      className={isSelected ? "fill-brand stroke-background" : "fill-brand/80"}
                      strokeWidth={isSelected ? 1.5 : 0}
                    />
                    <circle
                      cx={c.x}
                      cy={c.y}
                      r={10}
                      fill="transparent"
                      className="cursor-crosshair"
                      tabIndex={0}
                      aria-label={`${formatShortTime(c.pt.recordedAt, range)}: ${formatNumber(c.pt.value, channel.unit)}`}
                      onMouseEnter={() => setHoveredIdx(idx)}
                      onFocus={() => setHoveredIdx(idx)}
                    />
                  </g>
                );
              })}
            </svg>
          </div>
        )}

        <dl className="grid grid-cols-4 gap-2 border-t border-border pt-2 font-mono text-[11px]">
          <div>
            <dt className="text-muted">MIN</dt>
            <dd className="text-foreground">{formatNumber(channel.min, channel.unit)}</dd>
          </div>
          <div>
            <dt className="text-muted">AVG</dt>
            <dd className="text-foreground">{formatNumber(channel.avg, channel.unit)}</dd>
          </div>
          <div>
            <dt className="text-muted">MAX</dt>
            <dd className="text-foreground">{formatNumber(channel.max, channel.unit)}</dd>
          </div>
          <div>
            <dt className="text-muted">SAMPLES</dt>
            <dd className="text-foreground">{channel.sampleCount}</dd>
          </div>
        </dl>
      </CardContent>
    </Card>
  );
}

export function TelemetryLineChart({
  series,
  range,
  onRangeChange,
  onRefresh,
  loading = false,
  error = null,
}: TelemetryLineChartProps) {
  return (
    <section aria-label="Historical telemetry charts" className="space-y-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <LineChart className="h-4 w-4 text-brand" aria-hidden="true" />
          <h3 className="font-display text-base font-semibold">Bounded Telemetry History</h3>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="History window"
            className="inline-flex rounded-md border border-border bg-surface p-0.5"
          >
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => onRangeChange(opt.value)}
                disabled={loading}
                aria-pressed={range === opt.value}
                className={cn(
                  "rounded px-2.5 py-1 font-mono text-xs transition-colors",
                  range === opt.value
                    ? "bg-brand font-semibold text-brand-foreground"
                    : "text-secondary hover:text-foreground"
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {onRefresh && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={onRefresh}
              disabled={loading}
            >
              <RefreshCw
                className={cn("h-3.5 w-3.5", loading && "animate-spin")}
                aria-hidden="true"
              />
              Sync
            </Button>
          )}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-2 text-xs text-destructive"
        >
          {error}
        </div>
      )}

      {series.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">No numeric channels to chart</CardTitle>
            <CardDescription className="text-xs">
              Configure integer or float datastreams to inspect 1H, 24H, or 7D trend charts.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {series.map((ch) => (
            <ChannelChartCard key={ch.datastreamId} channel={ch} range={range} />
          ))}
        </div>
      )}
    </section>
  );
}
