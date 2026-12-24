/*
 * FLUX Phase 02 Reference Firmware — Synthetic Telemetry (Zero External Sensors)
 * Arduino IDE-compatible sketch folder: open flux_esp32_synthetic/flux_esp32_synthetic.ino
 *
 * IMPORTANT: Publishes SYNTHETIC waveform values for `temperature` alongside
 * real Wi-Fi signal strength (`rssi_dbm`) to verify TLS, NTP, MQTT forwarding,
 * deduplication, and Realtime UI before connecting physical sensors.
 */

#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include <time.h>
#include "secrets.h"

static const unsigned long PUBLISH_INTERVAL_MS = 60000UL;
static const unsigned long BASE_BACKOFF_MS = 2000UL;
static const unsigned long MAX_BACKOFF_MS = 60000UL;

WiFiClientSecure tlsClient;
PubSubClient mqtt(tlsClient);

char telemetryTopic[128];
char statusTopic[128];
char bootTag[12];
unsigned long messageSeq = 0;
unsigned long lastPublishMs = 0;
unsigned long lastReconnectAttemptMs = 0;
unsigned long currentBackoffMs = BASE_BACKOFF_MS;

void formatUtcIso(char* out, size_t len) {
  time_t now = time(nullptr);
  struct tm tmUtc;
  gmtime_r(&now, &tmUtc);
  strftime(out, len, "%Y-%m-%dT%H:%M:%SZ", &tmUtc);
}

void ensureTimeSynced() {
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

bool tryReconnectMqtt() {
  unsigned long now = millis();
  if (now - lastReconnectAttemptMs < currentBackoffMs) {
    return false;
  }
  lastReconnectAttemptMs = now;

  char lwtPayload[] = "{\"schema_version\":1,\"status\":\"offline\"}";
  char clientId[72];
  snprintf(clientId, sizeof(clientId), "%s-%s", FLUX_MQTT_USERNAME, bootTag);

  Serial.printf("[MQTT] Connecting to %s:%d as %s...\n", FLUX_MQTT_HOST, FLUX_MQTT_PORT, FLUX_MQTT_USERNAME);
  if (mqtt.connect(clientId, FLUX_MQTT_USERNAME, FLUX_MQTT_PASSWORD, statusTopic, 1, false, lwtPayload)) {
    Serial.println("[MQTT] Connected over TLS");
    currentBackoffMs = BASE_BACKOFF_MS;
    publishStatus("online");
    return true;
  }

  Serial.printf("[MQTT] Connect failed rc=%d. Backing off.\n", mqtt.state());
  unsigned long nextBackoff = min(currentBackoffMs * 2UL, MAX_BACKOFF_MS);
  unsigned long jitter = random(0, 1000);
  currentBackoffMs = nextBackoff + jitter;
  return false;
}

void publishSyntheticTelemetry() {
  messageSeq++;
  char msgId[48];
  snprintf(msgId, sizeof(msgId), "%s-%06lu", bootTag, messageSeq);

  char ts[32];
  formatUtcIso(ts, sizeof(ts));

  // SYNTHETIC waveform (not a physical temperature sensor) + live Wi-Fi RSSI
  float syntheticTemp = 24.0f + (float)((millis() / 1000UL) % 10) * 0.3f;
  int rssi = WiFi.RSSI();

  JsonDocument doc;
  doc["schema_version"] = 1;
  doc["message_id"] = msgId;
  doc["timestamp"] = ts;
  JsonObject values = doc["values"].to<JsonObject>();
  values["temperature"] = roundf(syntheticTemp * 10.0f) / 10.0f;
  values["rssi_dbm"] = rssi;

  char payload[384];
  size_t n = serializeJson(doc, payload, sizeof(payload));
  if (n == 0 || n >= sizeof(payload)) {
    Serial.println("[TELEMETRY] Serialization overflow");
    return;
  }

  if (mqtt.publish(telemetryTopic, payload, false)) {
    Serial.printf("[SYNTHETIC TELEMETRY] Published %s -> %s\n", msgId, payload);
  } else {
    Serial.println("[TELEMETRY] Publish failed");
  }
}

void setup() {
  Serial.begin(115200);
  delay(200);

  randomSeed(esp_random());
  snprintf(bootTag, sizeof(bootTag), "b%04lx", (unsigned long)(esp_random() & 0xFFFF));
  snprintf(telemetryTopic, sizeof(telemetryTopic), "flux/v1/devices/%s/telemetry", FLUX_DEVICE_ID);
  snprintf(statusTopic, sizeof(statusTopic), "flux/v1/devices/%s/status", FLUX_DEVICE_ID);

  ensureWifiConnected();
  ensureTimeSynced();

  tlsClient.setCACert(FLUX_ROOT_CA_PEM);
  mqtt.setServer(FLUX_MQTT_HOST, FLUX_MQTT_PORT);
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
    publishSyntheticTelemetry();
  }
}
