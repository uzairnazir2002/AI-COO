import { expect, test } from "./fixtures/auth";

test("dashboard shows budget variance KPIs and threshold alerts", async ({ page, authenticatedPage }) => {
  await authenticatedPage;

  await page.goto("/app/budgets");
  await page.getByRole("button", { name: "Add a budget" }).first().click();
  await page.getByPlaceholder("For example Fuel").fill("Ops");
  await page.getByRole("dialog").getByPlaceholder("0.00").fill("100");
  await page.getByRole("button", { name: "Save budget" }).click();
  await expect(page.getByText("Budget saved")).toBeVisible();

  await page.goto("/app/transactions");
  await page.getByRole("button", { name: "Add transaction" }).first().click();
  const addDialog = page.getByRole("dialog");
  await addDialog.getByPlaceholder("0.00").fill("160");
  await addDialog.getByPlaceholder("For example Rent").fill("Ops");
  await addDialog.getByRole("button", { name: /^Add$/ }).click();
  await expect(page.getByText("Transaction added")).toBeVisible();

  await page.goto("/app/admin-console");
  await expect(page.getByRole("heading", { name: "Admin Console", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Queue analytics recompute" }).click();
  await expect(page.getByText("Analytics recompute queued")).toBeVisible();

  await page.goto("/app/dashboard", { waitUntil: "domcontentloaded" });
  await expect(page.locator("h1", { hasText: "Today" })).toBeVisible({ timeout: 60_000 });

  await page.getByRole("button", { name: "Show budgets and team" }).click();
  await expect(page.getByTestId("budget-overview")).toContainText("Ops");
  await expect(page.getByTestId("budget-overview")).toContainText("$60.00 over");
});
