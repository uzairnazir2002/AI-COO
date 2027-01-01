import path from "node:path";

import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures/auth";

async function clickCsvAction(page: Page, testId: string) {
  const button = page.getByTestId(testId);
  await button.scrollIntoViewIfNeeded();
  await expect(button).toBeEnabled();
  await button.evaluate((el) => (el as HTMLButtonElement).click());
}

test("full app flow: auth fixture -> dashboard -> transactions -> reports", async ({ page, authSession, authenticatedPage }) => {
  test.setTimeout(300_000);
  await authenticatedPage;
  await expect(page.locator("h1", { hasText: "Today" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "No money in or out in these dates" })).toBeVisible();

  await page.goto("/app/transactions");
  await expect(page.locator("h1", { hasText: "Money" })).toBeVisible();
  await expect(page.getByTestId("saved-view-selector")).toBeVisible();
  await expect(page.getByTestId("column-visibility-menu")).toBeVisible();

  await page.getByRole("button", { name: "Add transaction" }).first().click();
  const addDialog = page.getByRole("dialog");
  await addDialog.getByPlaceholder("0.00").fill("1500.00");
  await addDialog.getByPlaceholder("For example Rent").fill("Sales");
  await addDialog.getByRole("button", { name: /^Add$/ }).click();
  await expect(page.getByText("Transaction added")).toBeVisible();

  const csvPath = path.resolve(process.cwd(), "..", "shared", "demo", "transactions_6months.csv");
  await page.getByRole("button", { name: "Import a file" }).click();
  await page.getByTestId("csv-file-input").setInputFiles(csvPath);
  await expect(page.getByTestId("csv-step-status")).toContainText(/Step (2|3):/);
  await clickCsvAction(page, "csv-preview-button");
  await expect(page.getByText(/\d+ rows found/)).toBeVisible();
  await clickCsvAction(page, "csv-confirm-button");
  await expect(page.getByText("File imported")).toBeVisible();
  await page.getByRole("cell", { name: "Sales", exact: true }).first().click();
  await expect(page.getByRole("heading", { name: "Transaction detail" })).toBeVisible();

  await page.goto("/app/dashboard");
  await expect(page.getByRole("heading", { name: "Money in and out" })).toBeVisible();

  await page.goto("/app/alerts");
  await expect(page.locator("h1", { hasText: "Alerts" })).toBeVisible();
  await expect(page.getByTestId("alert-row").first().or(page.getByRole("heading", { name: "Nothing needs you right now" }))).toBeVisible();

  await page.goto("/app/forecast");
  await expect(page.locator("h1", { hasText: "Forecast" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /^At this pace|^No income or costs in your last full months/ })).toBeVisible();

  await page.goto("/app/reports");
  await expect(page.locator("h1", { hasText: "Reports" })).toBeVisible();
  await page.getByRole("button", { name: "Make a report" }).first().click();
  await expect(page.getByRole("heading", { name: "Make a weekly report" })).toBeVisible();
  await page.getByRole("button", { name: "Make report", exact: true }).click();
  const report = page.getByTestId("report-row").first();
  await expect(report).toBeVisible({ timeout: 90_000 });
  const download = page.waitForResponse((res) => res.url().includes("/download") && res.request().method() === "GET");
  await report.getByRole("button", { name: /Open/ }).click();
  expect((await download).ok()).toBeTruthy();

  const seededEmail = process.env.E2E_USER_EMAIL;
  const isSeededSession = Boolean(seededEmail && authSession.email === seededEmail);
  if (isSeededSession) {
    expect(authSession.email).toBe(seededEmail);
  } else {
    expect(authSession.email).toContain(authSession.namespace);
  }
  expect(authSession.orgId).toBeTruthy();
});
