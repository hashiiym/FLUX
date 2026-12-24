"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Copy, Cpu, KeyRound, Plus, ShieldAlert, ShieldCheck, Usb, X } from "lucide-react";
import type { DeviceRow, HardwareType } from "@/types/database";
import { computeDeviceConnectivity } from "@/lib/connectivity";
import {
  BETA_MAX_ACTIVE_DEVICES_GLOBAL,
  DEFAULT_HEARTBEAT_TIMEOUT_SECONDS,
  DEFAULT_TELEMETRY_INTERVAL_SECONDS,
  HARDWARE_LABELS,
  HARDWARE_TYPES,
} from "@/lib/iot-validation";
import type { ProvisioningBundle } from "@/lib/provisioning-adapter";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

interface DeviceManagerProps {
  projectId: string;
  projectArchived: boolean;
  initialDevices: DeviceRow[];
  globalActiveCount: number;
}

function CopyTextButton({ value, label }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  async function onCopy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <button
      type="button"
      onClick={onCopy}
      aria-label={label ? `Copy ${label}` : "Copy value"}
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

export function DeviceManager({
  projectId,
  projectArchived,
  initialDevices,
  globalActiveCount,
}: DeviceManagerProps) {
  const router = useRouter();
  const [devices, setDevices] = useState<DeviceRow[]>(initialDevices);
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdBundle, setCreatedBundle] = useState<ProvisioningBundle | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [verifyMsg, setVerifyMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [name, setName] = useState("");
  const [hardwareType, setHardwareType] = useState<HardwareType>("esp32");
  const [firmwareVersion, setFirmwareVersion] = useState("0.1.0");
  const [intervalSec, setIntervalSec] = useState(String(DEFAULT_TELEMETRY_INTERVAL_SECONDS));
  const [timeoutSec, setTimeoutSec] = useState(String(DEFAULT_HEARTBEAT_TIMEOUT_SECONDS));

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setVerifyMsg(null);

    try {
      const res = await fetch(`/api/v1/projects/${projectId}/devices`, {
        method: "POST",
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
        setError(json.error?.message || "Failed to register device.");
        return;
      }
      setDevices((prev) => [json.data.device, ...prev]);
      setCreatedBundle(json.data.provisioning);
      setShowForm(false);
      setName("");
      router.refresh();
    } catch {
      setError("Network error while registering device.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVerifyCreatedBundle() {
    if (!createdBundle?.generatedPassword) return;
    setVerifying(true);
    setVerifyMsg(null);
    try {
      const res = await fetch(
        `/api/v1/projects/${projectId}/devices/${createdBundle.deviceId}/verify`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mqttPassword: createdBundle.generatedPassword }),
        }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setVerifyMsg({
          ok: false,
          text: json.error?.message || "Broker credential/ACL verification failed.",
        });
        return;
      }
      setDevices((prev) =>
        prev.map((d) => (d.id === json.data.device.id ? json.data.device : d))
      );
      setVerifyMsg({
        ok: true,
        text: "Broker TLS authentication, topic ACLs, and wildcard denial verified. Device is now Provisioned.",
      });
      router.refresh();
    } catch {
      setVerifyMsg({ ok: false, text: "Network error during broker verification." });
    } finally {
      setVerifying(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-xl font-bold tracking-tight">Project Devices</h2>
          <p className="mt-1 text-sm text-secondary">
            Your active devices: {globalActiveCount} (global beta cap: {BETA_MAX_ACTIVE_DEVICES_GLOBAL}{" "}
            active devices across deployment).
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href={`/app/projects/${projectId}/firmware`}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-surface px-3 text-xs font-medium text-foreground hover:border-brand/50 hover:bg-elevated"
          >
            <Usb className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
            Firmware Studio
          </Link>
          {!projectArchived && !showForm && (
            <Button
              onClick={() => {
                setShowForm(true);
                setError(null);
              }}
              disabled={globalActiveCount >= BETA_MAX_ACTIVE_DEVICES_GLOBAL}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Register device
            </Button>
          )}
        </div>
      </div>

      {projectArchived && (
        <div
          role="status"
          className="rounded-md border border-warning/40 bg-warning/10 px-4 py-3 text-xs text-foreground"
        >
          This project is archived. Restore the project to register or verify new devices.
        </div>
      )}

      {/* Clean 3-Step Hardware Onboarding Section */}
      <section aria-labelledby="connect-hardware-heading" className="rounded-lg border border-border bg-surface p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 id="connect-hardware-heading" className="font-display text-sm font-semibold text-foreground">
            Connect your hardware
          </h3>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="text-muted">ESP32-WROOM or Virtual Simulator</span>
            <Link
              href="/docs/devices/device-provisioning"
              className="font-medium text-accent-text underline decoration-brand/40 underline-offset-4 hover:decoration-brand"
            >
              Device provisioning guide &rarr;
            </Link>
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          <div className="flex flex-col rounded-md border border-border bg-background/60 p-3.5">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded border border-border bg-surface text-brand">
                <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <span className="font-mono text-[11px] uppercase tracking-wider text-muted">
                Step 01
              </span>
            </div>
            <p className="mt-2.5 text-sm font-medium text-foreground">Register device</p>
            <p className="mt-1 text-xs leading-relaxed text-secondary">
              Create a device and generate its unique credentials.
            </p>
          </div>

          <div className="flex flex-col rounded-md border border-border bg-background/60 p-3.5">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded border border-border bg-surface text-brand">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <span className="font-mono text-[11px] uppercase tracking-wider text-muted">
                Step 02
              </span>
            </div>
            <p className="mt-2.5 text-sm font-medium text-foreground">Authorize</p>
            <p className="mt-1 text-xs leading-relaxed text-secondary">
              Configure MQTT permissions and verify connectivity.
            </p>
          </div>

          <div className="flex flex-col rounded-md border border-border bg-background/60 p-3.5">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded border border-border bg-surface text-brand">
                <Usb className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <span className="font-mono text-[11px] uppercase tracking-wider text-muted">
                Step 03
              </span>
            </div>
            <p className="mt-2.5 text-sm font-medium text-foreground">Connect &amp; build</p>
            <p className="mt-1 text-xs leading-relaxed text-secondary">
              Flash firmware and provision your device through USB.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-border/70 pt-3 text-xs text-secondary">
          <span className="text-muted">Developer workflows:</span>
          <Link
            href={`/app/projects/${projectId}/firmware`}
            className="font-medium text-foreground hover:text-brand underline underline-offset-4 decoration-border hover:decoration-brand"
          >
            Firmware Studio &amp; Quick Setup
          </Link>
          <Link
            href="/docs#sdk"
            className="hover:text-foreground underline underline-offset-4 decoration-border"
          >
            FluxClient SDK / Arduino IDE
          </Link>
          <Link
            href={`/app/projects/${projectId}/console`}
            className="hover:text-foreground underline underline-offset-4 decoration-border"
          >
            Virtual Simulator
          </Link>
        </div>
      </section>

      {showForm && (
        <Card className="border-brand/40">
          <CardHeader className="flex-row items-start justify-between gap-4 pb-3">
            <div>
              <CardTitle>Register a new device</CardTitle>
              <CardDescription>
                Generates a unique UUID, MQTT username, and one-time password in pending state.
              </CardDescription>
            </div>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              aria-label="Close device registration form"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-secondary hover:bg-elevated hover:text-foreground"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreate} className="grid gap-4 sm:grid-cols-2">
              {error && (
                <div
                  role="alert"
                  className="sm:col-span-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
                >
                  {error}
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="dev-name" className="block text-xs font-medium text-secondary">
                  Device name
                </label>
                <Input
                  id="dev-name"
                  required
                  minLength={2}
                  maxLength={80}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Lab ESP32 Node 01"
                  disabled={submitting}
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="dev-hw" className="block text-xs font-medium text-secondary">
                  Hardware type
                </label>
                <select
                  id="dev-hw"
                  value={hardwareType}
                  onChange={(e) => setHardwareType(e.target.value as HardwareType)}
                  disabled={submitting}
                  className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground"
                >
                  {HARDWARE_TYPES.map((hw) => (
                    <option key={hw} value={hw}>
                      {HARDWARE_LABELS[hw]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="dev-fw" className="block text-xs font-medium text-secondary">
                  Firmware version
                </label>
                <Input
                  id="dev-fw"
                  required
                  maxLength={40}
                  value={firmwareVersion}
                  onChange={(e) => setFirmwareVersion(e.target.value)}
                  disabled={submitting}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label htmlFor="dev-interval" className="block text-xs font-medium text-secondary">
                    Interval (s, ≥10)
                  </label>
                  <Input
                    id="dev-interval"
                    type="number"
                    min={10}
                    max={86400}
                    required
                    value={intervalSec}
                    onChange={(e) => setIntervalSec(e.target.value)}
                    disabled={submitting}
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="dev-timeout" className="block text-xs font-medium text-secondary">
                    Timeout (s, ≥30)
                  </label>
                  <Input
                    id="dev-timeout"
                    type="number"
                    min={30}
                    max={86400}
                    required
                    value={timeoutSec}
                    onChange={(e) => setTimeoutSec(e.target.value)}
                    disabled={submitting}
                  />
                </div>
              </div>

              <div className="sm:col-span-2 flex justify-end gap-2">
                <Button type="button" variant="ghost" onClick={() => setShowForm(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={submitting}>
                  {submitting ? "Registering..." : "Create pending device"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {createdBundle && (
        <Card className="border-brand/50 bg-elevated/40">
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-brand" aria-hidden="true" />
                <CardTitle>One-Time Provisioning Credentials</CardTitle>
              </div>
              <Badge variant="brand">Pending Broker Verification</Badge>
            </div>
            <CardDescription>
              Save this MQTT password now. FLUX stores only a masked hint and cannot display it
              again after you leave this page. Add the user &amp; ACLs in EMQX Cloud Console, then
              verify below.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-md border border-border bg-background p-3 space-y-1">
                <span className="font-mono text-[10px] uppercase text-muted">Broker (TLS)</span>
                <div className="flex items-center justify-between gap-2 font-mono">
                  <span className="truncate">
                    {createdBundle.broker.host}:{createdBundle.broker.port}
                  </span>
                  <CopyTextButton
                    value={`${createdBundle.broker.host}:${createdBundle.broker.port}`}
                    label="broker host"
                  />
                </div>
              </div>

              <div className="rounded-md border border-border bg-background p-3 space-y-1">
                <span className="font-mono text-[10px] uppercase text-muted">MQTT Username</span>
                <div className="flex items-center justify-between gap-2 font-mono">
                  <span className="truncate">{createdBundle.mqttUsername}</span>
                  <CopyTextButton value={createdBundle.mqttUsername} label="MQTT username" />
                </div>
              </div>

              {createdBundle.generatedPassword && (
                <div className="sm:col-span-2 rounded-md border border-brand/40 bg-background p-3 space-y-1">
                  <span className="font-mono text-[10px] uppercase text-accent-text">
                    One-Time MQTT Password (Displayed Once)
                  </span>
                  <div className="flex items-center justify-between gap-2 font-mono">
                    <span className="break-all">{createdBundle.generatedPassword}</span>
                    <CopyTextButton
                      value={createdBundle.generatedPassword}
                      label="one-time MQTT password"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="rounded-md border border-border bg-background p-3 space-y-1.5 font-mono text-[11px]">
              <p className="text-secondary uppercase">Required EMQX ACL Rules (Deny-by-default)</p>
              <p>Allow Publish: {createdBundle.emqxRules.publishAllow.join(", ")}</p>
              <p>Allow Subscribe: {createdBundle.emqxRules.subscribeAllow.join(", ")}</p>
            </div>

            {verifyMsg && (
              <div
                role={verifyMsg.ok ? "status" : "alert"}
                className={
                  verifyMsg.ok
                    ? "rounded-md border border-success/40 bg-success/10 px-3 py-2 text-success"
                    : "rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-destructive"
                }
              >
                {verifyMsg.text}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                onClick={handleVerifyCreatedBundle}
                disabled={verifying || !createdBundle.generatedPassword}
              >
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                {verifying ? "Verifying MQTTS + ACLs..." : "Verify Broker Credentials"}
              </Button>
              <Link
                href={`/app/projects/${projectId}/devices/${createdBundle.deviceId}`}
                className="inline-flex h-8 items-center rounded-md border border-border bg-surface px-3 text-xs font-medium hover:bg-elevated"
              >
                Open device details
              </Link>
            </div>
          </CardContent>
        </Card>
      )}

      {devices.length === 0 ? (
        <Card className="border-dashed">
          <CardHeader>
            <CardTitle>No devices registered yet</CardTitle>
            <CardDescription>
              Register an ESP32 node or Virtual Simulator to generate unique MQTTS TLS credentials,
              configure datastreams, and stream telemetry.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {!projectArchived && !showForm && (
              <Button
                size="sm"
                onClick={() => {
                  setShowForm(true);
                  setError(null);
                }}
                disabled={globalActiveCount >= BETA_MAX_ACTIVE_DEVICES_GLOBAL}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Register first device
              </Button>
            )}
            <Link
              href="/docs"
              className="inline-flex h-8 items-center rounded-md border border-border bg-elevated px-3 text-xs font-medium text-foreground hover:border-brand/50"
            >
              Read FluxClient SDK Docs
            </Link>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {devices.map((device) => {
            const conn = computeDeviceConnectivity(device);
            return (
              <Link
                key={device.id}
                href={`/app/projects/${projectId}/devices/${device.id}`}
                className="group block rounded-lg focus-visible:outline-2 focus-visible:outline-brand"
              >
                <Card className="h-full transition-colors group-hover:border-brand/50">
                  <CardHeader>
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-mono text-secondary">
                        <Cpu className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
                        {HARDWARE_LABELS[device.hardware_type]}
                      </span>
                      <Badge variant={conn.badgeVariant}>{conn.label}</Badge>
                    </div>
                    <CardTitle className="truncate">{device.name}</CardTitle>
                    <CardDescription className="font-mono text-xs truncate">
                      {device.mqtt_username}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2 pt-0 text-xs text-muted">
                    <div className="flex items-center justify-between font-mono">
                      <span>Lifecycle: {device.provisioning_status}</span>
                      <span>v{device.firmware_version}</span>
                    </div>
                    <div className="flex items-center justify-between font-mono">
                      <span>Interval: {device.telemetry_interval_seconds}s</span>
                      <span>
                        {device.last_seen_at
                          ? `Seen ${new Date(device.last_seen_at).toLocaleTimeString()}`
                          : "Never seen"}
                      </span>
                    </div>
                    {device.hardware_type === "virtual_simulator" && (
                      <div className="flex items-center gap-1 text-warning font-mono text-[11px]">
                        <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                        Simulated hardware profile
                      </div>
                    )}
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
