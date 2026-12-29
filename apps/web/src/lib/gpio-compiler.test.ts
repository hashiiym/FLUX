// @vitest-environment node
import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import { browserBlink } from "./browser-build";
import { browserGpioBuild } from "./gpio-image";
import { compileGpio } from "./gpio-compiler";
import { verifySegments } from "./build-artifact";

const blink = browserBlink.files[0]!.content;
afterEach(() => { vi.unstubAllGlobals(); });

it("builds a verified four-region ESP32 image from the bundled GPIO runtime", async () => {
  const base = readFileSync("public/firmware/gpio-v1/base.bin");
  const request = vi.fn(async () => new Response(base));
  vi.stubGlobal("fetch", request);
  const parts = await browserGpioBuild(blink, new AbortController().signal);
  const verified = await verifySegments(parts);
  const app = verified["flux_gpio.ino.bin"]!;
  expect(app.slice(304,308)).toEqual(Uint8Array.of(1,27,0,0));
  expect(new Uint8Array(await crypto.subtle.digest("SHA-256", app.slice(0,-32)))).toEqual(app.slice(-32));
  expect(request).toHaveBeenCalledTimes(1);
  expect(request.mock.calls[0]).toEqual(["/firmware/gpio-v1/base.bin", expect.anything()]);
});

it("encodes edited output pins and timing", () => {
  const changed = compileGpio(blink.replace("27","25").replaceAll("1000","500"));
  expect(changed[1]).toBe(25);
  expect(Array.from(changed).join(",")).toContain("3,0,244,1");
});

it("rejects unsupported libraries, reserved pins and loops without delays", () => {
  expect(() => compileGpio("#include <WiFi.h>\n"+blink)).toThrow();
  expect(() => compileGpio(blink.replace("27","6"))).toThrow();
  expect(() => compileGpio(blink.replaceAll("1000","0"))).toThrow();
});
