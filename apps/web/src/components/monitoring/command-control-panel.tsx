"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, Clock, Power, Send, Sliders, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { ConnectivityInfo } from "@/lib/connectivity";
import type {
  CommandRow,
  CommandStatus,
  DatastreamRow,
  DeviceRow,
  DeviceStateRow,
} from "@/types/database";

interface CommandControlPanelProps {
  projectId: string;
  device: DeviceRow;
  connectivity: ConnectivityInfo;
  datastreams: DatastreamRow[];
  states: DeviceStateRow[];
  commands: CommandRow[];
  nowMs: number;
  onCommandUpdated: (cmd: CommandRow) => void;
}

function getEffectiveStatus(cmd: CommandRow, nowMs: number): CommandStatus {
  if (
    (cmd.status === "queued" || cmd.status === "published") &&
    Date.parse(cmd.expires_at) < nowMs
  ) {
    return "timed_out";
  }
  return cmd.status;
}

function statusBadgeProps(status: CommandStatus): {
  label: string;
  variant: "default" | "brand" | "success" | "warning" | "destructive";
} {
  switch (status) {
    case "acknowledged":
      return { label: "Acknowledged", variant: "success" };
    case "published":
      return { label: "Published · Awaiting ACK", variant: "brand" };
    case "queued":
      return { label: "Queued", variant: "default" };
    case "timed_out":
      return { label: "Timed Out", variant: "warning" };
    case "rejected":
      return { label: "Rejected", variant: "destructive" };
    case "failed":
      return { label: "Failed", variant: "destructive" };
  }
}

