import { expect, test } from "@playwright/test";
import { createHash } from "node:crypto";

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
  await expect(
    page.getByRole("heading", { name: "Document overview" }),
  ).toBeVisible();
  await button("Find a pipeline").click();
  await expect(button("Review in Studio")).toBeVisible({ timeout: 45000 });
  await expect(page.getByText(/4 of 4 trials/)).toBeVisible();
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.screenshot({ path: "docs/screens/overview.png", fullPage: true });
  await page.getByText("Why this result?").click();
  await expect(page.locator(".autopilot .excerpt")).toHaveCount(3);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  await page.setViewportSize({ width: 1280, height: 800 });
  await button("Review in Studio").click();
  await page.getByText("Suggested settings").click();
  await expect(page.locator(".recommend")).toContainText("MRR");
  await button("Apply suggestion").click();
  await page.getByText("Suggested settings").click();
  await expect(page.getByText(/Pinned versions/)).toBeVisible();
  await button("JSON").click();
  await page.getByLabel("Pipeline JSON").fill("{}");
  await button("Validate & apply").click();
  await expect(
    page.getByRole("button", { name: /Embedding.*MiniLM/ }),
  ).toBeVisible();
  await button("Zoom in").click();
  await expect(page.getByText("125%", { exact: true })).toBeVisible();
  await button("Reset layout").click();
  await button("Expand canvas").click();
  const editor = page.getByRole("dialog", { name: "Pipeline canvas" });
  await editor.getByRole("button", { name: /Retrieval.*hybrid/ }).click();
  await editor.getByLabel("Top K", { exact: true }).fill("2");
  await editor
    .getByLabel("Test question")
    .fill("How long does standard shipping take?");
  await button("Test draft").click();
  await expect(
    editor.getByText(/three to five business days/).first(),
  ).toBeVisible();
  await page.screenshot({ path: "docs/screens/canvas.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(editor.locator(".flowNode").first()).toBeInViewport();
  await page.screenshot({ path: ".data/mobile-flow.png" });
  await page.setViewportSize({ width: 1280, height: 800 });
  await editor.getByRole("button", { name: "Zoom in" }).click();
  await expect(editor.getByText("125%")).toBeVisible();
  await button("Fit and reset").click();
  await editor.getByRole("button", { name: /Retrieval.*hybrid/ }).click();
  await editor.getByLabel("Top K", { exact: true }).fill("3");
  await button("Exit fullscreen").click();
  await button("Switch to light theme").click();
  await button("Expand canvas").click();
  await expect(editor.locator(".flowNode")).toHaveCount(6);
  await page.screenshot({ path: "docs/screens/canvas-light.png" });
  await page.keyboard.press("Escape");
  await button("Switch to dark theme").click();
  await button("Save & index").click();
  await expect(button("Inspect chunks")).toBeVisible();
  await button("Inspect chunks").click();
  await expect(page.locator(".vectorCells i")).toHaveCount(768);
  await page.getByLabel("Compare embedding").selectOption("1");
  await expect(page.locator(".vectorPanel")).toContainText("Chunk #2");
  await page.getByLabel("Vector dimension", { exact: true }).press("End");
  await expect(page.getByText("Dimension 384 of 384")).toBeVisible();
  await page
    .locator(".vectorPanel")
    .screenshot({ path: "docs/screens/vectors.png" });
  await button("Inspect chunks").click();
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
  await expect(page.locator(".versionDiff table")).toBeVisible();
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
  await page.setViewportSize({ width: 1280, height: 800 });
  await button("Lab").click();
  await button("Generate questions").click();
  await expect(page.locator(".questionDraft")).toHaveCount(3);
  await page
    .locator(".assistantPanel")
    .screenshot({ path: "docs/screens/dataset-assistant.png" });
  await button("Add 3 to draft").click();
  await expect(page.getByLabel("Expected answer")).toHaveCount(3);
  await page
    .getByRole("combobox", { name: "Split", exact: true })
    .last()
    .selectOption("test");
  await button("Save dataset").click();
  await expect(page.getByText("Dataset saved", { exact: true })).toBeVisible();
  await button("Inspect questions").click();
  await expect(button("Export Ragas JSONL")).toBeVisible();
  const ragas = page.waitForEvent("download");
  await button("Export Ragas JSONL").click();
  const rows = await (await ragas).createReadStream();
  let lines = "";
  for await (const chunk of rows) lines += chunk.toString();
  expect(
    lines
      .trim()
      .split("\n")
      .map((row) => JSON.parse(row)),
  ).toHaveLength(3);
  const openReport = async (sha256: string) => {
    const chooser = page.waitForEvent("filechooser");
    await button("Open Ragas scores").click();
    await (await chooser).setFiles({
      name: "trial.scores.json",
      mimeType: "application/json",
      buffer: Buffer.from(
        JSON.stringify({
          schema: "qelvo.ragas.v1",
          sha256,
          total: 3,
          generator: null,
          judge: "fixture",
          rows: [
            {
              string_presence: 1,
              semantic_similarity: 0.725,
              valid_citation: 1,
              quoted_evidence: 1,
              faithfulness: null,
              answer_accuracy: 0.5,
            },
          ],
        }),
      ),
    });
  };
  await openReport("unrelated");
  await expect(page.getByText(/Could not match this report/)).toBeVisible();
  await openReport(createHash("sha256").update(lines).digest("hex"));
  await expect(
    page.getByText("Ragas results · 1 of 3 questions"),
  ).toBeVisible();
  await expect(page.getByText(/Judge control failed/)).toBeVisible();
  await expect(page.getByText("0.725 · 1", { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  await page
    .locator("details[open] > summary")
    .filter({ hasText: /results and configuration/ })
    .click();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
});
