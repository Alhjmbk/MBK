import { test, expect, type Page } from "@playwright/test";

const BASE = process.env.TEST_BASE_URL ?? "http://127.0.0.1:3000";
const adminEmail = process.env.TEST_ADMIN_EMAIL;
const adminPassword = process.env.TEST_ADMIN_PASSWORD;
const approvalRecipient = process.env.TEST_APPROVAL_RECIPIENT;
test.use({ baseURL: BASE });
test.setTimeout(90000);

function dateAhead(days = 25) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

async function loginAdmin(page: Page) {
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Admin Access" })).toBeVisible();
  await expect(page.getByText(/activate your login|forgot password/i)).toHaveCount(0);
  await page.getByLabel("Admin email").fill(adminEmail!);
  const pwInput = page.getByLabel("Password", { exact: true });
  await expect(pwInput).toHaveAttribute("type", "password");
  // Test eye icon on Admin Login
  await page.getByRole("button", { name: "Show password" }).click();
  await expect(pwInput).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Hide password" }).click();
  await expect(pwInput).toHaveAttribute("type", "password");

  await pwInput.fill(adminPassword!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Registrations & Bookings Monitor" }),
  ).toBeVisible();
}

function stat(page: Page, label: string) {
  return page.getByText(label, { exact: true }).locator("..").locator("div").first();
}

test("Resident registers, receives approval through Resend, and books a court", async ({
  context,
  page: resident,
}) => {
  test.skip(!adminEmail || !adminPassword || !approvalRecipient, "Requires a test deployment with designated admin credentials and a test inbox.");
  await resident.setViewportSize({ width: 1280, height: 860 });
  await resident.goto("/");
  await expect(resident.getByText("JBN PADEL", { exact: true }).first()).toBeVisible();
  await expect(resident.getByText("JBN • RESIDENTS CLUB", { exact: true })).toBeVisible();
  await expect(resident.getByText("JBN • RESIDENTS ONLY • FREE", { exact: true })).toBeVisible();
  await expect(resident.getByRole("heading", { name: "PADEL COURT BOOKING" })).toBeVisible();
  await expect(resident.getByText(/Life Camp/i)).toHaveCount(0);
  await expect(resident.getByText(/Abuja/i)).toHaveCount(0);
  await expect(resident.getByText(/Phone Number/i)).toHaveCount(0);

  const admin = await context.newPage();
  await loginAdmin(admin);

  // 1. Admin side starts clean: 0 bookings, 0 registrations
  await expect(stat(admin, "Total Bookings")).toHaveText("0");
  await expect(stat(admin, "Pending Registrations")).toHaveText("0");

  // 2. Resident opens Registration page & tests Show/Hide Password Eye Icons
  await resident.getByRole("button", { name: "Register Now" }).first().click();
  const locInput = resident.getByLabel("Resident Location *");
  await expect(locInput).toHaveValue("");
  await expect(locInput).toHaveAttribute("placeholder", "Utako, Gwarimpa");

  const regPw = resident.getByLabel("Create Password *");
  const regConfirm = resident.getByLabel("Confirm Password *");
  await expect(regPw).toHaveAttribute("type", "password");
  await expect(regConfirm).toHaveAttribute("type", "password");

  const eyeButtons = resident.getByRole("button", { name: "Show password" });
  await expect(eyeButtons).toHaveCount(2);
  await eyeButtons.first().click();
  await expect(regPw).toHaveAttribute("type", "text");
  await resident.getByRole("button", { name: "Hide password" }).click();
  await expect(regPw).toHaveAttribute("type", "password");

  const uniqueEmail = approvalRecipient!;
  await resident.getByLabel("Full Name *").fill("Musa Ibrahim");
  await resident.getByLabel("Email *").fill(uniqueEmail);
  await resident.getByRole("button", { name: "Gwarimpa", exact: true }).click();
  await resident.getByLabel("House / Flat No (Optional)").fill("House 14");
  await regPw.fill("Pass1234");
  await regConfirm.fill("Pass1234");
  await resident
    .locator("form")
    .getByRole("button", { name: "Register Now", exact: true })
    .click();

  await expect(resident.getByRole("status")).toContainText(
    "Your registration has been submitted, waiting for Admin approval",
  );

  // 3. Admin Approves -> automatic email sent, no Webmail or Mail App buttons
  const regCard = admin.locator("article").filter({ hasText: uniqueEmail });
  await expect(regCard).toContainText("Musa Ibrahim");
  await regCard.getByRole("button", { name: "Approve", exact: true }).click();

  await expect(admin.getByRole("status")).toContainText(
    "Resend accepted the email",
  );
  await expect(admin.getByText(/Open Sent Email in Webmail/i)).toHaveCount(0);
  await expect(admin.getByText(/Send Direct via Mail App/i)).toHaveCount(0);

  // 4. Resident tests Show/Hide Password Eye Icon on Login Page and books a 2-hour slot
  await resident.getByRole("button", { name: "Login Here →" }).click();
  const loginPw = resident.getByLabel("Password", { exact: true });
  await expect(loginPw).toHaveAttribute("type", "password");
  await resident.getByRole("button", { name: "Show password" }).click();
  await expect(loginPw).toHaveAttribute("type", "text");
  await resident.getByRole("button", { name: "Hide password" }).click();
  await expect(loginPw).toHaveAttribute("type", "password");

  await resident.getByLabel("Email", { exact: true }).fill(uniqueEmail);
  await loginPw.fill("Pass1234");
  await resident.locator("form").getByRole("button", { name: "Login", exact: true }).click();
  await expect(resident.getByRole("status")).toContainText(
    "Your registration has been confirmed, you can now login and book the Padel Court",
  );

  const targetDate = dateAhead(25);
  await resident.locator("#booking-date").fill(targetDate);
  await resident.getByRole("button", { name: /^8:00 PM - 10:00 PM/ }).click();
  await resident.getByRole("button", { name: "Book Selected Slot", exact: true }).click();
  await expect(resident.getByRole("status").first()).toContainText("Booking Confirmed");
});
