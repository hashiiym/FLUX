import type {
  DatastreamDataType,
  DatastreamDirection,
  HardwareComponentType,
  HardwareFailsafeMode,
  HardwareInitialState,
  SketchFileEntry,
  WidgetType,
} from "@/types/database";

export interface GpioPinSpec {
  pin: number;
  label: string;
  inputOnly: boolean;
  reservedReason: string | null;
  cautionNote: string | null;
  supportsAdc: boolean;
  supportsPwm: boolean;
}

export const ESP32_FLASH_RESERVED_PINS = new Set([6, 7, 8, 9, 10, 11]);
export const ESP32_UART0_RESERVED_PINS = new Set([1, 3]);
export const ESP32_INPUT_ONLY_PINS = new Set([34, 35, 36, 39]);

export const ESP32_WROOM_GPIO_CATALOG: GpioPinSpec[] = [
  { pin: 2, label: "GPIO 2 (Onboard LED)", inputOnly: false, reservedReason: null, cautionNote: "Boot strap pin; keep floating or pulled down at reset.", supportsAdc: false, supportsPwm: true },
  { pin: 4, label: "GPIO 4", inputOnly: false, reservedReason: null, cautionNote: null, supportsAdc: false, supportsPwm: true },
  { pin: 5, label: "GPIO 5", inputOnly: false, reservedReason: null, cautionNote: "Outputs PWM signal at boot.", supportsAdc: false, supportsPwm: true },
  { pin: 12, label: "GPIO 12", inputOnly: false, reservedReason: null, cautionNote: "Boot fail if pulled HIGH on reset; avoid heavy pull-ups.", supportsAdc: false, supportsPwm: true },
  { pin: 13, label: "GPIO 13", inputOnly: false, reservedReason: null, cautionNote: null, supportsAdc: false, supportsPwm: true },
  { pin: 14, label: "GPIO 14", inputOnly: false, reservedReason: null, cautionNote: "Outputs PWM signal at boot.", supportsAdc: false, supportsPwm: true },
  { pin: 15, label: "GPIO 15", inputOnly: false, reservedReason: null, cautionNote: "Outputs PWM signal at boot.", supportsAdc: false, supportsPwm: true },
  { pin: 16, label: "GPIO 16", inputOnly: false, reservedReason: null, cautionNote: null, supportsAdc: false, supportsPwm: true },
  { pin: 17, label: "GPIO 17", inputOnly: false, reservedReason: null, cautionNote: null, supportsAdc: false, supportsPwm: true },
  { pin: 18, label: "GPIO 18", inputOnly: false, reservedReason: null, cautionNote: null, supportsAdc: false, supportsPwm: true },
  { pin: 19, label: "GPIO 19", inputOnly: false, reservedReason: null, cautionNote: null, supportsAdc: false, supportsPwm: true },
  { pin: 21, label: "GPIO 21 (I2C SDA)", inputOnly: false, reservedReason: null, cautionNote: null, supportsAdc: false, supportsPwm: true },
  { pin: 22, label: "GPIO 22 (I2C SCL)", inputOnly: false, reservedReason: null, cautionNote: null, supportsAdc: false, supportsPwm: true },
  { pin: 23, label: "GPIO 23", inputOnly: false, reservedReason: null, cautionNote: null, supportsAdc: false, supportsPwm: true },
  { pin: 25, label: "GPIO 25", inputOnly: false, reservedReason: null, cautionNote: null, supportsAdc: false, supportsPwm: true },
  { pin: 26, label: "GPIO 26", inputOnly: false, reservedReason: null, cautionNote: null, supportsAdc: false, supportsPwm: true },
  { pin: 27, label: "GPIO 27", inputOnly: false, reservedReason: null, cautionNote: null, supportsAdc: false, supportsPwm: true },
  { pin: 32, label: "GPIO 32 (ADC1)", inputOnly: false, reservedReason: null, cautionNote: null, supportsAdc: true, supportsPwm: true },
  { pin: 33, label: "GPIO 33 (ADC1)", inputOnly: false, reservedReason: null, cautionNote: null, supportsAdc: true, supportsPwm: true },
  { pin: 34, label: "GPIO 34 (Input only)", inputOnly: true, reservedReason: null, cautionNote: "Input-only; no internal pull-up.", supportsAdc: true, supportsPwm: false },
  { pin: 35, label: "GPIO 35 (Input only)", inputOnly: true, reservedReason: null, cautionNote: "Input-only; no internal pull-up.", supportsAdc: true, supportsPwm: false },
  { pin: 36, label: "GPIO 36 / VP (Input only)", inputOnly: true, reservedReason: null, cautionNote: "Input-only; no internal pull-up.", supportsAdc: true, supportsPwm: false },
  { pin: 39, label: "GPIO 39 / VN (Input only)", inputOnly: true, reservedReason: null, cautionNote: "Input-only; no internal pull-up.", supportsAdc: true, supportsPwm: false },
];

