"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  FolderKanban,
  LayoutGrid,
  Radio,
  RefreshCw,
  ShieldCheck,
  Terminal,
  Usb,
} from "lucide-react";
import type { DatastreamRow, DeviceRow, DeviceStateRow, ProjectRow } from "@/types/database";
import { buildDeviceTopics, computeDeviceConnectivity } from "@/lib/connectivity";
import type { ProvisioningBundle } from "@/lib/provisioning-adapter";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { WebFlashPanel } from "@/components/onboarding/webflash-panel";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface OnboardingWizardProps {
  initialProjects: ProjectRow[];
  initialProjectId?: string;
  initialDeviceId?: string;
  initialStep?: number;
  brokerHost: string;
  brokerPort: number;
}

const STORAGE_KEY = "flux-onboarding-v1";
const STEP_LABELS = [
  "Project",
  "Hardware",
  "Provision",
  "Firmware",
  "Connect",
  "Live Reading",
  "Dashboard",
];

const STEP_DOCS_HREFS = [
  "/docs/getting-started/creating-your-first-project",
  "/docs/getting-started/registering-your-first-device",
  "/docs/devices/administrator-assisted-authorization",
  "/docs/firmware-studio/quick-setup",
  "/docs/security-and-secrets/how-local-usb-provisioning-works",
  "/docs/getting-started/connecting-your-first-esp32",
  "/docs/getting-started/your-first-dashboard",
];

