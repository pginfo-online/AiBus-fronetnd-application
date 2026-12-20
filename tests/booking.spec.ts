import { expect, test, type Page } from "@playwright/test";

const route =
  "/search?fromCityId=101&toCityId=103&from=Pune&to=Mumbai&journeyDate=2030-01-01";
async function signIn(page: Page) {
  await page.getByRole("textbox", { name: "Mobile number" }).fill("9876543210");
  await page.getByRole("button", { name: "Send code" }).click();
  await page.getByRole("textbox", { name: "Verification code" }).fill("123456");
  await page.getByRole("button", { name: "Verify and sign in" }).click();
}

for (const width of [375, 390, 414, 768, 1024, 1280, 1440, 1920]) {
  test(
    "home, results and seat map fit " + width + " pixels",
    async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/");
      await expect(
        page.getByRole("heading", {
          name: "India’s Smartest Bus Ticket Booking Platform",
        }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Search buses" }),
      ).toBeVisible();
      if (width < 640)
        await expect(
          page.getByRole("navigation", { name: "Primary" }).getByRole("link"),
        ).toHaveCount(4);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      await page.goto(route);
      await expect(
        page.getByRole("heading", { name: "Fixture Coach" }),
      ).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      await page.getByRole("button", { name: "View seats" }).click();
      const modal = page.getByRole("dialog");
      await expect(
        modal.getByRole("heading", { name: "Choose your seats" }),
      ).toBeVisible();
      await expect(
        modal.getByRole("button", { name: /A3.*Unavailable/ }),
      ).toBeDisabled();
      const bounds = await modal.boundingBox();
      expect(bounds?.x).toBeGreaterThanOrEqual(0);
      expect(bounds?.width).toBeLessThanOrEqual(width);
      await page.keyboard.press("Escape");
      await expect(modal).toBeHidden();
    },
  );
}

test("keyboard city selection and server filters preserve URL navigation", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Search buses" }).click();
  await expect(page.getByText("Select a departure city.")).toBeVisible();
  const from = page.getByRole("combobox", { name: "From", exact: true });
  const to = page.getByRole("combobox", { name: "To", exact: true });
  await from.fill("Pun");
  await expect(page.getByRole("option", { name: "Pune" })).toBeVisible();
  await from.press("ArrowDown");
  await from.press("Enter");
  await to.fill("Mum");
  await expect(page.getByRole("option", { name: "Mumbai" })).toBeVisible();
  await to.press("ArrowDown");
  await to.press("Enter");
  await page.getByRole("button", { name: "Swap cities" }).click();
  await expect(from).toHaveValue("Mumbai");
  await page.getByRole("button", { name: "Swap cities" }).click();
  await page.getByRole("button", { name: "Search buses" }).click();
  await expect(page).toHaveURL(/fromCityId=101/);
  await expect(page.getByText("1 bus found")).toBeVisible();
  await page.getByLabel("Air conditioning").selectOption("false");
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(page).toHaveURL(/isAC=false/);
  await expect(
    page.getByRole("heading", { name: "No buses found" }),
  ).toBeVisible();
  await page.goBack();
  await expect(page.getByText("1 bus found")).toBeVisible();
});

test("OTP cookie boundary rejects cross-origin requests and preserves session through refresh", async ({
  page,
  context,
  request,
}) => {
  const forbidden = await request.post("/api/aibus/auth/otp/send", {
    headers: { Origin: "https://example.invalid" },
    data: { phone: "9876543210" },
  });
  expect(forbidden.status()).toBe(403);
  const denied = await request.get("/api/aibus/admin/dashboard");
  expect(denied.status()).toBe(404);
  const unauthorized = await request.get("/api/aibus/users/profile");
  expect(unauthorized.status()).toBe(401);
  await page.goto("/account");
  const authResponse = page.waitForResponse((r) =>
    r.url().endsWith("/auth/otp/verify"),
  );
  await signIn(page);
  expect(await (await authResponse).json()).toEqual({
    success: true,
    data: null,
  });
  await expect(
    page.getByRole("heading", { name: "Personal information" }),
  ).toBeVisible();
  const cookies = await context.cookies();
  expect(
    cookies.filter(
      (cookie) => cookie.name.startsWith("__Host-aibus-") && cookie.httpOnly,
    ),
  ).toHaveLength(2);
  expect(await page.evaluate(() => document.cookie)).not.toContain(
    "aibus-access",
  );
  await context.clearCookies({ name: "__Host-aibus-access" });
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Personal information" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(
    page.getByRole("heading", { name: "Sign in to AiBus" }),
  ).toBeVisible();
});

