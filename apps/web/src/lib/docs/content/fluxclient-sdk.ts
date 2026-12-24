import type { DocsArticle } from "../types";

export const FLUXCLIENT_SDK_ARTICLES: DocsArticle[] = [
  {
    category: "fluxclient-sdk",
    slug: "installation-and-setup",
    title: "Installation & Arduino IDE setup",
    description: "Installing FluxClient 0.1.0 via GitHub release ZIP, required dependencies, and supported ESP32 targets.",
    status: "production",
    keywords: ["FluxClient", "0.1.0", "arduino ide", "zip", "library manager"],
    blocks: [
      {
        type: "callout",
        variant: "info",
        title: "Arduino Library Manager Status",
        body: "`FluxClient` `0.1.0` is MIT-licensed and published on [github.com/hashiiym/FluxClient](https://github.com/hashiiym/FluxClient). Arduino Library Manager registry indexing is **pending verification**—install directly via the verified GitHub Release ZIP below.",
      },
      { type: "heading", level: 2, text: "Required Dependencies", id: "dependencies" },
      {
        type: "table",
        headers: ["Library / Core", "Minimum Version", "Install Source"],
        rows: [
          ["Espressif `esp32` Arduino Core", "`3.x` (tested `3.1.1` / `3.3.12`)", "Arduino Boards Manager (`ESP32 Dev Module`)"],
          ["`PubSubClient` (Nick O'Leary)", "`2.8+`", "Arduino Library Manager"],
          ["`ArduinoJson` (Benoit Blanchon)", "`7.x`", "Arduino Library Manager"],
          ["`FluxClient`", "`0.1.0`", "[FluxClient-0.1.0.zip](https://github.com/hashiiym/FluxClient/archive/refs/tags/0.1.0.zip)"],
        ],
      },
      { type: "heading", level: 2, text: "Supported Boards", id: "boards" },
      {
        type: "paragraph",
        text: "`library.properties` declares `architectures=esp32`. Physically verified on **ESP32-WROOM** DevKit; compatible at protocol level with ESP32-S3 and ESP32-C3 Arduino targets.",
      },
    ],
  },
  {
    category: "fluxclient-sdk",
    slug: "api-reference",
    title: "FluxClient C++ API Reference",
    description: "Every struct field and public method verified in `FluxClient.h` (`v0.1.0`).",
    status: "production",
    keywords: ["FluxConfig", "begin", "loop", "publishBatch", "publishSingle", "onCommand", "isConnected"],
    blocks: [
      { type: "heading", level: 2, text: "struct FluxConfig", id: "fluxconfig" },
      {
        type: "table",
        headers: ["Field", "Type", "Default / Requirement"],
        rows: [
          ["`wifiSsid`", "`const char*`", "Required 2.4 GHz SSID"],
          ["`wifiPassword`", "`const char*`", "Required passphrase (`\"\"` only if open net)"],
          ["`brokerHost`", "`const char*`", "EMQX TLS hostname (e.g. `zc6ec5a1.aka.eu-central-1.emqxsl.com`)"],
          ["`brokerPort`", "`uint16_t`", "Defaults to `8883` (MQTTS)"],
          ["`rootCaPem`", "`const char*`", "Required PEM Root CA (`setCACert`; never `setInsecure`)"],
          ["`deviceId`", "`const char*`", "Required 36-char FLUX device UUID"],
          ["`mqttUsername`", "`const char*`", "Required `flux_dev_*` username"],
          ["`mqttPassword`", "`const char*`", "Required device password"],
          ["`publishIntervalSeconds`", "`unsigned long`", "Default `60`; clamped internally `>= 10` seconds"],
        ],
      },
      { type: "heading", level: 2, text: "Public Methods", id: "methods" },
      {
        type: "table",
        headers: ["Signature", "Behavior"],
        rows: [
          ["`bool begin(const FluxConfig& config)`", "Builds `flux/v1/devices/{deviceId}/*` topics, loads `setCACert`, configures Wi-Fi + NTP UTC sync + TLS MQTT + Last Will."],
          ["`void loop()`", "Must run every Arduino `loop()`: handles non-blocking Wi-Fi reconnect, exponential MQTT backoff (`2s` to `60s` with jitter), and `PubSubClient::loop()`."],
          ["`void setPublishInterval(unsigned long intervalSeconds)`", "Updates publish cadence (enforces `kMinIntervalSeconds = 10`)."],
          ["`unsigned long publishIntervalMs() const`", "Returns active cadence in milliseconds."],
          ["`bool shouldPublishNow()`", "Non-blocking helper returning `true` when connected and interval elapsed."],
          ["`void markPublishedNow()`", "Updates `lastPublishMs_` timestamp cleanly."],
          ["`bool publishBatch(JsonObjectConst values)`", "Publishes canonical `{schema_version:1, message_id, timestamp, values}` JSON (max 512-byte SDK buffer)."],
          ["`bool publishSingle(const char* channel, double|long|bool|const char* value)`", "Convenience wrapper calling `publishBatch` for a single channel."],
          ["`void onCommand(FluxCommandCallback callback)`", "Registers `bool fn(const char* channel, JsonVariantConst value)` callback; returning `true` auto-publishes `executed` ACK, `false` publishes `rejected`."],
          ["`bool log(const char* level, const char* message)`", "Publishes structured log payload to `flux/v1/devices/{id}/logs`."],
          ["`bool isConnected()`", "Returns `WiFi.status() == WL_CONNECTED && mqtt_.connected()`."],
          ["`bool isTimeSynced() const`", "Returns `true` once UTC SNTP time (`> 2024`) is acquired."],
        ],
      },
    ],
  },
  {
    category: "fluxclient-sdk",
    slug: "reliability-and-security-internals",
    title: "Reconnect, ACKs, and Security Internals",
    description: "How FluxClient handles UTC timestamps, command deduplication, expiry, and TLS trust.",
    status: "production",
    keywords: ["ntp", "dedup", "expiry", "tls", "backoff"],
    blocks: [
      {
        type: "list",
        items: [
          "**Mandatory TLS CA Verification:** `begin()` refuses empty `rootCaPem` and calls `tlsClient_.setCACert(...)`.",
          "**Command Deduplication & Expiry:** Keeps a 16-entry ring buffer (`seenCommandIds_`) so duplicate deliveries are ignored, and discards commands whose UTC `expires_at` has already passed (publishing `COMMAND_EXPIRED` ACK).",
          "**Randomized Boot Tag:** Generates a per-boot tag so `message_id` (`<bootTag>-000001`) remains globally unique across ESP32 power cycles.",
          "**Exponential Backoff:** Reconnect attempts wait `2s -> 4s -> 8s ...` up to `60s` plus jitter so dropped Wi-Fi never hammers EMQX or browser quotas.",
        ],
      },
    ],
  },
  {
    category: "fluxclient-sdk",
    slug: "complete-example",
    title: "Complete FluxClient SDK Example",
    description: "Verified multi-sensor and LED command acknowledgement sketch using `secrets.h`.",
    status: "hardware-verified",
    keywords: ["example", "FluxSyntheticQuickstart", "FluxDhtLedNode"],
    blocks: [
      {
        type: "code",
        language: "cpp",
        filename: "FluxSyntheticQuickstart.ino",
        code: `#include <FluxClient.h>
#include "secrets.h"

#define LED_PIN 2

FluxClient flux;

bool onCommand(const char* channel, JsonVariantConst value) {
  if (strcmp(channel, "led") == 0 && value.is<bool>()) {
    bool on = value.as<bool>();
    digitalWrite(LED_PIN, on ? HIGH : LOW);
    flux.publishSingle("led", on);
    return true;
  }
  return false;
}

void setup() {
  Serial.begin(115200);
  digitalWrite(LED_PIN, LOW);
  pinMode(LED_PIN, OUTPUT);

  FluxConfig cfg;
  cfg.wifiSsid = WIFI_SSID;
  cfg.wifiPassword = WIFI_PASSWORD;
  cfg.brokerHost = FLUX_MQTT_HOST;
  cfg.brokerPort = FLUX_MQTT_PORT;
  cfg.rootCaPem = FLUX_ROOT_CA_PEM;
  cfg.deviceId = FLUX_DEVICE_ID;
  cfg.mqttUsername = FLUX_MQTT_USERNAME;
  cfg.mqttPassword = FLUX_MQTT_PASSWORD;
  cfg.publishIntervalSeconds = 15;

  flux.onCommand(onCommand);
  flux.begin(cfg);
}

void loop() {
  flux.loop();
  if (flux.isConnected() && flux.shouldPublishNow()) {
    JsonDocument doc;
    JsonObject vals = doc.to<JsonObject>();
    vals["rssi_dbm"] = (long)WiFi.RSSI();
    flux.publishBatch(vals);
  }
}`,
      },
    ],
  },
];
