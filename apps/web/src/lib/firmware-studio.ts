import { z } from "zod";
import type { SketchFileEntry } from "@/types/database";

export const sketchFileSchema = z.object({
  name: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_.-]{1,64}$/, "Filename must use letters, digits, _, ., or -")
    .refine(
      (n) => /\.(ino|h|hpp|cpp|c)$/i.test(n) && !n.includes(".."),
      "File must end in .ino, .h, .hpp, .cpp, or .c"
    ),
  content: z.string().max(65536, "File must be <= 64 KB"),
});

export const createSketchSchema = z.object({
  name: z.string().trim().min(2).max(80),
  deviceId: z.string().uuid().nullable().optional(),
  boardFqbn: z.literal("esp32:esp32:esp32").optional().default("esp32:esp32:esp32"),
  files: z
    .array(sketchFileSchema)
    .min(1)
    .max(12)
    .refine((arr) => arr.some((f) => f.name.toLowerCase().endsWith(".ino")), {
      message: "At least one .ino sketch file is required.",
    }),
});

export const updateSketchSchema = createSketchSchema.partial();

export interface BuiltinSketchExample {
  id: string;
  label: string;
  description: string;
  files: SketchFileEntry[];
}

export function buildSecretsHeaderTemplate(params: {
  brokerHost: string;
  brokerPort: number;
  deviceId?: string;
  mqttUsername?: string;
}): string {
  return `#pragma once
// Device configuration template (keep credentials local — never commit real secrets)
#define WIFI_SSID "YOUR_24GHZ_WIFI_SSID"
#define WIFI_PASSWORD "YOUR_WIFI_PASSWORD"
#define FLUX_MQTT_HOST "${params.brokerHost}"
#define FLUX_MQTT_PORT ${params.brokerPort}
#define FLUX_DEVICE_ID "${params.deviceId || "00000000-0000-0000-0000-000000000000"}"
#define FLUX_MQTT_USERNAME "${params.mqttUsername || "flux_dev_xxxxxxxxxx"}"
#define FLUX_MQTT_PASSWORD "PASTE_ONE_TIME_MQTT_PASSWORD"

static const char FLUX_ROOT_CA_PEM[] PROGMEM = R"EOF(
-----BEGIN CERTIFICATE-----
PASTE_EMQX_SERVERLESS_ROOT_CA_CERTIFICATE_HERE
-----END CERTIFICATE-----
)EOF";
`;
}

export function getBuiltinSketchExamples(params: {
  brokerHost: string;
  brokerPort: number;
  deviceId?: string;
  mqttUsername?: string;
}): BuiltinSketchExample[] {
  const secrets = buildSecretsHeaderTemplate(params);
  return [
    {
      id: "synthetic",
      label: "FluxSyntheticQuickstart",
      description: "Bare ESP32-WROOM synthetic waveform, Wi-Fi RSSI, and onboard LED command ACK.",
      files: [
        {
          name: "flux_synthetic.ino",
          content: `#include <FluxClient.h>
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
  if (flux.shouldPublishNow()) {
    float wave = 24.5f + 2.5f * sinf((float)millis() / 12000.0f);
    JsonDocument doc;
    JsonObject vals = doc.to<JsonObject>();
    vals["temperature"] = roundf(wave * 10.0f) / 10.0f;
    vals["rssi_dbm"] = (long)WiFi.RSSI();
    flux.publishBatch(vals);
  }
}
`,
        },
        { name: "secrets.h", content: secrets },
      ],
    },
    {
      id: "dht_led",
      label: "FluxDhtLedNode",
      description: "DHT11/DHT22 temperature & humidity on GPIO 4 plus LED command control on GPIO 2.",
      files: [
        {
          name: "flux_dht_led.ino",
          content: `#include <FluxClient.h>
#include <DHT.h>
#include "secrets.h"

#define DHT_PIN 4
#define DHT_TYPE DHT11
#define LED_PIN 2

DHT dht(DHT_PIN, DHT_TYPE);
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
  pinMode(LED_PIN, OUTPUT);
  dht.begin();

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
  if (flux.shouldPublishNow()) {
    float t = dht.readTemperature();
    float h = dht.readHumidity();
    if (!isnan(t) && !isnan(h)) {
      JsonDocument doc;
      JsonObject vals = doc.to<JsonObject>();
      vals["temperature"] = t;
      vals["humidity"] = h;
      vals["rssi_dbm"] = (long)WiFi.RSSI();
      flux.publishBatch(vals);
    }
  }
}
`,
        },
        { name: "secrets.h", content: secrets },
      ],
    },
    {
      id: "rgb_pwm",
      label: "FluxRgbPwmNode",
      description: "3-channel LEDC PWM RGB LED controller (common-cathode or common-anode) on GPIO 25/26/27.",
      files: [
        {
          name: "flux_rgb_pwm.ino",
          content: `#include <FluxClient.h>
#include "secrets.h"

#define PIN_RED   25
#define PIN_GREEN 26
#define PIN_BLUE  27
#define COMMON_ANODE false

FluxClient flux;
String currentHex = "#000000";

void applyRgb(uint8_t r, uint8_t g, uint8_t b) {
  ledcWrite(PIN_RED, COMMON_ANODE ? (255 - r) : r);
  ledcWrite(PIN_GREEN, COMMON_ANODE ? (255 - g) : g);
  ledcWrite(PIN_BLUE, COMMON_ANODE ? (255 - b) : b);
}

bool onCommand(const char* channel, JsonVariantConst value) {
  if (strcmp(channel, "rgb") == 0 && value.is<const char*>()) {
    const char* raw = value.as<const char*>();
    if (!raw) return false;
    const char* hex = (raw[0] == '#') ? raw + 1 : raw;
    if (strlen(hex) != 6) return false;
    unsigned long rgb = strtoul(hex, nullptr, 16);
    uint8_t r = (rgb >> 16) & 0xFF;
    uint8_t g = (rgb >> 8) & 0xFF;
    uint8_t b = rgb & 0xFF;
    applyRgb(r, g, b);
    char normalized[8];
    snprintf(normalized, sizeof(normalized), "#%02X%02X%02X", r, g, b);
    currentHex = String(normalized);
    flux.publishSingle("rgb", normalized);
    return true;
  }
  return false;
}

void setup() {
  Serial.begin(115200);
  ledcAttach(PIN_RED, 5000, 8);
  ledcAttach(PIN_GREEN, 5000, 8);
  ledcAttach(PIN_BLUE, 5000, 8);
  applyRgb(0, 0, 0);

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
  if (flux.shouldPublishNow()) {
    flux.publishSingle("rgb", currentHex.c_str());
  }
}
`,
        },
        { name: "secrets.h", content: secrets },
      ],
    },
  ];
}
