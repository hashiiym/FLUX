import { expect, test } from "@playwright/test";

test.describe("FLUX Phase 04 Dashboard Studio & Explorer Routes", () => {
  test("unauthenticated requests to studio edit and telemetry explorer redirect to /login", async ({
    page,
  }) => {
    const sampleProjectId = "11111111-1111-4111-8111-111111111111";
    const sampleDashId = "33333333-3333-4333-8333-333333333333";

    await page.goto(`/app/projects/${sampleProjectId}/dashboards/${sampleDashId}/edit`);
    await expect(page).toHaveURL(/\/login/);

    await page.goto(`/app/projects/${sampleProjectId}/telemetry`);
    await expect(page).toHaveURL(/\/login/);
  });
});
