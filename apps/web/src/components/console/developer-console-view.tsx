"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ChevronDown,
  ChevronRight,
  Pause,
  Play,
  RefreshCw,
  Send,
  Terminal,
} from "lucide-react";
import type { EventRow, EventSeverity, EventType } from "@/types/database";
import type { ConsoleDeviceSummary, ProjectEventsResult } from "@/lib/events-service";
import {
  EVENT_SEVERITIES,
  EVENT_TYPES,
  MIN_SIMULATOR_INTERVAL_SECONDS,
} from "@/lib/phase05-validation";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { sanitizeEventRow } from "@/lib/events-service";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface DeveloperConsoleViewProps {
  initialData: ProjectEventsResult;
}

const EVENT_TYPE_BADGE: Record<EventType, "default" | "brand" | "success" | "warning" | "destructive"> = {
  telemetry: "success",
  status: "default",
  command: "brand",
  ack: "success",
  log: "default",
  system: "warning",
};

const SEVERITY_BADGE: Record<EventSeverity, "default" | "warning" | "destructive"> = {
  info: "default",
  warn: "warning",
  error: "destructive",
};

function formatUtcShort(iso: string): string {
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

export function DeveloperConsoleView({ initialData }: DeveloperConsoleViewProps) {
  const [events, setEvents] = useState<EventRow[]>(initialData.events);
  const [devices] = useState<ConsoleDeviceSummary[]>(initialData.devices);
  const [deviceFilter, setDeviceFilter] = useState<string>("");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [severityFilter, setSeverityFilter] = useState<string>("all");
  const [expandedIds, setExpandedIds] = useState<Record<number, boolean>>({});
  const [paused, setPaused] = useState(false);
  const [realtimeStatus, setRealtimeStatus] = useState<"connecting" | "connected" | "polling">(
    "connecting"
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Virtual Simulator Burst Form State
  const virtualDevices = useMemo(
    () =>
      devices.filter(
        (d) =>
          d.hardware_type === "virtual_simulator" &&
          !d.is_archived &&
          d.provisioning_status === "provisioned"
      ),
    [devices]
  );
  const [simDeviceId, setSimDeviceId] = useState<string>(virtualDevices[0]?.id ?? "");
  const [simPassword, setSimPassword] = useState<string>("");
  const [simTemp, setSimTemp] = useState<string>("25.4");
  const [simHumidity, setSimHumidity] = useState<string>("58");
  const [simRssi, setSimRssi] = useState<string>("-42");
  const [simAckCmdId, setSimAckCmdId] = useState<string>("");
  const [simBusy, setSimBusy] = useState(false);
  const [simFeedback, setSimFeedback] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const deviceNameMap = useMemo(() => {
    const map = new Map<string, ConsoleDeviceSummary>();
    for (const d of devices) {
      map.set(d.id, d);
    }
    return map;
  }, [devices]);

  const fetchEvents = useCallback(
    async (opts?: { deviceId?: string; type?: string; severity?: string }) => {
      const d = opts?.deviceId ?? deviceFilter;
      const t = opts?.type ?? typeFilter;
      const s = opts?.severity ?? severityFilter;

      setLoading(true);
      setError(null);
      try {
        const qs = new URLSearchParams({ type: t, severity: s, limit: "80" });
        if (d) qs.set("deviceId", d);

        const res = await fetch(
          `/api/v1/projects/${initialData.projectId}/events?${qs.toString()}`,
          { cache: "no-store" }
        );
        const json = await res.json();
        if (!res.ok || !json.success) {
          setError(json.error?.message || "Unable to load console events.");
          return;
        }
        setEvents((json.data?.events ?? []) as EventRow[]);
      } catch {
        setError("Network error while loading console events.");
      } finally {
        setLoading(false);
      }
    },
    [deviceFilter, initialData.projectId, severityFilter, typeFilter]
  );

  // Tenant-authorized Supabase Realtime subscription on public.events
  useEffect(() => {
    if (paused) return;

    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
      setRealtimeStatus("polling");
      return;
    }

    let cancelled = false;
    let activeChannel: ReturnType<typeof supabase.channel> | null = null;

    const {
      data: { subscription: authSub },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (nextSession?.access_token) {
        void supabase.realtime.setAuth(nextSession.access_token);
      }
    });

    void (async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (cancelled) return;
      if (!session?.access_token) {
        setRealtimeStatus("polling");
        return;
      }

      await supabase.realtime.setAuth(session.access_token);
      if (cancelled) return;

      const channel = supabase
        .channel(`flux-project-events-${initialData.projectId}`)
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "events",
            filter: `project_id=eq.${initialData.projectId}`,
          },
          (payload) => {
            const incoming = sanitizeEventRow(payload.new as EventRow);
            if (deviceFilter && incoming.device_id !== deviceFilter) return;
            if (typeFilter !== "all" && incoming.event_type !== typeFilter) return;
            if (severityFilter !== "all" && incoming.severity !== severityFilter) return;

            setEvents((prev) => {
              if (prev.some((e) => e.id === incoming.id)) return prev;
              return [incoming, ...prev].slice(0, 120);
            });
          }
        )
        .subscribe((status) => {
          if (cancelled) return;
          if (status === "SUBSCRIBED") {
            setRealtimeStatus("connected");
          } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
            setRealtimeStatus("polling");
          }
        });

      activeChannel = channel;
    })();

    return () => {
      cancelled = true;
      authSub.unsubscribe();
      if (activeChannel) {
        void supabase.removeChannel(activeChannel);
      }
    };
  }, [deviceFilter, initialData.projectId, paused, severityFilter, typeFilter]);

  function toggleExpand(id: number) {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  async function handleSimulatorSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!simDeviceId || simBusy) return;

    setSimBusy(true);
    setSimFeedback(null);

    try {
      const tempVal = Number(simTemp);
      const humVal = Number(simHumidity);
      const rssiVal = Number(simRssi);

      if (!Number.isFinite(tempVal) || !Number.isFinite(humVal) || !Number.isFinite(rssiVal)) {
        setSimFeedback({
          kind: "error",
          text: "Synthetic temperature, humidity, and RSSI values must be valid numbers.",
        });
        return;
      }

      const payload: Record<string, unknown> = {
        deviceId: simDeviceId,
        mqttPassword: simPassword,
        values: {
          temperature: tempVal,
          humidity: Math.round(humVal),
          rssi_dbm: Math.round(rssiVal),
        },
      };

      const trimmedCmd = simAckCmdId.trim();
      if (trimmedCmd) {
        payload.ackCommandId = trimmedCmd;
        payload.ackStatus = "acknowledged";
        payload.ackMessage = "Simulated virtual device ACK";
      }

      const res = await fetch(`/api/v1/projects/${initialData.projectId}/simulator`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        setSimFeedback({
          kind: "error",
          text: json.error?.message || "Virtual simulator burst failed.",
        });
        return;
      }

      setSimFeedback({
        kind: "success",
        text: `Published simulated burst ${json.data.messageId} over MQTTS TLS. Waiting for broker rule delivery into Console...`,
      });
      setTimeout(() => {
        void fetchEvents();
      }, 900);
    } catch {
      setSimFeedback({
        kind: "error",
        text: "Network error while triggering virtual device simulation.",
      });
    } finally {
      setSimBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Terminal className="h-5 w-5 text-brand" aria-hidden="true" />
            <h2 className="font-display text-xl font-bold tracking-tight">Developer Console</h2>
            <Badge variant={realtimeStatus === "connected" && !paused ? "success" : "default"}>
              {paused
                ? "Stream Paused"
                : realtimeStatus === "connected"
                  ? "Realtime Active"
                  : "Polling Mode"}
            </Badge>
          </div>
          <p className="mt-1 text-sm text-secondary">
            Live project event stream (telemetry, device status, commands, ACKs, and device logs).
            Credentials and tokens are automatically redacted; retention is {initialData.retentionDays} days.{" "}
            <Link
              href="/docs/explorer-and-console/debugging-communication-problems"
              className="font-medium text-accent-text underline decoration-brand/40 underline-offset-4 hover:decoration-brand"
            >
              Debugging guide &rarr;
            </Link>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setPaused((p) => !p)}
          >
            {paused ? (
              <>
                <Play className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                Resume Stream
              </>
            ) : (
              <>
                <Pause className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                Pause Stream
              </>
            )}
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={loading}
            onClick={() => void fetchEvents()}
          >
            <RefreshCw className={cn("mr-1.5 h-3.5 w-3.5", loading && "animate-spin")} aria-hidden="true" />
            Refresh
          </Button>
        </div>
      </div>

      {/* Filters */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">Event Stream Filters</CardTitle>
          <CardDescription className="text-xs">
            Filter up to 80 most recent events across devices in this project.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="console-device-filter" className="mb-1 block font-mono text-[11px] uppercase text-muted">
                Device
              </label>
              <select
                id="console-device-filter"
                value={deviceFilter}
                onChange={(e) => {
                  const val = e.target.value;
                  setDeviceFilter(val);
                  void fetchEvents({ deviceId: val });
                }}
                className="h-9 w-full rounded-md border border-border bg-surface px-3 text-sm text-foreground focus:border-brand focus:outline-none"
              >
                <option value="">All devices ({devices.length})</option>
                {devices.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.hardware_type === "virtual_simulator" ? "Simulated" : d.hardware_type})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="console-type-filter" className="mb-1 block font-mono text-[11px] uppercase text-muted">
                Event Type
              </label>
              <select
                id="console-type-filter"
                value={typeFilter}
                onChange={(e) => {
                  const val = e.target.value;
                  setTypeFilter(val);
                  void fetchEvents({ type: val });
                }}
                className="h-9 w-full rounded-md border border-border bg-surface px-3 text-sm text-foreground focus:border-brand focus:outline-none"
              >
                <option value="all">All event types</option>
                {EVENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t.toUpperCase()}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="console-severity-filter" className="mb-1 block font-mono text-[11px] uppercase text-muted">
                Severity
              </label>
              <select
                id="console-severity-filter"
                value={severityFilter}
                onChange={(e) => {
                  const val = e.target.value;
                  setSeverityFilter(val);
                  void fetchEvents({ severity: val });
                }}
                className="h-9 w-full rounded-md border border-border bg-surface px-3 text-sm text-foreground focus:border-brand focus:outline-none"
              >
                <option value="all">All severities</option>
                {EVENT_SEVERITIES.map((s) => (
                  <option key={s} value={s}>
                    {s.toUpperCase()}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {error && (
            <p role="alert" className="mt-3 rounded border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {error}
            </p>
          )}
        </CardContent>
      </Card>

      {/* Event Stream List */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="text-sm">Live Event Log</CardTitle>
            <span className="font-mono text-xs text-muted">{events.length} events shown</span>
          </div>
        </CardHeader>
        <CardContent>
          {events.length === 0 ? (
            <div className="rounded-md border border-dashed border-border p-8 text-center">
              <Activity className="mx-auto h-6 w-6 text-muted" aria-hidden="true" />
              <p className="mt-2 text-sm font-medium text-foreground">No matching events yet</p>
              <p className="mt-1 text-xs text-secondary">
                Publish telemetry from an ESP32 node or trigger a Virtual Simulator burst below to
                inspect live MQTT deliveries and command ACKs here.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-border rounded-md border border-border">
              {events.map((evt) => {
                const dev = evt.device_id ? deviceNameMap.get(evt.device_id) : undefined;
                const expanded = Boolean(expandedIds[evt.id]);
                const isSimulated = dev?.hardware_type === "virtual_simulator";

                return (
                  <div key={evt.id} className="bg-surface/40 px-3 py-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => toggleExpand(evt.id)}
                          aria-expanded={expanded}
                          className="inline-flex items-center gap-1 rounded px-1 py-0.5 text-secondary hover:bg-elevated hover:text-foreground"
                        >
                          {expanded ? (
                            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span className="sr-only">Toggle JSON payload</span>
                        </button>

                        <Badge variant={EVENT_TYPE_BADGE[evt.event_type]}>
                          {evt.event_type}
                        </Badge>
                        {evt.severity !== "info" && (
                          <Badge variant={SEVERITY_BADGE[evt.severity]}>{evt.severity}</Badge>
                        )}
                        {isSimulated && <Badge variant="warning">Simulated</Badge>}

                        <span className="font-medium text-foreground">
                          {dev ? dev.name : evt.device_id ? evt.device_id.slice(0, 8) : "Project"}
                        </span>
                        <span className="text-secondary">{evt.summary}</span>
                      </div>

                      <span className="font-mono text-[11px] text-muted">
                        {formatUtcShort(evt.created_at)}
                      </span>
                    </div>

                    {expanded && (
                      <pre className="mt-2 overflow-x-auto rounded border border-border bg-elevated p-2.5 font-mono text-[11px] text-foreground">
                        {JSON.stringify(evt.payload ?? {}, null, 2)}
                      </pre>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Virtual Device Simulator Runner + CLI Reference */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="text-base">Interactive Virtual Device Simulator</CardTitle>
              <Badge variant="warning">Simulated</Badge>
            </div>
            <CardDescription className="text-xs">
              Connects cleanly over MQTTS TLS port 8883 using a dedicated Virtual Simulator device
              credential. Physical ESP32 devices cannot be spoofed here.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {virtualDevices.length === 0 ? (
              <div className="space-y-3 rounded-md border border-dashed border-border p-4 text-xs text-secondary">
                <p>
                  No provisioned <strong className="text-foreground">Virtual Simulator</strong>{" "}
                  device exists in this project yet.
                </p>
                <p>
                  Register a device with hardware type{" "}
                  <code className="rounded bg-elevated px-1 py-0.5 font-mono">
                    Virtual Simulator
                  </code>
                  , configure its EMQX credentials, and verify broker connectivity to test simulated
                  telemetry and ACKs without hardware.
                </p>
                <Link
                  href={`/app/projects/${initialData.projectId}/devices`}
                  className="inline-flex items-center rounded-md border border-border bg-elevated px-3 py-1.5 font-medium text-foreground hover:border-brand/60"
                >
                  Go to Project Devices
                </Link>
              </div>
            ) : (
              <form onSubmit={handleSimulatorSubmit} className="space-y-3">
                <div>
                  <label htmlFor="sim-device-select" className="mb-1 block font-mono text-[11px] uppercase text-muted">
                    Virtual Simulator Device
                  </label>
                  <select
                    id="sim-device-select"
                    value={simDeviceId}
                    onChange={(e) => setSimDeviceId(e.target.value)}
                    className="h-9 w-full rounded-md border border-border bg-surface px-3 text-sm text-foreground focus:border-brand focus:outline-none"
                  >
                    {virtualDevices.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} ({d.mqtt_username})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="sim-mqtt-password" className="mb-1 block font-mono text-[11px] uppercase text-muted">
                    Device MQTT Password (never stored in browser)
                  </label>
                  <Input
                    id="sim-mqtt-password"
                    type="password"
                    value={simPassword}
                    onChange={(e) => setSimPassword(e.target.value)}
                    placeholder="Enter one-time device MQTT password"
                    required
                    minLength={8}
                    autoComplete="off"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label htmlFor="sim-temp" className="mb-1 block font-mono text-[11px] uppercase text-muted">
                      temperature
                    </label>
                    <Input
                      id="sim-temp"
                      type="number"
                      step="0.1"
                      value={simTemp}
                      onChange={(e) => setSimTemp(e.target.value)}
                    />
                  </div>
                  <div>
                    <label htmlFor="sim-humidity" className="mb-1 block font-mono text-[11px] uppercase text-muted">
                      humidity
                    </label>
                    <Input
                      id="sim-humidity"
                      type="number"
                      step="1"
                      value={simHumidity}
                      onChange={(e) => setSimHumidity(e.target.value)}
                    />
                  </div>
                  <div>
                    <label htmlFor="sim-rssi" className="mb-1 block font-mono text-[11px] uppercase text-muted">
                      rssi_dbm
                    </label>
                    <Input
                      id="sim-rssi"
                      type="number"
                      step="1"
                      value={simRssi}
                      onChange={(e) => setSimRssi(e.target.value)}
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="sim-ack-cmd" className="mb-1 block font-mono text-[11px] uppercase text-muted">
                    Optional Command UUID to Acknowledge
                  </label>
                  <Input
                    id="sim-ack-cmd"
                    type="text"
                    value={simAckCmdId}
                    onChange={(e) => setSimAckCmdId(e.target.value)}
                    placeholder="Leave empty for telemetry-only burst"
                  />
                </div>

                {simFeedback && (
                  <p
                    role="status"
                    className={cn(
                      "rounded border px-3 py-2 text-xs",
                      simFeedback.kind === "success"
                        ? "border-success/40 bg-success/10 text-success"
                        : "border-destructive/40 bg-destructive/10 text-destructive"
                    )}
                  >
                    {simFeedback.text}
                  </p>
                )}

                <Button type="submit" disabled={simBusy || !simDeviceId}>
                  <Send className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                  {simBusy ? "Publishing over MQTTS..." : "Publish Simulated Telemetry Burst"}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="text-base">Headless Simulator CLI &amp; Arduino SDK</CardTitle>
              <Badge variant="default">Free-Tier Safe &ge; {MIN_SIMULATOR_INTERVAL_SECONDS}s</Badge>
            </div>
            <CardDescription className="text-xs">
              Run continuous synthetic MQTTS telemetry, live command ACK handling, and disconnect/LWT
              failure simulations from your workstation.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs text-secondary">
            <pre className="overflow-x-auto rounded-md border border-border bg-elevated p-3 font-mono text-[11px] text-foreground">
{`node tools/device-simulator/flux-simulator.mjs \\
  --device-id <VIRTUAL_DEVICE_UUID> \\
  --username <FLUX_DEV_USERNAME> \\
  --interval 15`}
            </pre>
            <p>
              Interval is automatically clamped to{" "}
              <code className="font-mono text-foreground">
                &ge; {MIN_SIMULATOR_INTERVAL_SECONDS}s
              </code>{" "}
              to respect EMQX &amp; Supabase free-tier limits. Pass{" "}
              <code className="font-mono text-foreground">--lwt-test</code> to test abrupt broker
              disconnect detection.
            </p>
            <p>
              Ready for physical hardware? Use the{" "}
              <code className="font-mono text-foreground">FluxClient</code> Arduino library under{" "}
              <code className="font-mono text-foreground">firmware/sdk/FluxClient/</code> — see{" "}
              <Link href="/docs" className="text-brand underline underline-offset-2">
                Developer Documentation
              </Link>{" "}
              for beginner quickstart steps.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
