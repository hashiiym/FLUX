import { describe, expect, it } from "vitest";
import {
  formatTelemetryCsv,
  sanitizeCsvCell,
  saveDashboardWidgetsSchema,
  telemetryExplorerQuerySchema,
  validateWidgetCompatibility,
  WIDGET_TYPES,
} from "./phase04-validation";

const DEV_ID = "11111111-1111-4111-8111-111111111111";
const DS_TEMP = { id: "22222222-2222-4222-8222-222222222222", data_type: "float" as const, direction: "telemetry" as const };
const DS_LED = { id: "33333333-3333-4333-8333-333333333333", data_type: "boolean" as const, direction: "command" as const };
const DS_DIMMER = { id: "44444444-4444-4444-8444-444444444444", data_type: "integer" as const, direction: "command" as const };

describe("Phase 04 Dashboard Studio widget validation", () => {
  it("supports all 9 core FR-09 widget types", () => {
    expect(WIDGET_TYPES).toEqual(
      expect.arrayContaining([
        "value",
        "gauge",
        "line_chart",
        "switch",
        "button",
        "slider",
        "status",
        "text",
        "terminal",
      ])
    );
  });

  it("enforces widget channel type and direction compatibility", () => {
    expect(validateWidgetCompatibility("value", DEV_ID, DS_TEMP).ok).toBe(true);
    expect(validateWidgetCompatibility("gauge", DEV_ID, DS_TEMP).ok).toBe(true);
    expect(validateWidgetCompatibility("gauge", DEV_ID, DS_LED).ok).toBe(false);
    expect(validateWidgetCompatibility("line_chart", DEV_ID, DS_TEMP).ok).toBe(true);
    expect(validateWidgetCompatibility("line_chart", DEV_ID, DS_DIMMER).ok).toBe(false);
    expect(validateWidgetCompatibility("switch", DEV_ID, DS_LED).ok).toBe(true);
    expect(validateWidgetCompatibility("switch", DEV_ID, DS_DIMMER).ok).toBe(false);
    expect(validateWidgetCompatibility("button", DEV_ID, DS_LED).ok).toBe(true);
    expect(validateWidgetCompatibility("button", DEV_ID, DS_TEMP).ok).toBe(false);
    expect(validateWidgetCompatibility("slider", DEV_ID, DS_DIMMER).ok).toBe(true);
    expect(validateWidgetCompatibility("slider", DEV_ID, DS_LED).ok).toBe(false);
    expect(validateWidgetCompatibility("status", DEV_ID, null).ok).toBe(true);
    expect(validateWidgetCompatibility("terminal", DEV_ID, null).ok).toBe(true);
    expect(validateWidgetCompatibility("status", null, null).ok).toBe(false);
    expect(validateWidgetCompatibility("text", null, null).ok).toBe(true);
  });

  it("enforces max 20 widgets per dashboard in Zod schema", () => {
    const twentyOne = Array.from({ length: 21 }, (_, i) => ({
      widget_type: "text" as const,
      title: `W${i}`,
    }));
    expect(saveDashboardWidgetsSchema.safeParse(twentyOne).success).toBe(false);
    expect(saveDashboardWidgetsSchema.safeParse(twentyOne.slice(0, 20)).success).toBe(true);
  });
});

describe("Phase 04 Explorer validation & CSV neutralization", () => {
  it("neutralizes spreadsheet formula prefixes and formats RFC 4180 CSV", () => {
    expect(sanitizeCsvCell("=CMD('calc')")).toBe("'=CMD('calc')");
    expect(sanitizeCsvCell("+SUM(A1)")).toBe("'+SUM(A1)");
    expect(sanitizeCsvCell("-1+1")).toBe("'-1+1");
    expect(sanitizeCsvCell("@eval")).toBe("'@eval");
    expect(sanitizeCsvCell('a,"b"')).toBe('"a,""b"""');

    const csv = formatTelemetryCsv(
      [
        {
          device_name: "ESP32 Lab",
          device_id: DEV_ID,
          message_id: "=evil",
          recorded_at: "2026-12-24T10:00:00Z",
          received_at: "2026-12-24T10:00:01Z",
          values: { temperature: 29.5 },
        },
      ],
      ["temperature"]
    );
    expect(csv).toContain("recorded_at_utc,received_at_utc,device_name,device_id,message_id,temperature");
    expect(csv).toContain("'=evil");
    expect(csv).toContain("29.5");
  });

  it("validates bounded explorer queries", () => {
    expect(telemetryExplorerQuerySchema.safeParse({ range: "7d", page: 1, limit: 50 }).success).toBe(
      true
    );
    expect(telemetryExplorerQuerySchema.safeParse({ range: "30d" }).success).toBe(false);
    expect(telemetryExplorerQuerySchema.safeParse({ limit: 5000 }).success).toBe(false);
  });
});
