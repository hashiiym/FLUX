# FLUX Universal Browser-Flashable ESP32-WROOM Firmware (`0.8.0`)

This folder contains the credential-free, NVS-provisioned ESP32-WROOM Arduino sketch used by FLUX's WebSerial USB flasher (`apps/web/public/firmware/esp32-wroom/v0.8.0/`).

## Security Design
- **Zero embedded secrets:** The compiled `.merged.bin` binary contains no Wi-Fi passwords, MQTT passwords, Device IDs, or Root CA certificates.
- **Local USB Serial provisioning only:** Wi-Fi, Root CA PEM, Device UUID, MQTT username, and MQTT password are sent directly from your browser to ESP32 `Preferences` (NVS) over local USB Serial (`115200` baud). Wi-Fi credentials are never sent to FLUX cloud servers.

## Rebuilding the Verified Binary
```bash
arduino-cli compile \
  --fqbn esp32:esp32:esp32 \
  --library firmware/sdk/FluxClient \
  --output-dir /tmp/flux-wroom-build \
  firmware/webflash/flux_wroom_universal
```
Then copy `flux_wroom_universal.ino.merged.bin` into `apps/web/public/firmware/esp32-wroom/v0.8.0/` and update its SHA-256 checksum & size inside `manifest.json`.