export function CommandControlPanel({
  projectId,
  device,
  connectivity,
  datastreams,
  states,
  commands,
  nowMs,
  onCommandUpdated,
}: CommandControlPanelProps) {
  const commandStreams = useMemo(
    () => datastreams.filter((ds) => ds.direction === "command"),
    [datastreams]
  );

  const stateMap = useMemo(() => {
    const m = new Map<string, DeviceStateRow>();
    for (const s of states) m.set(s.datastream_id, s);
    return m;
  }, [states]);

  const latestByChannel = useMemo(() => {
    const m = new Map<string, CommandRow>();
    for (const c of commands) {
      if (!m.has(c.channel_key)) m.set(c.channel_key, c);
    }
    return m;
  }, [commands]);

  const [ttlSeconds, setTtlSeconds] = useState(30);
  const [numericDrafts, setNumericDrafts] = useState<Record<string, string>>({});
  const [textDrafts, setTextDrafts] = useState<Record<string, string>>({});
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const canControl = connectivity.state === "online";

  async function sendCommand(channelKey: string, value: boolean | number | string) {
    setPendingKey(channelKey);
    setFeedback(null);
    const idempotencyKey =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `${channelKey}-${Date.now()}`;

    try {
      const res = await fetch(`/api/v1/devices/${device.id}/commands`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channelKey,
          value,
          ttlSeconds,
          idempotencyKey,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setFeedback({
          ok: false,
          text: json.error?.message || "Failed to dispatch command.",
        });
        return;
      }

      if (json.data?.command) {
        onCommandUpdated(json.data.command as CommandRow);
      }

      setFeedback({
        ok: true,
        text: json.data?.brokerWarning
          ? json.data.brokerWarning
          : `Command published to ${channelKey} (TTL ${ttlSeconds}s). Waiting for device ACK.`,
      });
    } catch {
      setFeedback({ ok: false, text: "Network error while dispatching command." });
    } finally {
      setPendingKey(null);
    }
  }

  return (
    <section aria-label="Actuator control and command lifecycle" className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <Sliders className="h-4 w-4 text-brand" aria-hidden="true" />
          <h3 className="font-display text-base font-semibold">
            Actuator Controls &amp; Command ACK Lifecycle
          </h3>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <label htmlFor="cmd-ttl" className="font-mono text-secondary">
            TTL:
          </label>
          <select
            id="cmd-ttl"
            value={ttlSeconds}
            onChange={(e) => setTtlSeconds(Number(e.target.value))}
            className="h-8 rounded-md border border-border bg-background px-2 font-mono text-xs text-foreground"
          >
            <option value={15}>15s</option>
            <option value={30}>30s (default)</option>
            <option value={60}>60s</option>
            <option value={120}>120s</option>
          </select>
        </div>
      </div>

      {!canControl && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 px-4 py-2.5 text-xs text-warning"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Device is currently <strong>{connectivity.label}</strong>. Actuator controls are disabled
            so stale commands cannot queue silently while hardware is disconnected.
          </span>
        </div>
      )}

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

      {commandStreams.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">No command channels configured</CardTitle>
            <CardDescription className="text-xs">
              Add a datastream with direction <span className="font-mono">command</span> (for
              example <span className="font-mono">led</span>, boolean) to test remote actuation.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link
              href={`/app/projects/${projectId}/datastreams?device=${device.id}`}
              className="inline-flex h-8 items-center rounded-md border border-border bg-elevated px-3 text-xs font-medium text-foreground hover:border-brand/50"
            >
              Configure command channel
            </Link>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {commandStreams.map((ds) => {
            const reported = stateMap.get(ds.id);
            const lastCmd = latestByChannel.get(ds.channel_key);
            const effStatus = lastCmd ? getEffectiveStatus(lastCmd, nowMs) : null;
            const disabled = !canControl || !ds.enabled || pendingKey === ds.channel_key;

            const minVal = ds.min_value ?? 0;
            const maxVal = ds.max_value ?? 100;
            const currentNumeric =
              numericDrafts[ds.id] ??
              (typeof reported?.value === "number"
                ? String(reported.value)
                : String(ds.default_value ?? minVal));
            const currentText =
              textDrafts[ds.id] ??
              (typeof reported?.value === "string" ? reported.value : "");

            return (
              <Card key={ds.id} className={!ds.enabled ? "opacity-70" : undefined}>
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs text-secondary">{ds.channel_key}</span>
                    {!ds.enabled ? (
                      <Badge variant="warning">Disabled</Badge>
                    ) : effStatus ? (
                      <Badge variant={statusBadgeProps(effStatus).variant}>
                        {statusBadgeProps(effStatus).label}
                      </Badge>
                    ) : (
                      <Badge variant="default">Idle</Badge>
                    )}
                  </div>
                  <CardTitle className="text-sm">{ds.name}</CardTitle>
                </CardHeader>

                <CardContent className="space-y-4">
                  {/* Distinct Requested vs Reported State */}
                  <div className="grid grid-cols-2 gap-3 rounded-md border border-border bg-background/60 p-3 font-mono text-xs">
                    <div>
                      <p className="text-[10px] uppercase text-muted">Reported State</p>
                      <p className="mt-0.5 text-sm font-semibold text-foreground">
                        {reported ? String(reported.value) : "Unconfirmed"}
                        {ds.unit && reported ? ` ${ds.unit}` : ""}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase text-muted">Last Requested</p>
                      <p className="mt-0.5 text-sm font-semibold text-secondary">
                        {lastCmd ? JSON.stringify(lastCmd.requested_value) : "None"}
                      </p>
                    </div>
                  </div>

                  {/* Typed Controls */}
                  {ds.data_type === "boolean" && (
                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        type="button"
                        variant={reported?.value === true ? "primary" : "secondary"}
                        disabled={disabled}
                        onClick={() => void sendCommand(ds.channel_key, true)}
                      >
                        <Power className="h-3.5 w-3.5" aria-hidden="true" />
                        Turn ON
                      </Button>
                      <Button
                        type="button"
                        variant={reported?.value === false ? "primary" : "secondary"}
                        disabled={disabled}
                        onClick={() => void sendCommand(ds.channel_key, false)}
                      >
                        Turn OFF
                      </Button>
                    </div>
                  )}

                  {(ds.data_type === "integer" || ds.data_type === "float") && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const num = Number(currentNumeric);
                        if (Number.isFinite(num)) {
                          void sendCommand(ds.channel_key, num);
                        }
                      }}
                      className="space-y-2"
                    >
                      <input
                        type="range"
                        aria-label={`${ds.name} slider`}
                        min={minVal}
                        max={maxVal}
                        step={ds.data_type === "integer" ? 1 : 0.1}
                        value={Number(currentNumeric) || minVal}
                        disabled={disabled}
                        onChange={(e) =>
                          setNumericDrafts((prev) => ({ ...prev, [ds.id]: e.target.value }))
                        }
                        className="w-full accent-[#FF6326]"
                      />
                      <div className="flex gap-2">
                        <Input
                          type="number"
                          aria-label={`${ds.name} value`}
                          min={ds.min_value ?? undefined}
                          max={ds.max_value ?? undefined}
                          step={ds.data_type === "integer" ? 1 : "any"}
                          value={currentNumeric}
                          disabled={disabled}
                          onChange={(e) =>
                            setNumericDrafts((prev) => ({ ...prev, [ds.id]: e.target.value }))
                          }
                        />
                        <Button type="submit" disabled={disabled} className="shrink-0">
                          <Send className="h-3.5 w-3.5" aria-hidden="true" />
                          Send
                        </Button>
                      </div>
                    </form>
                  )}

                  {ds.data_type === "string" && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void sendCommand(ds.channel_key, currentText);
                      }}
                      className="flex gap-2"
                    >
                      <Input
                        type="text"
                        aria-label={`${ds.name} command string`}
                        maxLength={256}
                        placeholder="Command text..."
                        value={currentText}
                        disabled={disabled}
                        onChange={(e) =>
                          setTextDrafts((prev) => ({ ...prev, [ds.id]: e.target.value }))
                        }
                      />
                      <Button type="submit" disabled={disabled || !currentText.trim()}>
                        <Send className="h-3.5 w-3.5" aria-hidden="true" />
                        Send
                      </Button>
                    </form>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Recent Command Audit & ACK Status Table */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Command &amp; ACK Audit Log</CardTitle>
          <CardDescription className="text-xs">
            Tracks command authorization, broker publish, expiration (30-day audit retention), and
            device execution ACKs.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {commands.length === 0 ? (
            <p className="font-mono text-xs text-muted">No commands dispatched yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left font-mono text-xs">
                <thead>
                  <tr className="border-b border-border text-muted">
                    <th className="py-2 pr-3">Channel</th>
                    <th className="py-2 pr-3">Requested → Reported</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3">Issued</th>
                    <th className="py-2">ACK / Error</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {commands.slice(0, 12).map((cmd) => {
                    const eff = getEffectiveStatus(cmd, nowMs);
                    const badge = statusBadgeProps(eff);
                    return (
                      <tr key={cmd.id}>
                        <td className="py-2 pr-3 text-foreground">{cmd.channel_key}</td>
                        <td className="py-2 pr-3 text-secondary">
                          {JSON.stringify(cmd.requested_value)} →{" "}
                          {cmd.reported_value !== null ? (
                            <span className="text-foreground">
                              {JSON.stringify(cmd.reported_value)}
                            </span>
                          ) : (
                            <span className="text-muted">—</span>
                          )}
                        </td>
                        <td className="py-2 pr-3">
                          <Badge variant={badge.variant} className="gap-1">
                            {eff === "acknowledged" && (
                              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                            )}
                            {eff === "published" && (
                              <Clock className="h-3 w-3" aria-hidden="true" />
                            )}
                            {(eff === "failed" || eff === "rejected") && (
                              <XCircle className="h-3 w-3" aria-hidden="true" />
                            )}
                            {badge.label}
                          </Badge>
                        </td>
                        <td className="py-2 pr-3 text-muted">
                          {new Date(cmd.issued_at).toLocaleTimeString()}
                        </td>
                        <td className="py-2 text-secondary">
                          {cmd.ack_message || cmd.error_code || (cmd.acknowledged_at ? "OK" : "—")}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
