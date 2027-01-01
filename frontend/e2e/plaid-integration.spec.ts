import { test, expect } from "./fixtures/auth";

const livePlaid = process.env.E2E_PLAID_SANDBOX === "1";
const publicToken = process.env.E2E_PLAID_PUBLIC_TOKEN || "";

test.describe("Plaid integration flow", () => {
  test.skip(!livePlaid || !publicToken, "Set E2E_PLAID_SANDBOX=1 and E2E_PLAID_PUBLIC_TOKEN");

  test("connects bank via public token and enqueues sync", async ({ page, authenticatedPage }) => {
    void authenticatedPage;
    // The token form is for testers, so it shows only with "Advanced" switched on.
    await page.goto("/app/settings");
    await page.getByRole("button", { name: "Profile menu" }).click();
    await page.getByTestId("profile-tier-select").click();
    await page.getByRole("option", { name: "Advanced" }).click();
    await page.keyboard.press("Escape");
    await page.getByRole("tab", { name: "Connections", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Bank", exact: true })).toBeVisible();

    // In sandbox automation mode, use manual fallback exchange path directly
    // to avoid external Plaid iframe overlay interfering with in-app controls.
    await page.getByText("For testers: connect with a token").click();
    await page.getByPlaceholder("Public token").fill(publicToken);
    await page.getByRole("button", { name: "Connect with this token" }).click();

    await expect(page.getByText("Bank connected")).toBeVisible();
    await expect(page.getByRole("button", { name: "Update now" }).first()).toBeVisible();
    await page.getByRole("button", { name: "Update now" }).first().click();
    await expect(page.getByText("Getting the newest payments")).toBeVisible();
  });
});
