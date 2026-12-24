"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Check,
  Code2,
  Download,
  ExternalLink,
  FileCode2,
  FilePlus2,
  FolderOpen,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  Plug,
  Redo2,
  RefreshCw,
  Save,
  Settings2,
  Square,
  Terminal,
  Trash2,
  Undo2,
  Upload,
  Usb,
  X,
} from "lucide-react";
import { buildSecretsHeaderTemplate, getBuiltinSketchExamples } from "@/lib/firmware-studio";
import { WebFlashPanel } from "@/components/onboarding/webflash-panel";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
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
  errorCode?: string;
  error?: string;
}

interface SerialPortEntry {
  address: string;
  label: string;
  friendlyName?: string;
  chipHint?: string | null;
  vid?: string | null;
  pid?: string | null;
  boards: string[];
  isUsb?: boolean;
  isBluetooth?: boolean;
}

interface PortDiagnostics {
  totalPorts: number;
  usbAdapterCount: number;
  bluetoothPortCount: number;
  issue?: { code: string; message: string } | null;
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
  const tokens = line.split(
    /("(?:[^"\\]|\\.)*"|\b(?:void|bool|int|long|float|double|uint8_t|const|static|return|if|else|for|while|struct|true|false|String|JsonDocument|JsonObject|FluxClient|FluxConfig)\b)/g
  );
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

