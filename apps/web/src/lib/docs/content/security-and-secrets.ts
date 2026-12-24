import type { DocsArticle } from "../types";

export const SECURITY_SECRETS_ARTICLES: DocsArticle[] = [
  {
    category: "security-and-secrets",
    slug: "what-wifi-credentials-are",
    title: "What Wi-Fi credentials are",
    description: "Understanding SSID, passphrase, 2.4 GHz network constraints, and keeping router secrets local.",
    status: "production",
    keywords: ["wifi", "ssid", "password", "2.4ghz"],
    blocks: [
      {
        type: "paragraph",
        text: "Your Wi-Fi SSID (network name) and Wi-Fi passphrase authenticate your ESP32 onto your local 2.4 GHz wireless router. Because anyone with your Wi-Fi password could join your LAN, FLUX never asks you to commit Wi-Fi credentials into cloud build jobs or repositories.",
      },
    ],
  },
  {
    category: "security-and-secrets",
    slug: "what-mqtt-credentials-are",
    title: "What MQTT credentials are",
    description: "Per-device EMQX usernames, passwords, and why they isolate every board.",
    status: "production",
    keywords: ["mqtt", "username", "password", "acl"],
    blocks: [
      {
        type: "paragraph",
        text: "Every FLUX device receives an independent `flux_dev_<hex>` username and random 28-character password. In EMQX, each username can publish telemetry/status/ACKs only on `flux/v1/devices/{its_own_uuid}/...` and subscribe only to its own `commands` topic.",
      },
    ],
  },
  {
    category: "security-and-secrets",
    slug: "where-to-find-device-uuid-and-username",
    title: "Where to find your Device UUID and username",
    description: "Locating safe public device identifiers in FLUX without exposing secrets.",
    status: "production",
    keywords: ["device uuid", "username", "copy"],
    blocks: [
      {
        type: "paragraph",
        text: "Open **Project -> Devices -> [Device Name]**. Under **MQTT Connection & Broker Verification**, you can copy your **Device UUID**, **Broker Host & Port (`8883`)**, **MQTT Username**, and masked credential hint anytime. Only the MQTT **password** is shown once at creation or rotation.",
      },
    ],
  },
  {
    category: "security-and-secrets",
    slug: "why-cloud-compilation-rejects-passwords",
    title: "Why cloud compilation rejects embedded passwords",
    description: "How pre-compile secret scanning keeps Wi-Fi and MQTT passwords out of cloud sandboxes.",
    status: "preview",
    keywords: ["scanSketchForEmbeddedCredentials", "credential guard", "sandbox"],
    blocks: [
      {
        type: "diagram",
        kind: "cloud-vs-usb-secrets",
        caption: "Credential-free cloud compilation vs. strictly local browser-to-ESP32 USB NVS provisioning.",
      },
      {
        type: "paragraph",
        text: "Before `POST /api/v1/projects/[id]/firmware/compile` boots a cloud sandbox, `scanSketchForEmbeddedCredentials()` rejects any sketch containing non-placeholder `#define WIFI_PASSWORD`, `FLUX_MQTT_PASSWORD`, `MQTT_PASSWORD`, `API_KEY`, or private keys. Compiled firmware should stay credential-free so binaries, compiler logs, and build artifacts never leak passwords.",
      },
    ],
  },
  {
    category: "security-and-secrets",
    slug: "how-local-usb-provisioning-works",
    title: "How local USB provisioning works",
    description: "Writing secrets directly from browser RAM over Web Serial into ESP32 NVS.",
    status: "production",
    keywords: ["usb provisioning", "web serial", "FLUX_SET_CONFIG"],
    blocks: [
      {
        type: "steps",
        steps: [
          { title: "Enter credentials in Quick Setup", detail: "Wi-Fi SSID/password, MQTT username/password, Device UUID, and Root CA stay strictly in React component memory (never persisted to `localStorage` or database)." },
          { title: "Browser opens USB Serial at 115200 baud", detail: "`provisionEsp32OverUsbSerial()` sends `FLUX_SET_CA_BEGIN`..PEM..`FLUX_SET_CA_END`, then `FLUX_SET_CONFIG:{...}`, then `FLUX_CONNECT`." },
          { title: "Sanitized browser output", detail: "UI logs run `sanitizeSerialOutput()` so `mpass`, `wpass`, `password`, and `token` values are always redacted if echoed." },
        ],
      },
    ],
  },
  {
    category: "security-and-secrets",
    slug: "how-esp32-nvs-stores-credentials",
    title: "How ESP32 NVS stores credentials",
    description: "Understanding Arduino `Preferences` (`flux` namespace) and honest encryption limits.",
    status: "production",
    keywords: ["nvs", "preferences", "encryption", "flash"],
    blocks: [
      {
        type: "paragraph",
        text: "Compatible FLUX sketches store `ssid`, `wpass`, `bhost`, `bport`, `devid`, `muser`, `mpass`, `capem`, and `pubint` inside ESP32's dedicated **Non-Volatile Storage (NVS)** partition under namespace `flux` using `<Preferences.h>`.",
      },
      {
        type: "callout",
        variant: "warning",
        title: "NVS Is Persistent — Not Hardware Encrypted by Default",
        body: "Standard ESP32 NVS storage is **not encrypted or tamper-resistant** unless ESP-IDF NVS Encryption + Flash Encryption eFuses are explicitly enabled by the hardware builder. Anyone with physical USB access can read flash contents—use individually revocable per-device MQTT credentials.",
      },
    ],
  },
  {
    category: "security-and-secrets",
    slug: "program-memory-vs-nvs",
    title: "Program memory versus NVS",
    description: "Why separating compiled application binaries from runtime configuration matters.",
    status: "production",
    keywords: ["flash", "program memory", "nvs", "partition"],
    blocks: [
      {
        type: "table",
        headers: ["Region", "Offset", "What Lives Here", "Survives App Re-flash?"],
        rows: [
          ["App Partition (`app0`)", "`0x10000`", "Compiled C++ logic, GPIO map, `FluxClient`", "Replaced cleanly every `Flash USB` write"],
          ["NVS Partition", "Partition table NVS region", "Wi-Fi SSID/password, MQTT credentials, Root CA", "**Yes** — preserved across non-erase uploads unless `FLUX_CLEAR` or `eraseAll` runs"],
        ],
      },
    ],
  },
  {
    category: "security-and-secrets",
    slug: "changing-wifi-without-recompiling",
    title: "Changing Wi-Fi without recompiling",
    description: "Moving a flashed ESP32 to a different 2.4 GHz router over USB in seconds.",
    status: "production",
    keywords: ["wifi change", "nvs", "quick setup"],
    blocks: [
      {
        type: "paragraph",
        text: "When moving your board from home to a lab, open **Quick Setup -> USB Serial Configuration** (or open Serial Monitor and send an updated `FLUX_SET_CONFIG:{...}` + `FLUX_CONNECT`), enter the new Wi-Fi credentials, and skip recompiling/reflashing entirely.",
      },
    ],
  },
  {
    category: "security-and-secrets",
    slug: "using-secrets-h-with-arduino-ide",
    title: "Using local secrets.h with Arduino IDE",
    description: "Keeping credentials offline inside gitignored `secrets.h` headers during desktop builds.",
    status: "production",
    keywords: ["secrets.h", "arduino ide", "gitignore"],
    blocks: [
      {
        type: "paragraph",
        text: "When using desktop Arduino IDE or `FluxClient` SDK examples, put real values in a local `secrets.h` alongside `.ino` and verify `.gitignore` excludes `**/secrets.h`. Never paste populated `secrets.h` files into Cloud Code Studio, bug reports, or commits.",
      },
    ],
  },
  {
    category: "security-and-secrets",
    slug: "configuring-tls-ca-certificates",
    title: "Configuring TLS CA certificates",
    description: "Why mandatory Root CA trust protects MQTTS traffic against MITM interception.",
    status: "production",
    keywords: ["tls", "root ca", "pem", "8883"],
    blocks: [
      {
        type: "paragraph",
        text: "`FluxClient::begin()` configures `WiFiClientSecure::setCACert(config.rootCaPem)`. FLUX never uses `setInsecure()` in production or examples. Download the EMQX Cloud Root CA PEM directly from your EMQX Cloud Deployment Overview page and provision it into NVS (`FLUX_SET_CA_BEGIN`) or your local `secrets.h`.",
      },
    ],
  },
  {
    category: "security-and-secrets",
    slug: "rotating-or-clearing-credentials",
    title: "Rotating or clearing credentials",
    description: "How to rotate device MQTT passwords or wipe ESP32 NVS before lending/disposing a board.",
    status: "production",
    keywords: ["rotate", "FLUX_CLEAR", "wipe"],
    blocks: [
      {
        type: "list",
        items: [
          "**In FLUX:** Click **Rotate Credentials** on Device Details to generate a fresh MQTT password and reset broker verification.",
          "**On ESP32:** Connect via **Serial Monitor** (`115200` baud) and send `FLUX_CLEAR` to wipe `prefs.clear()` in the `flux` NVS namespace cleanly.",
        ],
      },
    ],
  },
  {
    category: "security-and-secrets",
    slug: "provisioning-without-overwriting-custom-firmware",
    title: "Provisioning without overwriting custom firmware",
    description: "Understanding which sketches accept USB NVS provisioning vs. hardcoded `secrets.h`.",
    status: "preview",
    keywords: ["custom sketch", "limitations", "nvs"],
    blocks: [
      {
        type: "callout",
        variant: "info",
        title: "Limitations for Custom Sketches",
        body: "Local USB NVS provisioning only works on sketches compiled with the `FLUX_SET_CONFIG` / `Preferences` handler (such as Quick Setup Universal firmware, Hardware Builder generated sketches, and `flux_esp32_dual_led_rgb.ino`). Plain `secrets.h` custom Arduino sketches compiled locally via Arduino IDE read `#define` macros instead and will not respond to `FLUX_SET_CONFIG` unless you include the NVS handler.",
      },
    ],
  },
  {
    category: "security-and-secrets",
    slug: "avoiding-accidental-credential-exposure",
    title: "Avoiding accidental credential exposure",
    description: "Practical checklist before pushing to GitHub, sharing logs, or taking screenshots.",
    status: "production",
    keywords: ["audit", "secrets", "logs", "screenshots"],
    blocks: [
      {
        type: "list",
        items: [
          "Run `git ls-files | Select-String -Pattern '\\.env|secrets\\.h$'` before pushing.",
          "Inspect saved Code Studio sketches—if migrating from Arduino IDE, delete hardcoded passwords cleanly before clicking Save.",
          "Mask MQTT passwords, Supabase URLs/keys if self-hosting, and personal email addresses before publishing screenshots or terminal logs.",
        ],
      },
    ],
  },
];
