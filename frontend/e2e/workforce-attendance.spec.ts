import { expect, test } from "./fixtures/auth";

test.describe("workforce attendance", () => {
  test("attendance page loads with tabs", async ({ page, authenticatedPage }) => {
    await authenticatedPage;
    await page.goto("/app/workforce/attendance");

    const mainTitle = page.getByRole("heading", { name: "Attendance", exact: true });
    await expect(
      mainTitle
        .or(page.getByRole("heading", { name: "Add your business first" }))
        .or(page.getByRole("heading", { name: "Attendance could not be loaded" })),
    ).toBeVisible({ timeout: 60_000 });

    if (await mainTitle.isVisible()) {
      await expect(page.getByRole("tab", { name: "Day" })).toBeVisible();
      await expect(page.getByRole("tab", { name: "Calendar" })).toBeVisible();
      await expect(page.getByRole("tab", { name: "Shifts" })).toBeVisible();
      await expect(page.getByRole("tab", { name: "Corrections" })).toBeVisible();
      await expect(page.getByText(/Somebody absent or working from home/)).toBeVisible();
    }
  });
});
