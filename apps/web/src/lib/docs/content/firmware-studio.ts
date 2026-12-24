import type { DocsArticle } from "../types";

export const FIRMWARE_STUDIO_ARTICLES: DocsArticle[] = [
  {
    category: "firmware-studio",
    slug: "quick-setup",
    title: "Quick Setup",
    description: "Flash ready-made universal firmware and configure Wi-Fi/MQTT over USB without editing C++.",
    status: "preview",
    keywords: ["quick setup", "usb", "universal binary"],
    blocks: [
      {
        type: "paragraph",
        text: "Inside **Project -> Firmware -> Quick Setup**, beginners can review their assigned GPIO wiring, flash the prebuilt credential-free ESP32-WROOM binary via Web Serial, write Wi-Fi/MQTT credentials to local NVS memory over USB, and jump straight to their dashboard.",
      },
    ],
  },
  {
    category: "firmware-studio",
    slug: "code-studio",
    title: "Code Studio",
    description: "Companion-free Arduino C++ editor, cloud compiler, Web Serial flasher, and Serial Monitor.",
    status: "preview",
    keywords: ["code studio", "editor", "compile", "ide"],
    blocks: [
      {
        type: "paragraph",
        text: "**Code Studio** replaces external companion setup and local CLI installations with integrated browser tooling backed by isolated Vercel Sandbox compilation and Chrome/Edge Web Serial.",
      },
    ],
  },
  {
    category: "firmware-studio",
    slug: "multi-file-sketch-editing",
    title: "Multi-file sketch editing",
    description: "Adding `.h`, `.hpp`, `.cpp`, and `.c` tabs with Undo/Redo and C++ highlighting.",
    status: "preview",
    keywords: ["tabs", "secrets.h", "undo", "redo"],
    blocks: [
      {
        type: "paragraph",
        text: "A sketch requires at least one `.ino` file and supports up to **12 tabs** (`.ino`, `.h`, `.hpp`, `.cpp`, `.c`, max 64 KB per file). Use the left explorer to create new headers cleanly or toggle syntax highlighting.",
      },
    ],
  },
  {
    category: "firmware-studio",
    slug: "importing-and-exporting-sketches",
    title: "Importing and exporting sketches",
    description: "Bringing local `.ino` files into Code Studio or exporting source tabs for offline backup.",
    status: "preview",
    keywords: ["import", "export", ".ino"],
    blocks: [
      {
        type: "paragraph",
        text: "Use the Explorer folder icon to import `.ino/.h/.cpp/.c` files from disk, or export the active tab directly. After cloud compilation succeeds, click **Download .bin** for a compiled application image.",
      },
    ],
  },
  {
    category: "firmware-studio",
    slug: "saving-sketches",
    title: "Saving sketches",
    description: "Storing multi-file sketches in PostgreSQL `firmware_sketches` per project.",
    status: "preview",
    keywords: ["save", "sketches", "limit"],
    blocks: [
      {
        type: "paragraph",
        text: "Click **Save** to store up to **15 sketches per project** inside `public.firmware_sketches` (project-owner write protected by RLS). Never paste real Wi-Fi or MQTT passwords inside saved cloud sketches.",
      },
    ],
  },
  {
    category: "firmware-studio",
    slug: "supported-libraries-and-board-targets",
    title: "Supported libraries and board targets",
    description: "Pinned ESP32 core version and pre-cached Arduino libraries inside the cloud snapshot.",
    status: "preview",
    keywords: ["esp32:esp32", "FluxClient", "PubSubClient", "ArduinoJson", "DHT"],
    blocks: [
      {
        type: "table",
        headers: ["Dependency", "Version / Target", "Status"],
        rows: [
          ["Board Target", "`esp32:esp32:esp32` (ESP32-WROOM, core `3.1.1`)", "Pre-installed in cloud snapshot"],
          ["`FluxClient`", "`0.1.0`", "Pre-installed"],
          ["`PubSubClient`", "`2.8.0`", "Pre-installed"],
          ["`ArduinoJson`", "`7.4.3`", "Pre-installed"],
          ["`DHT sensor library` + `Adafruit Unified Sensor`", "`1.4.7` / `1.2.0`", "Pre-installed"],
        ],
      },
    ],
  },
  {
    category: "firmware-studio",
    slug: "cloud-compilation",
    title: "Cloud compilation",
    description: "How Vercel Sandbox runs isolated, offline Arduino CLI builds and streams live compiler logs.",
    status: "preview",
    keywords: ["vercel sandbox", "arduino-cli", "deny-all"],
    blocks: [
      {
        type: "paragraph",
        text: "Clicking **Compile** sends your sketch to `POST /api/v1/projects/[id]/firmware/compile`. After security and quota checks pass, FLUX boots a pre-warmed Linux microVM with **`networkPolicy: \"deny-all\"`** (completely cut off from the internet), compiles with `arduino-cli`, streams stdout/stderr live via NDJSON, deletes the sandbox, and returns 4 verified flash binary partitions.",
      },
    ],
  },
  {
    category: "firmware-studio",
    slug: "compiler-output",
    title: "Compiler output",
    description: "Reading build progress, GCC errors, flash memory usage, and partition SHA-256 checksums.",
    status: "preview",
    keywords: ["logs", "output", "sha256", "partitions"],
    blocks: [
      {
        type: "paragraph",
        text: "The bottom **Output** panel streams raw GCC/Arduino CLI warnings and errors verbatim. Successful builds display exact byte sizes and SHA-256 digests for `0x1000` (`bootloader.bin`), `0x8000` (`partitions.bin`), `0xe000` (`boot_app0.bin`), and `0x10000` (`flux_sketch.ino.bin`).",
      },
    ],
  },
  {
    category: "firmware-studio",
    slug: "browser-based-flashing",
    title: "Browser-based flashing",
    description: "Flashing compiled 4-segment ESP32 binaries over USB directly via `esptool-js`.",
    status: "hardware-verified",
    keywords: ["web serial", "esptool-js", "md5", "flash"],
    blocks: [
      {
        type: "paragraph",
        text: "Click **Flash USB** (after compilation or via **Flash .bin** for precompiled binaries), confirm the flash overwrite dialog, and choose your ESP32 COM port in Chrome or Edge. FLUX verifies SHA-256 integrity before writing and performs `esptool-js` MD5 flash verification plus hard reset.",
      },
    ],
  },
  {
    category: "firmware-studio",
    slug: "web-serial-permissions",
    title: "Web Serial permissions",
    description: "How browser USB port authorization works and why HTTPS / localhost is required.",
    status: "production",
    keywords: ["navigator.serial", "permission", "https", "chrome", "edge"],
    blocks: [
      {
        type: "paragraph",
        text: "Web Serial requires a secure context (`https://` or `http://localhost`) and explicit user port selection from the browser prompt. Firefox and Safari do not implement Web Serial—use desktop Chrome or Edge, or export via the Arduino IDE fallback.",
      },
    ],
  },
  {
    category: "firmware-studio",
    slug: "usb-provisioning",
    title: "USB provisioning",
    description: "Writing Wi-Fi credentials, MQTT credentials, and Root CA cleanly into ESP32 NVS over serial.",
    status: "preview",
    keywords: ["nvs", "FLUX_SET_CONFIG", "usb provisioning"],
    blocks: [
      {
        type: "paragraph",
        text: "Compatible FLUX sketches listen at `115200` baud for `FLUX_PING`, `FLUX_SET_CA_BEGIN`/`END`, `FLUX_SET_CONFIG:{...}`, and `FLUX_CONNECT`. Your Wi-Fi and MQTT secrets travel strictly between your browser and the USB cable into ESP32 Preferences (NVS)—never touching cloud build jobs.",
      },
    ],
  },
  {
    category: "firmware-studio",
    slug: "serial-monitor",
    title: "Serial Monitor",
    description: "Monitoring live ESP32 logs and sending NVS or test lines over browser USB.",
    status: "preview",
    keywords: ["serial monitor", "baud rate", "115200"],
    blocks: [
      {
        type: "paragraph",
        text: "Switch the bottom dock to **Serial Monitor**, choose `115200` baud (default), and click **Connect USB**. Clicking **Flash USB** automatically releases the browser serial reader lock first so flashing never collides with an open monitor.",
      },
    ],
  },
  {
    category: "firmware-studio",
    slug: "compiled-firmware-downloads",
    title: "Compiled firmware downloads",
    description: "Downloading compiled `.ino.bin` files (`0x10000`) for offline archival or sharing.",
    status: "preview",
    keywords: ["download", ".bin", "0x10000"],
    blocks: [
      {
        type: "paragraph",
        text: "Once Cloud Compile finishes, click **Download .bin** above the editor to save the compiled application binary locally. Flash it anytime later—even if your cloud build quota is reached—at flash offset `0x10000` (assuming matching ESP32 bootloader/partition layout).",
      },
    ],
  },
  {
    category: "firmware-studio",
    slug: "arduino-ide-fallback",
    title: "Arduino IDE fallback",
    description: "Using `FluxClient` 0.1.0 locally when using unsupported browsers or custom libraries.",
    status: "production",
    keywords: ["arduino ide", "fallback", "secrets.h", "zip"],
    blocks: [
      {
        type: "paragraph",
        text: "If you are on Linux Firefox, Safari, or need third-party libraries outside the cloud snapshot, export your `.ino`, insert the `secrets.h` template, install **PubSubClient 2.8+**, **ArduinoJson 7.x**, and `FluxClient-0.1.0.zip`, and upload through desktop Arduino IDE.",
      },
      {
        type: "callout",
        variant: "info",
        title: "Legacy Local Companion Notice",
        body: "Earlier previews used an optional loopback Node bridge (`tools/flux-companion/server.mjs`). That companion is no longer required in Firmware Studio and remains solely as an unadvertised local utility.",
      },
    ],
  },
  {
    category: "firmware-studio",
    slug: "compilation-limits",
    title: "Compilation limits",
    description: "Per-user and global Vercel Hobby quota caps and graceful fallback behavior.",
    status: "preview",
    keywords: ["quota", "limit", "kill switch", "hobby"],
    blocks: [
      {
        type: "list",
        items: [
          "**Per-User Limits:** Up to `10` cloud compiles/day and `30` cloud compiles/month.",
          "**Global Safety Reserve:** Capped at `2.4 CPU-hours/month` (60% of Vercel Hobby's 4 CPU-hours), `12 GB/month` egress (60% of 20 GB), and `2` concurrent builds.",
          "**Quota Reached Message:** When blocked or paused by admin kill switch, FLUX disables only cloud compilation and displays: `\"Cloud build limit reached. You can still flash a compiled firmware file.\"`",
        ],
      },
    ],
  },
  {
    category: "firmware-studio",
    slug: "firmware-recovery",
    title: "Firmware recovery",
    description: "Recovering a stalled or misconfigured ESP32-WROOM with BOOT/EN or the Universal binary.",
    status: "production",
    keywords: ["recovery", "boot", "brick", "nvs_clear"],
    blocks: [
      {
        type: "steps",
        steps: [
          { title: "Clear corrupt NVS settings", detail: "Send `FLUX_CLEAR` in Serial Monitor at `115200` baud to wipe stored Wi-Fi/MQTT keys without reflashing." },
          { title: "Recover bootloader sync", detail: "If `Connecting...` stalls, hold **BOOT** (`IO0`), tap **EN**, release **EN**, then release **BOOT** once flashing starts." },
          { title: "Re-flash known-good Universal binary", detail: "Open **Flash .bin** (or **Quick Setup**) and flash the verified `flux_wroom_universal` binary at `0x0`." },
        ],
      },
    ],
  },
];
