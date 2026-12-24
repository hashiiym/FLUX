/*
 * FLUX Phase 03 Reference Firmware — DHT11/DHT22 Telemetry + Low-Voltage LED Actuator & ACK
 * Arduino IDE-compatible sketch folder: open flux_esp32_dht_led/flux_esp32_dht_led.ino
 *
 * Features:
 * - TLS verification against FLUX_ROOT_CA_PEM (DigiCert Global Root CA)
 * - NTP UTC synchronization for telemetry timestamps & command expiry checks
 * - Subscribes to flux/v1/devices/{DEVICE_ID}/commands (QoS 1, retain false)
 * - Enforces command expires_at UTC check & ring-buffer command_id deduplication
 * - Drives low-voltage LED GPIO (GPIO 2 / LED_BUILTIN) and publishes canonical ACK
 * - Publishes batched DHT temperature, humidity, and Wi-Fi rssi_dbm every 60s
 */

#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include <DHT.h>
#include <time.h>
#include "secrets.h"

#ifndef LED_PIN
#define LED_PIN 2
#endif

#define DHT_PIN 4
#define DHT_TYPE DHT22  // Switch to DHT11 if using a DHT11 module

static const unsigned long PUBLISH_INTERVAL_MS = 60000UL;
static const unsigned long BASE_BACKOFF_MS = 2000UL;
static const unsigned long MAX_BACKOFF_MS = 60000UL;
static const size_t DEDUP_RING_SIZE = 16;

WiFiClientSecure tlsClient;
PubSubClient mqtt(tlsClient);
DHT dht(DHT_PIN, DHT_TYPE);

char telemetryTopic[128];
char statusTopic[128];
char commandsTopic[128];
char ackTopic[128];
char bootTag[12];
unsigned long messageSeq = 0;
unsigned long lastPublishMs = 0;
unsigned long lastReconnectAttemptMs = 0;
unsigned long currentBackoffMs = BASE_BACKOFF_MS;

String seenCommandIds[DEDUP_RING_SIZE];
size_t seenCmdHead = 0;

void formatUtcIso(char* out, size_t len) {
  time_t now = time(nullptr);
  struct tm tmUtc;
  gmtime_r(&now, &tmUtc);
  strftime(out, len, "%Y-%m-%dT%H:%M:%SZ", &tmUtc);
}

// Parse ISO-8601 UTC timestamp ("YYYY-MM-DDTHH:MM:SSZ" or with ".sssZ") into epoch seconds
bool parseUtcIsoEpoch(const char* iso, time_t* outEpoch) {
  if (!iso) return false;
  int yr = 0, mo = 0, dy = 0, hr = 0, mn = 0, sc = 0;
  if (sscanf(iso, "%d-%d-%dT%d:%d:%d", &yr, &mo, &dy, &hr, &mn, &sc) < 6) {
    return false;
  }
  struct tm t = {};
  t.tm_year = yr - 1900;
  t.tm_mon = mo - 1;
  t.tm_mday = dy;
  t.tm_hour = hr;
  t.tm_min = mn;
  t.tm_sec = sc;
  // Normalize via mktime assuming TZ=UTC0 set during ensureTimeSynced()
  *outEpoch = mktime(&t);
  return *outEpoch > 0;
}

bool wasCommandSeen(const String& cmdId) {
  for (size_t i = 0; i < DEDUP_RING_SIZE; i++) {
    if (seenCommandIds[i] == cmdId) return true;
  }
  return false;
}

void recordCommandSeen(const String& cmdId) {
  seenCommandIds[seenCmdHead] = cmdId;
  seenCmdHead = (seenCmdHead + 1) % DEDUP_RING_SIZE;
}

void ensureTimeSynced() {
  setenv("TZ", "UTC0", 1);
  tzset();
  configTime(0, 0, "pool.ntp.org", "time.nist.gov");
  Serial.print("[NTP] Waiting for UTC sync");
  time_t now = time(nullptr);
  while (now < 1700000000) {
    delay(250);
    Serial.print(".");
    now = time(nullptr);
  }
  char buf[32];
  formatUtcIso(buf, sizeof(buf));
  Serial.printf("\n[NTP] UTC synced: %s\n", buf);
}

