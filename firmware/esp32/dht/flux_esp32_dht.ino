/*
 * FLUX Phase 02 Reference Firmware — Hardware DHT11 / DHT22 Node
 *
 * Publishes real `temperature` (float) and `humidity` (float) readings to
 * flux/v1/devices/{DEVICE_ID}/telemetry every 60s over MQTTS (TLS 1.2+).
 * Configure matching datastreams `temperature` and `humidity` in FLUX first.
 */

#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include <DHT.h>
#include <time.h>
#include "../secrets.h"

#define DHT_PIN 4
#define DHT_TYPE DHT22 // Change to DHT11 if using a DHT11 module

static const unsigned long PUBLISH_INTERVAL_MS = 60000UL;
static const unsigned long BASE_BACKOFF_MS = 2000UL;
static const unsigned long MAX_BACKOFF_MS = 60000UL;

DHT dht(DHT_PIN, DHT_TYPE);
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
  time_t now = time(nullptr);
  while (now < 1700000000) {
    delay(250);
    now = time(nullptr);
  }
}

void ensureWifiConnected() {
  if (WiFi.status() == WL_CONNECTED) return;
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
  }
}

void publishStatus(const char* state) {
  StaticJsonDocument<192> doc;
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
  if (now - lastReconnectAttemptMs < currentBackoffMs) return false;
  lastReconnectAttemptMs = now;

  char lwtPayload[] = "{\"schema_version\":1,\"status\":\"offline\"}";
  char clientId[72];
  snprintf(clientId, sizeof(clientId), "%s-%s", FLUX_MQTT_USERNAME, bootTag);

  if (mqtt.connect(clientId, FLUX_MQTT_USERNAME, FLUX_MQTT_PASSWORD, statusTopic, 1, false, lwtPayload)) {
    currentBackoffMs = BASE_BACKOFF_MS;
    publishStatus("online");
    return true;
  }

  unsigned long nextBackoff = min(currentBackoffMs * 2UL, MAX_BACKOFF_MS);
  currentBackoffMs = nextBackoff + random(0, 1000);
  return false;
}

void sampleAndPublishDht() {
  float humidity = dht.readHumidity();
  float temperature = dht.readTemperature();

  // Sensor fault protection: never publish NaN values
  if (isnan(humidity) || isnan(temperature)) {
    Serial.println("[DHT] Sensor read failed (NaN); skipping batch.");
    return;
  }

  messageSeq++;
  char msgId[48];
  snprintf(msgId, sizeof(msgId), "%s-%06lu", bootTag, messageSeq);

  char ts[32];
  formatUtcIso(ts, sizeof(ts));

  StaticJsonDocument<384> doc;
  doc["schema_version"] = 1;
  doc["message_id"] = msgId;
  doc["timestamp"] = ts;
  JsonObject values = doc.createNestedObject("values");
  values["temperature"] = roundf(temperature * 10.0f) / 10.0f;
  values["humidity"] = roundf(humidity * 10.0f) / 10.0f;

  char payload[384];
  serializeJson(doc, payload, sizeof(payload));

  if (mqtt.publish(telemetryTopic, payload, false)) {
    Serial.printf("[TELEMETRY] Published %s -> %s\n", msgId, payload);
  } else {
    Serial.println("[TELEMETRY] Publish failed");
  }
}

void setup() {
  Serial.begin(115200);
  dht.begin();
  randomSeed(esp_random());
  snprintf(bootTag, sizeof(bootTag), "d%04lx", (unsigned long)(esp_random() & 0xFFFF));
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
    sampleAndPublishDht();
  }
}
