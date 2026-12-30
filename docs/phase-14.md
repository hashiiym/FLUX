# Phase 14 · FLUX browser C++ pilot

Open a project in desktop Chrome or Edge over HTTPS. In Firmware Studio choose Try C++ Blink, edit the delay, then Build C++ in Browser. The first build downloads roughly 28 MB of versioned compiler assets. Subsequent builds can use the HTTP cache. A build works without USB and without consuming cloud build quota. Only connect a classic 4 MB ESP32-WROOM for Flash USB. This replaces existing firmware and writes the default partition table. Back up any important data first. Check Serial at 115200 for “Cycle completed” after five pulses. Never flash untrusted sketches.

## Phase 14.1 network pilot

1. Register a test device, keep its MQTT credentials and root CA available and create a numeric datastream named `rssi` in dBm. Select this device in Firmware Studio.
2. Choose **Try Wi-Fi telemetry**, then **Build C++ in Browser**. Click **Flash USB** once. This replaces the existing firmware. The network image uses the default ESP32 partition layout.
3. Close Serial Monitor. In **Quick Setup**, go straight to **Configure Device Over USB & Test Connection**. Skip the firmware flash section or the stock firmware will overwrite this sketch. Use the correct device credentials, Wi-Fi and CA. The native SDK reads these from the existing flux NVS namespace. Never place credentials in source, a library or a saved project.
4. Open Serial Monitor at 115200 after provisioning releases USB. Allow time for Wi-Fi, NTP and TLS. Check for `MQTTS connected`, then `Published rssi` and a recent negative value in the device dashboard. A successful flash or a saved configuration alone does not confirm telemetry. Check the board, broker and dashboard separately.
5. Optionally uncomment `flux.bindSwitch("led", 27)` with an appropriate external LED circuit and a boolean command channel named led. Rebuild, flash, then check both states and acknowledgements.

The board runs the native FluxClient 0.1.0 SDK over TLS with the configured broker and device topics. The browser bridge exposes begin(), isConnected(), shouldPublishNow(), isTimeSynced(), publishSingle() for signed 32-bit, boolean or float values and one bindSwitch() mapping. WiFi.h exposes status(), isConnected() and RSSI(). Use short loops. The runtime services MQTT between iterations. Long delays, lost Wi-Fi or long-running code can stall USB provisioning or messages. ADC1 input on GPIO 32–36 and 39 uses analogRead(). No generic sockets, user-selected topics, arbitrary command callbacks or direct credential access through these APIs. The board retains configuration across flashes, so only run trusted code and use a dedicated test device.

## Libraries

Expand FLUX Library Manager. Install FluxBlink.h and click Include. Keep the inserted include and replace the rest with the two functions below.

```cpp
void setup() {}
void loop() { fluxBlink(27, 250); }
```

Build again. Download saves the header to disk. Install checks the bundled SHA-256 and stores a copy for the current account in this browser. Remove and rebuild to verify the missing-header diagnostic. Other supported headers are FluxTimer.h and FluxButton.h. ArduinoJson 7.4.3 is available for small JSON documents. The catalog uses the upstream single header with std::stream and std::string disabled. Its MIT notice is included next to the header.

For portable libraries, use the file selector in the manager. Select related .h, .hpp, .c and .cpp files together, add the header include in your .ino and save. These imports become editable sketch tabs. Each translation unit compiles separately. The project limit is 12 files including the one .ino, up to 64 KiB per imported file. Supply dependencies explicitly. ZIP archives, nested directories, precompiled archives, native drivers, assembly and arbitrary Arduino cores are unsupported. Code that needs missing OS or SDK calls should fail compilation. Test with actual hardware before deployment.

## Scope and limits

Clang and wasm-ld run inside a disposable worker. The output is WebAssembly interpreted by wasm3 on the ESP32. The sketch is compiled as C++17 with explicit declarations, one .ino, 64 KiB source, 32 KiB module, 64 KiB linear memory and 8 KiB linker stack. The worker stops after two minutes. The on-board interpreter has no execution timeout. An infinite loop can hang the sketch and require reflashing. A successful build does not guarantee correct runtime behavior.

Arduino.h exposes pinMode (INPUT or OUTPUT), digitalRead, digitalWrite, delay, millis, Serial.begin and basic string and integer print/println. Use GPIO 2, 4, 5, 12–19, 21–23, 25–27, 32 or 33 subject to board wiring and boot pin constraints. Configure before use. The browser supports a subset of the Arduino SDK and C/C++ runtime. It cannot produce native Xtensa instructions or target other board families. Cloud compilation stays separate with its existing quotas. Saving a sketch still uses normal project storage.

## Pilot operations

Existing authenticated project members can see the mode by default. To limit the Studio controls, set server environment variable FLUX_CPP_BETA_USER_IDS to a comma-separated list of up to ten Supabase user UUIDs and redeploy. More than ten distinct IDs hides the controls for everyone. Static compiler files are public. This flag does not cap accounts or simultaneous builds. Compilation uses each tester's computer. Budget around 280 MB of static transfer for ten cold starts plus firmware and app files. Monitor bandwidth, browser memory and device failures before expanding.

Run npm ci and npm run build in apps/web. The prebuild and predev scripts publish the pinned compiler assets and notices. Run npm run start then FLUX_TEST_TEN=1 npx playwright test e2e/phase14.spec.ts --project=chromium-desktop for ten concurrent worker builds on one machine. This checks compilation and host calls independently of auth, database traffic or USB.

## Runtime maintenance

Only maintainers rebuilding the base image need the ESP32 toolchain. Use Arduino ESP32 3.1.1 and wasm3 v0.5.0. Create a local Arduino library with name=wasm3, version=0.5.0 and architectures=* in library.properties. Copy source/*.h and m3_{bind,code,compile,core,emit,env,exec,function,info,module,parse}.c from wasm3 into its src directory. Retain LICENSE.wasm3.

```sh
arduino-cli lib install PubSubClient@2.8.0 ArduinoJson@7.4.3
arduino-cli compile --fqbn esp32:esp32:esp32 --library firmware/sdk/FluxClient --library /path/to/wasm3 --output-dir out firmware/esp32/flux_wasm
head -c 65536 out/flux_wasm.ino.merged.bin > base.bin
cat out/flux_wasm.ino.bin >> base.bin
split -b 450000 -d -a 1 --additional-suffix=.bin base.bin base-
```

The original offline image remains pinned from PR #10. The worker chooses v2 only for modules importing flux_net. Copy the three base parts to apps/web/public/firmware/wasm-v2. Before shipping a rebuilt image, confirm the bootloader and partition sizes, locate FLUX_WASM_V2 in the app, verify the following 32772 bytes are zero and update the patch offset and SHA-256 in gpio-image.ts. Bump the runtime URL, snapshot ID and library versions on incompatible changes. Run unit tests, emulator and physical board checks before release.
