#pragma once

// Copy to secrets.h inside this sketch folder (NEVER commit real credentials)

#define WIFI_SSID "YOUR_WIFI_SSID"
#define WIFI_PASSWORD "YOUR_WIFI_PASSWORD"

#define FLUX_MQTT_HOST "zc6ec5a1.aka.eu-central-1.emqxsl.com"
#define FLUX_MQTT_PORT 8883

#define FLUX_DEVICE_ID "00000000-0000-0000-0000-000000000000"
#define FLUX_MQTT_USERNAME "flux_dev_xxxxxxxxxx"
#define FLUX_MQTT_PASSWORD "YOUR_ONE_TIME_MQTT_PASSWORD"

// Trusted Root CA (DigiCert Global Root CA / EMQX Serverless chain)
static const char FLUX_ROOT_CA_PEM[] PROGMEM = R"EOF(
-----BEGIN CERTIFICATE-----
PASTE_EMQX_SERVERLESS_ROOT_CA_CERTIFICATE_HERE
-----END CERTIFICATE-----
)EOF";
