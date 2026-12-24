import { expect, test } from "@playwright/test";

test.describe("FLUX Phase 06 Automation, Alerts & Insights Routes", () => {
  test("unauthenticated requests to automations page redirect to /login", async ({ page }) => {
    const sampleProjectId = "11111111-1111-4111-8111-111111111111";
    await page.goto(`/app/projects/${sampleProjectId}/automations`);
    await expect(page).toHaveURL(/\/login/);
  });
});