function formatPortOptionLabel(p: SerialPortEntry): string {
  if (p.chipHint) return `${p.address} — ${p.chipHint} (USB)`;
  if (p.isUsb) return `${p.address} — ${p.friendlyName || "USB Serial"}`;
  if (p.boards && p.boards.length > 0) return `${p.address} — ${p.boards[0]}`;
  if (p.isBluetooth) return `${p.address} — Bluetooth Serial`;
  return `${p.address} — ${p.label}`;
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
  const [studioMode, setStudioMode] = useState<"ide" | "webflash" | "arduino_ide">("ide");
  const [explorerOpen, setExplorerOpen] = useState(true);
  const [companionModalOpen, setCompanionModalOpen] = useState(false);
  const [uploadConfirmOpen, setUploadConfirmOpen] = useState(false);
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
  const [undoStack, setUndoStack] = useState<SketchFileEntry[][]>([]);
  const [redoStack, setRedoStack] = useState<SketchFileEntry[][]>([]);
  const [dirty, setDirty] = useState(false);
  const [newTabName, setNewTabName] = useState("");
  const [syntaxView, setSyntaxView] = useState(false);
  const [savingSketch, setSavingSketch] = useState(false);

  // Local Companion & Port State
  const [companionUrl, setCompanionUrl] = useState(COMPANION_DEFAULT_URL);
  const [companionToken, setCompanionToken] = useState("");
  const [companionConnected, setCompanionConnected] = useState(false);
  const [companionStatus, setCompanionStatus] = useState<CompanionStatus | null>(null);
  const [ports, setPorts] = useState<SerialPortEntry[]>([]);
  const [portDiag, setPortDiag] = useState<PortDiagnostics | null>(null);
  const [selectedPort, setSelectedPort] = useState<string>("");
  const [boardFqbn, setBoardFqbn] = useState<"esp32:esp32:esp32">("esp32:esp32:esp32");
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);

  // Bottom Panel State (Output + Serial Monitor)
  const [bottomTab, setBottomTab] = useState<"output" | "serial">("output");
  const [bottomHeight, setBottomHeight] = useState<number>(210);
  const [jobId, setJobId] = useState<string | null>(null);
  const [jobStatus, setJobStatus] = useState<
    "idle" | "compiling" | "uploading" | "succeeded" | "failed" | "cancelled"
  >("idle");
  const [jobProgress, setJobProgress] = useState(0);
  const [compilerLogs, setCompilerLogs] = useState<string[]>([]);

  // Serial Monitor State
  const [baudRate, setBaudRate] = useState<number>(115200);
  const [serialRunning, setSerialRunning] = useState(false);
  const [serialLines, setSerialLines] = useState<string[]>([]);
  const [autoScroll, setAutoScroll] = useState(true);
  const [serialTx, setSerialTx] = useState("");

  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerOk, setBannerOk] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const outputRef = useRef<HTMLPreElement | null>(null);
  const serialRef = useRef<HTMLPreElement | null>(null);
  const portsInFlightRef = useRef(false);
  const selectedPortRef = useRef(selectedPort);

  const isJobBusy = jobStatus === "compiling" || jobStatus === "uploading";

  useEffect(() => {
    selectedPortRef.current = selectedPort;
  }, [selectedPort]);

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

  useEffect(() => {
    if (autoScroll && serialRef.current) {
      serialRef.current.scrollTop = serialRef.current.scrollHeight;
    }
  }, [serialLines, autoScroll]);

  useEffect(() => {
    if (outputRef.current) {
      outputRef.current.scrollTop = outputRef.current.scrollHeight;
    }
  }, [compilerLogs]);

  const companionFetch = useCallback(
    async (path: string, init?: RequestInit, overrideToken?: string) => {
      return fetch(`${companionUrl.replace(/\/+$/, "")}${path}`, {
        ...init,
        headers: {
          "Content-Type": "application/json",
          "X-Flux-Companion-Token": (overrideToken ?? companionToken).trim(),
          ...(init?.headers || {}),
        },
      });
    },
    [companionToken, companionUrl]
  );

  const refreshPorts = useCallback(
    async (silent = false) => {
      if (!companionConnected || portsInFlightRef.current) return;
      if (silent && (isJobBusy || serialRunning)) return;
      portsInFlightRef.current = true;
      try {
        const res = await companionFetch("/api/ports");
        if (res.status === 401) {
          setCompanionConnected(false);
          if (!silent) setBannerError("Companion token rejected or restarted. Pair again.");
          return;
        }
        const json = await res.json();
        if (res.ok && json.success) {
          if (json.suspendedDuringJob) return;
          const list = (json.data ?? []) as SerialPortEntry[];
          setPorts(list);
          setPortDiag((json.diagnostics ?? null) as PortDiagnostics | null);
          const currentSelected = selectedPortRef.current;
          if (list.length > 0 && (!currentSelected || !list.some((p) => p.address === currentSelected))) {
            const preferred = list.find((p) => p.isUsb && !p.isBluetooth) ?? list[0]!;
            setSelectedPort(preferred.address);
          }
        }
      } catch {
        setCompanionConnected(false);
        if (!silent) {
          setBannerError("Lost connection to local FLUX Companion (127.0.0.1:41935).");
        }
      } finally {
        portsInFlightRef.current = false;
      }
    },
    [companionConnected, companionFetch, isJobBusy, serialRunning]
  );

  // Auto-refresh COM ports every 10s when companion is paired and idle (suspended during compile/upload/serial)
  useEffect(() => {
    if (!companionConnected || isJobBusy || serialRunning) return;
    const id = window.setInterval(() => {
      void refreshPorts(true);
    }, 10000);
    return () => window.clearInterval(id);
  }, [companionConnected, isJobBusy, serialRunning, refreshPorts]);

  async function connectCompanion(e?: React.FormEvent) {
    if (e) e.preventDefault();
    setBannerError(null);
    setBannerOk(null);
    if (!companionToken.trim()) {
      setBannerError("Paste the pairing token printed by `node tools/flux-companion/server.mjs`.");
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
        setBannerError(statusJson.error || "Pairing rejected. Verify companion token.");
        return;
      }
      const status = statusJson.data as CompanionStatus;
      setCompanionStatus(status);
      setCompanionConnected(true);
      setCompanionModalOpen(false);

      const list = (portsJson.data ?? []) as SerialPortEntry[];
      setPorts(list);
      setPortDiag((portsJson.diagnostics ?? null) as PortDiagnostics | null);
      const preferred = list.find((p) => p.isUsb && !p.isBluetooth) ?? list[0];
      if (preferred) setSelectedPort(preferred.address);

      if (!status.cliFound) {
        setBannerError(status.error || "Arduino CLI not found on this machine.");
      } else if (!status.esp32CoreInstalled) {
        setBannerError("ESP32 core missing in Arduino CLI. Run: arduino-cli core install esp32:esp32");
      } else {
        setBannerOk("Local FLUX Companion connected cleanly.");
      }
    } catch {
      setCompanionConnected(false);
      setBannerError(
        "Companion offline at http://127.0.0.1:41935. Run `node tools/flux-companion/server.mjs` locally or use Binary USB flashing."
      );
    }
  }

  // Poll compiler/upload job status + auto-resume Serial Monitor after upload
  useEffect(() => {
    if (!jobId || !isJobBusy) return;
    const timer = window.setInterval(async () => {
      try {
        const res = await companionFetch(`/api/jobs/${jobId}`);
        const json = await res.json();
        if (!res.ok || !json.success || !json.data) {
          setJobStatus("failed");
          setJobProgress(100);
          const errMsg = json.error || `Build job polling failed (HTTP ${res.status}).`;
          setBannerError(errMsg);
          setCompilerLogs((prev) => [...prev, `[ERROR] ${errMsg}`]);
          return;
        }
        const nextStatus = json.data.status as
          | "compiling"
          | "uploading"
          | "succeeded"
          | "failed"
          | "cancelled";
        setJobStatus(nextStatus);
        setJobProgress(json.data.progress ?? 0);
        setCompilerLogs(Array.isArray(json.data.logs) ? json.data.logs : []);
        if (nextStatus === "failed" && json.data.error) {
          setBannerError(json.data.error);
        }
        if (
          nextStatus === "succeeded" &&
          json.data.resumeSerial?.port &&
          json.data.mode === "upload"
        ) {
          const { port, baudRate: rb } = json.data.resumeSerial as {
            port: string;
            baudRate: number;
          };
          const openRes = await companionFetch("/api/serial/open", {
            method: "POST",
            body: JSON.stringify({ port, baudRate: rb || baudRate }),
          });
          if (openRes.ok) {
            setSerialRunning(true);
            setBottomTab("serial");
          }
        }
      } catch {
        setCompanionConnected(false);
        setJobStatus("failed");
        setJobProgress(100);
        setBannerError("Lost connection to local FLUX Companion while checking build status.");
      }
    }, 600);
    return () => window.clearInterval(timer);
  }, [baudRate, companionFetch, isJobBusy, jobId]);

  // Poll Serial Monitor logs
  useEffect(() => {
    if (!serialRunning || !companionConnected) return;
    const timer = window.setInterval(async () => {
      try {
        const res = await companionFetch("/api/serial/logs");
        const json = await res.json();
        if (res.ok && json.success && json.data) {
          setSerialLines(Array.isArray(json.data.lines) ? json.data.lines : []);
          if (!json.data.running) {
            setSerialRunning(false);
            if (json.data.error) setBannerError(json.data.error);
          }
        }
      } catch {
        setSerialRunning(false);
      }
    }, 650);
    return () => window.clearInterval(timer);
  }, [companionConnected, companionFetch, serialRunning]);

  function commitFilesChange(nextFiles: SketchFileEntry[]) {
    setUndoStack((u) => [...u.slice(-24), files]);
    setRedoStack([]);
    setFiles(nextFiles);
    setDirty(true);
  }

  function handleUndo() {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1]!;
    setUndoStack((u) => u.slice(0, -1));
    setRedoStack((r) => [...r, files]);
    setFiles(prev);
    setDirty(true);
  }

  function handleRedo() {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1]!;
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((u) => [...u, files]);
    setFiles(next);
    setDirty(true);
  }

  async function runBuild(mode: "compile" | "upload") {
    if (isJobBusy) return;
    setBannerError(null);
    setBannerOk(null);
    if (!companionConnected) {
      setCompanionModalOpen(true);
      setBannerError("Pair local FLUX Companion first to verify or upload.");
      return;
    }
    if (mode === "upload") {
      if (!selectedPort) {
        setBannerError("Select an ESP32 COM port first.");
        return;
      }
      if (!confirmOverwrite) {
        setUploadConfirmOpen(true);
        return;
      }
      setSerialRunning(false);
      setUploadConfirmOpen(false);
    }

    const initialLogs = [
      ...(mode === "upload" && selectedDevice?.hardware_type === "virtual_simulator"
        ? [
            "[WARN] Selected FLUX device is a Virtual Simulator. Physical ESP32 upload requires provisioning an ESP32 hardware device for live MQTT telemetry.",
          ]
        : []),
      mode === "upload"
        ? `[BUILD] Starting verify + upload for ${boardFqbn} on ${selectedPort}...`
        : `[BUILD] Starting verify compile for ${boardFqbn}...`,
    ];
    setBottomTab("output");
    setJobStatus("compiling");
    setJobProgress(8);
    setCompilerLogs(initialLogs);

    try {
      const res = await companionFetch(mode === "upload" ? "/api/upload" : "/api/compile", {
        method: "POST",
        body: JSON.stringify({
          fqbn: boardFqbn,
          port: selectedPort,
          confirmOverwrite: mode === "upload" ? true : undefined,
          files,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        const msg = json.error || `Failed to start ${mode} (HTTP ${res.status}).`;
        setJobStatus("failed");
        setJobProgress(100);
        setBannerError(msg);
        setCompilerLogs((prev) => [...prev, `[ERROR] ${msg}`]);
        return;
      }
      setJobId(json.data.jobId);
      setJobStatus(
        (json.data.status as "compiling" | "uploading" | undefined) ?? "compiling"
      );
      setJobProgress(12);
    } catch {
      const msg =
        "Local companion request failed. Check that server.mjs is running on 127.0.0.1:41935.";
      setJobStatus("failed");
      setJobProgress(100);
      setBannerError(msg);
      setCompilerLogs((prev) => [...prev, `[ERROR] ${msg}`]);
    }
  }

  async function cancelBuild() {
    if (!jobId) return;
    await companionFetch(`/api/jobs/${jobId}/cancel`, { method: "POST" }).catch(() => {});
    setJobStatus("cancelled");
  }

  async function toggleSerialMonitor() {
    setBannerError(null);
    if (!companionConnected) {
      setCompanionModalOpen(true);
      setBannerError("Pair local FLUX Companion first.");
      return;
    }
    if (serialRunning) {
      await companionFetch("/api/serial/close", { method: "POST" }).catch(() => {});
      setSerialRunning(false);
      return;
    }
    if (!selectedPort) {
      setBannerError("Select a serial port before opening Serial Monitor.");
      return;
    }
    setBottomTab("serial");
    const res = await companionFetch("/api/serial/open", {
      method: "POST",
      body: JSON.stringify({ port: selectedPort, baudRate }),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      setBannerError(json.error || "Could not open serial port.");
      return;
    }
    setSerialRunning(true);
  }

  async function clearSerialMonitor() {
    setSerialLines([]);
    if (companionConnected) {
      await companionFetch("/api/serial/clear", { method: "POST" }).catch(() => {});
    }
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
    commitFilesChange(ex.files.map((f) => ({ ...f })));
    setActiveFileIdx(0);
    setDirty(false);
    setBannerOk(`Loaded ${ex.label}.`);
  }

  function loadSavedSketch(sketchId: string) {
    const found = sketches.find((s) => s.id === sketchId);
    if (!found) return;
    setActiveSketchId(found.id);
    setSketchName(found.name);
    commitFilesChange(found.files.length > 0 ? found.files.map((f) => ({ ...f })) : defaultEx.files);
    if (found.device_id) setSelectedDeviceId(found.device_id);
    setActiveFileIdx(0);
    setDirty(false);
  }

  async function saveSketch(asNew = false) {
    setSavingSketch(true);
    setBannerError(null);
    setBannerOk(null);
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
          boardFqbn,
          files,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setBannerError(json.error?.message || "Failed to save sketch.");
        return;
      }
      const saved = json.data as FirmwareSketchRow;
      setActiveSketchId(saved.id);
      setSketches((prev) =>
        useUpdate ? prev.map((s) => (s.id === saved.id ? saved : s)) : [saved, ...prev]
      );
      setDirty(false);
      setBannerOk("Sketch saved.");
    } catch {
      setBannerError("Network error saving sketch.");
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
      setBannerOk("Sketch deleted.");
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
      setBannerError("Import only .ino, .h, .hpp, .cpp, or .c files.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === "string" ? reader.result : "";
      const existingIdx = files.findIndex(
        (f) => f.name.toLowerCase() === file.name.toLowerCase()
      );
      if (existingIdx >= 0) {
        commitFilesChange(files.map((f, i) => (i === existingIdx ? { ...f, content } : f)));
        setActiveFileIdx(existingIdx);
      } else {
        commitFilesChange([...files, { name: file.name, content }]);
        setActiveFileIdx(files.length);
      }
      setBannerOk(`Imported ${file.name}.`);
    };
    reader.readAsText(file);
    e.target.value = "";
  }

  function syncSecretsTemplate() {
    const tpl = buildSecretsHeaderTemplate({
      brokerHost,
      brokerPort,
      deviceId: selectedDevice?.id,
      mqttUsername: selectedDevice?.mqtt_username,
    });
    const idx = files.findIndex((f) => f.name.toLowerCase() === "secrets.h");
    if (idx >= 0) {
      commitFilesChange(files.map((f, i) => (i === idx ? { ...f, content: tpl } : f)));
      setActiveFileIdx(idx);
    } else {
      commitFilesChange([...files, { name: "secrets.h", content: tpl }]);
      setActiveFileIdx(files.length);
    }
    setBannerOk("Updated secrets.h template for target device.");
  }

  return (
    <div className="space-y-3">
      {/* Compact IDE Mode Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            variant={studioMode === "ide" ? "primary" : "secondary"}
            onClick={() => setStudioMode("ide")}
          >
            <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
            Sketch Studio
          </Button>
          <Button
            type="button"
            size="sm"
            variant={studioMode === "webflash" ? "primary" : "secondary"}
            onClick={() => setStudioMode("webflash")}
          >
            <Usb className="h-3.5 w-3.5" aria-hidden="true" />
            Binary USB Flash (.bin)
          </Button>
          <Button
            type="button"
            size="sm"
            variant={studioMode === "arduino_ide" ? "primary" : "secondary"}
            onClick={() => setStudioMode("arduino_ide")}
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Arduino IDE Guide
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="fw-device-select" className="text-xs text-secondary">
            Device:
          </label>
          <select
            id="fw-device-select"
            value={selectedDeviceId}
            onChange={(e) => setSelectedDeviceId(e.target.value)}
            className="h-8 rounded-md border border-border bg-surface px-2 text-xs text-foreground"
          >
            <option value="">Unassigned</option>
            {devices.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {bannerError && (
        <div role="alert" className="flex items-center justify-between gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          <span>{bannerError}</span>
          <button type="button" onClick={() => setBannerError(null)} aria-label="Dismiss error">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      {bannerOk && (
        <div role="status" className="flex items-center justify-between gap-2 rounded-md border border-success/40 bg-success/10 px-3 py-2 text-xs text-success">
          <span>{bannerOk}</span>
          <button type="button" onClick={() => setBannerOk(null)} aria-label="Dismiss message">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {selectedDevice?.hardware_type === "virtual_simulator" && (
        <div role="status" className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-warning">
          <strong>Virtual device selected:</strong> {selectedDevice.name} runs inside FLUX without
          physical ESP32 firmware. Select or register a physical ESP32 device before provisioning
          and flashing hardware.
        </div>
      )}

      {companionConnected &&
        companionStatus &&
        (!companionStatus.esp32CoreInstalled || companionStatus.libraries?.FluxClient === false) && (
          <div role="status" className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-warning">
            {!companionStatus.esp32CoreInstalled
              ? "ESP32 board core (esp32:esp32) not found in Arduino CLI. Run: arduino-cli core install esp32:esp32"
              : "FluxClient library was not detected in your Arduino libraries folder. Install FluxClient 0.1.0 before compiling FLUX sketches."}
          </div>
        )}

      {studioMode === "webflash" && (
        <WebFlashPanel
          deviceId={selectedDevice?.id}
          brokerHost={brokerHost}
          brokerPort={brokerPort}
          mqttUsername={selectedDevice?.mqtt_username}
          onFallbackToArduinoIde={() => setStudioMode("arduino_ide")}
        />
      )}

      {studioMode === "arduino_ide" && (
        <div className="rounded-lg border border-border bg-surface p-5 space-y-3 text-xs text-secondary">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-foreground">
              Arduino IDE + FluxClient 0.1.0
            </h2>
            <Badge variant="warning">Library Manager: Pending Indexing</Badge>
          </div>
          <p>
            Install <strong>PubSubClient 2.8+</strong> and <strong>ArduinoJson 7.x</strong> in Library
            Manager, then add <code className="font-mono text-foreground">FluxClient-0.1.0.zip</code>{" "}
            via <strong>Sketch &rarr; Include Library &rarr; Add .ZIP Library...</strong>.
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <a
              href="https://github.com/hashiiym/FluxClient/archive/refs/tags/0.1.0.zip"
              target="_blank"
              rel="noopener noreferrer"
              className={buttonVariants({ variant: "primary", size: "sm" })}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Download FluxClient 0.1.0 (.zip)
            </a>
            <Link href="/docs" className={buttonVariants({ variant: "secondary", size: "sm" })}>
              Documentation
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      )}

      {studioMode === "ide" && (
        <div className="overflow-hidden rounded-lg border border-border bg-surface">
          {/* IDE Top Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-elevated/40 px-3 py-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setExplorerOpen((o) => !o)}
                aria-label={explorerOpen ? "Collapse file explorer" : "Expand file explorer"}
                className="inline-flex h-8 w-8 items-center justify-center rounded border border-border bg-background text-secondary hover:text-foreground"
              >
                {explorerOpen ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}
              </button>

              <Input
                value={sketchName}
                onChange={(e) => {
                  setSketchName(e.target.value);
                  setDirty(true);
                }}
                aria-label="Sketch name"
                className="h-8 w-36 sm:w-44 text-xs font-medium bg-background"
              />

              <Badge variant={dirty ? "warning" : "default"} className="font-mono text-[10px]">
                {dirty ? "Modified" : activeSketchId ? "Saved" : "Draft"}
              </Badge>

              <select
                aria-label="Select target board"
                value={boardFqbn}
                onChange={(e) => setBoardFqbn(e.target.value as "esp32:esp32:esp32")}
                className="h-8 rounded border border-border bg-background px-2 font-mono text-xs text-foreground"
              >
                <option value="esp32:esp32:esp32">ESP32-WROOM (esp32:esp32:esp32)</option>
              </select>

              <div className="flex items-center gap-1">
                <select
                  aria-label="Select serial port"
                  value={selectedPort}
                  onChange={(e) => setSelectedPort(e.target.value)}
                  className="h-8 max-w-[230px] rounded border border-border bg-background px-2 font-mono text-xs text-foreground"
                >
                  {ports.length === 0 ? (
                    <option value="">
                      {companionConnected ? "No COM port found" : "Pair companion for ports"}
                    </option>
                  ) : (
                    ports.map((p) => (
                      <option key={p.address} value={p.address}>
                        {formatPortOptionLabel(p)}
                      </option>
                    ))
                  )}
                </select>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={!companionConnected || isJobBusy}
                  onClick={() => void refreshPorts(false)}
                  aria-label="Refresh COM ports"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={isJobBusy}
                onClick={() => void runBuild("compile")}
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                {jobStatus === "compiling" ? "Compiling..." : "Verify"}
              </Button>

              <Button
                type="button"
                size="sm"
                disabled={isJobBusy}
                onClick={() => {
                  if (!companionConnected) {
                    setCompanionModalOpen(true);
                    return;
                  }
                  if (!confirmOverwrite) {
                    setUploadConfirmOpen(true);
                    return;
                  }
                  void runBuild("upload");
                }}
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                {jobStatus === "uploading" ? "Uploading..." : "Upload"}
              </Button>

              {isJobBusy && (
                <Button type="button" size="sm" variant="destructive" onClick={() => void cancelBuild()}>
                  <Square className="h-3.5 w-3.5" aria-hidden="true" />
                  Stop
                </Button>
              )}

              <Button
                type="button"
                size="sm"
                variant={companionConnected ? "secondary" : "outline"}
                onClick={() => setCompanionModalOpen(true)}
              >
                <Plug
                  className={cn("h-3.5 w-3.5", companionConnected ? "text-success" : "text-warning")}
                  aria-hidden="true"
                />
                {companionConnected ? "Companion Ready" : "Connect Companion"}
              </Button>
            </div>
          </div>

          {portDiag?.issue && companionConnected && (
            <div className="border-b border-warning/30 bg-warning/10 px-3 py-1.5 text-[11px] text-warning">
              {portDiag.issue.message}
            </div>
          )}

          {/* Middle IDE Workbench: Collapsible Explorer + Code Editor */}
          <div className="flex flex-col md:flex-row min-h-[380px]">
            {explorerOpen && (
              <aside className="w-full shrink-0 border-b border-border bg-background/60 p-3 space-y-4 md:w-56 md:border-b-0 md:border-r text-xs">
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10px] uppercase tracking-wider text-muted">
                      Sketch Files
                    </span>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => void saveSketch(false)}
                        disabled={savingSketch}
                        aria-label="Save sketch"
                        className="rounded p-1 text-secondary hover:bg-elevated hover:text-foreground"
                      >
                        <Save className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        aria-label="Import file"
                        className="rounded p-1 text-secondary hover:bg-elevated hover:text-foreground"
                      >
                        <FolderOpen className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={exportActiveFile}
                        aria-label="Export active file"
                        className="rounded p-1 text-secondary hover:bg-elevated hover:text-foreground"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".ino,.h,.hpp,.cpp,.c"
                    onChange={handleImportFile}
                    className="hidden"
                  />

                  <div className="space-y-0.5">
                    {files.map((f, idx) => (
                      <button
                        key={f.name}
                        type="button"
                        onClick={() => setActiveFileIdx(idx)}
                        className={cn(
                          "flex w-full items-center gap-2 rounded px-2 py-1 text-left font-mono text-[11px]",
                          idx === activeFileIdx
                            ? "bg-elevated font-semibold text-foreground"
                            : "text-secondary hover:bg-elevated/50"
                        )}
                      >
                        <FileCode2 className="h-3 w-3 shrink-0 text-brand" />
                        <span className="truncate">{f.name}</span>
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1 pt-1">
                    <Input
                      value={newTabName}
                      onChange={(e) => setNewTabName(e.target.value)}
                      placeholder="new_tab.h"
                      aria-label="New file tab"
                      className="h-7 font-mono text-[11px]"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      aria-label="Add file tab"
                      onClick={() => {
                        const clean = newTabName.trim();
                        if (!/^[A-Za-z0-9_.-]{1,64}\.(ino|h|hpp|cpp|c)$/i.test(clean)) {
                          setBannerError("Use .ino, .h, .hpp, .cpp, or .c filename.");
                          return;
                        }
                        if (files.some((f) => f.name.toLowerCase() === clean.toLowerCase())) {
                          setBannerError("File already exists.");
                          return;
                        }
                        commitFilesChange([...files, { name: clean, content: "#pragma once\n" }]);
                        setActiveFileIdx(files.length);
                        setNewTabName("");
                      }}
                    >
                      <FilePlus2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>

                  <button
                    type="button"
                    onClick={syncSecretsTemplate}
                    className="mt-1 w-full rounded border border-border px-2 py-1 text-left text-[11px] text-secondary hover:bg-elevated hover:text-foreground"
                  >
                    Insert device secrets.h
                  </button>
                </div>

                <div className="space-y-1 border-t border-border pt-2">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-muted">
                    Examples
                  </span>
                  {examples.map((ex) => (
                    <button
                      key={ex.id}
                      type="button"
                      onClick={() => loadExample(ex.id)}
                      className="block w-full truncate rounded px-2 py-1 text-left text-[11px] text-secondary hover:bg-elevated hover:text-foreground"
                    >
                      {ex.label}
                    </button>
                  ))}
                </div>

                <div className="space-y-1 border-t border-border pt-2">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-muted">
                    Saved Sketches ({sketches.length})
                  </span>
                  {sketches.length === 0 ? (
                    <p className="text-[11px] text-muted">None saved yet.</p>
                  ) : (
                    sketches.map((s) => (
                      <div key={s.id} className="flex items-center justify-between gap-1">
                        <button
                          type="button"
                          onClick={() => loadSavedSketch(s.id)}
                          className={cn(
                            "flex-1 truncate rounded px-2 py-1 text-left text-[11px]",
                            s.id === activeSketchId
                              ? "bg-elevated font-semibold text-foreground"
                              : "text-secondary hover:bg-elevated"
                          )}
                        >
                          {s.name}
                        </button>
                        {s.id === activeSketchId && (
                          <button
                            type="button"
                            onClick={() => void deleteActiveSketch()}
                            aria-label="Delete sketch"
                            className="p-1 text-muted hover:text-destructive"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </aside>
            )}

            {/* Editor Pane */}
            <div className="flex min-w-0 flex-1 flex-col">
              {/* Editor Tab Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-elevated/20 px-2.5 py-1.5">
                <div className="flex flex-wrap items-center gap-1">
                  {files.map((f, idx) => (
                    <button
                      key={f.name}
                      type="button"
                      onClick={() => setActiveFileIdx(idx)}
                      className={cn(
                        "rounded px-2.5 py-1 font-mono text-xs transition-colors",
                        idx === activeFileIdx
                          ? "bg-background font-semibold text-foreground border border-border"
                          : "text-secondary hover:text-foreground"
                      )}
                    >
                      {f.name}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={undoStack.length === 0}
                    onClick={handleUndo}
                    aria-label="Undo"
                  >
                    <Undo2 className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={redoStack.length === 0}
                    onClick={handleRedo}
                    aria-label="Redo"
                  >
                    <Redo2 className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setSyntaxView((s) => !s)}
                  >
                    {syntaxView ? "Edit" : "Highlight"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={savingSketch}
                    onClick={() => void saveSketch(false)}
                  >
                    <Save className="h-3.5 w-3.5" />
                    Save
                  </Button>
                </div>
              </div>

              {/* Line-numbered Code Surface */}
              <div className="flex flex-1 overflow-auto bg-background font-mono text-xs max-h-[420px]">
                <div
                  aria-hidden="true"
                  className="select-none border-r border-border bg-elevated/30 px-2.5 py-3 text-right text-[11px] leading-5 text-muted"
                >
                  {Array.from({ length: lineCount }, (_, i) => (
                    <div key={i}>{i + 1}</div>
                  ))}
                </div>
                {syntaxView ? (
                  <pre className="flex-1 overflow-x-auto p-3 leading-5 text-foreground">
                    {(activeFile?.content ?? "").split("\n").map((line, idx) => (
                      <div key={idx}>{highlightCppLine(line)}</div>
                    ))}
                  </pre>
                ) : (
                  <textarea
                    aria-label={`Code editor for ${activeFile?.name ?? "sketch"}`}
                    spellCheck={false}
                    value={activeFile?.content ?? ""}
                    onChange={(e) => {
                      const val = e.target.value;
                      commitFilesChange(
                        files.map((f, idx) => (idx === activeFileIdx ? { ...f, content: val } : f))
                      );
                    }}
                    className="min-h-[340px] w-full flex-1 resize-none bg-transparent p-3 leading-5 text-foreground focus:outline-none"
                  />
                )}
              </div>
            </div>
          </div>

          {/* Bottom Resizable Dock: Output + Serial Monitor */}
          <div className="border-t border-border bg-background">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-elevated/30 px-3 py-1.5">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setBottomTab("output")}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium",
                    bottomTab === "output"
                      ? "bg-background text-foreground border border-border"
                      : "text-secondary hover:text-foreground"
                  )}
                >
                  Compiler Output
                  {jobStatus !== "idle" && (
                    <Badge
                      variant={
                        jobStatus === "succeeded"
                          ? "success"
                          : jobStatus === "failed"
                            ? "destructive"
                            : jobStatus === "cancelled"
                              ? "warning"
                              : "brand"
                      }
                      className="text-[10px]"
                    >
                      {jobStatus === "compiling"
                        ? "Compiling"
                        : jobStatus === "uploading"
                          ? "Uploading"
                          : jobStatus === "succeeded"
                            ? "Success"
                            : jobStatus === "failed"
                              ? "Failed"
                              : "Cancelled"}
                    </Badge>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setBottomTab("serial")}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium",
                    bottomTab === "serial"
                      ? "bg-background text-foreground border border-border"
                      : "text-secondary hover:text-foreground"
                  )}
                >
                  <Terminal className="h-3.5 w-3.5 text-brand" />
                  Serial Monitor
                  {serialRunning && <span className="h-2 w-2 rounded-full bg-success" />}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                {bottomTab === "serial" && (
                  <>
                    <select
                      aria-label="Serial baud rate"
                      value={baudRate}
                      onChange={(e) => setBaudRate(Number(e.target.value))}
                      className="h-7 rounded border border-border bg-surface px-1.5 font-mono text-[11px]"
                    >
                      {[9600, 19200, 38400, 57600, 115200, 230400, 460800, 921600].map((b) => (
                        <option key={b} value={b}>
                          {b} baud
                        </option>
                      ))}
                    </select>
                    <Button
                      type="button"
                      size="sm"
                      variant={serialRunning ? "destructive" : "secondary"}
                      onClick={() => void toggleSerialMonitor()}
                      className="h-7 text-[11px]"
                    >
                      <Play className="h-3 w-3" />
                      {serialRunning ? "Disconnect" : "Connect"}
                    </Button>
                    <label className="inline-flex items-center gap-1 text-[11px] text-secondary">
                      <input
                        type="checkbox"
                        checked={autoScroll}
                        onChange={(e) => setAutoScroll(e.target.checked)}
                      />
                      Auto-scroll
                    </label>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => void clearSerialMonitor()}
                      className="h-7 text-[11px]"
                    >
                      Clear
                    </Button>
                  </>
                )}
                <div className="hidden sm:flex items-center gap-1 text-[10px] font-mono text-muted">
                  {[160, 210, 300].map((h) => (
                    <button
                      key={h}
                      type="button"
                      onClick={() => setBottomHeight(h)}
                      className={cn(
                        "rounded border px-1.5 py-0.5",
                        bottomHeight === h ? "border-brand text-foreground" : "border-border"
                      )}
                    >
                      {h}px
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {isJobBusy && bottomTab === "output" && (
              <div className="h-1 w-full overflow-hidden bg-elevated">
                <div
                  className="h-full bg-brand transition-[width] duration-200"
                  style={{ width: `${jobProgress}%` }}
                />
              </div>
            )}

            {bottomTab === "output" ? (
              <pre
                ref={outputRef}
                style={{ height: `${bottomHeight}px` }}
                className="overflow-auto p-3 font-mono text-[11px] leading-relaxed text-secondary"
              >
                {compilerLogs.length > 0
                  ? compilerLogs.join("\n")
                  : "Pair local FLUX Companion, select a board and COM port, then click Verify or Upload."}
              </pre>
            ) : (
              <div>
                <pre
                  ref={serialRef}
                  style={{ height: `${Math.max(120, bottomHeight - 40)}px` }}
                  className="overflow-auto p-3 font-mono text-[11px] leading-relaxed text-foreground"
                >
                  {serialLines.length > 0
                    ? serialLines.join("\n")
                    : "Serial monitor disconnected. Select your ESP32 COM port and click Connect."}
                </pre>
                <form
                  onSubmit={sendSerialLine}
                  className="flex items-center gap-2 border-t border-border px-3 py-1.5"
                >
                  <Input
                    value={serialTx}
                    onChange={(e) => setSerialTx(e.target.value)}
                    placeholder="Send line to device..."
                    disabled={!serialRunning}
                    className="h-7 font-mono text-xs"
                  />
                  <Button type="submit" size="sm" variant="secondary" disabled={!serialRunning} className="h-7">
                    Send
                  </Button>
                </form>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Companion Setup & Pairing Dialog */}
      {companionModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label="Connect Local FLUX Companion">
          <div className="w-full max-w-md rounded-lg border border-border bg-surface p-5 shadow-xl space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Settings2 className="h-4 w-4 text-brand" />
                <h3 className="font-display text-base font-semibold text-foreground">
                  Local FLUX Companion
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCompanionModalOpen(false)}
                aria-label="Close companion setup"
                className="text-secondary hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-secondary">
              Runs Arduino CLI on your computer (`127.0.0.1` loopback only). No sketch code ever
              compiles on FLUX cloud servers.
            </p>

            <div className="rounded border border-border bg-background p-2.5 font-mono text-[11px] text-foreground">
              node tools/flux-companion/server.mjs
            </div>

            <form onSubmit={connectCompanion} className="space-y-3">
              <div>
                <label htmlFor="dlg-comp-url" className="mb-1 block font-medium text-secondary">
                  Companion Address
                </label>
                <Input
                  id="dlg-comp-url"
                  value={companionUrl}
                  onChange={(e) => setCompanionUrl(e.target.value)}
                  className="h-8 font-mono text-xs"
                />
              </div>
              <div>
                <label htmlFor="dlg-comp-token" className="mb-1 block font-medium text-secondary">
                  Pairing Token (from terminal)
                </label>
                <Input
                  id="dlg-comp-token"
                  type="password"
                  value={companionToken}
                  onChange={(e) => setCompanionToken(e.target.value)}
                  placeholder="Paste terminal pairing token"
                  autoComplete="off"
                  className="h-8 font-mono text-xs"
                />
              </div>

              {companionStatus && (
                <div className="space-y-1 rounded border border-border bg-background p-2.5 text-[11px]">
                  <div className="flex justify-between">
                    <span>Arduino CLI</span>
                    <Badge variant={companionStatus.cliFound ? "success" : "destructive"}>
                      {companionStatus.cliFound ? "Ready" : "Missing"}
                    </Badge>
                  </div>
                  <div className="flex justify-between">
                    <span>ESP32 Core</span>
                    <Badge variant={companionStatus.esp32CoreInstalled ? "success" : "warning"}>
                      {companionStatus.esp32CoreInstalled ? "Installed" : "Missing"}
                    </Badge>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <Button type="button" size="sm" variant="ghost" onClick={() => setCompanionModalOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" size="sm">
                  Connect &amp; Detect Ports
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Explicit Upload Overwrite Confirmation Dialog */}
      {uploadConfirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label="Confirm firmware upload">
          <div className="w-full max-w-md rounded-lg border border-border bg-surface p-5 shadow-xl space-y-4 text-xs">
            <h3 className="font-display text-base font-semibold text-foreground">
              Confirm Firmware Upload
            </h3>
            <p className="text-secondary">
              This will compile <strong className="text-foreground">{sketchName}</strong> and
              overwrite existing firmware on <strong className="font-mono text-foreground">{selectedPort || "selected port"}</strong>.
              Any active Serial Monitor session on that port will pause during flashing and reconnect automatically afterward.
            </p>
            <label className="flex items-start gap-2 rounded border border-border bg-background p-2.5">
              <input
                type="checkbox"
                checked={confirmOverwrite}
                onChange={(e) => setConfirmOverwrite(e.target.checked)}
                className="mt-0.5"
              />
              <span>I confirm flashing will overwrite existing ESP32-WROOM firmware.</span>
            </label>
            <div className="flex justify-end gap-2">
              <Button type="button" size="sm" variant="ghost" onClick={() => setUploadConfirmOpen(false)}>
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={!confirmOverwrite || !selectedPort}
                onClick={() => void runBuild("upload")}
              >
                <Upload className="h-3.5 w-3.5" />
                Compile &amp; Upload
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
