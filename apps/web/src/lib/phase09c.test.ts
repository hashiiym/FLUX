import { describe, expect, it } from "vitest";
import {
  hexToRgb,
  hsvToRgb,
  normalizeHexRgb,
  rgbToHex,
  scaleRgbBrightness,
} from "./rgb-utils";
import {
  saveDashboardWidgetsSchema,
  validateWidgetCompatibility,
} from "./phase04-validation";

describe("Phase 09C RGB color math & expanded Studio validation", () => {
  it("normalizes, converts HSV, and scales brightness without exceeding 0-255", () => {
    expect(normalizeHexRgb("#ff6326")).toBe("#FF6326");
    expect(normalizeHexRgb("not-hex")).toBeNull();
    expect(hexToRgb("#FF6326")).toEqual({ r: 255, g: 99, b: 38 });

    const scaled = scaleRgbBrightness({ r: 200, g: 100, b: 50 }, 50);
    expect(rgbToHex(scaled.r, scaled.g, scaled.b)).toBe("#643219");

    const pureRed = hsvToRgb(0, 1, 1);
    expect(pureRed).toEqual({ r: 255, g: 0, b: 0 });
  });

  it("enforces strict channel types on RGB, joystick, numeric, and multi-chart widgets", () => {
    expect(
      validateWidgetCompatibility("rgb_control", "dev-1", {
        id: "ds-1",
        data_type: "string",
        direction: "command",
      }).ok
    ).toBe(true);

    expect(
      validateWidgetCompatibility("rgb_control", "dev-1", {
        id: "ds-1",
        data_type: "integer",
        direction: "command",
      }).ok
    ).toBe(false);

    expect(
      validateWidgetCompatibility("joystick", "dev-1", {
        id: "ds-2",
        data_type: "string",
        direction: "command",
      }).ok
    ).toBe(true);

    expect(
      validateWidgetCompatibility("vertical_slider", "dev-1", {
        id: "ds-3",
        data_type: "integer",
        direction: "command",
      }).ok
    ).toBe(true);

    expect(
      validateWidgetCompatibility("multi_chart", "dev-1", null, 2).ok
    ).toBe(true);
  });

  it("validates widget configs with thresholds, presets, options, and multi-channel bindings", () => {
    const res = saveDashboardWidgetsSchema.safeParse([
      {
        widget_type: "rgb_control",
        title: "Bench LED Ring",
        bindings: {
          device_id: "11111111-1111-4111-8111-111111111111",
          datastream_id: "22222222-2222-4222-8222-222222222222",
        },
        config: { presets: ["#FF6326", "#22C55E"] },
        layout: { w: 2, h: 1 },
      },
      {
        widget_type: "progress_bar",
        title: "Tank Level",
        bindings: {
          device_id: "11111111-1111-4111-8111-111111111111",
          datastream_id: "33333333-3333-4333-8333-333333333333",
        },
        config: { min: 0, max: 100, warnAbove: 75, criticalAbove: 90 },
        layout: { w: 1, h: 1 },
      },
    ]);
    expect(res.success).toBe(true);
  });
});
