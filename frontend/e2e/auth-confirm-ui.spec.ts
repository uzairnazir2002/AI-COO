import { expect, test } from "@playwright/test";

const apiBase = process.env.E2E_API_URL || "http://localhost:8000/api/v1";

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

test.describe("auth confirm page (UI)", () => {
  test("shows activation form and surfaces error for bogus token", async ({ page }) => {
    await page.goto("/auth/confirm");
    await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
    await page.getByText("I have a long code from a link").click();
    await page.getByLabel("Code from the link").fill("e2e-invalid-token-not-real");
    await page.getByRole("button", { name: "Confirm", exact: true }).click();
    await expect(page.locator(".text-danger").first()).toBeVisible({ timeout: 30_000 });
  });

  test("happy path: register → dev token → confirm UI → login", async ({ page, request }, testInfo) => {
    const probe = await request.get(`${apiBase}/auth/dev/confirmation-token`, {
      params: { email: "e2e-probe@example.com" },
    });
    test.skip(probe.status() === 404, "dev confirmation token route unavailable (non-development backend)");

    const ns = `${Date.now()}-w${testInfo.workerIndex}`;
    const email = `e2e_confirm_ui_${ns}@example.com`;
    const password = "Password123!";

    const reg = await request.post(`${apiBase}/auth/register`, { data: { email, password } });
    expect(reg.ok(), await reg.text()).toBeTruthy();

    let token: string | null = null;
    for (let i = 0; i < 30; i += 1) {
      const tr = await request.get(`${apiBase}/auth/dev/confirmation-token`, { params: { email } });
      expect(tr.ok(), await tr.text()).toBeTruthy();
      const body = (await tr.json()) as { token?: string | null; found?: boolean };
      if (body.found && body.token) {
        token = body.token;
        break;
      }
      await delay(400);
    }
    expect(token, "confirmation token not found in dev outbox after register").toBeTruthy();

    await page.goto("/auth/confirm", { waitUntil: "networkidle" });
    await page.getByText("I have a long code from a link").click();
    await page.getByLabel("Code from the link").fill(token!);
    await Promise.all([
      page.waitForURL(/\/auth\/login/, { timeout: 60_000, waitUntil: "domcontentloaded" }),
      page.getByRole("button", { name: "Confirm", exact: true }).click(),
    ]);

    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: /Sign in/i }).click();
    await page.waitForURL(/\/app\/(dashboard|orgs)/, { timeout: 30_000 });
  });

  test("signing up twice still works, with the latest password", async ({ page, request }, testInfo) => {
    const health = (await (await request.get(`${apiBase}/health`)).json()) as { emails_off?: boolean };
    test.skip(!health.emails_off, "this backend sends real emails");
    const email = `e2e_twice_${Date.now()}-w${testInfo.workerIndex}@example.com`;
    const signUp = async (password: string) => {
      await page.goto("/auth/register");
      await page.getByLabel("Email").fill(email);
      await page.getByLabel("Password").fill(password);
      await page.getByRole("button", { name: "Create account" }).click();
      await page.waitForURL(/\/auth\/confirm\?email=/);
      await expect(page.getByText("sends no emails")).toBeVisible();
    };
    const signIn = async (password: string) => {
      await page.getByLabel("Email").fill(email);
      await page.getByLabel("Password").fill(password);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
    };

    await signUp("First-password1");
    await page.goto("/auth/login");
    await signIn("First-password1");
    await expect(page.getByRole("link", { name: "Enter your code" })).toBeVisible();

    await signUp("Second-password2");
    await page.getByRole("button", { name: "Use this code" }).click();
    await page.getByRole("button", { name: "Confirm", exact: true }).click();
    await page.waitForURL(/\/auth\/login/);
    await signIn("Second-password2");
    await page.waitForURL(/\/app\/orgs/);
  });
});
