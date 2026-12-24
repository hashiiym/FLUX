/*
 * FluxClient SDK — DHT11/DHT22 Sensor + Low-Voltage LED Command/ACK Example
 */

#include <FluxClient.h>
#include <DHT.h>
#include "secrets.h"

#define LED_PIN 2
#define DHT_PIN 4
#define DHT_TYPE DHT22

FluxClient flux;
DHT dht(DHT_PIN, DHT_TYPE);

bool onFluxCommand(const char* channel, JsonVariantConst value) {
  if (strcmp(channel, "led") == 0 && value.is<bool>()) {
    bool on = value.as<bool>();
    digitalWrite(LED_PIN, on ? HIGH : LOW);
    Serial.printf("[SDK] LED -> %s\n", on ? "ON" : "OFF");
    return true;
  }
  return false;
}

void setup() {
  Serial.begin(115200);
  pinMode(LED_PIN, OUTPUT);
  digitalWrite(LED_PIN, LOW);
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
  cfg.publishIntervalSeconds = 60;

  flux.onCommand(onFluxCommand);
  flux.begin(cfg);
}

void loop() {
  flux.loop();

  if (flux.isConnected() && flux.shouldPublishNow()) {
    float t = dht.readTemperature();
    float h = dht.readHumidity();

    JsonDocument doc;
    JsonObject values = doc.to<JsonObject>();
    if (!isnan(t) && !isnan(h)) {
      values["temperature"] = roundf(t * 10.0f) / 10.0f;
      values["humidity"] = roundf(h * 10.0f) / 10.0f;
    }
    values["rssi_dbm"] = WiFi.RSSI();

    if (flux.publishBatch(values)) {
      Serial.println("[SDK] Published sensor batch");
    }
  }
}
