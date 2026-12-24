# FLUX Local Companion (`0.9.0`)

Opt-in loopback-only (`127.0.0.1:41935`) Arduino CLI & Serial Monitor service for **FLUX Firmware Studio**. User sketch code is compiled and flashed **only on your local workstation**, never on FLUX cloud servers.

## Usage

```bash
node tools/flux-companion/server.mjs
```

1. Ensure Arduino CLI and the `esp32:esp32` core are installed (auto-detected from `PATH`, `FLUX_ARDUINO_CLI_PATH`, or Arduino IDE's bundled CLI on Windows).
2. Copy the printed one-time Pairing Token into **Project -> Firmware -> Local Companion**.
3. Compile, monitor serial logs, and flash your connected `ESP32-WROOM` with explicit overwrite confirmation.

## Security Boundaries
- Binds strictly to `127.0.0.1` (non-loopback requests return `403`).
- Validates `Origin` against FLUX allowlisted origins and requires the printed pairing token on all `/api/*` endpoints.
- Restricts board target to `esp32:esp32:esp32`, validates filenames cleanly, runs inside isolated temp folders cleaned after completion, and redacts password macros from logs.
