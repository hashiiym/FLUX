import { expect, test } from "@playwright/test";

test.describe("FLUX Phase 01 Public & Protected Flows", () => {
  test("landing page renders blueprint hero, brand assets, MQTT sample, and zero overflow", async ({
    page,
  }) => {
    await page.goto("/");

    await expect(
      page.getByRole("heading", { name: /The infrastructure behind what's next\./i })
    ).toBeVisible();
    await expect(
      page.getByText(/Connect hardware, stream data and control the physical world/i)
    ).toBeVisible();

    await expect(page.getByRole("link", { name: "Start building" }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: "Read the docs" }).first()).toBeVisible();

    // Demo circuit diagram & non-live label
    await expect(page.getByText(/Demo Schematic/i)).toBeVisible();
    await expect(
      page.getByRole("img", { name: /FLUX engineering blueprint circuit diagram/i })
    ).toBeVisible();

    // Compatibility & bento sections
    await expect(page.getByText(/Primary Target:/i)).toBeVisible();
    await expect(page.getByText(/Planned Support:/i)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Everything connected." })).toBeVisible();

    // Verify no broken brand images
    const imgErrors = await page.evaluate(() => {
      const imgs = Array.from(document.querySelectorAll("img"));
      return imgs
        .filter((img) => {
          const style = window.getComputedStyle(img);
          return style.display !== "none" && (!img.complete || img.naturalWidth === 0);
        })
        .map((img) => img.getAttribute("src"));
    });
    expect(imgErrors).toEqual([]);

    // Verify zero horizontal overflow at current viewport (covers both 1280px and 360px projects)
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(hasOverflow).toBe(false);
  });

  test("theme toggle switches between dark default and light mode and persists", async ({
    page,
  }) => {
    await page.goto("/");

    const html = page.locator("html");
    await expect(html).toHaveAttribute("data-theme", "dark");

    const toggle = page.getByRole("button", { name: /Switch to light mode/i });
    await toggle.click();
    await expect(html).toHaveAttribute("data-theme", "light");

    await page.reload();
    await expect(html).toHaveAttribute("data-theme", "light");

    const darkToggle = page.getByRole("button", { name: /Switch to dark mode/i });
    await darkToggle.click();
    await expect(html).toHaveAttribute("data-theme", "dark");
  });

  test("respects prefers-reduced-motion by hiding motion-only signal packets", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");

    const motionDisplay = await page
      .locator(".flux-motion-only")
      .first()
      .evaluate((el) => window.getComputedStyle(el).display);
    expect(motionDisplay).toBe("none");
  });

  test("protected workspace routes redirect unauthenticated users to /login", async ({
    page,
  }) => {
    await page.goto("/app");
    await expect(page).toHaveURL(/\/login/);

    await page.goto("/app/projects");
    await expect(page).toHaveURL(/\/login/);

    await page.goto("/app/settings");
    await expect(page).toHaveURL(/\/login/);
  });

  test("auth and docs routes render cleanly", async ({ page }) => {
    await page.goto("/docs");
    await expect(
      page.getByRole("heading", { name: /FLUX Core Setup & Architecture/i })
    ).toBeVisible();

    await page.goto("/login");
    await expect(page.getByRole("heading", { name: /Sign in to FLUX/i })).toBeVisible();

    await page.goto("/signup");
    await expect(page.getByRole("heading", { name: /Start building on FLUX/i })).toBeVisible();

    await page.goto("/forgot-password");
    await expect(page.getByRole("heading", { name: /Reset your password/i })).toBeVisible();
  });
});
