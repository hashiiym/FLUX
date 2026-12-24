import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  HARDWARE_BUILDER_PRESETS,
  deriveDatastreamsFromMappings,
  generateHardwareSketchFiles,
  validateHardwareMappings,
  type HardwareMappingInput,
} from "@/lib/hardware-builder";
import {
  CLOUD_BUILD_LIMIT_REACHED_MESSAGE,
  scanSketchForEmbeddedCredentials,
  stripCredentialsForCloudBuild,
} from "@/lib/cloud-compile";
import { studioWidgetInputSchema } from "@/lib/phase04-validation";

describe("Phase 10 Cloud Firmware Studio & Hardware Builder", () => {
  it("validates 2-relay + LED bench preset (GPIO 26, 27, 25) alongside 4-relay preset", () => {
    const twoRelayLed = HARDWARE_BUILDER_PRESETS.find((p) => p.id === "two-relay-led-bench")!;
    expect(twoRelayLed).toBeDefined();
    expect(twoRelayLed.mappings).toHaveLength(3);
    expect(validateHardwareMappings(twoRelayLed.mappings)).toEqual({ ok: true });

    const streams = deriveDatastreamsFromMappings(twoRelayLed.mappings);
    expect(streams.map((s) => s.channelKey)).toEqual([
      "relay_1",
      "relay_2",
      "led",
      "rssi_dbm",
    ]);

    const files = generateHardwareSketchFiles({
      deviceName: "Bench Node",
      brokerHost: "broker.example.com",
      brokerPort: 8883,
      mappings: twoRelayLed.mappings,
      provisioningMode: "usb_nvs",
    });
    expect(files[0]!.content).toContain('"relay_1", 26, true, false');
    expect(files[0]!.content).toContain('"relay_2", 27, true, false');
    expect(files[0]!.content).toContain('"led", 25, false, false');
    expect(files[0]!.content).toContain("bool safeLevel = kDigitalOuts[i].activeLow");
  });

  it("validates 4-relay low-voltage home automation preset cleanly", () => {
    const fourRelay = HARDWARE_BUILDER_PRESETS.find((p) => p.id === "four-relay-home")!;
    expect(fourRelay.mappings).toHaveLength(4);
    expect(validateHardwareMappings(fourRelay.mappings)).toEqual({ ok: true });

    const streams = deriveDatastreamsFromMappings(fourRelay.mappings);
    expect(streams.map((s) => s.channelKey)).toEqual([
      "relay_1",
      "relay_2",
      "relay_3",
      "relay_4",
      "rssi_dbm",
    ]);

    const files = generateHardwareSketchFiles({
      deviceName: "Room Controller",
      brokerHost: "broker.example.com",
      brokerPort: 8883,
      mappings: fourRelay.mappings,
      provisioningMode: "usb_nvs",
    });
    expect(files).toHaveLength(1);
    expect(files[0]!.content).toContain("FLUX_SET_CONFIG:");
    expect(files[0]!.content).toContain('"relay_1", 26, true');
    expect(files[0]!.content).toContain('"relay_4", 33, true');
  });

  it("rejects flash pins (6-11), UART0 pins, input-only output pins, and duplicate GPIO assignments", () => {
    const base: HardwareMappingInput = {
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
    };

    expect(
      validateHardwareMappings([{ ...base, gpioPin: 6, pins: [6] }]).ok
    ).toBe(false);
    expect(
      validateHardwareMappings([{ ...base, gpioPin: 34, pins: [34] }]).ok
    ).toBe(false);
    expect(
      validateHardwareMappings([{ ...base, gpioPin: 1, pins: [1] }]).ok
    ).toBe(false);
    expect(
      validateHardwareMappings([
        base,
        { ...base, displayName: "Fan", channelKey: "relay_2", gpioPin: 26, pins: [26] },
      ]).ok
    ).toBe(false);
  });

  it("blocks embedded Wi-Fi and MQTT credentials before cloud sandbox builds and can strip them", () => {
    const dirtyFiles = [
      {
        name: "flux.ino",
        content: '#include <FluxClient.h>\nvoid setup(){}\nvoid loop(){}\n',
      },
      {
        name: "secrets.h",
        content: '#define WIFI_PASSWORD "MyRealHomeWifi123"\n#define FLUX_MQTT_PASSWORD "super_mqtt_secret"\n',
      },
    ];

    const blocked = scanSketchForEmbeddedCredentials(dirtyFiles);
    expect(blocked.ok).toBe(false);

    const stripped = stripCredentialsForCloudBuild(dirtyFiles);
    expect(scanSketchForEmbeddedCredentials(stripped)).toEqual({ ok: true });
    expect(stripped[1]!.content).not.toContain("MyRealHomeWifi123");
    expect(stripped[1]!.content).not.toContain("super_mqtt_secret");
  });

  it("uses required graceful quota cutoff message and supports editable widget icon config", () => {
    expect(CLOUD_BUILD_LIMIT_REACHED_MESSAGE).toBe(
      "Cloud build limit reached. You can still flash a compiled firmware file."
    );

    const parsed = studioWidgetInputSchema.safeParse({
      widget_type: "switch",
      title: "Bedroom Light",
      bindings: {
        device_id: "11111111-1111-4111-8111-111111111111",
        datastream_id: "22222222-2222-4222-8222-222222222222",
      },
      config: { icon: "lightbulb" },
      layout: { w: 1, h: 1 },
    });
    expect(parsed.success).toBe(true);
  });

  it("preserves credential-free dual-LED + RGB example firmware with required GPIOs and channels", () => {
    const sketchPath = path.resolve(
      process.cwd(),
      "../../firmware/esp32/flux_esp32_dual_led_rgb/flux_esp32_dual_led_rgb.ino"
    );
    const content = fs.readFileSync(sketchPath, "utf8");
    expect(scanSketchForEmbeddedCredentials([{ name: "flux_esp32_dual_led_rgb.ino", content }])).toEqual({
      ok: true,
    });
    expect(content).toContain("#define PIN_LED_1 25");
    expect(content).toContain("#define PIN_LED_2 26");
    expect(content).toContain("#define PIN_RGB_R 27");
    expect(content).toContain("#define PIN_RGB_G 32");
    expect(content).toContain("#define PIN_RGB_B 13");
    expect(content).toContain('"led_1"');
    expect(content).toContain('"led_2"');
    expect(content).toContain('"rgb"');
    expect(content).toContain('"rssi_dbm"');
    expect(content).toContain("FLUX_SET_CONFIG:");
    expect(content).toContain("nvsRgbCommonAnode");
  });
});
