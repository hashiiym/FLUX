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

export const DEFAULT_COMPILE_TIMEOUT_MS = 300000;
export const DEFAULT_UPLOAD_TIMEOUT_MS = 90000;

export const KNOWN_USB_UART_VIDS = {
  "10C4": "Silicon Labs CP210x",
  "1A86": "WCH CH340/CH341",
  "0403": "FTDI USB-UART",
  "303A": "Espressif USB JTAG/Serial",
  "067B": "Prolific PL203",
  "239A": "Adafruit USB",
  "2341": "Arduino USB",
};

export function clampTimeoutMs(raw, fallbackMs, minMs = 20000, maxMs = 600000) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallbackMs;
  return Math.min(maxMs, Math.max(minMs, Math.round(n)));
}

export function isLoopbackAddress(addr) {
  if (!addr) return false;
  return addr === "127.0.0.1" || addr === "::1" || addr === "::ffff:127.0.0.1";
}

export function isAllowedOrigin(origin, extraOrigins = []) {
  if (!origin) return true;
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
  return (
    /^COM\d{1,3}$/i.test(trimmed) ||
    /^\/dev\/tty(USB|ACM|SLAB|cu)\.[A-Za-z0-9._-]+$/i.test(trimmed) ||
    /^\/dev\/tty(USB|ACM)\d{1,3}$/.test(trimmed)
  );
}

export function extractComNumber(address) {
  const m = String(address || "").match(/^COM(\d+)$/i);
  return m ? Number(m[1]) : Number.MAX_SAFE_INTEGER;
}

export function normalizeHexVidPid(raw) {
  if (!raw || typeof raw !== "string") return null;
  const m = raw.trim().toUpperCase().match(/(?:0X)?([0-9A-F]{4})$/);
  return m ? m[1] : null;
}

/**
 * Merges arduino-cli board list JSON entries, .NET port names, and Windows PnP captions.
 * Prioritizes USB-to-UART hardware adapters ahead of Bluetooth links and sorts numerically.
 */
export function mergeAndRankSerialPorts({ cliDetected = [], netPorts = [], pnpDevices = [] }) {
  const byAddr = new Map();

  const ensure = (address) => {
    const key = String(address || "").trim().toUpperCase();
    if (!key) return null;
    if (!byAddr.has(key)) {
      byAddr.set(key, {
        address: key,
        label: "Serial Port",
        friendlyName: key,
        chipHint: null,
        vid: null,
        pid: null,
        boards: [],
        isUsb: false,
        isBluetooth: false,
      });
    }
    return byAddr.get(key);
  };

  for (const item of cliDetected) {
    const addr = item?.port?.address;
    const entry = ensure(addr);
    if (!entry) continue;
    const protoLabel = String(item?.port?.protocol_label || "Serial Port");
    entry.label = protoLabel;
    const props = item?.port?.properties || {};
    const vid = normalizeHexVidPid(props.vid);
    const pid = normalizeHexVidPid(props.pid);
    if (vid) entry.vid = `0x${vid}`;
    if (pid) entry.pid = `0x${pid}`;

    const boards = Array.isArray(item?.matching_boards)
      ? item.matching_boards.map((b) => b?.name).filter(Boolean)
      : [];
    if (boards.length > 0) entry.boards = boards;

    if (
      protoLabel.toLowerCase().includes("usb") ||
      (vid && Object.prototype.hasOwnProperty.call(KNOWN_USB_UART_VIDS, vid))
    ) {
      entry.isUsb = true;
      if (vid && KNOWN_USB_UART_VIDS[vid]) {
        entry.chipHint = KNOWN_USB_UART_VIDS[vid];
      }
    }
  }

  for (const rawPort of netPorts) {
    ensure(rawPort);
  }

  for (const pnp of pnpDevices) {
    const caption = String(pnp?.Name || "");
    const devId = String(pnp?.DeviceID || "");
    const m = caption.match(/\((COM\d+)\)/i);
    if (!m) continue;
    const entry = ensure(m[1]);
    if (!entry) continue;
    entry.friendlyName = caption;
    const devUpper = devId.toUpperCase();
    const vidMatch = devUpper.match(/VID_([0-9A-F]{4})/);
    const pidMatch = devUpper.match(/PID_([0-9A-F]{4})/);
    if (vidMatch && !entry.vid) entry.vid = `0x${vidMatch[1]}`;
    if (pidMatch && !entry.pid) entry.pid = `0x${pidMatch[1]}`;
    if (devUpper.startsWith("BTHENUM\\") || caption.toLowerCase().includes("bluetooth")) {
      entry.isBluetooth = true;
      entry.label = "Bluetooth Serial";
    } else if (devUpper.startsWith("USB\\")) {
      entry.isUsb = true;
      entry.label = "Serial Port (USB)";
      if (vidMatch && KNOWN_USB_UART_VIDS[vidMatch[1]]) {
        entry.chipHint = KNOWN_USB_UART_VIDS[vidMatch[1]];
      }
    }
  }

  return Array.from(byAddr.values()).sort((a, b) => {
    const rank = (p) => (p.isUsb && !p.isBluetooth ? 0 : !p.isBluetooth ? 1 : 2);
    const ra = rank(a);
    const rb = rank(b);
    if (ra !== rb) return ra - rb;
    const na = extractComNumber(a.address);
    const nb = extractComNumber(b.address);
    if (na !== nb) return na - nb;
    return a.address.localeCompare(b.address);
  });
}

