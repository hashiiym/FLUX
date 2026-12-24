# FLUX ESP32-WROOM Dual LED + RGB Reference Firmware

Credential-free example sketch preserved from Phase 10 bench bring-up.

## Wiring (Low Voltage 3.3V)

| Function | ESP32 GPIO | Datastream Key | Type / Direction | Notes |
|---|---|---|---|---|
| LED 1 | `GPIO 25` | `led_1` | Boolean command | Connect anode via 220R–330R resistor to GND |
| LED 2 | `GPIO 26` | `led_2` | Boolean command | Connect anode via 220R–330R resistor to GND |
| RGB Red | `GPIO 27` | `rgb` | String command (`#RRGGBB`) | 5 kHz 8-bit LEDC PWM via 220R resistor |
| RGB Green | `GPIO 32` | `rgb` | String command (`#RRGGBB`) | 5 kHz 8-bit LEDC PWM via 220R resistor |
| RGB Blue | `GPIO 13` | `rgb` | String command (`#RRGGBB`) | 5 kHz 8-bit LEDC PWM via 220R resistor |
| Wi-Fi RSSI | — | `rssi_dbm` | Integer telemetry | Published alongside current output states |

### Common-Cathode vs. Common-Anode RGB
- **Common-cathode (default):** Set `#define FLUX_RGB_COMMON_ANODE_DEFAULT false` (tie common leg to `GND`).
- **Common-anode:** Set `#define FLUX_RGB_COMMON_ANODE_DEFAULT true` or pass `"anode": true` inside USB NVS `FLUX_SET_CONFIG:{...}` (tie common leg to `3V3`).

## Provisioning & Flashing
Never place real Wi-Fi passwords, MQTT passwords, or private keys inside `.ino` or committed files. Compile in **FLUX Code Studio**, flash via **Web Serial**, and configure Wi-Fi, EMQX Root CA, and unique device MQTT credentials over **USB NVS Provisioning** in **Quick Setup**.
