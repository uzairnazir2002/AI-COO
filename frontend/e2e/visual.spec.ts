import type { Page } from "@playwright/test";

import { expect, test } from "./fixtures/auth";

const themes = ["light", "dark"] as const;

async function applyTheme(page: Page, theme: (typeof themes)[number]) {
  await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
  await page.addInitScript((nextTheme: "light" | "dark") => {
    localStorage.setItem("theme", nextTheme);
    document.documentElement.classList.toggle("dark", nextTheme === "dark");
  }, theme);
}

async function pageReady(page: Page, title: string) {
  await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
  await expect(page.locator(".animate-pulse")).toHaveCount(0);
}

test.describe("visual regression", () => {
  test.skip(process.env.E2E_VISUAL !== "1", "Visual snapshots run only when E2E_VISUAL=1");

  for (const theme of themes) {
    test(`landing page snapshot (${theme})`, async ({ page }) => {
      await applyTheme(page, theme);
      await page.goto("/");
      await page.evaluate(async () => {
        for (let y = 0; y < document.body.scrollHeight; y += 500) {
          window.scrollTo(0, y);
          await new Promise((done) => setTimeout(done, 100));
        }
        window.scrollTo(0, 0);
      });
      await page.waitForLoadState("networkidle");
      await expect(page).toHaveScreenshot(`landing-${theme}.png`, { fullPage: true, animations: "disabled", maxDiffPixelRatio: 0.03 });
    });

    test(`dashboard snapshot (${theme})`, async ({ page, authenticatedPage }) => {
      await applyTheme(page, theme);
      await authenticatedPage;
      await page.goto("/app/dashboard");
      await pageReady(page, "Today");
      await expect(page).toHaveScreenshot(`dashboard-${theme}.png`, {
        fullPage: true,
        animations: "disabled",
        caret: "hide",
        maxDiffPixelRatio: 0.03,
        mask: [page.locator(".recharts-wrapper"), page.locator("pre"), page.locator("h1 + p")],
      });
    });

    test(`transactions snapshot (${theme})`, async ({ page, authenticatedPage }) => {
      await applyTheme(page, theme);
      await authenticatedPage;
      await page.goto("/app/transactions");
      await pageReady(page, "Money");
      await expect(page).toHaveScreenshot(`transactions-${theme}.png`, {
        fullPage: true,
        animations: "disabled",
        caret: "hide",
        maxDiffPixelRatio: 0.03,
        mask: [page.locator(".h-\\[520px\\]"), page.locator("input[type='date']")],
      });
    });

    test(`reports snapshot (${theme})`, async ({ page, authenticatedPage }) => {
      await applyTheme(page, theme);
      await authenticatedPage;
      await page.goto("/app/reports");
      await pageReady(page, "Reports");
      await expect(page).toHaveScreenshot(`reports-${theme}.png`, {
        fullPage: true,
        animations: "disabled",
        caret: "hide",
        maxDiffPixelRatio: 0.03,
        mask: [page.getByText(/^\w{3} \d+, \d{4} – /)],
      });
    });
  }
});
