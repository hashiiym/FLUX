"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  Archive,
  Ban,
  Check,
  Code2,
  Copy,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Usb,
  Wifi,
  WifiOff,
} from "lucide-react";
import type {
  CommandRow,
  DatastreamRow,
  DeviceRow,
  DeviceStateRow,
  HardwareType,
  TelemetryRow,
  UsageDailyRow,
} from "@/types/database";
import { computeDeviceConnectivity } from "@/lib/connectivity";
import { HARDWARE_LABELS, HARDWARE_TYPES } from "@/lib/iot-validation";
import type { TelemetryRange } from "@/lib/phase03-validation";
import type { ProvisioningBundle } from "@/lib/provisioning-adapter";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import type { ChannelHistorySeries } from "@/lib/telemetry-history-service";
import { CommandControlPanel } from "@/components/monitoring/command-control-panel";
import { TelemetryLineChart } from "@/components/monitoring/telemetry-line-chart";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

interface DeviceDetailViewProps {
  projectId: string;
  initialDevice: DeviceRow;
  initialDatastreams: DatastreamRow[];
  initialStates: DeviceStateRow[];
  initialTelemetry: Pick<TelemetryRow, "id" | "message_id" | "recorded_at" | "received_at" | "values">[];
  initialUsage: UsageDailyRow | null;
  initialCommands: CommandRow[];
  initialHistorySeries: ChannelHistorySeries[];
  provisioningBundle: ProvisioningBundle;
}

function CopyMini({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);

  async function onCopy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  return (
    <button
      type="button"
      onClick={onCopy}
      className="inline-flex items-center gap-1 rounded border border-border bg-elevated px-2 py-0.5 font-mono text-[11px] text-secondary hover:text-foreground"
    >
      {copied ? (
        <>
          <Check className="h-3 w-3 text-success" aria-hidden="true" />
          <span className="text-success">Copied</span>
        </>
      ) : (
        <>
          <Copy className="h-3 w-3" aria-hidden="true" />
          <span>Copy</span>
        </>
      )}
    </button>
  );
}

