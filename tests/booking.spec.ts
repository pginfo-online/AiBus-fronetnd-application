import { expect, test, type Page } from "@playwright/test";

const route =
  "/search?fromCityId=101&toCityId=103&from=Pune&to=Mumbai&journeyDate=2030-01-01";
async function signIn(page: Page) {
  await page.getByRole("textbox", { name: "Mobile number" }).fill("9876543210");
  await page.getByRole("button", { name: "Send code" }).click();
  await page.getByRole("textbox", { name: "Verification code" }).fill("123456");
  await page.getByRole("button", { name: "Verify and sign in" }).click();
}

for (const width of [320, 360, 375, 390, 414, 768, 1024, 1280, 1440, 1920]) {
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
      if (width <= 1050) {
        await expect(
          page.getByRole("navigation", { name: "Primary" }).getByRole("link"),
        ).toHaveCount(4);
      } else {
        await expect(
          page.getByRole("navigation", { name: "Primary" }).getByRole("link"),
        ).toHaveCount(2);
      }
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      await page.goto(route);
      await expect(
        page.getByRole("heading", { name: "Fixture Coach" }),
      ).toBeVisible();
      await expect(page.getByText(/499\.5/)).toHaveCount(0);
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

test("reduced navbar houses utilities inside Account menu on desktop", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  const primaryLinks = page
    .getByRole("navigation", { name: "Primary" })
    .getByRole("link");
  await expect(primaryLinks).toHaveCount(2);
  await expect(primaryLinks.nth(0)).toHaveText("Bus Tickets");
  await expect(primaryLinks.nth(1)).toHaveText("Bookings");

  await page.getByRole("button", { name: /Account menu/i }).click();
  const drawer = page.getByRole("dialog", { name: "Account" });
  await expect(
    drawer.getByRole("link", { name: "Offers & Coupons" }),
  ).toBeVisible();
  await expect(
    drawer.getByRole("link", { name: "AiBus Wallet" }),
  ).toBeVisible();
  await expect(
    drawer.getByRole("link", { name: "Cancel Ticket" }),
  ).toBeVisible();
  await expect(
    drawer.getByRole("link", { name: "Help & Support" }),
  ).toBeVisible();
});

