import { expect, test } from "@playwright/test";

test("RedBus landing city popover, calendar picker, and FAQ tabs work cleanly", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");

  // Hero and floating search widget
  const fromInput = page.getByRole("combobox", { name: "From", exact: true });
  const toInput = page.getByRole("combobox", { name: "To", exact: true });

  await fromInput.click();
  await expect(fromInput.locator("..").locator("..")).toHaveClass(/focused/);
  await expect(toInput.locator("..").locator("..")).toHaveClass(/dimmed/);
  await expect(page.getByText(/Top cities/i)).toBeVisible();

  await fromInput.fill("Pune");
  await page.getByRole("option", { name: /Pune/i }).first().click();

  // Picking From should auto-focus To
  await expect(toInput).toBeFocused();

  // Custom date calendar popover
  const dateTrigger = page.locator(".rb-date-trigger");
  await dateTrigger.click();
  const calendarDialog = page.locator(".rb-date-popover");
  await expect(calendarDialog).toBeVisible();
  await expect(calendarDialog.locator(".rb-cal-day").first()).toBeVisible();

  // Navigate next month and pick an enabled date
  await calendarDialog.getByRole("button", { name: /Next month/i }).click();
  await calendarDialog.locator(".rb-cal-day:not(:disabled)").nth(5).click();
  await expect(calendarDialog).toBeHidden();

  // FAQ category tabs
  await page.getByRole("tab", { name: "Payment" }).click();
  await expect(page.getByRole("tab", { name: "Payment" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
});

test("SRP search bar docks into navbar on scroll down, restores on scroll up, and bus card opens bottom drawer", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(
    "/search?fromCityId=101&toCityId=103&from=Pune&to=Mumbai&journeyDate=2030-01-01",
  );

  await expect(page.getByText("1 bus found")).toBeVisible();
  await expect(
    page.getByRole("tab", { name: "Cancellation policy" }),
  ).toBeVisible();
  await expect(
    page.getByRole("tab", { name: /Boarding & Dropping/ }),
  ).toBeVisible();

  // Initially not docked
  await expect(page.locator(".rb-srp-search-holder")).not.toHaveClass(
    /docked-hidden/,
  );
  await expect(page.locator(".rb-topbar-docked")).toHaveCount(0);

  // Ensure document has enough height when fixture has 1 bus, then scroll down
  await page.evaluate(() => {
    document.body.style.minHeight = "2200px";
    window.scrollTo(0, 260);
  });

  await expect(page.locator(".rb-topbar-docked")).toBeVisible();
  await expect(page.locator(".rb-navbar-docked-search")).toBeVisible();
  await expect(page.locator(".rb-topbar-docked .rb-srp-subbar")).toBeVisible();
  await expect(page.locator(".rb-srp-search-holder")).toHaveClass(
    /docked-hidden/,
  );

  // Scroll back up to top -> restores inline search bar and un-docks navbar
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(page.locator(".rb-topbar-docked")).toHaveCount(0);
  await expect(page.locator(".rb-srp-search-holder")).not.toHaveClass(
    /docked-hidden/,
  );

  // Click bus card body directly to open bottom-anchored seat drawer
  await page
    .locator(".rb-bus-card")
    .first()
    .click({ position: { x: 40, y: 40 } });
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Choose your seats" }),
  ).toBeVisible();

  const metrics = await dialog.evaluate((el) => ({
    bottom: Math.round(el.getBoundingClientRect().bottom),
    innerHeight: window.innerHeight,
  }));
  expect(Math.abs(metrics.bottom - metrics.innerHeight)).toBeLessThanOrEqual(2);

  await expect(dialog.locator(".rb-seat-legend-table")).toBeVisible();
  await dialog.getByRole("tab", { name: /Boarding point/i }).click();
  await expect(dialog.locator(".rb-stop-timeline").first()).toBeVisible();

  // Select available seat A1, open price breakup, continue to Step 2, then click Step 1 in stepper to go back
  await dialog.getByRole("button", { name: /A1.*Available/ }).click();
  await dialog.getByRole("button", { name: /Price breakup/i }).click();
  const breakup = dialog.getByRole("dialog", { name: "Price breakup" });
  await expect(breakup).toBeVisible();
  await expect(breakup.getByText(/Tax Excluded · 1 seat/i)).toBeVisible();
  await expect(breakup.getByText("₹475").first()).toBeVisible();
  await dialog.getByRole("button", { name: "Close price breakup" }).click();

  await dialog
    .getByRole("button", {
      name: "Select boarding & dropping points",
      exact: true,
    })
    .click();
  await expect(
    dialog.getByRole("heading", { name: "Choose your stops" }),
  ).toBeVisible();

  await dialog.getByRole("button", { name: /Select seats/i }).click();
  await expect(
    dialog.getByRole("heading", { name: "Choose your seats" }),
  ).toBeVisible();
});

test("Travel Equal sheet opens from Booking for women without toggling switch", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");
  const womenSwitch = page.getByRole("switch", { name: /Booking for women/i });
  await expect(womenSwitch).not.toBeChecked();
  await page.getByRole("button", { name: "Know more" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByText(/TRAVEL EQUAL/i)).toBeVisible();
  await expect(
    sheet.getByText(/Making intercity bus travel safer/i),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
  await page.keyboard.press("Escape");
  await expect(womenSwitch).not.toBeChecked();
});
