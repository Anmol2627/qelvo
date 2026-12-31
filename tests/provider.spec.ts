import { test, expect } from "@playwright/test";
test("project model answers on the canvas and writes checked Lab questions", async ({
  page,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.goto("/#signup");
  await page.getByLabel("Email").fill("model@example.org");
  await page
    .getByLabel("Password", { exact: false })
    .fill("provider-browser-test");
  await button("Create account").click();
  await page.getByLabel("Workspace name").fill("AI preview");
  await button("Create workspace").click();
  await page.getByLabel("Project name").fill("Provider sample");
  await button("Create project").click();
  await button("Add sample").click();
  await expect(button("Inspect")).toBeVisible();
  await button("Settings").click();
  await page
    .getByRole("combobox", { name: "Provider", exact: true })
    .selectOption("Groq");
  await page.getByLabel("API key", { exact: true }).fill("fixture-model-key");
  await page.getByLabel(/I consent/).check();
  await button("Test & connect").click();
  await expect(button("Disconnect")).toBeVisible();
  await button("Studio").click();
  await button("Expand canvas").click();
  await expect(page.getByLabel("Canvas answer model")).toHaveValue("0");
  await page
    .getByLabel("Test question")
    .fill("How long does standard shipping take?");
  await button("Ask Groq").click();
  await expect(page.getByText("Simulated shipping answer [1].")).toBeVisible();
  await page.getByLabel("Canvas answer model").selectOption("-1");
  await expect(button("Test draft")).toBeVisible();
  await button("Exit fullscreen").click();
  await button("Save & index").click();
  await expect(button("Inspect chunks")).toBeVisible({ timeout: 30000 });
  await button("Chat").click();
  await page.getByLabel("Chat answer model").selectOption("Groq/test-model");
  await expect(button("Summarize excerpts")).toBeDisabled();
  await page.getByLabel(/Allow Groq/).check();
  await button("Summarize excerpts").click();
  await expect(page.locator(".chatText")).toContainText(
    "Support guide summary",
  );
  await button("Unsupported claim").click();
  await expect(page.getByText("Flagged as unsupported")).toBeVisible();
  await button("Lab").click();
  await expect(button("Generate questions")).toBeDisabled();
  await page.getByLabel(/Send up to/).check();
  await button("Generate questions").click();
  await expect(
    page.getByText("How quickly will standard delivery arrive?"),
  ).toBeVisible();
  await expect(page.getByText(/Some model answers failed/)).toBeVisible();
  await expect(button("Generate questions")).toBeDisabled();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
});
