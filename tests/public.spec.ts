import { test, expect } from "@playwright/test";
for (const width of [1440, 390]) {
  test("live demo " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 960 });
    await page.goto(process.env.BASE_URL || "http://localhost:8000");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: "docs/screens/home-" + width + ".png" });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
    await page.getByRole("button", { name: "Run query" }).click();
    await expect(page.getByText(/unused products/)).toBeVisible();
    await page.getByRole("button", { name: "Sources", exact: true }).click();
    await expect(page.getByText(/returns.md/)).toBeVisible();
    await page.getByRole("link", { name: "Start building" }).click();
    await expect(page.getByLabel("Email")).toBeVisible();
  });
}