void ensureWifiConnected() {
  if (WiFi.status() == WL_CONNECTED) return;
  Serial.printf("[WIFI] Connecting to %s\n", WIFI_SSID);
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.printf("\n[WIFI] Connected. IP=%s\n", WiFi.localIP().toString().c_str());
}

void publishStatus(const char* state) {
  JsonDocument doc;
  char ts[32];
  formatUtcIso(ts, sizeof(ts));
  doc["schema_version"] = 1;
  doc["status"] = state;
  doc["timestamp"] = ts;

  char payload[192];
  serializeJson(doc, payload, sizeof(payload));
  mqtt.publish(statusTopic, payload, false);
}

void publishAck(
  const char* commandId,
  const char* ackStatus,
  bool hasReportedBool,
  bool reportedBool,
  const char* message,
  const char* errorCode
) {
  JsonDocument doc;
  char ts[32];
  formatUtcIso(ts, sizeof(ts));
  doc["schema_version"] = 1;
  doc["command_id"] = commandId;
  doc["status"] = ackStatus;
  if (hasReportedBool) {
    doc["reported_value"] = reportedBool;
  }
  if (message && strlen(message) > 0) {
    doc["message"] = message;
  }
  if (errorCode && strlen(errorCode) > 0) {
    doc["error_code"] = errorCode;
  }
  doc["timestamp"] = ts;

  char payload[320];
  size_t n = serializeJson(doc, payload, sizeof(payload));
  if (n > 0 && n < sizeof(payload)) {
    mqtt.publish(ackTopic, payload, false);
    Serial.printf("[ACK] Published %s -> %s\n", ackTopic, payload);
  }
}

void onMqttMessage(char* topic, byte* payload, unsigned int length) {
  if (String(topic) != String(commandsTopic)) return;
  if (length == 0 || length > 1024) return;

  JsonDocument doc;
  DeserializationError err = deserializeJson(doc, payload, length);
  if (err) {
    Serial.printf("[CMD] Invalid JSON: %s\n", err.c_str());
    return;
  }

  int schemaVersion = doc["schema_version"] | 0;
  const char* cmdId = doc["command_id"] | "";
  const char* channel = doc["channel"] | "";
  const char* expiresAtStr = doc["expires_at"] | "";

  if (schemaVersion != 1 || strlen(cmdId) == 0 || strlen(channel) == 0) {
    Serial.println("[CMD] Missing schema_version/command_id/channel");
    return;
  }

  String cmdIdStr(cmdId);
  if (wasCommandSeen(cmdIdStr)) {
    Serial.printf("[CMD] Duplicate ignored: %s\n", cmdId);
    return;
  }

  // Expiry safeguard: never execute stale queued commands after reconnect
  time_t expiresEpoch = 0;
  time_t nowUtc = time(nullptr);
  if (parseUtcIsoEpoch(expiresAtStr, &expiresEpoch) && nowUtc > expiresEpoch) {
    recordCommandSeen(cmdIdStr);
    Serial.printf("[CMD] Expired command rejected: %s\n", cmdId);
    publishAck(cmdId, "rejected", false, false, "Command expired before delivery", "COMMAND_EXPIRED");
    return;
  }

  if (String(channel) == "led") {
    if (!doc["value"].is<bool>()) {
      recordCommandSeen(cmdIdStr);
      publishAck(cmdId, "rejected", false, false, "LED channel expects boolean value", "TYPE_MISMATCH");
      return;
    }

    bool targetOn = doc["value"].as<bool>();
    digitalWrite(LED_PIN, targetOn ? HIGH : LOW);
    bool actualHigh = (digitalRead(LED_PIN) == HIGH);

    recordCommandSeen(cmdIdStr);
    Serial.printf("[CMD] Executed LED -> %s (command_id=%s)\n", actualHigh ? "ON" : "OFF", cmdId);
    publishAck(
      cmdId,
      "executed",
      true,
      actualHigh,
      actualHigh ? "GPIO LED set HIGH" : "GPIO LED set LOW",
      nullptr
    );
    return;
  }

  recordCommandSeen(cmdIdStr);
  publishAck(cmdId, "rejected", false, false, "Unsupported command channel in firmware", "UNKNOWN_CHANNEL");
}

