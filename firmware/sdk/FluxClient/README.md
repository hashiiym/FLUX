# FluxClient — Official FLUX ESP32 Arduino SDK (`0.1.0`)

`FluxClient` wraps FLUX MQTT Protocol v1 over TLS (`mqtts`) into a beginner-friendly ESP32 Arduino library while preserving strict security and zero-cost quota guardrails.

## Installation (Arduino IDE / CLI)
1. Copy `firmware/sdk/FluxClient` into `Documents/Arduino/libraries/FluxClient` (or import as ZIP once packaged).
2. Install dependencies via **Library Manager**:
   - `PubSubClient` (`2.8.0+`)
   - `ArduinoJson` (`7.x`)
   - `DHT sensor library` + `Adafruit Unified Sensor` *(only for `FluxDhtLedNode`)*
3. Select ESP32 board core `esp32:esp32` (`3.3.12+`).

## Minimal 25-Line Quickstart
```cpp
#include <FluxClient.h>
#include "secrets.h"

FluxClient flux;

void setup() {
  Serial.begin(115200);
  FluxConfig cfg;
  cfg.wifiSsid = WIFI_SSID;
  cfg.wifiPassword = WIFI_PASSWORD;
  cfg.rootCaPem = FLUX_ROOT_CA_PEM;
  cfg.deviceId = FLUX_DEVICE_ID;
  cfg.mqttUsername = FLUX_MQTT_USERNAME;
  cfg.mqttPassword = FLUX_MQTT_PASSWORD;
  cfg.publishIntervalSeconds = 60; // Configurable >= 10s
  flux.begin(cfg);
}

void loop() {
  flux.loop();
  if (flux.isConnected() && flux.shouldPublishNow()) {
    flux.publishSingle("rssi_dbm", (long)WiFi.RSSI());
  }
}
```

## Security & Free-Tier Behavior
- **Mandatory TLS CA Validation:** Refuses to connect if `rootCaPem` is missing or a placeholder.
- **Interval Clamp:** `setPublishInterval()` enforces a `>= 10` second floor (`60s` default recommended) to stay well within Supabase Free (500k invocations/mo) and EMQX Serverless (1M session minutes/mo).
- **Command Safety:** Enforces NTP UTC `expires_at` verification, 16-entry `command_id` ring-buffer deduplication, and automatic canonical ACK publishing to `flux/v1/devices/{device_id}/ack`.
