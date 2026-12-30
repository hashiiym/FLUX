# Phase 15 · FLUX Native alpha

## Try it

Open Firmware Studio in desktop Chrome or Edge, choose **Try C++ Blink**, edit the delay and choose **Build Native · Alpha**. Check for **Native Xtensa** and download the full flash ZIP. The first build downloads the cached Clang assets and a versioned 4 MB ESP32-WROOM board template. USB is only needed for flashing and serial monitoring.

Use a spare classic ESP32-WROOM with a default 4 MB flash layout. Back up any existing data and firmware before flashing. Use Flash USB and check Serial Monitor at 115200 for the startup line `FLUX Native v1` followed by `Cycle completed`. If using the telemetry example, follow the USB configuration steps in phase-14.md. Do not flash the stock firmware over the sketch. No automatic cloud fallback occurs.

Only flash trusted code. The device executes machine code, and a bad sketch can hang the device or access connected peripherals. Compilation does not validate wiring or timing. The saved build is specific to the board profile, project files and installed FLUX header set.

## What runs where

1. The browser runs Clang and wasm-ld to compile and link the sketch and portable source files into an intermediate module. The worker checks its validity and imports. The intermediate format uses 32-bit WebAssembly types and layout.
2. The FLUX backend translates supported functions into little-endian Xtensa LX6 instructions using the windowed ABI. It assigns frame slots, resolves branch and call offsets and populates constants and data. Unsupported operations stop the build.
3. The browser verifies the SHA-256 of the board template, places native code into mapped flash and initial values into read-only data, updates the ESP XOR checksum and appended SHA-256 and prepares the four flash regions. The board enters the generated setup and loop functions directly. No wasm3 interpreter is included in this template.

This is a limited ahead-of-time compiler. It uses a prelinked Arduino ESP32 core and board services. It does not port the full Xtensa GCC toolchain or reproduce the Arduino build system. The intermediate data model and host calls still impose overhead. No performance advantage has been measured.

## Compatibility

- Supported operations include integer arithmetic, direct calls, globals, basic branches and loops, byte/halfword/word data access, GPIO, timing and basic serial output. The existing FLUX networking subset is linked. Use short loops for MQTT service.
- Native-only functions include analogWrite(pin, duty) with 0–255 duty on supported output pins, Wire.begin() on the default I2C bus, basic byte transactions and reads up to 128 bytes, SPI.begin() and SPI.transfer(byte) on default pins. Chip-select is manual. See the supplied Wire.h and SPI.h for exact signatures. These are partial interfaces.
- Limitations include 32 KiB machine code, 16 KiB initialized data, 64 KiB linear data RAM, 28 globals, 224 large constants, 54 frame values and up to five integer function arguments. Recursion, indirect calls, 64-bit and floating-point operations, many C++ runtime features, arbitrary hardware drivers and precompiled libraries are outside this profile. Optimizations can change which instructions a sketch needs. Use the existing browser compiler for its broader instruction support.
- Hardware verification is still required for USB flashing, buses, real sensors, Wi-Fi, TLS and dashboard commands. The emulator checks CPU behavior and virtual peripherals.

## Repeatable checks

From apps/web, install the locked dependencies, install Playwright Chromium, run npm run build, then run npx playwright test e2e/phase15.spec.ts --project=chromium-desktop. The test uses the actual browser compiler with two translation units, packages flash segments and boots the image with the test-only esp32-emu dependency. Unit checks cover the entry opcodes, invalid programs, recursion and the checksum across all six application segments.

## Rebuild the board template

Maintainers only. From the repository root with Arduino CLI, Arduino ESP32 3.1.1 and matching dependencies installed, run the following.

```sh
arduino-cli lib install PubSubClient@2.8.0 ArduinoJson@7.4.3
arduino-cli compile --fqbn esp32:esp32:esp32 --library firmware/sdk/FluxClient --output-dir out firmware/esp32/flux_native
head -c 65536 out/flux_native.ino.merged.bin > base.bin
cat out/flux_native.ino.bin >> base.bin
sha256sum base.bin
split -b 450000 -d -a 1 --additional-suffix=.bin base.bin base-
```

The native and interpreted board profiles currently share identical network.h source copies. Keep them synchronized. Never assume a rebuilt image has the same layout. Locate nativeSetup and nativeLoop with xtensa-esp32-elf-nm and map the addresses through the image segments from esptool image_info. For v1, the 32 KiB slot begins at app offset 0xe463c and the second entry is four bytes later. The 17408-byte data slot begins at FLUX_NATIVE_V1 at offset 0x15508. Validate the slots, update the hash and offsets in gpio-image.ts, version the static assets and snapshot ID and rerun the tests.
