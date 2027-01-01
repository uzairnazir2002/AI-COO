import { e2eAuthenticatedPost, expect, test } from "./fixtures/auth";

const apiBase = process.env.E2E_API_URL || "http://localhost:8000/api/v1";

const timeZone = "Asia/Karachi";

/** The 10th of a month, counted from the month it is now where the business is (-1 is last month). */
function tenthOfMonth(offset: number) {
  const [year, month] = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit" })
    .format(new Date())
    .split("-")
    .map(Number);
  return new Date(Date.UTC(year, month - 1 + offset, 10)).toISOString().slice(0, 10);
}

test("numbers follow the business currency and show how they were calculated", async ({
  page,
  authenticatedPage,
  authSession,
}) => {
  await authenticatedPage;
  const orgName = `Numbers ${Date.now()}`;
  const created = await e2eAuthenticatedPost(page, `${apiBase}/organizations`, { name: orgName }, authSession);
  expect(created.ok(), await created.text()).toBeTruthy();
  const { org_id: orgId } = (await created.json()) as { org_id: string };
  const newOrg = { ...authSession, orgId };

  // Two finished months, each losing 1,000.50.
  for (const offset of [-2, -1]) {
    for (const [type, category, amount] of [
      ["REVENUE", "Sales", "4000.00"],
      ["EXPENSE", "Rent", "5000.50"],
    ]) {
      const res = await e2eAuthenticatedPost(
        page,
        `${apiBase}/transactions`,
        { org_id: orgId, date: tenthOfMonth(offset), type, category, amount, vendor: null, notes: null },
        newOrg,
      );
      expect(res.ok(), await res.text()).toBeTruthy();
    }
  }

  // The sign-in fixture picks its own business on every page load; pick the new one after it.
  await page.addInitScript((id) => {
    const saved = JSON.parse(localStorage.getItem("ai-coo-app-store") || "{}");
    localStorage.setItem("ai-coo-app-store", JSON.stringify({ ...saved, state: { ...saved.state, selectedOrgId: id } }));
    document.cookie = `ai_coo_selected_org=${id}; path=/; SameSite=Lax`;
  }, orgId);

  await page.goto("/app/settings");
  await page.getByLabel(/^Starting cash/).fill("10000");
  await page.getByLabel(/^Currency/).selectOption("PKR");
  await page.getByLabel(/^Time zone/).selectOption(timeZone);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Settings saved").first()).toBeVisible();

  // Cash 10,000 - 2 x 1,000.50 = 7,999. Burn 1,000.50 a month, so 7,999 / 1,000.50 x 30 = 240 days.
  await page.goto("/app/dashboard");
  await expect(page.getByText(/PKR\s7,999/).first()).toBeVisible();
  await expect(page.getByText("240 days").first()).toBeVisible();

  await page.getByRole("button", { name: /^How long cash lasts/ }).first().click();
  const drawer = page.getByTestId("detail-drawer");
  await expect(drawer.getByText("How it is calculated")).toBeVisible();
  await expect(drawer.getByText(/PKR\s7,999/)).toBeVisible();
  // Browsers hide the paisa of rupees unless told not to.
  await expect(drawer.getByText(/PKR\s1,000\.50/)).toBeVisible();

  await page.goto("/app/forecast");
  await expect(page.getByTestId("forecast-explanation").getByText(/PKR\s5,000\.50/)).toBeVisible();
});
