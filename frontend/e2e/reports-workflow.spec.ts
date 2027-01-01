import { expect, test } from "./fixtures/auth";

test("reports workflow: generate and surface recent jobs", async ({ page, authenticatedPage }) => {
  test.setTimeout(240_000);
  await authenticatedPage;

  await page.goto("/app/reports", { waitUntil: "domcontentloaded" });
  await expect(page.locator("h1", { hasText: "Reports" })).toBeVisible();

  await page.getByRole("button", { name: "Make a report" }).first().click();
  await expect(page.getByRole("heading", { name: "Make a weekly report" })).toBeVisible();
  await page.getByRole("button", { name: "Make report", exact: true }).click();
  const report = page.getByTestId("report-row").first();
  await expect(report).toBeVisible({ timeout: 90_000 });
  const download = page.waitForResponse((res) => res.url().includes("/download") && res.request().method() === "GET");
  await report.getByRole("button", { name: /Open/ }).click();
  expect((await download).ok()).toBeTruthy();
});