export interface HardwareComponentDescriptor {
  type: HardwareComponentType;
  label: string;
  description: string;
  pinCount: 1 | 2 | 3;
  pinLabels: string[];
  isOutput: boolean;
  defaultDirection: DatastreamDirection;
  defaultDataType: DatastreamDataType;
  defaultWidgetType: WidgetType;
  defaultIcon: string;
}

export const HARDWARE_COMPONENT_CATALOG: Record<HardwareComponentType, HardwareComponentDescriptor> = {
  relay: {
    type: "relay",
    label: "Low-Voltage Relay / Load",
    description: "Digital relay module (5V bench demo / optocoupler LED test load).",
    pinCount: 1,
    pinLabels: ["Signal Pin"],
    isOutput: true,
    defaultDirection: "command",
    defaultDataType: "boolean",
    defaultWidgetType: "switch",
    defaultIcon: "lightbulb",
  },
  led: {
    type: "led",
    label: "Digital LED Output",
    description: "Standard status LED connected through a 220R–330R current-limiting resistor.",
    pinCount: 1,
    pinLabels: ["Anode Pin"],
    isOutput: true,
    defaultDirection: "command",
    defaultDataType: "boolean",
    defaultWidgetType: "switch",
    defaultIcon: "power",
  },
  pwm_dimmer: {
    type: "pwm_dimmer",
    label: "PWM Dimmer / Fan Speed",
    description: "Variable PWM output (0–100%) for low-voltage LEDs or PWM fan control.",
    pinCount: 1,
    pinLabels: ["PWM Pin"],
    isOutput: true,
    defaultDirection: "command",
    defaultDataType: "integer",
    defaultWidgetType: "slider",
    defaultIcon: "fan",
  },
  rgb_led: {
    type: "rgb_led",
    label: "RGB LED (3-Channel PWM)",
    description: "Common-cathode or common-anode RGB LED with 220R resistors on R, G, and B.",
    pinCount: 3,
    pinLabels: ["Red Pin", "Green Pin", "Blue Pin"],
    isOutput: true,
    defaultDirection: "command",
    defaultDataType: "string",
    defaultWidgetType: "rgb_control",
    defaultIcon: "palette",
  },
  dht11: {
    type: "dht11",
    label: "DHT11 Temp & Humidity",
    description: "3.3V digital temperature (°C) and relative humidity (%) sensor.",
    pinCount: 1,
    pinLabels: ["Data Pin"],
    isOutput: false,
    defaultDirection: "telemetry",
    defaultDataType: "float",
    defaultWidgetType: "gauge",
    defaultIcon: "thermometer",
  },
  dht22: {
    type: "dht22",
    label: "DHT22 Precision Temp & Humidity",
    description: "Higher-accuracy 3.3V digital temperature & humidity sensor.",
    pinCount: 1,
    pinLabels: ["Data Pin"],
    isOutput: false,
    defaultDirection: "telemetry",
    defaultDataType: "float",
    defaultWidgetType: "gauge",
    defaultIcon: "thermometer",
  },
  ultrasonic: {
    type: "ultrasonic",
    label: "Ultrasonic Distance (HC-SR04)",
    description: "TRIG output + ECHO input via 3.3V voltage divider (reports cm).",
    pinCount: 2,
    pinLabels: ["TRIG (Output)", "ECHO (Input)"],
    isOutput: false,
    defaultDirection: "telemetry",
    defaultDataType: "float",
    defaultWidgetType: "progress_bar",
    defaultIcon: "gauge",
  },
  button_input: {
    type: "button_input",
    label: "Digital Switch / Door Sensor",
    description: "Digital input reading logic HIGH/LOW telemetry state.",
    pinCount: 1,
    pinLabels: ["Input Pin"],
    isOutput: false,
    defaultDirection: "telemetry",
    defaultDataType: "boolean",
    defaultWidgetType: "led_indicator",
    defaultIcon: "zap",
  },
  analog_sensor: {
    type: "analog_sensor",
    label: "Analog ADC Sensor",
    description: "12-bit ADC1 sensor input (0–4095) such as LDR, soil, or potentiometer.",
    pinCount: 1,
    pinLabels: ["ADC Pin"],
    isOutput: false,
    defaultDirection: "telemetry",
    defaultDataType: "integer",
    defaultWidgetType: "value",
    defaultIcon: "activity",
  },
};

export interface HardwareMappingInput {
  id?: string;
  componentType: HardwareComponentType;
  displayName: string;
  channelKey: string;
  gpioPin: number | null;
  pins: number[];
  direction: DatastreamDirection;
  dataType: DatastreamDataType;
  activeLow: boolean;
  initialState: HardwareInitialState;
  failsafeMode: HardwareFailsafeMode;
}

export interface HardwarePreset {
  id: string;
  name: string;
  description: string;
  safetyNote: string;
  mappings: HardwareMappingInput[];
}

