# FLUX Terminal for ESP32-WROOM

Run FLUX on your own computer to compile trusted Arduino sketches without Vercel Sandbox. Local mode uses the Arduino CLI installed on that computer. Browser USB access is handled separately by Web Serial. The hosted FLUX site can use the terminal with cloud builds or flash saved firmware, but cannot launch the CLI on your laptop.

## Windows setup

1. Install Node.js 22 or 24 LTS and [Arduino CLI](https://arduino.github.io/arduino-cli/latest/installation/). Open a new PowerShell window and confirm that `arduino-cli version` works.
2. Install the ESP32 core and libraries once. The commands below target the tested 3.1.1 board package. If you already use another version, check `arduino-cli core list` before changing it. Installing a different version changes the active core for other projects too.

```powershell
$index = "https://espressif.github.io/arduino-esp32/package_esp32_index.json"
arduino-cli core update-index --additional-urls $index
arduino-cli core install esp32:esp32@3.1.1 --additional-urls $index
arduino-cli lib install "PubSubClient" "ArduinoJson" "DHT sensor library" "Adafruit Unified Sensor"
```

3. Keep the whole repository together. The compiler uses the bundled firmware/sdk/FluxClient library. Configure apps/web/.env.local as in [SETUP](SETUP.md) and use your normal FLUX login. Never upload that file.
4. Double-click **Start-FLUX.cmd**. Open http://127.0.0.1:3001 in desktop Chrome or Edge. Use this exact address. The development server accepts local build requests only from its own loopback origin. Do not expose it through a tunnel or reverse proxy.
5. Open a project, then **Firmware Studio → Code Studio**. Select **Local · Arduino CLI**. Review the source, then type **compile** and confirm. No automatic cloud retry occurs. The first build can take several minutes.
6. Connect the ESP32 with a USB data cable. Close other serial monitors. Type **upload**, review the overwrite prompt and select the port. Use **monitor** to inspect startup. For firmware supporting local provisioning, use Quick Setup to write credentials separately.

## Commands

| Command | Action |
| --- | --- |
| help | List commands |
| status | Show selected compiler, matching artifact and serial state |
| compile | Build the open sketch with the selected compiler |
| cancel | Request cancellation during a build |
| upload | Confirm a USB flash of the matching build |
| image | Download a verified 4 MB simulation image for the classic ESP32 |
| monitor | Open the serial monitor |
| clear | Clear the terminal output |

An optional `flux` prefix works with all commands. This is a restricted command interface. It does not interpret shell commands.

## Limits

Local compilation runs with your computer's permissions. Compile only trusted source and libraries. FLUX uses a temporary sketch directory, but Arduino CLI may retain build caches. Keep secrets out of source, saved sketches, logs and firmware downloads. Existing project, authentication and telemetry services still require network connectivity. The compiler targets the classic ESP32 with 4 MB flash and standard partition layout. A successful compile verifies the firmware files only. Confirm wiring, serial startup and actual device behaviour separately.

## Try a sketch without hardware

After compiling, enter **image**. Open [Espressif’s browser emulator](https://espressif.github.io/esp-emulator/), select ESP32, load flux-esp32-simulation.bin at offset 0 and run it. Start with Blink on GPIO 25 and watch the GPIO panel. This is an external emulator. Real network access requires additional relay software. Use only non-sensitive test builds. The image has erased gaps, including the provisioning area. Use **upload** for physical hardware.
