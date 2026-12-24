import { expect, test } from "@playwright/test";

test.describe("FLUX Phase 10 Hardware Builder & Cloud Firmware Studio", () => {
  test("protected hardware builder route redirects unauthenticated users to /login", async ({
    page,
  }) => {
    const sampleId = "11111111-1111-4111-8111-111111111111";
    await page.goto(`/app/projects/${sampleId}/hardware`);
    await expect(page).toHaveURL(/\/login/);
  });

  test("public landing and docs pages have zero generic phase labels or horizontal overflow", async ({
    page,
  }) => {
    for (const url of ["/", "/docs"]) {
      await page.goto(url);
      const bodyText = await page.locator("body").innerText();
      expect(bodyText).not.toMatch(/LIVE ALERTS|Phase 0[1-9]|Phase 10/i);

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      );
      expect(overflow).toBe(false);
    }
  });
});