export const HARDWARE_BUILDER_PRESETS: HardwarePreset[] = [
  {
    id: "two-relay-led-bench",
    name: "2-Relay + Bench LED (Low-Voltage)",
    description:
      "Two independent relay outputs (GPIO 26, GPIO 27) plus an ordinary status LED (GPIO 25) with safe startup state and ACKs.",
    safetyNote:
      "Bench demonstration only: test with a 5V 2-channel relay module and ordinary LED (with 220R–330R resistor). Do not wire unverified mains AC voltages.",
    mappings: [
      {
        componentType: "relay",
        displayName: "Relay 1",
        channelKey: "relay_1",
        gpioPin: 26,
        pins: [26],
        direction: "command",
        dataType: "boolean",
        activeLow: true,
        initialState: "off",
        failsafeMode: "safe_off",
      },
      {
        componentType: "relay",
        displayName: "Relay 2",
        channelKey: "relay_2",
        gpioPin: 27,
        pins: [27],
        direction: "command",
        dataType: "boolean",
        activeLow: true,
        initialState: "off",
        failsafeMode: "safe_off",
      },
      {
        componentType: "led",
        displayName: "LED",
        channelKey: "led",
        gpioPin: 25,
        pins: [25],
        direction: "command",
        dataType: "boolean",
        activeLow: false,
        initialState: "off",
        failsafeMode: "safe_off",
      },
    ],
  },
  {
    id: "four-relay-home",
    name: "4-Relay Room Automation (Low-Voltage)",
    description:
      "Four independent relay outputs on one ESP32 with dedicated switch bindings and active-low optocoupler support.",
    safetyNote:
      "Bench demonstration only: test with 3.3V/5V LEDs or isolated low-voltage relay coils. Do not wire unverified mains AC voltages.",
    mappings: [
      {
        componentType: "relay",
        displayName: "Bedroom Light",
        channelKey: "relay_1",
        gpioPin: 26,
        pins: [26],
        direction: "command",
        dataType: "boolean",
        activeLow: true,
        initialState: "off",
        failsafeMode: "safe_off",
      },
      {
        componentType: "relay",
        displayName: "Fan",
        channelKey: "relay_2",
        gpioPin: 27,
        pins: [27],
        direction: "command",
        dataType: "boolean",
        activeLow: true,
        initialState: "off",
        failsafeMode: "safe_off",
      },
      {
        componentType: "relay",
        displayName: "Hall Light",
        channelKey: "relay_3",
        gpioPin: 25,
        pins: [25],
        direction: "command",
        dataType: "boolean",
        activeLow: true,
        initialState: "off",
        failsafeMode: "safe_off",
      },
      {
        componentType: "relay",
        displayName: "Bench Lamp",
        channelKey: "relay_4",
        gpioPin: 33,
        pins: [33],
        direction: "command",
        dataType: "boolean",
        activeLow: true,
        initialState: "off",
        failsafeMode: "safe_off",
      },
    ],
  },
  {
    id: "dht-env-node",
    name: "DHT Environmental Node + Status LED",
    description:
      "Reads temperature and humidity from GPIO 4 and controls the onboard GPIO 2 status LED.",
    safetyNote: "Power DHT11/DHT22 from the ESP32 3.3V rail.",
    mappings: [
      {
        componentType: "dht11",
        displayName: "Temperature",
        channelKey: "temperature",
        gpioPin: 4,
        pins: [4],
        direction: "telemetry",
        dataType: "float",
        activeLow: false,
        initialState: "off",
        failsafeMode: "hold_last",
      },
      {
        componentType: "led",
        displayName: "Status LED",
        channelKey: "led",
        gpioPin: 2,
        pins: [2],
        direction: "command",
        dataType: "boolean",
        activeLow: false,
        initialState: "off",
        failsafeMode: "safe_off",
      },
    ],
  },
  {
    id: "rgb-pwm-lamp",
    name: "RGB PWM Lighting Controller",
    description: "Three-channel hardware PWM color lighting on GPIO 25, 26, and 27.",
    safetyNote: "Connect 220R current-limiting resistors in series with R, G, and B channels.",
    mappings: [
      {
        componentType: "rgb_led",
        displayName: "RGB Lamp",
        channelKey: "rgb",
        gpioPin: 25,
        pins: [25, 26, 27],
        direction: "command",
        dataType: "string",
        activeLow: false,
        initialState: "off",
        failsafeMode: "safe_off",
      },
    ],
  },
];

export function getEffectivePins(m: Pick<HardwareMappingInput, "gpioPin" | "pins">): number[] {
  if (Array.isArray(m.pins) && m.pins.length > 0) return m.pins;
  return typeof m.gpioPin === "number" ? [m.gpioPin] : [];
}

