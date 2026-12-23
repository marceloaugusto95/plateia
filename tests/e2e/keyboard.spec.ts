import { expect, test, type Locator, type Page } from "@playwright/test";
import { Visitor } from "./visitor";

async function tabTo(page: Page, target: Locator) {
  for (let presses = 0; presses < 30; presses += 1) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((node) => node === document.activeElement)) {
      return;
    }
  }
  throw new Error(`Tab never got to ${target}`);
}

test("a chosen seat stands out in high contrast mode", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  const visitor = new Visitor(page);
  await visitor.enter();
  const colorOf = (seatId: string) =>
    visitor
      .seat(seatId)
      .locator("span")
      .last()
      .evaluate((node) => getComputedStyle(node).backgroundColor);
  await visitor.seat("A1").click();
  expect(await colorOf("A1")).not.toBe(await colorOf("A2"));
});

test("buys seats with the keyboard alone, on pages that axe approves", async ({
  page,
}) => {
  const visitor = new Visitor(page);
  const { t } = visitor;
  const press = (key: string) => page.keyboard.press(key);

  await page.goto("/");
  await visitor.expectAccessiblePage();
  await tabTo(page, visitor.button(t.home.enter));
  await press("Enter");
  await visitor.waitUntilLive();
  await visitor.expectAccessiblePage();

  await tabTo(page, visitor.seat("A1"));
  await press("ArrowDown");
  await press("End");
  await expect(visitor.seat("B12")).toBeFocused();
  await press("Space");
  await press("ArrowLeft");
  await press("Space");
  await expect(visitor.seat("B11")).toHaveAttribute("aria-pressed", "true");

  // The whole map is a single stop, so one Tab leaves it.
  await press("Tab");
  await expect(visitor.button(t.order.reserve)).toBeFocused();
  await press("Enter");
  await visitor.expectSeat("B11", "mine");
  await visitor.expectAccessiblePage();

  await press("Tab");
  await expect(visitor.payButton()).toBeFocused();
  await press("Enter");
  await page.waitForURL("**/pay/*");
  await visitor.expectAccessiblePage();
  await tabTo(page, visitor.payButton());
  await press("Enter");

  await expect(page.getByText(t.order.paid)).toBeVisible();
  await tabTo(page, visitor.ticket("B11"));
  await press("Enter");
  await expect(page.getByText(t.ticket.valid)).toBeVisible();
  await visitor.expectAccessiblePage();
});
