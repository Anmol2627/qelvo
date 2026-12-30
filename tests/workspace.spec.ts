import { test, expect } from "@playwright/test";
test("register, ingest, index, query, evaluate and deploy", async ({
  page,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  page.on("pageerror", (e) => console.log(e));
  await page.goto("/#signup");
  await page.getByLabel("Email").fill("sample@example.org");
  await page
    .getByLabel("Password", { exact: false })
    .fill("sample-experiment-123");
  await button("Create account").click();
  page.on("dialog", (dialog) => dialog.accept("Research"));
  await page.getByLabel("Workspace name").fill("Research");
  await button("Create workspace").click();
  await page.getByLabel("Project name").fill("Product docs");
  await page.screenshot({ path: "docs/screens/setup.png" });
  await button("Create project").click();
  await expect(button("Add sample")).toBeVisible();
  await page.screenshot({ path: "docs/screens/knowledge.png" });

  await page.getByLabel("Upload documents").setInputFiles({
    name: "guide.md",
    mimeType: "text/markdown",
    buffer: Buffer.from("# Delivery\nPackages ship in five days."),
  });
  await button("Inspect").click();
  await expect(page.getByText(/Packages ship/)).toBeVisible();
  await button("Build pipeline").click();
  await button("Save & index").click();
  await button("Inspect chunks").click();
  await expect(page.getByText(/PCA projection/)).toBeVisible();
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.screenshot({ path: "docs/screens/studio.png" });
  await button("Query").click();
  await page
    .getByPlaceholder("Ask your documents a question")
    .fill("When do packages ship?");
  await button("Run query").click();
  await expect(
    page.getByText(/Packages ship in five days/).first(),
  ).toBeVisible();
  await button("Review in Lab").click();
  await button("Save dataset").click();
  await button("Start experiment").click();
  await expect(page.getByText(/leads within/)).toBeVisible({ timeout: 30000 });
  await button("Deploy").click();
  await button("Publish").click();
  await expect(page.getByText(/Copy this private key/)).toBeVisible();
  await button("revoke").click();
  await expect(page.getByText(/Revoked/)).toBeVisible();
  await page.reload();
  await expect(button("revoke")).toBeVisible();
  await button("Knowledge").click();

  await expect(page.getByText("guide.md · v1")).toBeVisible();
  await button("Sign out").click();
  await page.getByRole("link", { name: "Sign in" }).click();
  await page.getByLabel("Email").fill("sample@example.org");
  await page
    .getByLabel("Password", { exact: true })
    .fill("sample-experiment-123");
  await button("Sign in").click();
  await expect(button("Inspect")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });

  await button("Settings").click();

  await expect(page.getByText("Bring your own key")).toBeVisible();
  await page.screenshot({ path: "docs/screens/mobile-settings.png" });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
});
