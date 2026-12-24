/*
 * FLUX Universal ESP32-WROOM Precompiled Firmware (v0.8.0)
 * Credential-free binary image for Browser USB (WebSerial) flashing.
 * Device Wi-Fi, EMQX Root CA, Device UUID, and MQTT credentials are written
 * strictly to local ESP32 NVS Preferences over USB Serial (never baked in binary).
 */

#include <FluxClient.h>
#include <Preferences.h>
#include <DHT.h>

static const char* kFwVersion = "0.8.0";

FluxClient flux;
Preferences prefs;
DHT* dhtSensor = nullptr;

String nvsSsid, nvsWpass, nvsBhost, nvsDevid, nvsMuser, nvsMpass, nvsCaPem, nvsMode;
uint16_t nvsBport = 8883;
unsigned long nvsPubInt = 30;
int nvsDhtPin = 4;
int nvsLedPin = 2;

bool fluxStarted = false;
bool capturingCa = false;
String caBuffer;
String serialLine;

bool handleUniversalCommand(const char* channel, JsonVariantConst value) {
  if (strcmp(channel, "led") == 0 && value.is<bool>()) {
    bool on = value.as<bool>();
    digitalWrite(nvsLedPin, on ? HIGH : LOW);
    Serial.printf("[FLUX] LED GPIO %d -> %s\n", nvsLedPin, on ? "ON" : "OFF");
    return true;
  }
  return false;
}

void initSensorIfNeeded() {
  if (dhtSensor) {
    delete dhtSensor;
    dhtSensor = nullptr;
  }
  if (nvsMode == "dht11") {
    dhtSensor = new DHT(nvsDhtPin, DHT11);
    dhtSensor->begin();
  } else if (nvsMode == "dht22") {
    dhtSensor = new DHT(nvsDhtPin, DHT22);
    dhtSensor->begin();
  }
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
  nvsMode = prefs.getString("mode", "synthetic");
  nvsDhtPin = prefs.getInt("dhtpin", 4);
  nvsLedPin = prefs.getInt("ledpin", 2);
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
    Serial.println("[FLUX-BOOT] Unconfigured ESP32-WROOM. Connect via FLUX setup wizard to write local NVS config.");
    return false;
  }
  pinMode(nvsLedPin, OUTPUT);
  digitalWrite(nvsLedPin, LOW);
  initSensorIfNeeded();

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

  flux.onCommand(handleUniversalCommand);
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
      "{\"event\":\"pong\",\"board\":\"ESP32-WROOM\",\"fw\":\"%s\",\"configured\":%s,\"connected\":%s,\"mode\":\"%s\"}\n",
      kFwVersion,
      hasCompleteConfig() ? "true" : "false",
      flux.isConnected() ? "true" : "false",
      nvsMode.c_str()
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
    String jsonPart = line.substring(16);
    JsonDocument doc;
    DeserializationError err = deserializeJson(doc, jsonPart);
    if (err) {
      Serial.printf("{\"event\":\"config_error\",\"message\":\"Invalid JSON: %s\"}\n", err.c_str());
      return;
    }

    const char* ssid = doc["ssid"] | "";
    const char* wpass = doc["wpass"] | "";
    const char* bhost = doc["bhost"] | "";
    uint16_t bport = doc["bport"] | 8883;
    const char* devid = doc["devid"] | "";
    const char* muser = doc["muser"] | "";
    const char* mpass = doc["mpass"] | "";
    unsigned long pubint = doc["pubint"] | 30;
    const char* mode = doc["mode"] | "synthetic";
    int dhtpin = doc["dhtpin"] | 4;
    int ledpin = doc["ledpin"] | 2;

    if (strlen(ssid) == 0 || strlen(bhost) == 0 || strlen(devid) == 0 || strlen(muser) == 0 || strlen(mpass) == 0) {
      Serial.println("{\"event\":\"config_error\",\"message\":\"Missing required Wi-Fi or MQTT fields.\"}");
      return;
    }
    if (pubint < 10) pubint = 10;

    prefs.begin("flux", false);
    prefs.putString("ssid", ssid);
    prefs.putString("wpass", wpass);
    prefs.putString("bhost", bhost);
    prefs.putUShort("bport", bport);
    prefs.putString("devid", devid);
    prefs.putString("muser", muser);
    prefs.putString("mpass", mpass);
    prefs.putULong("pubint", pubint);
    prefs.putString("mode", mode);
    prefs.putInt("dhtpin", dhtpin);
    prefs.putInt("ledpin", ledpin);
    prefs.end();

    Serial.println("{\"event\":\"config_saved\",\"ok\":true}");
    loadNvsConfig();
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
  delay(300);
  Serial.printf("\n[FLUX] Universal ESP32-WROOM Firmware v%s\n", kFwVersion);
  loadNvsConfig();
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

    if ((nvsMode == "dht11" || nvsMode == "dht22") && dhtSensor) {
      float t = dhtSensor->readTemperature();
      float h = dhtSensor->readHumidity();
      if (!isnan(t) && !isnan(h)) {
        values["temperature"] = roundf(t * 10.0f) / 10.0f;
        values["humidity"] = roundf(h * 10.0f) / 10.0f;
      } else {
        Serial.println("[FLUX] Warning: DHT sensor read NaN; sending RSSI only.");
      }
    } else {
      // Synthetic waveform fallback for sensorless ESP32-WROOM testing
      values["temperature"] = roundf((24.0f + (float)((millis() / 1000UL) % 12) * 0.35f) * 10.0f) / 10.0f;
    }

    values["rssi_dbm"] = WiFi.RSSI();
    if (flux.publishBatch(values)) {
      Serial.printf("[FLUX] Telemetry batch published (mode=%s, rssi=%ld dBm)\n", nvsMode.c_str(), (long)WiFi.RSSI());
    }
  }
}
