import { expect, test } from "@playwright/test";
import { Visitor } from "./visitor";

test("each browser sees what the other one does", async ({ browser, page }) => {
  const ana = new Visitor(page, "pt");
  await ana.enter();
  const bia = await ana.invite(browser);
  // The link also carried the language.
  await bia.waitUntilLive();

  await ana.reserve("C3", "C4");
  await bia.expectSeat("C3", "held");
  await bia.expectSeat("C4", "held");

  await ana.button(ana.t.order.giveUp).click();
  await bia.expectSeat("C3", "free");

  await bia.reserve("C3");
  await bia.pay();
  await ana.expectSeat("C3", "sold");
  await bia.expectSeat("C3", "mine");
});

test("a seat that is chosen on two screens stays with whoever reserves first", async ({
  browser,
  page,
}) => {
  const ana = new Visitor(page);
  await ana.enter();
  const bia = await ana.invite(browser);
  await bia.waitUntilLive();

  await bia.seat("A1").click();
  await bia.seat("A2").click();
  await ana.reserve("A1");

  await expect(bia.page.getByText(bia.t.order.lost("A1", 1))).toBeVisible();
  await expect(bia.seat("A2")).toHaveAttribute("aria-pressed", "true");
  await bia.button(bia.t.order.reserve).click();
  await bia.expectSeat("A2", "mine");
  await bia.expectSeat("A1", "held");
});

test("a screen that missed the news learns it when it tries to reserve", async ({
  browser,
  page,
}) => {
  const ana = new Visitor(page);
  await ana.enter();
  const bia = await ana.invite(browser);
  await bia.waitUntilLive();
  await bia.page.route("**/live", (route) => route.abort());
  await bia.page.reload();

  await bia.seat("A1").click();
  await bia.seat("A2").click();
  await ana.reserve("A1");
  await ana.expectSeat("A1", "mine");
  await bia.button(bia.t.order.reserve).click();

  await expect(bia.page.getByText(bia.t.seatsTaken("A1", 1))).toBeVisible();
  await bia.expectSeat("A1", "held");
  await bia.expectSeat("A2", "free");
});
