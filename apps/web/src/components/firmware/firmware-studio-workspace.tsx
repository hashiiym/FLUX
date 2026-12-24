"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Code2,
  Download,
  ExternalLink,
  FilePlus2,
  FolderOpen,
  Play,
  Plug,
  RefreshCw,
  Save,
  Square,
  Terminal,
  Trash2,
  Upload,
  Usb,
  Wrench,
} from "lucide-react";
import { buildSecretsHeaderTemplate, getBuiltinSketchExamples } from "@/lib/firmware-studio";
import { WebFlashPanel } from "@/components/onboarding/webflash-panel";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { DeviceRow, FirmwareSketchRow, SketchFileEntry } from "@/types/database";

interface FirmwareStudioWorkspaceProps {
  projectId: string;
  devices: DeviceRow[];
  initialSketches: FirmwareSketchRow[];
  initialDeviceId: string;
  initialExample: string;
  brokerHost: string;
  brokerPort: number;
}

interface CompanionStatus {
  cliFound: boolean;
  cliVersion: string | null;
  esp32CoreInstalled: boolean;
  libraries: Record<string, boolean>;
  error?: string;
}

interface SerialPortEntry {
  address: string;
  label: string;
  boards: string[];
}

const COMPANION_DEFAULT_URL = "http://127.0.0.1:41935";
const COMPANION_TOKEN_STORAGE = "flux-companion-token";

function highlightCppLine(line: string): React.ReactNode {
  if (!line) return " ";
  const trimmed = line.trimStart();
  if (trimmed.startsWith("//") || trimmed.startsWith("/*") || trimmed.startsWith("*")) {
    return <span className="text-muted">{line}</span>;
  }
  if (trimmed.startsWith("#")) {
    return <span className="text-accent-text">{line}</span>;
  }
  const tokens = line.split(/("(?:[^"\\]|\\.)*"|\b(?:void|bool|int|long|float|double|uint8_t|const|static|return|if|else|for|while|struct|true|false|String|JsonDocument|JsonObject|FluxClient|FluxConfig)\b)/g);
  return tokens.map((tok, i) => {
    if (!tok) return null;
    if (tok.startsWith('"') && tok.endsWith('"')) {
      return (
        <span key={i} className="text-success">
          {tok}
        </span>
      );
    }
    if (
      /^(void|bool|int|long|float|double|uint8_t|const|static|return|if|else|for|while|struct|true|false|String|JsonDocument|JsonObject|FluxClient|FluxConfig)$/.test(
        tok
      )
    ) {
      return (
        <span key={i} className="font-semibold text-brand">
          {tok}
        </span>
      );
    }
    return <React.Fragment key={i}>{tok}</React.Fragment>;
  });
}

