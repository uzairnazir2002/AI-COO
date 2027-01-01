import { expect, test } from "./fixtures/auth";

test("alerts actions: open feed allows dismiss (owner/editor)", async ({ page, authenticatedPage }) => {
  await authenticatedPage;
  await page.goto("/app/alerts", { waitUntil: "domcontentloaded" });
  await expect(page.locator("h1", { hasText: "Alerts" })).toBeVisible();

  const quiet = page.getByRole("heading", { name: "Nothing needs you right now" });
  const row = page.getByTestId("alert-row").first();
  await expect(row.or(quiet)).toBeVisible();
  test.skip(await quiet.isVisible(), "No alerts available to dismiss in this environment.");

  await row.getByRole("button").first().click();
  await page.getByTestId("detail-drawer").getByRole("button", { name: "Dismiss" }).click();
  await expect(row.or(quiet)).toBeVisible();
  await page.getByRole("tab", { name: "Dismissed" }).click();
  await expect(page.getByTestId("alert-row").first()).toBeVisible({ timeout: 30_000 });
});
