import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import {
  ALLOWED_BAUD_RATES,
  APPROVED_FQBNS,
  DEFAULT_COMPILE_TIMEOUT_MS,
  DEFAULT_UPLOAD_TIMEOUT_MS,
  buildCompileArgs,
  buildUploadArgs,
  clampTimeoutMs,
  classifyCompanionError,
  detectArduinoCliPath,
  isAllowedOrigin,
  isLoopbackAddress,
  maskCompanionSecrets,
  mergeAndRankSerialPorts,
  validateCompilePayload,
  validateSerialPort,
  validateUploadPayload,
  verifyCompanionToken,
} from "./companion-core.mjs";

const execFileAsync = promisify(execFile);

const HOST = "127.0.0.1";
const PORT = Number(process.env.FLUX_COMPANION_PORT || 41935);
const EXTRA_ORIGINS = (process.env.FLUX_COMPANION_ORIGINS || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
const SESSION_TOKEN =
  process.env.FLUX_COMPANION_TOKEN?.trim() || crypto.randomBytes(24).toString("hex");
const ARDUINO_CLI = detectArduinoCliPath();
const COMPILE_TIMEOUT_MS = clampTimeoutMs(
  process.env.FLUX_COMPILE_TIMEOUT_MS,
  DEFAULT_COMPILE_TIMEOUT_MS
);
const UPLOAD_TIMEOUT_MS = clampTimeoutMs(
  process.env.FLUX_UPLOAD_TIMEOUT_MS,
  DEFAULT_UPLOAD_TIMEOUT_MS
);

const jobs = new Map();
let activeJobId = null;
let inFlightPortsPromise = null;
let cachedPortsResponse = null;
let cachedStatusResponse = null;
let cachedStatusFetchedAt = 0;

let activeSerial = {
  proc: null,
  port: null,
  baudRate: 115200,
  running: false,
  lines: [],
  error: null,
  errorCode: null,
};

function isJobBusy(job) {
  return job && (job.status === "compiling" || job.status === "uploading");
}

function getActiveJob() {
  if (!activeJobId) return null;
  const j = jobs.get(activeJobId);
  return isJobBusy(j) ? j : null;
}

function sendJson(res, status, body, origin) {
  const headers = {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
  };
  if (origin && isAllowedOrigin(origin, EXTRA_ORIGINS)) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Private-Network"] = "true";
    headers["Vary"] = "Origin";
  }
  res.writeHead(status, headers);
  res.end(JSON.stringify(body));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    let bytes = 0;
    req.on("data", (chunk) => {
      bytes += chunk.length;
      if (bytes > 262144) {
        reject(new Error("Payload exceeds 256 KB limit."));
        req.destroy();
        return;
      }
      raw += chunk.toString("utf8");
    });
    req.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error("Invalid JSON payload."));
      }
    });
    req.on("error", reject);
  });
}

function killProcessTree(proc) {
  if (!proc || proc.killed) return;
  if (process.platform === "win32" && proc.pid) {
    spawn("taskkill.exe", ["/PID", String(proc.pid), "/T", "/F"], { shell: false });
    return;
  }
  try {
    proc.kill("SIGTERM");
  } catch {
    // Ignore
  }
}

