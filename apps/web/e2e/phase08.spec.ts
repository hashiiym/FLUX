import { expect, test } from "@playwright/test";

test.describe("FLUX Phase 08 Onboarding, WebFlash Manifest & Copy Audit", () => {
  test("protected onboarding wizard routes redirect unauthenticated users to /login", async ({
    page,
  }) => {
    await page.goto("/app/onboarding");
    await expect(page).toHaveURL(/\/login/);

    await page.goto("/app/projects/11111111-1111-4111-8111-111111111111/onboarding");
    await expect(page).toHaveURL(/\/login/);
  });

  test("verified ESP32-WROOM firmware manifest is credential-free and has valid SHA-256", async ({
    request,
  }) => {
    const res = await request.get("/firmware/esp32-wroom/v0.8.0/manifest.json");
    expect(res.status()).toBe(200);
    const json = await res.json();
    expect(json.board).toBe("ESP32-WROOM");
    expect(json.credentialFree).toBe(true);
    expect(json.files?.[0]?.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  test("landing, docs, and login pages expose zero internal Phase labels", async ({ page }) => {
    for (const url of ["/", "/docs", "/login", "/signup"]) {
      await page.goto(url);
      const bodyText = await page.locator("body").innerText();
      expect(bodyText).not.toMatch(/Phase 0[1-8]/i);

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      );
      expect(overflow).toBe(false);
    }
  });
});
