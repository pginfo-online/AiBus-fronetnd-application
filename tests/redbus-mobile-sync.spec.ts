import { expect, test, type Page } from "@playwright/test";

const searchRoute =
  "/search?fromCityId=101&toCityId=103&from=Pune&to=Mumbai&journeyDate=2030-01-01";

async function signIn(page: Page) {
  await page.getByRole("textbox", { name: "Mobile number" }).fill("9876543210");
  await page.getByRole("button", { name: "Send code" }).click();
  await page.getByRole("textbox", { name: "Verification code" }).fill("123456");
  await page.getByRole("button", { name: "Verify and sign in" }).click();
}

test("mobile SRP split-pane filter sheet, date picker sheet, and AI bar work cleanly", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(searchRoute);

  await expect(
    page.locator(".rb-srp-route-copy").getByText("1 bus"),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);

  // Mobile SRP Edit Pencil opens Modify Search sheet cleanly
  await page.getByRole("button", { name: "Edit route or date" }).click();
  const modifySheet = page.getByRole("dialog", {
    name: "Modify route or date",
  });
  await expect(modifySheet).toBeVisible();
  await modifySheet.getByRole("button", { name: "Close" }).click();
  await expect(modifySheet).toBeHidden();

  // Mobile SRP Date Pill opens date bottom sheet and updates journeyDate
  await page.locator(".rb-srp-mobile-date-pill").click();
  const dateSheet = page.getByRole("dialog", { name: "Select journey date" });
  await expect(dateSheet).toBeVisible();
  await dateSheet.locator(".rb-cal-day:not(:disabled)").nth(2).click();
  await expect(dateSheet).toBeHidden();
  await expect(page).toHaveURL(/journeyDate=2030-01-03/);

  // Open RedBus Split-Pane Filter & Sort Bottom Sheet
  await page.getByRole("button", { name: /Filter & Sort/i }).click();
  const sheet = page.getByRole("dialog", { name: "Sort and filter buses" });
  await expect(sheet).toBeVisible();

  await sheet.getByRole("button", { name: "Bus type" }).click();
  await sheet.getByRole("button", { name: /NON-AC/i }).click();
  await sheet.getByRole("button", { name: /Apply/i }).click();
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(/isAC=false/);
  await expect(
    page.getByRole("heading", { name: "No buses found" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Reset all filters" }).click();
  await expect(
    page.locator(".rb-srp-route-copy").getByText("1 bus"),
  ).toBeVisible();

  // Mobile AI Smart Filter
  await page.getByLabel("Quick bus filter").fill("non ac under 500");
  await expect(
    page.getByRole("heading", { name: "No buses found" }),
  ).toBeVisible();
});

test("mobile seat booking flow supports accordions, trip summary strip, and failed payment retry", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let allowVerify = false;
  await page.route("**/api/aibus/payments/verify", async (r) => {
    if (!allowVerify) {
      await r.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: { status: "PENDING" } }),
      });
      return;
    }
    await r.continue();
  });
  await page.route("https://sdk.cashfree.com/js/v3/cashfree.js", (r) =>
    r.fulfill({
      contentType: "application/javascript",
      body: "window.__cfPass = false; window.Cashfree = function() { return { checkout: async function() { if (!window.__cfPass) return { error: { code: 'gateway_error', message: 'UPI declined by bank' } }; return { paymentDetails: { paymentMessage: 'Payment captured' } }; } }; };",
    }),
  );

  await page.goto("/account");
  await signIn(page);
  await expect(
    page.getByRole("heading", { name: "Personal information" }),
  ).toBeVisible();

  await page.goto(searchRoute);
  await page.getByRole("button", { name: "View seats" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /A1.*Available/ }).click();
  await dialog
    .getByRole("button", {
      name: "Select boarding & dropping points",
      exact: true,
    })
    .click();

  // Mobile boarding/dropping accordion
  await expect(
    dialog.getByRole("heading", { name: "Choose your stops" }),
  ).toBeVisible();
  await dialog.getByRole("radio", { name: /Railway Station/ }).check();
  await dialog.getByRole("radio", { name: /Dadar/ }).check();
  await dialog.getByRole("button", { name: "Continue", exact: true }).click();

  // Mobile Trip Summary Strip
  await expect(dialog.locator(".rb-mobile-trip-summary")).toBeVisible();
  await dialog
    .locator(".rb-mobile-trip-summary")
    .getByRole("button", { name: "View details" })
    .click();
  await expect(dialog.locator(".rb-mobile-trip-extra")).toContainText("1 seat");

  await expect(
    dialog.getByText("Taxes will be added in the next step"),
  ).toBeVisible();
  await dialog
    .getByRole("combobox", { name: "Saved passenger for A1" })
    .selectOption({ label: "Asha Rao" });
  await dialog.getByRole("button", { name: "Continue booking" }).click();

  // Payments Screen on Mobile: inspect tax breakdown inside View details bottom sheet
  await expect(
    dialog.getByRole("button", { name: /^Pay ₹499\.5/i }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "View details" }).click();
  const detailsSheet = page.getByRole("dialog", {
    name: "Bus booking details",
  });
  await expect(detailsSheet.getByText("Base Fare")).toBeVisible();
  await expect(detailsSheet.getByText("GST & Operator Taxes")).toBeVisible();
  await expect(detailsSheet.getByText("₹24.5")).toBeVisible();
  await detailsSheet.getByRole("button", { name: "Close" }).click();

  await dialog.getByRole("button", { name: /^Pay ₹499\.5/i }).click();

  // Failed payment -> Retry -> Succeed
  await expect(dialog.getByText("UPI declined by bank")).toBeVisible({
    timeout: 8000,
  });
  allowVerify = true;
  await page.evaluate(() => {
    (window as unknown as { __cfPass?: boolean }).__cfPass = true;
  });
  await dialog.getByRole("button", { name: "Retry Cashfree payment" }).click();
  await expect(page).toHaveURL(/\/bookings\/[a-f0-9-]+\?live=1$/i, {
    timeout: 8000,
  });
  await expect(page.getByText("PNR ABC", { exact: true })).toBeVisible();
});

