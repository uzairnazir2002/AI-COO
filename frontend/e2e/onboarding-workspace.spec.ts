import { expect, test } from "./fixtures/auth";

test("onboarding workspace loads after auth", async ({ page, authenticatedPage }) => {
  await authenticatedPage;
  await page.goto("/app/onboarding");
  await expect(page.getByRole("heading", { name: "Get started" })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("main").getByText(/Three steps to set up/)).toBeVisible();
});
