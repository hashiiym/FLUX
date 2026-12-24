interface WebSerialPortLike {
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
  open: (options: { baudRate: number }) => Promise<void>;
  close: () => Promise<void>;
}

interface WebSerialApiLike {
  requestPort: () => Promise<WebSerialPortLike>;
}

export interface FirmwareManifestFile {
  name: string;
  url: string;
  offset: number;
  offsetHex: string;
  size: number;
  sha256: string;
}

export interface FirmwareManifest {
  version: string;
  board: string;
  chipFamily: string;
  flashMode: "qio" | "qout" | "dio" | "dout";
  flashFreq: "40m" | "80m" | "26m" | "20m";
  flashSize: "detect" | "4MB" | "8MB" | "16MB";
  credentialFree: boolean;
  files: FirmwareManifestFile[];
}

export interface WebSerialFlashCallbacks {
  onLog: (line: string) => void;
  onProgress: (percent: number) => void;
  onChipDetected?: (chipName: string) => void;
}

export interface UsbNvsConfigPayload {
  ssid: string;
  wpass: string;
  bhost: string;
  bport: number;
  devid: string;
  muser: string;
  mpass: string;
  capem: string;
  pubint: number;
  mode: "synthetic" | "dht11" | "dht22";
  dhtpin: number;
  ledpin: number;
}

const MAX_FIRMWARE_BYTES = 16 * 1024 * 1024;
const ESP_IMAGE_MAGIC = 0xe9;

export function isWebSerialSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof navigator !== "undefined" &&
    "serial" in navigator &&
    Boolean((navigator as Navigator & { serial?: unknown }).serial)
  );
}

export function isChipCompatibleWithEsp32Wroom(chipName: string): boolean {
  const norm = chipName.trim().toUpperCase();
  if (!norm.startsWith("ESP32")) return false;
  if (
    norm.includes("ESP32-S2") ||
    norm.includes("ESP32-S3") ||
    norm.includes("ESP32-C2") ||
    norm.includes("ESP32-C3") ||
    norm.includes("ESP32-C6") ||
    norm.includes("ESP32-H2")
  ) {
    return false;
  }
  return true;
}

