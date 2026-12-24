import { expect, test } from "@playwright/test";

test.describe("FLUX Phase 09 Firmware Studio, Templates, Alerts & PWA", () => {
  test("protected firmware and template routes redirect unauthenticated users to /login", async ({
    page,
  }) => {
    const sampleId = "11111111-1111-4111-8111-111111111111";
    await page.goto(`/app/projects/${sampleId}/firmware`);
    await expect(page).toHaveURL(/\/login/);

    await page.goto(`/app/projects/${sampleId}/templates`);
    await expect(page).toHaveURL(/\/login/);
  });

  test("PWA manifest is valid and references verified FLUX icons", async ({ request }) => {
    const res = await request.get("/manifest.webmanifest");
    expect(res.status()).toBe(200);
    const json = await res.json();
    expect(json.short_name).toBe("FLUX");
    expect(json.display).toBe("standalone");
    expect(Array.isArray(json.icons)).toBe(true);
    expect(json.icons[0]?.src).toBe("/brand/flux-pwa-192.png");
    expect(json.icons[1]?.src).toBe("/brand/flux-pwa-512.png");
  });

  test("public pages expose clean copy without internal phase strings or overflow", async ({
    page,
  }) => {
    for (const url of ["/", "/docs", "/login", "/signup"]) {
      await page.goto(url);
      const bodyText = await page.locator("body").innerText();
      expect(bodyText).not.toMatch(/Phase 0[1-9]/i);

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      );
      expect(overflow).toBe(false);
    }
  });
});
