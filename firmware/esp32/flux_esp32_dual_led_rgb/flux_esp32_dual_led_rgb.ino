/*
 * FLUX ESP32-WROOM Dual LED + RGB PWM Reference Firmware (Phase 10)
 * Credential-free cloud-compilable sketch with local USB NVS provisioning.
 *
 * GPIO Assignments:
 *   LED 1      -> GPIO 25  (channel: led_1, Boolean command)
 *   LED 2      -> GPIO 26  (channel: led_2, Boolean command)
 *   RGB Red    -> GPIO 27  (channel: rgb,   #RRGGBB PWM)
 *   RGB Green  -> GPIO 32  (channel: rgb,   #RRGGBB PWM)
 *   RGB Blue   -> GPIO 13  (channel: rgb,   #RRGGBB PWM)
 *
 * Provisioning:
 *   Never hardcode Wi-Fi or MQTT credentials in source files.
 *   Use FLUX Quick Setup USB NVS Provisioning (FLUX_SET_CA_BEGIN / FLUX_SET_CONFIG / FLUX_CONNECT).
 */

#include <FluxClient.h>
#include <Preferences.h>

#define PIN_LED_1 25
#define PIN_LED_2 26
#define PIN_RGB_R 27
#define PIN_RGB_G 32
#define PIN_RGB_B 13

// Default common-cathode (false). Set true for common-anode RGB LEDs (or set "anode":true in USB NVS JSON).
#define FLUX_RGB_COMMON_ANODE_DEFAULT false

FluxClient flux;
Preferences prefs;

String nvsSsid, nvsWpass, nvsBhost, nvsDevid, nvsMuser, nvsMpass, nvsCaPem;
uint16_t nvsBport = 8883;
unsigned long nvsPubInt = 30;
bool nvsRgbCommonAnode = FLUX_RGB_COMMON_ANODE_DEFAULT;

bool fluxStarted = false;
bool capturingCa = false;
String caBuffer;
String serialLine;

bool stateLed1 = false;
bool stateLed2 = false;
String stateRgbHex = "#000000";

void setSingleLed(int pin, bool on, bool& stateRef) {
  stateRef = on;
  digitalWrite(pin, on ? HIGH : LOW);
}

bool parseHexColor(const char* hex, uint8_t& r, uint8_t& g, uint8_t& b) {
  if (!hex || hex[0] != '#' || strlen(hex) != 7) return false;
  for (int i = 1; i < 7; i++) {
    if (!isxdigit((unsigned char)hex[i])) return false;
  }
  unsigned long packed = strtoul(hex + 1, nullptr, 16);
  r = (uint8_t)((packed >> 16) & 0xFF);
  g = (uint8_t)((packed >> 8) & 0xFF);
  b = (uint8_t)(packed & 0xFF);
  return true;
}

void applyRgbColor(uint8_t r, uint8_t g, uint8_t b) {
  uint8_t outR = nvsRgbCommonAnode ? (uint8_t)(255 - r) : r;
  uint8_t outG = nvsRgbCommonAnode ? (uint8_t)(255 - g) : g;
  uint8_t outB = nvsRgbCommonAnode ? (uint8_t)(255 - b) : b;
  ledcWrite(PIN_RGB_R, outR);
  ledcWrite(PIN_RGB_G, outG);
  ledcWrite(PIN_RGB_B, outB);
}

