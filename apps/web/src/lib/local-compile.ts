import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import type { SketchFileEntry } from "@/types/database";

const run = promisify(execFile);
const board = "esp32:esp32:esp32";
let busy = false;

export function localRequestAllowed(req: Request) {
  return process.env.NODE_ENV === "development" && !process.env.VERCEL &&
    process.env.FLUX_LOCAL_COMPILE === "1" &&
    req.headers.get("host") === "127.0.0.1:3001" &&
    req.headers.get("origin") === "http://127.0.0.1:3001" &&
    req.headers.get("sec-fetch-site") === "same-origin" &&
    req.headers.get("x-flux-build") === "local";
}

export function localNames(files: SketchFileEntry[]) {
  const first = files.findIndex(f => /\.ino$/i.test(f.name));
  const names = files.map((f,i) => i === first ? "flux_sketch.ino" : f.name);
  if (first < 0 || new Set(names.map(n=>n.toLowerCase())).size !== files.length ||
      names.some(n=> !/^[\w.-]{1,64}\.(ino|cpp|c|h|hpp)$/i.test(n) || n.includes("..") ||
        /^(con|nul|aux|prn|com\d|lpt\d)\./i.test(n))) throw new Error("Invalid or duplicate sketch filename.");
  return names;
}

export async function compileLocal(files: SketchFileEntry[], signal: AbortSignal) {
  if (busy) throw new Error("A local build is already running.");
  const names = localNames(files);
  const started = Date.now();
  busy = true;
  let dir: string | undefined;
  try {
    dir = await mkdtemp(join(tmpdir(), "flux-"));
    const sketch = join(dir, "flux_sketch");
    const out = join(dir, "out");
    await mkdir(sketch);
    await mkdir(out);
    for (const [i, file] of files.entries()) {
      await writeFile(join(sketch, names[i]!), file.content, {flag:"wx"});
    }
    const args = ["compile", "--fqbn", board, "--no-color", "--jobs", "2", "--output-dir", out,
      "--library", resolve("../../firmware/sdk/FluxClient"), sketch];
    // Pass only system paths needed by the local toolchain, never the FLUX server environment.
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) =>
      /^(PATH|HOME|TEMP|TMP|TMPDIR|SYSTEMROOT|WINDIR|COMSPEC|USERPROFILE|LOCALAPPDATA|APPDATA|PATHEXT|PROGRAMFILES|PROGRAMDATA|LANG)$/i.test(k)));
    const {stdout} = await run("arduino-cli", args, {cwd: dir, env: {...env, NODE_ENV: process.env.NODE_ENV}, signal, encoding:"utf8",
      timeout: 300000, windowsHide: true, maxBuffer: 1024 * 1024}).catch(err => {
      if (signal.aborted) throw new Error("Local build cancelled.");
      if (err.code === "ENOENT") throw new Error("Install Arduino CLI on PATH and restart FLUX.");
      if (err.killed) throw new Error("Compiler stopped. Check build duration and log size.");
      throw new Error(String(err.stderr || "Arduino CLI failed. Check the ESP32 core and libraries.").slice(-3000));
    });
    const base = join(out, "flux_sketch.ino");
    const merged = await readFile(base+".merged.bin");
    const parts = [
      [0x1000, "bootloader.bin", await readFile(base+".bootloader.bin")],
      [0x8000, "partitions.bin", await readFile(base+".partitions.bin")],
      [0xe000, "boot_app0.bin", merged.subarray(0xe000, 0x10000)],
      [0x10000, "flux_sketch.ino.bin", await readFile(base+".bin")],
    ] as const;
    if (merged.length !== 4194304 || merged[0x1000] !== 0xe9 || merged[0x10000] !== 0xe9 ||
        parts[2][2].every(b => b === 255)) throw new Error("Expected an ESP32 4 MB image. Check core 3.1.1.");
    const segments = parts.map(([address,name,data]) => {
      if (!data.length || !merged.subarray(address,address+data.length).equals(data)) throw new Error("Inconsistent firmware output.");
      return {address,name,addressHex:"0x"+address.toString(16),bytes:data.length,
        dataBase64:data.toString("base64"),sha256:createHash("sha256").update(data).digest("hex")};
    });
    return {log: stdout.trim().slice(-1000), artifact:{snapshotId:"local-cli",boardFqbn:board,segments},
      metrics:{wallMs:Date.now()-started,activeCpuMs:0,totalBinaryBytes:segments.reduce((sum,s)=>sum+s.bytes,0)}};
  } finally {
    busy = false;
    if (dir) await rm(dir, {recursive:true, force:true, maxRetries:3}).catch(()=>{});
  }
}
