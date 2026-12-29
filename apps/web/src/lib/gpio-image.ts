import { digest } from "./build-artifact";
import { compileGpio } from "./gpio-compiler";

const baseHash = "a7c96559c4acfffa35f250dfb67e4cac23192a5cb84691aa379972d343e9a214";
const layout = [
  ["bootloader.bin", 0x1000, 24976],
  ["partitions.bin", 0x8000, 3072],
  ["boot_app0.bin", 0xe000, 8192],
  ["flux_gpio.ino.bin", 0x10000, 298336],
] as const;

export async function browserGpioBuild(source: string, signal: AbortSignal) {
  const instructions = compileGpio(source);
  const response = await fetch("/firmware/gpio-v1/base.bin", {signal, cache: "force-cache"});
  if (!response.ok) throw Error("Could not load the GPIO runtime. Retry when online.");
  const image = new Uint8Array(await response.arrayBuffer());
  if (await digest(image) !== baseHash) throw Error("Invalid GPIO runtime. Reload FLUX before retrying.");

  // The pinned app contains a zero-filled instruction area in the first data segment.
  // Update ESP image XOR checksum and appended SHA-256 after inserting the program.
  const app = image.subarray(0x10000);
  app.set(instructions, 288 + 16);
  const checksum = app.length - 33;
  for (const byte of instructions) app[checksum] = app[checksum]! ^ byte;
  app.set(new Uint8Array(await crypto.subtle.digest("SHA-256", app.subarray(0, checksum+1))), checksum+1);

  return Promise.all(layout.map(async ([name, address, bytes]) => {
    const data = image.slice(address, address+bytes);
    let raw = "";
    for (let i = 0; i < bytes; i += 8192) raw += String.fromCharCode(...data.subarray(i,i+8192));
    return {name, address, addressHex: "0x"+address.toString(16), bytes,
      sha256: await digest(data), dataBase64: btoa(raw)};
  }));
}
