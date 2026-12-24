import type { DocsArticle } from "../types";

interface TroubleshootEntry {
  slug: string;
  title: string;
  symptoms: string;
  causes: string[];
  steps: string[];
  solution: string;
}

const TROUBLESHOOT_ENTRIES: TroubleshootEntry[] = [
  {
    slug: "esp32-com-port-not-detected",
    title: "ESP32 COM port not detected",
    symptoms: "Chrome/Edge Web Serial chooser shows only Bluetooth ports (`COM5..COM15`) or no USB adapter.",
    causes: ["Charge-only USB cable without D+/D- data lines.", "Missing Silicon Labs CP210x or WCH CH340 USB-UART driver.", "Loose USB hub or underpowered port."],
    steps: ["Swap to a known data-capable USB cable directly on a motherboard/laptop USB port.", "Open Windows Device Manager -> **Ports (COM & LPT)** and inspect for yellow warning icons."],
    solution: "Install the matching Silicon Labs CP210x Universal Windows Driver or WCH CH340 driver, reconnect USB, then re-open the Web Serial chooser.",
  },
  {
    slug: "failed-to-open-serialport",
    title: "Failed to open SerialPort",
    symptoms: "`NetworkError: Failed to open serial port` when clicking Flash USB or Connect USB.",
    causes: ["Another process holds the COM port handle.", "Stale USB driver state after hot-unplugging during transfer."],
    steps: ["Close Arduino IDE, PlatformIO, PuTTY, or extra FLUX browser tabs.", "Unplug the ESP32 USB cable for 3 seconds and plug back in."],
    solution: "Ensure only one Web Serial consumer (either Flasher OR Serial Monitor) opens the port at a time, then retry.",
  },
  {
    slug: "com-port-already-occupied",
    title: "COM port already occupied",
    symptoms: "Port appears in chooser (`Silicon Labs CP210x (COM6)`) but refuses connection with access denied / busy.",
    causes: ["Arduino IDE Serial Monitor left open in background.", "Another Chrome tab still has Serial Monitor connected."],
    steps: ["Close all external terminal monitors.", "Inside FLUX Code Studio, click **Disconnect** in Serial Monitor before flashing (Code Studio also auto-closes its own monitor on Flash)."],
    solution: "Release all open serial handles and re-authorize the port.",
  },
  {
    slug: "usb-drivers",
    title: "USB drivers (CP210x and CH340)",
    symptoms: "Board appears as `USB2.0-Serial` or `CP2102 USB to UART Bridge Controller` with no COM port number.",
    causes: ["Fresh Windows/macOS machine lacks vendor VCP drivers."],
    steps: ["Check the tiny rectangular IC near the ESP32 USB port (`CP2102`, `CH340`, or `CH9102`)."],
    solution: "Download official drivers solely from Silicon Labs (`silabs.com`) or WCH (`wch-ic.com`) and reboot if prompted.",
  },
  {
    slug: "boot-and-en-button-recovery",
    title: "BOOT and EN button recovery",
    symptoms: "`Connecting........_____.....` times out waiting for packet header in Web Serial.",
    causes: ["Auto-reset DTR/RTS capacitor timing circuit on your DevKit needs manual strapping.", "GPIO 0 or GPIO 12 strapped externally."],
    steps: ["Disconnect anything wired to GPIO 0, GPIO 2, or GPIO 12.", "Hold **BOOT** (`IO0`), tap **EN/RST**, keep holding **BOOT** until `Writing at 0x00010000...` starts, then release."],
    solution: "Use manual BOOT+EN sequence (or add a 10 µF capacitor between EN and GND on stubborn clones).",
  },
  {
    slug: "browser-compatibility",
    title: "Browser compatibility (Web Serial)",
    symptoms: "Web Serial buttons report unsupported browser (Firefox, Safari, or mobile iOS/Android).",
    causes: ["Firefox, Safari, and mobile browsers do not expose `navigator.serial`."],
    steps: ["Check browser user agent and platform."],
    solution: "Use desktop **Google Chrome** or **Microsoft Edge** over HTTPS or `localhost`, OR use the **Arduino IDE Export** tab.",
  },
  {
    slug: "compilation-errors",
    title: "Compilation errors in Code Studio",
    symptoms: "Cloud build fails (`Failed`) and prints GCC syntax or linker errors in Output.",
    causes: ["Missing semicolon, typo in pin/variable name, or ESP32 core v2 vs v3 LEDC API signature (`ledcAttach` vs `ledcSetup`)."],
    steps: ["Scroll the **Output** panel to the first `error:` line and filename/line number.", "Remember the cloud sandbox runs ESP32 core `3.1.1` (`ledcAttach(pin, freq, res)`)."],
    solution: "Fix the syntax error, click **Compile** again, and inspect memory usage output.",
  },
  {
    slug: "missing-libraries",
    title: "Missing libraries",
    symptoms: "`fatal error: SomeSensor.h: No such file or directory` in Cloud Compile or Arduino IDE.",
    causes: ["Cloud sandbox caches only `FluxClient`, `PubSubClient`, `ArduinoJson`, `DHT`, and `Adafruit Unified Sensor`."],
    steps: ["Verify if your sensor can use standard GPIO/ADC or supported libraries.", "If custom third-party libraries are required, install them in desktop Arduino IDE."],
    solution: "Export your sketch to **Arduino IDE** where you can install any Library Manager package locally.",
  },
  {
    slug: "cloud-credential-rejection",
    title: "Cloud credential rejection",
    symptoms: "HTTP 400 error blocking build: `Keep Wi-Fi and MQTT passwords out of cloud build jobs`.",
    causes: ["Real password entered into `#define WIFI_PASSWORD` or `FLUX_MQTT_PASSWORD` in Code Studio."],
    steps: ["Replace password values with `\"YOUR_WIFI_PASSWORD\"` / `\"\"` or remove `secrets.h` when compiling USB-NVS sketches."],
    solution: "Compile credential-free, flash over USB, and inject real credentials strictly locally via **Quick Setup -> USB Provisioning**.",
  },
  {
    slug: "cloud-quota-limits",
    title: "Cloud quota limits reached",
    symptoms: "Banner reads `Cloud build limit reached. You can still flash a compiled firmware file.`",
    causes: ["Per-user daily/monthly build limit reached, global Hobby reserve reached, or admin kill switch active."],
    steps: ["Check your build count next to the board selector (`X/10 today`)."],
    solution: "Download/flash a previously compiled `.bin` via **Flash .bin**, use **Quick Setup** ready-made binary, or compile offline in **Arduino IDE**.",
  },
  {
    slug: "wifi-connection-failures",
    title: "Wi-Fi connection failures",
    symptoms: "Serial Monitor loops on connecting without receiving a local IP.",
    causes: ["Connected to a 5 GHz-only SSID (ESP32 supports 2.4 GHz `b/g/n` only).", "Typo in SSID or passphrase inside NVS / `secrets.h`."],
    steps: ["Confirm router 2.4 GHz band is enabled and test with a mobile 2.4 GHz hotspot."],
    solution: "Re-provision Wi-Fi cleanly via **Quick Setup -> USB Serial NVS** without recompiling.",
  },
  {
    slug: "mqtt-authentication-failures",
    title: "MQTT authentication failures (`rc=4` or `rc=5`)",
    symptoms: "Serial Monitor prints `[FLUX] MQTTS failed rc=5` (not authorized) or `rc=4` (bad credentials).",
    causes: ["User not yet added in EMQX Cloud Console.", "Wrong password flashed to NVS or device `revoked`.", "Missing 5 topic ACL rules."],
    steps: ["Verify EMQX Cloud Auth user matches `device.mqtt_username` cleanly.", "Click **Verify Broker Credentials** on Device Details to test live ACLs."],
    solution: "Ensure EMQX user + 5 ACL rules exist and re-enter the exact password into NVS via Quick Setup.",
  },
  {
    slug: "tls-certificate-failures",
    title: "TLS certificate failures (`rc=-2` / handshake fail)",
    symptoms: "Wi-Fi connects and NTP syncs, but `mqtt_.connect()` fails with SSL/TLS error.",
    causes: ["Missing or truncated `-----BEGIN CERTIFICATE-----` Root CA PEM.", "Unsynchronized NTP clock (`time(nullptr)` year < 2024 fails cert validity checks)."],
    steps: ["Verify `FLUX_SET_CA_BEGIN` saved full EMQX Root CA bytes.", "Verify UDP port 123 (NTP) is not blocked by router firewall."],
    solution: "Re-send the complete EMQX Root CA PEM via USB NVS provisioning.",
  },
  {
    slug: "device-remains-offline",
    title: "Device remains offline or stale",
    symptoms: "Serial Monitor shows publishes, or MQTTX shows packets, yet FLUX badge stays Offline / Pending.",
    causes: ["Device `provisioning_status` is still `pending` (broker verification not clicked).", "Telemetry keys missing or interval > `heartbeat_timeout_seconds`."],
    steps: ["Open **Device Details** and verify status is `Provisioned`.", "Check EMQX Data Integration rule stats and Supabase Edge Function logs."],
    solution: "Click **Verify Broker Credentials** and keep publish interval below `heartbeat_timeout_seconds` (default 180s).",
  },
  {
    slug: "incorrect-datastream-bindings",
    title: "Incorrect datastream bindings",
    symptoms: "Telemetry arrives in Developer Console `events`, or switch sends, but widget displays wrong or disabled state.",
    causes: ["Mismatched `channel_key` between firmware and datastream.", "Wrong `data_type` (e.g. string `\"true\"` instead of boolean `true`) or `direction` set to `telemetry` instead of `command`."],
    steps: ["Inspect raw payload JSON in **Developer Console**.", "Check widget binding in **Dashboard Studio -> Edit**."],
    solution: "Match firmware keys identically to `datastreams.channel_key` (`led_1`, `relay_1`, `rgb`, `rssi_dbm`).",
  },
  {
    slug: "commands-pending-without-ack",
    title: "Commands pending without ACK",
    symptoms: "Toggling a switch shows `Req: ON · pending`, then transitions to `timed_out` after 30 seconds.",
    causes: ["Device offline or not subscribed to `flux/v1/devices/{id}/commands`.", "Firmware `onCommand` callback returns `false` or uses wrong channel string.", "EMQX ACK webhook rule disabled."],
    steps: ["Confirm `flux.loop()` runs continuously in Arduino `loop()`.", "Check Serial Monitor for `[FLUX] <channel> -> ON` when toggling."],
    solution: "Ensure EMQX subscribe ACL allows `flux/v1/devices/{id}/commands` and firmware calls `flux.onCommand(...)` returning `true`.",
  },
  {
    slug: "rgb-common-anode-cathode-inversion",
    title: "RGB common-anode / common-cathode inversion",
    symptoms: "Sending `#FF0000` (Red) turns Red OFF and lights Green + Blue, or `#000000` leaves RGB full white.",
    causes: ["Common-anode RGB LED wired to `3V3` while firmware expects common-cathode (`GND`), or vice-versa."],
    steps: ["Check whether your RGB LED's longest common pin goes to `GND` (common-cathode) or `3V3` (common-anode)."],
    solution: "Flip `activeLow` in Hardware Builder + re-flash, OR set `#define FLUX_RGB_COMMON_ANODE_DEFAULT true` / USB NVS `\"anode\":true` in `flux_esp32_dual_led_rgb.ino`.",
  },
  {
    slug: "firmware-flashed-but-not-running",
    title: "Firmware flashed but not running",
    symptoms: "Flash succeeds (`100%`, `hard_reset`), yet LED stays dark and Serial Monitor prints nothing or shows boot loop.",
    causes: ["Board needs manual EN/RST press after USB flash.", "Flash app-only (`0x10000`) written onto board with incompatible partition table or corrupted SPI flash pin (`GPIO 6–11`) used in sketch."],
    steps: ["Press the physical **EN/RST** button while watching Serial Monitor at `115200` baud."],
    solution: "Use Cloud Code Studio's 4-segment flash (which writes matching `bootloader.bin`, `partitions.bin`, `boot_app0.bin`, and `.ino.bin`), or test with `flux_wroom_universal` binary first.",
  },
];

