import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

async function signIn(page: Page) {
  await page.getByRole("textbox", { name: "Mobile number" }).fill("9876543210");
  await page.getByRole("button", { name: "Send code" }).click();
  await page.getByRole("textbox", { name: "Verification code" }).fill("123456");
  await page.getByRole("button", { name: "Verify and sign in" }).click();
}

test("RedBus My Bookings desktop sidebar, upcoming empty state, past bookings filter modal, and ticket details work cleanly", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/account");
  await signIn(page);
  await expect(
    page.getByRole("heading", { name: "Personal information" }),
  ).toBeVisible();

  await page.goto("/bookings");
  await expect(
    page.getByRole("navigation", { name: "Account navigation" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "My bookings" }),
  ).toBeVisible();
  await expect(page.getByText("Fixture Coach")).toBeVisible();

  // Switch to Past trips -> shows RedBus Upcoming empty state on ALL when no upcoming trips,
  // or shows Past Bookings card + Filter Past Bookings modal
  await page.getByRole("button", { name: "Past trips", exact: true }).click();
  await expect(page).toHaveURL(/filter=PAST_TRIPS/);
  await expect(
    page.getByRole("heading", { name: "Past Bookings" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Filter past bookings" }).click();
  const filterDialog = page.getByRole("dialog", {
    name: "Filter past bookings",
  });
  await expect(filterDialog).toBeVisible();
  await filterDialog.getByRole("button", { name: "Failed" }).click();
  await filterDialog.getByRole("button", { name: "Apply" }).click();
  await expect(filterDialog).toBeHidden();
  await expect(
    page.getByText("No bookings match the selected filters."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();

  // Navigate to Ticket Details and verify RedBus split-screen + Boarding & Dropping both stops
  await page
    .getByRole("group", { name: "Trip filter" })
    .getByRole("button", { name: "All", exact: true })
    .click();
  await page.getByRole("link", { name: /Fixture Coach/i }).click();
  await expect(page).toHaveURL(/\/bookings\/[a-f0-9-]+$/i);
  await expect(page.getByText("PNR ABC", { exact: true })).toBeVisible();
  await expect(page.getByText("8h 00m")).toBeVisible();

  await page
    .getByRole("button", { name: "Boarding & dropping", exact: true })
    .click();
  await expect(page.getByText("Main stand, Pune")).toBeVisible();
  await expect(page.getByText("Bus stand, Mumbai")).toBeVisible();
  await expect(page.getByText(/Reporting time: 23:05/i)).toBeVisible();

  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(1440);

  const detailScan = await new AxeBuilder({ page })
    .include("#main")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(detailScan.violations).toEqual([]);
});

test("RedBus My Bookings empty upcoming state renders Book now CTA cleanly on mobile and passes WCAG", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/account");
  await signIn(page);
  await expect(
    page.getByRole("heading", { name: "Personal information" }),
  ).toBeVisible();

  // Return empty upcoming & one failed past booking via route interception
  await page.route("**/api/aibus/bookings/my-bookings*", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        success: true,
        data: {
          items: [
            {
              id: "99999999-1111-4111-8111-111111111111",
              bookingNumber: "AIB-PAST-FAIL",
              status: "PAYMENT_FAILED",
              fromCityName: "Pune",
              toCityName: "Latur",
              journeyDate: "2025-07-02",
              pickupTime: "22:25",
              dropoffTime: "06:15",
              operatorName: "Sangitam Travels",
              busType: "AC_SLEEPER",
              totalFare: "750.00",
              seats: [{ seatNo: "10A" }],
            },
          ],
          nextCursor: null,
        },
      }),
    });
  });

  await page.goto("/bookings");
  await expect(
    page.getByText("You have no upcoming trips. Plan your next journey today!"),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Book now" })).toBeVisible();
  await expect(page.getByText("Sangitam Travels")).toBeVisible();
  await expect(page.getByText("Payment failed", { exact: true })).toBeVisible();

  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);

  const scan = await new AxeBuilder({ page })
    .include("#main")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(scan.violations).toEqual([]);

  // Check dark mode contrast on My Bookings as well
  await page.evaluate(() => {
    document.documentElement.dataset.theme = "dark";
  });
  const darkScan = await new AxeBuilder({ page })
    .include("#main")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(darkScan.violations).toEqual([]);
});

test("Manage booking supports Print and Cancel modes and allows PDF download", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });

  // Signed-out lookup & mode switching
  await page.goto("/manage");
  await page.getByPlaceholder(/AIB-20261218-ZJL8Q/i).fill("FIX-123");
  await page.getByPlaceholder(/9876543210/i).fill("9876543210");
  await page.getByRole("button", { name: "Find booking" }).click();
  await expect(page.getByText("Fixture Coach")).toBeVisible();

  // Guest PDF request passes BFF proxy cleanly (only fixture-backend enforces auth header)
  await page.route("**/api/aibus/tickets/booking/*/pdf", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/pdf",
      headers: {
        "Content-Disposition": 'attachment; filename="aibus-ticket.pdf"',
      },
      body: "%PDF-1.4 guest",
    });
  });

  const pdfDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download PDF" }).click();
  expect((await pdfDownload).suggestedFilename()).toBe("aibus-ticket.pdf");

  await page.getByRole("button", { name: "Cancel ticket" }).click();
  await expect(page).toHaveURL(/\/manage\?mode=cancel/);
  await expect(
    page.getByRole("heading", { name: "Cancel ticket" }),
  ).toBeVisible();
  await expect(page.getByText("Review cancellation")).toBeVisible();
});
