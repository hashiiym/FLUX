// @vitest-environment node
import {readFileSync} from "node:fs";
import {it, expect, vi, afterEach} from "vitest";
import {cppBetaEnabled} from "./cpp-beta";
import {packageCpp} from "./gpio-image";
import {verifySegments} from "./build-artifact";

afterEach(() => { vi.unstubAllGlobals(); });
it("supports a ten-member pilot and rejects an oversized configured list", () => {
  const ids = Array.from({length:10}, (_,i) => "tester-" + i);
  expect(ids.every(id => cppBetaEnabled(id, ids.join(", ")))).toBe(true);
  expect(cppBetaEnabled("other", ids.join(","))).toBe(false);
  expect(cppBetaEnabled(ids[0]!, [...ids,"extra"].join(","))).toBe(false);
  expect(cppBetaEnabled("member")).toBe(true);
});

it("patches the wasm payload, ESP checksum and hash without touching the boot regions", async () => {
  const base = readFileSync("public/firmware/wasm-v1/base.bin");
  vi.stubGlobal("fetch", async () => new Response(base));
  const bytes = Uint8Array.of(0,97,115,109,1,0,0,0);
  const files = await verifySegments(await packageCpp(bytes, new AbortController().signal));
  const app = files["flux_wasm.ino.bin"]!;
  const offset = base.indexOf("FLUX_WASM_V1") - 65536;
  expect(app.slice(offset+16, offset+24)).toEqual(bytes);
  expect(app[offset+12]).toBe(bytes.length);
  expect(app.at(-33)).toBe(bytes.reduce((a,b) => a^b, base.at(-33)! ^ bytes.length));
  expect(new Uint8Array(await crypto.subtle.digest("SHA-256", app.slice(0,-32)))).toEqual(app.slice(-32));
  expect(Buffer.from(files["bootloader.bin"]!).equals(base.subarray(4096,4096+24976))).toBe(true);
});

it("blocks oversized programs and modified firmware", async () => {
  const signal = new AbortController().signal;
  await expect(packageCpp(new Uint8Array(32769), signal)).rejects.toThrow(/size/);
  vi.stubGlobal("fetch", async () => new Response("damaged"));
  await expect(packageCpp(new Uint8Array(12), signal)).rejects.toThrow(/Invalid board/);
});

import {cppTelemetry, splitProject} from "./cpp-build";

it("accepts source libraries and rejects shadowed SDK files and duplicate filenames", () => {
  const files = [...cppTelemetry.files,{name:"Scale.h",content:"int scale(int);"},{name:"Scale.cpp",content:"int scale(int n){return n*2;}"}];
  expect(splitProject(files,[]).headers).toEqual(files.slice(1));
  for (const name of ["WiFi.h","scale.h","../attack.h","Arduino.h","extra.ino"]) {
    expect(() => splitProject([...files,{name,content:""}],[])).toThrow();
  }
});

it("reassembles the pinned network runtime and patches its app segment", async () => {
  vi.stubGlobal("fetch", async (url:string) => new Response(readFileSync("public"+url)));
  const bytes = Uint8Array.of(0,97,115,109,1,0,0,0);
  const files = await verifySegments(await packageCpp(bytes,new AbortController().signal,true));
  const app = files["flux_wasm.ino.bin"]!;
  const marker = Buffer.from(app).indexOf("FLUX_WASM_V2");
  expect(marker).toBeGreaterThan(0);
  expect(app.slice(marker+16,marker+24)).toEqual(bytes);
  expect(new Uint8Array(await crypto.subtle.digest("SHA-256",app.slice(0,-32)))).toEqual(app.slice(-32));
});