test("checkout submits the held booking and verifies the Razorpay receipt", async ({
  page,
}) => {
  await page.route("https://checkout.razorpay.com/v1/checkout.js", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: "window.Razorpay = class { constructor(options) { this.options = options; } open() { this.options.handler({ razorpay_order_id: 'order_fixture', razorpay_payment_id: 'pay_fixture', razorpay_signature: 'fixture-signature' }); } };",
    }),
  );
  await page.goto("/account");
  await signIn(page);
  await expect(
    page.getByRole("heading", { name: "Personal information" }),
  ).toBeVisible();
  await page.goto(route);
  await page.getByRole("button", { name: "View seats" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /A1.*Available/ }).click();
  await dialog.getByRole("button", { name: "Continue", exact: true }).click();
  await dialog.getByRole("radio", { name: /Railway Station/ }).check();
  await dialog.getByRole("radio", { name: /Dadar/ }).check();
  await dialog.getByRole("button", { name: "Continue", exact: true }).click();
  await dialog
    .getByRole("combobox", { name: "Saved passenger for A1" })
    .selectOption({ label: "Asha Rao" });
  await dialog.getByPlaceholder(/Enter coupon code/i).fill("PRIMODAY");
  await dialog.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(dialog.getByText(/Saved ₹50/)).toBeVisible();
  const verification = page.waitForResponse((r) =>
    r.url().endsWith("/payments/verify"),
  );
  await dialog.getByRole("button", { name: "Continue to payment" }).click();
  expect((await verification).status()).toBe(200);
  // Real-time flow automatically navigates to the live booking status page without manual click/refresh.
  await expect(page).toHaveURL(/\/bookings\/[a-f0-9-]+\?live=1$/i);
  await expect(page.getByText("PNR ABC")).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download ticket" }).click();
  expect((await download).suggestedFilename()).toBe("aibus-ticket.pdf");
  await page.getByRole("button", { name: "Review cancellation" }).click();
  await expect(
    page.getByRole("dialog").getByText(/Estimated refund/),
  ).toBeVisible();
  await page.getByRole("button", { name: "Confirm cancellation" }).click();
  await expect(page.getByText("Cancellation status: completed.")).toBeVisible();
});

test("mobile language and theme controls persist", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Use dark theme" }).click();
  await page.getByRole("button", { name: "Switch to Hindi" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "hi");
  await expect(
    page.getByRole("navigation").getByRole("link", { name: "बुकिंग" }),
  ).toBeVisible();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(
    page.getByRole("heading", {
      name: "भारत का सबसे स्मार्ट बस टिकट बुकिंग प्लेटफ़ॉर्म",
    }),
  ).toBeVisible();
});

test("manage booking lookup and help support ticket submission work", async ({
  page,
}) => {
  await page.goto("/manage");
  await page.getByPlaceholder(/AIB-20261218-ZJL8Q/i).fill("FIX-123");
  await page.getByPlaceholder(/9876543210/i).fill("9876543210");
  await page.getByRole("button", { name: "Find booking" }).click();
  await expect(page.getByText("Fixture Coach")).toBeVisible();
  await expect(page.getByText("PNR ABC")).toBeVisible();

  await page.goto("/help");
  await page.getByPlaceholder(/Brief summary/i).fill("Need pickup landmark");
  await page
    .getByPlaceholder(/Share details/i)
    .fill("Where exactly is the boarding point near Railway Station?");
  await page.getByRole("button", { name: "Submit support ticket" }).click();
  await expect(page.getByText(/SUP-20300101-FIX1/)).toBeVisible();
});

test("live booking status transitions from PAYMENT_SUCCESS to CONFIRMED without manual refresh", async ({
  page,
}) => {
  await page.goto("/account");
  await signIn(page);
  await expect(
    page.getByRole("heading", { name: "Personal information" }),
  ).toBeVisible();

  await page.goto("/bookings/22222222-3333-4444-8555-666666666666?live=1");
  // Automatically transitions via SSE / adaptive polling — zero manual refresh or button click.
  await expect(page.getByText("LIVE-PNR")).toBeVisible({ timeout: 8000 });
  await expect(page.getByText("LIVE-T99")).toBeVisible({ timeout: 4000 });
});

test("My bookings opens boarding and the overnight ticket at phone width", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/account");
  await signIn(page);
  await expect(
    page.getByRole("heading", { name: "Personal information" }),
  ).toBeVisible();
  await page.goto("/bookings");
  await page.getByRole("button", { name: "Refresh trips" }).click();
  await page.getByRole("link", { name: "Boarding point" }).click();
  await expect(page.getByRole("link", { name: "Find on map" })).toHaveAttribute(
    "href",
    /Main%20stand/,
  );
  await page
    .getByRole("button", { name: "Ticket details", exact: true })
    .click();
  await expect(page.getByText("8h 00m")).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Add trip to calendar" }),
  ).toHaveAttribute("download", "aibus-trip.ics");
  await page.getByRole("button", { name: "View ticket details" }).click();
  await expect(page.getByRole("dialog").getByText("PNR ABC")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Share your ticket" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);
});

test("city search handles one letter, clearing, empty results and retry", async ({
  page,
}) => {
  await page.goto("/");
  const from = page.getByRole("combobox", { name: "From", exact: true });
  await from.fill("P");
  await expect(page.getByRole("option", { name: "Pune" })).toBeVisible();
  await page.getByRole("button", { name: "Clear From" }).click();
  await expect(page.getByRole("option", { name: "Mumbai" })).toBeVisible();
  await from.fill("nonexistent");
  await expect(page.getByText("No matching cities")).toBeVisible();
  const cities = "**/api/aibus/cities?*";
  await page.route(cities, (r) =>
    r.fulfill({ status: 503, json: { success: false } }),
  );
  await from.fill("Pun");
  await expect(page.getByText("Cities unavailable")).toBeVisible();
  await page.unroute(cities);
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(page.getByRole("option", { name: "Pune" })).toBeVisible();
});