export function validateHardwareMappings(
  mappings: HardwareMappingInput[]
): { ok: true } | { ok: false; message: string } {
  if (mappings.length === 0) {
    return { ok: false, message: "Add at least one hardware component before syncing." };
  }
  if (mappings.length > 16) {
    return { ok: false, message: "Maximum 16 hardware mappings are allowed per ESP32." };
  }

  const seenKeys = new Set<string>();
  const usedPins = new Map<number, string>();
  const validPinNums = new Set(ESP32_WROOM_GPIO_CATALOG.map((p) => p.pin));

  for (const m of mappings) {
    if (!/^[a-z][a-z0-9_]{0,39}$/.test(m.channelKey.trim())) {
      return {
        ok: false,
        message: `Invalid channel key '${m.channelKey}'. Start with a-z and use lowercase letters, digits, or '_'.`,
      };
    }
    if (seenKeys.has(m.channelKey)) {
      return { ok: false, message: `Duplicate channel key '${m.channelKey}' on the same device.` };
    }
    seenKeys.add(m.channelKey);

    const spec = HARDWARE_COMPONENT_CATALOG[m.componentType];
    const pins = getEffectivePins(m);
    if (pins.length !== spec.pinCount) {
      return {
        ok: false,
        message: `${m.displayName} (${spec.label}) requires ${spec.pinCount} GPIO pin(s).`,
      };
    }

    for (let idx = 0; idx < pins.length; idx++) {
      const pin = pins[idx]!;
      if (ESP32_FLASH_RESERVED_PINS.has(pin)) {
        return {
          ok: false,
          message: `GPIO ${pin} is reserved for internal SPI flash on ESP32-WROOM and cannot be used.`,
        };
      }
      if (ESP32_UART0_RESERVED_PINS.has(pin)) {
        return {
          ok: false,
          message: `GPIO ${pin} is reserved for USB Serial flashing and console logs.`,
        };
      }
      if (!validPinNums.has(pin)) {
        return {
          ok: false,
          message: `GPIO ${pin} is not a supported ESP32-WROOM user pin.`,
        };
      }
      const needsOutput = spec.isOutput || (m.componentType === "ultrasonic" && idx === 0);
      if (needsOutput && ESP32_INPUT_ONLY_PINS.has(pin)) {
        return {
          ok: false,
          message: `GPIO ${pin} is input-only on ESP32-WROOM and cannot drive '${m.displayName}'.`,
        };
      }
      const existingOwner = usedPins.get(pin);
      if (existingOwner) {
        return {
          ok: false,
          message: `GPIO ${pin} is already assigned to '${existingOwner}'. Choose an unused pin for '${m.displayName}'.`,
        };
      }
      usedPins.set(pin, m.displayName);
    }
  }

  return { ok: true };
}

export function deriveDatastreamsFromMappings(mappings: HardwareMappingInput[]): Array<{
  channelKey: string;
  name: string;
  dataType: DatastreamDataType;
  direction: DatastreamDirection;
  unit: string;
  minValue: number | null;
  maxValue: number | null;
  defaultValue: boolean | number | string | null;
}> {
  const streams: Array<{
    channelKey: string;
    name: string;
    dataType: DatastreamDataType;
    direction: DatastreamDirection;
    unit: string;
    minValue: number | null;
    maxValue: number | null;
    defaultValue: boolean | number | string | null;
  }> = [];

  for (const m of mappings) {
    if (m.componentType === "dht11" || m.componentType === "dht22") {
      streams.push({
        channelKey: m.channelKey,
        name: m.displayName,
        dataType: "float",
        direction: "telemetry",
        unit: "°C",
        minValue: -20,
        maxValue: 80,
        defaultValue: null,
      });
      if (!mappings.some((other) => other.channelKey === "humidity")) {
        streams.push({
          channelKey: "humidity",
          name: "Humidity",
          dataType: "float",
          direction: "telemetry",
          unit: "%",
          minValue: 0,
          maxValue: 100,
          defaultValue: null,
        });
      }
    } else if (m.componentType === "pwm_dimmer") {
      streams.push({
        channelKey: m.channelKey,
        name: m.displayName,
        dataType: "integer",
        direction: "command",
        unit: "%",
        minValue: 0,
        maxValue: 100,
        defaultValue: 0,
      });
    } else if (m.componentType === "ultrasonic") {
      streams.push({
        channelKey: m.channelKey,
        name: m.displayName,
        dataType: "float",
        direction: "telemetry",
        unit: "cm",
        minValue: 2,
        maxValue: 400,
        defaultValue: null,
      });
    } else if (m.componentType === "analog_sensor") {
      streams.push({
        channelKey: m.channelKey,
        name: m.displayName,
        dataType: "integer",
        direction: "telemetry",
        unit: "",
        minValue: 0,
        maxValue: 4095,
        defaultValue: null,
      });
    } else {
      streams.push({
        channelKey: m.channelKey,
        name: m.displayName,
        dataType: m.dataType,
        direction: m.direction,
        unit: "",
        minValue: null,
        maxValue: null,
        defaultValue:
          m.dataType === "boolean"
            ? m.initialState === "on"
            : m.dataType === "string"
              ? "#000000"
              : null,
      });
    }
  }

  if (!mappings.some((m) => m.channelKey === "rssi_dbm")) {
    streams.push({
      channelKey: "rssi_dbm",
      name: "Wi-Fi RSSI",
      dataType: "integer",
      direction: "telemetry",
      unit: "dBm",
      minValue: -120,
      maxValue: 0,
      defaultValue: null,
    });
  }

  return streams.slice(0, 16);
}

