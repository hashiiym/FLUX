#include <FluxClient.h>
#include "secrets.h"

// FLUX RGB PWM Example (Common-Cathode OR Common-Anode)
// Wiring (Common-Cathode): R -> 220R -> GPIO25, G -> 220R -> GPIO26, B -> 220R -> GPIO27, Common (-) -> GND
// Wiring (Common-Anode):   R -> 220R -> GPIO25, G -> 220R -> GPIO26, B -> 220R -> GPIO27, Common (+) -> 3.3V

#define PIN_RED   25
#define PIN_GREEN 26
#define PIN_BLUE  27
#define COMMON_ANODE false

static const int kPwmFreq = 5000;
static const int kPwmRes = 8;

FluxClient flux;
String currentHex = "#000000";

void applyRgbPwm(uint8_t r, uint8_t g, uint8_t b) {
  uint8_t outR = COMMON_ANODE ? (255 - r) : r;
  uint8_t outG = COMMON_ANODE ? (255 - g) : g;
  uint8_t outB = COMMON_ANODE ? (255 - b) : b;
  ledcWrite(PIN_RED, outR);
  ledcWrite(PIN_GREEN, outG);
  ledcWrite(PIN_BLUE, outB);
}

bool parseHexColor(const char* raw, uint8_t* r, uint8_t* g, uint8_t* b) {
  if (!raw) return false;
  const char* s = (raw[0] == '#') ? raw + 1 : raw;
  if (strlen(s) != 6) return false;
  unsigned long rgb = strtoul(s, nullptr, 16);
  *r = (rgb >> 16) & 0xFF;
  *g = (rgb >> 8) & 0xFF;
  *b = rgb & 0xFF;
  return true;
}

bool onFluxCommand(const char* channel, JsonVariantConst value) {
  if (strcmp(channel, "rgb") == 0 && value.is<const char*>()) {
    const char* hex = value.as<const char*>();
    uint8_t r = 0, g = 0, b = 0;
    if (!parseHexColor(hex, &r, &g, &b)) return false;
    applyRgbPwm(r, g, b);
    char normalized[8];
    snprintf(normalized, sizeof(normalized), "#%02X%02X%02X", r, g, b);
    currentHex = String(normalized);
    Serial.printf("[FLUX-RGB] Applied %s (R=%u G=%u B=%u anode=%s)\n",
                  normalized, r, g, b, COMMON_ANODE ? "true" : "false");
    flux.publishSingle("rgb", normalized);
    return true;
  }
  return false;
}

void setup() {
  Serial.begin(115200);
  ledcAttach(PIN_RED, kPwmFreq, kPwmRes);
  ledcAttach(PIN_GREEN, kPwmFreq, kPwmRes);
  ledcAttach(PIN_BLUE, kPwmFreq, kPwmRes);
  applyRgbPwm(0, 0, 0);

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

  flux.onCommand(onFluxCommand);
  flux.begin(cfg);
}

void loop() {
  flux.loop();
  if (flux.shouldPublishNow()) {
    JsonDocument doc;
    JsonObject vals = doc.to<JsonObject>();
    vals["rssi_dbm"] = (long)WiFi.RSSI();
    vals["rgb"] = currentHex.c_str();
    flux.publishBatch(vals);
  }
}
