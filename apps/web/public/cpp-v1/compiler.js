// One disposable worker per build. Never execute the user's module on the page.
self.onmessage = async ({data: {source, headers, native}}) => {
  try {
    const baseUrl = new URL("/clang-0.3.0/", self.location.href).href;
    importScripts(baseUrl + "clang-wasm-toolchain.global.js");
    const {createToolchain, compilerDiagnostics} = self.clangWasmToolchain;
    const t = await createToolchain({baseUrl});
    const r = t.runtime;
    const builtins = ["Arduino.h", "FluxClient.h", "WiFi.h"];
    if (native) builtins.push("Wire.h", "SPI.h");
    for (const file of builtins) {
      const response = await fetch("/cpp-v1/" + file);
      if (!response.ok) throw Error("Cannot load " + file);
      t.addFile(file, await response.text());
    }
    const names = new Set([...builtins, "sketch.cpp"].map(name => name.toLowerCase()));
    const inputs = ["sketch.cpp"];
    if (headers.length > 32) throw Error("Maximum 32 supporting files.");
    for (const {name, content} of headers) {
      if (!/^[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,63}\.(h|hpp|cpp|c)$/.test(name) || names.has(name.toLowerCase()))
        throw Error("Invalid, duplicate or reserved file: " + name);
      names.add(name.toLowerCase());
      t.addFile(name, content);
      if (/\.(cpp|c)$/.test(name)) inputs.push(name);
    }
    t.addFile("sketch.cpp", `#include "Arduino.h"
#line 1 "sketch.ino"
${source}
#line 1 "FLUX"
extern "C" void __wasm_call_ctors();
extern "C" void beginSketch(){ __wasm_call_ctors(); setup(); }
extern "C" void runSketch(){ loop(); }
`);
    const {raw,error} = await t.captureCompilerOutput(async () => {
      const clang = await r.getModule(r.assetUrls.clang);
      const objects = [];
      for (const input of inputs) {
        const object = "unit" + objects.length + ".o";
        const cpp = !input.endsWith(".c");
        await r.run(clang, r.log, "clang", "-cc1", "-triple", "wasm32-unknown-wasi",
          ...(native ? ["-DFLUX_NATIVE=1"] : []), "-DNDEBUG", "-DARDUINOJSON_ENABLE_STD_STREAM=0", "-DARDUINOJSON_ENABLE_STD_STRING=0",
          "-emit-obj", "-Oz", "-I.", "-ffunction-sections", "-fdata-sections",
          ...(cpp ? ["-std=c++17", "-isystem", "include/c++/v1"] : ["-std=c11"]),
          "-isystem", "lib/clang/22/include", "-isystem", "include/wasm32-wasi",
          "-x", cpp ? "c++" : "c", input, "-o", object);
        objects.push(object);
      }
      await r.run(await r.getModule(r.assetUrls.lld), r.log, "wasm-ld",
        "--no-entry", "--allow-undefined", "--export=beginSketch", "--export=runSketch",
        "--initial-memory=65536", "--max-memory=65536", "-z", "stack-size=8192",
        "--strip-all", "--compress-relocations", ...objects, "-Llib/wasm32-wasi", "-lc",
        "-Llib/clang/22/lib/wasi", "-lclang_rt.builtins-wasm32", "-o", "sketch.wasm");
    });
    if (error) throw Error(compilerDiagnostics(raw).join("\n").slice(0,3000) || error.message);
    const bytes = Uint8Array.from(r.memfs.getFileContents("sketch.wasm"));
    if (native && bytes.length > 131072) throw Error("Native intermediate module exceeds 128 KiB.");
    if (!native && bytes.length > 32768) throw Error("Program size " + bytes.length + " bytes exceeds the 32 KiB beta limit.");
    const compiled = await WebAssembly.compile(bytes);
    for (const item of WebAssembly.Module.imports(compiled)) {
      if (item.module !== "env" || !["flux_io","flux_net"].includes(item.name) && !(native && item.name === "flux_hw") || item.kind !== "function")
        throw Error("Unsupported function in this beta: " + item.name);
    }
    const network = WebAssembly.Module.imports(compiled).some(item => item.name === "flux_net");
    self.postMessage({bytes, network}, [bytes.buffer]);
  } catch (error) {
    self.postMessage({error: error.message || "C++ build failed."});
  }
};
