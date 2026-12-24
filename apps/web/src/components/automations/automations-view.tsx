"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Bell,
  CheckCircle2,
  Clock,
  Play,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Zap,
} from "lucide-react";
import type {
  AlertEventRow,
  AlertSeverity,
  AutomationOperator,
  AutomationRuleType,
} from "@/types/database";
import type { ProjectAutomationsBundle } from "@/lib/automations-service";
import {
  ALERT_SEVERITIES,
  AUTOMATION_OPERATORS,
  MIN_RULE_COOLDOWN_SECONDS,
  MIN_SCHEDULE_INTERVAL_MINUTES,
  OPERATOR_LABELS,
} from "@/lib/phase06-validation";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface AutomationsViewProps {
  initialData: ProjectAutomationsBundle;
}

const SEVERITY_BADGE: Record<AlertSeverity, "default" | "warning" | "destructive"> = {
  info: "default",
  warn: "warning",
  critical: "destructive",
};

export function AutomationsView({ initialData }: AutomationsViewProps) {
  const [bundle, setBundle] = useState<ProjectAutomationsBundle>(initialData);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [realtimeStatus, setRealtimeStatus] = useState<"connecting" | "connected" | "polling">(
    "connecting"
  );

  // Rule Form State
  const [ruleDeviceId, setRuleDeviceId] = useState(initialData.devices[0]?.id ?? "");
  const [ruleName, setRuleName] = useState("");
  const [ruleType, setRuleType] = useState<AutomationRuleType>("telemetry_threshold");
  const telemetryChannelsForDevice = useMemo(
    () =>
      bundle.datastreams.filter(
        (d) =>
          d.device_id === ruleDeviceId &&
          d.direction === "telemetry" &&
          (d.data_type === "integer" || d.data_type === "float") &&
          d.enabled
      ),
    [bundle.datastreams, ruleDeviceId]
  );
  const [ruleChannelKey, setRuleChannelKey] = useState(
    telemetryChannelsForDevice[0]?.channel_key ?? ""
  );
  const [ruleOperator, setRuleOperator] = useState<AutomationOperator>("gt");
  const [ruleThreshold, setRuleThreshold] = useState("30");
  const [ruleSeverity, setRuleSeverity] = useState<AlertSeverity>("warn");
  const [ruleCooldown, setRuleCooldown] = useState("300");
  const [ruleHysteresis, setRuleHysteresis] = useState("0");
  const [ruleActionType, setRuleActionType] = useState<"alert_only" | "device_command">("alert_only");
  const [ruleActionDeviceId, setRuleActionDeviceId] = useState(initialData.devices[0]?.id ?? "");
  const actionChannelsForDevice = useMemo(
    () =>
      bundle.datastreams.filter(
        (d) => d.device_id === ruleActionDeviceId && d.direction === "command" && d.enabled
      ),
    [bundle.datastreams, ruleActionDeviceId]
  );
  const [ruleActionDatastreamId, setRuleActionDatastreamId] = useState(
    actionChannelsForDevice[0]?.id ?? ""
  );
  const [ruleActionValueRaw, setRuleActionValueRaw] = useState("true");
  const [creatingRule, setCreatingRule] = useState(false);

  // Schedule Form State
  const [schedDeviceId, setSchedDeviceId] = useState(initialData.devices[0]?.id ?? "");
  const commandChannelsForDevice = useMemo(
    () =>
      bundle.datastreams.filter(
        (d) => d.device_id === schedDeviceId && d.direction === "command" && d.enabled
      ),
    [bundle.datastreams, schedDeviceId]
  );
  const [schedDatastreamId, setSchedDatastreamId] = useState(
    commandChannelsForDevice[0]?.id ?? ""
  );
  const [schedName, setSchedName] = useState("");
  const [schedValueRaw, setSchedValueRaw] = useState("false");
  const [schedInterval, setSchedInterval] = useState("60");
  const [schedTimezone, setSchedTimezone] = useState("UTC");
  const [schedSafetyAck, setSchedSafetyAck] = useState(false);
  const [creatingSched, setCreatingSched] = useState(false);
  const [runningSchedId, setRunningSchedId] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  // Notification Preferences State
  const [prefInApp, setPrefInApp] = useState(true);
  const [prefBrowserPush, setPrefBrowserPush] = useState(false);
  const [prefMinSeverity, setPrefMinSeverity] = useState<AlertSeverity>("warn");
  const [savingPrefs, setSavingPrefs] = useState(false);

  useEffect(() => {
    void fetch("/api/v1/profile/notifications", { cache: "no-store" })
      .then((r) => r.json())
      .then((json) => {
        if (json?.success && json.data) {
          setPrefInApp(Boolean(json.data.in_app_enabled));
          setPrefBrowserPush(Boolean(json.data.browser_push_opt_in));
          if (json.data.min_severity) setPrefMinSeverity(json.data.min_severity as AlertSeverity);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!actionChannelsForDevice.some((c) => c.id === ruleActionDatastreamId)) {
      setRuleActionDatastreamId(actionChannelsForDevice[0]?.id ?? "");
    }
  }, [actionChannelsForDevice, ruleActionDatastreamId]);

  useEffect(() => {
    if (!telemetryChannelsForDevice.some((c) => c.channel_key === ruleChannelKey)) {
      setRuleChannelKey(telemetryChannelsForDevice[0]?.channel_key ?? "");
    }
  }, [ruleChannelKey, telemetryChannelsForDevice]);

  useEffect(() => {
    if (!commandChannelsForDevice.some((c) => c.id === schedDatastreamId)) {
      setSchedDatastreamId(commandChannelsForDevice[0]?.id ?? "");
    }
  }, [commandChannelsForDevice, schedDatastreamId]);

  const deviceMap = useMemo(() => {
    const m = new Map<string, ProjectAutomationsBundle["devices"][number]>();
    for (const d of bundle.devices) m.set(d.id, d);
    return m;
  }, [bundle.devices]);

  const refreshAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/projects/${bundle.projectId}/automations`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.error?.message || "Failed to load automations.");
        return;
      }
      setBundle(json.data as ProjectAutomationsBundle);
    } catch {
      setError("Network error while refreshing automations.");
    } finally {
      setLoading(false);
    }
  }, [bundle.projectId]);

  // Tenant-authorized Realtime subscription on public.alert_events
  useEffect(() => {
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

      const ch = supabase
        .channel(`flux-alerts-${bundle.projectId}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "alert_events",
            filter: `project_id=eq.${bundle.projectId}`,
          },
          (payload) => {
            if (payload.eventType === "INSERT") {
              const incoming = payload.new as AlertEventRow;
              setBundle((prev) => ({
                ...prev,
                alerts: [incoming, ...prev.alerts.filter((a) => a.id !== incoming.id)].slice(
                  0,
                  60
                ),
              }));
            } else {
              void refreshAll();
            }
          }
        )
        .subscribe((status) => {
          if (cancelled) return;
          if (status === "SUBSCRIBED") setRealtimeStatus("connected");
          else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
            setRealtimeStatus("polling");
          }
        });

      activeChannel = ch;
    })();

    return () => {
      cancelled = true;
      authSub.unsubscribe();
      if (activeChannel) void supabase.removeChannel(activeChannel);
    };
  }, [bundle.projectId, refreshAll]);

  async function handleCreateRule(e: React.FormEvent) {
    e.preventDefault();
    setCreatingRule(true);
    setError(null);
    setActionMsg(null);
    try {
      const payload: Record<string, unknown> = {
        kind: "rule",
        deviceId: ruleDeviceId,
        name: ruleName,
        ruleType,
        severity: ruleSeverity,
        cooldownSeconds: Number(ruleCooldown),
      };
      if (ruleType === "telemetry_threshold") {
        payload.channelKey = ruleChannelKey;
        payload.operator = ruleOperator;
        payload.thresholdValue = Number(ruleThreshold);
        payload.hysteresis = Number(ruleHysteresis) || 0;
      }
      if (ruleActionType === "device_command") {
        const ads = bundle.datastreams.find((d) => d.id === ruleActionDatastreamId);
        let actionVal: boolean | number | string = ruleActionValueRaw.trim();
        if (ads?.data_type === "boolean") {
          actionVal = ruleActionValueRaw.trim().toLowerCase() === "true";
        } else if (ads?.data_type === "integer" || ads?.data_type === "float") {
          const num = Number(ruleActionValueRaw);
          if (!Number.isFinite(num)) {
            setError("Action command value must be numeric.");
            setCreatingRule(false);
            return;
          }
          actionVal = ads.data_type === "integer" ? Math.round(num) : num;
        }
        payload.actionType = "device_command";
        payload.actionDeviceId = ruleActionDeviceId;
        payload.actionDatastreamId = ruleActionDatastreamId;
        payload.actionValue = actionVal;
      }

      const res = await fetch(`/api/v1/projects/${bundle.projectId}/automations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.error?.message || "Failed to create rule.");
        return;
      }
      setRuleName("");
      setActionMsg("Automation rule saved.");
      await refreshAll();
    } catch {
      setError("Network error while creating rule.");
    } finally {
      setCreatingRule(false);
    }
  }

  async function handleCreateSchedule(e: React.FormEvent) {
    e.preventDefault();
    setCreatingSched(true);
    setError(null);
    setActionMsg(null);
    try {
      const ds = bundle.datastreams.find((d) => d.id === schedDatastreamId);
      let parsedVal: boolean | number | string = schedValueRaw.trim();
      if (ds?.data_type === "boolean") {
        parsedVal = schedValueRaw.trim().toLowerCase() === "true";
      } else if (ds?.data_type === "integer" || ds?.data_type === "float") {
        const num = Number(schedValueRaw);
        if (!Number.isFinite(num)) {
          setError("Schedule target value must be numeric for this command channel.");
          return;
        }
        parsedVal = ds.data_type === "integer" ? Math.round(num) : num;
      }

      const res = await fetch(`/api/v1/projects/${bundle.projectId}/automations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "schedule",
          deviceId: schedDeviceId,
          datastreamId: schedDatastreamId,
          name: schedName,
          targetValue: parsedVal,
          intervalMinutes: Number(schedInterval),
          timezone: schedTimezone,
          safetyAcknowledged: schedSafetyAck,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.error?.message || "Failed to create schedule.");
        return;
      }
      setSchedName("");
      setActionMsg("Safety-guarded schedule saved.");
      await refreshAll();
    } catch {
      setError("Network error while creating schedule.");
    } finally {
      setCreatingSched(false);
    }
  }

  async function handleToggle(kind: "rule" | "schedule", id: string, nextEnabled: boolean) {
    setError(null);
    const res = await fetch(`/api/v1/projects/${bundle.projectId}/automations/${id}?kind=${kind}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isEnabled: nextEnabled }),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      setError(json.error?.message || "Unable to update automation state.");
      return;
    }
    await refreshAll();
  }

  async function handleDelete(kind: "rule" | "schedule", id: string) {
    setError(null);
    const res = await fetch(`/api/v1/projects/${bundle.projectId}/automations/${id}?kind=${kind}`, {
      method: "DELETE",
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      setError(json.error?.message || "Unable to delete automation.");
      return;
    }
    await refreshAll();
  }

  async function handleAckAlert(alertId: number) {
    setError(null);
    const res = await fetch(
      `/api/v1/projects/${bundle.projectId}/automations/${alertId}?kind=ack_alert`,
      { method: "PATCH" }
    );
    const json = await res.json();
    if (!res.ok || !json.success) {
      setError(json.error?.message || "Unable to acknowledge alert.");
      return;
    }
    await refreshAll();
  }

  async function handleRunSchedule(scheduleId: string) {
    setRunningSchedId(scheduleId);
    setError(null);
    setActionMsg(null);
    try {
      const res = await fetch(
        `/api/v1/projects/${bundle.projectId}/schedules/${scheduleId}/run`,
        { method: "POST" }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.error?.message || "Scheduled command could not execute.");
        return;
      }
      setActionMsg(`Dispatched scheduled command (${json.data.command.command.status}).`);
      await refreshAll();
    } catch {
      setError("Network error while executing schedule.");
    } finally {
      setRunningSchedId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <Zap className="h-5 w-5 text-brand" aria-hidden="true" />
            <h2 className="font-display text-xl font-bold tracking-tight">
              Automations &amp; Alerts
            </h2>
            <span className="inline-flex items-center gap-1.5 text-xs text-secondary">
              <span
                className={cn(
                  "h-2 w-2 rounded-full",
                  realtimeStatus === "connected" ? "bg-success" : "bg-muted"
                )}
              />
              {realtimeStatus === "connected" ? "Realtime active" : "Polling"}
            </span>
          </div>
          <p className="mt-1 text-sm text-secondary">
            Threshold rules, offline alerts, scheduled actions, and system health.{" "}
            <Link
              href="/docs/automations/creating-an-automation"
              className="font-medium text-accent-text underline decoration-brand/40 underline-offset-4 hover:decoration-brand"
            >
              Automation guide &rarr;
            </Link>
          </p>
        </div>

        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={loading}
          onClick={() => void refreshAll()}
        >
          <RefreshCw
            className={cn("mr-1.5 h-3.5 w-3.5", loading && "animate-spin")}
            aria-hidden="true"
          />
          Refresh
        </Button>
      </div>

      {/* Explicit Local Hardware Safety Notice */}
      <div className="flex items-start gap-3 rounded-lg border border-warning/40 bg-warning/10 p-4 text-xs text-foreground">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
        <div className="space-y-1">
          <p className="font-semibold">Hardware Safety Policy</p>
          <p className="text-secondary">
            Cloud automation rules and schedules are non-safety-critical conveniences subject to
            Wi-Fi/broker availability and free-tier quotas. Physical hardware must maintain local
            firmware failsafes (thresholds, watchdogs, cutoffs) even while offline.
          </p>
        </div>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
        >
          {error}
        </p>
      )}
      {actionMsg && (
        <p
          role="status"
          className="rounded border border-success/40 bg-success/10 px-3 py-2 text-xs text-success"
        >
          {actionMsg}
        </p>
      )}

      {/* Deterministic Usage & Operational Insights */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="font-mono text-[11px] uppercase">
              Daily Quota
            </CardDescription>
            <CardTitle className="text-2xl font-mono">
              {bundle.insights.dailyUsagePercent}%
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-secondary">
            {bundle.insights.dailyGlobalEvents} / {bundle.insights.dailyGlobalLimit} events today
            {bundle.insights.quotaWarning && (
              <span className="ml-2 text-warning font-medium">(Warning &ge; 80%)</span>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="font-mono text-[11px] uppercase">
              Unacknowledged Alerts
            </CardDescription>
            <CardTitle className="text-2xl font-mono">
              {bundle.insights.unacknowledgedAlerts}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-secondary">
            Critical active: {bundle.insights.criticalAlerts}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="font-mono text-[11px] uppercase">
              Command Success
            </CardDescription>
            <CardTitle className="text-2xl font-mono">
              {bundle.insights.ackSuccessRatePercent !== null
                ? `${bundle.insights.ackSuccessRatePercent}%`
                : "N/A"}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-secondary">
            Across {bundle.insights.totalRecentCommands} recent commands
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="font-mono text-[11px] uppercase">
              Active Limits
            </CardDescription>
            <CardTitle className="text-2xl font-mono">
              {bundle.insights.ruleCount}/{bundle.insights.maxRules} &middot;{" "}
              {bundle.insights.scheduleCount}/{bundle.insights.maxSchedules}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-secondary">
            Rules &amp; schedules used
          </CardContent>
        </Card>
      </div>

      {/* System Health */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">System Health</CardTitle>
          <CardDescription className="text-xs">
            Live quota, device connectivity, and command delivery checks.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {bundle.insights.insights.map((item, idx) => (
            <div
              key={idx}
              className="flex flex-col gap-1 rounded-md border border-border bg-elevated/40 p-3 text-xs sm:flex-row sm:items-center sm:justify-between"
            >
              <div>
                <div className="flex items-center gap-2">
                  <Badge
                    variant={
                      item.level === "critical"
                        ? "destructive"
                        : item.level === "warn"
                          ? "warning"
                          : "success"
                    }
                  >
                    {item.level}
                  </Badge>
                  <span className="font-medium text-foreground">{item.title}</span>
                </div>
                <p className="mt-1 text-secondary">{item.detail}</p>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Live Alerts Feed */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-brand" aria-hidden="true" />
              <CardTitle className="text-sm">Project Alerts (30-day retention)</CardTitle>
            </div>
            <span className="font-mono text-xs text-muted">{bundle.alerts.length} shown</span>
          </div>
        </CardHeader>
        <CardContent>
          {bundle.alerts.length === 0 ? (
            <p className="rounded-md border border-dashed border-border p-6 text-center text-xs text-secondary">
              No automation alerts triggered yet.
            </p>
          ) : (
            <div className="divide-y divide-border rounded-md border border-border">
              {bundle.alerts.map((alert) => (
                <div
                  key={alert.id}
                  className="flex flex-col gap-2 bg-surface/40 px-3 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={SEVERITY_BADGE[alert.severity]}>{alert.severity}</Badge>
                      <span className="font-medium text-foreground">{alert.title}</span>
                      {alert.acknowledged_at && (
                        <Badge variant="success">
                          <CheckCircle2 className="mr-1 h-3 w-3" aria-hidden="true" />
                          Acknowledged
                        </Badge>
                      )}
                    </div>
                    <p className="text-secondary">{alert.message}</p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono text-[11px] text-muted">
                      {new Date(alert.created_at).toLocaleString()}
                    </span>
                    {!alert.acknowledged_at && (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => void handleAckAlert(alert.id)}
                      >
                        Acknowledge
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Rules & Schedules Builders */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Automation Rules */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Automation Rules</CardTitle>
            <CardDescription className="text-xs">
              Evaluated synchronously inside PostgreSQL on telemetry/offline transitions (cooldown
              &ge; {MIN_RULE_COOLDOWN_SECONDS}s).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {bundle.devices.length === 0 ? (
              <p className="text-xs text-secondary">Register a device first to add rules.</p>
            ) : (
              <form onSubmit={handleCreateRule} className="space-y-3 rounded-md border border-border p-3">
                <div className="grid gap-2 sm:grid-cols-2">
                  <div>
                    <label htmlFor="rule-name" className="mb-1 block font-mono text-[11px] uppercase text-muted">
                      Rule Name
                    </label>
                    <Input
                      id="rule-name"
                      value={ruleName}
                      onChange={(e) => setRuleName(e.target.value)}
                      placeholder="High Temperature Alert"
                      required
                    />
                  </div>
                  <div>
                    <label htmlFor="rule-device" className="mb-1 block font-mono text-[11px] uppercase text-muted">
                      Target Device
                    </label>
                    <select
                      id="rule-device"
                      value={ruleDeviceId}
                      onChange={(e) => setRuleDeviceId(e.target.value)}
                      className="h-9 w-full rounded-md border border-border bg-surface px-2.5 text-sm text-foreground"
                    >
                      {bundle.devices.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid gap-2 sm:grid-cols-3">
                  <div>
                    <label htmlFor="rule-type" className="mb-1 block font-mono text-[11px] uppercase text-muted">
                      Condition Type
                    </label>
                    <select
                      id="rule-type"
                      value={ruleType}
                      onChange={(e) => setRuleType(e.target.value as AutomationRuleType)}
                      className="h-9 w-full rounded-md border border-border bg-surface px-2.5 text-sm text-foreground"
                    >
                      <option value="telemetry_threshold">Telemetry Threshold</option>
                      <option value="device_offline">Device Offline</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="rule-severity" className="mb-1 block font-mono text-[11px] uppercase text-muted">
                      Severity
                    </label>
                    <select
                      id="rule-severity"
                      value={ruleSeverity}
                      onChange={(e) => setRuleSeverity(e.target.value as AlertSeverity)}
                      className="h-9 w-full rounded-md border border-border bg-surface px-2.5 text-sm text-foreground"
                    >
                      {ALERT_SEVERITIES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="rule-cooldown" className="mb-1 block font-mono text-[11px] uppercase text-muted">
                      Cooldown (s)
                    </label>
                    <Input
                      id="rule-cooldown"
                      type="number"
                      min={MIN_RULE_COOLDOWN_SECONDS}
                      value={ruleCooldown}
                      onChange={(e) => setRuleCooldown(e.target.value)}
                    />
                  </div>
                </div>

                {ruleType === "telemetry_threshold" && (
                  <div className="grid gap-2 sm:grid-cols-4">
                    <div>
                      <label htmlFor="rule-channel" className="mb-1 block font-mono text-[11px] uppercase text-muted">
                        Numeric Channel
                      </label>
                      <select
                        id="rule-channel"
                        value={ruleChannelKey}
                        onChange={(e) => setRuleChannelKey(e.target.value)}
                        className="h-9 w-full rounded-md border border-border bg-surface px-2.5 text-sm text-foreground"
                      >
                        {telemetryChannelsForDevice.length === 0 ? (
                          <option value="">No numeric channels</option>
                        ) : (
                          telemetryChannelsForDevice.map((c) => (
                            <option key={c.id} value={c.channel_key}>
                              {c.channel_key} ({c.unit || c.data_type})
                            </option>
                          ))
                        )}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="rule-op" className="mb-1 block font-mono text-[11px] uppercase text-muted">
                        Operator
                      </label>
                      <select
                        id="rule-op"
                        value={ruleOperator}
                        onChange={(e) => setRuleOperator(e.target.value as AutomationOperator)}
                        className="h-9 w-full rounded-md border border-border bg-surface px-2.5 text-sm text-foreground"
                      >
                        {AUTOMATION_OPERATORS.map((op) => (
                          <option key={op} value={op}>
                            {OPERATOR_LABELS[op]} ({op})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="rule-threshold" className="mb-1 block font-mono text-[11px] uppercase text-muted">
                        Threshold
                      </label>
                      <Input
                        id="rule-threshold"
                        type="number"
                        step="0.1"
                        value={ruleThreshold}
                        onChange={(e) => setRuleThreshold(e.target.value)}
                        required
                      />
                    </div>
                    <div>
                      <label htmlFor="rule-hysteresis" className="mb-1 block font-mono text-[11px] uppercase text-muted">
                        Hysteresis
                      </label>
                      <Input
                        id="rule-hysteresis"
                        type="number"
                        min={0}
                        step="0.1"
                        value={ruleHysteresis}
                        onChange={(e) => setRuleHysteresis(e.target.value)}
                      />
                    </div>
                  </div>
                )}

                <div className="space-y-2 rounded border border-border/80 bg-elevated/20 p-2.5">
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div>
                      <label htmlFor="rule-action-type" className="mb-1 block font-mono text-[11px] uppercase text-muted">
                        Action
                      </label>
                      <select
                        id="rule-action-type"
                        value={ruleActionType}
                        onChange={(e) =>
                          setRuleActionType(e.target.value as "alert_only" | "device_command")
                        }
                        className="h-9 w-full rounded-md border border-border bg-surface px-2.5 text-xs text-foreground"
                      >
                        <option value="alert_only">In-App Alert Only</option>
                        <option value="device_command">Alert + Safe Actuator Command</option>
                      </select>
                    </div>
                    {ruleActionType === "device_command" && (
                      <div>
                        <label htmlFor="rule-action-dev" className="mb-1 block font-mono text-[11px] uppercase text-muted">
                          Action Device
                        </label>
                        <select
                          id="rule-action-dev"
                          value={ruleActionDeviceId}
                          onChange={(e) => setRuleActionDeviceId(e.target.value)}
                          className="h-9 w-full rounded-md border border-border bg-surface px-2.5 text-xs text-foreground"
                        >
                          {bundle.devices.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                  {ruleActionType === "device_command" && (
                    <div className="grid gap-2 sm:grid-cols-2">
                      <div>
                        <label htmlFor="rule-action-ds" className="mb-1 block font-mono text-[11px] uppercase text-muted">
                          Command Channel
                        </label>
                        <select
                          id="rule-action-ds"
                          value={ruleActionDatastreamId}
                          onChange={(e) => setRuleActionDatastreamId(e.target.value)}
                          className="h-9 w-full rounded-md border border-border bg-surface px-2.5 text-xs text-foreground"
                        >
                          {actionChannelsForDevice.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.channel_key} ({c.data_type})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label htmlFor="rule-action-val" className="mb-1 block font-mono text-[11px] uppercase text-muted">
                          Command Value
                        </label>
                        <Input
                          id="rule-action-val"
                          value={ruleActionValueRaw}
                          onChange={(e) => setRuleActionValueRaw(e.target.value)}
                          placeholder="true / #FF6326 / 50"
                        />
                      </div>
                    </div>
                  )}
                </div>

                <Button
                  type="submit"
                  size="sm"
                  disabled={
                    creatingRule ||
                    (ruleType === "telemetry_threshold" && telemetryChannelsForDevice.length === 0)
                  }
                >
                  <Plus className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                  {creatingRule ? "Saving Rule..." : "Add Rule"}
                </Button>
              </form>
            )}

            <div className="space-y-2">
              {bundle.rules.map((r) => {
                const dev = deviceMap.get(r.device_id);
                return (
                  <div
                    key={r.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-elevated/30 px-3 py-2 text-xs"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium text-foreground">{r.name}</span>
                        <Badge variant={SEVERITY_BADGE[r.severity]}>{r.severity}</Badge>
                        {!r.is_enabled && <Badge variant="default">Paused</Badge>}
                      </div>
                      <p className="mt-0.5 font-mono text-[11px] text-secondary">
                        {dev?.name ?? r.device_id.slice(0, 8)} &middot;{" "}
                        {r.rule_type === "telemetry_threshold" && r.operator
                          ? `${r.channel_key} ${OPERATOR_LABELS[r.operator]} ${r.threshold_value}`
                          : "device offline"}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => void handleToggle("rule", r.id, !r.is_enabled)}
                      >
                        {r.is_enabled ? "Pause" : "Enable"}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={`Delete rule ${r.name}`}
                        onClick={() => void handleDelete("rule", r.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-destructive" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>

        {/* Device Schedules */}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-brand" aria-hidden="true" />
              <CardTitle className="text-base">Safety-Guarded Command Schedules</CardTitle>
            </div>
            <CardDescription className="text-xs">
              Dispatches commands through server ACLs (&ge; {MIN_SCHEDULE_INTERVAL_MINUTES}m
              interval). Offline/revoked devices safely reject commands.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {bundle.devices.length === 0 ? (
              <p className="text-xs text-secondary">Register a device first to add schedules.</p>
            ) : (
              <form onSubmit={handleCreateSchedule} className="space-y-3 rounded-md border border-border p-3">
                <div className="grid gap-2 sm:grid-cols-2">
                  <div>
                    <label htmlFor="sched-name" className="mb-1 block font-mono text-[11px] uppercase text-muted">
                      Schedule Name
                    </label>
                    <Input
                      id="sched-name"
                      value={schedName}
                      onChange={(e) => setSchedName(e.target.value)}
                      placeholder="Auto LED Off Check"
                      required
                    />
                  </div>
                  <div>
                    <label htmlFor="sched-device" className="mb-1 block font-mono text-[11px] uppercase text-muted">
                      Target Device
                    </label>
                    <select
                      id="sched-device"
                      value={schedDeviceId}
                      onChange={(e) => setSchedDeviceId(e.target.value)}
                      className="h-9 w-full rounded-md border border-border bg-surface px-2.5 text-sm text-foreground"
                    >
                      {bundle.devices.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid gap-2 sm:grid-cols-4">
                  <div>
                    <label htmlFor="sched-ds" className="mb-1 block font-mono text-[11px] uppercase text-muted">
                      Command Channel
                    </label>
                    <select
                      id="sched-ds"
                      value={schedDatastreamId}
                      onChange={(e) => setSchedDatastreamId(e.target.value)}
                      className="h-9 w-full rounded-md border border-border bg-surface px-2.5 text-sm text-foreground"
                    >
                      {commandChannelsForDevice.length === 0 ? (
                        <option value="">No command channels</option>
                      ) : (
                        commandChannelsForDevice.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.channel_key} ({c.data_type})
                          </option>
                        ))
                      )}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="sched-val" className="mb-1 block font-mono text-[11px] uppercase text-muted">
                      Target Value
                    </label>
                    <Input
                      id="sched-val"
                      value={schedValueRaw}
                      onChange={(e) => setSchedValueRaw(e.target.value)}
                      placeholder="false / true / 100"
                      required
                    />
                  </div>
                  <div>
                    <label htmlFor="sched-int" className="mb-1 block font-mono text-[11px] uppercase text-muted">
                      Interval (min)
                    </label>
                    <Input
                      id="sched-int"
                      type="number"
                      min={MIN_SCHEDULE_INTERVAL_MINUTES}
                      value={schedInterval}
                      onChange={(e) => setSchedInterval(e.target.value)}
                      required
                    />
                  </div>
                  <div>
                    <label htmlFor="sched-tz" className="mb-1 block font-mono text-[11px] uppercase text-muted">
                      Timezone
                    </label>
                    <select
                      id="sched-tz"
                      value={schedTimezone}
                      onChange={(e) => setSchedTimezone(e.target.value)}
                      className="h-9 w-full rounded-md border border-border bg-surface px-2.5 text-xs text-foreground"
                    >
                      {["UTC", "Asia/Kolkata", "America/New_York", "Europe/London", "Asia/Tokyo"].map((tz) => (
                        <option key={tz} value={tz}>
                          {tz}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <label className="flex items-start gap-2 rounded border border-border bg-elevated/40 p-2.5 text-xs text-secondary">
                  <input
                    type="checkbox"
                    checked={schedSafetyAck}
                    onChange={(e) => setSchedSafetyAck(e.target.checked)}
                    className="mt-0.5"
                    required
                  />
                  <span>
                    I confirm physical hardware implements local failsafe protections offline and
                    this schedule controls non-safety-critical actuators only.
                  </span>
                </label>

                <Button
                  type="submit"
                  size="sm"
                  disabled={creatingSched || commandChannelsForDevice.length === 0 || !schedSafetyAck}
                >
                  <Plus className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                  {creatingSched ? "Saving Schedule..." : "Add Schedule"}
                </Button>
              </form>
            )}

            <div className="space-y-2">
              {bundle.schedules.map((s) => {
                const dev = deviceMap.get(s.device_id);
                return (
                  <div
                    key={s.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-elevated/30 px-3 py-2 text-xs"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium text-foreground">{s.name}</span>
                        <Badge variant={s.is_enabled ? "success" : "default"}>
                          {s.is_enabled ? `Every ${s.interval_minutes}m` : "Paused"}
                        </Badge>
                        {s.last_run_status && (
                          <Badge variant={s.last_run_status.startsWith("error:") ? "warning" : "default"}>
                            {s.last_run_status}
                          </Badge>
                        )}
                      </div>
                      <p className="mt-0.5 font-mono text-[11px] text-secondary">
                        {dev?.name ?? s.device_id.slice(0, 8)} &middot; {s.channel_key} ={" "}
                        {JSON.stringify(s.target_value)} &middot; {s.timezone || "UTC"}
                        {s.last_execution_mode ? ` · Last: ${s.last_execution_mode}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={!s.is_enabled || runningSchedId === s.id}
                        onClick={() => void handleRunSchedule(s.id)}
                      >
                        <Play className="mr-1 h-3 w-3" aria-hidden="true" />
                        Run Now
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => void handleToggle("schedule", s.id, !s.is_enabled)}
                      >
                        {s.is_enabled ? "Pause" : "Enable"}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={`Delete schedule ${s.name}`}
                        onClick={() => void handleDelete("schedule", s.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-destructive" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>

            <p className="rounded border border-border bg-background/70 px-3 py-2 text-[11px] text-secondary">
              <strong>Execution Scope:</strong> Manual <em>Run Now</em> dispatches directly over
              authenticated server ACLs. Sub-hourly automatic background execution requires an
              optional external zero-cost cron trigger and is not auto-dispatched on Vercel Hobby.
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Automation Execution History & Notification Preferences */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Automation Execution History</CardTitle>
            <CardDescription className="text-xs">
              Rule triggers, hysteresis/cooldown suppressions, queued commands, and safe failure notes.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {bundle.executions.length === 0 ? (
              <p className="text-xs text-muted">No rule executions logged yet.</p>
            ) : (
              <div className="max-h-60 divide-y divide-border overflow-y-auto rounded border border-border">
                {bundle.executions.map((ex) => (
                  <div key={ex.id} className="flex items-start justify-between gap-2 px-3 py-2 text-xs">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <Badge
                          variant={
                            ex.status === "failed"
                              ? "destructive"
                              : ex.status === "action_dispatched" || ex.status === "triggered"
                                ? "success"
                                : "brand"
                          }
                        >
                          {ex.status}
                        </Badge>
                        {ex.trigger_value !== null && (
                          <span className="font-mono text-[11px] text-muted">
                            val={ex.trigger_value}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-secondary">{ex.message}</p>
                    </div>
                    <span className="shrink-0 font-mono text-[10px] text-muted">
                      {new Date(ex.created_at).toLocaleTimeString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Notification Preferences (₹0/month Zero-Cost Policy)</CardTitle>
            <CardDescription className="text-xs">
              In-app alert bell and optional local browser notifications operate at zero cost. External
              SMTP/SMS/paid push gateways remain disabled to respect the ₹0/month budget.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <label className="flex items-center justify-between rounded border border-border px-3 py-2">
              <span className="text-foreground">In-App Workspace Alert Bell</span>
              <input
                type="checkbox"
                checked={prefInApp}
                onChange={(e) => setPrefInApp(e.target.checked)}
              />
            </label>

            <label className="flex items-center justify-between rounded border border-border px-3 py-2">
              <span className="text-foreground">Browser Notification API (Local Opt-In)</span>
              <input
                type="checkbox"
                checked={prefBrowserPush}
                onChange={async (e) => {
                  const next = e.target.checked;
                  if (next && typeof Notification !== "undefined" && Notification.permission === "default") {
                    await Notification.requestPermission().catch(() => {});
                  }
                  setPrefBrowserPush(next);
                }}
              />
            </label>

            <div>
              <label htmlFor="pref-sev" className="mb-1 block font-mono text-[11px] uppercase text-muted">
                Minimum Alert Severity
              </label>
              <select
                id="pref-sev"
                value={prefMinSeverity}
                onChange={(e) => setPrefMinSeverity(e.target.value as AlertSeverity)}
                className="h-9 w-full rounded-md border border-border bg-surface px-2.5 text-xs text-foreground"
              >
                <option value="info">info (All alerts)</option>
                <option value="warn">warn (Warnings &amp; Critical)</option>
                <option value="critical">critical (Critical only)</option>
              </select>
            </div>

            <Button
              type="button"
              size="sm"
              disabled={savingPrefs}
              onClick={async () => {
                setSavingPrefs(true);
                setError(null);
                const res = await fetch("/api/v1/profile/notifications", {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    inAppEnabled: prefInApp,
                    browserPushOptIn: prefBrowserPush,
                    minSeverity: prefMinSeverity,
                  }),
                });
                setSavingPrefs(false);
                if (res.ok) setActionMsg("Notification preferences saved.");
                else setError("Could not save notification preferences.");
              }}
            >
              {savingPrefs ? "Saving..." : "Save Notification Preferences"}
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
