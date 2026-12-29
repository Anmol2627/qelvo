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
  await button("New workspace").click();
  await button("New project").click();
  await page
    .getByLabel("Upload documents")
    .setInputFiles({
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
  await page.screenshot({ path: "docs/screens/studio.png", fullPage: true });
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
  await expect(page.getByText("guide.md · v1")).toBeVisible();
});
