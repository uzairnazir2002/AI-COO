import path from "node:path";

import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures/auth";

const apiBase = process.env.E2E_API_URL || "http://localhost:8000/api/v1";

async function chooseSelectOptionByTestId(page: Page, testId: string, option: string) {
  await page.getByTestId(testId).click();
  await page.getByRole("option", { name: option }).click();
}

async function clickCsvAction(page: Page, testId: string) {
  const button = page.getByTestId(testId);
  await button.scrollIntoViewIfNeeded();
  await expect(button).toBeEnabled();
  await button.evaluate((el) => (el as HTMLButtonElement).click());
}

async function setExperienceTierToAdvanced(page: Page) {
  await page.getByRole("button", { name: "Profile menu" }).click();
  await page.getByTestId("profile-tier-select").click();
  await page.getByRole("option", { name: "Advanced" }).click();
  await expect(page.getByTestId("profile-tier-select")).toContainText("Advanced");
  await page.keyboard.press("Escape");
}

test("transactions csv mapping required-field guard disables import actions", async ({ page, authenticatedPage }) => {
  await authenticatedPage;
  await page.goto("/app/transactions");
  await expect(page.locator("h1", { hasText: "Money" })).toBeVisible();

  await page.getByRole("button", { name: "Import a file" }).click();
  const csvPath = path.resolve(process.cwd(), "..", "shared", "demo", "transactions_6months.csv");
  await page.getByTestId("csv-file-input").setInputFiles(csvPath);
  await expect(page.getByTestId("csv-step-status")).toContainText(/Step (2|3):/);
  await expect(page.getByText("Which column is what?")).toBeVisible();
  await expect(page.getByTestId("csv-action-footer")).toBeVisible();

  await chooseSelectOptionByTestId(page, "csv-map-date", "Not in my file");
  await expect(page.getByText(/Choose a column for: Date/)).toBeVisible();
  await expect(page.getByTestId("csv-preview-button")).toBeDisabled();
  await expect(page.getByTestId("csv-confirm-button")).toBeDisabled();
});

test("guided onboarding rail appears for a fresh organization", async ({ page, authenticatedPage, authSession }) => {
  await authenticatedPage;
  test.skip(authSession.authMode !== "bearer", "Onboarding rail bootstrap helper currently uses bearer-mode org creation.");

  const createOrg = await page.request.post(`${apiBase}/organizations`, {
    data: { name: `Onboarding ${authSession.namespace}` },
    headers: { Authorization: `Bearer ${authSession.accessToken}` },
  });
  expect(createOrg.ok(), await createOrg.text()).toBeTruthy();
  const created = (await createOrg.json()) as { org_id: string };

  await page.evaluate((orgId: string) => {
    localStorage.setItem(
      "ai-coo-app-store",
      JSON.stringify({
        state: { selectedOrgId: orgId },
        version: 0,
      }),
    );
    document.cookie = `ai_coo_selected_org=${orgId}; path=/; max-age=31536000; SameSite=Lax`;
  }, created.org_id);

  await page.goto("/app/dashboard");
  await expect(page.getByTestId("onboarding-progress-rail")).toBeVisible();
  await expect(page.getByTestId("onboarding-progress-next")).toBeVisible();
});

test("transactions bulk remap success path updates category and shows toast", async ({ page, authenticatedPage, authSession }) => {
  await authenticatedPage;
  await page.goto("/app/transactions");
  await expect(page.locator("h1", { hasText: "Money" })).toBeVisible();

  const fromCategory = `From-${authSession.namespace}`;
  const toCategory = `To-${authSession.namespace}`;

  await page.getByRole("button", { name: "Add transaction" }).first().click();
  let addDialog = page.getByRole("dialog");
  await addDialog.getByPlaceholder("0.00").fill("101.00");
  await addDialog.getByPlaceholder("For example Rent").fill(fromCategory);
  await addDialog.getByRole("button", { name: /^Add$/ }).click();
  await expect(page.getByText("Transaction added")).toBeVisible();
  await expect(addDialog).toBeHidden({ timeout: 10000 });

  await page.getByRole("button", { name: "Add transaction" }).first().click();
  addDialog = page.getByRole("dialog");
  await addDialog.getByPlaceholder("0.00").fill("102.00");
  await addDialog.getByPlaceholder("For example Rent").fill(fromCategory);
  await addDialog.getByRole("button", { name: /^Add$/ }).click();
  await expect(page.getByText("Transaction added").first()).toBeVisible();
  await expect(addDialog).toBeHidden({ timeout: 10000 });

  const fromInput = page.getByTestId("bulk-remap-from-category");
  const toInput = page.getByTestId("bulk-remap-to-category");
  const submit = page.getByTestId("bulk-remap-submit");

  await page.getByText("Rename a category").click();
  await fromInput.fill(fromCategory);
  await toInput.fill(toCategory);
  await expect(fromInput).toHaveValue(fromCategory);
  await expect(toInput).toHaveValue(toCategory);
  await expect(submit).toBeEnabled({ timeout: 15000 });

  const remapResponsePromise = page.waitForResponse(
    (res) => res.url().includes("/api/v1/transactions/bulk/remap-category") && res.request().method() === "POST",
  );
  await submit.click();
  const remapResponse = await remapResponsePromise;
  const remapBody = await remapResponse.text();
  expect(remapResponse.status(), remapBody).toBe(200);

  await expect(page.getByText("Category renamed")).toBeVisible();
  await expect(page.getByText(/\d+ rows were changed/)).toBeVisible();
});

