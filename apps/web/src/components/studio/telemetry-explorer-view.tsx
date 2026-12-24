"use client";

import React, { useState } from "react";
import { Download, History, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { ProjectTelemetryExplorerResult } from "@/lib/explorer-service";
import { TELEMETRY_RANGES, type TelemetryRange } from "@/lib/phase03-validation";
import { cn } from "@/lib/utils";

interface TelemetryExplorerViewProps {
  initialData: ProjectTelemetryExplorerResult;
}

export function TelemetryExplorerView({ initialData }: TelemetryExplorerViewProps) {
  const [data, setData] = useState<ProjectTelemetryExplorerResult>(initialData);
  const [range, setRange] = useState<TelemetryRange>(initialData.range);
  const [deviceId, setDeviceId] = useState<string>("");
  const [channelKey, setChannelKey] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function runQuery(next: {
    range?: TelemetryRange;
    deviceId?: string;
    channelKey?: string;
    page?: number;
  }) {
    const r = next.range ?? range;
    const d = next.deviceId ?? deviceId;
    const c = next.channelKey ?? channelKey;
    const p = next.page ?? 1;

    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        range: r,
        page: String(p),
        limit: String(data.pageSize),
      });
      if (d) qs.set("deviceId", d);
      if (c) qs.set("channel", c);

      const res = await fetch(`/api/v1/projects/${data.projectId}/telemetry?${qs.toString()}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.error?.message || "Failed to load telemetry records.");
        return;
      }
      setData(json.data as ProjectTelemetryExplorerResult);
    } catch {
      setError("Network error while querying telemetry history.");
    } finally {
      setLoading(false);
    }
  }

  function buildCsvHref(): string {
    const qs = new URLSearchParams({
      range,
      format: "csv",
    });
    if (deviceId) qs.set("deviceId", deviceId);
    if (channelKey) qs.set("channel", channelKey);
    return `/api/v1/projects/${data.projectId}/telemetry?${qs.toString()}`;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <History className="h-5 w-5 text-brand" aria-hidden="true" />
            <h2 className="font-display text-xl font-bold tracking-tight">
              Historical Telemetry Explorer
            </h2>
          </div>
          <p className="mt-1 text-sm text-secondary">
            Bounded 1H / 24H / 7D inspection across project devices with summary aggregates and CSV
            export (safe formula-neutralized output).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={buildCsvHref()}
            download
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-brand px-3 text-xs font-semibold text-brand-foreground hover:opacity-95"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export CSV
          </a>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => void runQuery({ page: data.page })}
            disabled={loading}
          >
            <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
            Refresh
          </Button>
        </div>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="grid gap-3 p-4 sm:grid-cols-3">
          <div className="space-y-1">
            <span className="block text-xs font-medium text-secondary">Time Window (max 7d)</span>
            <div className="inline-flex w-full rounded-md border border-border bg-background p-0.5">
              {TELEMETRY_RANGES.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => {
                    setRange(r);
                    void runQuery({ range: r, page: 1 });
                  }}
                  className={cn(
                    "flex-1 rounded py-1.5 font-mono text-xs uppercase transition-colors",
                    range === r
                      ? "bg-brand font-semibold text-brand-foreground"
                      : "text-secondary hover:text-foreground"
                  )}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="exp-dev" className="block text-xs font-medium text-secondary">
              Device
            </label>
            <select
              id="exp-dev"
              value={deviceId}
              onChange={(e) => {
                const nextDev = e.target.value;
                setDeviceId(nextDev);
                void runQuery({ deviceId: nextDev, page: 1 });
              }}
              className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground"
            >
              <option value="">All Project Devices</option>
              {data.devices.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="exp-ch" className="block text-xs font-medium text-secondary">
              Channel
            </label>
            <select
              id="exp-ch"
              value={channelKey}
              onChange={(e) => {
                const nextCh = e.target.value;
                setChannelKey(nextCh);
                void runQuery({ channelKey: nextCh, page: 1 });
              }}
              className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground"
            >
              <option value="">All Channels</option>
              {data.channelKeys.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </div>
        </CardContent>
      </Card>

      {error && (
        <div
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-2 text-xs text-destructive"
        >
          {error}
        </div>
      )}

      {/* Summary Aggregates */}
      {data.stats.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {data.stats.map((st) => (
            <Card key={st.channelKey}>
              <CardHeader className="pb-2">
                <CardDescription className="font-mono text-xs">{st.channelKey}</CardDescription>
                <CardTitle className="text-sm">{st.name}</CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-3 gap-2 font-mono text-xs">
                <div>
                  <span className="text-[10px] text-muted">MIN</span>
                  <div className="text-foreground">{st.min ?? "—"}</div>
                </div>
                <div>
                  <span className="text-[10px] text-muted">AVG</span>
                  <div className="text-foreground">{st.avg ?? "—"}</div>
                </div>
                <div>
                  <span className="text-[10px] text-muted">MAX</span>
                  <div className="text-foreground">{st.max ?? "—"}</div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Paginated Batches Table */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
          <div>
            <CardTitle className="text-sm">Recorded Batches ({data.totalCount})</CardTitle>
            <CardDescription className="text-xs">
              Page {data.page} of {data.totalPages} · Local time shown alongside UTC export
            </CardDescription>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={loading || data.page <= 1}
              onClick={() => void runQuery({ page: data.page - 1 })}
            >
              Prev
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={loading || data.page >= data.totalPages}
              onClick={() => void runQuery({ page: data.page + 1 })}
            >
              Next
            </Button>
          </div>
        </CardHeader>

        <CardContent>
          {data.rows.length === 0 ? (
            <p className="font-mono text-xs text-muted">
              No telemetry records matched the selected filter window.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left font-mono text-xs">
                <thead>
                  <tr className="border-b border-border text-muted">
                    <th className="py-2 pr-3">Recorded (Local)</th>
                    <th className="py-2 pr-3">Device</th>
                    <th className="py-2 pr-3">Message ID</th>
                    <th className="py-2">Values</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {data.rows.map((row) => (
                    <tr key={row.id}>
                      <td className="py-2 pr-3 whitespace-nowrap text-foreground">
                        {new Date(row.recordedAt).toLocaleString()}
                      </td>
                      <td className="py-2 pr-3 whitespace-nowrap text-secondary">
                        {row.deviceName}
                      </td>
                      <td className="py-2 pr-3 whitespace-nowrap text-muted">{row.messageId}</td>
                      <td className="py-2 text-foreground">{JSON.stringify(row.values)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