export function generateHardwareSketchFiles(params: {
  deviceName: string;
  brokerHost: string;
  brokerPort: number;
  deviceId?: string;
  mqttUsername?: string;
  mappings: HardwareMappingInput[];
  provisioningMode?: "usb_nvs" | "secrets_header";
}): SketchFileEntry[] {
  const mode = params.provisioningMode ?? "usb_nvs";
  const hasDht = params.mappings.some(
    (m) => m.componentType === "dht11" || m.componentType === "dht22"
  );
  const dhtMapping = params.mappings.find(
    (m) => m.componentType === "dht11" || m.componentType === "dht22"
  );
  const rgbMapping = params.mappings.find((m) => m.componentType === "rgb_led");
  const relaysOrLeds = params.mappings.filter(
    (m) => m.componentType === "relay" || m.componentType === "led"
  );
  const pwms = params.mappings.filter((m) => m.componentType === "pwm_dimmer");
  const ultrasonics = params.mappings.filter((m) => m.componentType === "ultrasonic");
  const digitalInputs = params.mappings.filter((m) => m.componentType === "button_input");
  const analogInputs = params.mappings.filter((m) => m.componentType === "analog_sensor");

  const includes = ["#include <FluxClient.h>"];
  if (mode === "usb_nvs") includes.push("#include <Preferences.h>");
  if (hasDht) includes.push("#include <DHT.h>");
  if (mode === "secrets_header") includes.push('#include "secrets.h"');

  const lines: string[] = [
    `/*`,
    ` * FLUX Hardware Builder Firmware`,
    ` * Device: ${params.deviceName}`,
    ` * Provisioning: ${mode === "usb_nvs" ? "Local USB NVS (credential-free cloud build)" : "Local secrets.h (Arduino IDE)"}`,
    ` */`,
    ...includes,
    "",
    "FluxClient flux;",
  ];

  if (mode === "usb_nvs") {
    lines.push(
      "Preferences prefs;",
      "String nvsSsid, nvsWpass, nvsBhost, nvsDevid, nvsMuser, nvsMpass, nvsCaPem;",
      "uint16_t nvsBport = 8883;",
      "unsigned long nvsPubInt = 30;",
      "bool fluxStarted = false;",
      "bool capturingCa = false;",
      "String caBuffer;",
      "String serialLine;"
    );
  }

  if (dhtMapping) {
    const dhtPin = getEffectivePins(dhtMapping)[0] ?? 4;
    const dhtModel = dhtMapping.componentType === "dht22" ? "DHT22" : "DHT11";
    lines.push("", `DHT dhtSensor(${dhtPin}, ${dhtModel});`);
  }

  if (relaysOrLeds.length > 0) {
    lines.push("", "// Digital output descriptors (relay / LED)");
    lines.push("struct FluxDigitalOut { const char* key; int pin; bool activeLow; bool initialOn; bool state; };");
    lines.push("FluxDigitalOut kDigitalOuts[] = {");
    for (const r of relaysOrLeds) {
      const pin = getEffectivePins(r)[0] ?? 2;
      lines.push(
        `  { "${r.channelKey}", ${pin}, ${r.activeLow ? "true" : "false"}, ${r.initialState === "on" ? "true" : "false"}, ${r.initialState === "on" ? "true" : "false"} },`
      );
    }
    lines.push("};");
    lines.push(
      "const size_t kDigitalOutCount = sizeof(kDigitalOuts) / sizeof(kDigitalOuts[0]);",
      "",
      "void applyDigitalOutput(FluxDigitalOut& out, bool logicalOn) {",
      "  out.state = logicalOn;",
      "  bool levelHigh = out.activeLow ? !logicalOn : logicalOn;",
      "  digitalWrite(out.pin, levelHigh ? HIGH : LOW);",
      "}"
    );
  }

  if (pwms.length > 0) {
    lines.push("", "struct FluxPwmOut { const char* key; int pin; int value; };");
    lines.push("FluxPwmOut kPwmOuts[] = {");
    for (const p of pwms) {
      const pin = getEffectivePins(p)[0] ?? 25;
      lines.push(`  { "${p.channelKey}", ${pin}, 0 },`);
    }
    lines.push("};");
    lines.push("const size_t kPwmOutCount = sizeof(kPwmOuts) / sizeof(kPwmOuts[0]);");
  }

  if (rgbMapping) {
    const rgbPins = getEffectivePins(rgbMapping);
    lines.push(
      "",
      `static const char* kRgbKey = "${rgbMapping.channelKey}";`,
      `static const int kRgbR = ${rgbPins[0] ?? 25};`,
      `static const int kRgbG = ${rgbPins[1] ?? 26};`,
      `static const int kRgbB = ${rgbPins[2] ?? 27};`,
      `static const bool kRgbCommonAnode = ${rgbMapping.activeLow ? "true" : "false"};`,
      'String currentRgbHex = "#000000";',
      "",
      "bool parseHexColor(const char* hex, uint8_t& r, uint8_t& g, uint8_t& b) {",
      "  if (!hex || hex[0] != '#' || strlen(hex) != 7) return false;",
      "  unsigned long packed = strtoul(hex + 1, nullptr, 16);",
      "  r = (packed >> 16) & 0xFF;",
      "  g = (packed >> 8) & 0xFF;",
      "  b = packed & 0xFF;",
      "  return true;",
      "}",
      "",
      "void applyRgbColor(uint8_t r, uint8_t g, uint8_t b) {",
      "  ledcWrite(kRgbR, kRgbCommonAnode ? (255 - r) : r);",
      "  ledcWrite(kRgbG, kRgbCommonAnode ? (255 - g) : g);",
      "  ledcWrite(kRgbB, kRgbCommonAnode ? (255 - b) : b);",
      "}"
    );
  }

  lines.push(
    "",
    "bool onFluxCommand(const char* channel, JsonVariantConst value) {"
  );
  if (relaysOrLeds.length > 0) {
    lines.push(
      "  if (value.is<bool>()) {",
      "    bool target = value.as<bool>();",
      "    for (size_t i = 0; i < kDigitalOutCount; i++) {",
      "      if (strcmp(channel, kDigitalOuts[i].key) == 0) {",
      "        applyDigitalOutput(kDigitalOuts[i], target);",
      "        flux.publishSingle(kDigitalOuts[i].key, target);",
      '        Serial.printf("[FLUX] %s (GPIO %d) -> %s\\n", kDigitalOuts[i].key, kDigitalOuts[i].pin, target ? "ON" : "OFF");',
      "        return true;",
      "      }",
      "    }",
      "  }"
    );
  }
  if (pwms.length > 0) {
    lines.push(
      "  if (value.is<int>() || value.is<long>() || value.is<float>()) {",
      "    int pct = constrain((int)roundf(value.as<float>()), 0, 100);",
      "    for (size_t i = 0; i < kPwmOutCount; i++) {",
      "      if (strcmp(channel, kPwmOuts[i].key) == 0) {",
      "        kPwmOuts[i].value = pct;",
      "        ledcWrite(kPwmOuts[i].pin, map(pct, 0, 100, 0, 255));",
      "        flux.publishSingle(kPwmOuts[i].key, (long)pct);",
      "        return true;",
      "      }",
      "    }",
      "  }"
    );
  }
  if (rgbMapping) {
    lines.push(
      "  if (strcmp(channel, kRgbKey) == 0 && value.is<const char*>()) {",
      "    uint8_t r = 0, g = 0, b = 0;",
      "    const char* rawHex = value.as<const char*>();",
      "    if (parseHexColor(rawHex, r, g, b)) {",
      "      applyRgbColor(r, g, b);",
      "      currentRgbHex = String(rawHex);",
      "      flux.publishSingle(kRgbKey, rawHex);",
      "      return true;",
      "    }",
      "  }"
    );
  }
  lines.push("  return false;", "}");

  if (mode === "usb_nvs") {
    lines.push(
      "",
      "void loadNvsConfig() {",
      '  prefs.begin("flux", true);',
      '  nvsSsid = prefs.getString("ssid", "");',
      '  nvsWpass = prefs.getString("wpass", "");',
      '  nvsBhost = prefs.getString("bhost", "");',
      '  nvsBport = (uint16_t)prefs.getUShort("bport", 8883);',
      '  nvsDevid = prefs.getString("devid", "");',
      '  nvsMuser = prefs.getString("muser", "");',
      '  nvsMpass = prefs.getString("mpass", "");',
      '  nvsCaPem = prefs.getString("capem", "");',
      '  nvsPubInt = prefs.getULong("pubint", 30);',
      "  if (nvsPubInt < 10) nvsPubInt = 10;",
      "  prefs.end();",
      "}",
      "",
      "bool hasCompleteConfig() {",
      '  return nvsSsid.length() > 0 && nvsBhost.length() > 0 && nvsDevid.length() > 0 && nvsMuser.length() > 0 && nvsMpass.length() > 0 && nvsCaPem.indexOf("BEGIN CERTIFICATE") >= 0;',
      "}",
      "",
      "bool startFluxRuntime() {",
      "  if (!hasCompleteConfig()) {",
      '    Serial.println("[FLUX-BOOT] Hardware ready. Connect via FLUX USB Provisioning to write Wi-Fi and MQTT credentials.");',
      "    return false;",
      "  }",
      "  FluxConfig cfg;",
      "  cfg.wifiSsid = nvsSsid.c_str();",
      "  cfg.wifiPassword = nvsWpass.c_str();",
      "  cfg.brokerHost = nvsBhost.c_str();",
      "  cfg.brokerPort = nvsBport;",
      "  cfg.rootCaPem = nvsCaPem.c_str();",
      "  cfg.deviceId = nvsDevid.c_str();",
      "  cfg.mqttUsername = nvsMuser.c_str();",
      "  cfg.mqttPassword = nvsMpass.c_str();",
      "  cfg.publishIntervalSeconds = nvsPubInt;",
      "  flux.onCommand(onFluxCommand);",
      "  fluxStarted = flux.begin(cfg);",
      "  return fluxStarted;",
      "}",
      "",
      "void processSerialCommand(const String& line) {",
      "  if (capturingCa) {",
      '    if (line == "FLUX_SET_CA_END") {',
      "      capturingCa = false;",
      '      prefs.begin("flux", false);',
      '      prefs.putString("capem", caBuffer);',
      "      prefs.end();",
      '      Serial.printf("{\\"event\\":\\"ca_saved\\",\\"bytes\\":%u}\\n", (unsigned)caBuffer.length());',
      '      caBuffer = "";',
      "    } else {",
      '      caBuffer += line + "\\n";',
      "    }",
      "    return;",
      "  }",
      '  if (line == "FLUX_PING") {',
      '    Serial.printf("{\\"event\\":\\"pong\\",\\"board\\":\\"ESP32-WROOM\\",\\"configured\\":%s,\\"connected\\":%s}\\n", hasCompleteConfig() ? "true" : "false", flux.isConnected() ? "true" : "false");',
      "    return;",
      "  }",
      '  if (line == "FLUX_SET_CA_BEGIN") {',
      '    caBuffer = ""; capturingCa = true;',
      '    Serial.println("{\\"event\\":\\"ca_capture_started\\"}");',
      "    return;",
      "  }",
      '  if (line.startsWith("FLUX_SET_CONFIG:")) {',
      "    JsonDocument doc;",
      "    if (deserializeJson(doc, line.substring(16))) {",
      '      Serial.println("{\\"event\\":\\"config_error\\",\\"message\\":\\"Invalid JSON\\"}");',
      "      return;",
      "    }",
      '    prefs.begin("flux", false);',
      '    prefs.putString("ssid", doc["ssid"] | "");',
      '    prefs.putString("wpass", doc["wpass"] | "");',
      '    prefs.putString("bhost", doc["bhost"] | "");',
      '    prefs.putUShort("bport", doc["bport"] | 8883);',
      '    prefs.putString("devid", doc["devid"] | "");',
      '    prefs.putString("muser", doc["muser"] | "");',
      '    prefs.putString("mpass", doc["mpass"] | "");',
      '    prefs.putULong("pubint", max(10UL, (unsigned long)(doc["pubint"] | 30)));',
      "    prefs.end();",
      '    Serial.println("{\\"event\\":\\"config_saved\\",\\"ok\\":true}");',
      "    loadNvsConfig();",
      "    return;",
      "  }",
      '  if (line == "FLUX_CONNECT") {',
      "    loadNvsConfig();",
      '    bool ok = startFluxRuntime();',
      '    Serial.printf("{\\"event\\":\\"runtime_start\\",\\"ok\\":%s}\\n", ok ? "true" : "false");',
      "    return;",
      "  }",
      "}",
      "",
      "void pollSerialCommands() {",
      "  while (Serial.available() > 0) {",
      "    char c = (char)Serial.read();",
      "    if (c == '\\r') continue;",
      "    if (c == '\\n') {",
      "      serialLine.trim();",
      "      if (serialLine.length() > 0) processSerialCommand(serialLine);",
      '      serialLine = "";',
      "    } else if (serialLine.length() < 1536) {",
      "      serialLine += c;",
      "    }",
      "  }",
      "}"
    );
  }

  lines.push("", "void setup() {", "  Serial.begin(115200);", "  delay(200);");

  if (relaysOrLeds.length > 0) {
    lines.push(
      "  for (size_t i = 0; i < kDigitalOutCount; i++) {",
      "    bool safeLevel = kDigitalOuts[i].activeLow ? !kDigitalOuts[i].initialOn : kDigitalOuts[i].initialOn;",
      "    digitalWrite(kDigitalOuts[i].pin, safeLevel ? HIGH : LOW);",
      "    pinMode(kDigitalOuts[i].pin, OUTPUT);",
      "    applyDigitalOutput(kDigitalOuts[i], kDigitalOuts[i].initialOn);",
      "  }"
    );
  }
  if (pwms.length > 0) {
    lines.push(
      "  for (size_t i = 0; i < kPwmOutCount; i++) {",
      "    ledcAttach(kPwmOuts[i].pin, 5000, 8);",
      "    ledcWrite(kPwmOuts[i].pin, 0);",
      "  }"
    );
  }
  if (rgbMapping) {
    lines.push(
      "  ledcAttach(kRgbR, 5000, 8);",
      "  ledcAttach(kRgbG, 5000, 8);",
      "  ledcAttach(kRgbB, 5000, 8);",
      "  applyRgbColor(0, 0, 0);"
    );
  }
  if (dhtMapping) lines.push("  dhtSensor.begin();");
  for (const u of ultrasonics) {
    const up = getEffectivePins(u);
    lines.push(`  pinMode(${up[0] ?? 5}, OUTPUT);`, `  pinMode(${up[1] ?? 18}, INPUT);`);
  }
  for (const b of digitalInputs) {
    lines.push(`  pinMode(${getEffectivePins(b)[0] ?? 19}, INPUT);`);
  }
  if (mode === "usb_nvs") {
    lines.push("  loadNvsConfig();", "  startFluxRuntime();");
  } else {
    lines.push(
      "  FluxConfig cfg;",
      "  cfg.wifiSsid = WIFI_SSID;",
      "  cfg.wifiPassword = WIFI_PASSWORD;",
      "  cfg.brokerHost = FLUX_MQTT_HOST;",
      "  cfg.brokerPort = FLUX_MQTT_PORT;",
      "  cfg.rootCaPem = FLUX_ROOT_CA_PEM;",
      "  cfg.deviceId = FLUX_DEVICE_ID;",
      "  cfg.mqttUsername = FLUX_MQTT_USERNAME;",
      "  cfg.mqttPassword = FLUX_MQTT_PASSWORD;",
      "  cfg.publishIntervalSeconds = 15;",
      "  flux.onCommand(onFluxCommand);",
      "  flux.begin(cfg);"
    );
  }
  lines.push("}", "", "void loop() {");
  if (mode === "usb_nvs") {
    lines.push("  pollSerialCommands();", "  if (!fluxStarted) { delay(20); return; }");
  }
  lines.push("  flux.loop();", "  if (flux.isConnected() && flux.shouldPublishNow()) {", "    JsonDocument doc;", "    JsonObject values = doc.to<JsonObject>();");

  if (dhtMapping) {
    lines.push(
      "    float t = dhtSensor.readTemperature();",
      "    float h = dhtSensor.readHumidity();",
      `    if (!isnan(t)) values["${dhtMapping.channelKey}"] = roundf(t * 10.0f) / 10.0f;`,
      '    if (!isnan(h)) values["humidity"] = roundf(h * 10.0f) / 10.0f;'
    );
  }
  for (const u of ultrasonics) {
    const up = getEffectivePins(u);
    const trig = up[0] ?? 5;
    const echo = up[1] ?? 18;
    lines.push(
      `    digitalWrite(${trig}, LOW); delayMicroseconds(2);`,
      `    digitalWrite(${trig}, HIGH); delayMicroseconds(10);`,
      `    digitalWrite(${trig}, LOW);`,
      `    long dur = pulseIn(${echo}, HIGH, 26000);`,
      `    if (dur > 0) values["${u.channelKey}"] = roundf((dur * 0.0343f / 2.0f) * 10.0f) / 10.0f;`
    );
  }
  for (const b of digitalInputs) {
    lines.push(`    values["${b.channelKey}"] = (digitalRead(${getEffectivePins(b)[0] ?? 19}) == HIGH);`);
  }
  for (const a of analogInputs) {
    lines.push(`    values["${a.channelKey}"] = analogRead(${getEffectivePins(a)[0] ?? 34});`);
  }
  if (relaysOrLeds.length > 0) {
    lines.push(
      "    for (size_t i = 0; i < kDigitalOutCount; i++) {",
      "      values[kDigitalOuts[i].key] = kDigitalOuts[i].state;",
      "    }"
    );
  }
  lines.push('    values["rssi_dbm"] = (long)WiFi.RSSI();', "    flux.publishBatch(values);", "  }", "}");

  const result: SketchFileEntry[] = [{ name: "flux_hardware_node.ino", content: lines.join("\n") }];
  if (mode === "secrets_header") {
    result.push({
      name: "secrets.h",
      content: `#pragma once
#define WIFI_SSID "YOUR_24GHZ_WIFI_SSID"
#define WIFI_PASSWORD "YOUR_WIFI_PASSWORD"
#define FLUX_MQTT_HOST "${params.brokerHost}"
#define FLUX_MQTT_PORT ${params.brokerPort}
#define FLUX_DEVICE_ID "${params.deviceId || "00000000-0000-0000-0000-000000000000"}"
#define FLUX_MQTT_USERNAME "${params.mqttUsername || "flux_dev_xxxxxxxxxx"}"
#define FLUX_MQTT_PASSWORD "PASTE_ONE_TIME_MQTT_PASSWORD"

static const char FLUX_ROOT_CA_PEM[] PROGMEM = R"EOF(
-----BEGIN CERTIFICATE-----
PASTE_EMQX_SERVERLESS_ROOT_CA_CERTIFICATE_HERE
-----END CERTIFICATE-----
)EOF";
`,
    });
  }
  return result;
}