async function getToolingStatusAsync(forceRefresh = false) {
  if (!forceRefresh && cachedStatusResponse && Date.now() - cachedStatusFetchedAt < 60000) {
    return cachedStatusResponse;
  }
  try {
    const [verRes, coreRes, libRes] = await Promise.all([
      execFileAsync(ARDUINO_CLI, ["version"], { encoding: "utf8", timeout: 10000 }),
      execFileAsync(ARDUINO_CLI, ["core", "list", "--format", "json"], {
        encoding: "utf8",
        timeout: 15000,
      }),
      execFileAsync(ARDUINO_CLI, ["lib", "list", "--format", "json"], {
        encoding: "utf8",
        timeout: 15000,
      }),
    ]);

    const coresJson = JSON.parse(coreRes.stdout);
    const coreList = Array.isArray(coresJson.platforms)
      ? coresJson.platforms
      : Array.isArray(coresJson)
        ? coresJson
        : [];
    const esp32Core = coreList.some((c) => c?.id === "esp32:esp32" || c?.ID === "esp32:esp32");

    const libsJson = JSON.parse(libRes.stdout);
    const libList = Array.isArray(libsJson.installed_libraries)
      ? libsJson.installed_libraries
      : Array.isArray(libsJson)
        ? libsJson
        : [];
    const libNames = new Set(libList.map((l) => l?.library?.name || l?.Name).filter(Boolean));

    const result = {
      cliFound: true,
      cliPath: ARDUINO_CLI,
      cliVersion: verRes.stdout.trim().split(/\r?\n/)[0],
      approvedBoards: APPROVED_FQBNS,
      esp32CoreInstalled: esp32Core,
      libraries: {
        FluxClient: libNames.has("FluxClient"),
        PubSubClient: libNames.has("PubSubClient"),
        ArduinoJson: libNames.has("ArduinoJson"),
      },
    };
    cachedStatusResponse = result;
    cachedStatusFetchedAt = Date.now();
    return result;
  } catch (err) {
    const classified = classifyCompanionError(err instanceof Error ? err.message : "");
    return {
      cliFound: false,
      cliPath: ARDUINO_CLI,
      cliVersion: null,
      approvedBoards: APPROVED_FQBNS,
      esp32CoreInstalled: false,
      libraries: { FluxClient: false, PubSubClient: false, ArduinoJson: false },
      errorCode: classified.code,
      error: classified.message,
    };
  }
}

async function listSerialPortsWithDiagnosticsAsync(includeDeepCli = false) {
  if (getActiveJob()) {
    if (cachedPortsResponse) {
      return {
        ...cachedPortsResponse,
        diagnostics: { ...cachedPortsResponse.diagnostics, suspendedDuringJob: true },
      };
    }
    return {
      ports: [],
      diagnostics: {
        totalPorts: 0,
        usbAdapterCount: 0,
        bluetoothPortCount: 0,
        suspendedDuringJob: true,
        issue: null,
      },
    };
  }

  if (inFlightPortsPromise) {
    return inFlightPortsPromise;
  }

  inFlightPortsPromise = (async () => {
    let cliDetected = [];
    let cliBoardListOk = false;
    const netPorts = [];
    let pnpDevices = [];

    const winTask =
      process.platform === "win32"
        ? execFileAsync(
            "powershell.exe",
            [
              "-NoProfile",
              "-Command",
              [
                "$n = [System.IO.Ports.SerialPort]::GetPortNames()",
                "$p = Get-CimInstance Win32_PnPEntity -Filter \"Caption LIKE '%(COM%'\" | Select-Object Name, DeviceID",
                "[pscustomobject]@{ net = @($n); pnp = @($p) } | ConvertTo-Json -Compress -Depth 3",
              ].join("; "),
            ],
            { encoding: "utf8", timeout: 10000 }
          )
            .then((res) => {
              const parsed = JSON.parse(res.stdout);
              if (Array.isArray(parsed.net)) netPorts.push(...parsed.net);
              else if (typeof parsed.net === "string") netPorts.push(parsed.net);
              if (Array.isArray(parsed.pnp)) pnpDevices = parsed.pnp;
              else if (parsed.pnp && typeof parsed.pnp === "object") pnpDevices = [parsed.pnp];
            })
            .catch(() => {})
        : Promise.resolve();

    // Only invoke slow `arduino-cli board list` on non-Windows or explicit ?deep=1;
    // on Windows fast Win32_PnPEntity + SerialPort finishes in ~1.1s without serial-discovery timeout.
    const cliTask =
      process.platform !== "win32" || includeDeepCli
        ? execFileAsync(ARDUINO_CLI, ["board", "list", "--format", "json"], {
            encoding: "utf8",
            timeout: 16000,
          })
            .then((res) => {
              const parsed = JSON.parse(res.stdout);
              cliDetected = Array.isArray(parsed.detected_ports)
                ? parsed.detected_ports
                : Array.isArray(parsed)
                  ? parsed
                  : [];
              cliBoardListOk = true;
            })
            .catch(() => {})
        : Promise.resolve();

    await Promise.all([winTask, cliTask]);

    const ports = mergeAndRankSerialPorts({ cliDetected, netPorts, pnpDevices });
    const usbCount = ports.filter((p) => p.isUsb && !p.isBluetooth).length;
    const bluetoothCount = ports.filter((p) => p.isBluetooth).length;

    let diagnostic = null;
    if (ports.length === 0) {
      diagnostic = {
        code: "NO_PORT_DETECTED",
        message:
          "No serial ports detected. Check USB data cable, board power LED, and CP210x/CH340 driver.",
      };
    } else if (usbCount === 0 && bluetoothCount > 0) {
      diagnostic = {
        code: "USB_DRIVER_MISSING",
        message:
          "Only Bluetooth serial links detected (no USB-UART adapter). Connect ESP32 via a data USB cable or install CP210x/CH340 drivers.",
      };
    }

    const result = {
      ports,
      diagnostics: {
        cliBoardListOk,
        totalPorts: ports.length,
        usbAdapterCount: usbCount,
        bluetoothPortCount: bluetoothCount,
        suspendedDuringJob: false,
        issue: diagnostic,
      },
    };
    cachedPortsResponse = result;
    return result;
  })().finally(() => {
    inFlightPortsPromise = null;
  });

  return inFlightPortsPromise;
}

