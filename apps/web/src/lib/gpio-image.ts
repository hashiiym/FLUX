import { digest } from "./build-artifact";
import { compileGpio } from "./gpio-compiler";

const baseHash = "a7c96559c4acfffa35f250dfb67e4cac23192a5cb84691aa379972d343e9a214";
const layout = [
  ["bootloader.bin", 0x1000, 24976],
  ["partitions.bin", 0x8000, 3072],
  ["boot_app0.bin", 0xe000, 8192],
] as const;

export async function browserGpioBuild(source: string, signal: AbortSignal) {
  const instructions = compileGpio(source);
  return packageRuntime("gpio-v1", baseHash, instructions, 304, signal);
}

export async function packageCpp(bytes: Uint8Array, signal: AbortSignal, network = false) {
  if (!bytes.length || bytes.length > 32768) throw Error("Invalid sketch size.");
  const payload = new Uint8Array(4 + bytes.length);
  new DataView(payload.buffer).setUint16(0, bytes.length, true);
  payload.set(bytes, 4);
  if (network) return packageRuntime("wasm-v2", "94261a749cb258d8c601dcf5394205bc2d87d3b709a1b1c7cc6b8b67042f398a", payload, 86784 + 12, signal);
  return packageRuntime("wasm-v1", "1a48e14ea19bd1e8aeb7dafcaf6797a1657111551d31ac9a21f0637e57f1c2e6", payload, 38081 + 12, signal);
}

export async function packageNative(code: Uint8Array, data: Uint8Array, signal: AbortSignal) {
  if (!code.length || code.length>131072 || data.length!==17408) throw Error("Invalid native image size");
  return packageRuntime("native-v2", "710804fab3beed0d071e29c0b9b436545416572b8ce7571469785edb129dfacd", code, 0xe67b0, signal, data);
}

async function packageRuntime(version: string, hash: string, instructions: Uint8Array, offset: number, signal: AbortSignal, initial?: Uint8Array) {
  const parts = version === "wasm-v2" || version === "native-v2" ? ["base-0.bin","base-1.bin","base-2.bin"] : ["base.bin"];
  const buffers = await Promise.all(parts.map(async part => {
    const response = await fetch(`/firmware/${version}/${part}`, {signal, cache: "force-cache"});
    if (!response.ok) throw Error("Could not load the board runtime. Retry when online.");
    return response.arrayBuffer();
  }));
  const image = new Uint8Array(await new Blob(buffers).arrayBuffer());
  if (await digest(image) !== hash) throw Error("Invalid board runtime. Reload FLUX before retrying.");

  // Both app segments contribute to the XOR. Replace the original marker
  // bytes as well as zero padding before recomputing the appended digest.
  const app = image.subarray(0x10000);
  const checksum = app.length - 33;
  function patch(position: number, bytes: Uint8Array) {
    let xor = app[checksum]!;
    for (const b of bytes) {
      xor ^= app[position]! ^ b;
      app[position++] = b;
    }
    app[checksum] = xor;
  }
  patch(offset, instructions);
  if (initial) patch(0x155c7, initial);
  app.set(new Uint8Array(await crypto.subtle.digest("SHA-256", app.subarray(0, checksum+1))), checksum+1);

  const name = initial ? "flux_native.ino.bin" : version === "gpio-v1" ? "flux_gpio.ino.bin" : "flux_wasm.ino.bin";
  const segments = [...layout, [name, 0x10000, app.length] as const];
  return Promise.all(segments.map(async ([name, address, bytes]) => {
    const data = image.slice(address, address+bytes);
    let raw = "";
    for (let i = 0; i < bytes; i += 8192) raw += String.fromCharCode(...data.subarray(i,i+8192));
    return {name, address, addressHex: "0x"+address.toString(16), bytes,
      sha256: await digest(data), dataBase64: btoa(raw)};
  }));
}
