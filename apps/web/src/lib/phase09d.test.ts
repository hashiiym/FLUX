import { describe, expect, it } from "vitest";
import {
  STARTER_DEVICE_TEMPLATES,
  createDeviceTemplateSchema,
  instantiateTemplateSchema,
} from "./device-templates";

describe("Phase 09D Device Templates", () => {
  it("provides all 5 starter templates with valid datastreams and widgets", () => {
    const ids = STARTER_DEVICE_TEMPLATES.map((t) => t.id);
    expect(ids).toEqual([
      "dht-env",
      "rgb-lighting",
      "ultrasonic-distance",
      "rfid-counter",
      "home-bench-demo",
    ]);

    for (const tpl of STARTER_DEVICE_TEMPLATES) {
      const check = createDeviceTemplateSchema.safeParse({
        name: tpl.name,
        description: tpl.description,
        category: tpl.category,
        hardwareType: tpl.hardwareType,
        datastreamsSpec: tpl.datastreams,
        widgetsSpec: tpl.widgets,
        firmwareExample: tpl.firmwareSnippet,
      });
      expect(check.success).toBe(true);
    }
  });

  it("rejects invalid instantiation identifiers and malformed channel keys", () => {
    expect(
      createDeviceTemplateSchema.safeParse({
        name: "Bad",
        datastreamsSpec: [
          {
            channelKey: "INVALID-KEY",
            name: "Bad",
            dataType: "integer",
            direction: "telemetry",
          },
        ],
      }).success
    ).toBe(false);

    expect(
      instantiateTemplateSchema.safeParse({
        templateId: "dht-env",
        source: "builtin",
        deviceId: "not-a-uuid",
      }).success
    ).toBe(false);
  });
});
