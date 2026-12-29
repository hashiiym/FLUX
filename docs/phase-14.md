# Phase 14 · FLUX browser C++ pilot

Open a project in desktop Chrome or Edge over HTTPS. In Firmware Studio choose Try C++ Blink, edit the delay, then Build C++ in Browser. The first build downloads roughly 28 MB of versioned compiler assets. Subsequent builds can use the HTTP cache. A build works without USB and without consuming cloud build quota. Only connect a classic 4 MB ESP32-WROOM for Flash USB. This replaces existing firmware and writes the default partition table. Back up any important data first. Check Serial at 115200 for “Cycle completed” after five pulses. Never flash untrusted sketches.

## Libraries

Expand FLUX Library Manager. Install FluxBlink.h and click Include. Keep the inserted include and replace the rest with the two functions below.

```cpp
void setup() {}
void loop() { fluxBlink(27, 250); }
```

Build again. Download saves the header to disk. Install checks the bundled SHA-256 and stores a copy for the current account in this browser. Remove and rebuild to verify the missing-header diagnostic. Other supported headers are FluxTimer.h and FluxButton.h. No arbitrary registry packages or uploads in this pilot.

## Scope and limits

Clang and wasm-ld run inside a disposable worker. The output is WebAssembly interpreted by wasm3 on the ESP32. The sketch is compiled as C++17 with explicit declarations, one .ino, 64 KiB source, 32 KiB module, 64 KiB linear memory and 8 KiB linker stack. The worker stops after two minutes. The on-board interpreter has no execution timeout. An infinite loop can hang the sketch and require reflashing. A successful build does not guarantee correct runtime behavior.

Arduino.h exposes pinMode (INPUT or OUTPUT), digitalRead, digitalWrite, delay, millis, Serial.begin and basic string and integer print/println. Use GPIO 2, 4, 5, 12–19, 21–23, 25–27, 32 or 33 subject to board wiring and boot pin constraints. Configure before use. No full Arduino SDK, STL, Wi-Fi, MQTT, FluxClient, native Xtensa code generation or other board families in this mode. Cloud compilation stays separate with its existing quotas. Saving a sketch still uses normal project storage.

## Pilot operations

Existing authenticated project members can see the mode by default. To limit the Studio controls, set server environment variable FLUX_CPP_BETA_USER_IDS to a comma-separated list of up to ten Supabase user UUIDs and redeploy. More than ten distinct IDs hides the controls for everyone. Static compiler files are public. This flag does not cap accounts or simultaneous builds. Compilation uses each tester's computer. Budget around 280 MB of static transfer for ten cold starts plus firmware and app files. Monitor bandwidth, browser memory and device failures before expanding.

Run npm ci and npm run build in apps/web. The prebuild and predev scripts publish the pinned compiler assets and notices. Run npm run start then FLUX_TEST_TEN=1 npx playwright test e2e/phase14.spec.ts --project=chromium-desktop for ten concurrent worker builds on one machine. This checks compilation and host calls independently of auth, database traffic or USB.

## Runtime maintenance

Only maintainers rebuilding the base image need the ESP32 toolchain. Use Arduino ESP32 3.1.1 and wasm3 v0.5.0. Create a local Arduino library with name=wasm3, version=0.5.0 and architectures=* in library.properties. Copy source/*.h and m3_{bind,code,compile,core,emit,env,exec,function,info,module,parse}.c from wasm3 into its src directory. Retain LICENSE.wasm3.

```sh
arduino-cli compile --fqbn esp32:esp32:esp32 --library /path/to/wasm3 --output-dir out firmware/esp32/flux_wasm
head -c 65536 out/flux_wasm.ino.merged.bin > base.bin
cat out/flux_wasm.ino.bin >> base.bin
```

Before shipping a rebuilt image, confirm the bootloader and partition sizes, locate FLUX_WASM_V1 in the app, verify the following 32772 bytes are zero and update the patch offset and SHA-256 in gpio-image.ts. Bump the runtime URL, snapshot ID and library versions on incompatible changes. Run unit tests, emulator and physical board checks before release.