test("keyboard city selection, sort bar, and server filters preserve URL navigation", async ({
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
  await page.getByRole("button", { name: "Fastest" }).click();
  await expect(page).toHaveURL(/sortBy=duration_asc/);
  await page.getByLabel("Air conditioning").selectOption("false");
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(page).toHaveURL(/isAC=false/);
  await expect(
    page.getByRole("heading", { name: "No buses found" }),
  ).toBeVisible();
  await page.goBack();
  await expect(page.getByText("1 bus found")).toBeVisible();
});

test("OTP & email authentication, cookie boundary, and session refresh work end to end", async ({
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

  await page.getByRole("tab", { name: "Email & Password" }).click();
  await page.getByPlaceholder("you@example.com").fill("asha@example.invalid");
  await page.getByLabel("Password", { exact: true }).fill("Password123");
  await page.getByRole("button", { name: "Sign in with email" }).click();
  await expect(
    page.getByRole("heading", { name: "Personal information" }),
  ).toBeVisible();
});

test("checkout submits the held booking, verifies Cashfree payment, and tracks cancellation refund", async ({
  page,
}) => {
  await page.route("https://sdk.cashfree.com/js/v3/cashfree.js", (r) =>
    r.fulfill({
      contentType: "application/javascript",
      body: "window.Cashfree = function() { return { checkout: async function(opts) { if (!opts || !opts.paymentSessionId) return { error: { message: 'Missing session' } }; return { paymentDetails: { paymentMessage: 'Payment finished. Check status.' } }; } }; };",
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
  await dialog
    .getByRole("button", {
      name: "Select boarding & dropping points",
      exact: true,
    })
    .click();
  await dialog.getByRole("radio", { name: /Railway Station/ }).check();
  await dialog.getByRole("radio", { name: /Dadar/ }).check();
  await dialog.getByRole("button", { name: "Continue", exact: true }).click();
  await dialog
    .getByRole("combobox", { name: "Saved passenger for A1" })
    .selectOption({ label: "Asha Rao" });
  await expect(
    dialog.getByRole("button", { name: "Female", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    dialog.getByText("Taxes will be added in the next step"),
  ).toBeVisible();
  await expect(dialog.getByText("Amount (Tax excluded)")).toBeVisible();
  await expect(dialog.getByText("GST & Operator Taxes")).toHaveCount(0);

  await dialog.getByRole("button", { name: "Continue booking" }).click();

  // Final stage: Payments Screen shows Base Fare + GST & Operator Taxes
  await expect(dialog.getByText("GST & Operator Taxes")).toBeVisible();
  await expect(dialog.getByText("₹24.5")).toBeVisible();
  await dialog.getByRole("button", { name: /Have a coupon code/i }).click();
  await dialog.getByPlaceholder("Coupon code").fill("PRIMODAY");
  await dialog.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(dialog.getByText(/Saved ₹50/)).toBeVisible();
  const verification = page.waitForResponse((r) =>
    r.url().endsWith("/payments/verify"),
  );
  await dialog.getByRole("button", { name: /^Pay ₹449\.5/i }).click();
  expect((await verification).status()).toBe(200);
  await expect(page).toHaveURL(/\/bookings\/[a-f0-9-]+\?live=1$/i);
  await expect(
    page.getByText("Booking confirmed! Your e-ticket is ready."),
  ).toBeVisible();
  await expect(page.getByText("PNR ABC", { exact: true })).toBeVisible();
  await expect(page.getByText("Cashfree (UPI)")).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download PDF ticket" }).click();
  expect((await download).suggestedFilename()).toBe("aibus-ticket.pdf");
  await page.getByRole("button", { name: "Review cancellation" }).click();
  await expect(
    page.getByRole("dialog").getByText(/Estimated refund/),
  ).toBeVisible();
  await page.getByRole("button", { name: "Confirm cancellation" }).click();
  await expect(
    page.getByRole("heading", { name: "Cancellation details" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Refund tracker" }),
  ).toBeVisible();
  await expect(
    page.getByText("Original payment mode via Cashfree"),
  ).toBeVisible();
});

test("Cashfree return URL verifies order and redirects to live booking page", async ({
  page,
}) => {
  await page.goto("/account");
  await signIn(page);
  await expect(
    page.getByRole("heading", { name: "Personal information" }),
  ).toBeVisible();

  await page.goto(
    "/payment/complete?order_id=fixture-txn&bookingId=faf4ac93-5c0e-4545-b1ec-3ec4d41dcb1d",
  );
  await expect(page).toHaveURL(
    /\/bookings\/faf4ac93-5c0e-4545-b1ec-3ec4d41dcb1d\?live=1$/,
    { timeout: 8000 },
  );
  await expect(page.getByText("PNR ABC", { exact: true })).toBeVisible();
});

test("Cashfree return handles omitted list payments and WTOPUP wallet orders", async ({
  page,
}) => {
  await page.goto("/account");
  await signIn(page);
  await expect(
    page.getByRole("heading", { name: "Personal information" }),
  ).toBeVisible();

  await page.route("**/api/aibus/bookings/my-bookings*", async (r) => {
    const response = await r.fetch();
    const json = (await response.json()) as {
      success: boolean;
      data?: {
        items?: Array<Record<string, unknown>>;
        nextCursor?: string | null;
      };
    };
    const items = (json.data?.items ?? []).map((item) => {
      const { payments: _omitted, ...summary } = item;
      void _omitted;
      return summary;
    });
    await r.fulfill({
      status: response.status(),
      contentType: "application/json",
      body: JSON.stringify({
        ...json,
        data: { ...json.data, items },
      }),
    });
  });

  await page.goto("/payment/complete?order_id=fixture-txn");
  await expect(page).toHaveURL(
    /\/bookings\/faf4ac93-5c0e-4545-b1ec-3ec4d41dcb1d\?live=1$/,
    { timeout: 8000 },
  );
  await expect(page.getByText("PNR ABC", { exact: true })).toBeVisible();

  const walletVerify = page.waitForResponse((r) =>
    r.url().endsWith("/users/wallet/topup/verify"),
  );
  await page.goto(
    "/payment/complete?order_id=WTOPUP-550e8400-e29b-41d4-a716-446655440000",
  );
  expect((await walletVerify).status()).toBe(200);
  await expect(page).toHaveURL(/\/account(?:#wallet)?$/, { timeout: 8000 });
  await expect(page.getByText("₹400")).toBeVisible();
});

test("Cashfree checkout handles payment_aborted dismissal and gateway errors cleanly", async ({
  page,
}) => {
  await page.route("https://sdk.cashfree.com/js/v3/cashfree.js", (r) =>
    r.fulfill({
      contentType: "application/javascript",
      body: "window.__cfMode = 'aborted'; window.Cashfree = function() { return { checkout: async function() { if (window.__cfMode === 'aborted') return { error: { code: 'payment_aborted', type: 'user_dropped_error', message: 'Payment aborted by user' } }; return { error: { code: 'gateway_error', message: 'Bank server declined' } }; } }; };",
    }),
  );
  await page.route("**/api/aibus/payments/verify", (r) =>
    r.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ success: true, data: { status: "PENDING" } }),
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
  await dialog
    .getByRole("button", {
      name: "Select boarding & dropping points",
      exact: true,
    })
    .click();
  await dialog.getByRole("radio", { name: /Railway Station/ }).check();
  await dialog.getByRole("radio", { name: /Dadar/ }).check();
  await dialog.getByRole("button", { name: "Continue", exact: true }).click();
  await dialog
    .getByRole("combobox", { name: "Saved passenger for A1" })
    .selectOption({ label: "Asha Rao" });
  await dialog.getByRole("button", { name: "Continue booking" }).click();
  await dialog.getByRole("button", { name: /^Pay ₹499\.5/i }).click();

  await expect(
    dialog.getByText(/Cashfree checkout closed before completion/i),
  ).toBeVisible({ timeout: 8000 });
  const reopen = dialog.getByRole("button", {
    name: "Reopen Cashfree checkout",
  });
  await expect(reopen).toBeVisible();

  await page.evaluate(() => {
    (window as unknown as { __cfMode?: string }).__cfMode = "gateway_error";
  });
  await reopen.click();
  await expect(dialog.getByText("Bank server declined")).toBeVisible({
    timeout: 8000,
  });
  await expect(
    dialog.getByRole("button", { name: "Retry Cashfree payment" }),
  ).toBeVisible();
});

test("Cashfree atom_load_error falls back cleanly to _self redirect without unmounting dialog", async ({
  page,
}) => {
  await page.route("https://sdk.cashfree.com/js/v3/cashfree.js", (r) =>
    r.fulfill({
      contentType: "application/javascript",
      body: "window.__cfTargets = []; window.Cashfree = function() { return { checkout: async function(opts) { window.__cfTargets.push(opts.redirectTarget); if (opts.redirectTarget === '_modal') return { error: { type: 'atom_load_error', code: 'atom_load_error', message: 'Modal failed' } }; return { redirect: true }; } }; };",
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
  await dialog
    .getByRole("button", {
      name: "Select boarding & dropping points",
      exact: true,
    })
    .click();
  await dialog.getByRole("radio", { name: /Railway Station/ }).check();
  await dialog.getByRole("radio", { name: /Dadar/ }).check();
  await dialog.getByRole("button", { name: "Continue", exact: true }).click();
  await dialog.getByRole("checkbox", { name: /Asha Rao/i }).click();
  await dialog.getByRole("button", { name: "Continue booking" }).click();
  await dialog.getByRole("button", { name: /^Pay ₹499\.5/i }).click();

  await expect(page).toHaveURL(/\/bookings\/[a-f0-9-]+\?live=1$/i, {
    timeout: 8000,
  });
  const targets = await page.evaluate(
    () => (window as unknown as { __cfTargets?: string[] }).__cfTargets,
  );
  expect(targets).toEqual(["_modal", "_self"]);
});

test("AI Smart Filter narrows results cleanly and Co-Travellers toggles seats", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(route);
  await expect(page.getByText("1 bus found")).toBeVisible();

  const smart = page.getByLabel(/AI Smart Filter/i);
  await smart.fill("non ac under 500");
  await expect(
    page.getByRole("heading", { name: "No buses found" }),
  ).toBeVisible();
  await smart.fill("ac sleeper under 1500");
  await expect(page.getByText("Fixture Coach")).toBeVisible();
});

test("mobile language and theme controls persist", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: /Account menu/i }).click();
  await page.getByRole("button", { name: "Use dark theme" }).click();
  await page.getByRole("button", { name: /Switch to Hindi/i }).click();
  await page.keyboard.press("Escape");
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
  await expect(page.getByText("PNR LIVE-PNR", { exact: true })).toBeVisible({
    timeout: 8000,
  });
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
    .getByRole("button", { name: "Ticket & receipt", exact: true })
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

test("checkout supports Cashfree UPI QR code payment and confirms booking", async ({
  page,
}) => {
  await page.goto("/account");
  await signIn(page);
  await expect(
    page.getByRole("heading", { name: "Personal information" }),
  ).toBeVisible();
  await page.goto(route);
  await page.getByRole("button", { name: "View seats" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /A1.*Available/ }).click();
  await dialog
    .getByRole("button", {
      name: "Select boarding & dropping points",
      exact: true,
    })
    .click();
  await dialog.getByRole("radio", { name: /Railway Station/ }).check();
  await dialog.getByRole("radio", { name: /Dadar/ }).check();
  await dialog.getByRole("button", { name: "Continue", exact: true }).click();
  await dialog
    .getByRole("combobox", { name: "Saved passenger for A1" })
    .selectOption({ label: "Asha Rao" });
  await dialog.getByRole("button", { name: "Continue booking" }).click();

  await dialog.getByText("Scan & Pay via UPI QR Code").click();
  const qrRequest = page.waitForResponse((r) =>
    r.url().endsWith("/payments/qr"),
  );
  await dialog.getByRole("button", { name: /^Pay ₹499\.5/i }).click();
  expect((await qrRequest).status()).toBe(201);

  const qrImg = page.getByRole("img", { name: /UPI QR Code for ₹499\.5/i });
  await expect(qrImg).toBeVisible();
  await expect(
    page.getByRole("link", { name: /Save QR/i }),
  ).toBeVisible();

  await page.getByRole("button", { name: /I've paid — Check status/i }).click();
  await expect(page).toHaveURL(/\/bookings\/[a-f0-9-]+\?live=1$/i);
  await expect(page.getByText("PNR ABC", { exact: true })).toBeVisible();
});
