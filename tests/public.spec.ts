import { test, expect } from "@playwright/test";
test("stack lifts tiles, expands on click and collapses from keyboard", async ({
  page,
}) => {
  await page.goto("/");
  const stack = page.getByRole("button", { name: "Expand retrieval layers" });
  const top = page.locator(".tiles");
  const tile = top.locator(".tile").nth(24);
  // Read each layer's own translation. Font loading can move the entire SVG.
  const shifts = () =>
    page
      .locator(".plate")
      .evaluateAll((layers) =>
        layers.map(
          (e) =>
            Math.round(new DOMMatrix(getComputedStyle(e).transform).m42) || 0,
        ),
      );
  await expect.poll(shifts).toEqual([0, 0]);
  await tile.hover();
  await expect(tile).toHaveClass(/nearby/);
  await expect
    .poll(() =>
      tile.evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).m42),
    )
    .toBeLessThan(-5);
  await stack.click();
  await expect.poll(shifts).toEqual([26, -26]);
  await page
    .getByRole("button", { name: "Collapse retrieval layers" })
    .press("Enter");
  await expect(stack).toHaveAttribute("aria-pressed", "false");
  await expect.poll(shifts).toEqual([0, 0]);
});
test.describe("touch interaction", () => {
  test.use({
    hasTouch: true,
    viewport: { width: 390, height: 844 },
    reducedMotion: "reduce",
  });
  test("tap expands without continuous motion", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Expand retrieval layers" }).tap();
    await expect(
      page.getByRole("button", { name: "Collapse retrieval layers" }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".feature").first()).toHaveCSS(
      "animation-name",
      "none",
    );
  });
});
for (const width of [1440, 390]) {
  test("live demo " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 960 });
    await page.goto(process.env.BASE_URL || "http://localhost:8000");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: "docs/screens/home-" + width + ".png" });
    await page.getByRole("button", { name: "Switch to light theme" }).click();
    await page.reload();
    await expect(page.locator("body")).toHaveCSS(
      "background-color",
      "rgb(251, 250, 247)",
    );
    await expect(
      page.getByRole("button", { name: "Switch to dark theme" }),
    ).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: ".data/day-" + width + ".png" });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
    await page.getByRole("button", { name: "Switch to dark theme" }).click();
    await expect(page.locator("body")).toHaveCSS(
      "background-color",
      "rgb(9, 10, 12)",
    );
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
