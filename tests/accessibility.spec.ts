import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("primary screens and seat picker pass automated WCAG A/AA checks", async ({
  page,
}) => {
  test.slow();
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of [
    "/",
    "/offers",
    "/cancellation-policy",
    "/manage",
    "/help",
    "/account",
    "/bookings",
    "/payment/complete?order_id=missing-test",
  ]) {
    await page.goto(path);
    if (path === "/account" || path === "/bookings")
      await expect(
        page.getByRole("heading", { name: "Sign in to AiBus" }),
      ).toBeVisible();
    const scan = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(scan.violations, path).toEqual([]);
  }
  await page.goto(
    "/search?fromCityId=101&toCityId=103&from=Pune&to=Mumbai&journeyDate=2030-01-01",
  );
  const trigger = page.getByRole("button", { name: "View seats" });
  await trigger.click();
  await expect(
    page.getByRole("button", { name: /A1.*Available/ }),
  ).toBeVisible();
  const scan = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(scan.violations).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await page.goto("/");
  await page.getByRole("button", { name: /Account menu/i }).click();
  await page.getByRole("button", { name: "Use dark theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.keyboard.press("Escape");
  await expect(page.locator(".topbar .brand")).toHaveCSS(
    "color",
    "rgb(245, 246, 250)",
  );
  const dark = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(dark.violations).toEqual([]);
});
