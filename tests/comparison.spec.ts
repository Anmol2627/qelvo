import { expect, test } from "@playwright/test";

test("two versions answer the same question and preserve their settings", async ({
  page,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/#signup");
  await page.getByLabel("Email").fill("compare@example.org");
  await page
    .getByLabel("Password", { exact: false })
    .fill("compare-workflow-test");
  await button("Create account").click();
  await page.getByLabel("Workspace name").fill("Experiments");
  await button("Create workspace").click();
  await page.getByLabel("Project name").fill("Support");
  await button("Create project").click();
  await button("Add sample").click();
  await button("Build pipeline").click();
  await button("Zoom in").click();
  await expect(page.getByText("125%", { exact: true })).toBeVisible();
  await button("Reset layout").click();
  await button("Save & index").click();
  await expect(button("Inspect chunks")).toBeVisible();
  await page.getByRole("button", { name: /Embedding.*MiniLM/ }).click();
  await page.getByLabel("Embedding model").selectOption("BGE");
  await page.getByLabel("Vector search").selectOption("faiss");
  await page.getByRole("button", { name: /Retrieval.*hybrid/ }).click();
  await page.getByLabel("Query transform").selectOption("expand");
  await page.getByLabel("Method", { exact: false }).selectOption("dense");
  await button("Save & index").click();
  await expect(button("Inspect chunks")).toHaveCount(2, { timeout: 30000 });
  await button("Playground").click();
  await expect(page.getByRole("checkbox", { checked: true })).toHaveCount(2);
  await page.getByText(/Compare settings/).click();
  await expect(page.locator(".versionDiff table")).toContainText("faiss");
  await expect(page.locator(".versionDiff table")).toContainText("numpy");
  await page.getByText(/Compare settings/).click();
  await page
    .getByPlaceholder("Ask your documents a question")
    .fill("How long does standard shipping take?");
  await button("Run query").click();
  await expect(page.locator(".pair .panel")).toHaveCount(2);
  for (const panel of await page.locator(".pair .panel").all()) {
    await expect(panel).toContainText("three to five business days");
  }
  await page.getByText("Retrieval trace", { exact: true }).first().click();
  await expect(
    page.locator(".traceView[open]").getByText("Execution time"),
  ).toBeVisible();
  await expect(page.locator(".traceView[open] .pass")).toHaveCount(2);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.screenshot({
    path: "docs/screens/comparison.png",
    fullPage: true,
  });
  const download = page.waitForEvent("download");
  await button("Export comparison").click();
  const output = await download;
  const stream = await output.createReadStream();
  let json = "";
  for await (const chunk of stream) json += chunk.toString();
  const [b, a] = JSON.parse(json);
  expect(b.r.query).toBe(a.r.query);
  expect(b.r.passes.length).toBeGreaterThan(1);
  expect(b.version.config.model).toBe("BGE");
  expect(a.version.config.model).toBe("MiniLM");
  expect(a.version.documents).toEqual(b.version.documents);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
});
