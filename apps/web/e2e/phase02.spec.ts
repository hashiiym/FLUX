import { expect, test } from "@playwright/test";

test.describe("FLUX Phase 02 Protected Device & Datastream Routes", () => {
  test("unauthenticated requests to device and datastream routes redirect to /login", async ({
    page,
  }) => {
    const sampleProjectId = "11111111-1111-4111-8111-111111111111";
    const sampleDeviceId = "22222222-2222-4222-8222-222222222222";

    await page.goto(`/app/projects/${sampleProjectId}/devices`);
    await expect(page).toHaveURL(/\/login/);

    await page.goto(`/app/projects/${sampleProjectId}/devices/${sampleDeviceId}`);
    await expect(page).toHaveURL(/\/login/);

    await page.goto(`/app/projects/${sampleProjectId}/datastreams`);
    await expect(page).toHaveURL(/\/login/);
  });
});
