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
  await expect(
    page.locator("pre").filter({ hasText: /Packages ship/ }),
  ).toBeVisible();
  await button("Build pipeline").click();
  await button("Collapse sidebar").click();
  await expect(button("Expand sidebar")).toBeVisible();
  await button("Expand sidebar").click();
  await button("Preview chunks").click();
  await expect(page.getByText(/Full document/)).toBeVisible();
  await page.getByText("Suggested settings").click();
  await button("Apply suggestion").click();
  await page.getByText("Suggested settings").click();
  await button("JSON").click();
  const json = page.getByLabel("Pipeline JSON");
  const cfg = JSON.parse(await json.inputValue());
  expect(cfg.chunk).toEqual("structure");
  await json.fill(JSON.stringify({ ...cfg, overlap: 999 }));
  await button("Validate & apply").click();
  await expect(page.getByRole("alert")).toContainText("Overlap");
  await json.fill(
    JSON.stringify({ ...cfg, backend: "faiss", metric: "manhattan" }),
  );
  await button("Validate & apply").click();
  await page.getByRole("button", { name: /Embedding.*MiniLM/ }).click();
  await expect(page.getByLabel("Vector search")).toHaveValue("faiss");
  await expect(page.getByLabel("Similarity metric")).toHaveValue("manhattan");
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  await expect(page.locator(".canvas .stage")).toHaveCount(4);
  expect(
    await page.locator(".canvas").evaluate((el) => el.clientHeight),
  ).toBeGreaterThan(230);
  await page.screenshot({
    path: "docs/screens/mobile-studio.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 1280, height: 800 });
  await button("Save & index").click();
  await button("Inspect chunks").click();
  await expect(page.getByText(/PCA projection/)).toBeVisible();
  await expect(page.locator(".vectorCells i")).toHaveCount(384);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.screenshot({ path: "docs/screens/studio.png", fullPage: true });
  for (const [format, label] of [
    ["py", "Python script"],
    ["ipynb", "Jupyter notebook"],
    ["zip", "FastAPI project"],
  ]) {
    await button("Export").click();
    const modal = page.getByRole("dialog", { name: "Export pipeline" });
    if (format === "py")
      await page.screenshot({ path: "docs/screens/export.png" });
    const done = page.waitForEvent("download");
    await modal.getByRole("button", { name: new RegExp(label) }).click();
    const output = await done;
    expect(output.suggestedFilename()).toEqual("qelvo-v1." + format);
    const stream = await output.createReadStream();
    const contents = [];
    for await (const chunk of stream) contents.push(chunk);
    const data = Buffer.concat(contents);
    if (format === "ipynb")
      expect(JSON.parse(data.toString()).nbformat).toBe(4);
    if (format === "py") expect(data.toString()).toContain("def ask(");
    if (format === "zip") expect(data.subarray(0, 2).toString()).toBe("PK");
  }
  await button("Query").click();
  await page
    .getByPlaceholder("Ask your documents a question")
    .fill("When do packages ship?");
  await button("Run query").click();
  await expect(
    page.getByText(/Packages ship in five days/).first(),
  ).toBeVisible();
  await button("Review in Lab").click();
  await page.getByLabel("Required passage").fill("five days");
  await page.getByLabel("Expected answer").fill("Packages ship in five days.");
  await button("Save dataset").click();
  await page.getByLabel("Search method").selectOption("sweep");
  await page.getByLabel("Compare one setting").selectOption("metric");
  await button("Start experiment").click();
  await expect(page.getByText(/leads within/)).toBeVisible({ timeout: 30000 });
  await expect(button("Replay experiment")).toBeVisible();
  await expect(page.getByText(/Tied on quality/)).toBeVisible();
  await button("Inspect questions").click();
  await expect(page.getByText("Trial 3 · mrr", { exact: true })).toBeVisible();
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.screenshot({ path: "docs/screens/lab.png", fullPage: true });
  await button("Replay experiment").click();
  await expect(button("Replay experiment")).toHaveCount(2);
  await button("Deploy").click();
  await button("Publish").click();
  await expect(page.getByText(/Copy this private key/)).toBeVisible();
  await page.getByText("Activity by day and version").click();
  await expect(page.getByText(/No requests yet/)).toBeVisible();
  await button("revoke").click();
  await expect(page.getByText(/Revoked/)).toBeVisible();
  await page.reload();
  await expect(button("revoke")).toBeVisible();
  await button("Knowledge").click();

  await expect(
    page.locator(".record").getByText("guide.md · v1"),
  ).toBeVisible();
  await button("Sign out").click();
  await page.getByRole("link", { name: "Sign in" }).click();
  await page.getByLabel("Email").fill("sample@example.org");
  await page
    .getByLabel("Password", { exact: true })
    .fill("sample-experiment-123");
  await button("Sign in").click();
  await expect(button("Inspect")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });

  await button("Open navigation").click();
  await expect(
    page.getByRole("dialog", { name: "Workspace navigation" }),
  ).toBeVisible();
  await page.screenshot({ path: "docs/screens/mobile-navigation.png" });
  await button("Settings").click();
  await expect(page.getByRole("dialog")).not.toBeVisible();

  await expect(page.getByText("Bring your own key")).toBeVisible();
  await page.screenshot({ path: "docs/screens/mobile-settings.png" });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
});
