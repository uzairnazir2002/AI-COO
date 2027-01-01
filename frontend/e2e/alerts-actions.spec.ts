import { expect, test } from "@playwright/test";

// The demo business always has alerts, so this never depends on what other tests created.
test("an alert can be dismissed and moves to Dismissed", async ({ page }) => {
  await page.goto("/demo");
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible({ timeout: 30_000 });
  await page.goto("/app/alerts");
  const row = page.getByTestId("alert-row").filter({ hasText: "Marketing is over budget" });
  await row.click();
  await page.getByTestId("detail-drawer").getByRole("button", { name: "Dismiss" }).click();
  await expect(row).toHaveCount(0);
  await page.getByRole("tab", { name: "Dismissed" }).click();
  await expect(row).toHaveCount(1, { timeout: 30_000 });
});
