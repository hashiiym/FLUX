// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { localNames, localRequestAllowed } from "./local-compile";

afterEach(() => { vi.unstubAllEnvs(); });

it("allows builds only on the opted-in local dev origin", () => {
  const url = "http://127.0.0.1:3001";
  const req = new Request(url, {method:"POST",headers:{host:"127.0.0.1:3001",origin:url,"sec-fetch-site":"same-origin","x-flux-build":"local"}});
  vi.stubEnv("NODE_ENV","development");
  vi.stubEnv("VERCEL",undefined);
  vi.stubEnv("FLUX_LOCAL_COMPILE","0");
  expect(localRequestAllowed(req)).toBe(false);
  vi.stubEnv("FLUX_LOCAL_COMPILE","1");
  expect(localRequestAllowed(req)).toBe(true);
  vi.stubEnv("NODE_ENV","production");
  expect(localRequestAllowed(req)).toBe(false);
  vi.stubEnv("NODE_ENV","development");
  req.headers.set("origin","https://example.com");
  expect(localRequestAllowed(req)).toBe(false);
});

it("maps the primary sketch and rejects ambiguous names", () => {
  const names = (...list:string[]) => localNames(list.map(name=>({name,content:""})));
  expect(names("main.ino","sensor.h")).toEqual(["flux_sketch.ino","sensor.h"]);
  for (const n of ["aux.h","../dir.h","flux_sketch.ino","SENSOR.H"]) {
    expect(()=>names("main.ino","sensor.h",n)).toThrow();
  }
  expect(()=>names("lib.cpp")).toThrow();
});