bool onFluxCommand(const char* channel, JsonVariantConst value) {
  if (strcmp(channel, "led_1") == 0 && value.is<bool>()) {
    bool on = value.as<bool>();
    setSingleLed(PIN_LED_1, on, stateLed1);
    flux.publishSingle("led_1", on);
    Serial.printf("[FLUX] led_1 (GPIO %d) -> %s\n", PIN_LED_1, on ? "ON" : "OFF");
    return true;
  }

  if (strcmp(channel, "led_2") == 0 && value.is<bool>()) {
    bool on = value.as<bool>();
    setSingleLed(PIN_LED_2, on, stateLed2);
    flux.publishSingle("led_2", on);
    Serial.printf("[FLUX] led_2 (GPIO %d) -> %s\n", PIN_LED_2, on ? "ON" : "OFF");
    return true;
  }

  if (strcmp(channel, "rgb") == 0 && value.is<const char*>()) {
    const char* rawHex = value.as<const char*>();
    uint8_t r = 0, g = 0, b = 0;
    if (!parseHexColor(rawHex, r, g, b)) {
      Serial.println("[FLUX] Rejected invalid RGB hex payload (expected #RRGGBB).");
      return false;
    }
    applyRgbColor(r, g, b);
    stateRgbHex = String(rawHex);
    flux.publishSingle("rgb", rawHex);
    Serial.printf("[FLUX] rgb (%s) -> %s (R=%u G=%u B=%u)\n",
                  nvsRgbCommonAnode ? "common-anode" : "common-cathode",
                  rawHex,
                  (unsigned)r,
                  (unsigned)g,
                  (unsigned)b);
    return true;
  }

  return false;
}

void loadNvsConfig() {
  prefs.begin("flux", true);
  nvsSsid = prefs.getString("ssid", "");
  nvsWpass = prefs.getString("wpass", "");
  nvsBhost = prefs.getString("bhost", "");
  nvsBport = (uint16_t)prefs.getUShort("bport", 8883);
  nvsDevid = prefs.getString("devid", "");
  nvsMuser = prefs.getString("muser", "");
  nvsMpass = prefs.getString("mpass", "");
  nvsCaPem = prefs.getString("capem", "");
  nvsPubInt = prefs.getULong("pubint", 30);
  if (nvsPubInt < 10) nvsPubInt = 10;
  nvsRgbCommonAnode = prefs.getBool("anode", FLUX_RGB_COMMON_ANODE_DEFAULT);
  prefs.end();
}

bool hasCompleteConfig() {
  return nvsSsid.length() > 0 &&
         nvsBhost.length() > 0 &&
         nvsDevid.length() > 0 &&
         nvsMuser.length() > 0 &&
         nvsMpass.length() > 0 &&
         nvsCaPem.indexOf("BEGIN CERTIFICATE") >= 0;
}

bool startFluxRuntime() {
  if (!hasCompleteConfig()) {
    Serial.println("[FLUX-BOOT] Hardware ready. Connect via FLUX USB Provisioning to store Wi-Fi, Root CA, and MQTT credentials.");
    return false;
  }

  FluxConfig cfg;
  cfg.wifiSsid = nvsSsid.c_str();
  cfg.wifiPassword = nvsWpass.c_str();
  cfg.brokerHost = nvsBhost.c_str();
  cfg.brokerPort = nvsBport;
  cfg.rootCaPem = nvsCaPem.c_str();
  cfg.deviceId = nvsDevid.c_str();
  cfg.mqttUsername = nvsMuser.c_str();
  cfg.mqttPassword = nvsMpass.c_str();
  cfg.publishIntervalSeconds = nvsPubInt;

  flux.onCommand(onFluxCommand);
  fluxStarted = flux.begin(cfg);
  return fluxStarted;
}

