import { expect, test } from "./fixtures/auth";

test("transaction mutation queues an alert refresh and yields persisted budget-threshold alert", async ({ page, authenticatedPage }) => {
  await authenticatedPage;
  const category = `Ops-${Date.now()}`;

  await page.goto("/app/budgets");
  await page.getByRole("button", { name: "Add a budget" }).first().click();
  await page.getByPlaceholder("For example Fuel").fill(category);
  await page.getByRole("dialog").getByPlaceholder("0.00").fill("100");
  await page.getByRole("button", { name: "Save budget" }).click();
  await expect(page.getByText("Budget saved")).toBeVisible();

  await page.goto("/app/transactions");
  await page.getByRole("button", { name: "Add transaction" }).first().click();
  const addDialog = page.getByRole("dialog");
  await addDialog.getByPlaceholder("0.00").fill("170");
  await addDialog.getByPlaceholder("For example Rent").fill(category);
  await addDialog.getByRole("button", { name: /^Add$/ }).click();
  await expect(page.getByText("Transaction added")).toBeVisible();

  await page.goto("/app/activity");
  await expect(page.getByRole("heading", { name: "System", exact: true })).toBeVisible();
  await page.goto("/app/admin-console");
  await expect(page.getByRole("heading", { name: "Admin Console", exact: true })).toBeVisible();
  await expect(page.getByText("recalc_alerts")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Queue analytics recompute" }).click();
  await expect(page.getByText("Analytics recompute queued")).toBeVisible();

  await page.goto("/app/alerts");
  await expect(page.getByRole("heading", { name: "Alerts", exact: true })).toBeVisible();
  await expect(page.getByText(`${category} is over budget`)).toBeVisible({ timeout: 60_000 });
});
