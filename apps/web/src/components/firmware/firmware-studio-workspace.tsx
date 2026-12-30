"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Code2,
  Download,
  ExternalLink,
  FileCode2,
  FilePlus2,
  FolderOpen,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  Redo2,
  Save,
  Sliders,
  Square,
  Terminal,
  Trash2,
  Undo2,
  Upload,
  Usb,
  X,
} from "lucide-react";
import {
  CLOUD_BUILD_LIMIT_REACHED_MESSAGE,
  type CloudBuildQuotaStatus,
  type CompiledFlashSegment,
} from "@/lib/cloud-compile-types";
import { buildSecretsHeaderTemplate, getBuiltinSketchExamples } from "@/lib/firmware-studio";
import {
  base64ToUint8Array,
  flashEsp32SegmentsViaWebSerial,
  isWebSerialSupported,
  openWebSerialMonitor,
  type WebSerialMonitorHandle,
} from "@/lib/webflash";
import { WebFlashPanel } from "@/components/onboarding/webflash-panel";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type {
  DeviceHardwareMappingRow,
  DeviceRow,
  FirmwareSketchRow,
  SketchFileEntry,
} from "@/types/database";

import { browserBlink, runGpioWorker } from "@/lib/browser-build";
import { fingerprint, localBuild, packageBuild, verifySegments, type BuildArtifact } from "@/lib/build-artifact";

import { LibraryManager } from "./library-manager";
import { buildCpp, cppBlink, cppTelemetry, nativeSensor, splitProject, type Header } from "@/lib/cpp-build";

interface FirmwareStudioWorkspaceProps {
  cppEnabled: boolean;
  accountId: string;
  projectId: string;
  devices: DeviceRow[];
  initialSketches: FirmwareSketchRow[];
  initialMappings?: DeviceHardwareMappingRow[];
  initialDeviceId: string;
  initialExample: string;
  brokerHost: string;
  brokerPort: number;
}

