import type { CompiledFlashSegment } from "./cloud-compile-types";

export interface BuildArtifact {
  fingerprint: string;
  snapshotId: string;
  segments: CompiledFlashSegment[];
  totalBinaryBytes: number;
  wallMs: number;
  activeCpuMs: number;
}

async function digest(bytes: Uint8Array<ArrayBuffer>) {
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("");
}

export function fingerprint(board: string, files: { name: string; content: string }[]) {
  // Preserve order because the first .ino becomes the main sketch.
  return digest(new TextEncoder().encode(JSON.stringify([board, files.map(f => [f.name, f.content])])));
}

const offsets = [0x1000, 0x8000, 0xe000, 0x10000];
export async function verifySegments(segments: CompiledFlashSegment[]) {
  if (segments.length !== offsets.length) throw new Error("Incomplete ESP32 build");
  const files: Record<string, Uint8Array<ArrayBuffer>> = {};
  for (const [i, s] of segments.entries()) {
    if (s.address !== offsets[i] || !/^[\w.-]+\.bin$/.test(s.name) || s.name in files ||
        s.bytes <= 0 || s.address + s.bytes > (offsets[i+1] ?? 0x400000)) {
      throw new Error("Invalid flash layout");
    }
    const data = Uint8Array.from(atob(s.dataBase64), c => c.charCodeAt(0));
    if (data.length !== s.bytes || await digest(data) !== s.sha256) throw new Error("Firmware checksum mismatch");
    files[s.name] = data;
  }
  return files;
}

export async function packageBuild(board: string, build: BuildArtifact) {
  const { zipSync, strToU8 } = await import("fflate");
  const files = await verifySegments(build.segments);
  const manifest = {
    board, fingerprint: build.fingerprint, snapshotId: build.snapshotId,
    files: build.segments.map(({name, address, bytes, sha256}) => ({name, offset: address, bytes, sha256})),
  };
  return zipSync({...files, "manifest.json": strToU8(JSON.stringify(manifest, null, 2))}, {level: 0});
}

// Keep only the last build per account and project. Never persist source or USB settings.
export async function localBuild(scope: string, value?: BuildArtifact | null): Promise<BuildArtifact | undefined> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open("flux-builds", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("artifacts");
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  try {
    return await new Promise<BuildArtifact | undefined>((resolve, reject) => {
      const tx = db.transaction("artifacts", value === undefined ? "readonly" : "readwrite");
      const store = tx.objectStore("artifacts");
      const req = value === undefined ? store.get(scope) : value ? store.put(value, scope) : store.delete(scope);
      tx.oncomplete = () => resolve(value === undefined ? req.result : undefined);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

// A complete, erased flash image for emulators only. Physical uploads always use
// separate regions so that provisioning data between them isn't overwritten.
export async function simulationImage(segments: CompiledFlashSegment[]) {
  const files = await verifySegments(segments);
  const image = new Uint8Array(4 * 1024 * 1024).fill(0xff);
  for (const segment of segments) image.set(files[segment.name]!, segment.address);
  return image;
}
