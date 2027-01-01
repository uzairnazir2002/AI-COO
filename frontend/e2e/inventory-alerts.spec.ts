import { expect, test } from "./fixtures/auth";

test("inventory flow: mutate stock, queue refresh, and surface persisted stockout alert", async ({ page, authenticatedPage }) => {
  await authenticatedPage;
  const name = `Cleaner ${Date.now()}`;

  await page.goto("/app/inventory");
  await expect(page.getByRole("heading", { name: "Stock", exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Add an item" }).first().click();
  let dialog = page.getByRole("dialog");
  await dialog.getByPlaceholder("For example Floor cleaner 5L").fill(name);
  await dialog.getByPlaceholder("For example FC-01").fill(`C-${Date.now()}`);
  await dialog.getByLabel("How many do you have now?").fill("40");
  await dialog.getByLabel("What does one cost?").fill("4");
  await dialog.getByLabel("Warn me when fewer than this are left").fill("10");
  await dialog.getByRole("button", { name: /^(Add|Save)/ }).click();
  await expect(page.getByText("Item added", { exact: true })).toBeVisible();

  const row = page.getByTestId("stock-row").filter({ hasText: name });
  await expect(row).toContainText("40 left");
  await row.click();
  await page.getByRole("button", { name: "Change stock" }).click();
  dialog = page.getByRole("dialog").filter({ hasText: `Change stock of ${name}` });
  await dialog.getByLabel("How many went out?").fill("35");
  await dialog.getByRole("button", { name: /^Save/ }).click();
  await expect(page.getByText("Stock updated")).toBeVisible();
  await expect(row).toContainText("5 left");

  await page.goto("/app/activity");
  await expect(page.getByRole("heading", { name: "System", exact: true })).toBeVisible({ timeout: 60_000 });
  await page.goto("/app/admin-console");
  await expect(page.getByRole("heading", { name: "Admin Console", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Queue analytics recompute" }).click();
  await expect(page.getByText("Analytics recompute queued")).toBeVisible();
  await expect(page.getByText("recalc_alerts")).toBeVisible({ timeout: 30_000 });

  await page.goto("/app/alerts");
  await expect(page.getByRole("heading", { name: "Alerts", exact: true })).toBeVisible();
  await expect(page.getByText(`${name} may run out soon`)).toBeVisible({ timeout: 60_000 });
});