export const TROUBLESHOOTING_ARTICLES: DocsArticle[] = [
  {
    category: "troubleshooting",
    slug: "overview",
    title: "Troubleshooting Index",
    description: "Problem-specific diagnostic guides across USB drivers, Cloud Compile, TLS MQTT, ACKs, and RGB wiring.",
    status: "production",
    keywords: ["troubleshooting", "errors", "diagnostics"],
    blocks: [
      {
        type: "table",
        headers: ["Issue", "Most Common Fix"],
        rows: TROUBLESHOOT_ENTRIES.map((e) => [
          `[${e.title}](/docs/troubleshooting/${e.slug})`,
          e.solution,
        ]),
      },
    ],
  },
  ...TROUBLESHOOT_ENTRIES.map(
    (item): DocsArticle => ({
      category: "troubleshooting",
      slug: item.slug,
      title: item.title,
      description: item.symptoms,
      status: "production",
      keywords: [item.title.toLowerCase(), item.slug],
      blocks: [
        { type: "heading", level: 2, text: "Symptoms", id: "symptoms" },
        { type: "paragraph", text: item.symptoms },
        { type: "heading", level: 2, text: "Likely Causes", id: "causes" },
        { type: "list", items: item.causes },
        { type: "heading", level: 2, text: "Diagnostic Steps", id: "diagnostics" },
        { type: "list", ordered: true, items: item.steps },
        { type: "heading", level: 2, text: "Safe Solution", id: "solution" },
        { type: "callout", variant: "tip", title: "Resolution", body: item.solution },
      ],
    })
  ),
];
