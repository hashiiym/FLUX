import type { DocsArticle } from "../types";

export const HARDWARE_BUILDER_ARTICLES: DocsArticle[] = [
  {
    category: "hardware-builder",
    slug: "introduction",
    title: "Introduction to Hardware Builder",
    description: "Configure ESP32 GPIOs, datastreams, dashboards, and firmware in one synchronized step.",
    status: "preview",
    keywords: ["hardware builder", "gpio", "relay", "led", "dht"],
    blocks: [
      {
        type: "paragraph",
        text: "Located at `/app/projects/[id]/hardware`, **Hardware Builder** eliminates manual mismatch between firmware constants, datastream channel keys, and dashboard widgets. Pick a starter preset or assemble components visually and click **Save Hardware & Generate Firmware**.",
      },
    ],
  },
  {
    category: "hardware-builder",
    slug: "selecting-sensors-and-actuators",
    title: "Selecting sensors and actuators",
    description: "Supported component types, pin counts, and starter presets in Hardware Builder.",
    status: "preview",
    keywords: ["relay", "led", "pwm", "rgb", "dht11", "dht22", "ultrasonic", "adc"],
    blocks: [
      {
        type: "table",
        headers: ["Component", "Pins", "Default Channel", "Widget Created"],
        rows: [
          ["Low-Voltage Relay / Load (`relay`)", "1 Output", "`relay_1`, `relay_2`, ...", "Switch (`boolean` command)"],
          ["Digital LED Output (`led`)", "1 Output", "`led` / `led_n`", "Switch (`boolean` command)"],
          ["PWM Dimmer (`pwm_dimmer`)", "1 PWM", "`dimmer`", "Slider (`0–100%` integer)"],
          ["RGB LED (`rgb_led`)", "3 PWM (R, G, B)", "`rgb`", "RGB Color Control (`#RRGGBB`)"],
          ["DHT11 / DHT22", "1 Digital Data", "`temperature` + `humidity`", "Gauge"],
          ["Ultrasonic HC-SR04", "2 (`TRIG` Out, `ECHO` In)", "`distance_cm`", "Progress Bar"],
          ["Button / Door Switch", "1 Input", "`button_state`", "LED Indicator"],
          ["Analog ADC Sensor", "1 ADC1 Input", "`analog_in`", "Value Card (`0–4095`)"],
        ],
      },
    ],
  },
  {
    category: "hardware-builder",
    slug: "gpio-pin-assignment",
    title: "GPIO pin assignment",
    description: "Safe general-purpose ESP32-WROOM pins and boot strap behavior.",
    status: "preview",
    keywords: ["gpio", "pinout", "esp32-wroom"],
    blocks: [
      {
        type: "paragraph",
        text: "Safe general-purpose output and I/O pins on ESP32-WROOM include **GPIO 4, 13, 14, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, and 33**. Boot-strap pins (**GPIO 2, 5, 12, 15**) are usable with care—avoid strong external pull-ups on GPIO 12 or pulling GPIO 2 HIGH during serial flashing.",
      },
    ],
  },
  {
    category: "hardware-builder",
    slug: "reserved-and-input-only-pins",
    title: "Reserved and input-only pins",
    description: "Why SPI flash pins (6–11), UART0 (1, 3), and input-only pins (34–39) are guarded.",
    status: "preview",
    keywords: ["gpio 6", "gpio 34", "flash", "uart0", "input-only"],
    blocks: [
      {
        type: "list",
        items: [
          "**Blocked Flash Pins (GPIO 6–11):** Wired directly to ESP32 internal SPI flash memory; configuring them crashes the firmware.",
          "**Blocked USB Serial Pins (GPIO 1 TX, GPIO 3 RX):** Reserved for USB bootloader flashing and `Serial` debug logs.",
          "**Input-Only Pins (GPIO 34, 35, 36, 39):** Valid for `analog_sensor`, `button_input`, or HC-SR04 `ECHO`; blocked when assigning relays, LEDs, PWM, RGB channels, or `TRIG` outputs.",
        ],
      },
    ],
  },
  {
    category: "hardware-builder",
    slug: "duplicate-pin-validation",
    title: "Duplicate pin validation",
    description: "How single-pin and multi-pin conflict detection prevents hardware bus collisions.",
    status: "preview",
    keywords: ["duplicate", "conflict", "validation"],
    blocks: [
      {
        type: "paragraph",
        text: "`validateHardwareMappings()` checks every assigned pin across both `gpioPin` and multi-pin `pins[]` arrays (such as RGB 3-pin LEDs or 2-pin ultrasonic sensors). Both the Hardware Builder UI and `/api/v1/projects/[id]/hardware-mappings` reject duplicate GPIO assignments on the same device.",
      },
    ],
  },
  {
    category: "hardware-builder",
    slug: "common-anode-and-common-cathode-rgb-leds",
    title: "Common-anode and common-cathode RGB LEDs",
    description: "Supporting both RGB wiring polarities cleanly without burnt LEDs or inverted colors.",
    status: "preview",
    keywords: ["rgb", "common anode", "common cathode", "pwm", "resistor"],
    blocks: [
      {
        type: "table",
        headers: ["Type", "Common Leg Connection", "PWM Inversion", "Result of `#000000` (OFF)"],
        rows: [
          ["Common-Cathode (Default)", "`GND` (through 220R–330R resistors on R/G/B)", "`activeLow = false` (`0` = OFF, `255` = full bright)", "Duty cycle `0`"],
          ["Common-Anode", "`3V3` (through 220R–330R resistors on R/G/B)", "`activeLow = true` (`255 - channel` inversion)", "Duty cycle `255` (0V across diode)"],
        ],
      },
      {
        type: "callout",
        variant: "warning",
        title: "Always use separate current-limiting resistors",
        body: "Put one **220Ω–330Ω resistor in series with each R, G, and B pin**—never share a single resistor on the common pin, or brightness shifts wildly as multiple colors turn on together.",
      },
    ],
  },
  {
    category: "hardware-builder",
    slug: "hardware-synchronization",
    title: "Hardware synchronization",
    description: "How `device_hardware_mappings` synchronizes with `datastreams` on save.",
    status: "preview",
    keywords: ["sync", "postgres", "datastreams"],
    blocks: [
      {
        type: "paragraph",
        text: "Submitting Hardware Builder validates pin rules, upserts matching `datastreams` (`relay_1`, `led`, `rgb`, `temperature`, `humidity`, `rssi_dbm`) keyed by `channel_key`, and replaces `device_hardware_mappings` atomically for that device.",
      },
    ],
  },
  {
    category: "hardware-builder",
    slug: "automatic-firmware-generation",
    title: "Automatic firmware generation",
    description: "Pre-latched safe boot, USB NVS support, and FluxClient ACKs in generated C++ code.",
    status: "preview",
    keywords: ["codegen", "nvs", "pre-latch", "failsafe"],
    blocks: [
      {
        type: "paragraph",
        text: "`generateHardwareSketchFiles()` emits a credential-free `flux_hardware_node.ino` sketch saved directly to your project's Code Studio sketches. Digital outputs pre-latch `digitalWrite(pin, safeLevel)` **before** calling `pinMode(pin, OUTPUT)` so active-low relay boards do not chatter during ESP32 boot.",
      },
    ],
  },
  {
    category: "hardware-builder",
    slug: "automatic-datastream-and-dashboard-creation",
    title: "Automatic datastream and dashboard creation",
    description: "Generating bound dashboard widgets alongside hardware saves.",
    status: "preview",
    keywords: ["auto dashboard", "widgets", "presets"],
    blocks: [
      {
        type: "paragraph",
        text: "Leaving **Create matching dashboard with bound widgets** checked builds a new dashboard containing a device Connection Status card, one bound control/gauge widget per hardware channel, and a Wi-Fi RSSI Value card.",
      },
    ],
  },
  {
    category: "hardware-builder",
    slug: "recompilation-after-hardware-changes",
    title: "Recompilation after hardware changes",
    description: "Why pin, polarity, or channel edits require compiling and flashing updated firmware.",
    status: "preview",
    keywords: ["recompile", "dirty", "flash"],
    blocks: [
      {
        type: "paragraph",
        text: "GPIO numbers and active-low/high polarity live inside compiled ESP32 machine code. Whenever you add a component, swap pins, or flip polarity in Hardware Builder, re-compile in **Code Studio** and **Flash USB** to update the board. Changing Wi-Fi credentials or renaming a dashboard widget title does **not** require recompiling.",
      },
    ],
  },
];