function stopSerialMonitor() {
  return new Promise((resolve) => {
    if (!activeSerial.proc) {
      activeSerial.running = false;
      activeSerial.port = null;
      resolve();
      return;
    }
    const proc = activeSerial.proc;
    try {
      proc.stdin.write("__FLUX_CLOSE__\n");
    } catch {
      // Ignore
    }
    const forceKill = setTimeout(() => {
      killProcessTree(proc);
      activeSerial.proc = null;
      activeSerial.running = false;
      activeSerial.port = null;
      resolve();
    }, 350);
    proc.once("close", () => {
      clearTimeout(forceKill);
      activeSerial.proc = null;
      activeSerial.running = false;
      activeSerial.port = null;
      setTimeout(resolve, 200);
    });
  });
}

function startSerialMonitor(port, baudRate) {
  return new Promise(async (resolve) => {
    await stopSerialMonitor();
    if (process.platform !== "win32") {
      activeSerial = {
        proc: null,
        port,
        baudRate,
        running: false,
        lines: [],
        errorCode: "UNSUPPORTED_OS",
        error:
          "Serial Monitor in local companion currently supports Windows COM ports; use Browser USB fallback.",
      };
      resolve({ ok: false, status: 400, error: activeSerial.error, code: activeSerial.errorCode });
      return;
    }

    const psScript = [
      `$ErrorActionPreference = 'Stop'`,
      `$sp = New-Object System.IO.Ports.SerialPort '${port}', ${baudRate}, 'None', 8, 'One'`,
      `$sp.ReadTimeout = 250`,
      `$sp.DtrEnable = $false`,
      `$sp.RtsEnable = $false`,
      `$sp.Open()`,
      `[Console]::Out.WriteLine('[FLUX-SERIAL] Connected ${port} @ ${baudRate} baud')`,
      `[Console]::Out.Flush()`,
      `try { while ($sp.IsOpen) { try { $line = $sp.ReadLine(); if ($line) { [Console]::Out.WriteLine($line); [Console]::Out.Flush() } } catch [TimeoutException] {} if ([Console]::In.Peek() -ge 0) { $tx = [Console]::In.ReadLine(); if ($tx -eq '__FLUX_CLOSE__') { break }; $sp.WriteLine($tx) } } } finally { if ($sp.IsOpen) { $sp.Close() } }`,
    ].join("; ");

    const proc = spawn("powershell.exe", ["-NoProfile", "-Command", psScript], { shell: false });
    activeSerial = {
      proc,
      port,
      baudRate,
      running: true,
      lines: [],
      error: null,
      errorCode: null,
    };

    let settled = false;
    let firstStderr = "";

    const settle = (resObj) => {
      if (settled) return;
      settled = true;
      resolve(resObj);
    };

    const pushLine = (raw) => {
      const clean = maskCompanionSecrets(raw.replace(/\r/g, ""));
      if (!clean) return;
      activeSerial.lines.push(`[${new Date().toISOString().slice(11, 19)}] ${clean}`);
      if (activeSerial.lines.length > 400) activeSerial.lines = activeSerial.lines.slice(-400);
    };

    proc.stdout.on("data", (chunk) => {
      const text = chunk.toString("utf8");
      for (const line of text.split(/\r?\n/)) {
        if (!line) continue;
        pushLine(line);
        if (line.includes("[FLUX-SERIAL] Connected")) {
          settle({ ok: true });
        }
      }
    });

    proc.stderr.on("data", (chunk) => {
      const text = chunk.toString("utf8");
      firstStderr += text;
      for (const line of text.split(/\r?\n/)) {
        if (line.trim()) pushLine(`[ERROR] ${line}`);
      }
    });

    proc.on("close", () => {
      activeSerial.running = false;
      activeSerial.proc = null;
      if (!settled) {
        const classified = classifyCompanionError(firstStderr);
        activeSerial.error = classified.message;
        activeSerial.errorCode = classified.code;
        settle({ ok: false, status: 409, error: classified.message, code: classified.code });
      }
    });

    setTimeout(() => settle({ ok: true }), 1800);
  });
}