function CopyInline({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }
  return (
    <button
      type="button"
      onClick={copy}
      aria-label={`Copy ${label}`}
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

export function OnboardingWizard({
  initialProjects,
  initialProjectId = "",
  initialDeviceId = "",
  initialStep = 1,
  brokerHost,
  brokerPort,
}: OnboardingWizardProps) {
  const router = useRouter();
  const [step, setStep] = useState(Math.min(7, Math.max(1, initialStep)));
  const [projects, setProjects] = useState<ProjectRow[]>(initialProjects);
  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    initialProjectId || initialProjects.find((p) => p.status === "active")?.id || ""
  );

  // Step 1: Inline Project Creation
  const [newProjName, setNewProjName] = useState("");
  const [newProjDesc, setNewProjDesc] = useState("");
  const [creatingProj, setCreatingProj] = useState(false);

  // Step 2: Hardware Selection
  const [deviceKind, setDeviceKind] = useState<"esp32" | "virtual_simulator">("esp32");
  const [sensorMode, setSensorMode] = useState<"synthetic" | "dht11" | "dht22">("synthetic");

  // Step 3: Device Registration & Provisioning
  const [projectDevices, setProjectDevices] = useState<DeviceRow[]>([]);
  const [deviceName, setDeviceName] = useState("ESP32 Lab Node");
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>(initialDeviceId);
  const [bundle, setBundle] = useState<ProvisioningBundle | null>(null);
  const [verifyPassword, setVerifyPassword] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [registeringDev, setRegisteringDev] = useState(false);
  const [bootstrapDone, setBootstrapDone] = useState(false);

  // Step 4: Setup Method
  const [setupMethod, setSetupMethod] = useState<"usb_flash" | "arduino_ide">("usb_flash");
  const [exampleTab, setExampleTab] = useState<"synthetic" | "dht_led">("synthetic");

  // Step 6: Live Reading Verification
  const [deviceDatastreams, setDeviceDatastreams] = useState<DatastreamRow[]>([]);
  const [deviceStates, setDeviceStates] = useState<DeviceStateRow[]>([]);
  const [pollingState, setPollingState] = useState(false);

  // Step 7: Suggested Dashboard Creation
  const [dashboardName, setDashboardName] = useState("Starter Dashboard");
  const [creatingDash, setCreatingDash] = useState(false);
  const [createdDashId, setCreatedDashId] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Resume saved onboarding state cleanly (never storing secrets/passwords)
  useEffect(() => {
    try {
      if (initialProjectId || initialDeviceId || initialStep > 1) return;
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as {
        step?: number;
        projectId?: string;
        deviceId?: string;
        deviceKind?: "esp32" | "virtual_simulator";
        sensorMode?: "synthetic" | "dht11" | "dht22";
        setupMethod?: "usb_flash" | "arduino_ide";
      };
      if (saved.projectId && projects.some((p) => p.id === saved.projectId)) {
        setSelectedProjectId(saved.projectId);
        if (saved.deviceId) setSelectedDeviceId(saved.deviceId);
        if (saved.step && saved.step >= 1 && saved.step <= 7) setStep(saved.step);
      }
      if (saved.deviceKind) setDeviceKind(saved.deviceKind);
      if (saved.sensorMode) setSensorMode(saved.sensorMode);
      if (saved.setupMethod) setSetupMethod(saved.setupMethod);
    } catch {
      // Ignore storage failures
    }
  }, [initialDeviceId, initialProjectId, initialStep, projects]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          step,
          projectId: selectedProjectId,
          deviceId: selectedDeviceId,
          deviceKind,
          sensorMode,
          setupMethod,
        })
      );
    } catch {
      // Ignore storage failures
    }
    if (step > 1 || selectedDeviceId) {
      const t = window.setTimeout(() => {
        void fetch("/api/v1/profile/onboarding", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            status: step >= 7 && createdDashId ? "completed" : "in_progress",
            step,
            projectId: selectedProjectId || null,
            deviceId: selectedDeviceId || null,
          }),
        }).catch(() => {});
      }, 300);
      return () => window.clearTimeout(t);
    }
  }, [createdDashId, deviceKind, selectedDeviceId, selectedProjectId, sensorMode, setupMethod, step]);

  // Load devices for selected project
  useEffect(() => {
    if (!selectedProjectId) return;
    fetch(`/api/v1/projects/${selectedProjectId}/devices`, { cache: "no-store" })
      .then((r) => r.json())
      .then((json) => {
        if (json?.success && Array.isArray(json.data)) {
          setProjectDevices(json.data as DeviceRow[]);
        }
      })
      .catch(() => {});
  }, [selectedProjectId]);

  const activeDevice = useMemo(
    () => projectDevices.find((d) => d.id === selectedDeviceId) ?? null,
    [projectDevices, selectedDeviceId]
  );

  const refreshLiveReadings = useCallback(async () => {
    if (!selectedDeviceId) return;
    setPollingState(true);
    try {
      const res = await fetch(`/api/v1/devices/${selectedDeviceId}/state`, { cache: "no-store" });
      const json = await res.json();
      if (res.ok && json.success) {
        setDeviceDatastreams((json.data.datastreams ?? []) as DatastreamRow[]);
        setDeviceStates((json.data.states ?? []) as DeviceStateRow[]);
        setProjectDevices((prev) =>
          prev.some((d) => d.id === selectedDeviceId)
            ? prev.map((d) => (d.id === selectedDeviceId ? json.data.device : d))
            : [...prev, json.data.device]
        );
      }
    } catch {
      // Keep quiet on poll
    } finally {
      setPollingState(false);
    }
  }, [selectedDeviceId]);

  // Live Realtime watcher on Step 6
  useEffect(() => {
    if (step !== 6 || !selectedDeviceId) return;
    void refreshLiveReadings();

    const supabase = createBrowserSupabaseClient();
    if (!supabase) return;

    let cancelled = false;
    let ch: ReturnType<typeof supabase.channel> | null = null;
    void (async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (cancelled || !session?.access_token) return;
      await supabase.realtime.setAuth(session.access_token);
      if (cancelled) return;

      ch = supabase
        .channel(`flux-onboard-${selectedDeviceId}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "device_state",
            filter: `device_id=eq.${selectedDeviceId}`,
          },
          () => void refreshLiveReadings()
        )
        .subscribe();
    })();

    const pollTimer = setInterval(() => void refreshLiveReadings(), 6000);
    return () => {
      cancelled = true;
      clearInterval(pollTimer);
      if (ch) void supabase.removeChannel(ch);
    };
  }, [refreshLiveReadings, selectedDeviceId, step]);

  async function handleCreateProject(e: React.FormEvent) {
    e.preventDefault();
    setCreatingProj(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newProjName, description: newProjDesc }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.error?.message || "Could not create project.");
        return;
      }
      const created = json.data as ProjectRow;
      setProjects((prev) => [created, ...prev]);
      setSelectedProjectId(created.id);
      setNewProjName("");
      setNewProjDesc("");
      setStep(2);
    } catch {
      setError("Network error while creating project.");
    } finally {
      setCreatingProj(false);
    }
  }

  async function handleRegisterAndBootstrap(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedProjectId) return;
    setRegisteringDev(true);
    setError(null);
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/v1/projects/${selectedProjectId}/devices`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: deviceName,
          hardwareType: deviceKind,
          firmwareVersion: "0.8.0",
          telemetryIntervalSeconds: 30,
          heartbeatTimeoutSeconds: 180,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.error?.message || "Could not register device.");
        return;
      }

      const createdDev = json.data.device as DeviceRow;
      const prov = json.data.provisioning as ProvisioningBundle;
      setProjectDevices((prev) => [createdDev, ...prev]);
      setSelectedDeviceId(createdDev.id);
      setBundle(prov);
      if (prov.generatedPassword) {
        setVerifyPassword(prov.generatedPassword);
      }

      await fetch(`/api/v1/projects/${selectedProjectId}/onboarding/bootstrap`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "datastreams",
          deviceId: createdDev.id,
          sensorMode: deviceKind === "virtual_simulator" ? "synthetic" : sensorMode,
        }),
      });
      setBootstrapDone(true);
      setStatusMsg(
        "Device registered and recommended channels created. Configure its MQTT credentials in EMQX, then verify connection."
      );
    } catch {
      setError("Network error while registering device.");
    } finally {
      setRegisteringDev(false);
    }
  }

  async function handleVerifyBroker() {
    if (!selectedProjectId || !selectedDeviceId || !verifyPassword.trim()) return;
    setVerifying(true);
    setError(null);
    setStatusMsg(null);
    try {
      const res = await fetch(
        `/api/v1/projects/${selectedProjectId}/devices/${selectedDeviceId}/verify`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mqttPassword: verifyPassword.trim() }),
        }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.error?.message || "Broker verification failed. Check EMQX user & ACLs.");
        return;
      }
      setProjectDevices((prev) =>
        prev.map((d) => (d.id === selectedDeviceId ? (json.data.device as DeviceRow) : d))
      );
      setStatusMsg("Broker authentication & topic ACLs verified. Device is Provisioned.");
    } catch {
      setError("Network error during broker verification.");
    } finally {
      setVerifying(false);
    }
  }

  async function handleTriggerSimulatedBurst() {
    if (!selectedProjectId || !selectedDeviceId || !verifyPassword.trim()) {
      setError("Enter the virtual device MQTT password to publish a simulated reading.");
      return;
    }
    setError(null);
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/v1/projects/${selectedProjectId}/simulator`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deviceId: selectedDeviceId,
          mqttPassword: verifyPassword.trim(),
          values: { temperature: 25.6, rssi_dbm: -40 },
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.error?.message || "Simulated burst failed.");
        return;
      }
      setStatusMsg("Simulated telemetry published over MQTTS TLS. Continue to Live Reading verification.");
      setStep(6);
    } catch {
      setError("Network error triggering virtual simulator.");
    }
  }

  async function handleCreateSuggestedDashboard() {
    if (!selectedProjectId || !selectedDeviceId) return;
    setCreatingDash(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/projects/${selectedProjectId}/onboarding/bootstrap`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "dashboard",
          deviceId: selectedDeviceId,
          dashboardName,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.error?.message || "Could not create starter dashboard.");
        return;
      }
      const dashId = json.data.dashboard.id as string;
      setCreatedDashId(dashId);
      setStatusMsg("Starter dashboard created with live widgets.");
      try {
        await fetch("/api/v1/profile/onboarding", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            status: "completed",
            tourCompleted: true,
            step: 7,
            projectId: selectedProjectId,
            deviceId: selectedDeviceId || null,
          }),
        });
      } catch {
        // Ignore non-blocking sync
      }
      router.push(`/app/projects/${selectedProjectId}/dashboards/${dashId}`);
    } catch {
      setError("Network error while creating dashboard.");
    } finally {
      setCreatingDash(false);
    }
  }

  const topics = useMemo(
    () => (activeDevice ? buildDeviceTopics(activeDevice.id) : null),
    [activeDevice]
  );

  const secretsTemplate = `#pragma once
// Copy into secrets.h beside your .ino sketch (NEVER commit real credentials)
#define WIFI_SSID "YOUR_24GHZ_WIFI_SSID"
#define WIFI_PASSWORD "YOUR_WIFI_PASSWORD"
#define FLUX_MQTT_HOST "${brokerHost}"
#define FLUX_MQTT_PORT ${brokerPort}
#define FLUX_DEVICE_ID "${activeDevice?.id ?? "00000000-0000-0000-0000-000000000000"}"
#define FLUX_MQTT_USERNAME "${activeDevice?.mqtt_username ?? "flux_dev_xxxxxxxxxx"}"
#define FLUX_MQTT_PASSWORD "PASTE_YOUR_ONE_TIME_MQTT_PASSWORD"

static const char FLUX_ROOT_CA_PEM[] PROGMEM = R"EOF(
-----BEGIN CERTIFICATE-----
PASTE_EMQX_SERVERLESS_ROOT_CA_CERTIFICATE_HERE
-----END CERTIFICATE-----
)EOF";`;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Badge variant="brand">Step {step} of 7</Badge>
            <span className="font-mono text-xs text-muted">
              {Math.round((step / 7) * 100)}% Complete
            </span>
          </div>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight sm:text-3xl">
            Guided Device Setup
          </h1>
          <p className="mt-1 text-sm text-secondary">
            Connect hardware, verify TLS broker credentials, and launch a live dashboard.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={async () => {
              try {
                await fetch("/api/v1/profile/onboarding", {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    status: "skipped",
                    step,
                    projectId: selectedProjectId || null,
                    deviceId: selectedDeviceId || null,
                  }),
                });
              } catch {
                // Non-blocking
              }
              router.push(selectedProjectId ? `/app/projects/${selectedProjectId}` : "/app");
            }}
            className="text-xs text-secondary underline underline-offset-2 hover:text-foreground"
          >
            Skip to workspace
          </button>
          <button
            type="button"
            onClick={() => {
              window.localStorage.removeItem(STORAGE_KEY);
              void fetch("/api/v1/profile/onboarding", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ reset: true }),
              }).catch(() => {});
              setStep(1);
              setBundle(null);
              setError(null);
              setStatusMsg(null);
            }}
            className="text-xs text-secondary underline underline-offset-2 hover:text-foreground"
          >
            Reset progress
          </button>
          <Link
            href={STEP_DOCS_HREFS[step - 1] ?? "/docs/getting-started/introduction-to-flux"}
            className="text-xs font-medium text-accent-text underline underline-offset-2 hover:text-brand"
          >
            Step {step} Guide &rarr;
          </Link>
        </div>
      </div>

      <div className="h-1.5 w-full overflow-hidden rounded-full bg-elevated">
        <div
          className="h-full bg-brand transition-[width] duration-200"
          style={{ width: `${Math.round((step / 7) * 100)}%` }}
        />
      </div>

      {/* Stepper */}
      <nav aria-label="Setup steps" className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        {STEP_LABELS.map((label, idx) => {
          const num = idx + 1;
          const active = step === num;
          const completed = step > num;
          return (
            <button
              key={label}
              type="button"
              onClick={() => setStep(num)}
              className={cn(
                "flex items-center gap-2 rounded-md border px-2.5 py-2 text-left text-xs transition-colors",
                active
                  ? "border-brand bg-brand/10 font-semibold text-foreground"
                  : completed
                    ? "border-success/40 bg-success/5 text-foreground"
                    : "border-border bg-surface text-secondary hover:bg-elevated/60"
              )}
            >
              <span className="font-mono text-[11px]">{String(num).padStart(2, "0")}</span>
              <span className="truncate">{label}</span>
            </button>
          );
        })}
      </nav>

      {error && (
        <div
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs text-destructive"
        >
          {error}
        </div>
      )}
      {statusMsg && (
        <div
          role="status"
          className="rounded-md border border-success/40 bg-success/10 px-4 py-3 text-xs text-success"
        >
          {statusMsg}
        </div>
      )}

      {/* STEP 1: Project */}
      {step === 1 && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Select an Existing Project</CardTitle>
              <CardDescription>
                Choose an active project container for your new device.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {projects.filter((p) => p.status === "active").length === 0 ? (
                <p className="text-xs text-secondary">
                  No active projects yet. Create your first project alongside this panel.
                </p>
              ) : (
                <div className="space-y-2">
                  {projects
                    .filter((p) => p.status === "active")
                    .map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setSelectedProjectId(p.id);
                          setStep(2);
                        }}
                        className={cn(
                          "flex w-full items-center justify-between rounded-md border px-3 py-2.5 text-left text-sm transition-colors",
                          selectedProjectId === p.id
                            ? "border-brand bg-brand/10"
                            : "border-border bg-background hover:bg-elevated"
                        )}
                      >
                        <span className="flex items-center gap-2 font-medium text-foreground">
                          <FolderKanban className="h-4 w-4 text-brand" aria-hidden="true" />
                          {p.name}
                        </span>
                        <ArrowRight className="h-4 w-4 text-muted" aria-hidden="true" />
                      </button>
                    ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Or Create a New Project</CardTitle>
              <CardDescription>Projects isolate devices, channels, and dashboards.</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreateProject} className="space-y-3">
                <div>
                  <label htmlFor="wiz-proj-name" className="mb-1 block text-xs font-medium text-secondary">
                    Project Name
                  </label>
                  <Input
                    id="wiz-proj-name"
                    required
                    minLength={2}
                    maxLength={80}
                    value={newProjName}
                    onChange={(e) => setNewProjName(e.target.value)}
                    placeholder="Greenhouse Monitor"
                  />
                </div>
                <div>
                  <label htmlFor="wiz-proj-desc" className="mb-1 block text-xs font-medium text-secondary">
                    Description (optional)
                  </label>
                  <Input
                    id="wiz-proj-desc"
                    maxLength={240}
                    value={newProjDesc}
                    onChange={(e) => setNewProjDesc(e.target.value)}
                    placeholder="Temperature, humidity, and LED test node"
                  />
                </div>
                <Button type="submit" disabled={creatingProj}>
                  {creatingProj ? "Creating..." : "Create Project & Continue"}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {/* STEP 2: Choose Physical or Virtual Hardware */}
      {step === 2 && (
        <Card>
          <CardHeader>
            <CardTitle>Choose Physical Hardware or Virtual Simulator</CardTitle>
            <CardDescription>
              Physical and simulated devices stay strictly isolated across telemetry and dashboards.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => {
                  setDeviceKind("esp32");
                  setDeviceName("ESP32 Lab Node");
                }}
                className={cn(
                  "rounded-lg border p-4 text-left transition-colors",
                  deviceKind === "esp32"
                    ? "border-brand bg-brand/10"
                    : "border-border bg-background hover:bg-elevated/50"
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 font-semibold text-foreground">
                    <Cpu className="h-4 w-4 text-brand" aria-hidden="true" />
                    Physical ESP32-WROOM
                  </span>
                  <Badge variant="success">Physical Hardware</Badge>
                </div>
                <p className="mt-2 text-xs text-secondary">
                  Flash directly over USB in Chrome/Edge or upload via Arduino IDE with FluxClient.
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  setDeviceKind("virtual_simulator");
                  setDeviceName("Virtual Test Node");
                }}
                className={cn(
                  "rounded-lg border p-4 text-left transition-colors",
                  deviceKind === "virtual_simulator"
                    ? "border-brand bg-brand/10"
                    : "border-border bg-background hover:bg-elevated/50"
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 font-semibold text-foreground">
                    <Terminal className="h-4 w-4 text-brand" aria-hidden="true" />
                    Virtual Device Simulator
                  </span>
                  <Badge variant="warning">Simulated Data</Badge>
                </div>
                <p className="mt-2 text-xs text-secondary">
                  Test real MQTTS telemetry, alerts, and command ACKs without physical hardware.
                </p>
              </button>
            </div>

            {deviceKind === "esp32" && (
              <div className="space-y-2 rounded-md border border-border bg-surface p-4">
                <p className="text-xs font-medium text-foreground">
                  Choose Sensor Configuration
                </p>
                <div className="flex flex-wrap gap-2">
                  {[
                    { id: "synthetic", label: "Bare ESP32-WROOM (Synthetic + RSSI)" },
                    { id: "dht11", label: "DHT11 (GPIO 4) + LED (GPIO 2)" },
                    { id: "dht22", label: "DHT22 (GPIO 4) + LED (GPIO 2)" },
                  ].map((opt) => (
                    <Button
                      key={opt.id}
                      type="button"
                      size="sm"
                      variant={sensorMode === opt.id ? "primary" : "secondary"}
                      onClick={() =>
                        setSensorMode(opt.id as "synthetic" | "dht11" | "dht22")
                      }
                    >
                      {opt.label}
                    </Button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button type="button" variant="secondary" onClick={() => setStep(1)}>
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back
              </Button>
              <Button type="button" onClick={() => setStep(3)}>
                Continue to Registration
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* STEP 3: Register & Provision Device */}
      {step === 3 && (
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle>Register &amp; Provision Your Device</CardTitle>
              <CardDescription>
                Generates a unique device ID, MQTT username, one-time password, and recommended
                datastream channels.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {projectDevices.length > 0 && (
                <div>
                  <label htmlFor="wiz-existing-dev" className="mb-1 block text-xs font-medium text-secondary">
                    Resume with an existing device in this project (optional)
                  </label>
                  <select
                    id="wiz-existing-dev"
                    value={selectedDeviceId}
                    onChange={(e) => setSelectedDeviceId(e.target.value)}
                    className="h-9 w-full rounded-md border border-border bg-surface px-3 text-sm text-foreground"
                  >
                    <option value="">-- Select existing or register a new one below --</option>
                    {projectDevices.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} ({d.provisioning_status})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <form onSubmit={handleRegisterAndBootstrap} className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <div className="flex-1">
                  <label htmlFor="wiz-dev-name" className="mb-1 block text-xs font-medium text-secondary">
                    New Device Name
                  </label>
                  <Input
                    id="wiz-dev-name"
                    required
                    minLength={2}
                    maxLength={80}
                    value={deviceName}
                    onChange={(e) => setDeviceName(e.target.value)}
                  />
                </div>
                <Button type="submit" disabled={registeringDev || !selectedProjectId}>
                  {registeringDev ? "Registering..." : "Register Device & Channels"}
                </Button>
              </form>

              {activeDevice && (
                <div className="space-y-3 rounded-md border border-border bg-elevated/30 p-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-foreground">
                      {activeDevice.name}
                    </span>
                    <Badge
                      variant={
                        activeDevice.provisioning_status === "provisioned"
                          ? "success"
                          : "brand"
                      }
                    >
                      {activeDevice.provisioning_status}
                    </Badge>
                  </div>

                  <div className="grid gap-2 sm:grid-cols-2 font-mono">
                    <div className="rounded border border-border bg-background p-2.5">
                      <span className="text-[10px] uppercase text-muted">Device UUID</span>
                      <div className="mt-1 flex items-center justify-between gap-2">
                        <span className="truncate">{activeDevice.id}</span>
                        <CopyInline value={activeDevice.id} label="Device UUID" />
                      </div>
                    </div>
                    <div className="rounded border border-border bg-background p-2.5">
                      <span className="text-[10px] uppercase text-muted">MQTT Username</span>
                      <div className="mt-1 flex items-center justify-between gap-2">
                        <span className="truncate">{activeDevice.mqtt_username}</span>
                        <CopyInline value={activeDevice.mqtt_username} label="MQTT username" />
                      </div>
                    </div>
                    {bundle?.generatedPassword && (
                      <div className="sm:col-span-2 rounded border border-brand/50 bg-brand/10 p-2.5">
                        <span className="text-[10px] uppercase text-accent-text">
                          One-Time MQTT Password (Displayed Once)
                        </span>
                        <div className="mt-1 flex items-center justify-between gap-2">
                          <span className="break-all">{bundle.generatedPassword}</span>
                          <CopyInline value={bundle.generatedPassword} label="MQTT password" />
                        </div>
                      </div>
                    )}
                  </div>

                  {topics && (
                    <div className="rounded border border-border bg-background p-3 space-y-1 text-secondary">
                      <p className="font-semibold text-foreground">
                        Beta Provisioning Note (EMQX Cloud Serverless)
                      </p>
                      <p>
                        Add <code className="font-mono text-foreground">{activeDevice.mqtt_username}</code>{" "}
                        and its password under <strong>Authentication</strong> in EMQX Cloud
                        Console, plus 5 allow ACL rules scoped to{" "}
                        <code className="font-mono text-foreground">
                          flux/v1/devices/{activeDevice.id}/...
                        </code>
                        , then verify below. Broker admin keys remain outside the browser.
                      </p>
                    </div>
                  )}

                  {activeDevice.provisioning_status === "pending" && (
                    <div className="flex flex-col gap-2 pt-1 sm:flex-row">
                      <Input
                        type="password"
                        value={verifyPassword}
                        onChange={(e) => setVerifyPassword(e.target.value)}
                        placeholder="Paste device MQTT password to test & activate"
                        autoComplete="off"
                      />
                      <Button
                        type="button"
                        disabled={verifying || !verifyPassword.trim()}
                        onClick={() => void handleVerifyBroker()}
                        className="shrink-0"
                      >
                        <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                        {verifying ? "Verifying..." : "Verify Broker Connection"}
                      </Button>
                    </div>
                  )}
                </div>
              )}

              {bootstrapDone && (
                <p className="text-xs text-success">
                  Recommended channels configured (`temperature`, {sensorMode !== "synthetic" ? "`humidity`, " : ""}`rssi_dbm`, `led`).
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <Button type="button" variant="secondary" onClick={() => setStep(2)}>
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  Back
                </Button>
                <Button type="button" disabled={!selectedDeviceId} onClick={() => setStep(4)}>
                  Continue to Firmware Setup
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* STEP 4: Choose Browser USB Flashing or Arduino IDE (or Simulator) */}
      {step === 4 && (
        <div className="space-y-5">
          {deviceKind === "virtual_simulator" ? (
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle>Run Virtual Device Simulator</CardTitle>
                  <Badge variant="warning">Simulated Data</Badge>
                </div>
                <CardDescription>
                  No firmware flashing is required for a Virtual Simulator device.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 text-xs text-secondary">
                <pre className="overflow-x-auto rounded-md border border-border bg-elevated p-3 font-mono text-foreground">
{`node tools/device-simulator/flux-simulator.mjs \\
  --device-id ${activeDevice?.id ?? "<DEVICE_UUID>"} \\
  --username ${activeDevice?.mqtt_username ?? "<FLUX_DEV_USERNAME>"} \\
  --interval 15`}
                </pre>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" onClick={() => void handleTriggerSimulatedBurst()}>
                    Send Instant Simulated Burst Over MQTTS
                  </Button>
                  <Button type="button" variant="secondary" onClick={() => setStep(5)}>
                    Continue to Connection Test
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setSetupMethod("usb_flash")}
                  className={cn(
                    "rounded-lg border p-4 text-left transition-colors",
                    setupMethod === "usb_flash"
                      ? "border-brand bg-brand/10"
                      : "border-border bg-surface hover:bg-elevated/60"
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2 font-semibold text-sm text-foreground">
                      <Usb className="h-4 w-4 text-brand" aria-hidden="true" />
                      Browser USB Flashing
                    </span>
                    <Badge variant="success">Fastest · ESP32-WROOM</Badge>
                  </div>
                  <p className="mt-1 text-xs text-secondary">
                    Flash verified credential-free firmware over Chrome/Edge USB Serial.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setSetupMethod("arduino_ide")}
                  className={cn(
                    "rounded-lg border p-4 text-left transition-colors",
                    setupMethod === "arduino_ide"
                      ? "border-brand bg-brand/10"
                      : "border-border bg-surface hover:bg-elevated/60"
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2 font-semibold text-sm text-foreground">
                      <Download className="h-4 w-4 text-brand" aria-hidden="true" />
                      Arduino IDE + FluxClient 0.1.0
                    </span>
                    <Badge variant="default">All Browsers &amp; Custom Sketches</Badge>
                  </div>
                  <p className="mt-1 text-xs text-secondary">
                    Install FluxClient via .ZIP, copy secrets.h template, and upload from Arduino IDE.
                  </p>
                </button>
              </div>

              {setupMethod === "usb_flash" ? (
                <WebFlashPanel
                  mode="flash_only"
                  deviceId={activeDevice?.id}
                  brokerHost={brokerHost}
                  brokerPort={brokerPort}
                  mqttUsername={activeDevice?.mqtt_username}
                  initialMqttPassword={verifyPassword}
                  sensorMode={sensorMode}
                  onFallbackToArduinoIde={() => setSetupMethod("arduino_ide")}
                />
              ) : (
                <Card>
                  <CardHeader>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <CardTitle className="text-base">Arduino IDE + FluxClient 0.1.0 Guide</CardTitle>
                      <Badge variant="warning">Library Manager: Pending Indexing</Badge>
                    </div>
                    <CardDescription className="text-xs">
                      Download the verified release archive below and install via Add .ZIP Library.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4 text-xs text-secondary">
                    <div className="flex flex-wrap gap-2">
                      <a
                        href="https://github.com/hashiiym/FluxClient/archive/refs/tags/0.1.0.zip"
                        target="_blank"
                        rel="noopener noreferrer"
                        className={buttonVariants({ variant: "primary", size: "sm" })}
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        Download FluxClient 0.1.0 (.zip)
                      </a>
                      <a
                        href="https://github.com/hashiiym/FluxClient/releases/tag/0.1.0"
                        target="_blank"
                        rel="noopener noreferrer"
                        className={buttonVariants({ variant: "secondary", size: "sm" })}
                      >
                        GitHub Release
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    </div>

                    <ol className="list-decimal space-y-1 pl-4">
                      <li>
                        Install <code className="font-mono text-foreground">PubSubClient</code> (2.8+) and{" "}
                        <code className="font-mono text-foreground">ArduinoJson</code> (7.x) in Arduino
                        Library Manager (plus <code className="font-mono text-foreground">DHT sensor library</code>{" "}
                        for DHT11/DHT22).
                      </li>
                      <li>
                        Choose <strong>Sketch &rarr; Include Library &rarr; Add .ZIP Library...</strong> and
                        select <code className="font-mono text-foreground">FluxClient-0.1.0.zip</code>.
                      </li>
                      <li>
                        Open{" "}
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-auto px-1 py-0 text-xs underline"
                          onClick={() => setExampleTab("synthetic")}
                        >
                          FluxSyntheticQuickstart
                        </Button>{" "}
                        or{" "}
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-auto px-1 py-0 text-xs underline"
                          onClick={() => setExampleTab("dht_led")}
                        >
                          FluxDhtLedNode
                        </Button>{" "}
                        and copy the sanitized <code className="font-mono text-foreground">secrets.h</code>{" "}
                        template below:
                      </li>
                    </ol>

                    {exampleTab === "dht_led" && (
                      <div className="rounded-md border border-border bg-elevated/40 p-3 space-y-1.5">
                        <p className="font-semibold text-foreground">Safe Wiring Diagram (3.3V Logic Only)</p>
                        <p className="font-mono text-[11px]">
                          DHT11/22: VCC &rarr; 3.3V | DATA &rarr; GPIO 4 (10k pull-up if bare sensor) | GND &rarr; GND
                        </p>
                        <p className="font-mono text-[11px]">
                          Low-Voltage LED: GPIO 2 &rarr; 220&Omega; resistor &rarr; LED (+) | LED (-) &rarr; GND
                        </p>
                      </div>
                    )}

                    <div className="rounded-md border border-border bg-elevated">
                      <div className="flex items-center justify-between border-b border-border px-3 py-1.5">
                        <span className="font-mono text-[11px] text-foreground">
                          secrets.h (template — no real credentials included)
                        </span>
                        <CopyInline value={secretsTemplate} label="secrets.h template" />
                      </div>
                      <pre className="overflow-x-auto p-3 font-mono text-[11px] text-foreground">
                        {secretsTemplate}
                      </pre>
                    </div>
                  </CardContent>
                </Card>
              )}
            </>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button type="button" variant="secondary" onClick={() => setStep(3)}>
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back
            </Button>
            <Button type="button" onClick={() => setStep(5)}>
              Continue to Device Configuration
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}

      {/* STEP 5: Configure Device & Establish Connection */}
      {step === 5 && (
        <div className="space-y-5">
          {deviceKind === "esp32" && setupMethod === "usb_flash" ? (
            <WebFlashPanel
              mode="configure_only"
              deviceId={activeDevice?.id}
              brokerHost={brokerHost}
              brokerPort={brokerPort}
              mqttUsername={activeDevice?.mqtt_username}
              initialMqttPassword={verifyPassword}
              sensorMode={sensorMode}
              onFallbackToArduinoIde={() => {
                setSetupMethod("arduino_ide");
                setStep(4);
              }}
              onProvisionConnected={() => setStep(6)}
            />
          ) : (
            <Card>
              <CardHeader>
                <CardTitle>Verify Serial &amp; Network Connection</CardTitle>
                <CardDescription>
                  Confirm your device connects over TLS port {brokerPort} and syncs UTC time.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-xs text-secondary">
                <p>
                  Open Arduino IDE Serial Monitor at <strong>115200</strong> baud (or verify your
                  simulator output) and look for:
                </p>
                <pre className="overflow-x-auto rounded-md border border-border bg-elevated p-3 font-mono text-foreground">
{`[FLUX] Wi-Fi connected
[FLUX] UTC synced
[FLUX] MQTTS connected`}
                </pre>
              </CardContent>
            </Card>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button type="button" variant="secondary" onClick={() => setStep(4)}>
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back
            </Button>
            <Button type="button" onClick={() => setStep(6)}>
              Verify First Telemetry Reading
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}

      {/* STEP 6: Verify First Live Telemetry Reading */}
      {step === 6 && (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle>Verify First Live Telemetry Reading</CardTitle>
                <CardDescription>
                  Listening live for incoming readings from {activeDevice?.name ?? "your device"}.
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                {activeDevice && (
                  <Badge
                    variant={
                      activeDevice.hardware_type === "virtual_simulator" ? "warning" : "success"
                    }
                  >
                    {activeDevice.hardware_type === "virtual_simulator"
                      ? "Simulated Data"
                      : "Physical Hardware"}
                  </Badge>
                )}
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={pollingState}
                  onClick={() => void refreshLiveReadings()}
                >
                  <RefreshCw
                    className={cn("mr-1.5 h-3.5 w-3.5", pollingState && "animate-spin")}
                    aria-hidden="true"
                  />
                  Check Now
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {activeDevice && (
              <div className="flex items-center gap-2 text-xs text-secondary">
                <Radio className="h-4 w-4 text-brand" aria-hidden="true" />
                <span>
                  Status:{" "}
                  <strong className="text-foreground">
                    {computeDeviceConnectivity(activeDevice).label}
                  </strong>
                  {activeDevice.last_seen_at
                    ? ` · Last seen ${new Date(activeDevice.last_seen_at).toLocaleString()}`
                    : " · Waiting for first packet"}
                </span>
              </div>
            )}

            {deviceStates.length === 0 ? (
              <div className="rounded-md border border-dashed border-border p-6 text-center text-xs text-secondary space-y-2">
                <p className="font-medium text-foreground">No live readings received yet</p>
                <p>
                  Ensure your device shows <strong>Provisioned</strong> in Step 3, uses 2.4 GHz
                  Wi-Fi, and publishes every &ge; 10s with synced UTC time.
                </p>
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-3">
                {deviceStates.map((st) => {
                  const ds = deviceDatastreams.find((d) => d.id === st.datastream_id);
                  return (
                    <div
                      key={st.datastream_id}
                      className="rounded-md border border-success/40 bg-success/5 p-3.5"
                    >
                      <p className="font-mono text-[10px] uppercase text-muted">
                        {ds?.channel_key ?? "channel"}
                      </p>
                      <p className="mt-1 font-mono text-2xl font-bold text-foreground">
                        {String(st.value)}
                        {ds?.unit ? (
                          <span className="ml-1 text-xs font-normal text-secondary">{ds.unit}</span>
                        ) : null}
                      </p>
                      <p className="mt-1 font-mono text-[10px] text-secondary">
                        {new Date(st.recorded_at).toLocaleTimeString()}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setStep(5)}>
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back
              </Button>
              <Button type="button" onClick={() => setStep(7)}>
                Create Starter Dashboard
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* STEP 7: Create Dashboard with Suggested Widgets */}
      {step === 7 && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <LayoutGrid className="h-4 w-4 text-brand" aria-hidden="true" />
              <CardTitle>Create Dashboard with Suggested Widgets</CardTitle>
            </div>
            <CardDescription>
              Automatically binds Live Readings, Sensor History charts, Device Status, and LED
              Device Controls to {activeDevice?.name ?? "your device"}.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-2 text-xs sm:grid-cols-4">
              {["Device Status", "Temperature Card & Chart", "Wi-Fi Signal Card", "Onboard LED Switch"].map(
                (w) => (
                  <div
                    key={w}
                    className="flex items-center gap-1.5 rounded border border-border bg-elevated/40 px-3 py-2 text-foreground"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-success shrink-0" aria-hidden="true" />
                    <span>{w}</span>
                  </div>
                )
              )}
            </div>

            <div className="max-w-sm">
              <label htmlFor="wiz-dash-name" className="mb-1 block text-xs font-medium text-secondary">
                Dashboard Name
              </label>
              <Input
                id="wiz-dash-name"
                value={dashboardName}
                onChange={(e) => setDashboardName(e.target.value)}
                required
                minLength={2}
                maxLength={80}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <Button type="button" variant="secondary" onClick={() => setStep(6)}>
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back
              </Button>

              <div className="flex flex-wrap gap-2">
                {selectedProjectId && selectedDeviceId && (
                  <Link
                    href={`/app/projects/${selectedProjectId}/devices/${selectedDeviceId}`}
                    className={buttonVariants({ variant: "secondary", size: "md" })}
                  >
                    Open Device View
                  </Link>
                )}
                <Button
                  type="button"
                  disabled={creatingDash || !selectedProjectId || !selectedDeviceId}
                  onClick={() => void handleCreateSuggestedDashboard()}
                >
                  {creatingDash ? "Creating Dashboard..." : "Create Starter Dashboard"}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </div>

            {createdDashId && selectedProjectId && (
              <Link
                href={`/app/projects/${selectedProjectId}/dashboards/${createdDashId}`}
                className="inline-block text-xs text-brand underline"
              >
                Open newly created dashboard
              </Link>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
