"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Cpu, Pencil, Wifi, WifiOff } from "lucide-react";
import { CommandControlPanel } from "@/components/monitoring/command-control-panel";
import { TelemetryLineChart } from "@/components/monitoring/telemetry-line-chart";
import { WidgetRenderer, type WidgetRuntimeContext } from "@/components/studio/widget-renderer";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { computeDeviceConnectivity } from "@/lib/connectivity";
import type { TelemetryRange } from "@/lib/phase03-validation";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import type { ChannelHistorySeries } from "@/lib/telemetry-history-service";
import type {
  CommandRow,
  DashboardRow,
  DatastreamRow,
  DeviceRow,
  DeviceStateRow,
  EventRow,
  TelemetryRow,
  WidgetRow,
} from "@/types/database";

interface DeviceMonitorSnapshot {
  device: DeviceRow;
  datastreams: DatastreamRow[];
  states: DeviceStateRow[];
  commands: CommandRow[];
  historySeries: ChannelHistorySeries[];
  recentTelemetry?: Pick<TelemetryRow, "id" | "message_id" | "recorded_at" | "values">[];
}

interface DashboardDetailViewProps {
  projectId: string;
  dashboard: DashboardRow;
  initialWidgets?: WidgetRow[];
  initialSnapshots: DeviceMonitorSnapshot[];
  initialEvents?: EventRow[];
}

