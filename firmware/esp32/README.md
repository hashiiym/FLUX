# FLUX — ESP32 Reference Firmware (Phase 02)

This directory contains production-oriented ESP32 reference sketches for FLUX MQTT Protocol v1 over TLS (`mqtts://zc6ec5a1.aka.eu-central-1.emqxsl.com:8883`).

## Available Examples

| Sketch | Use Case | Required Sensors |
|---|---|---|
| `flux_esp32_synthetic/flux_esp32_synthetic.ino` | Arduino IDE-ready sketch verifying Wi-Fi, TLS CA trust, NTP, LWT, and ingestion on a bare ESP32 | None (publishes **synthetic** `temperature` waveform + live `rssi_dbm`) |
| `synthetic/flux_esp32_synthetic.ino` | Reference source copy | None |
| `dht/flux_esp32_dht.ino` | Physical sensor node reading ambient temperature & humidity | DHT11 or DHT22 on GPIO 4 |

## Required Libraries & Versions (Arduino IDE / CLI)
- **Board Core:** `esp32:esp32` (`3.3.12` verified; also compatible with `arduino:esp32`)
- **WiFi / WiFiClientSecure / time:** Built into ESP32 Arduino Core
- **PubSubClient:** `2.8.0` (by Nick O'Leary) — call `mqtt.setBufferSize(1024)` (already set in sketch)
- **ArduinoJson:** `7.4.3` (v7.x)
- **DHT sensor library (`1.4.7`) + Adafruit Unified Sensor (`1.1.15`)**: Required only for `dht/flux_esp32_dht.ino`

## Security & Protocol Guarantees
- **TLS Certificate Validation:** Uses `tlsClient.setCACert(FLUX_ROOT_CA_PEM)` (download the EMQX Serverless Root CA certificate from **EMQX Cloud Console → Deployment → Overview**). Never use `setInsecure()` in production.
- **Unique Credentials:** Copy `secrets.example.h` to `secrets.h` (gitignored) and paste the device's unique `DEVICE_ID`, `MQTT_USERNAME`, and one-time `MQTT_PASSWORD`.
- **UTC Synchronization:** Syncs system clock via NTP (`pool.ntp.org` / `time.nist.gov`) before publishing so `timestamp` matches FLUX's `[-7d, +5m]` clock-skew policy.
- **Per-Boot Idempotency:** Generates a random boot tag (`boot_<hex>`) + incrementing sequence counter (`boot_a3f1-000012`) for `message_id`.
- **Connectivity & Last Will:** Registers LWT `{"schema_version":1,"status":"offline"}` on `flux/v1/devices/{device_id}/status` (QoS 1, retain false) and publishes `"online"` on connect.
- **Reconnect Backoff with Jitter:** Uses bounded exponential backoff (`2s` up to `60s` + random jitter) on Wi-Fi or MQTT drops.

## Physical ESP32 Verification Procedure
1. In FLUX (`/app/projects/[id]/devices`), register an `ESP32 DevKit` device and add matching datastreams (e.g., `temperature` float `°C`, `humidity` float `%`, or `rssi_dbm` integer `dBm`).
2. Add the device's `mqtt_username` and one-time password in **EMQX Cloud Console → Access Control → Authentication**, and configure allow-only ACLs for `flux/v1/devices/{device_id}/...`.
3. Click **Verify Broker Credentials** in FLUX so the device transitions from `Pending` to `Provisioned`.
4. Copy `secrets.example.h` → `secrets.h` with your Wi-Fi SSID/password, EMQX Root CA PEM, `DEVICE_ID`, `MQTT_USERNAME`, and `MQTT_PASSWORD`.
5. Flash `synthetic/flux_esp32_synthetic.ino` (or `dht/flux_esp32_dht.ino`), open Serial Monitor at `115200` baud, and confirm:
   - `[NTP] UTC synced`
   - `[MQTT] Connected over TLS; published online status`
   - `[TELEMETRY] Published message_id=...`
6. Open `/app/projects/[id]/devices/{device_id}` in FLUX and verify live values, `Online` status, and timestamps update automatically.
7. Unplug the ESP32 and confirm LWT marks the device `Offline` (preserving last reading timestamp) or transitions to `Stale` after `heartbeat_timeout_seconds`.