void processSerialCommand(const String& line) {
  if (capturingCa) {
    if (line == "FLUX_SET_CA_END") {
      capturingCa = false;
      prefs.begin("flux", false);
      prefs.putString("capem", caBuffer);
      prefs.end();
      Serial.printf("{\"event\":\"ca_saved\",\"bytes\":%u}\n", (unsigned)caBuffer.length());
      caBuffer = "";
    } else {
      caBuffer += line + "\n";
    }
    return;
  }

  if (line == "FLUX_PING") {
    Serial.printf(
      "{\"event\":\"pong\",\"board\":\"ESP32-WROOM\",\"profile\":\"dual_led_rgb\",\"configured\":%s,\"connected\":%s,\"common_anode\":%s}\n",
      hasCompleteConfig() ? "true" : "false",
      flux.isConnected() ? "true" : "false",
      nvsRgbCommonAnode ? "true" : "false"
    );
    return;
  }

  if (line == "FLUX_SET_CA_BEGIN") {
    caBuffer = "";
    capturingCa = true;
    Serial.println("{\"event\":\"ca_capture_started\"}");
    return;
  }

  if (line.startsWith("FLUX_SET_CONFIG:")) {
    JsonDocument doc;
    DeserializationError err = deserializeJson(doc, line.substring(16));
    if (err) {
      Serial.printf("{\"event\":\"config_error\",\"message\":\"Invalid JSON: %s\"}\n", err.c_str());
      return;
    }

    const char* ssid = doc["ssid"] | "";
    const char* bhost = doc["bhost"] | "";
    const char* devid = doc["devid"] | "";
    const char* muser = doc["muser"] | "";
    const char* mpass = doc["mpass"] | "";
    if (strlen(ssid) == 0 || strlen(bhost) == 0 || strlen(devid) == 0 || strlen(muser) == 0 || strlen(mpass) == 0) {
      Serial.println("{\"event\":\"config_error\",\"message\":\"Missing required Wi-Fi or MQTT fields.\"}");
      return;
    }

    unsigned long pubint = doc["pubint"] | 30;
    if (pubint < 10) pubint = 10;

    prefs.begin("flux", false);
    prefs.putString("ssid", ssid);
    prefs.putString("wpass", doc["wpass"] | "");
    prefs.putString("bhost", bhost);
    prefs.putUShort("bport", doc["bport"] | 8883);
    prefs.putString("devid", devid);
    prefs.putString("muser", muser);
    prefs.putString("mpass", mpass);
    prefs.putULong("pubint", pubint);
    if (doc["anode"].is<bool>()) {
      prefs.putBool("anode", doc["anode"].as<bool>());
    }
    prefs.end();

    Serial.println("{\"event\":\"config_saved\",\"ok\":true}");
    loadNvsConfig();
    applyRgbColor(0, 0, 0);
    return;
  }

  if (line == "FLUX_CONNECT") {
    loadNvsConfig();
    bool ok = startFluxRuntime();
    Serial.printf("{\"event\":\"runtime_start\",\"ok\":%s}\n", ok ? "true" : "false");
    return;
  }

  if (line == "FLUX_REBOOT") {
    Serial.println("{\"event\":\"rebooting\"}");
    delay(150);
    ESP.restart();
    return;
  }

  if (line == "FLUX_CLEAR") {
    prefs.begin("flux", false);
    prefs.clear();
    prefs.end();
    fluxStarted = false;
    Serial.println("{\"event\":\"nvs_cleared\"}");
    return;
  }
}

void pollSerialCommands() {
  while (Serial.available() > 0) {
    char c = (char)Serial.read();
    if (c == '\r') continue;
    if (c == '\n') {
      serialLine.trim();
      if (serialLine.length() > 0) {
        processSerialCommand(serialLine);
      }
      serialLine = "";
    } else if (serialLine.length() < 1536) {
      serialLine += c;
    }
  }
}

void setup() {
  Serial.begin(115200);
  delay(200);

  loadNvsConfig();

  // Pre-latch safe OFF state before driving LED outputs
  digitalWrite(PIN_LED_1, LOW);
  pinMode(PIN_LED_1, OUTPUT);
  digitalWrite(PIN_LED_2, LOW);
  pinMode(PIN_LED_2, OUTPUT);

  ledcAttach(PIN_RGB_R, 5000, 8);
  ledcAttach(PIN_RGB_G, 5000, 8);
  ledcAttach(PIN_RGB_B, 5000, 8);
  applyRgbColor(0, 0, 0);

  Serial.println("\n[FLUX] ESP32-WROOM Dual LED + RGB Firmware ready.");
  startFluxRuntime();
}

void loop() {
  pollSerialCommands();

  if (!fluxStarted) {
    delay(20);
    return;
  }

  flux.loop();

  if (flux.isConnected() && flux.shouldPublishNow()) {
    JsonDocument doc;
    JsonObject values = doc.to<JsonObject>();
    values["led_1"] = stateLed1;
    values["led_2"] = stateLed2;
    values["rgb"] = stateRgbHex.c_str();
    values["rssi_dbm"] = (long)WiFi.RSSI();
    flux.publishBatch(values);
  }
}