bool tryReconnectMqtt() {
  unsigned long now = millis();
  if (now - lastReconnectAttemptMs < currentBackoffMs) return false;
  lastReconnectAttemptMs = now;

  char lwtPayload[] = "{\"schema_version\":1,\"status\":\"offline\"}";
  char clientId[72];
  snprintf(clientId, sizeof(clientId), "%s-%s", FLUX_MQTT_USERNAME, bootTag);

  Serial.printf("[MQTT] Connecting to %s:%d...\n", FLUX_MQTT_HOST, FLUX_MQTT_PORT);
  if (mqtt.connect(clientId, FLUX_MQTT_USERNAME, FLUX_MQTT_PASSWORD, statusTopic, 1, false, lwtPayload)) {
    Serial.println("[MQTT] Connected over TLS");
    currentBackoffMs = BASE_BACKOFF_MS;
    mqtt.subscribe(commandsTopic, 1);
    Serial.printf("[MQTT] Subscribed to %s\n", commandsTopic);
    publishStatus("online");
    return true;
  }

  Serial.printf("[MQTT] Connect failed rc=%d\n", mqtt.state());
  unsigned long nextBackoff = min(currentBackoffMs * 2UL, MAX_BACKOFF_MS);
  currentBackoffMs = nextBackoff + random(0, 1000);
  return false;
}

void sampleAndPublish() {
  float humidity = dht.readHumidity();
  float temperature = dht.readTemperature();
  int rssi = WiFi.RSSI();

  messageSeq++;
  char msgId[48];
  snprintf(msgId, sizeof(msgId), "%s-%06lu", bootTag, messageSeq);

  char ts[32];
  formatUtcIso(ts, sizeof(ts));

  JsonDocument doc;
  doc["schema_version"] = 1;
  doc["message_id"] = msgId;
  doc["timestamp"] = ts;
  JsonObject values = doc["values"].to<JsonObject>();
  if (!isnan(temperature) && !isnan(humidity)) {
    values["temperature"] = roundf(temperature * 10.0f) / 10.0f;
    values["humidity"] = roundf(humidity * 10.0f) / 10.0f;
  } else {
    Serial.println("[DHT] Sensor NaN; publishing rssi_dbm only");
  }
  values["rssi_dbm"] = rssi;

  char payload[384];
  size_t n = serializeJson(doc, payload, sizeof(payload));
  if (n > 0 && n < sizeof(payload)) {
    if (mqtt.publish(telemetryTopic, payload, false)) {
      Serial.printf("[TELEMETRY] Published %s -> %s\n", msgId, payload);
    }
  }
}

void setup() {
  Serial.begin(115200);
  delay(200);

  pinMode(LED_PIN, OUTPUT);
  digitalWrite(LED_PIN, LOW);
  dht.begin();

  randomSeed(esp_random());
  snprintf(bootTag, sizeof(bootTag), "b%04lx", (unsigned long)(esp_random() & 0xFFFF));
  snprintf(telemetryTopic, sizeof(telemetryTopic), "flux/v1/devices/%s/telemetry", FLUX_DEVICE_ID);
  snprintf(statusTopic, sizeof(statusTopic), "flux/v1/devices/%s/status", FLUX_DEVICE_ID);
  snprintf(commandsTopic, sizeof(commandsTopic), "flux/v1/devices/%s/commands", FLUX_DEVICE_ID);
  snprintf(ackTopic, sizeof(ackTopic), "flux/v1/devices/%s/ack", FLUX_DEVICE_ID);

  ensureWifiConnected();
  ensureTimeSynced();

  tlsClient.setCACert(FLUX_ROOT_CA_PEM);
  mqtt.setServer(FLUX_MQTT_HOST, FLUX_MQTT_PORT);
  mqtt.setCallback(onMqttMessage);
  mqtt.setBufferSize(1024);
  mqtt.setKeepAlive(60);
}

void loop() {
  ensureWifiConnected();

  if (!mqtt.connected()) {
    tryReconnectMqtt();
    return;
  }

  mqtt.loop();

  unsigned long now = millis();
  if (lastPublishMs == 0 || (now - lastPublishMs >= PUBLISH_INTERVAL_MS)) {
    lastPublishMs = now;
    sampleAndPublish();
  }
}
