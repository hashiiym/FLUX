import { describe, expect, it } from "vitest";
import {
  isChipCompatibleWithEsp32Wroom,
  sanitizeSerialOutput,
  validateFirmwareBinary,
} from "./webflash";
import { onboardingBootstrapSchema } from "./onboarding-service";

describe("Phase 08 WebSerial firmware validation & onboarding helpers", () => {
  it("rejects raw .ino source files and non-bin uploads cleanly", async () => {
    const fakeSource = new TextEncoder().encode("#include <FluxClient.h>\nvoid setup() {}\n");
    const rIno = await validateFirmwareBinary({
      fileName: "flux_wroom_universal.ino",
      bytes: fakeSource,
      offset: 0x10000,
    });
    expect(rIno.ok).toBe(false);
    if (!rIno.ok) {
      expect(rIno.message).toMatch(/cannot be compiled in the browser/i);
    }

    const rTxt = await validateFirmwareBinary({
      fileName: "notes.txt",
      bytes: new Uint8Array(1024),
      offset: 0x10000,
    });
    expect(rTxt.ok).toBe(false);
  });

  it("validates ESP32 magic byte 0xE9 at 0x0 and 0x10000 and verifies SHA-256", async () => {
    const appImg = new Uint8Array(1024);
    appImg[0] = 0xe9;
    const validApp = await validateFirmwareBinary({
      fileName: "app.bin",
      bytes: appImg,
      offset: 0x10000,
    });
    expect(validApp.ok).toBe(true);

    const badApp = await validateFirmwareBinary({
      fileName: "app.bin",
      bytes: appImg,
      offset: 0x10000,
      expectedSha256: "0".repeat(64),
    });
    expect(badApp.ok).toBe(false);

    const mergedImg = new Uint8Array(0x2000);
    mergedImg[0x1000] = 0xe9;
    const validMerged = await validateFirmwareBinary({
      fileName: "merged.bin",
      bytes: mergedImg,
      offset: 0,
    });
    expect(validMerged.ok).toBe(true);
  });

  it("checks ESP32-WROOM chip compatibility safely", () => {
    expect(isChipCompatibleWithEsp32Wroom("ESP32-D0WD-V3 (revision v3.1)")).toBe(true);
    expect(isChipCompatibleWithEsp32Wroom("ESP32")).toBe(true);
    expect(isChipCompatibleWithEsp32Wroom("ESP32-S3")).toBe(false);
    expect(isChipCompatibleWithEsp32Wroom("ESP32-C3")).toBe(false);
    expect(isChipCompatibleWithEsp32Wroom("ESP8266")).toBe(false);
  });

  it("redacts sensitive values from serial output", () => {
    const cleaned = sanitizeSerialOutput('mpass=SecretPass123, wpass="WifiSecret!", status=ok');
    expect(cleaned).not.toContain("SecretPass123");
    expect(cleaned).not.toContain("WifiSecret");
    expect(cleaned).toContain("mpass=[REDACTED]");
    expect(cleaned).toContain("wpass=[REDACTED]");
  });

  it("validates onboarding bootstrap schemas cleanly", () => {
    expect(
      onboardingBootstrapSchema.safeParse({
        action: "datastreams",
        deviceId: "11111111-1111-4111-8111-111111111111",
        sensorMode: "dht11",
      }).success
    ).toBe(true);

    expect(
      onboardingBootstrapSchema.safeParse({
        action: "dashboard",
        deviceId: "11111111-1111-4111-8111-111111111111",
        dashboardName: "Starter Dashboard",
      }).success
    ).toBe(true);
  });
});