export function FirmwareStudioWorkspace({
  projectId,
  devices,
  initialSketches,
  initialDeviceId,
  initialExample,
  brokerHost,
  brokerPort,
}: FirmwareStudioWorkspaceProps) {
  const [studioTab, setStudioTab] = useState<"ide" | "webflash" | "arduino_ide">("ide");
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>(initialDeviceId);
  const selectedDevice = useMemo(
    () => devices.find((d) => d.id === selectedDeviceId) ?? null,
    [devices, selectedDeviceId]
  );

  const examples = useMemo(
    () =>
      getBuiltinSketchExamples({
        brokerHost,
        brokerPort,
        deviceId: selectedDevice?.id,
        mqttUsername: selectedDevice?.mqtt_username,
      }),
    [brokerHost, brokerPort, selectedDevice?.id, selectedDevice?.mqtt_username]
  );

  const defaultEx = examples.find((e) => e.id === initialExample) ?? examples[0]!;
  const [sketches, setSketches] = useState<FirmwareSketchRow[]>(initialSketches);
  const [activeSketchId, setActiveSketchId] = useState<string>("");
  const [sketchName, setSketchName] = useState<string>(defaultEx.label);
  const [files, setFiles] = useState<SketchFileEntry[]>(defaultEx.files);
  const [activeFileIdx, setActiveFileIdx] = useState<number>(0);
  const [newTabName, setNewTabName] = useState<string>("");
  const [showSyntaxPreview, setShowSyntaxPreview] = useState<boolean>(false);
  const [savingSketch, setSavingSketch] = useState(false);

  // Local Companion State
  const [companionUrl, setCompanionUrl] = useState(COMPANION_DEFAULT_URL);
  const [companionToken, setCompanionToken] = useState("");
  const [companionConnected, setCompanionConnected] = useState(false);
  const [companionStatus, setCompanionStatus] = useState<CompanionStatus | null>(null);
  const [ports, setPorts] = useState<SerialPortEntry[]>([]);
  const [selectedPort, setSelectedPort] = useState<string>("");
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);

  // Build / Upload Job State
  const [jobId, setJobId] = useState<string | null>(null);
  const [jobStatus, setJobStatus] = useState<"idle" | "running" | "succeeded" | "failed" | "cancelled">("idle");
  const [jobProgress, setJobProgress] = useState(0);
  const [compilerLogs, setCompilerLogs] = useState<string[]>([]);
  const [studioMsg, setStudioMsg] = useState<string | null>(null);
  const [studioError, setStudioError] = useState<string | null>(null);

  // Serial Monitor State
  const [baudRate, setBaudRate] = useState<number>(115200);
  const [serialRunning, setSerialRunning] = useState(false);
  const [serialLines, setSerialLines] = useState<string[]>([]);
  const [serialTx, setSerialTx] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeFile = files[activeFileIdx] ?? files[0]!;
  const lineCount = Math.max(1, (activeFile?.content ?? "").split("\n").length);

  useEffect(() => {
    try {
      const saved = window.sessionStorage.getItem(COMPANION_TOKEN_STORAGE);
      if (saved) setCompanionToken(saved);
    } catch {
      // Ignore storage error
    }
  }, []);

  async function companionFetch(path: string, init?: RequestInit) {
    return fetch(`${companionUrl.replace(/\/+$/, "")}${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        "X-Flux-Companion-Token": companionToken.trim(),
        ...(init?.headers || {}),
      },
    });
  }

  async function connectCompanion() {
    setStudioError(null);
    setStudioMsg(null);
    if (!companionToken.trim()) {
      setStudioError("Paste the pairing token printed by `node tools/flux-companion/server.mjs`.");
      return;
    }
    try {
      window.sessionStorage.setItem(COMPANION_TOKEN_STORAGE, companionToken.trim());
    } catch {
      // Ignore
    }
    try {
      const [statusRes, portsRes] = await Promise.all([
        companionFetch("/api/status"),
        companionFetch("/api/ports"),
      ]);
      const statusJson = await statusRes.json();
      const portsJson = await portsRes.json();
      if (!statusRes.ok || !statusJson.success) {
        setCompanionConnected(false);
        setStudioError(statusJson.error || "Pairing rejected. Verify companion token.");
        return;
      }
      setCompanionConnected(true);
      setCompanionStatus(statusJson.data as CompanionStatus);
      const list = (portsJson.data ?? []) as SerialPortEntry[];
      setPorts(list);
      if (list[0] && !selectedPort) setSelectedPort(list[0].address);
      setStudioMsg("Paired cleanly with local FLUX Companion.");
    } catch {
      setCompanionConnected(false);
      setStudioError(
        "Could not reach local FLUX Companion at http://127.0.0.1:41935. Start it in your terminal or use Browser USB Flashing."
      );
    }
  }

  async function refreshPorts() {
    try {
      const res = await companionFetch("/api/ports");
      const json = await res.json();
      if (res.ok && json.success) {
        const list = (json.data ?? []) as SerialPortEntry[];
        setPorts(list);
        if (list[0] && !list.some((p) => p.address === selectedPort)) {
          setSelectedPort(list[0].address);
        }
      }
    } catch {
      setStudioError("Failed to refresh COM ports from local companion.");
    }
  }

  useEffect(() => {
    if (!jobId || jobStatus !== "running") return;
    const timer = window.setInterval(async () => {
      try {
        const res = await fetch(
          `${companionUrl.replace(/\/+$/, "")}/api/jobs/${jobId}`,
          { headers: { "X-Flux-Companion-Token": companionToken.trim() } }
        );
        const json = await res.json();
        if (res.ok && json.success && json.data) {
          setJobStatus(json.data.status);
          setJobProgress(json.data.progress ?? 0);
          setCompilerLogs(Array.isArray(json.data.logs) ? json.data.logs : []);
        }
      } catch {
        // Keep polling briefly
      }
    }, 800);
    return () => window.clearInterval(timer);
  }, [companionToken, companionUrl, jobId, jobStatus]);

  useEffect(() => {
    if (!serialRunning) return;
    const timer = window.setInterval(async () => {
      try {
        const res = await fetch(`${companionUrl.replace(/\/+$/, "")}/api/serial/logs`, {
          headers: { "X-Flux-Companion-Token": companionToken.trim() },
        });
        const json = await res.json();
        if (res.ok && json.success && json.data) {
          setSerialLines(Array.isArray(json.data.lines) ? json.data.lines : []);
          if (!json.data.running) setSerialRunning(false);
        }
      } catch {
        // Ignore transient poll errors
      }
    }, 700);
    return () => window.clearInterval(timer);
  }, [companionToken, companionUrl, serialRunning]);

  async function runBuild(mode: "compile" | "upload") {
    setStudioError(null);
    setStudioMsg(null);
    if (!companionConnected) {
      setStudioError("Connect your local FLUX Companion first to compile or upload sketches.");
      return;
    }
    if (mode === "upload") {
      if (!selectedPort) {
        setStudioError("Select an ESP32 serial port before uploading.");
        return;
      }
      if (!confirmOverwrite) {
        setStudioError("Check the overwrite confirmation box before flashing the board.");
        return;
      }
      setSerialRunning(false);
    }

    try {
      const endpoint = mode === "upload" ? "/api/upload" : "/api/compile";
      const res = await companionFetch(endpoint, {
        method: "POST",
        body: JSON.stringify({
          fqbn: "esp32:esp32:esp32",
          port: selectedPort,
          confirmOverwrite: mode === "upload" ? confirmOverwrite : undefined,
          files,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setStudioError(json.error || `Failed to start ${mode}.`);
        return;
      }
      setJobId(json.data.jobId);
      setJobStatus("running");
      setJobProgress(10);
      setCompilerLogs([`Queued ${mode} job ${json.data.jobId}...`]);
    } catch {
      setStudioError("Companion request failed.");
    }
  }

  async function cancelBuild() {
    if (!jobId) return;
    try {
      await companionFetch(`/api/jobs/${jobId}/cancel`, { method: "POST" });
      setJobStatus("cancelled");
    } catch {
      setStudioError("Failed to cancel job.");
    }
  }

  async function toggleSerialMonitor() {
    setStudioError(null);
    if (!companionConnected) {
      setStudioError("Pair local FLUX Companion before opening Serial Monitor.");
      return;
    }
    if (serialRunning) {
      await companionFetch("/api/serial/close", { method: "POST" });
      setSerialRunning(false);
      return;
    }
    if (!selectedPort) {
      setStudioError("Select a COM port first.");
      return;
    }
    const res = await companionFetch("/api/serial/open", {
      method: "POST",
      body: JSON.stringify({ port: selectedPort, baudRate }),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      setStudioError(json.error || "Could not open serial monitor.");
      return;
    }
    setSerialRunning(true);
  }

  async function sendSerialLine(e: React.FormEvent) {
    e.preventDefault();
    if (!serialTx.trim() || !serialRunning) return;
    await companionFetch("/api/serial/send", {
      method: "POST",
      body: JSON.stringify({ message: serialTx }),
    });
    setSerialTx("");
  }

  function loadExample(id: string) {
    const ex = examples.find((e) => e.id === id);
    if (!ex) return;
    setActiveSketchId("");
    setSketchName(ex.label);
    setFiles(ex.files.map((f) => ({ ...f })));
    setActiveFileIdx(0);
    setStudioMsg(`Loaded ${ex.label} template.`);
  }

  function loadSavedSketch(sketchId: string) {
    const found = sketches.find((s) => s.id === sketchId);
    if (!found) return;
    setActiveSketchId(found.id);
    setSketchName(found.name);
    setFiles(found.files.length > 0 ? found.files.map((f) => ({ ...f })) : defaultEx.files);
    if (found.device_id) setSelectedDeviceId(found.device_id);
    setActiveFileIdx(0);
  }

  async function saveSketch(asNew = false) {
    setSavingSketch(true);
    setStudioError(null);
    setStudioMsg(null);
    try {
      const useUpdate = Boolean(activeSketchId) && !asNew;
      const url = useUpdate
        ? `/api/v1/projects/${projectId}/sketches/${activeSketchId}`
        : `/api/v1/projects/${projectId}/sketches`;
      const res = await fetch(url, {
        method: useUpdate ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: sketchName,
          deviceId: selectedDeviceId || null,
          boardFqbn: "esp32:esp32:esp32",
          files,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setStudioError(json.error?.message || "Failed to save sketch.");
        return;
      }
      const saved = json.data as FirmwareSketchRow;
      setActiveSketchId(saved.id);
      setSketches((prev) =>
        useUpdate ? prev.map((s) => (s.id === saved.id ? saved : s)) : [saved, ...prev]
      );
      setStudioMsg(useUpdate ? "Sketch updated." : "Sketch saved to project.");
    } catch {
      setStudioError("Network error saving sketch.");
    } finally {
      setSavingSketch(false);
    }
  }

  async function deleteActiveSketch() {
    if (!activeSketchId) return;
    const res = await fetch(`/api/v1/projects/${projectId}/sketches/${activeSketchId}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setSketches((prev) => prev.filter((s) => s.id !== activeSketchId));
      setActiveSketchId("");
      setStudioMsg("Deleted saved sketch.");
    }
  }

  function exportActiveFile() {
    if (!activeFile) return;
    const blob = new Blob([activeFile.content], { type: "text/plain;charset=utf-8" });
    const href = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = href;
    a.download = activeFile.name;
    a.click();
    URL.revokeObjectURL(href);
  }

  function handleImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/\.(ino|h|hpp|cpp|c)$/i.test(file.name)) {
      setStudioError("Import only .ino, .h, .hpp, .cpp, or .c files.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === "string" ? reader.result : "";
      const existingIdx = files.findIndex(
        (f) => f.name.toLowerCase() === file.name.toLowerCase()
      );
      if (existingIdx >= 0) {
        setFiles((prev) => prev.map((f, i) => (i === existingIdx ? { ...f, content } : f)));
        setActiveFileIdx(existingIdx);
      } else {
        setFiles((prev) => [...prev, { name: file.name, content }]);
        setActiveFileIdx(files.length);
      }
      setStudioMsg(`Imported ${file.name}.`);
    };
    reader.readAsText(file);
    e.target.value = "";
  }

  function syncSecretsWithSelectedDevice() {
    const tpl = buildSecretsHeaderTemplate({
      brokerHost,
      brokerPort,
      deviceId: selectedDevice?.id,
      mqttUsername: selectedDevice?.mqtt_username,
    });
    const idx = files.findIndex((f) => f.name.toLowerCase() === "secrets.h");
    if (idx >= 0) {
      setFiles((prev) => prev.map((f, i) => (i === idx ? { ...f, content: tpl } : f)));
      setActiveFileIdx(idx);
    } else {
      setFiles((prev) => [...prev, { name: "secrets.h", content: tpl }]);
      setActiveFileIdx(files.length);
    }
    setStudioMsg("Updated secrets.h template for selected device (placeholders preserved).");
  }

  return (
    <div className="space-y-5">
      {/* Studio Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant={studioTab === "ide" ? "primary" : "secondary"}
            onClick={() => setStudioTab("ide")}
          >
            <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
            Sketch Editor &amp; Local Compiler
          </Button>
          <Button
            type="button"
            size="sm"
            variant={studioTab === "webflash" ? "primary" : "secondary"}
            onClick={() => setStudioTab("webflash")}
          >
            <Usb className="h-3.5 w-3.5" aria-hidden="true" />
            Precompiled Binary (.bin USB)
          </Button>
          <Button
            type="button"
            size="sm"
            variant={studioTab === "arduino_ide" ? "primary" : "secondary"}
            onClick={() => setStudioTab("arduino_ide")}
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Arduino IDE &amp; FluxClient
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="fw-device-select" className="text-xs text-secondary">
            Target device:
          </label>
          <select
            id="fw-device-select"
            value={selectedDeviceId}
            onChange={(e) => setSelectedDeviceId(e.target.value)}
            className="h-8 rounded-md border border-border bg-surface px-2.5 text-xs text-foreground"
          >
            <option value="">-- Select device --</option>
            {devices.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({d.mqtt_username})
              </option>
            ))}
          </select>
        </div>
      </div>

      {studioError && (
        <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-xs text-destructive">
          {studioError}
        </div>
      )}
      {studioMsg && (
        <div role="status" className="rounded-md border border-success/40 bg-success/10 px-4 py-2.5 text-xs text-success">
          {studioMsg}
        </div>
      )}

      {studioTab === "webflash" && (
        <WebFlashPanel
          deviceId={selectedDevice?.id}
          brokerHost={brokerHost}
          brokerPort={brokerPort}
          mqttUsername={selectedDevice?.mqtt_username}
          onFallbackToArduinoIde={() => setStudioTab("arduino_ide")}
        />
      )}

      {studioTab === "arduino_ide" && (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle>Arduino IDE + FluxClient 0.1.0</CardTitle>
              <Badge variant="warning">Library Manager: Pending Indexing</Badge>
            </div>
            <CardDescription className="text-xs">
              Fallback workflow for boards or systems without the local FLUX Companion or WebSerial.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs text-secondary">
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
              <Link
                href="/docs"
                className={buttonVariants({ variant: "secondary", size: "sm" })}
              >
                Full SDK Documentation
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
            <p>
              Install <strong className="text-foreground">PubSubClient 2.8+</strong>,{" "}
              <strong className="text-foreground">ArduinoJson 7.x</strong>, and add{" "}
              <code className="font-mono text-foreground">FluxClient-0.1.0.zip</code> via{" "}
              <strong>Sketch &rarr; Include Library &rarr; Add .ZIP Library...</strong>. Export any
              sketch tab above to compile locally in Arduino IDE.
            </p>
          </CardContent>
        </Card>
      )}

      {studioTab === "ide" && (
        <div className="grid gap-5 lg:grid-cols-12">
          {/* Main IDE Editor Column */}
          <div className="space-y-4 lg:col-span-8 min-w-0">
            <Card>
              <CardHeader className="pb-3 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      value={sketchName}
                      onChange={(e) => setSketchName(e.target.value)}
                      aria-label="Sketch name"
                      className="h-8 w-48 text-xs font-medium"
                    />
                    <Button
                      type="button"
                      size="sm"
                      disabled={savingSketch}
                      onClick={() => void saveSketch(false)}
                    >
                      <Save className="h-3.5 w-3.5" aria-hidden="true" />
                      {activeSketchId ? "Save" : "Save Sketch"}
                    </Button>
                    {activeSketchId && (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          disabled={savingSketch}
                          onClick={() => void saveSketch(true)}
                        >
                          Save As
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => void deleteActiveSketch()}
                          aria-label="Delete saved sketch"
                        >
                          <Trash2 className="h-3.5 w-3.5 text-destructive" aria-hidden="true" />
                        </Button>
                      </>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <select
                      aria-label="Open saved sketch"
                      value={activeSketchId}
                      onChange={(e) => loadSavedSketch(e.target.value)}
                      className="h-8 rounded-md border border-border bg-surface px-2 text-xs text-foreground"
                    >
                      <option value="">Saved sketches ({sketches.length})</option>
                      {sketches.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>

                    <select
                      aria-label="Load example template"
                      defaultValue=""
                      onChange={(e) => {
                        if (e.target.value) loadExample(e.target.value);
                        e.target.value = "";
                      }}
                      className="h-8 rounded-md border border-border bg-surface px-2 text-xs text-foreground"
                    >
                      <option value="">Examples...</option>
                      {examples.map((ex) => (
                        <option key={ex.id} value={ex.id}>
                          {ex.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* File Tabs + Import/Export */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5">
                  <div className="flex flex-wrap items-center gap-1">
                    {files.map((f, idx) => (
                      <div key={f.name} className="inline-flex items-center">
                        <button
                          type="button"
                          onClick={() => setActiveFileIdx(idx)}
                          className={cn(
                            "rounded-md border px-2.5 py-1 font-mono text-xs transition-colors",
                            idx === activeFileIdx
                              ? "border-brand bg-brand/10 text-foreground font-semibold"
                              : "border-border bg-elevated/40 text-secondary hover:text-foreground"
                          )}
                        >
                          {f.name}
                        </button>
                      </div>
                    ))}
                    <div className="inline-flex items-center gap-1">
                      <Input
                        value={newTabName}
                        onChange={(e) => setNewTabName(e.target.value)}
                        placeholder="helper.h"
                        aria-label="New file tab name"
                        className="h-7 w-24 font-mono text-[11px]"
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          const clean = newTabName.trim();
                          if (!/^[A-Za-z0-9_.-]{1,64}\.(ino|h|hpp|cpp|c)$/i.test(clean)) {
                            setStudioError("Tab filename must end in .ino, .h, .hpp, .cpp, or .c");
                            return;
                          }
                          if (files.some((f) => f.name.toLowerCase() === clean.toLowerCase())) {
                            setStudioError("File already exists in sketch.");
                            return;
                          }
                          setFiles((prev) => [...prev, { name: clean, content: "#pragma once\n" }]);
                          setActiveFileIdx(files.length);
                          setNewTabName("");
                        }}
                        aria-label="Add file tab"
                      >
                        <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button type="button" size="sm" variant="ghost" onClick={syncSecretsWithSelectedDevice}>
                      Populate secrets.h
                    </Button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".ino,.h,.hpp,.cpp,.c"
                      onChange={handleImportFile}
                      className="hidden"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                      Import
                    </Button>
                    <Button type="button" size="sm" variant="ghost" onClick={exportActiveFile}>
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      Export
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setShowSyntaxPreview((p) => !p)}
                    >
                      {showSyntaxPreview ? "Edit Code" : "Highlight View"}
                    </Button>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="pt-0">
                <div className="flex overflow-hidden rounded-md border border-border bg-background font-mono text-xs">
                  <div
                    aria-hidden="true"
                    className="select-none border-r border-border bg-elevated/40 px-2.5 py-3 text-right text-[11px] leading-5 text-muted"
                  >
                    {Array.from({ length: lineCount }, (_, i) => (
                      <div key={i}>{i + 1}</div>
                    ))}
                  </div>
                  {showSyntaxPreview ? (
                    <pre className="min-h-[340px] flex-1 overflow-x-auto p-3 leading-5 text-foreground">
                      {(activeFile?.content ?? "").split("\n").map((line, idx) => (
                        <div key={idx}>{highlightCppLine(line)}</div>
                      ))}
                    </pre>
                  ) : (
                    <textarea
                      aria-label={`Sketch editor for ${activeFile?.name ?? "file"}`}
                      spellCheck={false}
                      value={activeFile?.content ?? ""}
                      onChange={(e) => {
                        const val = e.target.value;
                        setFiles((prev) =>
                          prev.map((f, idx) => (idx === activeFileIdx ? { ...f, content: val } : f))
                        );
                      }}
                      rows={Math.max(16, Math.min(28, lineCount + 1))}
                      className="min-h-[340px] w-full flex-1 resize-y bg-transparent p-3 leading-5 text-foreground focus:outline-none"
                    />
                  )}
                </div>
              </CardContent>
            </Card>

            {/* Build Output & Serial Monitor */}
            <div className="grid gap-4 md:grid-cols-2">
              <Card>
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="flex items-center gap-2 text-sm">
                      <Wrench className="h-4 w-4 text-brand" aria-hidden="true" />
                      Compiler &amp; Upload Output
                    </CardTitle>
                    <Badge
                      variant={
                        jobStatus === "succeeded"
                          ? "success"
                          : jobStatus === "failed"
                            ? "destructive"
                            : jobStatus === "running"
                              ? "brand"
                              : "default"
                      }
                    >
                      {jobStatus}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-2">
                  {jobStatus === "running" && (
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-elevated">
                      <div
                        className="h-full bg-brand transition-[width] duration-200"
                        style={{ width: `${jobProgress}%` }}
                      />
                    </div>
                  )}
                  <pre className="h-48 overflow-auto rounded border border-border bg-elevated/40 p-2.5 font-mono text-[11px] text-secondary">
                    {compilerLogs.length > 0
                      ? compilerLogs.join("\n")
                      : "Pair local FLUX Companion and click Verify / Compile to inspect real Arduino CLI output."}
                  </pre>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle className="flex items-center gap-2 text-sm">
                      <Terminal className="h-4 w-4 text-brand" aria-hidden="true" />
                      Serial Monitor
                    </CardTitle>
                    <div className="flex items-center gap-1.5">
                      <select
                        aria-label="Serial baud rate"
                        value={baudRate}
                        onChange={(e) => setBaudRate(Number(e.target.value))}
                        className="h-7 rounded border border-border bg-surface px-1.5 font-mono text-[11px]"
                      >
                        {[9600, 19200, 38400, 57600, 115200, 230400, 460800, 921600].map((b) => (
                          <option key={b} value={b}>
                            {b}
                          </option>
                        ))}
                      </select>
                      <Button
                        type="button"
                        size="sm"
                        variant={serialRunning ? "destructive" : "secondary"}
                        onClick={() => void toggleSerialMonitor()}
                      >
                        {serialRunning ? "Close" : "Open"}
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-2">
                  <pre className="h-40 overflow-auto rounded border border-border bg-elevated/40 p-2.5 font-mono text-[11px] text-secondary">
                    {serialLines.length > 0
                      ? serialLines.join("\n")
                      : "Serial stream inactive. Select a port and click Open."}
                  </pre>
                  <form onSubmit={sendSerialLine} className="flex gap-1.5">
                    <Input
                      value={serialTx}
                      onChange={(e) => setSerialTx(e.target.value)}
                      placeholder="Send serial input..."
                      disabled={!serialRunning}
                      className="h-8 font-mono text-xs"
                    />
                    <Button type="submit" size="sm" variant="secondary" disabled={!serialRunning}>
                      Send
                    </Button>
                  </form>
                </CardContent>
              </Card>
            </div>
          </div>

          {/* Right Column: Local Companion Pairing + Board/Port + Flash */}
          <div className="space-y-4 lg:col-span-4 min-w-0">
            <Card>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-sm">
                    <Plug className="h-4 w-4 text-brand" aria-hidden="true" />
                    Local FLUX Companion
                  </CardTitle>
                  <Badge variant={companionConnected ? "success" : "default"}>
                    {companionConnected ? "Paired" : "Not Paired"}
                  </Badge>
                </div>
                <CardDescription className="text-xs">
                  Compiles &amp; uploads locally via Arduino CLI (`127.0.0.1` loopback only). No user
                  code ever compiles on FLUX cloud servers.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="rounded border border-border bg-elevated/40 p-2.5 font-mono text-[11px] text-foreground">
                  node tools/flux-companion/server.mjs
                </div>

                <div>
                  <label htmlFor="comp-url" className="mb-1 block font-medium text-secondary">
                    Loopback URL
                  </label>
                  <Input
                    id="comp-url"
                    value={companionUrl}
                    onChange={(e) => setCompanionUrl(e.target.value)}
                    className="h-8 font-mono text-xs"
                  />
                </div>

                <div>
                  <label htmlFor="comp-token" className="mb-1 block font-medium text-secondary">
                    Pairing Token (session-only)
                  </label>
                  <Input
                    id="comp-token"
                    type="password"
                    value={companionToken}
                    onChange={(e) => setCompanionToken(e.target.value)}
                    placeholder="Paste terminal pairing token"
                    autoComplete="off"
                    className="h-8 font-mono text-xs"
                  />
                </div>

                <Button type="button" size="sm" className="w-full" onClick={() => void connectCompanion()}>
                  Connect Local Companion
                </Button>

                {companionStatus && (
                  <div className="space-y-1.5 rounded border border-border bg-background p-2.5 text-[11px]">
                    <div className="flex items-center justify-between">
                      <span>arduino-cli</span>
                      <Badge variant={companionStatus.cliFound ? "success" : "destructive"}>
                        {companionStatus.cliFound ? "Ready" : "Missing"}
                      </Badge>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>esp32:esp32 core</span>
                      <Badge variant={companionStatus.esp32CoreInstalled ? "success" : "warning"}>
                        {companionStatus.esp32CoreInstalled ? "Installed" : "Install core"}
                      </Badge>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>FluxClient / PubSubClient / ArduinoJson</span>
                      <CheckCircle2
                        className={cn(
                          "h-3.5 w-3.5",
                          companionStatus.libraries?.FluxClient ? "text-success" : "text-warning"
                        )}
                      />
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Board, Port &amp; Flash</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div>
                  <span className="mb-1 block font-medium text-secondary">Target Board</span>
                  <div className="rounded border border-border bg-elevated/40 px-2.5 py-2 font-mono text-[11px]">
                    ESP32-WROOM (esp32:esp32:esp32)
                  </div>
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label htmlFor="comp-port" className="font-medium text-secondary">
                      Serial Port
                    </label>
                    <button
                      type="button"
                      onClick={() => void refreshPorts()}
                      disabled={!companionConnected}
                      className="inline-flex items-center gap-1 text-[11px] text-brand hover:underline disabled:opacity-50"
                    >
                      <RefreshCw className="h-3 w-3" aria-hidden="true" />
                      Refresh
                    </button>
                  </div>
                  <select
                    id="comp-port"
                    value={selectedPort}
                    onChange={(e) => setSelectedPort(e.target.value)}
                    className="h-8 w-full rounded-md border border-border bg-surface px-2 font-mono text-xs"
                  >
                    <option value="">-- Select COM port --</option>
                    {ports.map((p) => (
                      <option key={p.address} value={p.address}>
                        {p.address} {p.boards.length ? `(${p.boards[0]})` : `(${p.label})`}
                      </option>
                    ))}
                  </select>
                </div>

                <label className="flex items-start gap-2 rounded border border-border bg-elevated/30 p-2.5 text-[11px] text-secondary">
                  <input
                    type="checkbox"
                    checked={confirmOverwrite}
                    onChange={(e) => setConfirmOverwrite(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>I confirm uploading will overwrite existing ESP32-WROOM firmware.</span>
                </label>

                <div className="flex flex-col gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={!companionConnected || jobStatus === "running"}
                    onClick={() => void runBuild("compile")}
                  >
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    Verify / Compile
                  </Button>

                  <Button
                    type="button"
                    size="sm"
                    disabled={!companionConnected || !confirmOverwrite || jobStatus === "running"}
                    onClick={() => void runBuild("upload")}
                  >
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    Upload to ESP32
                  </Button>

                  {jobStatus === "running" && (
                    <Button type="button" size="sm" variant="destructive" onClick={() => void cancelBuild()}>
                      <Square className="h-3.5 w-3.5" aria-hidden="true" />
                      Cancel Job
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
