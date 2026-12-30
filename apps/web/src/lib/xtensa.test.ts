// @vitest-environment node
import { readFileSync } from "node:fs";
import { expect, it, vi, afterEach } from "vitest";
import { lowerXtensa } from "./xtensa";
import { packageNative } from "./gpio-image";
import { verifySegments } from "./build-artifact";

// Minimal () -> () module with two exported functions.
function fixture(first: number[] = []) {
  const name = (s: string) => [s.length, ...Buffer.from(s)];
  const exports = [2, ...name("beginSketch"), 0, 0, ...name("runSketch"), 0, 1];
  const code = [2, first.length + 2, 0, ...first, 11, 2, 0, 11];
  return Uint8Array.from([
    0,
    97,
    115,
    109,
    1,
    0,
    0,
    0,
    1,
    4,
    1,
    96,
    0,
    0,
    3,
    3,
    2,
    0,
    0,
    7,
    exports.length,
    ...exports,
    10,
    code.length,
    ...code,
  ]);
}
afterEach(() => {
  vi.unstubAllGlobals();
});
it("emits two aligned LX6 entry points with windowed return", () => {
  const { code } = lowerXtensa(fixture());
  expect(Array.from(code.slice(0, 14))).toEqual([
    6, 1, 0, 0, 6, 2, 0, 0, 0x36, 1, 4, 0x90, 0, 0,
  ]);
});
it("rejects malformed input, recursion and unsupported operations", () => {
  expect(() => lowerXtensa(fixture().slice(0, 12))).toThrow();
  expect(() => lowerXtensa(fixture([16, 0]))).toThrow(/recursion/);
  expect(() => lowerXtensa(fixture([0x11, 0, 0]))).toThrow(/opcode/);
});
it("links machine code and data, preserving ESP segment checksum and SHA-256", async () => {
  vi.stubGlobal(
    "fetch",
    async (url: string) => new Response(readFileSync("public" + url)),
  );
  const { code, data } = lowerXtensa(fixture());
  const parts = await packageNative(code, data, new AbortController().signal);
  const app = (await verifySegments(parts))["flux_native.ino.bin"]!;
  expect(app.slice(0xe67b0, 0xe67b0 + code.length)).toEqual(code);
  const view = new DataView(app.buffer, app.byteOffset, app.length);
  let offset = 24,
    xor = 0xef;
  for (let i = 0; i < app[1]!; i++) {
    const length = view.getUint32(offset + 4, true);
    offset += 8;
    for (const byte of app.subarray(offset, offset + length)) xor ^= byte;
    offset += length;
  }
  expect(xor).toBe(app.at(-33));
  expect(
    new Uint8Array(await crypto.subtle.digest("SHA-256", app.slice(0, -32))),
  ).toEqual(app.slice(-32));
});

it("preserves both words of an i64 constant and floating point sign bits", () => {
  const result = lowerXtensa(
    fixture([
      0x42, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x80, 0x01, 26, 0x43, 0,
      0, 0, 0x80, 26,
    ]),
  );
  const pool = new DataView(result.data.buffer);
  expect(pool.getUint32(256, true)).toBe(0x01000000);
  expect(pool.getUint32(260, true)).toBe(0x80000000);
  expect(result.data[2]).toBe(2);
});

it("rejects unknown extended instructions and malformed wide constants", () => {
  expect(() => lowerXtensa(fixture([0xfc, 9, 0]))).toThrow(/bulk/);
  expect(() => lowerXtensa(fixture([0x42, ...Array(10).fill(128)]))).toThrow(
    /integer/,
  );
  expect(() => lowerXtensa(fixture([0x44, 1]))).toThrow(/Truncated/);
});

it("excludes oversized native images before loading any firmware assets", async () => {
  const load = vi.fn();
  vi.stubGlobal("fetch", load);
  await expect(
    packageNative(
      new Uint8Array(131073),
      new Uint8Array(17408),
      new AbortController().signal,
    ),
  ).rejects.toThrow(/size/);
  expect(load).not.toHaveBeenCalled();
});
