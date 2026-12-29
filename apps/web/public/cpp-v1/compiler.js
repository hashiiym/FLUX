// One disposable worker per build. Never execute the user's module on the page.
self.onmessage = async ({data: {source, headers}}) => {
  try {
    const baseUrl = new URL("/clang-0.3.0/", self.location.href).href;
    importScripts(baseUrl + "clang-wasm-toolchain.global.js");
    const {createToolchain, compilerDiagnostics} = self.clangWasmToolchain;
    const t = await createToolchain({baseUrl});
    const r = t.runtime;
    const core = await fetch("/cpp-v1/Arduino.h");
    if (!core.ok) throw Error("Cannot load the FLUX board definitions.");
    t.addFile("Arduino.h", await core.text());
    for (const {name, content} of headers) t.addFile(name, content);
    t.addFile("sketch.cpp", `#include "Arduino.h"
#line 1 "sketch.ino"
${source}
#line 1 "FLUX"
extern "C" void __wasm_call_ctors();
extern "C" void beginSketch(){ __wasm_call_ctors(); setup(); }
extern "C" void runSketch(){ loop(); }
`);
    const {raw,error} = await t.captureCompilerOutput(async () => {
      await r.run(await r.getModule(r.assetUrls.clang), r.log, "clang", "-cc1",
        "-triple", "wasm32-unknown-unknown", "-emit-obj", "-std=c++17", "-Oz",
        "-I.", "-x", "c++", "sketch.cpp", "-o", "sketch.o");
      await r.run(await r.getModule(r.assetUrls.lld), r.log, "wasm-ld",
        "--no-entry", "--allow-undefined", "--export=beginSketch", "--export=runSketch",
        "--initial-memory=65536", "--max-memory=65536", "-z", "stack-size=8192",
        "--strip-all", "sketch.o", "-o", "sketch.wasm");
    });
    if (error) throw Error(compilerDiagnostics(raw).join("\n").slice(0,3000) || error.message);
    const bytes = Uint8Array.from(r.memfs.getFileContents("sketch.wasm"));
    if (bytes.length > 32768) throw Error("Sketch exceeds the 32 KiB beta program limit.");
    const compiled = await WebAssembly.compile(bytes);
    for (const item of WebAssembly.Module.imports(compiled)) {
      if (item.module !== "env" || item.name !== "flux_io" || item.kind !== "function")
        throw Error("Unsupported function in this beta: " + item.name);
    }
    self.postMessage({bytes}, [bytes.buffer]);
  } catch (error) {
    self.postMessage({error: error.message || "C++ build failed."});
  }
};
