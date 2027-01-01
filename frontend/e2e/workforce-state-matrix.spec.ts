import { expect, test } from "./fixtures/auth";

const routes = [
  { path: "/app/workforce/employees", errorTitle: /Employees could not be loaded/i, emptyHint: /No employees/i },
  { path: "/app/workforce/attendance", errorTitle: /Attendance could not be loaded/i, emptyHint: /Nothing for this day/i },
  { path: "/app/workforce/leave", errorTitle: /Leave could not be loaded/i, emptyHint: /Nothing to approve|Nothing for this month/i },
  { path: "/app/workforce/payroll", errorTitle: /Payroll could not be loaded/i, emptyHint: /Choose a period/i },
  { path: "/app/workforce/communications", errorTitle: /Announcements could not be loaded/i, emptyHint: /No announcements/i },
  { path: "/app/workforce/hr", errorTitle: /This page could not be loaded/i, emptyHint: /No rules|Nothing on the list|No documents/i },
];

test.describe("workforce state matrix", () => {
  test("route error states render when workforce API fails", async ({ page, authenticatedPage }) => {
    await authenticatedPage;
    await page.route("**/api/v1/workforce/**", async (route) => {
      if (route.request().method() === "GET") {
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ detail: "forced error for state test" }),
        });
        return;
      }
      await route.continue();
    });

    for (const routeCase of routes) {
      await page.goto(routeCase.path);
      await expect(page.getByRole("heading", { name: routeCase.errorTitle })).toBeVisible();
      await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
    }
  });

  test("viewer sees permission-limited states on mutate surfaces", async ({ page, authenticatedPage, authSession }) => {
    await authenticatedPage;
    const apiBase = process.env.E2E_API_URL || "http://localhost:8000/api/v1";
    const meRes = await page.request.get(`${apiBase}/auth/me`, {
      headers: authSession.accessToken ? { Authorization: `Bearer ${authSession.accessToken}` } : undefined,
    });
    expect(meRes.ok(), await meRes.text()).toBeTruthy();
    const mePayload = (await meRes.json()) as { orgs: Array<{ org_id: string; role: string; name: string }> } & Record<string, unknown>;
    mePayload.orgs = (mePayload.orgs || []).map((org) => (org.org_id === authSession.orgId ? { ...org, role: "VIEWER" } : org));

    await page.route("**/api/v1/auth/me", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(mePayload),
      });
    });

    const mutateRoutes: Array<{ path: string; marker: RegExp }> = [
      { path: "/app/workforce/attendance", marker: /only an owner or editor can/i },
      { path: "/app/workforce/leave", marker: /only an owner or editor can/i },
      { path: "/app/workforce/payroll", marker: /only an owner or editor can/i },
      { path: "/app/workforce/communications", marker: /Only an owner or editor can/i },
      { path: "/app/workforce/hr", marker: /only an owner or editor can/i },
    ];
    for (const routeCase of mutateRoutes) {
      await page.goto(routeCase.path);
      await expect(page.getByText(routeCase.marker).first(), `permission state missing on ${routeCase.path}`).toBeVisible();
    }
  });
});