function createTempSketchWorkspace(files) {
  const root = path.join(os.tmpdir(), "flux-studio-workspace");
  fs.rmSync(root, { recursive: true, force: true });
  const sketchName = "flux_sketch";
  const sketchDir = path.join(root, sketchName);
  const outDir = path.join(root, "build");
  fs.mkdirSync(sketchDir, { recursive: true });
  fs.mkdirSync(outDir, { recursive: true });

  const inoFiles = files.filter((f) => f.name.toLowerCase().endsWith(".ino"));
  const primaryIno = inoFiles[0];

  for (const f of files) {
    const targetName = f === primaryIno ? `${sketchName}.ino` : path.basename(f.name);
    const resolved = path.resolve(sketchDir, targetName);
    if (!resolved.startsWith(path.resolve(sketchDir))) {
      throw new Error("Path containment violation.");
    }
    fs.writeFileSync(resolved, f.content, "utf8");
  }

  return { root, sketchDir, outDir };
}

async function startBuildJob({ mode, fqbn, files, port }) {
  const existing = getActiveJob();
  if (existing) {
    return { conflict: true, activeJobId: existing.id };
  }

  const jobId = crypto.randomUUID();
  let workspace;
  try {
    workspace = createTempSketchWorkspace(files);
  } catch (err) {
    const failedJob = {
      id: jobId,
      mode,
      status: "failed",
      progress: 100,
      logs: [err instanceof Error ? err.message : "Failed to initialize build workspace."],
      exitCode: 1,
      errorCode: "WORKSPACE_ERROR",
      resumeSerial: null,
      proc: null,
      timeoutHandle: null,
    };
    jobs.set(jobId, failedJob);
    return { conflict: false, job: failedJob };
  }

  let resumeSerial = null;
  if (mode === "upload" && activeSerial.running && activeSerial.port === port) {
    resumeSerial = { port: activeSerial.port, baudRate: activeSerial.baudRate };
    await stopSerialMonitor();
  }

  const job = {
    id: jobId,
    mode,
    status: "compiling",
    progress: 8,
    logs: [
      `[FLUX Companion] Compiling ${fqbn} in ${workspace.sketchDir}${port ? ` (target port: ${port})` : ""}...`,
      ...(resumeSerial ? [`[FLUX Companion] Paused Serial Monitor on ${port} for upload.`] : []),
    ],
    exitCode: null,
    errorCode: null,
    error: null,
    resumeSerial,
    proc: null,
    timeoutHandle: null,
    heartbeatHandle: null,
  };
  jobs.set(jobId, job);
  activeJobId = jobId;

  const buildCacheDir = path.join(
    os.tmpdir(),
    "flux-studio-build-cache",
    fqbn.replace(/[^a-z0-9_-]/gi, "_")
  );
  fs.mkdirSync(buildCacheDir, { recursive: true });

  const cleanup = () => {
    if (job.timeoutHandle) {
      clearTimeout(job.timeoutHandle);
      job.timeoutHandle = null;
    }
    if (job.heartbeatHandle) {
      clearInterval(job.heartbeatHandle);
      job.heartbeatHandle = null;
    }
    if (activeJobId === job.id) activeJobId = null;
    try {
      fs.rmSync(workspace.root, { recursive: true, force: true });
    } catch {
      // Ignore cleanup race on Windows
    }
  };

  const runStage = (stageName, stageTimeoutMs, cmdArgs, nextOnZero) => {
    job.status = stageName;
    const proc = spawn(ARDUINO_CLI, cmdArgs, { shell: false });
    job.proc = proc;

    const stageStartedAt = Date.now();
    if (job.heartbeatHandle) clearInterval(job.heartbeatHandle);
    job.heartbeatHandle = setInterval(() => {
      if (!isJobBusy(job)) return;
      const elapsedSec = Math.round((Date.now() - stageStartedAt) / 1000);
      job.logs.push(`[FLUX Companion] Still ${stageName} (${elapsedSec}s elapsed)...`);
      if (job.logs.length > 500) job.logs = job.logs.slice(-500);
      if (stageName === "compiling" && job.progress < (nextOnZero ? 58 : 88)) {
        job.progress += 4;
      } else if (stageName === "uploading" && job.progress < 94) {
        job.progress += 4;
      }
    }, 10000);

    if (job.timeoutHandle) clearTimeout(job.timeoutHandle);
    job.timeoutHandle = setTimeout(() => {
      if (!isJobBusy(job)) return;
      const timeoutMsg = `${stageName} timed out after ${Math.round(stageTimeoutMs / 1000)}s and was terminated.`;
      job.logs.push(`[ERROR] ${timeoutMsg}`);
      job.status = "failed";
      job.errorCode = "TIMEOUT";
      job.error = timeoutMsg;
      job.exitCode = 124;
      job.progress = 100;
      killProcessTree(proc);
      cleanup();
    }, stageTimeoutMs);

    const pushOutput = (chunk) => {
      for (const rawLine of chunk.toString("utf8").split(/\r?\n/)) {
        const line = maskCompanionSecrets(rawLine);
        if (!line.trim()) continue;
        job.logs.push(line);
        if (job.logs.length > 500) job.logs = job.logs.slice(-500);
        if (stageName === "compiling" && job.progress < (nextOnZero ? 60 : 90)) {
          job.progress += 2;
        } else if (stageName === "uploading" && job.progress < 95) {
          job.progress += 3;
        }
      }
    };

    proc.stdout.on("data", pushOutput);
    proc.stderr.on("data", pushOutput);

    proc.on("error", (err) => {
      if (job.status === "cancelled" || job.status === "failed") return;
      const classified = classifyCompanionError(err.message);
      job.logs.push(`[ERROR] ${classified.message}`);
      job.errorCode = classified.code;
      job.error = classified.message;
      job.status = "failed";
      job.exitCode = 1;
      job.progress = 100;
      job.proc = null;
      cleanup();
    });

    proc.on("close", (code) => {
      if (job.heartbeatHandle) {
        clearInterval(job.heartbeatHandle);
        job.heartbeatHandle = null;
      }
      if (job.status === "cancelled" || job.status === "failed") {
        job.proc = null;
        cleanup();
        return;
      }
      if (code === 0 && nextOnZero) {
        job.progress = 65;
        job.logs.push(`[FLUX Companion] Compile succeeded. Uploading to ${port}...`);
        nextOnZero();
        return;
      }
      if (code !== 0) {
        const combined = job.logs.slice(-12).join("\n");
        const classified = classifyCompanionError(combined);
        job.errorCode = classified.code;
        job.error =
          classified.code !== "COMPANION_ERROR"
            ? classified.message
            : `Arduino CLI ${stageName} failed (exit code ${code ?? 1}). See Compiler Output for details.`;
        if (classified.code !== "COMPANION_ERROR") {
          job.logs.push(`[HINT] ${classified.message}`);
        }
        job.status = "failed";
      } else {
        job.logs.push(
          mode === "upload"
            ? `[FLUX Companion] Upload to ${port} succeeded (exit 0).`
            : `[FLUX Companion] Verify / compile succeeded (exit 0).`
        );
        job.status = "succeeded";
      }
      job.exitCode = code ?? 1;
      job.progress = 100;
      job.proc = null;
      cleanup();
    });
  };

  const compileArgs = buildCompileArgs(fqbn, workspace.sketchDir, workspace.outDir, buildCacheDir);
  if (mode === "upload") {
    const uploadArgs = buildUploadArgs(fqbn, port, workspace.outDir, workspace.sketchDir);
    runStage("compiling", COMPILE_TIMEOUT_MS, compileArgs, () =>
      runStage("uploading", UPLOAD_TIMEOUT_MS, uploadArgs, null)
    );
  } else {
    runStage("compiling", COMPILE_TIMEOUT_MS, compileArgs, null);
  }

  return { conflict: false, job };
}