test("My Bookings pull-to-refresh and pending payment recovery banner work cleanly", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/account");
  await signIn(page);
  await expect(
    page.getByRole("heading", { name: "Personal information" }),
  ).toBeVisible();

  await page.evaluate(() => {
    window.localStorage.setItem(
      "aibus:pending-pay:fixture-txn",
      JSON.stringify({
        kind: "booking",
        bookingId: "faf4ac93-5c0e-4545-b1ec-3ec4d41dcb1d",
        merchantTxnId: "fixture-txn",
        gatewayOrderId: "cf_order_fixture",
        amount: 449.5,
        createdAt: Date.now(),
      }),
    );
  });

  await page.goto("/bookings");
  await expect(page.getByText("Fixture Coach")).toBeVisible();

  // Trigger touch pull-to-refresh on My Bookings and verify network refresh fires cleanly
  let myBookingsCalls = 0;
  await page.route("**/api/aibus/bookings/my-bookings*", async (route) => {
    myBookingsCalls++;
    await route.continue();
  });

  await page.evaluate(() => {
    const root = document.querySelector(".ab-ptr-root");
    if (!root) return;
    const mkTouch = (y: number) =>
      new Touch({
        identifier: 1,
        target: root,
        clientX: 180,
        clientY: y,
        pageX: 180,
        pageY: y,
      });
    root.dispatchEvent(
      new TouchEvent("touchstart", {
        bubbles: true,
        cancelable: true,
        touches: [mkTouch(120)],
      }),
    );
    root.dispatchEvent(
      new TouchEvent("touchmove", {
        bubbles: true,
        cancelable: true,
        touches: [mkTouch(280)],
      }),
    );
    root.dispatchEvent(
      new TouchEvent("touchend", {
        bubbles: true,
        cancelable: true,
        changedTouches: [mkTouch(280)],
      }),
    );
  });

  await expect
    .poll(() => myBookingsCalls, { timeout: 5000 })
    .toBeGreaterThan(0);
  await expect(page.locator(".ab-synced-chip")).toBeVisible();
});

test("payment-return retries transient 502 and handles 401 session expiry with inline sign-in", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });

  // 1) Transient 502 on verify recovers automatically when signed in
  await page.goto("/account");
  await signIn(page);
  await expect(
    page.getByRole("heading", { name: "Personal information" }),
  ).toBeVisible();

  let verifyAttempts = 0;
  await page.route("**/api/aibus/payments/verify", async (route) => {
    verifyAttempts++;
    if (verifyAttempts === 1) {
      await route.fulfill({
        status: 502,
        contentType: "application/json",
        body: JSON.stringify({
          success: false,
          error: { code: "BAD_GATEWAY" },
        }),
      });
      return;
    }
    await route.continue();
  });

  await page.goto(
    "/payment/complete?order_id=fixture-txn&bookingId=faf4ac93-5c0e-4545-b1ec-3ec4d41dcb1d",
  );
  await expect(page).toHaveURL(
    /\/bookings\/faf4ac93-5c0e-4545-b1ec-3ec4d41dcb1d\?live=1$/,
    { timeout: 12000 },
  );
  expect(verifyAttempts).toBeGreaterThanOrEqual(2);

  // 2) Signed-out user returning from Cashfree gets inline Sign In and resumes verification
  await page.unroute("**/api/aibus/payments/verify");
  await page.goto("/account");
  await page.getByRole("button", { name: "Sign out" }).click();

  await page.goto(
    "/payment/complete?order_id=fixture-txn&bookingId=faf4ac93-5c0e-4545-b1ec-3ec4d41dcb1d",
  );
  await expect(
    page.getByRole("heading", { name: "Sign in to confirm payment" }),
  ).toBeVisible({ timeout: 8000 });
  await signIn(page);
  await expect(page).toHaveURL(
    /\/bookings\/faf4ac93-5c0e-4545-b1ec-3ec4d41dcb1d\?live=1$/,
    { timeout: 10000 },
  );
});
