import { expect, test } from "@playwright/test";

test.describe("FLUX Phase 05 Developer Console & Docs", () => {
  test("unauthenticated requests to developer console redirect to /login", async ({ page }) => {
    const sampleProjectId = "11111111-1111-4111-8111-111111111111";
    await page.goto(`/app/projects/${sampleProjectId}/console`);
    await expect(page).toHaveURL(/\/login/);
  });

  test("documentation page shows Arduino SDK and Virtual Simulator sections without horizontal overflow", async ({
    page,
  }) => {
    await page.goto("/docs");
    await expect(page.getByText(/FluxClient/i).first()).toBeVisible();
    await expect(page.getByText(/Virtual Device Simulator/i).first()).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(overflow).toBe(false);
  });
});
