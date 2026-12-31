import { expect, test } from "@playwright/test";

test("guide compares and saves the same collection, then opens the first passage", async ({
  page,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/#signup");
  await page.getByLabel("Email").fill("guided@example.org");
  await page
    .getByLabel("Password", { exact: false })
    .fill("guided-workflow-test");
  await button("Create account").click();
  await page.getByLabel("Workspace name").fill("Support");
  await button("Create workspace").click();
  await page.getByLabel("Project name").fill("Customer handbook");
  await button("Create project").click();
  await page
    .getByLabel("Upload documents")
    .setInputFiles("examples/support/Recorder.md");
  await expect(page.locator(".guideFiles .check")).toHaveCount(1);
  await page
    .getByLabel("Upload documents")
    .setInputFiles(
      ["Recorder.md", "Returns.md", "Shipping.txt"].map(
        (file) => "examples/support/" + file,
      ),
    );
  const files = page.locator(".guideFiles");
  await expect(files.getByRole("checkbox", { checked: true })).toHaveCount(3);
  await expect(page.getByRole("alert")).toContainText(
    "2 of 3 files queued. Recorder.md",
  );
  await button("Clear selection").click();
  await expect(button("Find a pipeline")).toBeDisabled();
  await button("Use latest versions").click();
  await button("Wider coverage").click();
  const request = page.waitForRequest((r) => r.url().endsWith("/recommend"));
  await button("Find a pipeline").click();
  const study = (await request).postDataJSON();
  expect(study.documents).toHaveLength(3);
  expect(study.objective).toBe("recall");
  await expect(button("Save recommended pipeline")).toBeVisible({
    timeout: 45000,
  });
  await expect(files.locator("small")).toHaveCount(3);
  await expect(page.locator(".trial.winner")).toHaveCount(1);
  await page.locator(".study").screenshot({ path: "docs/screens/guided.png" });
  await button("Switch to light theme").click();
  await page.setViewportSize({ width: 390, height: 844 });
  const recall = page.locator(".trialHead span").nth(2);
  expect(await recall.evaluate((el) => el.clientHeight)).toBeLessThan(20);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  await page
    .locator(".autopilot")
    .screenshot({ path: ".data/guided-mobile.png" });
  await page.setViewportSize({ width: 1280, height: 800 });
  await button("Switch to dark theme").click();
  await files.getByRole("checkbox", { name: /Recorder/ }).uncheck();
  await expect(button("Save recommended pipeline")).toHaveCount(0);
  await files.getByRole("checkbox", { name: /Recorder/ }).check();
  await button("Review in Studio").click();
  await expect(page.locator(".sourcesbar .check input:checked")).toHaveCount(3);
  await expect(page.locator(".sourcesbar .check").first()).toBeVisible();
  await page.getByText("Suggested settings").click();
  await expect(page.locator(".recommend")).toContainText("RECALL");
  await button("Apply suggestion").click();
  await expect(page.locator(".sourcesbar .check input:checked")).toHaveCount(3);
  await button("Knowledge").click();
  await page.getByLabel("Pipeline name").fill("Handbook search");
  const saved = page.waitForRequest((r) => r.url().endsWith("/pipelines"));
  await button("Save recommended pipeline").click();
  expect((await saved).postDataJSON().documents.sort()).toEqual(
    study.documents.sort(),
  );
  await expect(button("Ask a question")).toBeVisible();
  await page.reload();
  await button("Ask a question").click();
  const message = page.getByLabel("Chat message");
  await message.fill("How long does express shipping take?");
  await message.press("Enter");
  await expect(page.locator(".chatText")).toContainText("two business days");
  await page.locator(".cite").first().click();
  await expect(page.getByRole("dialog").locator("mark")).toContainText(
    "two business days",
  );
  await button("Close passage").click();
  await message.fill("What about standard?");
  await button("Send message").click();
  await expect(page.locator(".chatText").last()).toContainText(
    "five business days",
  );
  await button("Helpful").last().click();
  await page.setViewportSize({ width: 1280, height: 1460 });
  await expect(page.getByText("Marked helpful")).toBeVisible();
  await page
    .locator(".chatShell")
    .screenshot({ path: "docs/screens/chat.png" });
  await page.reload();
  await page.getByLabel("Chat history").selectOption({ index: 1 });
  await expect(page.locator(".chatTurn")).toHaveCount(2);
  await expect(page.getByText("Marked helpful")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  await page
    .locator(".chatShell")
    .screenshot({ path: ".data/chat-mobile.png" });
  page.once("dialog", (dialog) => dialog.accept());
  await button("Delete chat").click();
  await expect(page.locator(".chatTurn")).toHaveCount(0);
  await page.setViewportSize({ width: 1280, height: 800 });
  await button("Knowledge").click();
  await button("Compare versions").click();
  await expect(page.getByRole("checkbox", { checked: true })).toHaveCount(1);
  const input = page.getByPlaceholder("Ask your documents a question");
  await input.fill("How long does express shipping take?");
  await button("Run query").click();
  const first = page.locator(".pair details").first();
  await expect(first.locator("pre")).toBeVisible();
  await expect(first.locator("pre")).toContainText("two business days");
  await first.locator("summary").press("Enter");
  await expect(first.locator("pre")).toBeHidden();
  await input.fill("What is the return window?");
  await expect(page.locator(".queryAnswer")).toHaveCount(0);
});
