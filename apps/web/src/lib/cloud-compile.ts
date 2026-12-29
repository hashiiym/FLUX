import crypto from "node:crypto";
import { Writable } from "node:stream";
import { Sandbox } from "@vercel/sandbox";
import {
  CLOUD_BUILD_LIMIT_REACHED_MESSAGE,
  type CloudBuildQuotaStatus,
  type CompiledFlashSegment,
} from "@/lib/cloud-compile-types";
import type { SketchFileEntry } from "@/types/database";

export { CLOUD_BUILD_LIMIT_REACHED_MESSAGE };
export type { CloudBuildQuotaStatus, CompiledFlashSegment };

export const DEFAULT_FLUX_SANDBOX_SNAPSHOT_ID = "snap_194a140821d5c2037e10fa88004b";

export interface CloudCompileResult {
  sandboxId: string;
  snapshotId: string;
  boardFqbn: "esp32:esp32:esp32";
  wallMs: number;
  activeCpuMs: number;
  memoryMb: number;
  egressBytes: number;
  totalBinaryBytes: number;
  logs: string[];
  segments: CompiledFlashSegment[];
}

const SAFE_PLACEHOLDERS = new Set([
  "",
  "YOUR_WIFI_PASSWORD",
  "YOUR_24GHZ_WIFI_SSID",
  "PASTE_ONE_TIME_MQTT_PASSWORD",
  "PASTE_EMQX_SERVERLESS_ROOT_CA_CERTIFICATE_HERE",
  "REPLACE_ME",
]);

export function scanSketchForEmbeddedCredentials(
  files: SketchFileEntry[]
): { ok: true } | { ok: false; message: string; offenders: string[] } {
  const offenders: string[] = [];

  for (const file of files) {
    const content = file.content || "";
    const defineMatches = content.matchAll(
      /#define\s+(WIFI_PASSWORD|FLUX_MQTT_PASSWORD|MQTT_PASSWORD|MQTT_PASS|API_KEY|SECRET_KEY)\s+"([^"]*)"/gi
    );
    for (const m of defineMatches) {
      const key = m[1] ?? "SECRET";
      const val = (m[2] ?? "").trim();
      if (val && !SAFE_PLACEHOLDERS.has(val)) {
        offenders.push(`${file.name}: ${key}`);
      }
    }

    if (/-----BEGIN (?:RSA |EC )?PRIVATE KEY-----/i.test(content)) {
      offenders.push(`${file.name}: embedded private key`);
    }
  }

  if (offenders.length > 0) {
    return {
      ok: false,
      offenders,
      message:
        `Keep Wi-Fi and MQTT passwords out of cloud build jobs (found ${offenders.join(", ")}). ` +
        "Use placeholder secrets or Local USB Provisioning so credentials stay on your computer and ESP32 only.",
    };
  }

  return { ok: true };
}

export function isSandboxAuthConfigured(env: Record<string, string | undefined> = process.env): boolean {
  if (env.FLUX_CLOUD_COMPILE_DISABLED === "1" || env.FLUX_CLOUD_COMPILE_DISABLED === "true") {
    return false;
  }
  if (env.FLUX_CLOUD_COMPILE_ENABLED === "0" || env.FLUX_CLOUD_COMPILE_ENABLED === "false") {
    return false;
  }
  const hasOidc = Boolean(env.VERCEL_OIDC_TOKEN?.trim());
  const hasToken = Boolean(
    env.VERCEL_TOKEN?.trim() && env.VERCEL_TEAM_ID?.trim() && env.VERCEL_PROJECT_ID?.trim()
  );
  return hasOidc || hasToken;
}

export function getSandboxSnapshotId(env: Record<string, string | undefined> = process.env): string {
  return (env.FLUX_VERCEL_SANDBOX_SNAPSHOT_ID || DEFAULT_FLUX_SANDBOX_SNAPSHOT_ID).trim();
}

