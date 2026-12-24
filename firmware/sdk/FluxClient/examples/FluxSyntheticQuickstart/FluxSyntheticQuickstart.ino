/*
 * FluxClient SDK — Synthetic Quickstart (No External Sensors Required)
 * Demonstrates beginner-friendly telemetry + configurable publish interval (60s default).
 */

#include <FluxClient.h>
#include "secrets.h"

FluxClient flux;

void setup() {
  Serial.begin(115200);
  delay(200);

  FluxConfig cfg;
  cfg.wifiSsid = WIFI_SSID;
  cfg.wifiPassword = WIFI_PASSWORD;
  cfg.brokerHost = FLUX_MQTT_HOST;
  cfg.brokerPort = FLUX_MQTT_PORT;
  cfg.rootCaPem = FLUX_ROOT_CA_PEM;
  cfg.deviceId = FLUX_DEVICE_ID;
  cfg.mqttUsername = FLUX_MQTT_USERNAME;
  cfg.mqttPassword = FLUX_MQTT_PASSWORD;
  cfg.publishIntervalSeconds = 60;  // Configurable >= 10s (60s recommended for free tier)

  flux.begin(cfg);
}

void loop() {
  flux.loop();

  if (flux.isConnected() && flux.shouldPublishNow()) {
    JsonDocument doc;
    JsonObject values = doc.to<JsonObject>();
    // SYNTHETIC waveform + real ESP32 Wi-Fi RSSI
    values["temperature"] = 24.0f + (float)((millis() / 1000UL) % 10) * 0.3f;
    values["rssi_dbm"] = WiFi.RSSI();

    if (flux.publishBatch(values)) {
      Serial.println("[SDK] Published synthetic batch");
    }
  }
}