test("forecast inline override supports dirty state, save and reset", async ({ page, authenticatedPage }) => {
  await authenticatedPage;

  const csvPath = path.resolve(process.cwd(), "..", "shared", "demo", "transactions_6months.csv");
  await page.goto("/app/transactions");
  await page.getByRole("button", { name: "Import a file" }).click();
  await page.getByTestId("csv-file-input").setInputFiles(csvPath);
  await clickCsvAction(page, "csv-preview-button");
  await clickCsvAction(page, "csv-confirm-button");
  await expect(page.getByText("File imported")).toBeVisible();

  await setExperienceTierToAdvanced(page);

  // By menu: a full page load would bring back the sign-in fixture's saved state, which is Simple mode.
  await page.locator('a[href="/app/forecast"]').first().click();
  await expect(page.locator("h1", { hasText: "Forecast" })).toBeVisible();
  await expect(page.getByTestId("forecast-explanation")).toBeVisible();
  await page.getByRole("tab", { name: "What if" }).click();
  await expect(page.getByTestId("what-if-cash")).toBeVisible();
  await page.getByRole("tab", { name: "Your figures" }).click();

  const revenueInput = page.locator('[data-testid^="forecast-override-revenue-"]').first();
  await expect(revenueInput).toBeVisible();
  const revenueTestId = await revenueInput.getAttribute("data-testid");
  expect(revenueTestId).toBeTruthy();
  const month = revenueTestId!.replace("forecast-override-revenue-", "");

  await revenueInput.fill("12345");
  await page.getByTestId(`forecast-reset-${month}`).click();
  await expect(revenueInput).toHaveValue("");
  await expect(page.getByTestId(`forecast-save-${month}`)).toHaveCount(0);

  const expenseInput = page.getByTestId(`forecast-override-expense-${month}`);
  await expenseInput.fill("54321");

  await page.getByTestId(`forecast-save-${month}`).click();
  await expect(page.getByText(/^Your figures for .* are saved$/)).toBeVisible();
  await expect(page.getByTestId(`forecast-save-${month}`)).toHaveCount(0);

  // The figure is stored on the server, so it is still there after a reload and can be removed.
  await page.reload();
  await page.getByRole("tab", { name: "Your figures" }).click();
  await expect(page.getByText(/54,321/).first()).toBeVisible();
  await page.getByTestId(`forecast-use-calculated-${month}`).click();
  await expect(page.getByTestId(`forecast-use-calculated-${month}`)).toHaveCount(0);
  await expect(page.getByText(/54,321/)).toHaveCount(0);
});

test("rbac smoke: viewer-style UI does not expose add transaction action", async ({ page, authenticatedPage }) => {
  await authenticatedPage;
  await page.route("**/api/v1/auth/me", async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    json.orgs = json.orgs.map((org: { org_id: string; name: string }) => ({ ...org, role: "VIEWER" }));
    await route.fulfill({ response, json });
  });
  await page.goto("/app/transactions");
  await expect(page.getByText("You can look at everything here. An owner or editor can add or change it.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Add transaction" })).toHaveCount(0);

  await page.goto("/app/settings");
  await page.getByRole("tab", { name: "Who can sign in", exact: true }).click();
  await expect(page.getByText("Only an owner can see and invite people.")).toBeVisible();
  await expect(page.getByPlaceholder("name@example.com")).toHaveCount(0);
});
