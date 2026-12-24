import type { DocsArticle } from "../types";

export const TUTORIAL_ARTICLES: DocsArticle[] = [
  {
    category: "tutorials",
    slug: "first-esp32-led-control",
    title: "1. First ESP32 LED control",
    description: "Verify your end-to-end command and ACK path using a single ESP32 LED and Hardware Builder.",
    status: "hardware-verified",
    keywords: ["tutorial", "led", "gpio 2", "gpio 25", "first project"],
    blocks: [
      {
        type: "table",
        headers: ["Field", "Value"],
        rows: [
          ["Objective", "Turn an LED on and off from FLUX with confirmed command acknowledgements"],
          ["Difficulty", "Beginner"],
          ["Components", "ESP32-WROOM DevKit, USB data cable, 1x standard LED, 1x 220Ω–330Ω resistor (or onboard GPIO 2 LED)"],
          ["Verification Status", "**Physically Verified** (`GPIO 2` LED command + ACK verified on ESP32-WROOM with `FluxClient`)"],
        ],
      },
      { type: "heading", level: 2, text: "Wiring Diagram", id: "wiring" },
      {
        type: "code",
        language: "text",
        code: `ESP32 GPIO 2 (or GPIO 25) ──[ 220Ω–330Ω Resistor ]──> LED Anode (+) ──> LED Cathode (-) ──> ESP32 GND`,
      },
      { type: "heading", level: 2, text: "Hardware Builder & Datastreams", id: "hardware-setup" },
      {
        type: "list",
        items: [
          "Open **Project -> Hardware Builder**, add a **Digital LED Output** (`led`, `GPIO 2` or `GPIO 25`, Active High, Boot OFF).",
          "Save Hardware Builder to auto-create `led` (`boolean`, `command`), `rssi_dbm` (`integer`, `telemetry`), a bound Switch dashboard, and the USB-NVS sketch.",
        ],
      },
      { type: "heading", level: 2, text: "Cloud Compile, Flash & USB Provisioning", id: "compile-flash" },
      {
        type: "steps",
        steps: [
          { title: "Cloud Compile", detail: "Open **Firmware Studio -> Code Studio**, verify no passwords are embedded, and click **Compile**." },
          { title: "Web Serial Flash", detail: "Click **Flash USB**, confirm overwrite, and select your ESP32 COM port in Chrome/Edge." },
          { title: "Local USB Provisioning", detail: "Open **Quick Setup**, enter your 2.4 GHz Wi-Fi, Device UUID, EMQX credentials, and Root CA, then wait for `MQTTS connected`." },
        ],
      },
      { type: "heading", level: 2, text: "Expected Results & Safety", id: "results" },
      {
        type: "paragraph",
        text: "Toggling the **Switch** shows `Pending ACK` momentarily before the LED lights up and the card updates to Confirmed `ON`. Disconnect external wiring before changing pins and always keep a series current-limiting resistor on GPIO LEDs.",
      },
    ],
  },
  {
    category: "tutorials",
    slug: "two-leds-and-rgb-lighting-studio",
    title: "2. Two LEDs and RGB Lighting Studio",
    description: "Control two independent LEDs plus a full PWM RGB LED with brightness and live ACK feedback.",
    status: "pending-hardware",
    keywords: ["rgb", "dual led", "lighting", "gpio 25", "gpio 26", "gpio 27", "gpio 32", "gpio 13"],
    blocks: [
      {
        type: "callout",
        variant: "warning",
        title: "Verification Status: Physically Unverified",
        body: "Cloud compilation (`flux_esp32_dual_led_rgb.ino`) and browser Web Serial flashing + MD5 verification passed on ESP32-WROOM, while **live USB provisioning, physical LED toggling, RGB PWM color/brightness, and command ACKs are pending upcoming bench verification**.",
      },
      {
        type: "table",
        headers: ["Field", "Value"],
        rows: [
          ["Objective", "Independently toggle two LEDs (`led_1`, `led_2`) and control an RGB LED (`#RRGGBB`) with ACKs"],
          ["Difficulty", "Beginner / Intermediate"],
          ["Components", "ESP32-WROOM, 2x single-color LEDs, 1x 4-pin RGB LED, 5x 220Ω–330Ω resistors, breadboard & jumpers"],
          ["Reference Sketch", "`firmware/esp32/flux_esp32_dual_led_rgb/flux_esp32_dual_led_rgb.ino`"],
        ],
      },
      { type: "heading", level: 2, text: "Wiring Diagram (Separate Resistors Required)", id: "wiring" },
      {
        type: "diagram",
        kind: "dual-led-rgb-wiring",
        caption: "ESP32-WROOM Dual-LED + RGB PWM wiring using separate 220R–330R resistors on every LED pin.",
      },
      {
        type: "callout",
        variant: "warning",
        title: "Use Separate Current-Limiting Resistors",
        body: "Place one `220Ω–330Ω` resistor on **every** LED/RGB pin (`25`, `26`, `27`, `32`, `13`). For common-anode RGB LEDs, connect the common leg to `3V3` instead of `GND` and pass `\"anode\":true` in USB NVS or set `FLUX_RGB_COMMON_ANODE_DEFAULT true`.",
      },
      { type: "heading", level: 2, text: "Hardware Builder & Datastream Definitions", id: "datastreams" },
      {
        type: "table",
        headers: ["Display Name", "Channel Key", "GPIO Pin", "Type", "Direction"],
        rows: [
          ["LED 1", "`led_1`", "`GPIO 25`", "`boolean`", "`command`"],
          ["LED 2", "`led_2`", "`GPIO 26`", "`boolean`", "`command`"],
          ["RGB Lamp", "`rgb`", "`GPIO 27` (R), `GPIO 32` (G), `GPIO 13` (B)", "`string` (`#RRGGBB`)", "`command`"],
          ["Wi-Fi RSSI", "`rssi_dbm`", "Internal", "`integer` (`-120..0`)", "`telemetry`"],
        ],
      },
      { type: "heading", level: 2, text: "Firmware Source (Credential-Free)", id: "firmware" },
      {
        type: "paragraph",
        text: "Import `firmware/esp32/flux_esp32_dual_led_rgb/flux_esp32_dual_led_rgb.ino` into **Code Studio**, verify it contains zero hardcoded passwords, click **Compile**, then **Flash USB**.",
      },
      {
        type: "code",
        language: "cpp",
        filename: "GPIO & Command Core Excerpt",
        code: `#define PIN_LED_1 25
#define PIN_LED_2 26
#define PIN_RGB_R 27
#define PIN_RGB_G 32
#define PIN_RGB_B 13

bool onFluxCommand(const char* channel, JsonVariantConst value) {
  if (strcmp(channel, "led_1") == 0 && value.is<bool>()) {
    bool on = value.as<bool>();
    setSingleLed(PIN_LED_1, on, stateLed1);
    flux.publishSingle("led_1", on);
    return true;
  }
  if (strcmp(channel, "led_2") == 0 && value.is<bool>()) {
    bool on = value.as<bool>();
    setSingleLed(PIN_LED_2, on, stateLed2);
    flux.publishSingle("led_2", on);
    return true;
  }
  if (strcmp(channel, "rgb") == 0 && value.is<const char*>()) {
    uint8_t r = 0, g = 0, b = 0;
    if (!parseHexColor(value.as<const char*>(), r, g, b)) return false;
    applyRgbColor(r, g, b);
    flux.publishSingle("rgb", value.as<const char*>());
    return true;
  }
  return false;
}`,
      },
      { type: "heading", level: 2, text: "Provisioning, Dashboard & Expected Behavior", id: "dashboard" },
      {
        type: "list",
        items: [
          "Provision Wi-Fi, Root CA PEM, Device UUID, and MQTT credentials via **Quick Setup -> USB NVS Provisioning**.",
          "Create a dashboard with two **Actuator Switch** widgets (`led_1`, `led_2`), one **RGB Color Control** widget (`rgb`), and one **Value Card** (`rssi_dbm`).",
          "Test `led_1` (`GPIO 25`), `led_2` (`GPIO 26`), and `#FF6326` -> brightness dimming on `rgb` independently.",
          "Troubleshooting: If colors appear inverted (white when OFF), see [RGB common-anode/cathode inversion](/docs/troubleshooting/rgb-common-anode-cathode-inversion).",
        ],
      },
    ],
  },
  {
    category: "tutorials",
    slug: "dht-environmental-monitoring",
    title: "3. DHT environmental monitoring",
    description: "Stream room temperature and humidity readings to Radial Gauges, Multi-Channel Charts, and CSV export.",
    status: "hardware-verified",
    keywords: ["dht11", "dht22", "temperature", "humidity", "gpio 4"],
    blocks: [
      {
        type: "table",
        headers: ["Field", "Value"],
        rows: [
          ["Objective", "Measure temperature (°C) and humidity (%) every >=15s and monitor trends"],
          ["Difficulty", "Beginner"],
          ["Components", "ESP32-WROOM, DHT11 or DHT22 breakout (3.3V-compatible with pull-up resistor)"],
          ["Verification Status", "**Hardware Verified** (`GPIO 4` DHT telemetry & dashboard charts verified on ESP32)"],
        ],
      },
      { type: "heading", level: 2, text: "Wiring & Hardware Builder", id: "wiring" },
      {
        type: "code",
        language: "text",
        code: `DHT VCC  ──> ESP32 3V3  (never power directly at 5V into 3.3V GPIO!)
DHT DATA ──> ESP32 GPIO 4 (with 10kΩ pull-up to 3V3 if bare sensor)
DHT GND  ──> ESP32 GND`,
      },
      {
        type: "paragraph",
        text: "Select **DHT Environmental Node + Status LED** in **Hardware Builder** (`temperature` on `GPIO 4`, auto-adds `humidity` and `rssi_dbm`), compile in Code Studio, flash via USB, and provision NVS credentials.",
      },
    ],
  },
  {
    category: "tutorials",
    slug: "low-voltage-relay-automation",
    title: "4. Low-voltage relay automation",
    description: "Drive a 2-channel 5V relay module (GPIO 26, 27) + LED (GPIO 25) safely on a low-voltage bench.",
    status: "pending-hardware",
    keywords: ["relay", "2-relay", "home automation", "gpio 26", "gpio 27", "gpio 25"],
    blocks: [
      {
        type: "callout",
        variant: "security",
        title: "Strict Low-Voltage Bench Safety Notice",
        body: "Always verify relay logic and switching with **3.3V/5V DC indicator LEDs or isolated low-voltage bench loads only**. Never wire unverified mains AC voltages to breadboards or prototype relays. Status: **Pending Physical Verification**.",
      },
      {
        type: "table",
        headers: ["Output", "Channel Key", "GPIO", "Polarity & Startup"],
        rows: [
          ["Relay 1", "`relay_1`", "`GPIO 26`", "Configurable `Active Low` / `Active High`, pre-latched Boot `OFF`"],
          ["Relay 2", "`relay_2`", "`GPIO 27`", "Configurable `Active Low` / `Active High`, pre-latched Boot `OFF`"],
          ["Status LED", "`led`", "`GPIO 25`", "`Active High`, Boot `OFF`"],
        ],
      },
      {
        type: "paragraph",
        text: "Select the **`2-Relay + Bench LED`** preset in **Hardware Builder** (or `4-Relay Room Automation` once 4 channels are wired), save to auto-create the pre-latched firmware & dashboard switches, cloud-compile, flash over Web Serial, and verify each channel ACK independently.",
      },
    ],
  },
  {
    category: "tutorials",
    slug: "soil-moisture-monitoring",
    title: "5. Soil moisture monitoring",
    description: "Read a capacitive soil moisture sensor on input-only ADC1 GPIO 34 and alert when soil dries out.",
    status: "preview",
    keywords: ["soil moisture", "adc", "gpio 34", "analog"],
    blocks: [
      {
        type: "table",
        headers: ["Field", "Value"],
        rows: [
          ["Objective", "Read 12-bit analog moisture readings (`0–4095`) on `GPIO 34` and configure dry-soil alerts"],
          ["Difficulty", "Beginner"],
          ["Components", "ESP32-WROOM, Capacitive Soil Moisture Sensor v1.2 (3.3V operating)"],
          ["Verification Status", "**Development Preview** (ADC Hardware Builder mapping validated in unit tests; physical calibration pending)"],
        ],
      },
      { type: "heading", level: 2, text: "Wiring Diagram", id: "wiring" },
      {
        type: "code",
        language: "text",
        code: `Capacitive Soil VCC ──> ESP32 3V3
Capacitive Soil GND ──> ESP32 GND
Capacitive Soil AOUT ─> ESP32 GPIO 34 (Input-Only ADC1_CH6 — unaffected by Wi-Fi!)`,
      },
      {
        type: "paragraph",
        text: "Why `GPIO 34`? ESP32 ADC2 pins fail while Wi-Fi is active; **`ADC1` (`GPIO 32, 33, 34, 35, 36, 39`)** works cleanly alongside MQTTS TLS. Add an **Analog ADC Sensor** (`moisture_raw`, `GPIO 34`) in Hardware Builder, pair with a Line Chart and an Automation threshold rule (`moisture_raw > dry_threshold`), and calibrate wet vs. air readings locally.",
      },
    ],
  },
  {
    category: "tutorials",
    slug: "virtual-simulator-quickstart",
    title: "6. Virtual Simulator quickstart",
    description: "Test live telemetry ingestion, charts, automations, and acknowledged switches with zero hardware.",
    status: "production",
    keywords: ["simulator", "virtual", "no hardware"],
    blocks: [
      {
        type: "table",
        headers: ["Field", "Value"],
        rows: [
          ["Objective", "Simulate an end-to-end MQTTS node cleanly before hardware arrives"],
          ["Difficulty", "Beginner"],
          ["Components", "Browser only (or Node CLI `tools/device-simulator/flux-simulator.mjs`)"],
          ["Verification Status", "**Production Available & Automated Verified**"],
        ],
      },
      {
        type: "steps",
        steps: [
          { title: "Register Simulated Device", detail: "Create a `virtual_simulator` device in **Project -> Devices** and verify broker credentials." },
          { title: "Deploy Template or Add Channels", detail: "Add `temperature` (`float`), `rssi_dbm` (`integer`), and `led` (`boolean` `command`)." },
          { title: "Stream Bursts & Send ACKs", detail: "Open **Developer Console -> Virtual Simulator**, emit telemetry batches, trigger a Dashboard Switch command, and confirm the ACK round-trip cleanly." },
        ],
      },
    ],
  },
];
