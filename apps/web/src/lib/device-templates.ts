import { z } from "zod";
import type { DatastreamDataType, DatastreamDirection, HardwareType, WidgetType } from "@/types/database";
import { WIDGET_TYPES } from "@/lib/phase04-validation";

export interface TemplateDatastreamSpec {
  channelKey: string;
  name: string;
  dataType: DatastreamDataType;
  direction: DatastreamDirection;
  unit: string;
  minValue: number | null;
  maxValue: number | null;
}

export interface TemplateWidgetSpec {
  widget_type: WidgetType;
  title: string;
  channelKey: string | null;
  extraChannelKeys?: string[];
  config?: Record<string, unknown>;
  layout: { w: number; h: number };
}

export interface StarterDeviceTemplate {
  id: string;
  name: string;
  description: string;
  category: string;
  hardwareType: HardwareType;
  datastreams: TemplateDatastreamSpec[];
  widgets: TemplateWidgetSpec[];
  firmwareExampleKey: string;
  firmwareSnippet: string;
}

export const templateDatastreamSchema = z.object({
  channelKey: z
    .string()
    .trim()
    .regex(/^[a-z][a-z0-9_]{0,39}$/, "Channel key must start with a-z and use lowercase/digits/_."),
  name: z.string().trim().min(1).max(60),
  dataType: z.enum(["integer", "float", "boolean", "string"]),
  direction: z.enum(["telemetry", "command", "reported_state"]),
  unit: z.string().trim().max(24).default(""),
  minValue: z.number().finite().nullable().default(null),
  maxValue: z.number().finite().nullable().default(null),
});

export const templateWidgetSchema = z.object({
  widget_type: z.enum(WIDGET_TYPES),
  title: z.string().trim().min(1).max(80),
  channelKey: z.string().trim().max(40).nullable().default(null),
  extraChannelKeys: z.array(z.string().trim().max(40)).max(4).optional(),
  config: z.record(z.unknown()).optional(),
  layout: z.object({
    w: z.number().int().min(1).max(4).default(1),
    h: z.number().int().min(1).max(2).default(1),
  }),
});

export const createDeviceTemplateSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(280).default(""),
  category: z.string().trim().min(1).max(40).default("custom"),
  hardwareType: z.enum(["esp32", "esp32_s3", "esp32_c3", "virtual_simulator"]).default("esp32"),
  datastreamsSpec: z.array(templateDatastreamSchema).min(1).max(16),
  widgetsSpec: z.array(templateWidgetSchema).max(20).default([]),
  firmwareExample: z.string().max(12000).nullable().optional(),
});

export const instantiateTemplateSchema = z.object({
  templateId: z.string().min(1).max(80),
  source: z.enum(["builtin", "custom"]).default("builtin"),
  deviceId: z.string().uuid().optional(),
  newDeviceName: z.string().trim().min(2).max(80).optional(),
  hardwareType: z.enum(["esp32", "esp32_s3", "esp32_c3", "virtual_simulator"]).optional(),
  dashboardName: z.string().trim().min(2).max(80).optional(),
  createDashboard: z.boolean().default(true),
});

