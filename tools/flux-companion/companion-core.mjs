import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

export const DEFAULT_ALLOWED_ORIGINS = [
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  "http://localhost:3005",
  "http://127.0.0.1:3005",
  "https://fluxiot.vercel.app",
];

export const APPROVED_FQBNS = ["esp32:esp32:esp32"];
export const ALLOWED_BAUD_RATES = [9600, 19200, 38400, 57600, 115200, 230400, 460800, 921600];
export const ALLOWED_EXTENSIONS = [".ino", ".h", ".hpp", ".cpp", ".c"];

export function isLoopbackAddress(addr) {
  if (!addr) return false;
  return (
    addr === "127.0.0.1" ||
    addr === "::1" ||
    addr === "::ffff:127.0.0.1"
  );
}

export function isAllowedOrigin(origin, extraOrigins = []) {
  if (!origin) return true; // Non-browser local CLI requests authenticated with token
  const allow = new Set([...DEFAULT_ALLOWED_ORIGINS, ...extraOrigins]);
  return allow.has(origin);
}

export function verifyCompanionToken(expectedToken, providedToken) {
  if (!expectedToken || !providedToken || typeof providedToken !== "string") {
    return false;
  }
  const a = Buffer.from(expectedToken, "utf8");
  const b = Buffer.from(providedToken.trim(), "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function validateSketchFiles(files) {
  if (!Array.isArray(files) || files.length === 0 || files.length > 12) {
    return { ok: false, message: "Provide between 1 and 12 sketch files." };
  }

  let totalBytes = 0;
  let hasIno = false;
  const seenNames = new Set();

  for (const f of files) {
    if (!f || typeof f !== "object") {
      return { ok: false, message: "Invalid sketch file entry." };
    }
    const name = typeof f.name === "string" ? f.name.trim() : "";
    const content = typeof f.content === "string" ? f.content : null;
    if (content === null) {
      return { ok: false, message: `File ${name || "(unnamed)"} must have text content.` };
    }
    if (!/^[A-Za-z0-9_.-]{1,64}$/.test(name) || name.includes("..")) {
      return { ok: false, message: `Invalid sketch filename: ${name}` };
    }
    const ext = path.extname(name).toLowerCase();
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      return { ok: false, message: `Unsupported extension for ${name}.` };
    }
    if (seenNames.has(name.toLowerCase())) {
      return { ok: false, message: `Duplicate filename: ${name}` };
    }
    seenNames.add(name.toLowerCase());
    if (ext === ".ino") hasIno = true;

    const size = Buffer.byteLength(content, "utf8");
    if (size > 65536) {
      return { ok: false, message: `File ${name} exceeds 64 KB limit.` };
    }
    totalBytes += size;
  }

  if (!hasIno) {
    return { ok: false, message: "At least one .ino sketch file is required." };
  }
  if (totalBytes > 196608) {
    return { ok: false, message: "Total sketch size exceeds 192 KB limit." };
  }

  return { ok: true };
}

export function validateSerialPort(port) {
  if (typeof port !== "string") return false;
  const trimmed = port.trim();
  return /^COM\d{1,3}$/i.test(trimmed) || /^\/dev\/tty(USB|ACM|SLAB|cu)\.[A-Za-z0-9._-]+$/i.test(trimmed) || /^\/dev\/tty(USB|ACM)\d{1,3}$/.test(trimmed);
}

export function validateCompilePayload(body) {
  if (!body || typeof body !== "object") {
    return { ok: false, message: "JSON body is required." };
  }
  const fqbn = typeof body.fqbn === "string" ? body.fqbn.trim() : "esp32:esp32:esp32";
  if (!APPROVED_FQBNS.includes(fqbn)) {
    return { ok: false, message: `Board FQBN '${fqbn}' is not in the approved ESP32 allowlist.` };
  }
  const filesRes = validateSketchFiles(body.files);
  if (!filesRes.ok) return filesRes;

  return { ok: true, fqbn, files: body.files };
}

export function validateUploadPayload(body) {
  const base = validateCompilePayload(body);
  if (!base.ok) return base;
  if (body.confirmOverwrite !== true) {
    return {
      ok: false,
      message: "Explicit flash overwrite confirmation (confirmOverwrite: true) is required.",
    };
  }
  const port = typeof body.port === "string" ? body.port.trim() : "";
  if (!validateSerialPort(port)) {
    return { ok: false, message: `Invalid or unsupported serial port '${port}'.` };
  }
  return { ...base, port };
}

export function maskCompanionSecrets(line) {
  if (typeof line !== "string") return "";
  return line
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]")
    .replace(/(WIFI_PASSWORD|FLUX_MQTT_PASSWORD|MQTT_PASS)\s+["'][^"']*["']/gi, '$1 "[REDACTED]"')
    .replace(/(password|token|secret)\s*[:=]\s*["']?[^\s"']{4,}["']?/gi, "$1=[REDACTED]");
}

export function buildCompileArgs(fqbn, sketchDir, outDir) {
  return [
    "compile",
    "--fqbn",
    fqbn,
    "--no-color",
    "--output-dir",
    outDir,
    sketchDir,
  ];
}

export function buildUploadArgs(fqbn, port, outDir, sketchDir) {
  return [
    "upload",
    "--fqbn",
    fqbn,
    "--port",
    port,
    "--no-color",
    "--input-dir",
    outDir,
    sketchDir,
  ];
}

export function detectArduinoCliPath(env = process.env) {
  const candidates = [
    env.FLUX_ARDUINO_CLI_PATH,
    "C:\\Users\\hashi\\AppData\\Local\\Programs\\Arduino IDE\\resources\\app\\lib\\backend\\resources\\arduino-cli.exe",
    "C:\\Program Files\\Arduino CLI\\arduino-cli.exe",
    env.LOCALAPPDATA ? path.join(env.LOCALAPPDATA, "Programs", "Arduino IDE", "resources", "app", "lib", "backend", "resources", "arduino-cli.exe") : "",
    "/usr/local/bin/arduino-cli",
    "/usr/bin/arduino-cli",
  ].filter(Boolean);

  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return "arduino-cli";
}