export function stripCredentialsForCloudBuild(files: SketchFileEntry[]): SketchFileEntry[] {
  return files.map((file) => ({
    name: file.name,
    content: file.content
      .replace(
        /(#define\s+(?:WIFI_PASSWORD|FLUX_MQTT_PASSWORD|MQTT_PASSWORD|MQTT_PASS)\s+)"[^"]*"/gi,
        '$1""'
      )
      .replace(/(#define\s+WIFI_SSID\s+)"[^"]*"/gi, '$1"YOUR_24GHZ_WIFI_SSID"'),
  }));
}

export async function runCloudCompileInSandbox(params: {
  boardFqbn: "esp32:esp32:esp32";
  files: SketchFileEntry[];
  signal?: AbortSignal;
  onFailureUsage?: (metrics: { wallMs: number; cpuMs: number; egress: number; memory: number }) => void;
  onLog?: (line: string) => void;
}): Promise<CloudCompileResult> {
  const snapshotId = getSandboxSnapshotId();
  const emit = (line: string) => {
    params.onLog?.(line);
  };

  const sandboxCreds =
    process.env.VERCEL_TOKEN && process.env.VERCEL_TEAM_ID && process.env.VERCEL_PROJECT_ID
      ? {
          token: process.env.VERCEL_TOKEN.trim(),
          teamId: process.env.VERCEL_TEAM_ID.trim(),
          projectId: process.env.VERCEL_PROJECT_ID.trim(),
        }
      : undefined;

  const t0 = Date.now();
  emit("[FLUX Cloud] Provisioning isolated compiler sandbox (networkPolicy: deny-all)...");

  const sandbox = await Sandbox.create({
    source: { type: "snapshot", snapshotId },
    persistent: false,
    timeout: 240_000,
    resources: { vcpus: 2 },
    networkPolicy: "deny-all",
    signal: params.signal,
    ...(sandboxCreds ?? {}),
  });

  const logs: string[] = [];
  const pushLog = (line: string) => {
    const cleaned = line.replace(/\r/g, "");
    if (!cleaned.trim()) return;
    if (logs.length < 1000) logs.push(cleaned);
    emit(cleaned);
  };

  const createLineStream = () => {
    let rem = "";
    return new Writable({
      write(chunk, _enc, cb) {
        rem += chunk.toString("utf8");
        const parts = rem.split(/\n/);
        rem = parts.pop() ?? "";
        for (const p of parts) pushLog(p);
        cb();
      },
      final(cb) {
        if (rem.trim()) pushLog(rem);
        cb();
      },
    });
  };

  try {
    const inoFiles = params.files.filter((f) => f.name.toLowerCase().endsWith(".ino"));
    const primaryIno = inoFiles[0];
    if (!primaryIno) {
      throw new Error("At least one .ino file is required.");
    }

    const sandboxFiles = params.files.map((f) => ({
      path: `/vercel/sandbox/job/flux_sketch/${f === primaryIno ? "flux_sketch.ino" : f.name}`,
      content: Buffer.from(f.content, "utf8"),
    }));

    await sandbox.writeFiles(sandboxFiles, { signal: params.signal });
    pushLog(`[FLUX Cloud] Compiling ${params.boardFqbn} in isolated microVM (${sandbox.name})...`);

    const stdoutStream = createLineStream();
    const stderrStream = createLineStream();

    const compileCmd = await sandbox.runCommand({
      cmd: "bash",
      args: [
        "-lc",
        [
          "mkdir -p /vercel/sandbox/job/out",
          `/vercel/sandbox/bin/arduino-cli compile --fqbn ${params.boardFqbn} --no-color --build-path /vercel/sandbox/cache/esp32 --output-dir /vercel/sandbox/job/out /vercel/sandbox/job/flux_sketch`,
        ].join(" && "),
      ],
      stdout: stdoutStream,
      stderr: stderrStream,
      signal: params.signal,
      timeoutMs: 180_000,
    });

    if (compileCmd.exitCode !== 0) {
      throw new Error(`Arduino CLI compilation failed (exit status ${compileCmd.exitCode}).`);
    }

    const segmentDefs = [
      {
        name: "bootloader.bin",
        address: 0x1000,
        addressHex: "0x1000",
        path: "/vercel/sandbox/job/out/flux_sketch.ino.bootloader.bin",
      },
      {
        name: "partitions.bin",
        address: 0x8000,
        addressHex: "0x8000",
        path: "/vercel/sandbox/job/out/flux_sketch.ino.partitions.bin",
      },
      {
        name: "boot_app0.bin",
        address: 0xe000,
        addressHex: "0xe000",
        path: "/vercel/sandbox/arduino-data/packages/esp32/hardware/esp32/3.1.1/tools/partitions/boot_app0.bin",
      },
      {
        name: "flux_sketch.ino.bin",
        address: 0x10000,
        addressHex: "0x10000",
        path: "/vercel/sandbox/job/out/flux_sketch.ino.bin",
      },
    ];

    const segments: CompiledFlashSegment[] = [];
    let totalBinaryBytes = 0;

    for (const def of segmentDefs) {
      const buf = await sandbox.readFileToBuffer({ path: def.path }, { signal: params.signal });
      if (!buf || buf.byteLength === 0) {
        throw new Error(`Expected compiled binary segment missing: ${def.name}`);
      }
      const sha256 = crypto.createHash("sha256").update(buf).digest("hex");
      totalBinaryBytes += buf.byteLength;
      segments.push({
        name: def.name,
        address: def.address,
        addressHex: def.addressHex,
        bytes: buf.byteLength,
        sha256,
        dataBase64: buf.toString("base64"),
      });
    }

    await sandbox.stop().catch(() => {});

    const wallMs = sandbox.totalDurationMs ?? Date.now() - t0;
    const activeCpuMs = sandbox.activeCpuUsageMs ?? sandbox.totalActiveCpuDurationMs ?? wallMs;
    const egressBytes = sandbox.networkTransfer?.egress ?? sandbox.totalEgressBytes ?? totalBinaryBytes;
    const memoryMb = sandbox.memory ?? 4096;

    pushLog(
      `[FLUX Cloud] Build complete (${(wallMs / 1000).toFixed(1)}s wall, ${(activeCpuMs / 1000).toFixed(1)}s CPU, ${(totalBinaryBytes / 1024).toFixed(0)} KB total firmware).`
    );

    return {
      sandboxId: sandbox.name,
      snapshotId,
      boardFqbn: params.boardFqbn,
      wallMs,
      activeCpuMs,
      memoryMb,
      egressBytes,
      totalBinaryBytes,
      logs,
      segments,
    };
  } catch (err) {
    await sandbox.stop().catch(() => {});
    const wallMs = sandbox.totalDurationMs ?? Date.now() - t0;
    params.onFailureUsage?.({
      wallMs,
      cpuMs: sandbox.activeCpuUsageMs ?? sandbox.totalActiveCpuDurationMs ?? wallMs,
      egress: sandbox.networkTransfer?.egress ?? sandbox.totalEgressBytes ?? 0,
      memory: sandbox.memory ?? 4096,
    });
    throw err;
  } finally {
    await sandbox.delete().catch(() => {});
  }
}
