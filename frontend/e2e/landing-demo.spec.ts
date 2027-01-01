import { expect, test } from "@playwright/test";

const notice = "Demo with made-up numbers.";

test.describe("landing page and one-click demo", () => {
  test("opens a private demo from the home page and keeps it on return", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Know how your business is doing");
    await page.getByRole("link", { name: "Try the live demo" }).first().click();
    await expect(page.getByRole("heading", { name: "Today" })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(notice)).toBeVisible();
    await expect(page.getByText("Marketing is over budget")).toBeVisible();

    const opened = await page.evaluate(() => document.cookie.match(/ai_coo_selected_org=([^;]+)/)?.[1]);
    await page.goto("/demo");
    await expect(page.getByRole("heading", { name: "Today" })).toBeVisible({ timeout: 30_000 });
    expect(await page.evaluate(() => document.cookie.match(/ai_coo_selected_org=([^;]+)/)?.[1])).toBe(opened);

    await page.getByRole("button", { name: "Profile menu" }).click();
    await expect(page.getByText("Demo visitor")).toBeVisible();
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Know how your business is doing");
  });

  test("says so when something is switched off in the demo", async ({ page }) => {
    await page.goto("/demo");
    await expect(page.getByText(notice)).toBeVisible({ timeout: 30_000 });
    await page.goto("/app/settings");
    await page.getByRole("tab", { name: "Who can sign in" }).click();
    await page.getByLabel("Email address").fill("someone@example.com");
    await page.getByRole("button", { name: "Invite", exact: true }).click();
    await expect(page.getByText("This is switched off in the demo.").first()).toBeVisible();
  });

  test("offers a new demo when the old one has ended", async ({ page }) => {
    await page.goto("/demo");
    await expect(page.getByText(notice)).toBeVisible({ timeout: 30_000 });
    await page.route(/\/api\/v1\/(?!auth\/demo)/, (route) =>
      route.fulfill({ status: 401, contentType: "application/json", body: '{"message":"This demo has ended."}' }),
    );
    await page.goto("/app/budgets");
    await expect(page.getByRole("heading", { name: "This demo has ended" })).toBeVisible();
    await page.unroute(/\/api\/v1\/(?!auth\/demo)/);
    await page.getByRole("button", { name: "Start a new demo" }).click();
    await expect(page.getByText("Marketing is over budget")).toBeVisible({ timeout: 30_000 });
  });

  test("explains what went wrong and lets the visitor try again", async ({ page }) => {
    await page.route("**/api/v1/auth/demo", (route) =>
      route.fulfill({ status: 503, contentType: "application/json", body: '{"message":"The demo is very busy right now."}' }),
    );
    await page.goto("/demo");
    await expect(page.getByText("The demo is very busy right now.")).toBeVisible();
    await page.unroute("**/api/v1/auth/demo");
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByText(notice)).toBeVisible({ timeout: 30_000 });
  });

  test("fits a phone", async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
    const page = await context.newPage();
    await page.goto("/");
    await expect(page.getByRole("link", { name: "Try the live demo" }).first()).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await context.close();
  });
});