type StudioTab = "quick" | "code" | "arduino_ide";
type BuildStatus = "idle" | "compiling" | "flashing" | "succeeded" | "failed" | "cancelled";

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
    /("(?:[^"\\]|\\.)*"|\b(?:void|bool|int|long|float|double|uint8_t|const|static|return|if|else|for|while|struct|true|false|String|JsonDocument|JsonObject|FluxClient|FluxConfig|Preferences)\b)/g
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
      /^(void|bool|int|long|float|double|uint8_t|const|static|return|if|else|for|while|struct|true|false|String|JsonDocument|JsonObject|FluxClient|FluxConfig|Preferences)$/.test(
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
  accountId, cppEnabled,
  projectId,
  devices,
  initialSketches,
  initialMappings = [],
  initialDeviceId,
  initialExample,
  brokerHost,
  brokerPort,
}: FirmwareStudioWorkspaceProps) {
  const [studioTab, setStudioTab] = useState<StudioTab>("code");
  const [explorerOpen, setExplorerOpen] = useState(true);
  const [flashConfirmOpen, setFlashConfirmOpen] = useState(false);
  const [webSerialReady, setWebSerialReady] = useState<boolean>(false);

  const [selectedDeviceId, setSelectedDeviceId] = useState<string>(initialDeviceId);
  const selectedDevice = useMemo(
    () => devices.find((d) => d.id === selectedDeviceId) ?? null,
    [devices, selectedDeviceId]
  );

  const deviceMappings = useMemo(
    () => initialMappings.filter((m) => m.device_id === selectedDeviceId),
    [initialMappings, selectedDeviceId]
  );

  const examples = useMemo(
    () =>
      [...getBuiltinSketchExamples({
        brokerHost,
        brokerPort,
        deviceId: selectedDevice?.id,
        mqttUsername: selectedDevice?.mqtt_username,
      }), browserBlink, ...(cppEnabled ? [cppBlink, cppTelemetry, nativeSensor] : [])],
    [cppEnabled, brokerHost, brokerPort, selectedDevice?.id, selectedDevice?.mqtt_username]
  );

  const matchedInitialSketch = useMemo(
    () =>
      initialSketches.find((s) => s.device_id === initialDeviceId) ?? initialSketches[0] ?? null,
    [initialDeviceId, initialSketches]
  );

  const defaultEx = examples.find((e) => e.id === initialExample) ?? examples[0]!;
  const [sketches, setSketches] = useState<FirmwareSketchRow[]>(initialSketches);
  const [activeSketchId, setActiveSketchId] = useState<string>(matchedInitialSketch?.id ?? "");
  const [sketchName, setSketchName] = useState<string>(
    matchedInitialSketch?.name ?? defaultEx.label
  );
  const [files, setFiles] = useState<SketchFileEntry[]>(
    matchedInitialSketch && Array.isArray(matchedInitialSketch.files) && matchedInitialSketch.files.length > 0
      ? matchedInitialSketch.files
      : defaultEx.files
  );
  const [activeFileIdx, setActiveFileIdx] = useState<number>(0);
  const [undoStack, setUndoStack] = useState<SketchFileEntry[][]>([]);
  const [redoStack, setRedoStack] = useState<SketchFileEntry[][]>([]);
  const [dirty, setDirty] = useState(false);
  const [newTabName, setNewTabName] = useState("");
  const [syntaxView, setSyntaxView] = useState(false);
  const [savingSketch, setSavingSketch] = useState(false);
  const [boardFqbn, setBoardFqbn] = useState<"esp32:esp32:esp32">("esp32:esp32:esp32");

  // Cloud Compile + Artifact + Quota State
  const [quota, setQuota] = useState<CloudBuildQuotaStatus | null>(null);
  const [buildStatus, setBuildStatus] = useState<BuildStatus>("idle");
  const [buildProgress, setBuildProgress] = useState(0);
  const [compilerLogs, setCompilerLogs] = useState<string[]>([]);
  const [headers, setHeaders] = useState<Header[]>([]);
  const libKey = headers.map(h => h.name).sort().join(",");
  const cppSnapshot = "browser-cpp-v2.0.0/" + libKey;
  const nativeSnapshot = "browser-native-v2/" + libKey;
  const scope = accountId + "/" + projectId;
  const revision = useMemo(() => ({ files, boardFqbn, scope, cppSnapshot }), [files, boardFqbn, scope, cppSnapshot]);
  const [stored, setStored] = useState<{ revision: typeof revision; artifact: BuildArtifact; restored: boolean } | null>(null);
  const compiledArtifact = stored?.revision === revision ? stored.artifact : null;
  const generation = useRef(0);
  useEffect(() => {
    const token = ++generation.current;
    setFlashConfirmOpen(false);
    setBannerOk(null);
    let disposed = false;
    const timer = setTimeout(async () => {
      try {
        const saved = await localBuild(scope);
        if (!saved || saved.fingerprint !== await fingerprint(boardFqbn, files)) return;
        if (saved.snapshotId.startsWith("browser-cpp-") && (!cppEnabled || saved.snapshotId !== cppSnapshot)) return;
        if (saved.snapshotId.startsWith("browser-native-") && (!cppEnabled || saved.snapshotId !== nativeSnapshot)) return;
        await verifySegments(saved.segments);
        if (!disposed && generation.current === token) setStored({revision, artifact: saved, restored: true});
      } catch {
        // Storage is optional. Never enable flashing an unreadable build.
      }
    }, 350);
    return () => { clearTimeout(timer); disposed = true; };
  }, [revision, scope, boardFqbn, files, cppSnapshot, cppEnabled, nativeSnapshot]);
  const [binaryFallbackOpen, setBinaryFallbackOpen] = useState(false);

  // Bottom Panel + Browser Web Serial Monitor
  const [bottomTab, setBottomTab] = useState<"output" | "serial">("output");
  const [bottomHeight, setBottomHeight] = useState<number>(210);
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
  const compileAbortRef = useRef<AbortController | null>(null);
  const serialHandleRef = useRef<WebSerialMonitorHandle | null>(null);

  const activeFile = files[activeFileIdx] ?? files[0]!;
  const lineCount = Math.max(1, (activeFile?.content ?? "").split("\n").length);
  const isBusy = buildStatus === "compiling" || buildStatus === "flashing";

  const loadQuota = useCallback(async () => {
    try {
      const res = await fetch(`/api/v1/projects/${projectId}/firmware/quota`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const json = await res.json();
      if (json.success && json.data) {
        setQuota(json.data as CloudBuildQuotaStatus);
      }
    } catch {
      // Ignore quota probe errors
    }
  }, [projectId]);

  useEffect(() => {
    setWebSerialReady(isWebSerialSupported());
    void loadQuota();
    return () => {
      void serialHandleRef.current?.close();
    };
  }, [loadQuota]);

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

  function commitFilesChange(nextFiles: SketchFileEntry[]) {
    setUndoStack((u) => [...u.slice(-24), files]);
    setRedoStack([]);
    setFiles(nextFiles);
    setDirty(true);
    setStored(null);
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

  async function runCompile(browser?: "gpio" | "cpp" | "native") {
    if (isBusy) return;
    if (!browser && quota && !quota.available) {
      setBannerError(quota.blockedReason || CLOUD_BUILD_LIMIT_REACHED_MESSAGE);
      setBinaryFallbackOpen(true);
      return;
    }

    setBannerError(null);
    setBannerOk(null);
    setBottomTab("output");
    const token = ++generation.current;
    setBuildStatus("compiling");
    setBuildProgress(12);
    setStored(null);
    setCompilerLogs([browser === "native" ? "Compiling and linking native Xtensa code in this browser…" : browser === "cpp" ? "Preparing Clang and building C++ locally. First download about 28 MB…" : browser ? "Building GPIO firmware in this browser…" : "[FLUX Cloud] Submitting sketch to isolated compiler sandbox..."]);

    const ctrl = new AbortController();
    compileAbortRef.current = ctrl;

    const acceptBuild = async (
      art: Pick<BuildArtifact, "snapshotId" | "segments">,
      metrics: Pick<BuildArtifact, "activeCpuMs" | "totalBinaryBytes" | "wallMs">
    ) => {
      await verifySegments(art.segments);
      const artifact = {
        fingerprint: await fingerprint(boardFqbn, files),
        snapshotId: art.snapshotId,
        segments: art.segments,
        totalBinaryBytes: metrics.totalBinaryBytes,
        wallMs: metrics.wallMs,
        activeCpuMs: metrics.activeCpuMs,
      };
      ctrl.signal.throwIfAborted();
      if (token !== generation.current) {
        setBuildStatus("idle");
        setBannerError("Sketch changed during compilation. Build discarded.");
        return;
      }
      setStored({revision, artifact, restored: false});
      void localBuild(scope, artifact).catch(() => setBannerError("Could not save this build locally. Download it before leaving."));
      setBuildStatus("succeeded");
      setBuildProgress(100);
      setBannerOk(
        `Compiled cleanly in ${(metrics.wallMs / 1000).toFixed(1)}s. Click Flash USB to write this binary to your ESP32.`
      );
    };

    try {
      if (browser) {
        const started = performance.now();
        const project = browser !== "gpio" ? splitProject(files, headers) : null;
        if (!project && (files.length !== 1 || !files[0]?.name.toLowerCase().endsWith(".ino"))) {
          throw Error("Browser GPIO needs one .ino file. Use Browser C++ for multi-file sketches.");
        }
        const segments = project
          ? await buildCpp(project.source, project.headers, ctrl.signal, browser === "native")
          : await runGpioWorker(files[0]!.content, ctrl.signal);
        setCompilerLogs(prev => [...prev, "Firmware packaged. Verifying four flash segments…"]);
        await acceptBuild({snapshotId: browser === "native" ? nativeSnapshot : browser === "cpp" ? cppSnapshot : "browser-gpio-v1", segments}, {
          wallMs: performance.now() - started,
          activeCpuMs: 0,
          totalBinaryBytes: segments.reduce((total, part) => total + part.bytes, 0),
        });
        return;
      }
      const res = await fetch(`/api/v1/projects/${projectId}/firmware/compile`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ boardFqbn, files }),
        signal: ctrl.signal,
      });

      if (!res.ok) {
        const json = await res.json().catch(() => null);
        const msg =
          json?.error?.message || `Cloud compilation failed (HTTP ${res.status}).`;
        setBuildStatus("failed");
        setBuildProgress(100);
        setBannerError(msg);
        setCompilerLogs((prev) => [...prev, `[ERROR] ${msg}`]);
        if (res.status === 429) {
          setBinaryFallbackOpen(true);
          void loadQuota();
        }
        return;
      }

      if (!res.body) {
        throw new Error("Compiler response stream unavailable.");
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        if (!value) continue;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";

        for (const raw of lines) {
          if (!raw.trim()) continue;
          let evt: Record<string, unknown>;
          try {
            evt = JSON.parse(raw) as Record<string, unknown>;
          } catch {
            continue;
          }

          if (evt.type === "log" && typeof evt.line === "string") {
            setCompilerLogs((prev) => [...prev.slice(-400), evt.line as string]);
            setBuildProgress((p) => (p < 88 ? p + 3 : p));
          } else if (evt.type === "result") {
            if (evt.success === true && evt.artifact && evt.metrics) {
              const art = evt.artifact as {
                snapshotId: string;
                segments: CompiledFlashSegment[];
              };
              const metrics = evt.metrics as {
                wallMs: number;
                activeCpuMs: number;
                totalBinaryBytes: number;
              };
              await acceptBuild(art, metrics);
            } else {
              const errText =
                typeof evt.error === "string" ? evt.error : "Compilation failed.";
              setBuildStatus(evt.status === "cancelled" ? "cancelled" : "failed");
              setBuildProgress(100);
              setBannerError(errText);
              setCompilerLogs((prev) => [...prev, `[ERROR] ${errText}`]);
            }
          }
        }
      }
      void loadQuota();
    } catch (err) {
      if (ctrl.signal.aborted) {
        setBuildStatus("cancelled");
        setCompilerLogs((prev) => [...prev, "Build cancelled."]);
      } else {
        const msg = err instanceof Error ? err.message : "Build failed.";
        setBuildStatus("failed");
        setBuildProgress(100);
        setBannerError(msg);
        setCompilerLogs((prev) => [...prev, `[ERROR] ${msg}`]);
      }
    } finally {
      compileAbortRef.current = null;
    }
  }

  function cancelCompile() {
    compileAbortRef.current?.abort();
  }

  async function flashCompiledViaWebSerial() {
    if (!compiledArtifact || isBusy) return;
    setFlashConfirmOpen(false);
    setBannerError(null);
    setBannerOk(null);
    setBottomTab("output");
    setBuildStatus("flashing");
    setBuildProgress(5);

    if (serialRunning && serialHandleRef.current) {
      await serialHandleRef.current.close().catch(() => {});
      serialHandleRef.current = null;
      setSerialRunning(false);
    }

    try {
      setCompilerLogs((prev) => [
        ...prev,
        "[USB Flash] Requesting Web Serial access to ESP32-WROOM...",
      ]);
      const segments = compiledArtifact.segments.map((s) => ({
        name: s.name,
        address: s.address,
        bytes: base64ToUint8Array(s.dataBase64),
        expectedSha256: s.sha256,
      }));
      const res = await flashEsp32SegmentsViaWebSerial({
        segments,
        flashMode: "dio",
        flashFreq: "80m",
        flashSize: "4MB",
        callbacks: {
          onLog: (line) => setCompilerLogs((prev) => [...prev.slice(-400), line]),
          onProgress: setBuildProgress,
        },
      });
      setBuildStatus("succeeded");
      setBuildProgress(100);
      setBannerOk(
        `Flashed ${(res.totalBytes / 1024).toFixed(0)} KB to ${res.chipName}. Open Serial Monitor or Quick Setup USB Provisioning next.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "USB flashing failed.";
      setBuildStatus("failed");
      setBuildProgress(100);
      setBannerError(msg);
      setCompilerLogs((prev) => [...prev, `[ERROR] ${msg}`]);
    }
  }

  async function toggleSerialMonitor() {
    setBannerError(null);
    if (serialRunning && serialHandleRef.current) {
      await serialHandleRef.current.close().catch(() => {});
      serialHandleRef.current = null;
      setSerialRunning(false);
      return;
    }
    if (!webSerialReady) {
      setBannerError("Serial Monitor requires Web Serial (desktop Chrome or Edge).");
      return;
    }
    setBottomTab("serial");
    try {
      const handle = await openWebSerialMonitor({
        baudRate,
        onLine: (line) => setSerialLines((prev) => [...prev.slice(-300), line]),
        onError: (msg) => setBannerError(msg),
        onClose: () => {
          serialHandleRef.current = null;
          setSerialRunning(false);
        },
      });
      serialHandleRef.current = handle;
      setSerialRunning(true);
    } catch (err) {
      setSerialRunning(false);
      setBannerError(
        err instanceof Error ? err.message : "Could not open USB serial port."
      );
    }
  }

  async function sendSerialLine(e: React.FormEvent) {
    e.preventDefault();
    if (!serialTx.trim() || !serialHandleRef.current) return;
    const text = serialTx.trim();
    setSerialTx("");
    try {
      await serialHandleRef.current.sendLine(text);
    } catch {
      setBannerError("Failed to write to serial port.");
    }
  }

  async function saveSketch() {
    setSavingSketch(true);
    setBannerError(null);
    try {
      const url = activeSketchId
        ? `/api/v1/projects/${projectId}/sketches/${activeSketchId}`
        : `/api/v1/projects/${projectId}/sketches`;
      const method = activeSketchId ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: sketchName.trim() || "ESP32 Sketch",
          deviceId: selectedDeviceId || null,
          boardFqbn,
          files,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setBannerError(json.error?.message || "Could not save sketch.");
        return;
      }
      const saved = json.data as FirmwareSketchRow;
      setActiveSketchId(saved.id);
      setSketches((prev) => {
        const idx = prev.findIndex((s) => s.id === saved.id);
        return idx >= 0
          ? prev.map((s) => (s.id === saved.id ? saved : s))
          : [saved, ...prev];
      });
      setDirty(false);
      setBannerOk(`Saved "${saved.name}".`);
    } catch {
      setBannerError("Network error while saving sketch.");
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

  function loadExample(exampleId: string) {
    const ex = examples.find((e) => e.id === exampleId);
    if (!ex) return;
    setActiveSketchId("");
    setSketchName(ex.label);
    setFiles(ex.files);
    setActiveFileIdx(0);
    setUndoStack([]);
    setRedoStack([]);
    setDirty(false);
    setStored(null);
    setBannerOk(`Loaded example "${ex.label}".`);
  }

  function loadSavedSketch(sketchId: string) {
    const found = sketches.find((s) => s.id === sketchId);
    if (!found) return;
    setActiveSketchId(found.id);
    setSketchName(found.name);
    setFiles(found.files);
    setActiveFileIdx(0);
    setUndoStack([]);
    setRedoStack([]);
    setDirty(false);
    setStored(null);
  }

  function exportActiveFile() {
    const blob = new Blob([activeFile?.content ?? ""], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = activeFile?.name ?? "flux_sketch.ino";
    a.click();
    URL.revokeObjectURL(url);
  }

  async function downloadPackage() {
    if (!compiledArtifact) return;
    try {
      const zip = await packageBuild(boardFqbn, compiledArtifact);
      const link = document.createElement("a");
      link.href = URL.createObjectURL(new Blob([new Uint8Array(zip)], {type:"application/zip"}));
      link.download = "flux-esp32.zip";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    } catch {
      setBannerError("Could not verify or package the firmware. Recompile before flashing.");
    }
  }

  function downloadCompiledAppBinary() {
    const appSeg = compiledArtifact?.segments.find((s) => s.address === 0x10000);
    if (!appSeg) return;
    const bytes = base64ToUint8Array(appSeg.dataBase64);
    const buf = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(buf).set(bytes);
    const blob = new Blob([buf], { type: "application/octet-stream" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${sketchName.replace(/[^a-zA-Z0-9_-]/g, "_") || "flux_sketch"}.ino.bin`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/\.(ino|h|hpp|cpp|c)$/i.test(file.name)) {
      setBannerError("Only .ino, .h, .hpp, .cpp, or .c files can be imported.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result ?? "");
      const idx = files.findIndex((f) => f.name.toLowerCase() === file.name.toLowerCase());
      if (idx >= 0) {
        commitFilesChange(files.map((f, i) => (i === idx ? { ...f, content } : f)));
        setActiveFileIdx(idx);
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
    setBannerOk("Updated secrets.h placeholder template for local export.");
  }

  const cloudCompileBlocked = Boolean(quota && !quota.available);

  return (
    <div className="space-y-4">
      {/* Top Mode & Target Device Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            variant={studioTab === "quick" ? "primary" : "secondary"}
            onClick={() => setStudioTab("quick")}
          >
            <Usb className="h-3.5 w-3.5" aria-hidden="true" />
            Quick Setup
          </Button>
          <Button
            type="button"
            size="sm"
            variant={studioTab === "code" ? "primary" : "secondary"}
            onClick={() => setStudioTab("code")}
          >
            <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
            Code Studio
          </Button>
          <Button
            type="button"
            size="sm"
            variant={studioTab === "arduino_ide" ? "primary" : "secondary"}
            onClick={() => setStudioTab("arduino_ide")}
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Arduino IDE Export
          </Button>
          <Link
            href={`/app/projects/${projectId}/hardware${selectedDeviceId ? `?deviceId=${selectedDeviceId}` : ""}`}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            <Sliders className="h-3.5 w-3.5" aria-hidden="true" />
            Hardware Builder
          </Link>
          <Link
            href="/docs/firmware-studio/quick-setup"
            className="px-2 text-xs font-medium text-accent-text underline decoration-brand/40 underline-offset-4 hover:decoration-brand"
          >
            Compilation &amp; USB setup
          </Link>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="fw-device-select" className="text-xs text-secondary">
            Device:
          </label>
          <select
            id="fw-device-select"
            value={selectedDeviceId}
            onChange={(e) => setSelectedDeviceId(e.target.value)}
            className="h-8 rounded-md border border-border bg-surface px-2.5 text-xs text-foreground"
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

      {selectedDevice?.hardware_type === "virtual_simulator" && (
        <div role="status" className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-warning">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            <strong>Virtual simulator selected:</strong> {selectedDevice.name} runs virtually without ESP32 firmware. Select or register a physical ESP32 device before flashing.
          </span>
        </div>
      )}

      {cloudCompileBlocked && studioTab === "code" && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-warning/40 bg-warning/10 px-3.5 py-2.5 text-xs text-warning">
          <span>{quota?.blockedReason || CLOUD_BUILD_LIMIT_REACHED_MESSAGE}</span>
          <Button type="button" size="sm" variant="ghost" onClick={() => void loadQuota()}>Recheck</Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setStudioTab("quick")}>Use Quick Setup</Button>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => setBinaryFallbackOpen(true)}
          >
            Flash Precompiled .bin
          </Button>
        </div>
      )}

      {bannerError && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          <div className="flex flex-wrap items-center gap-2">
            <span>{bannerError}</span>
            <Link
              href="/docs/security-and-secrets/why-cloud-compilation-rejects-passwords"
              className="font-medium underline underline-offset-4"
            >
              Understanding secrets guide &rarr;
            </Link>
          </div>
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

      {/* QUICK SETUP WORKFLOW */}
      {studioTab === "quick" && (
        <div className="space-y-4">
          {deviceMappings.length > 0 ? (
            <div className="rounded-lg border border-border bg-surface p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-foreground">
                  Assigned GPIO Wiring Guide ({selectedDevice?.name})
                </h2>
                <Link
                  href={`/app/projects/${projectId}/hardware?deviceId=${selectedDeviceId}`}
                  className="text-xs font-medium text-brand hover:underline"
                >
                  Edit pin map
                </Link>
              </div>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4 text-xs">
                {deviceMappings.map((m) => (
                  <div key={m.id} className="rounded border border-border bg-background p-2.5">
                    <p className="font-medium text-foreground">{m.display_name}</p>
                    <p className="mt-0.5 font-mono text-[11px] text-secondary">
                      {(Array.isArray(m.pins) && m.pins.length > 0
                        ? m.pins
                        : [m.gpio_pin ?? 2]
                      )
                        .map((p) => `GPIO ${p}`)
                        .join(", ")}
                      {" · "}
                      {m.channel_key}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface p-4 text-xs">
              <div>
                <p className="font-medium text-foreground">Need custom GPIO pins or multiple relays?</p>
                <p className="text-secondary">
                  Configure relays, LEDs, and sensors visually first, or use the ready-made universal firmware below.
                </p>
              </div>
              <Link
                href={`/app/projects/${projectId}/hardware${selectedDeviceId ? `?deviceId=${selectedDeviceId}` : ""}`}
                className={buttonVariants({ variant: "secondary", size: "sm" })}
              >
                Open Hardware Builder
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          )}

          <WebFlashPanel
            deviceId={selectedDevice?.id}
            brokerHost={brokerHost}
            brokerPort={brokerPort}
            mqttUsername={selectedDevice?.mqtt_username}
            onFallbackToArduinoIde={() => setStudioTab("arduino_ide")}
          />

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface px-4 py-3 text-xs">
            <span className="text-secondary">
              Once Wi-Fi and MQTTS connect over USB, open your project dashboards or device page to verify live telemetry.
            </span>
            <Link
              href={`/app/projects/${projectId}/dashboards`}
              className={buttonVariants({ variant: "secondary", size: "sm" })}
            >
              Open Dashboards
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      )}

      {/* ARDUINO IDE FALLBACK */}
      {studioTab === "arduino_ide" && (
        <div className="rounded-lg border border-border bg-surface p-5 space-y-3 text-xs text-secondary">
          <h2 className="font-display text-base font-semibold text-foreground">
            Arduino IDE + FluxClient 0.1.0
          </h2>
          <p>
            Export your sketch from Code Studio along with <code className="font-mono text-foreground">secrets.h</code>. Install{" "}
            <strong className="text-foreground">PubSubClient 2.8+</strong> and{" "}
            <strong className="text-foreground">ArduinoJson 7.x</strong> in Arduino IDE Library Manager, then add{" "}
            <code className="font-mono text-foreground">FluxClient-0.1.0.zip</code> via{" "}
            <strong className="text-foreground">Sketch &rarr; Include Library &rarr; Add .ZIP Library</strong>.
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

      {/* CODE STUDIO (COMPANION-FREE CLOUD IDE) */}
      {studioTab === "code" && (
        <div className="overflow-hidden rounded-lg border border-border bg-surface">
          {/* Compact Top Toolbar */}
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

              {quota && (
                <span
                  className="hidden lg:inline font-mono text-[11px] text-muted"
                  title="Cloud compile daily and monthly usage"
                >
                  Cloud builds: {quota.userTodayCount}/{quota.userDailyLimit} today
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {cppEnabled && <Button type="button" size="sm" disabled={isBusy} onClick={() => void runCompile("cpp")}>
                Build C++ in Browser
              </Button>}
              {cppEnabled && <Button type="button" variant="secondary" size="sm" disabled={isBusy} onClick={() => void runCompile("native")}>
                Build Native · Alpha
              </Button>}
              <Button type="button" variant="secondary" size="sm" disabled={isBusy} onClick={() => void runCompile("gpio")}>
                Build GPIO in Browser
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={isBusy || cloudCompileBlocked}
                onClick={() => void runCompile()}
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                Cloud Compile
              </Button>

              {buildStatus === "compiling" && (
                <Button type="button" size="sm" variant="destructive" onClick={cancelCompile}>
                  <Square className="h-3.5 w-3.5" aria-hidden="true" />
                  Cancel
                </Button>
              )}

              <Button
                type="button"
                size="sm"
                disabled={isBusy || (!compiledArtifact && !cloudCompileBlocked)}
                title={
                  compiledArtifact
                    ? "Flash compiled ESP32 binary via Web Serial"
                    : "Compile first or click Flash .bin for precompiled firmware"
                }
                onClick={() => {
                  if (!compiledArtifact) {
                    setBinaryFallbackOpen(true);
                    return;
                  }
                  setFlashConfirmOpen(true);
                }}
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                {buildStatus === "flashing" ? "Flashing..." : "Flash USB"}
              </Button>

              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setBinaryFallbackOpen(true)}
              >
                Flash .bin
              </Button>
            </div>
          </div>

          {cppEnabled && <>
            <div className="border-b border-border px-3 py-2 text-xs">
              <button type="button" className="mr-2 text-brand underline" disabled={isBusy} onClick={() => {
                if (!dirty || window.confirm("Replace unsaved changes with C++ Blink?")) loadExample(cppBlink.id);
              }}>Try C++ Blink</button>
              <button type="button" className="mr-2 text-brand underline" disabled={isBusy} onClick={() => {
                if (!dirty || window.confirm("Replace unsaved changes with Native sensor calibration?")) loadExample(nativeSensor.id);
              }}>Try native sensor calibration</button>
              <button type="button" className="mr-2 text-brand underline" disabled={isBusy} onClick={() => {
                if (!dirty || window.confirm("Replace unsaved changes with Wi-Fi telemetry?")) loadExample(cppTelemetry.id);
              }}>Try Wi-Fi telemetry</button>
              ESP32-WROOM beta · 28 MB first download · One .ino plus portable C/C++ files.
              For FLUX MQTT, flash here and use Configure Device Over USB in Quick Setup. Skip the firmware flash there.
              Keep passwords out of sketch files.
              <p className="mt-1 text-secondary">Native alpha supports float, double, 64-bit integers and basic Wire, SPI and PWM on ESP32-WROOM.
                Use Browser C++ for unsupported instructions. Only flash trusted code.</p>
            </div>
            <LibraryManager account={accountId} headers={headers} update={setHeaders} busy={isBusy} importSources={sources => {
              const next = [...files, ...sources];
              if (next.length > 12) throw Error("A project can have up to 12 files.");
              splitProject(next, headers);
              commitFilesChange(next);
            }} include={name => {
              const line = "#include <" + name + ">";
              const main = files.findIndex(f => /\.ino$/i.test(f.name));
              if (main < 0) return setBannerError("Open a .ino sketch first.");
              if (!files[main]!.content.includes(line)) commitFilesChange(files.map((file, i) =>
                i !== main ? file : {...file, content: line + "\n" + file.content}));
              setActiveFileIdx(main);
            }} />
          </>}
          {/* Security reminder on custom sketches */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-background/60 px-3 py-1.5 text-[11px] text-secondary">
            <span>
              <button type="button" className="text-brand underline" disabled={isBusy}
                onClick={() => {
                  if (!dirty || window.confirm("Replace unsaved changes with the Blink example?")) loadExample(browserBlink.id);
                }}>Try Browser Blink</button>
              {" "}for one .ino with output pins, delays and serial prints. Wi-Fi &amp; MQTT secrets are excluded from builds — provision compatible firmware locally in <strong>Quick Setup</strong> over USB.
            </span>
            {compiledArtifact && (
              <div className="flex flex-wrap items-center gap-3">
              <span>{compiledArtifact.snapshotId.startsWith("browser-native-") ? "Native Xtensa" : compiledArtifact.snapshotId.startsWith("browser-cpp-") ? "Browser C++" : compiledArtifact.snapshotId === "browser-gpio-v1" ? "Browser GPIO" : "Cloud build"}</span>
              {stored?.restored && <span role="status">Restored local build · {compiledArtifact.snapshotId.slice(-8)}</span>}
              <button type="button" className="text-brand hover:underline" onClick={downloadPackage}>Full flash ZIP</button>
              <button type="button" onClick={async () => {
                try { await localBuild(scope, null); setStored(null); }
                catch { setBannerError("Could not clear saved firmware."); }
              }}>Forget build</button>
              <button
                type="button"
                onClick={downloadCompiledAppBinary}
                className="inline-flex items-center gap-1 font-mono text-brand hover:underline"
              >
                <Download className="h-3 w-3" aria-hidden="true" />
                App only .bin (0x10000)
              </button>
              </div>
            )}
          </div>

          {/* Middle IDE Workbench: Explorer + Editor */}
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
                        onClick={() => void saveSketch()}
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
                    Insert secrets.h template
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
                    onClick={() => void saveSketch()}
                  >
                    <Save className="h-3.5 w-3.5" />
                    Save
                  </Button>
                </div>
              </div>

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

          {/* Bottom Resizable Panel: Output + Serial Monitor */}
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
                  Output
                  {buildStatus !== "idle" && (
                    <Badge
                      variant={
                        buildStatus === "succeeded"
                          ? "success"
                          : buildStatus === "failed"
                            ? "destructive"
                            : buildStatus === "cancelled"
                              ? "warning"
                              : "brand"
                      }
                      className="text-[10px]"
                    >
                      {buildStatus === "compiling"
                        ? "Compiling"
                        : buildStatus === "flashing"
                          ? "Flashing"
                          : buildStatus === "succeeded"
                            ? "Ready"
                            : buildStatus === "failed"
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
                      {serialRunning ? "Disconnect" : "Connect USB"}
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
                      onClick={() => setSerialLines([])}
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

            {isBusy && bottomTab === "output" && (
              <div className="h-1 w-full overflow-hidden bg-elevated">
                <div
                  className="h-full bg-brand transition-[width] duration-200"
                  style={{ width: `${buildProgress}%` }}
                />
              </div>
            )}

            {bottomTab === "output" ? (
              <div style={{ height: `${bottomHeight}px` }} className="overflow-auto p-3 font-mono text-[11px] leading-relaxed text-secondary">
                {compilerLogs.length > 0 ? (
                  <pre ref={outputRef} className="whitespace-pre-wrap break-words">
                    {compilerLogs.join("\n")}
                  </pre>
                ) : (
                  <p>
                    Choose a build option, then use <strong>Flash USB</strong> to write verified firmware to your ESP32.
                  </p>
                )}

                {compiledArtifact && (
                  <div className="mt-3 rounded border border-border bg-surface p-2.5 text-[11px]">
                    <div className="mb-1.5 flex items-center gap-1.5 font-sans text-xs font-medium text-foreground">
                      <CheckCircle2 className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                      Compiled Flash Segments ({(compiledArtifact.totalBinaryBytes / 1024).toFixed(0)} KB total)
                    </div>
                    <div className="grid gap-1 sm:grid-cols-2">
                      {compiledArtifact.segments.map((seg) => (
                        <div key={seg.addressHex} className="text-muted">
                          <span className="text-foreground">{seg.addressHex}</span> · {seg.name} (
                          {(seg.bytes / 1024).toFixed(1)} KB) · sha256:{seg.sha256.slice(0, 10)}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div>
                <pre
                  ref={serialRef}
                  style={{ height: `${Math.max(120, bottomHeight - 40)}px` }}
                  className="overflow-auto p-3 font-mono text-[11px] leading-relaxed text-foreground"
                >
                  {serialLines.length > 0
                    ? serialLines.join("\n")
                    : webSerialReady
                      ? "Serial Monitor disconnected. Click Connect USB and authorize your ESP32 COM port."
                      : "Web Serial is unavailable in this browser. Open FLUX in desktop Chrome or Edge for browser USB Serial Monitor."}
                </pre>
                <form
                  onSubmit={sendSerialLine}
                  className="flex items-center gap-2 border-t border-border px-3 py-1.5"
                >
                  <Input
                    value={serialTx}
                    onChange={(e) => setSerialTx(e.target.value)}
                    placeholder="Send line to ESP32..."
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

      {/* Explicit Flash Confirmation Modal */}
      {flashConfirmOpen && compiledArtifact && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm USB Flash Overwrite"
        >
          <div className="w-full max-w-md rounded-lg border border-border bg-surface p-5 shadow-xl space-y-4 text-xs">
            <h3 className="font-display text-base font-semibold text-foreground">
              Confirm ESP32 Flash Overwrite
            </h3>
            <p className="text-secondary">
              This will write <strong className="text-foreground">{compiledArtifact.segments.length} compiled flash regions</strong> (
              <code className="font-mono text-foreground">{(compiledArtifact.totalBinaryBytes / 1024).toFixed(0)} KB</code>) to your connected ESP32-WROOM over USB Serial. Any active Serial Monitor connection will disconnect cleanly first.
            </p>
            <div className="flex justify-end gap-2">
              <Button type="button" size="sm" variant="secondary" onClick={() => setFlashConfirmOpen(false)}>
                Cancel
              </Button>
              <Button type="button" size="sm" onClick={() => void flashCompiledViaWebSerial()}>
                Authorize USB &amp; Flash
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Fallback Compiled Binary Flash Modal (always works even when cloud quota hit) */}
      {binaryFallbackOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Flash Precompiled Binary"
        >
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-lg border border-border bg-surface p-5 shadow-xl space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-foreground">
                Flash Precompiled Firmware (.bin)
              </h3>
              <button
                type="button"
                onClick={() => setBinaryFallbackOpen(false)}
                aria-label="Close binary flasher"
                className="text-secondary hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <WebFlashPanel
              mode="flash_only"
              deviceId={selectedDevice?.id}
              brokerHost={brokerHost}
              brokerPort={brokerPort}
              mqttUsername={selectedDevice?.mqtt_username}
              onFallbackToArduinoIde={() => {
                setBinaryFallbackOpen(false);
                setStudioTab("arduino_ide");
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
