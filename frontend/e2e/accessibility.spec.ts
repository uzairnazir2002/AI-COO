import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const rules = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const publicPages = ["/", "/auth/login", "/auth/register"];
const appPages = [
  "/app/dashboard",
  "/app/assistant",
  "/app/alerts",
  "/app/transactions",
  "/app/budgets",
  "/app/forecast",
  "/app/inventory",
  "/app/reports",
  "/app/settings",
  "/app/activity",
  "/app/workforce",
  "/app/workforce/employees",
  "/app/workforce/attendance",
  "/app/workforce/leave",
  "/app/workforce/payroll",
  "/app/workforce/hr",
  "/app/workforce/communications",
];

async function problemsOn(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("[data-loading], .animate-pulse")).toHaveCount(0, { timeout: 30_000 });
  await page.waitForTimeout(700); // panels fade in
  const { violations } = await new AxeBuilder({ page }).withTags(rules).analyze();
  return violations.flatMap((v) => v.nodes.map((n) => `${path} ${v.id}: ${n.target.join(" ")} ${n.failureSummary?.split("\n")[1]?.trim() ?? ""}`));
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`no accessibility problems in ${colorScheme} colours`, async ({ browser }) => {
    const context = await browser.newContext({ colorScheme, reducedMotion: "reduce" });
    const page = await context.newPage();
    const problems: string[] = [];
    for (const path of publicPages) problems.push(...(await problemsOn(page, path)));
    await page.goto("/demo");
    await expect(page.getByRole("heading", { name: "Today" })).toBeVisible({ timeout: 30_000 });
    for (const path of appPages) problems.push(...(await problemsOn(page, path)));
    expect(problems).toEqual([]);
    await context.close();
  });
}