export const STARTER_DEVICE_TEMPLATES: StarterDeviceTemplate[] = [
  {
    id: "dht-env",
    name: "DHT Environmental Monitor",
    description:
      "Temperature, humidity, Wi-Fi RSSI, threshold gauges, multi-channel history, and LED alert control.",
    category: "Environment",
    hardwareType: "esp32",
    firmwareExampleKey: "dht_led",
    datastreams: [
      { channelKey: "temperature", name: "Temperature", dataType: "float", direction: "telemetry", unit: "°C", minValue: -20, maxValue: 80 },
      { channelKey: "humidity", name: "Humidity", dataType: "float", direction: "telemetry", unit: "%", minValue: 0, maxValue: 100 },
      { channelKey: "rssi_dbm", name: "Wi-Fi RSSI", dataType: "integer", direction: "telemetry", unit: "dBm", minValue: -120, maxValue: 0 },
      { channelKey: "led", name: "Status LED", dataType: "boolean", direction: "command", unit: "", minValue: null, maxValue: null },
    ],
    widgets: [
      { widget_type: "status", title: "Node Health", channelKey: null, layout: { w: 1, h: 1 } },
      { widget_type: "gauge", title: "Temperature", channelKey: "temperature", config: { warnAbove: 32, criticalAbove: 40 }, layout: { w: 1, h: 1 } },
      { widget_type: "progress_bar", title: "Humidity", channelKey: "humidity", config: { min: 0, max: 100, warnAbove: 80 }, layout: { w: 1, h: 1 } },
      { widget_type: "switch", title: "Alert LED", channelKey: "led", layout: { w: 1, h: 1 } },
      { widget_type: "multi_chart", title: "Temp vs Humidity", channelKey: "temperature", extraChannelKeys: ["temperature", "humidity"], layout: { w: 3, h: 1 } },
      { widget_type: "value", title: "Signal RSSI", channelKey: "rssi_dbm", layout: { w: 1, h: 1 } },
    ],
    firmwareSnippet: `#include <FluxClient.h>
#include <DHT.h>
// Wire DHT DATA -> GPIO 4 (3.3V), LED -> GPIO 2 via 220R resistor`,
  },
  {
    id: "rgb-lighting",
    name: "RGB PWM Lighting Controller",
    description:
      "3-channel ESP32 LEDC PWM lighting with full color wheel, brightness control, presets, and ACK feedback.",
    category: "Lighting",
    hardwareType: "esp32",
    firmwareExampleKey: "rgb_pwm",
    datastreams: [
      { channelKey: "rgb", name: "RGB Hex Color", dataType: "string", direction: "command", unit: "", minValue: null, maxValue: null },
      { channelKey: "rssi_dbm", name: "Wi-Fi RSSI", dataType: "integer", direction: "telemetry", unit: "dBm", minValue: -120, maxValue: 0 },
    ],
    widgets: [
      { widget_type: "rgb_control", title: "RGB Lamp Color", channelKey: "rgb", layout: { w: 2, h: 1 } },
      { widget_type: "led_indicator", title: "Lamp Output State", channelKey: "rgb", layout: { w: 1, h: 1 } },
      { widget_type: "status", title: "Controller Status", channelKey: null, layout: { w: 1, h: 1 } },
    ],
    firmwareSnippet: `#include <FluxClient.h>
// GPIO 25 (R), GPIO 26 (G), GPIO 27 (B) via 220R resistors (Common-Anode or Common-Cathode)`,
  },
  {
    id: "ultrasonic-distance",
    name: "Ultrasonic Distance Monitor",
    description:
      "HC-SR04 tank/proximity distance sensing with threshold level bar, indicator, and history.",
    category: "Proximity",
    hardwareType: "esp32",
    firmwareExampleKey: "synthetic",
    datastreams: [
      { channelKey: "distance_cm", name: "Distance", dataType: "float", direction: "telemetry", unit: "cm", minValue: 2, maxValue: 400 },
      { channelKey: "zone_alert", name: "Proximity Alert", dataType: "boolean", direction: "telemetry", unit: "", minValue: null, maxValue: null },
    ],
    widgets: [
      { widget_type: "gauge", title: "Distance (cm)", channelKey: "distance_cm", config: { min: 2, max: 400 }, layout: { w: 1, h: 1 } },
      { widget_type: "progress_bar", title: "Range Fill", channelKey: "distance_cm", config: { min: 2, max: 400, warnAbove: 300 }, layout: { w: 2, h: 1 } },
      { widget_type: "led_indicator", title: "Zone Triggered", channelKey: "zone_alert", layout: { w: 1, h: 1 } },
      { widget_type: "line_chart", title: "Distance Trend", channelKey: "distance_cm", layout: { w: 2, h: 1 } },
      { widget_type: "data_table", title: "Recent Samples", channelKey: null, layout: { w: 2, h: 1 } },
    ],
    firmwareSnippet: `#include <FluxClient.h>
// HC-SR04: TRIG -> GPIO 5, ECHO -> GPIO 18 (use 1k/2k voltage divider for 5V->3.3V echo!)`,
  },
  {
    id: "rfid-counter",
    name: "RFID Event Counter",
    description:
      "RC522 badge scan counter, latest card UID readout, and real-time event audit trail.",
    category: "Access & Counting",
    hardwareType: "esp32",
    firmwareExampleKey: "synthetic",
    datastreams: [
      { channelKey: "scan_count", name: "Total Scans", dataType: "integer", direction: "telemetry", unit: "scans", minValue: 0, maxValue: 1000000 },
      { channelKey: "last_tag", name: "Last Tag UID", dataType: "string", direction: "telemetry", unit: "", minValue: null, maxValue: null },
    ],
    widgets: [
      { widget_type: "value", title: "Scan Count", channelKey: "scan_count", layout: { w: 1, h: 1 } },
      { widget_type: "text", title: "Latest Badge UID", channelKey: "last_tag", layout: { w: 1, h: 1 } },
      { widget_type: "event_list", title: "Access Events", channelKey: null, layout: { w: 2, h: 1 } },
    ],
    firmwareSnippet: `#include <FluxClient.h>
// RC522 SPI (3.3V only): SS -> GPIO 5, SCK -> GPIO 18, MOSI -> GPIO 23, MISO -> GPIO 19, RST -> GPIO 22`,
  },
  {
    id: "home-bench-demo",
    name: "Home Bench Automation Demo",
    description:
      "Low-voltage dual bench LED/relay channels, segmented fan speed selector, and room temperature.",
    category: "Home Demo",
    hardwareType: "esp32",
    firmwareExampleKey: "dht_led",
    datastreams: [
      { channelKey: "lamp_a", name: "Desk Lamp", dataType: "boolean", direction: "command", unit: "", minValue: null, maxValue: null },
      { channelKey: "fan_mode", name: "Fan Level", dataType: "integer", direction: "command", unit: "%", minValue: 0, maxValue: 100 },
      { channelKey: "temperature", name: "Room Temp", dataType: "float", direction: "telemetry", unit: "°C", minValue: -10, maxValue: 60 },
    ],
    widgets: [
      { widget_type: "switch", title: "Desk Lamp", channelKey: "lamp_a", layout: { w: 1, h: 1 } },
      {
        widget_type: "segmented",
        title: "Fan Speed",
        channelKey: "fan_mode",
        config: {
          options: [
            { label: "Off", value: 0 },
            { label: "Low", value: 35 },
            { label: "High", value: 100 },
          ],
        },
        layout: { w: 2, h: 1 },
      },
      { widget_type: "value", title: "Room Temp", channelKey: "temperature", config: { warnAbove: 30 }, layout: { w: 1, h: 1 } },
    ],
    firmwareSnippet: `#include <FluxClient.h>
// Use 3.3V opto-isolated relay modules or low-voltage bench LEDs for safety`,
  },
];