export function DashboardDetailView({
  projectId,
  dashboard,
  initialWidgets = [],
  initialSnapshots,
  initialEvents = [],
}: DashboardDetailViewProps) {
  const [snapshots, setSnapshots] = useState<DeviceMonitorSnapshot[]>(initialSnapshots);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>(
    initialSnapshots[0]?.device.id ?? ""
  );
  const [range, setRange] = useState<TelemetryRange>("24h");
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [realtimeActive, setRealtimeActive] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const activeSnapshot = useMemo(
    () => snapshots.find((s) => s.device.id === selectedDeviceId) ?? snapshots[0] ?? null,
    [snapshots, selectedDeviceId]
  );

  const connectivity = useMemo(
    () => (activeSnapshot ? computeDeviceConnectivity(activeSnapshot.device, nowMs) : null),
    [activeSnapshot, nowMs]
  );

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 5000);
    return () => clearInterval(timer);
  }, []);

  const loadHistory = useCallback(
    async (deviceId: string, nextRange: TelemetryRange) => {
      if (!deviceId) return;
      setLoadingHistory(true);
      setHistoryError(null);
      try {
        const res = await fetch(`/api/v1/devices/${deviceId}/telemetry?range=${nextRange}`, {
          cache: "no-store",
        });
        const json = await res.json();
        if (!res.ok || !json.success) {
          setHistoryError(json.error?.message || "Unable to load telemetry history.");
          return;
        }
        const series = (json.data?.series ?? []) as ChannelHistorySeries[];
        setSnapshots((prev) =>
          prev.map((snap) =>
            snap.device.id === deviceId ? { ...snap, historySeries: series } : snap
          )
        );
      } catch {
        setHistoryError("Network error while loading telemetry history.");
      } finally {
        setLoadingHistory(false);
      }
    },
    []
  );

  const handleRangeChange = useCallback(
    (nextRange: TelemetryRange) => {
      setRange(nextRange);
      if (activeSnapshot) {
        void loadHistory(activeSnapshot.device.id, nextRange);
      }
    },
    [activeSnapshot, loadHistory]
  );

  const upsertCommand = useCallback((cmd: CommandRow) => {
    setSnapshots((prev) =>
      prev.map((snap) => {
        if (snap.device.id !== cmd.device_id) return snap;
        const idx = snap.commands.findIndex((c) => c.id === cmd.id);
        const nextCommands =
          idx === -1
            ? [cmd, ...snap.commands].slice(0, 25)
            : snap.commands.map((c) => (c.id === cmd.id ? cmd : c));
        return { ...snap, commands: nextCommands };
      })
    );
  }, []);

  useEffect(() => {
    const devId = activeSnapshot?.device.id;
    if (!devId) return;

    const supabase = createBrowserSupabaseClient();
    if (!supabase) return;

    let cancelled = false;
    let activeChannel: ReturnType<typeof supabase.channel> | null = null;

    void (async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (cancelled || !session?.access_token) return;

      await supabase.realtime.setAuth(session.access_token);
      if (cancelled) return;

      const ch = supabase
        .channel(`flux-dash-${dashboard.id}-${devId}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "device_state", filter: `device_id=eq.${devId}` },
          (payload) => {
            const row = payload.new as DeviceStateRow | undefined;
            if (!row?.datastream_id) return;
            setSnapshots((prev) =>
              prev.map((snap) => {
                if (snap.device.id !== devId) return snap;
                const idx = snap.states.findIndex((s) => s.datastream_id === row.datastream_id);
                const nextStates =
                  idx === -1
                    ? [...snap.states, row]
                    : snap.states.map((s) => (s.datastream_id === row.datastream_id ? row : s));
                return { ...snap, states: nextStates };
              })
            );
            setNowMs(Date.now());
            void loadHistory(devId, range);
          }
        )
        .on(
          "postgres_changes",
          { event: "UPDATE", schema: "public", table: "devices", filter: `id=eq.${devId}` },
          (payload) => {
            const nextDev = payload.new as DeviceRow | undefined;
            if (!nextDev?.id) return;
            setSnapshots((prev) =>
              prev.map((snap) => (snap.device.id === devId ? { ...snap, device: nextDev } : snap))
            );
            setNowMs(Date.now());
          }
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "commands", filter: `device_id=eq.${devId}` },
          (payload) => {
            const cmd = payload.new as CommandRow | undefined;
            if (cmd?.id) {
              upsertCommand(cmd);
              setNowMs(Date.now());
            }
          }
        )
        .subscribe((status) => {
          if (!cancelled) {
            setRealtimeActive(status === "SUBSCRIBED");
          }
        });

      activeChannel = ch;
    })();

    return () => {
      cancelled = true;
      if (activeChannel) void supabase.removeChannel(activeChannel);
    };
  }, [activeSnapshot?.device.id, dashboard.id, loadHistory, range, upsertCommand]);

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-2xl font-bold tracking-tight">{dashboard.name}</h2>
            <Badge variant="success">Custom Layout</Badge>
          </div>
          {dashboard.description && (
            <p className="mt-1 text-sm text-secondary">{dashboard.description}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/app/projects/${projectId}/dashboards/${dashboard.id}/edit`}
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-brand px-3 text-xs font-semibold text-brand-foreground hover:opacity-95"
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            Edit in Studio
          </Link>
          {snapshots.length > 0 && (
            <select
              aria-label="Select monitored device"
              value={activeSnapshot?.device.id ?? ""}
              onChange={(e) => {
                const nextId = e.target.value;
                setSelectedDeviceId(nextId);
                void loadHistory(nextId, range);
              }}
              className="h-9 rounded-md border border-border bg-background px-3 text-sm text-foreground"
            >
              {snapshots.map((s) => (
                <option key={s.device.id} value={s.device.id}>
                  {s.device.name} ({s.device.mqtt_username})
                </option>
              ))}
            </select>
          )}

          <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-2.5 py-1.5 font-mono text-[11px] text-secondary">
            {realtimeActive ? (
              <>
                <Wifi className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                Realtime Active
              </>
            ) : (
              <>
                <WifiOff className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                Standard Sync
              </>
            )}
          </span>
        </div>
      </div>

      {initialWidgets.length > 0 && (
        <section aria-label="Configured dashboard widgets" className="space-y-3">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {initialWidgets.map((w) => {
              const b = (w.bindings ?? {}) as {
                device_id?: string | null;
                datastream_id?: string | null;
                channels?: { device_id: string; datastream_id: string }[];
              };
              const l = (w.layout ?? {}) as { w?: number };
              const snap = b.device_id
                ? snapshots.find((s) => s.device.id === b.device_id) ?? null
                : null;
              const ds =
                snap && b.datastream_id
                  ? snap.datastreams.find((d) => d.id === b.datastream_id) ?? null
                  : null;
              const st =
                snap && ds
                  ? snap.states.find((s) => s.datastream_id === ds.id) ?? null
                  : null;
              const hist =
                snap && ds
                  ? snap.historySeries.find((h) => h.datastreamId === ds.id) ?? null
                  : null;

              const extraSeries = Array.isArray(b.channels)
                ? b.channels
                    .map((ch) => {
                      const cSnap = snapshots.find((s) => s.device.id === ch.device_id);
                      return cSnap?.historySeries.find((h) => h.datastreamId === ch.datastream_id) ?? null;
                    })
                    .filter((s): s is ChannelHistorySeries => s !== null)
                : undefined;

              const runtime: WidgetRuntimeContext = {
                device: snap?.device ?? null,
                datastream: ds,
                state: st,
                history: hist,
                extraSeries,
                projectEvents: initialEvents,
                commands: snap?.commands ?? [],
                recentTelemetry: snap?.recentTelemetry ?? [],
              };

              const span = Math.min(4, Math.max(1, Number(l.w) || 1));
              const colClass =
                span >= 4
                  ? "lg:col-span-4 sm:col-span-2"
                  : span === 3
                    ? "lg:col-span-3 sm:col-span-2"
                    : span === 2
                      ? "lg:col-span-2 sm:col-span-2"
                      : "col-span-1";

              return (
                <div key={w.id} className={colClass}>
                  <WidgetRenderer
                    widget={w}
                    runtime={runtime}
                    nowMs={nowMs}
                    onCommandDispatched={upsertCommand}
                  />
                </div>
              );
            })}
          </div>
        </section>
      )}

      {!activeSnapshot || !connectivity ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">No devices in this project yet</CardTitle>
            <CardDescription className="text-xs">
              Register a device under Devices to monitor telemetry charts and control actuators from
              this dashboard.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <div className="space-y-8">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-elevated/30 px-4 py-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <Cpu className="h-4 w-4 text-brand" aria-hidden="true" />
              <span className="font-semibold text-foreground">{activeSnapshot.device.name}</span>
              <Badge variant={connectivity.badgeVariant}>{connectivity.label}</Badge>
              <span className="text-secondary">{connectivity.description}</span>
            </div>
            <Link
              href={`/app/projects/${projectId}/devices/${activeSnapshot.device.id}`}
              className="font-mono text-xs text-brand hover:underline"
            >
              Device details →
            </Link>
          </div>

          <TelemetryLineChart
            series={activeSnapshot.historySeries}
            range={range}
            onRangeChange={handleRangeChange}
            onRefresh={() => void loadHistory(activeSnapshot.device.id, range)}
            loading={loadingHistory}
            error={historyError}
          />

          <CommandControlPanel
            projectId={projectId}
            device={activeSnapshot.device}
            connectivity={connectivity}
            datastreams={activeSnapshot.datastreams}
            states={activeSnapshot.states}
            commands={activeSnapshot.commands}
            nowMs={nowMs}
            onCommandUpdated={upsertCommand}
          />
        </div>
      )}
    </div>
  );
}
