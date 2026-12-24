# FluxClient — Official FLUX ESP32 Arduino SDK (`0.1.0`)

`FluxClient` wraps FLUX MQTT Protocol v1 over TLS (`mqtts`) into a beginner-friendly ESP32 Arduino library while preserving mandatory TLS CA trust, NTP UTC clock sync, command expiry/deduplication safety, and zero-cost interval guardrails.

## Installation

### Option 1: Arduino IDE (`Add .ZIP Library...`)
1. Download `FluxClient-0.1.0.zip`.
2. In Arduino IDE, choose **Sketch -> Include Library -> Add .ZIP Library...** and select the downloaded archive.
3. Install required dependencies via **Tools -> Manage Libraries...**:
   - `PubSubClient` (tested with `2.8.0+`)
   - `ArduinoJson` (tested with `7.4.3+`)
   - *Optional for `FluxDhtLedNode` example only:* `DHT sensor library` (`1.4.7+`) and `Adafruit Unified Sensor`

### Option 2: Manual / Git Checkout
Copy this repository folder (`FluxClient`) into `Documents/Arduino/libraries/FluxClient` and select ESP32 board core `esp32:esp32` (`3.3.12+`).

## Minimal Quickstart
Copy `secrets.example.h` inside your chosen example sketch folder to `secrets.h` and fill in your Wi-Fi credentials, broker host/port, Root CA PEM, Device UUID, `flux_dev_*` MQTT username, and MQTT password from your FLUX device page. Never commit `secrets.h`.

```cpp
#include <FluxClient.h>
#include "secrets.h"

FluxClient flux;

void setup() {
  Serial.begin(115200);
  FluxConfig cfg;
  cfg.wifiSsid = WIFI_SSID;
  cfg.wifiPassword = WIFI_PASSWORD;
  cfg.brokerHost = FLUX_MQTT_HOST;
  cfg.brokerPort = FLUX_MQTT_PORT;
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
- **Mandatory TLS CA & Broker Validation:** Refuses to connect if `brokerHost`, `rootCaPem`, `deviceId`, or MQTT credentials are missing or still set to placeholders (`PASTE_...`, `.example.com`).
- **Interval Floor:** `setPublishInterval()` enforces a `>= 10` second floor (`60s` default recommended) to respect Supabase Free and EMQX Serverless quotas.
- **Command Safety:** Enforces NTP UTC `expires_at` verification, 16-entry `command_id` ring-buffer deduplication, and automatic canonical ACK publishing to `flux/v1/devices/{device_id}/ack`.

## License
Released under the [MIT License](LICENSE).
