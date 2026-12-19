import { expect, test, type Page } from "@playwright/test";

test.use({ baseURL: process.env.TEST_BASE_URL ?? "http://127.0.0.1:3000" });

const dashboard = "Registrations & Bookings Monitor";
const cookieName = "jbn-admin-dashboard-session";

async function mockAdminApi(page: Page, { blockCookie = false, failBookings = false } = {}) {
  await page.route("**/api/admin/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const sessionPath = path === "/api/admin/session";
    const cookie = `${cookieName}=test-session`;
    const cookieOptions = "Path=/; HttpOnly; SameSite=Lax";
    const role = { role: "admin" };

    if (sessionPath && request.method() === "POST") {
      await route.fulfill({
        json: role,
        headers: blockCookie ? {} : { "Set-Cookie": `${cookie}; ${cookieOptions}; Max-Age=28800` },
      });
    } else if (!(await request.headerValue("cookie"))?.split("; ").includes(cookie)) {
      await route.fulfill({ status: 401, json: { error: "Unauthorized" } });
    } else if (sessionPath && request.method() === "DELETE") {
      await route.fulfill({ json: { ok: true }, headers: { "Set-Cookie": `${cookieName}=; ${cookieOptions}; Max-Age=0` } });
    } else if (sessionPath) {
      await route.fulfill({ json: role });
    } else if (path === "/api/admin/bookings") {
      if (failBookings) {
        failBookings = false;
        await route.fulfill({ status: 401, json: { error: "Unauthorized" } });
      } else {
        await route.fulfill({ json: { bookings: [] } });
      }
    } else {
      await route.fulfill({ json: { registrations: [], emails: [] } });
    }
  });
}

async function signIn(page: Page) {
  await page.goto("/admin");
  await page.getByLabel("Admin email").fill("admin@example.invalid");
  await page.getByLabel("Password", { exact: true }).fill("browser-test-input");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

test("admin stays signed in on reload and can log out", async ({ page }) => {
  await mockAdminApi(page, { failBookings: true });
  await signIn(page);
  await expect(page.getByRole("heading", { name: dashboard })).toBeVisible();
  await expect(page.getByText("Could not refresh admin data. Please try again.")).toBeVisible();

  await page.reload();
  await expect(page.getByRole("heading", { name: dashboard })).toBeVisible();
  await expect(page.getByText("Total Bookings", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Logout", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Admin Access" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Admin Access" })).toBeVisible();
});

test("a successful POST without a usable cookie stays on sign-in", async ({ page }) => {
  await mockAdminApi(page, { blockCookie: true });
  await signIn(page);
  await expect(page.getByText(/allow cookies for this site/i)).toBeVisible();
  await expect(page.getByRole("heading", { name: dashboard })).toHaveCount(0);
});

test("admin is signed out when the session stops validating", async ({ page, context }) => {
  await mockAdminApi(page);
  await signIn(page);
  await expect(page.getByRole("heading", { name: dashboard })).toBeVisible();
  await context.clearCookies({ name: cookieName });
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(page.getByText("Your admin session has ended. Please sign in again.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Admin Access" })).toBeVisible();
});