export function DeviceDetailView({
  projectId,
  initialDevice,
  initialDatastreams,
  initialStates,
  initialTelemetry,
  initialUsage,
  initialCommands,
  initialHistorySeries,
  provisioningBundle,
}: DeviceDetailViewProps) {
  const router = useRouter();
  const [device, setDevice] = useState<DeviceRow>(initialDevice);
  const [datastreams, setDatastreams] = useState<DatastreamRow[]>(initialDatastreams);
  const [states, setStates] = useState<DeviceStateRow[]>(initialStates);
  const [recentTelemetry, setRecentTelemetry] = useState(initialTelemetry);
  const [commands, setCommands] = useState<CommandRow[]>(initialCommands);
  const [historyRange, setHistoryRange] = useState<TelemetryRange>("24h");
  const [historySeries, setHistorySeries] = useState<ChannelHistorySeries[]>(initialHistorySeries);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [realtimeStatus, setRealtimeStatus] = useState<
    "connecting" | "subscribed" | "polling"
  >("connecting");
  const [pollingLoading, setPollingLoading] = useState(false);
  const [pollError, setPollError] = useState<string | null>(null);

  // Settings form state
  const [name, setName] = useState(device.name);
  const [hardwareType, setHardwareType] = useState<HardwareType>(device.hardware_type);
  const [firmwareVersion, setFirmwareVersion] = useState(device.firmware_version);
  const [intervalSec, setIntervalSec] = useState(String(device.telemetry_interval_seconds));
  const [timeoutSec, setTimeoutSec] = useState(String(device.heartbeat_timeout_seconds));
  const [configMsg, setConfigMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [savingConfig, setSavingConfig] = useState(false);

  // Verification / Rotation / Revoke / Delete state
  const [verifyPassword, setVerifyPassword] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [verifyFeedback, setVerifyFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [rotatedSecret, setRotatedSecret] = useState<string | null>(null);
  const [rotating, setRotating] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [deleting, setDeleting] = useState(false);

  const connectivity = useMemo(
    () => computeDeviceConnectivity(device, nowMs),
    [device, nowMs]
  );

  const stateByDatastream = useMemo(() => {
    const map = new Map<string, DeviceStateRow>();
    for (const s of states) {
      map.set(s.datastream_id, s);
    }
    return map;
  }, [states]);

  const loadHistory = useCallback(
    async (targetRange: TelemetryRange) => {
      setLoadingHistory(true);
      setHistoryError(null);
      try {
        const res = await fetch(
          `/api/v1/devices/${device.id}/telemetry?range=${targetRange}`,
          { cache: "no-store" }
        );
        const json = await res.json();
        if (!res.ok || !json.success) {
          setHistoryError(json.error?.message || "Unable to load telemetry history.");
          return;
        }
        setHistorySeries((json.data?.series ?? []) as ChannelHistorySeries[]);
      } catch {
        setHistoryError("Network error while loading telemetry history.");
      } finally {
        setLoadingHistory(false);
      }
    },
    [device.id]
  );

  const upsertCommand = useCallback((cmd: CommandRow) => {
    setCommands((prev) => {
      const idx = prev.findIndex((c) => c.id === cmd.id);
      if (idx === -1) return [cmd, ...prev].slice(0, 25);
      return prev.map((c) => (c.id === cmd.id ? cmd : c));
    });
  }, []);

  const refreshState = useCallback(async () => {
    setPollingLoading(true);
    setPollError(null);
    try {
      const [stateRes, cmdRes] = await Promise.all([
        fetch(`/api/v1/devices/${device.id}/state`, { cache: "no-store" }),
        fetch(`/api/v1/devices/${device.id}/commands?limit=25`, { cache: "no-store" }),
      ]);
      const json = await stateRes.json();
      if (!stateRes.ok || !json.success) {
        setPollError(json.error?.message || "Unable to refresh device state.");
        return;
      }
      setDevice(json.data.device);
      setDatastreams(json.data.datastreams);
      setStates(json.data.states);
      setRecentTelemetry(json.data.recentTelemetry);
      if (cmdRes.ok) {
        const cmdJson = await cmdRes.json().catch(() => null);
        if (cmdJson?.success && Array.isArray(cmdJson.data)) {
          setCommands(cmdJson.data as CommandRow[]);
        }
      }
      setNowMs(Date.now());
      void loadHistory(historyRange);
    } catch {
      setPollError("Network error while refreshing device state.");
    } finally {
      setPollingLoading(false);
    }
  }, [device.id, historyRange, loadHistory]);

  // Periodic connectivity staleness clock (10s)
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 10000);
    return () => clearInterval(timer);
  }, []);

  // Tenant-authorized Supabase Realtime subscription
  useEffect(() => {
    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
      setRealtimeStatus("polling");
      return;
    }

    let cancelled = false;
    let activeChannel: ReturnType<typeof supabase.channel> | null = null;
    let refreshTimer: ReturnType<typeof setTimeout> | null = null;

    const scheduleDiagnosticsSync = () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        void refreshState();
      }, 400);
    };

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
        .channel(`flux-device-${device.id}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "device_state",
            filter: `device_id=eq.${device.id}`,
          },
          (payload) => {
            const row = payload.new as DeviceStateRow | undefined;
            if (!row?.datastream_id) return;
            setStates((prev) => {
              const idx = prev.findIndex((s) => s.datastream_id === row.datastream_id);
              if (idx === -1) return [...prev, row];
              const copy = [...prev];
              copy[idx] = row;
              return copy;
            });
            setNowMs(Date.now());
            scheduleDiagnosticsSync();
          }
        )
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "devices",
            filter: `id=eq.${device.id}`,
          },
          (payload) => {
            const next = payload.new as DeviceRow | undefined;
            if (next?.id) {
              setDevice(next);
              setNowMs(Date.now());
            }
          }
        )
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "commands",
            filter: `device_id=eq.${device.id}`,
          },
          (payload) => {
            const nextCmd = payload.new as CommandRow | undefined;
            if (nextCmd?.id) {
              upsertCommand(nextCmd);
              setNowMs(Date.now());
            }
          }
        )
        .on("system", {}, (msg) => {
          if (cancelled) return;
          if (msg?.status === "error") {
            setRealtimeStatus("polling");
          } else if (msg?.extension === "postgres_changes" && msg?.status === "ok") {
            setRealtimeStatus("subscribed");
          }
        })
        .subscribe((status) => {
          if (cancelled) return;
          if (status === "SUBSCRIBED") {
            setRealtimeStatus("subscribed");
          } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
            setRealtimeStatus("polling");
          }
        });

      activeChannel = channel;
    })();

    return () => {
      cancelled = true;
      if (refreshTimer) clearTimeout(refreshTimer);
      authSub.unsubscribe();
      if (activeChannel) {
        void supabase.removeChannel(activeChannel);
      }
    };
  }, [device.id, refreshState, upsertCommand]);

  // Bounded polling fallback when Realtime is unavailable or as safety sync
  useEffect(() => {
    if (realtimeStatus === "subscribed") return;
    const pollMs = Math.max(device.telemetry_interval_seconds, 15) * 1000;
    const timer = setInterval(() => {
      void refreshState();
    }, pollMs);
    return () => clearInterval(timer);
  }, [realtimeStatus, device.telemetry_interval_seconds, refreshState]);

  async function handleSaveConfig(e: React.FormEvent) {
    e.preventDefault();
    setSavingConfig(true);
    setConfigMsg(null);
    try {
      const res = await fetch(`/api/v1/projects/${projectId}/devices/${device.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          hardwareType,
          firmwareVersion,
          telemetryIntervalSeconds: Number(intervalSec),
          heartbeatTimeoutSeconds: Number(timeoutSec),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setConfigMsg({ ok: false, text: json.error?.message || "Update failed." });
        return;
      }
      setDevice(json.data);
      setConfigMsg({ ok: true, text: "Device configuration saved." });
      router.refresh();
    } catch {
      setConfigMsg({ ok: false, text: "Network error while saving configuration." });
    } finally {
      setSavingConfig(false);
    }
  }

  async function handleToggleArchive() {
    setConfigMsg(null);
    const res = await fetch(`/api/v1/projects/${projectId}/devices/${device.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isArchived: !device.is_archived }),
    });
    const json = await res.json();
    if (res.ok && json.success) {
      setDevice(json.data);
      router.refresh();
    } else {
      setConfigMsg({ ok: false, text: json.error?.message || "Archive toggle failed." });
    }
  }

  async function handleVerifyBroker(e: React.FormEvent) {
    e.preventDefault();
    setVerifying(true);
    setVerifyFeedback(null);
    try {
      const res = await fetch(`/api/v1/projects/${projectId}/devices/${device.id}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mqttPassword: verifyPassword }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setVerifyFeedback({
          ok: false,
          text: json.error?.message || "Broker verification failed.",
        });
        return;
      }
      setDevice(json.data.device);
      setVerifyPassword("");
      setVerifyFeedback({
        ok: true,
        text: "Broker TLS authentication, topic ACLs, and wildcard denial verified. Device is now Provisioned.",
      });
      router.refresh();
    } catch {
      setVerifyFeedback({ ok: false, text: "Network error during verification." });
    } finally {
      setVerifying(false);
    }
  }

  async function handleRotate() {
    setRotating(true);
    setVerifyFeedback(null);
    try {
      const res = await fetch(`/api/v1/projects/${projectId}/devices/${device.id}/rotate`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setVerifyFeedback({
          ok: false,
          text: json.error?.message || "Credential rotation failed.",
        });
        return;
      }
      setDevice(json.data.device);
      setRotatedSecret(json.data.provisioning.generatedPassword || null);
      setVerifyPassword(json.data.provisioning.generatedPassword || "");
      setVerifyFeedback({
        ok: true,
        text: "Credentials rotated and device reset to Pending. Update EMQX Cloud Console, then verify below.",
      });
      router.refresh();
    } catch {
      setVerifyFeedback({ ok: false, text: "Network error during credential rotation." });
    } finally {
      setRotating(false);
    }
  }

  async function handleRevoke() {
    setRevoking(true);
    setVerifyFeedback(null);
    try {
      const res = await fetch(`/api/v1/projects/${projectId}/devices/${device.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "revoke" }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setVerifyFeedback({ ok: false, text: json.error?.message || "Revoke failed." });
        return;
      }
      setDevice(json.data);
      setVerifyFeedback({
        ok: true,
        text: "Device marked Revoked in FLUX. Also disable/kick its user in EMQX Cloud Console to terminate active MQTT sessions.",
      });
      router.refresh();
    } finally {
      setRevoking(false);
    }
  }

  async function handleDelete() {
    if (deleteConfirm.trim() !== device.name.trim()) return;
    setDeleting(true);
    const res = await fetch(`/api/v1/projects/${projectId}/devices/${device.id}`, {
      method: "DELETE",
    });
    if (res.ok) {
      router.push(`/app/projects/${projectId}/devices`);
      router.refresh();
    } else {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-8">
      {/* Header Summary */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-2xl font-bold tracking-tight">{device.name}</h2>
            <Badge variant={connectivity.badgeVariant}>{connectivity.label}</Badge>
            <Badge variant="default">{HARDWARE_LABELS[device.hardware_type]}</Badge>
            {device.hardware_type === "virtual_simulator" && (
              <Badge variant="warning">Simulated</Badge>
            )}
          </div>
          <p className="mt-1 font-mono text-xs text-muted">UUID: {device.id}</p>
          <p className="mt-1 text-xs text-secondary">{connectivity.description}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-2.5 py-1 font-mono text-[11px] text-secondary"
            title="Live update transport"
          >
            {realtimeStatus === "subscribed" ? (
              <>
                <Wifi className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                Realtime Active
              </>
            ) : (
              <>
                <WifiOff className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                Polling Fallback
              </>
            )}
          </span>

          <Button variant="secondary" size="sm" onClick={refreshState} disabled={pollingLoading}>
            <RefreshCw className={`h-3.5 w-3.5 ${pollingLoading ? "animate-spin" : ""}`} aria-hidden="true" />
            Refresh
          </Button>
          {device.hardware_type !== "virtual_simulator" && (
            <>
              <Link
                href={`/app/projects/${projectId}/firmware?deviceId=${device.id}`}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-surface px-3 text-xs font-medium text-foreground hover:border-brand/50 hover:bg-elevated"
              >
                <Code2 className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
                Firmware Studio
              </Link>
              <Link
                href={`/app/projects/${projectId}/onboarding?deviceId=${device.id}&step=4`}
                className="inline-flex h-8 items-center gap-1.5 rounded-md bg-brand px-3 text-xs font-semibold text-brand-foreground hover:opacity-95"
              >
                <Usb className="h-3.5 w-3.5" aria-hidden="true" />
                Connect ESP32 via USB
              </Link>
            </>
          )}
        </div>
      </div>

      {pollError && (
        <div
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-2 text-xs text-destructive"
        >
          {pollError}
        </div>
      )}

      {/* Live Readings & Connectivity */}
      <section aria-label="Live readings" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-brand" aria-hidden="true" />
            <h3 className="font-display text-base font-semibold">Live Readings</h3>
          </div>
          <Link
            href={`/app/projects/${projectId}/datastreams?device=${device.id}`}
            className="text-xs font-medium text-accent-text hover:underline"
          >
            Configure datastreams ({datastreams.length}/16)
          </Link>
        </div>

        {datastreams.length === 0 ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">No datastreams configured</CardTitle>
              <CardDescription className="text-xs">
                Define typed channels (e.g. temperature, humidity, status) so validated telemetry
                appears here.
              </CardDescription>
            </CardHeader>
          </Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {datastreams.map((ds) => {
              const latest = stateByDatastream.get(ds.id);
              const isStaleReading =
                connectivity.state === "stale" || connectivity.state === "offline";
              return (
                <Card key={ds.id} className={!ds.enabled ? "opacity-65" : undefined}>
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs text-secondary">{ds.channel_key}</span>
                      <Badge variant={ds.enabled ? "default" : "warning"}>
                        {ds.enabled ? ds.direction : "disabled"}
                      </Badge>
                    </div>
                    <CardTitle className="text-sm">{ds.name}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-1">
                    {latest ? (
                      <>
                        <div className="flex items-baseline gap-1.5 font-mono">
                          <span className="text-2xl font-bold text-foreground">
                            {String(latest.value)}
                          </span>
                          {ds.unit && <span className="text-xs text-secondary">{ds.unit}</span>}
                          {isStaleReading && (
                            <span className="ml-auto text-[10px] uppercase text-warning">
                              {connectivity.label}
                            </span>
                          )}
                        </div>
                        <p className="font-mono text-[10px] text-muted">
                          Recorded {new Date(latest.recorded_at).toLocaleString()}
                        </p>
                      </>
                    ) : (
                      <p className="font-mono text-xs text-muted">No reading received yet</p>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {/* Sensor History Charts */}
      <TelemetryLineChart
        series={historySeries}
        range={historyRange}
        onRangeChange={(nextRange) => {
          setHistoryRange(nextRange);
          void loadHistory(nextRange);
        }}
        onRefresh={() => void loadHistory(historyRange)}
        loading={loadingHistory}
        error={historyError}
      />

      {/* Device Controls & Command History */}
      <CommandControlPanel
        projectId={projectId}
        device={device}
        connectivity={connectivity}
        datastreams={datastreams}
        states={states}
        commands={commands}
        nowMs={nowMs}
        onCommandUpdated={upsertCommand}
      />

      {/* Provisioning, Connection Info & Broker Verification */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle>MQTT Connection &amp; Broker Verification</CardTitle>
              <Badge
                variant={
                  device.provisioning_status === "provisioned"
                    ? "success"
                    : device.provisioning_status === "revoked"
                      ? "destructive"
                      : "brand"
                }
              >
                {device.provisioning_status}
              </Badge>
            </div>
            <CardDescription>
              TLS 1.2+ required. Devices stay pending until broker authentication &amp; topic ACLs
              are verified live.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="grid gap-2.5 sm:grid-cols-2">
              <div className="rounded border border-border bg-background p-2.5">
                <span className="font-mono text-[10px] uppercase text-muted">Broker Host : Port</span>
                <div className="mt-1 flex items-center justify-between gap-2 font-mono">
                  <span className="truncate">
                    {provisioningBundle.broker.host}:{provisioningBundle.broker.port}
                  </span>
                  <CopyMini
                    value={`${provisioningBundle.broker.host}:${provisioningBundle.broker.port}`}
                  />
                </div>
              </div>
              <div className="rounded border border-border bg-background p-2.5">
                <span className="font-mono text-[10px] uppercase text-muted">
                  MQTT Username (v{device.credential_version} · {device.credential_hint})
                </span>
                <div className="mt-1 flex items-center justify-between gap-2 font-mono">
                  <span className="truncate">{device.mqtt_username}</span>
                  <CopyMini value={device.mqtt_username} />
                </div>
              </div>
            </div>

            {rotatedSecret && (
              <div className="rounded-md border border-brand/50 bg-brand/10 p-3 space-y-1 font-mono">
                <p className="text-[11px] font-semibold uppercase text-accent-text">
                  New Rotated One-Time Password (Displayed Once)
                </p>
                <div className="flex items-center justify-between gap-2">
                  <span className="break-all">{rotatedSecret}</span>
                  <CopyMini value={rotatedSecret} />
                </div>
              </div>
            )}

            {verifyFeedback && (
              <div
                role={verifyFeedback.ok ? "status" : "alert"}
                className={
                  verifyFeedback.ok
                    ? "rounded-md border border-success/40 bg-success/10 px-3 py-2 text-success"
                    : "rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-destructive"
                }
              >
                {verifyFeedback.text}
              </div>
            )}

            {device.provisioning_status === "pending" && (
              <form onSubmit={handleVerifyBroker} className="space-y-2.5 border-t border-border pt-3">
                <label htmlFor="verify-mqtt-pw" className="block text-xs font-medium text-secondary">
                  Verify EMQX credentials &amp; ACLs to activate device
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input
                    id="verify-mqtt-pw"
                    type="password"
                    required
                    minLength={12}
                    placeholder="Enter device MQTT password configured in EMQX"
                    value={verifyPassword}
                    onChange={(e) => setVerifyPassword(e.target.value)}
                    disabled={verifying}
                  />
                  <Button type="submit" disabled={verifying} className="shrink-0">
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    {verifying ? "Verifying..." : "Verify Broker"}
                  </Button>
                </div>
              </form>
            )}

            <details className="group rounded-md border border-border bg-background/60">
              <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2 font-mono text-[11px] font-medium uppercase tracking-wider text-secondary focus-visible:outline-2 focus-visible:outline-brand">
                <span>Advanced Broker Topics &amp; Credential Controls</span>
                <span className="text-muted group-open:hidden">Expand</span>
                <span className="hidden text-muted group-open:inline">Collapse</span>
              </summary>
              <div className="space-y-3 border-t border-border p-3">
                <div className="space-y-1.5 font-mono text-[11px]">
                  <p className="text-secondary uppercase">Canonical FLUX Protocol v1 Topics</p>
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate">Pub Telemetry: {provisioningBundle.topics.telemetry}</span>
                    <CopyMini value={provisioningBundle.topics.telemetry} />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate">Pub Status (LWT): {provisioningBundle.topics.status}</span>
                    <CopyMini value={provisioningBundle.topics.status} />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate">Sub Commands: {provisioningBundle.topics.commands}</span>
                    <CopyMini value={provisioningBundle.topics.commands} />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-border pt-2.5">
                  <Button variant="secondary" size="sm" onClick={handleRotate} disabled={rotating}>
                    <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                    {rotating ? "Rotating..." : "Rotate credentials"}
                  </Button>
                  {device.provisioning_status !== "revoked" && (
                    <Button variant="destructive" size="sm" onClick={handleRevoke} disabled={revoking}>
                      <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                      {revoking ? "Revoking..." : "Revoke device"}
                    </Button>
                  )}
                </div>
              </div>
            </details>
          </CardContent>
        </Card>

        {/* Device Configuration & Lifecycle */}
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Device Settings &amp; Lifecycle</CardTitle>
            <CardDescription>
              Update hardware metadata, sampling intervals, or archive/delete this device.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <form onSubmit={handleSaveConfig} className="space-y-3">
              {configMsg && (
                <div
                  role={configMsg.ok ? "status" : "alert"}
                  className={
                    configMsg.ok
                      ? "rounded-md border border-success/40 bg-success/10 px-3 py-2 text-xs text-success"
                      : "rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
                  }
                >
                  {configMsg.text}
                </div>
              )}

              <div className="space-y-1">
                <label htmlFor="cfg-name" className="block text-xs font-medium text-secondary">
                  Name
                </label>
                <Input
                  id="cfg-name"
                  required
                  minLength={2}
                  maxLength={80}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label htmlFor="cfg-hw" className="block text-xs font-medium text-secondary">
                    Hardware
                  </label>
                  <select
                    id="cfg-hw"
                    value={hardwareType}
                    onChange={(e) => setHardwareType(e.target.value as HardwareType)}
                    className="h-9 w-full rounded-md border border-border bg-background px-2 text-xs text-foreground"
                  >
                    {HARDWARE_TYPES.map((hw) => (
                      <option key={hw} value={hw}>
                        {HARDWARE_LABELS[hw]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label htmlFor="cfg-fw" className="block text-xs font-medium text-secondary">
                    Firmware
                  </label>
                  <Input
                    id="cfg-fw"
                    required
                    value={firmwareVersion}
                    onChange={(e) => setFirmwareVersion(e.target.value)}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label htmlFor="cfg-int" className="block text-xs font-medium text-secondary">
                    Publish Interval (s)
                  </label>
                  <Input
                    id="cfg-int"
                    type="number"
                    min={10}
                    max={86400}
                    value={intervalSec}
                    onChange={(e) => setIntervalSec(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="cfg-to" className="block text-xs font-medium text-secondary">
                    Stale Timeout (s)
                  </label>
                  <Input
                    id="cfg-to"
                    type="number"
                    min={30}
                    max={86400}
                    value={timeoutSec}
                    onChange={(e) => setTimeoutSec(e.target.value)}
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button type="submit" size="sm" disabled={savingConfig}>
                  {savingConfig ? "Saving..." : "Save settings"}
                </Button>
              </div>
            </form>

            <details className="group rounded-md border border-border bg-background/60">
              <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2 text-xs font-medium text-destructive focus-visible:outline-2 focus-visible:outline-brand">
                <span>Danger Zone: Archive &amp; Delete Device</span>
                <span className="font-mono text-[11px] text-muted group-open:hidden">Expand</span>
                <span className="hidden font-mono text-[11px] text-muted group-open:inline">Collapse</span>
              </summary>
              <div className="space-y-3 border-t border-border p-3">
                <Button type="button" variant="secondary" size="sm" onClick={handleToggleArchive}>
                  <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                  {device.is_archived ? "Unarchive device" : "Archive device"}
                </Button>
                <div className="space-y-2 border-t border-border pt-3">
                  <label htmlFor="delete-device-confirm" className="block text-xs font-medium text-destructive">
                    Type &ldquo;{device.name}&rdquo; to delete permanently
                  </label>
                  <Input
                    id="delete-device-confirm"
                    placeholder={`Type "${device.name}" to delete`}
                    value={deleteConfirm}
                    onChange={(e) => setDeleteConfirm(e.target.value)}
                  />
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    className="w-full"
                    disabled={deleteConfirm.trim() !== device.name.trim() || deleting}
                    onClick={handleDelete}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {deleting ? "Deleting..." : "Delete device permanently"}
                  </Button>
                </div>
              </div>
            </details>
          </CardContent>
        </Card>
      </div>

      {/* Technical Diagnostics & Daily Usage (Grouped in Advanced Details) */}
      <details className="group rounded-lg border border-border bg-surface">
        <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-4 text-sm font-semibold text-foreground focus-visible:outline-2 focus-visible:outline-brand">
          <span>
            Technical Diagnostics (Last 10 Batches){" "}
            <span className="ml-2 font-mono text-xs font-normal text-secondary">
              {initialUsage
                ? `Today: ${initialUsage.telemetry_batches} batches, ${initialUsage.status_events} status events`
                : "No traffic today"}
            </span>
          </span>
          <span className="font-mono text-xs text-muted group-open:hidden">Expand</span>
          <span className="hidden font-mono text-xs text-muted group-open:inline">Collapse</span>
        </summary>
        <div className="border-t border-border p-5">
          {recentTelemetry.length === 0 ? (
            <p className="text-xs text-muted">No persisted telemetry batches for this device yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left font-mono text-xs">
                <thead className="border-b border-border text-[11px] text-muted">
                  <tr>
                    <th className="py-2 pr-4">Message ID</th>
                    <th className="py-2 pr-4">Recorded (UTC)</th>
                    <th className="py-2 pr-4">Received (UTC)</th>
                    <th className="py-2">Values</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {recentTelemetry.map((row) => (
                    <tr key={row.id}>
                      <td className="py-2 pr-4 text-foreground">{row.message_id}</td>
                      <td className="py-2 pr-4 text-secondary">
                        {new Date(row.recorded_at).toISOString()}
                      </td>
                      <td className="py-2 pr-4 text-secondary">
                        {new Date(row.received_at).toISOString()}
                      </td>
                      <td className="py-2 text-secondary">{JSON.stringify(row.values)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </details>
    </div>
  );
}