export function classifyCompanionError(rawMessage) {
  const msg = String(rawMessage || "");
  if (/access.*denied|busy|being used by another process|permissionerror|could not open port/i.test(msg)) {
    return {
      code: "PORT_BUSY",
      message: "Serial port is busy or locked by another app (such as Arduino IDE Serial Monitor). Close other monitors and retry.",
    };
  }
  if (/timed out after|etimedout/i.test(msg)) {
    return {
      code: "TIMEOUT",
      message: "Operation exceeded timeout budget cleanly and terminated child processes.",
    };
  }
  if (/no such file or directory.*arduino-cli|enoent.*arduino-cli/i.test(msg)) {
    return {
      code: "CLI_MISSING",
      message: "Arduino CLI binary was not found. Install Arduino CLI or set FLUX_ARDUINO_CLI_PATH.",
    };
  }
  if (/platform 'esp32:esp32' not found|esp32:esp32.*not installed/i.test(msg)) {
    return {
      code: "ESP32_CORE_MISSING",
      message: "ESP32 board core (esp32:esp32) is missing. Run: arduino-cli core install esp32:esp32",
    };
  }
  if (/failed to connect to esp32|wrong boot mode|timed out waiting for packet header/i.test(msg)) {
    return {
      code: "BOOTLOADER_TIMEOUT",
      message: "ESP32 did not enter bootloader mode. Hold the BOOT button while clicking Upload, check the USB data cable, and retry.",
    };
  }
  return {
    code: "COMPANION_ERROR",
    message: msg || "Companion operation failed.",
  };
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

export function buildCompileArgs(fqbn, sketchDir, outDir, buildCacheDir) {
  const args = ["compile", "--fqbn", fqbn, "--no-color", "--output-dir", outDir];
  if (buildCacheDir) {
    args.push("--build-path", buildCacheDir);
  }
  args.push(sketchDir);
  return args;
}

export function buildUploadArgs(fqbn, port, outDir, sketchDir) {
  return ["upload", "--fqbn", fqbn, "--port", port, "--no-color", "--input-dir", outDir, sketchDir];
}

export function detectArduinoCliPath(env = process.env) {
  const candidates = [
    env.FLUX_ARDUINO_CLI_PATH,
    "C:\\Users\\hashi\\AppData\\Local\\Programs\\Arduino IDE\\resources\\app\\lib\\backend\\resources\\arduino-cli.exe",
    "C:\\Program Files\\Arduino CLI\\arduino-cli.exe",
    env.LOCALAPPDATA
      ? path.join(
          env.LOCALAPPDATA,
          "Programs",
          "Arduino IDE",
          "resources",
          "app",
          "lib",
          "backend",
          "resources",
          "arduino-cli.exe"
        )
      : "",
    "/usr/local/bin/arduino-cli",
    "/usr/bin/arduino-cli",
  ].filter(Boolean);

  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return "arduino-cli";
}
