import { expect, test } from "./fixtures/auth";

test("budgets flow: create and version update", async ({ page, authenticatedPage }) => {
  await authenticatedPage;
  await page.goto("/app/budgets");

  await expect(page.locator("h1", { hasText: "Budgets" })).toBeVisible();

  const category = `Ops-${Date.now()}`;
  await page.getByRole("button", { name: "Add a budget" }).first().click();
  await page.getByPlaceholder("For example Fuel").fill(category);
  await page.getByRole("dialog").getByPlaceholder("0.00").fill("1200");
  await page.getByRole("button", { name: "Save budget" }).click();
  await expect(page.getByText("Budget saved")).toBeVisible();

  const row = page.getByTestId("budget-row").filter({ hasText: category });
  await expect(row).toContainText("$1,200");
  await row.getByRole("button", { name: `Change the ${category} budget` }).click();
  await page.getByRole("dialog").getByPlaceholder("0.00").fill("1400");
  await page.getByRole("button", { name: "Save budget" }).click();
  await expect(row).toContainText("$1,400");
});
