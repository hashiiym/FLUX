import { expect, test } from "@playwright/test";

test.describe("FLUX Phase 07 Refreshed Landing, SDK Download & Responsive UX", () => {
  test("landing page displays FluxClient 0.1.0 download, honest pending Library Manager notice, and updated platform capabilities", async ({
    page,
  }) => {
    await page.goto("/");

    const zipLink = page.getByRole("link", { name: /Download FluxClient 0\.1\.0/i });
    await expect(zipLink).toBeVisible();
    await expect(zipLink).toHaveAttribute(
      "href",
      "https://github.com/hashiiym/FluxClient/archive/refs/tags/0.1.0.zip"
    );

    await expect(page.getByText(/Library Manager: Pending Indexing/i)).toBeVisible();
    await expect(page.getByText(/Studio, Console, Simulator & Rules/i)).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(overflow).toBe(false);
  });

  test("docs page links cleanly to FluxClient 0.1.0 release ZIP with honest indexing notice", async ({
    page,
  }) => {
    await page.goto("/docs");

    const docsZip = page.getByRole("link", { name: /Download FluxClient 0\.1\.0/i });
    await expect(docsZip).toBeVisible();
    await expect(docsZip).toHaveAttribute(
      "href",
      "https://github.com/hashiiym/FluxClient/archive/refs/tags/0.1.0.zip"
    );
    await expect(page.getByText(/Library Manager: Pending Indexing/i)).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(overflow).toBe(false);
  });
});