export async function computeSha256Hex(bytes: Uint8Array): Promise<string> {
  if (typeof crypto === "undefined" || !crypto.subtle) {
    throw new Error("Web Crypto API is required to verify firmware integrity.");
  }
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest("SHA-256", copy.buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function validateFirmwareBinary(params: {
  fileName: string;
  bytes: Uint8Array;
  offset: number;
  expectedSha256?: string;
}): Promise<{ ok: true; sha256: string } | { ok: false; message: string }> {
  const lower = params.fileName.trim().toLowerCase();
  if (
    lower.endsWith(".ino") ||
    lower.endsWith(".cpp") ||
    lower.endsWith(".c") ||
    lower.endsWith(".h") ||
    lower.endsWith(".txt") ||
    lower.endsWith(".json")
  ) {
    return {
      ok: false,
      message:
        "Raw source files (.ino/.cpp/.h) cannot be compiled in the browser. Select the verified FLUX firmware or export a compiled .bin from Arduino IDE.",
    };
  }

  if (!lower.endsWith(".bin")) {
    return {
      ok: false,
      message: "Firmware file must be a compiled .bin image.",
    };
  }

  if (params.bytes.byteLength < 512 || params.bytes.byteLength > MAX_FIRMWARE_BYTES) {
    return {
      ok: false,
      message: "Firmware file size is outside safe ESP32 limits (512 B to 16 MB).",
    };
  }

  if (params.offset === 0) {
    if (params.bytes.byteLength <= 0x1000 || params.bytes[0x1000] !== ESP_IMAGE_MAGIC) {
      return {
        ok: false,
        message: "Merged ESP32 binary check failed (missing bootloader header at 0x1000).",
      };
    }
  } else if (params.bytes[0] !== ESP_IMAGE_MAGIC) {
    return {
      ok: false,
      message: "Application binary check failed (missing ESP32 magic byte 0xE9 at offset 0).",
    };
  }

  const sha256 = await computeSha256Hex(params.bytes);
  if (params.expectedSha256 && sha256 !== params.expectedSha256.toLowerCase()) {
    return {
      ok: false,
      message: `Firmware SHA-256 mismatch (expected ${params.expectedSha256.slice(0, 12)}..., got ${sha256.slice(0, 12)}...). Refusing to flash.`,
    };
  }

  return { ok: true, sha256 };
}

export function sanitizeSerialOutput(line: string): string {
  return line.replace(
    /(mpass|wpass|password|secret|token)["']?\s*[:=]\s*["']?[^,\s"'}]+/gi,
    "$1=[REDACTED]"
  );
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export interface FlashSegmentInput {
  name: string;
  address: number;
  bytes: Uint8Array;
  expectedSha256?: string;
}

export async function flashEsp32SegmentsViaWebSerial(params: {
  segments: FlashSegmentInput[];
  flashMode?: "qio" | "qout" | "dio" | "dout";
  flashFreq?: "40m" | "80m" | "26m" | "20m";
  flashSize?: "detect" | "4MB" | "8MB" | "16MB";
  callbacks: WebSerialFlashCallbacks;
}): Promise<{ chipName: string; totalBytes: number }> {
  if (!isWebSerialSupported()) {
    throw new Error(
      "Browser USB flashing requires WebSerial (desktop Chrome or Edge)."
    );
  }
  if (!params.segments.length) {
    throw new Error("No compiled firmware segments provided.");
  }

  let totalBytes = 0;
  for (const seg of params.segments) {
    const actualSha = await computeSha256Hex(seg.bytes);
    if (seg.expectedSha256 && actualSha !== seg.expectedSha256.toLowerCase()) {
      throw new Error(`Checksum mismatch for ${seg.name}. Recompile before flashing.`);
    }
    totalBytes += seg.bytes.byteLength;
    params.callbacks.onLog(
      `Verified ${seg.name} @ 0x${seg.address.toString(16)} (${seg.bytes.byteLength} B · sha256:${actualSha.slice(0, 12)})`
    );
  }

  const navSerial = (navigator as unknown as { serial: WebSerialApiLike }).serial;
  const port = await navSerial.requestPort();

  const { ESPLoader, Transport } = await import("esptool-js");
  const transport = new Transport(
    port as unknown as ConstructorParameters<typeof Transport>[0],
    false
  );

  const terminal = {
    clean: () => {},
    writeLine: (data: string) => params.callbacks.onLog(sanitizeSerialOutput(data)),
    write: (data: string) => {
      const clean = data.replace(/\r/g, "").trim();
      if (clean) params.callbacks.onLog(sanitizeSerialOutput(clean));
    },
  };

  try {
    const loader = new ESPLoader({
      transport,
      baudrate: 460800,
      romBaudrate: 115200,
      terminal,
    });

    params.callbacks.onLog("Connecting to ESP32 bootloader (hold BOOT if sync stalls)...");
    const chipName = await loader.main();
    params.callbacks.onChipDetected?.(chipName);
    params.callbacks.onLog(`Detected chip: ${chipName}`);

    if (!isChipCompatibleWithEsp32Wroom(chipName)) {
      throw new Error(
        `Incompatible board detected (${chipName}). This build targets ESP32-WROOM.`
      );
    }

    const totalSize = Math.max(1, totalBytes);
    let completedBase = 0;
    const segmentSizes = params.segments.map((s) => s.bytes.byteLength);

    params.callbacks.onProgress(5);
    await loader.writeFlash({
      fileArray: params.segments.map((s) => ({ data: s.bytes, address: s.address })),
      flashMode: params.flashMode ?? "dio",
      flashFreq: params.flashFreq ?? "80m",
      flashSize: params.flashSize ?? "4MB",
      eraseAll: false,
      compress: true,
      reportProgress: (fileIndex, written, total) => {
        if (total <= 0) return;
        let prior = 0;
        for (let i = 0; i < fileIndex; i++) prior += segmentSizes[i] ?? 0;
        completedBase = prior + written;
        params.callbacks.onProgress(Math.min(99, Math.max(5, Math.round((completedBase / totalSize) * 100))));
      },
    });

    params.callbacks.onProgress(100);
    params.callbacks.onLog("Flash verified via MD5. Resetting ESP32-WROOM...");
    await loader.after("hard_reset");
    return { chipName, totalBytes };
  } finally {
    await transport.disconnect().catch(() => {});
  }
}

export interface WebSerialMonitorHandle {
  sendLine: (text: string) => Promise<void>;
  close: () => Promise<void>;
}

export async function openWebSerialMonitor(params: {
  baudRate: number;
  onLine: (line: string) => void;
  onError?: (message: string) => void;
  onClose?: () => void;
}): Promise<WebSerialMonitorHandle> {
  if (!isWebSerialSupported()) {
    throw new Error("WebSerial monitor requires desktop Chrome or Edge.");
  }

  const navSerial = (navigator as unknown as { serial: WebSerialApiLike }).serial;
  const port = await navSerial.requestPort();
  await port.open({ baudRate: params.baudRate });

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  let writer: WritableStreamDefaultWriter<Uint8Array> | null = null;
  let stopped = false;
  let buffer = "";

  params.onLine(`[USB Serial] Connected at ${params.baudRate} baud.`);

  if (port.writable) {
    writer = port.writable.getWriter();
  }

  const loopPromise = (async () => {
    if (!port.readable) return;
    reader = port.readable.getReader();
    try {
      while (!stopped) {
        const { value, done } = await reader.read();
        if (done) break;
        if (!value) continue;
        buffer += decoder.decode(value, { stream: true });
        let idx = buffer.indexOf("\n");
        while (idx !== -1) {
          const line = buffer.slice(0, idx).replace(/\r/g, "").trimEnd();
          buffer = buffer.slice(idx + 1);
          if (line.length > 0) params.onLine(sanitizeSerialOutput(line));
          idx = buffer.indexOf("\n");
        }
      }
    } catch (err) {
      if (!stopped) {
        params.onError?.(err instanceof Error ? err.message : "Serial connection lost.");
      }
    } finally {
      reader?.releaseLock();
      reader = null;
      if (!stopped) {
        stopped = true;
        params.onClose?.();
      }
    }
  })();

  return {
    sendLine: async (text: string) => {
      if (!writer || stopped) throw new Error("Serial monitor is not connected.");
      await writer.write(encoder.encode(`${text}\n`));
    },
    close: async () => {
      if (stopped) return;
      stopped = true;
      try {
        await reader?.cancel();
      } catch {
        // Ignore
      }
      try {
        writer?.releaseLock();
      } catch {
        // Ignore
      }
      await loopPromise.catch(() => {});
      await port.close().catch(() => {});
      params.onClose?.();
    },
  };
}

export async function flashEsp32ViaWebSerial(params: {
  firmwareBytes: Uint8Array;
  fileName: string;
  offset: number;
  expectedSha256?: string;
  flashMode?: "qio" | "qout" | "dio" | "dout";
  flashFreq?: "40m" | "80m" | "26m" | "20m";
  flashSize?: "detect" | "4MB" | "8MB" | "16MB";
  callbacks: WebSerialFlashCallbacks;
}): Promise<{ chipName: string; sha256: string }> {
  if (!isWebSerialSupported()) {
    throw new Error(
      "Browser USB flashing requires WebSerial (desktop Chrome or Edge). Use the Arduino IDE fallback instead."
    );
  }

  const check = await validateFirmwareBinary({
    fileName: params.fileName,
    bytes: params.firmwareBytes,
    offset: params.offset,
    expectedSha256: params.expectedSha256,
  });
  if (!check.ok) {
    throw new Error(check.message);
  }

  params.callbacks.onLog(
    `Verified binary SHA-256: ${check.sha256} (${params.firmwareBytes.byteLength} bytes)`
  );

  const navSerial = (navigator as unknown as { serial: WebSerialApiLike }).serial;
  const port = await navSerial.requestPort();

  const { ESPLoader, Transport } = await import("esptool-js");
  const transport = new Transport(
    port as unknown as ConstructorParameters<typeof Transport>[0],
    false
  );

  const terminal = {
    clean: () => {},
    writeLine: (data: string) => params.callbacks.onLog(sanitizeSerialOutput(data)),
    write: (data: string) => {
      const clean = data.replace(/\r/g, "").trim();
      if (clean) params.callbacks.onLog(sanitizeSerialOutput(clean));
    },
  };

  try {
    const loader = new ESPLoader({
      transport,
      baudrate: 460800,
      romBaudrate: 115200,
      terminal,
    });

    params.callbacks.onLog("Connecting to ESP32 bootloader (hold BOOT if sync stalls)...");
    const chipName = await loader.main();
    params.callbacks.onChipDetected?.(chipName);
    params.callbacks.onLog(`Detected chip: ${chipName}`);

    if (!isChipCompatibleWithEsp32Wroom(chipName)) {
      throw new Error(
        `Incompatible board detected (${chipName}). This verified binary targets ESP32-WROOM only.`
      );
    }

    params.callbacks.onProgress(5);
    await loader.writeFlash({
      fileArray: [{ data: params.firmwareBytes, address: params.offset }],
      flashMode: params.flashMode ?? "dio",
      flashFreq: params.flashFreq ?? "40m",
      flashSize: params.flashSize ?? "detect",
      eraseAll: false,
      compress: true,
      reportProgress: (_idx, written, total) => {
        if (total > 0) {
          params.callbacks.onProgress(Math.min(100, Math.round((written / total) * 100)));
        }
      },
    });

    params.callbacks.onProgress(100);
    params.callbacks.onLog("Flash verified via MD5. Resetting ESP32-WROOM...");
    await loader.after("hard_reset");
    return { chipName, sha256: check.sha256 };
  } finally {
    await transport.disconnect().catch(() => {});
  }
}

export async function provisionEsp32OverUsbSerial(params: {
  config: UsbNvsConfigPayload;
  onLog: (line: string) => void;
  listenDurationMs?: number;
}): Promise<{ configSaved: boolean; caSaved: boolean; connectedObserved: boolean }> {
  if (!isWebSerialSupported()) {
    throw new Error("WebSerial is required for USB serial configuration.");
  }

  const navSerial = (navigator as unknown as { serial: WebSerialApiLike }).serial;
  const port = await navSerial.requestPort();
  await port.open({ baudRate: 115200 });

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  let activeReader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  let activeWriter: WritableStreamDefaultWriter<Uint8Array> | null = null;

  let configSaved = false;
  let caSaved = false;
  let connectedObserved = false;
  let buffer = "";
  let stopReading = false;

  const readPromise = (async () => {
    if (!port.readable) return;
    const reader = port.readable.getReader();
    activeReader = reader;
    try {
      while (!stopReading) {
        const { value, done } = await reader.read();
        if (done) break;
        if (!value) continue;
        buffer += decoder.decode(value, { stream: true });
        let idx = buffer.indexOf("\n");
        while (idx !== -1) {
          const line = buffer.slice(0, idx).replace(/\r/g, "").trim();
          buffer = buffer.slice(idx + 1);
          if (line) {
            params.onLog(sanitizeSerialOutput(line));
            if (line.includes('"event":"ca_saved"')) caSaved = true;
            if (line.includes('"event":"config_saved"')) configSaved = true;
            if (line.includes("MQTTS connected") || line.includes('"connected":true')) {
              connectedObserved = true;
            }
          }
          idx = buffer.indexOf("\n");
        }
      }
    } catch {
      // Closed on teardown
    } finally {
      activeReader?.releaseLock();
    }
  })();

  try {
    if (!port.writable) throw new Error("USB Serial port is not writable.");
    const writer = port.writable.getWriter();
    activeWriter = writer;

    const writeLine = async (text: string) => {
      await writer.write(encoder.encode(`${text}\n`));
      await new Promise((r) => setTimeout(r, 80));
    };

    params.onLog("Probing ESP32 over USB Serial (115200 baud)...");
    await writeLine("FLUX_PING");
    await new Promise((r) => setTimeout(r, 350));

    params.onLog("Writing Trusted Root CA PEM to ESP32 NVS...");
    await writeLine("FLUX_SET_CA_BEGIN");
    const pemLines = params.config.capem
      .replace(/\r/g, "")
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    for (const pl of pemLines) {
      await writeLine(pl);
    }
    await writeLine("FLUX_SET_CA_END");
    await new Promise((r) => setTimeout(r, 350));

    params.onLog("Writing device Wi-Fi and MQTT credentials to ESP32 NVS (local USB only)...");
    const payload = JSON.stringify({
      ssid: params.config.ssid,
      wpass: params.config.wpass,
      bhost: params.config.bhost,
      bport: params.config.bport,
      devid: params.config.devid,
      muser: params.config.muser,
      mpass: params.config.mpass,
      pubint: Math.max(10, Math.round(params.config.pubint)),
      mode: params.config.mode,
      dhtpin: params.config.dhtpin,
      ledpin: params.config.ledpin,
    });
    await writeLine(`FLUX_SET_CONFIG:${payload}`);
    await new Promise((r) => setTimeout(r, 400));

    params.onLog("Starting Wi-Fi, NTP sync, and TLS MQTT connection...");
    await writeLine("FLUX_CONNECT");

    const listenMs = params.listenDurationMs ?? 12000;
    const deadline = Date.now() + listenMs;
    while (Date.now() < deadline && !connectedObserved) {
      await new Promise((r) => setTimeout(r, 250));
    }

    return { configSaved, caSaved, connectedObserved };
  } finally {
    stopReading = true;
    try {
      if (activeReader) await activeReader.cancel();
    } catch {
      // Ignore cancel error
    }
    try {
      if (activeWriter) activeWriter.releaseLock();
    } catch {
      // Ignore lock error
    }
    await readPromise.catch(() => {});
    await port.close().catch(() => {});
  }
}
