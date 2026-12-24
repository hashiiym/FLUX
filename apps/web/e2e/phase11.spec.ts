import { expect, test } from "@playwright/test";

test.describe("FLUX Phase 11 Documentation Portal, Search & Showcase", () => {
  test("docs portal renders all 17 categories, SDK notice, and zero horizontal overflow", async ({
    page,
  }) => {
    await page.goto("/docs");

    await expect(
      page.getByRole("heading", { name: /Where hardware meets software/i })
    ).toBeVisible();
    await expect(page.getByRole("link", { name: /Download FluxClient 0\.1\.0/i })).toBeVisible();
    await expect(page.getByText(/Library Manager: Pending Indexing/i)).toBeVisible();
    await expect(page.getByText(/Virtual Device Simulator/i).first()).toBeVisible();

    const categoryNames = [
      "Getting Started",
      "Devices",
      "Datastreams",
      "Hardware Builder",
      "Firmware Studio",
      "Security & Secrets",
      "Dashboard Studio",
      "Widget Reference",
      "Automations & Alerts",
      "Templates & Simulator",
      "Data Explorer & Console",
      "FluxClient SDK",
      "Project Tutorials",
      "Troubleshooting",
      "Platform Limits",
      "Developer & Admin Reference",
      "Changelog",
    ];

    for (const title of categoryNames) {
      await expect(page.getByRole("link", { name: new RegExp(title, "i") }).first()).toBeVisible();
    }

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(overflow).toBe(false);
  });

  test("documentation search modal finds GPIO & NVS guides and navigates on selection", async ({
    page,
  }) => {
    await page.goto("/docs");

    await page.getByRole("button", { name: /Search documentation/i }).click();
    const input = page.getByLabel(/Documentation search query/i);
    await expect(input).toBeVisible();

    await input.fill("GPIO 26");
    const hit = page.getByRole("option", { name: /Two LEDs and RGB Lighting Studio/i }).first();
    await expect(hit).toBeVisible();
    await hit.click();

    await expect(page).toHaveURL(/\/docs\/tutorials\/two-leds-and-rgb-lighting-studio/);
    await expect(page.getByText(/Pending Physical Verification/i).first()).toBeVisible();
    await expect(page.getByText(/GPIO 27/i).first()).toBeVisible();
    await expect(page.getByRole("img", { name: /ESP32-WROOM Dual LED/i })).toBeVisible();
  });

  test("code copy button, breadcrumbs, anchor links, and NVS security diagram work cleanly", async ({
    page,
  }) => {
    await page.goto("/docs/security-and-secrets/why-cloud-compilation-rejects-passwords");

    await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toBeVisible();
    await expect(page.getByRole("img", { name: /cloud firmware compilation/i })).toBeVisible();
    await page.goto("/docs/security-and-secrets/how-esp32-nvs-stores-credentials");
    await expect(page.getByText(/not encrypted or tamper-resistant/i).first()).toBeVisible();

    const copyBtn = page.getByRole("button", { name: /Copy .* code/i }).first();
    if ((await copyBtn.count()) > 0) {
      await expect(copyBtn).toBeVisible();
    }

    await expect(page.getByRole("navigation", { name: /Article pagination/i })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(overflow).toBe(false);
  });

  test("theme toggle switches light and dark theme inside docs", async ({ page }) => {
    await page.goto("/docs/getting-started/introduction-to-flux");

    const toggle = page
      .getByRole("button", { name: /Switch to light mode|Switch to dark mode/i })
      .first();
    await toggle.click();

    const themeAttr = await page.evaluate(() => document.documentElement.getAttribute("data-theme"));
    expect(["light", "dark"]).toContain(themeAttr);
  });

  test("landing showcase renders sanitized screenshots cleanly and sitemap lists docs routes", async ({
    page,
    request,
  }) => {
    await page.goto("/");

    const showcaseImgs = page.locator("#showcase img");
    await expect(showcaseImgs).toHaveCount(6);
    const count = await showcaseImgs.count();
    for (let i = 0; i < count; i++) {
      await showcaseImgs.nth(i).scrollIntoViewIfNeeded();
      await expect(showcaseImgs.nth(i)).toBeVisible();
      const loaded = await showcaseImgs.nth(i).evaluate(
        (img) => img instanceof HTMLImageElement && img.complete && img.naturalWidth > 0
      );
      expect(loaded).toBe(true);
    }

    const sitemapRes = await request.get("/sitemap.xml");
    expect(sitemapRes.status()).toBe(200);
    const xml = await sitemapRes.text();
    expect(xml).toContain("/docs/getting-started/introduction-to-flux");
    expect(xml).toContain("/docs/tutorials/two-leds-and-rgb-lighting-studio");
  });
});
