import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawn, execFileSync } from "node:child_process";
import {
  ALLOWED_BAUD_RATES,
  APPROVED_FQBNS,
  buildCompileArgs,
  buildUploadArgs,
  detectArduinoCliPath,
  isAllowedOrigin,
  isLoopbackAddress,
  maskCompanionSecrets,
  validateCompilePayload,
  validateSerialPort,
  validateUploadPayload,
  verifyCompanionToken,
} from "./companion-core.mjs";

const HOST = "127.0.0.1";
const PORT = Number(process.env.FLUX_COMPANION_PORT || 41935);
const EXTRA_ORIGINS = (process.env.FLUX_COMPANION_ORIGINS || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
const SESSION_TOKEN =
  process.env.FLUX_COMPANION_TOKEN?.trim() || crypto.randomBytes(24).toString("hex");
const ARDUINO_CLI = detectArduinoCliPath();

const jobs = new Map();
let activeSerial = {
  proc: null,
  port: null,
  baudRate: 115200,
  running: false,
  lines: [],
  error: null,
};

function sendJson(res, status, body, origin) {
  const headers = {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
  };
  if (origin && isAllowedOrigin(origin, EXTRA_ORIGINS)) {
    headers["Access-Control-Allow-Origin"] = origin;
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

function getToolingStatus() {
  try {
    const versionOut = execFileSync(ARDUINO_CLI, ["version"], { encoding: "utf8", timeout: 5000 });
    const coreOut = execFileSync(ARDUINO_CLI, ["core", "list", "--format", "json"], {
      encoding: "utf8",
      timeout: 8000,
    });
    const libOut = execFileSync(ARDUINO_CLI, ["lib", "list", "--format", "json"], {
      encoding: "utf8",
      timeout: 8000,
    });
    const coresJson = JSON.parse(coreOut);
    const coreList = Array.isArray(coresJson.platforms) ? coresJson.platforms : Array.isArray(coresJson) ? coresJson : [];
    const esp32Core = coreList.some((c) => c?.id === "esp32:esp32" || c?.ID === "esp32:esp32");
    const libsJson = JSON.parse(libOut);
    const libList = Array.isArray(libsJson.installed_libraries) ? libsJson.installed_libraries : Array.isArray(libsJson) ? libsJson : [];
    const libNames = new Set(libList.map((l) => l?.library?.name || l?.Name).filter(Boolean));

    return {
      cliFound: true,
      cliVersion: versionOut.trim().split(/\r?\n/)[0],
      approvedBoards: APPROVED_FQBNS,
      esp32CoreInstalled: esp32Core,
      libraries: {
        FluxClient: libNames.has("FluxClient"),
        PubSubClient: libNames.has("PubSubClient"),
        ArduinoJson: libNames.has("ArduinoJson"),
      },
    };
  } catch (err) {
    return {
      cliFound: false,
      cliVersion: null,
      approvedBoards: APPROVED_FQBNS,
      esp32CoreInstalled: false,
      libraries: { FluxClient: false, PubSubClient: false, ArduinoJson: false },
      error: err instanceof Error ? err.message : "arduino-cli unavailable.",
    };
  }
}

function listSerialPorts() {
  const portsMap = new Map();
  try {
    const raw = execFileSync(ARDUINO_CLI, ["board", "list", "--format", "json"], {
      encoding: "utf8",
      timeout: 8000,
    });
    const parsed = JSON.parse(raw);
    const detected = Array.isArray(parsed.detected_ports) ? parsed.detected_ports : Array.isArray(parsed) ? parsed : [];
    for (const item of detected) {
      const addr = item?.port?.address;
      if (!addr) continue;
      const matching = Array.isArray(item.matching_boards)
        ? item.matching_boards.map((b) => b.name).filter(Boolean)
        : [];
      portsMap.set(addr, {
        address: addr,
        label: item?.port?.protocol_label || "Serial",
        boards: matching,
      });
    }
  } catch {
    // Fallback to Windows .NET SerialPort enumeration
  }

  if (process.platform === "win32") {
    try {
      const out = execFileSync(
        "powershell.exe",
        ["-NoProfile", "-Command", "[System.IO.Ports.SerialPort]::GetPortNames()"],
        { encoding: "utf8", timeout: 4000 }
      );
      for (const line of out.split(/\r?\n/)) {
        const p = line.trim();
        if (p && !portsMap.has(p)) {
          portsMap.set(p, { address: p, label: "Windows COM Port", boards: [] });
        }
      }
    } catch {
      // Ignore fallback failures
    }
  }

  return Array.from(portsMap.values()).sort((a, b) => a.address.localeCompare(b.address));
}

function stopSerialMonitor() {
  if (activeSerial.proc) {
    try {
      activeSerial.proc.kill();
    } catch {
      // Ignore
    }
  }
  activeSerial = {
    proc: null,
    port: null,
    baudRate: activeSerial.baudRate || 115200,
    running: false,
    lines: activeSerial.lines || [],
    error: null,
  };
}

function startSerialMonitor(port, baudRate) {
  stopSerialMonitor();
  if (process.platform !== "win32") {
    activeSerial = {
      proc: null,
      port,
      baudRate,
      running: false,
      lines: [],
      error: "Serial Monitor in local companion currently supports Windows COM ports; use Browser USB WebSerial fallback.",
    };
    return;
  }

  const psScript = [
    `$sp = New-Object System.IO.Ports.SerialPort '${port}', ${baudRate}, 'None', 8, 'One'`,
    `$sp.ReadTimeout = 300`,
    `$sp.Open()`,
    `[Console]::Out.WriteLine('[FLUX-SERIAL] Opened ${port} @ ${baudRate} baud')`,
    `try { while ($sp.IsOpen) { try { $line = $sp.ReadLine(); if ($line) { [Console]::Out.WriteLine($line) } } catch [TimeoutException] {} if ([Console]::In.Peek() -ge 0) { $tx = [Console]::In.ReadLine(); if ($tx -eq '__FLUX_CLOSE__') { break }; $sp.WriteLine($tx) } } } finally { if ($sp.IsOpen) { $sp.Close() } }`,
  ].join("; ");

  const proc = spawn("powershell.exe", ["-NoProfile", "-Command", psScript], { shell: false });
  activeSerial = {
    proc,
    port,
    baudRate,
    running: true,
    lines: [],
    error: null,
  };

  const appendLines = (chunk) => {
    for (const line of chunk.toString("utf8").split(/\r?\n/)) {
      const clean = maskCompanionSecrets(line.replace(/\r/g, ""));
      if (!clean) continue;
      activeSerial.lines.push(`[${new Date().toISOString().slice(11, 19)}] ${clean}`);
      if (activeSerial.lines.length > 300) {
        activeSerial.lines = activeSerial.lines.slice(-300);
      }
    }
  };

  proc.stdout.on("data", appendLines);
  proc.stderr.on("data", appendLines);
  proc.on("close", () => {
    activeSerial.running = false;
    activeSerial.proc = null;
  });
}

function createTempSketchWorkspace(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "flux-studio-"));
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

function startBuildJob({ mode, fqbn, files, port }) {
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
      proc: null,
      workspace: null,
    };
    jobs.set(jobId, failedJob);
    return failedJob;
  }

  if (mode === "upload") {
    stopSerialMonitor();
  }

  const job = {
    id: jobId,
    mode,
    status: "running",
    progress: 10,
    logs: [
      `[FLUX Companion] Starting ${mode} for ${fqbn}${port ? ` on ${port}` : ""}...`,
    ],
    exitCode: null,
    proc: null,
    workspace,
  };
  jobs.set(jobId, job);

  const cleanupWorkspace = () => {
    try {
      fs.rmSync(workspace.root, { recursive: true, force: true });
    } catch {
      // Ignore cleanup race on Windows
    }
  };

  const runStage = (cmdArgs, nextOnZero) => {
    const proc = spawn(ARDUINO_CLI, cmdArgs, { shell: false });
    job.proc = proc;

    const pushOutput = (chunk) => {
      for (const rawLine of chunk.toString("utf8").split(/\r?\n/)) {
        const line = maskCompanionSecrets(rawLine);
        if (!line.trim()) continue;
        job.logs.push(line);
        if (job.logs.length > 400) job.logs = job.logs.slice(-400);
        if (job.progress < 85) job.progress += 3;
      }
    };

    proc.stdout.on("data", pushOutput);
    proc.stderr.on("data", pushOutput);
    proc.on("error", (err) => {
      job.logs.push(`[ERROR] ${err.message}`);
      job.status = "failed";
      job.exitCode = 1;
      job.progress = 100;
      job.proc = null;
      cleanupWorkspace();
    });
    proc.on("close", (code) => {
      if (job.status === "cancelled") {
        job.progress = 100;
        job.proc = null;
        cleanupWorkspace();
        return;
      }
      if (code === 0 && nextOnZero) {
        job.progress = 65;
        job.logs.push(`[FLUX Companion] Compilation passed. Flashing ${port}...`);
        nextOnZero();
        return;
      }
      job.status = code === 0 ? "succeeded" : "failed";
      job.exitCode = code ?? 1;
      job.progress = 100;
      job.proc = null;
      cleanupWorkspace();
    });
  };

  const compileArgs = buildCompileArgs(fqbn, workspace.sketchDir, workspace.outDir);
  if (mode === "upload") {
    const uploadArgs = buildUploadArgs(fqbn, port, workspace.outDir, workspace.sketchDir);
    runStage(compileArgs, () => runStage(uploadArgs, null));
  } else {
    runStage(compileArgs, null);
  }

  return job;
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
      { ok: true, service: "flux-companion", version: "0.9.0", requiresPairing: true },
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
    sendJson(res, 200, { success: true, data: getToolingStatus() }, origin);
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/ports") {
    sendJson(res, 200, { success: true, data: listSerialPorts() }, origin);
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
      const job = startBuildJob({ mode: "compile", fqbn: valid.fqbn, files: valid.files });
      sendJson(res, 202, { success: true, data: { jobId: job.id } }, origin);
    } catch (err) {
      sendJson(res, 400, { success: false, error: err instanceof Error ? err.message : "Bad request." }, origin);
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
      const job = startBuildJob({
        mode: "upload",
        fqbn: valid.fqbn,
        files: valid.files,
        port: valid.port,
      });
      sendJson(res, 202, { success: true, data: { jobId: job.id } }, origin);
    } catch (err) {
      sendJson(res, 400, { success: false, error: err instanceof Error ? err.message : "Bad request." }, origin);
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
    if (job.status === "running" && job.proc) {
      job.status = "cancelled";
      job.logs.push("[FLUX Companion] Cancelled by user.");
      try {
        job.proc.kill();
      } catch {
        // Ignore
      }
    }
    sendJson(res, 200, { success: true, data: { id: job.id, status: job.status } }, origin);
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/serial/open") {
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
      startSerialMonitor(port, baud);
      sendJson(res, 200, { success: true, data: { port, baudRate: baud, running: activeSerial.running } }, origin);
    } catch (err) {
      sendJson(res, 400, { success: false, error: err instanceof Error ? err.message : "Bad request." }, origin);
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
      sendJson(res, 400, { success: false, error: err instanceof Error ? err.message : "Bad request." }, origin);
    }
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/serial/close") {
    stopSerialMonitor();
    sendJson(res, 200, { success: true }, origin);
    return;
  }

  sendJson(res, 404, { success: false, error: "Endpoint not found." }, origin);
});

server.listen(PORT, HOST, () => {
  console.log(`\nFLUX Local Companion listening on http://${HOST}:${PORT}`);
  console.log(`Arduino CLI: ${ARDUINO_CLI}`);
  console.log(`Pairing Token (paste into FLUX Firmware Studio): ${SESSION_TOKEN}`);
  console.log(`Security: Loopback-only, origin-checked, token-required, ESP32-WROOM allowlisted.\n`);
});