const server = http.createServer(async (req, res) => {
  const remoteAddr = req.socket.remoteAddress;
  if (!isLoopbackAddress(remoteAddr)) {
    res.writeHead(403, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ success: false, error: "Loopback connections only." }));
    return;
  }

  const origin = req.headers.origin;
  if (origin && !isAllowedOrigin(origin, EXTRA_ORIGINS)) {
    res.writeHead(403, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ success: false, error: "Origin not allowlisted." }));
    return;
  }

  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": origin || "http://localhost:3000",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Flux-Companion-Token",
      "Access-Control-Allow-Private-Network": "true",
      "Access-Control-Max-Age": "600",
      Vary: "Origin",
    });
    res.end();
    return;
  }

  const url = new URL(req.url || "/", `http://${HOST}:${PORT}`);
  if (req.method === "GET" && url.pathname === "/health") {
    sendJson(
      res,
      200,
      { ok: true, service: "flux-companion", version: "0.9.2", requiresPairing: true },
      origin
    );
    return;
  }

  const bearer = req.headers.authorization?.replace(/^Bearer\s+/i, "");
  const headerToken = req.headers["x-flux-companion-token"];
  const provided = typeof headerToken === "string" ? headerToken : bearer;
  if (!verifyCompanionToken(SESSION_TOKEN, provided)) {
    sendJson(res, 401, { success: false, error: "Invalid or missing pairing token." }, origin);
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/status") {
    const refresh = url.searchParams.get("refresh") === "1";
    const statusData = await getToolingStatusAsync(refresh);
    sendJson(res, 200, { success: true, data: statusData }, origin);
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/ports") {
    const deep = url.searchParams.get("deep") === "1";
    const result = await listSerialPortsWithDiagnosticsAsync(deep);
    sendJson(res, 200, { success: true, data: result.ports, diagnostics: result.diagnostics }, origin);
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/compile") {
    try {
      const body = await readJsonBody(req);
      const valid = validateCompilePayload(body);
      if (!valid.ok) {
        sendJson(res, 400, { success: false, error: valid.message }, origin);
        return;
      }
      const started = await startBuildJob({ mode: "compile", fqbn: valid.fqbn, files: valid.files });
      if (started.conflict) {
        sendJson(
          res,
          409,
          { success: false, error: "A compile or upload job is already in progress." },
          origin
        );
        return;
      }
      sendJson(res, 202, { success: true, data: { jobId: started.job.id } }, origin);
    } catch (err) {
      sendJson(
        res,
        400,
        { success: false, error: err instanceof Error ? err.message : "Bad request." },
        origin
      );
    }
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/upload") {
    try {
      const body = await readJsonBody(req);
      const valid = validateUploadPayload(body);
      if (!valid.ok) {
        sendJson(res, 400, { success: false, error: valid.message }, origin);
        return;
      }
      const started = await startBuildJob({
        mode: "upload",
        fqbn: valid.fqbn,
        files: valid.files,
        port: valid.port,
      });
      if (started.conflict) {
        sendJson(
          res,
          409,
          { success: false, error: "A compile or upload job is already in progress." },
          origin
        );
        return;
      }
      sendJson(res, 202, { success: true, data: { jobId: started.job.id } }, origin);
    } catch (err) {
      sendJson(
        res,
        400,
        { success: false, error: err instanceof Error ? err.message : "Bad request." },
        origin
      );
    }
    return;
  }

  const jobMatch = url.pathname.match(/^\/api\/jobs\/([A-Za-z0-9-]+)$/);
  if (req.method === "GET" && jobMatch) {
    const job = jobs.get(jobMatch[1]);
    if (!job) {
      sendJson(res, 404, { success: false, error: "Job not found." }, origin);
      return;
    }
    sendJson(
      res,
      200,
      {
        success: true,
        data: {
          id: job.id,
          mode: job.mode,
          status: job.status,
          progress: job.progress,
          exitCode: job.exitCode,
          errorCode: job.errorCode,
          error: job.error ?? null,
          resumeSerial: job.resumeSerial,
          logs: job.logs,
        },
      },
      origin
    );
    return;
  }

  const cancelMatch = url.pathname.match(/^\/api\/jobs\/([A-Za-z0-9-]+)\/cancel$/);
  if (req.method === "POST" && cancelMatch) {
    const job = jobs.get(cancelMatch[1]);
    if (!job) {
      sendJson(res, 404, { success: false, error: "Job not found." }, origin);
      return;
    }
    if (isJobBusy(job) && job.proc) {
      job.status = "cancelled";
      job.progress = 100;
      job.logs.push("[FLUX Companion] Cancelled by user.");
      if (job.timeoutHandle) clearTimeout(job.timeoutHandle);
      if (job.heartbeatHandle) clearInterval(job.heartbeatHandle);
      killProcessTree(job.proc);
      if (activeJobId === job.id) activeJobId = null;
    }
    sendJson(res, 200, { success: true, data: { id: job.id, status: job.status } }, origin);
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/serial/open") {
    if (getActiveJob()) {
      sendJson(
        res,
        409,
        { success: false, error: "Cannot open Serial Monitor during an active build or upload." },
        origin
      );
      return;
    }
    try {
      const body = await readJsonBody(req);
      const port = typeof body.port === "string" ? body.port.trim() : "";
      const baud = Number(body.baudRate || 115200);
      if (!validateSerialPort(port)) {
        sendJson(res, 400, { success: false, error: "Invalid serial port." }, origin);
        return;
      }
      if (!ALLOWED_BAUD_RATES.includes(baud)) {
        sendJson(res, 400, { success: false, error: "Unsupported baud rate." }, origin);
        return;
      }
      const openRes = await startSerialMonitor(port, baud);
      if (!openRes.ok) {
        sendJson(
          res,
          openRes.status || 409,
          { success: false, code: openRes.code, error: openRes.error },
          origin
        );
        return;
      }
      sendJson(
        res,
        200,
        { success: true, data: { port, baudRate: baud, running: activeSerial.running } },
        origin
      );
    } catch (err) {
      sendJson(
        res,
        400,
        { success: false, error: err instanceof Error ? err.message : "Bad request." },
        origin
      );
    }
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/serial/logs") {
    sendJson(
      res,
      200,
      {
        success: true,
        data: {
          running: activeSerial.running,
          port: activeSerial.port,
          baudRate: activeSerial.baudRate,
          errorCode: activeSerial.errorCode,
          error: activeSerial.error,
          lines: activeSerial.lines,
        },
      },
      origin
    );
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/serial/send") {
    try {
      const body = await readJsonBody(req);
      const message = typeof body.message === "string" ? body.message.replace(/[\r\n]/g, "") : "";
      if (!activeSerial.running || !activeSerial.proc) {
        sendJson(res, 409, { success: false, error: "Serial monitor is not open." }, origin);
        return;
      }
      activeSerial.proc.stdin.write(`${message}\n`);
      sendJson(res, 200, { success: true }, origin);
    } catch (err) {
      sendJson(
        res,
        400,
        { success: false, error: err instanceof Error ? err.message : "Bad request." },
        origin
      );
    }
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/serial/close") {
    await stopSerialMonitor();
    sendJson(res, 200, { success: true }, origin);
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/serial/clear") {
    activeSerial.lines = [];
    sendJson(res, 200, { success: true }, origin);
    return;
  }

  sendJson(res, 404, { success: false, error: "Endpoint not found." }, origin);
});

server.listen(PORT, HOST, () => {
  console.log(`\nFLUX Local Companion v0.9.2 listening on http://${HOST}:${PORT}`);
  console.log(`Arduino CLI: ${ARDUINO_CLI}`);
  console.log(`Timeouts: compile=${COMPILE_TIMEOUT_MS / 1000}s, upload=${UPLOAD_TIMEOUT_MS / 1000}s`);
  console.log(`Pairing Token (paste into FLUX Firmware Studio): ${SESSION_TOKEN}`);
  console.log(`Security: Async child processes, loopback-only, PNA + Origin-checked, token-required.\n`);
});
