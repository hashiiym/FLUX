# Phase 16 · FLUX Native v2

## Check a calibration calculation

1. In Firmware Studio choose **Try native sensor calibration** and **Build Native · Alpha**. The sample uses a fixed reading. No sensor is needed.
2. Confirm the result is labeled **Native Xtensa**. Download the ZIP for inspection or use Flash USB on a spare classic 4 MB ESP32-WROOM. Back up important data first and only run trusted sketches. Flashing overwrites the installed firmware.
3. Open Serial Monitor at 115200. After reset expect `FLUX Native v2` followed by `1 | 1.650 V`, `2 | 1.650 V` and increasing sample numbers.
4. Change the sample from 2048 to 1024 and rebuild and flash. Expect 0.825 V. This demonstrates the supplied scale factor and does not calibrate a physical ADC.

## Compiler changes

The browser still uses the Phase 15 Clang frontend. The native backend now accepts scalar floats, doubles and 64-bit integers in expressions, calls, globals and memory operations. It uses two 32-bit words per value. Direct calls pass the argument area in a register and return up to two words. The prelinked board image supplies compiled arithmetic helpers. The ESP32 runs the generated instructions and requires no WebAssembly interpreter.

This release adds numeric comparisons, conversions, shifts, bit operations, switch dispatch, memory copy and fill. Examples in the emulator suite cover C++ templates, arrays, structures, mixed arguments, signed values above 32 bits and math functions including sine and square root. Native Serial supports floating-point output with 0–9 digits after the decimal point and signed and unsigned long long output. The default floating precision is two decimal places.

## Limits and tradeoffs

- The image reserves 128 KiB for generated code, up from 32 KiB. The full native app uses about 95% of the default app partition even for small sketches. Budget space before linking more drivers.
- The intermediate module is capped at 128 KiB. The board has 16 KiB for initialized sketch data and 64 KiB of linear data memory. The compiler permits 28 globals, 192 large constants, 54 frame values, up to 16 scalar parameters and a maximum direct call depth of 28. Larger 512-byte frames reduce the previous depth allowance.
- Unsupported features include recursive calls, indirect function calls, exceptions, arbitrary native libraries and general Arduino SDK compatibility. Compiler optimizations can change the required features. Existing Browser C++ and Cloud Compile remain separate options.
- CPU emulation cannot establish physical sensor accuracy, timing, power consumption, USB reliability or live MQTT behavior.

## Reproduction

Use the prerequisites and template build commands in phase-15.md with the updated flux_native source and numeric.h. The current firmware uses ESP32 Arduino 3.1.1. This release changes the ABI and image slots. Do not use v1 offsets. For this specific build the 131072-byte executable slot starts at app offset 0xe67b0. The data marker FLUX_NATIVE_V2 begins at 0x155c7, followed by the remainder of a 17408-byte region. Confirm offsets against the ELF and image segments on every rebuild. The three 450000-byte or smaller chunks are stored in public/firmware/native-v2 and verified against the SHA-256 in gpio-image.ts. The snapshot version prevents a stored v1 artifact from appearing as a v2 build.

From apps/web run npm ci, npm run typecheck, npm run lint, npm test and npm run build. With Playwright Chromium available, run npx playwright test e2e/phase15.spec.ts --project=chromium-desktop to compile sketches in the browser and boot the resulting flash images in the emulator. The file includes Phase 15 regression coverage and Phase 16 acceptance tests.
