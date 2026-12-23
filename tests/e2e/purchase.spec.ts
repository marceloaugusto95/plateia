import { expect, test } from "@playwright/test";
import { LOCALES } from "@/lib/i18n";
import { LANGS } from "@/lib/lang";
import { Visitor } from "./visitor";

for (const lang of LANGS) {
  test(`goes from the home page to a valid ticket (${lang})`, async ({
    page,
  }) => {
    const visitor = new Visitor(page, lang);
    const { t } = visitor;
    await visitor.enter();

    await visitor.reserve("B6", "B7");
    await expect(page.getByRole("timer")).toHaveText(/^(10:00|9:5\d)$/);
    await visitor.expectSeat("B6", "mine");

    await visitor.pay();
    await visitor.ticket("B6").click();

    await expect(page.getByText(t.ticket.valid)).toBeVisible();
    await expect(page.getByRole("img", { name: t.ticket.code })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", LOCALES[lang]);

    await page.getByRole("link", { name: t.payment.room }).click();
    await visitor.expectSeat("B7", "mine");
    await expect(visitor.ticket("B7")).toBeVisible();
  });
}

test("keeps the seats of someone who comes back without paying", async ({
  page,
}) => {
  const visitor = new Visitor(page);
  const { t } = visitor;
  await visitor.enter();
  await visitor.reserve("D1");
  await visitor.payButton().click();
  await page.getByRole("link", { name: t.payment.back }).click();

  await visitor.expectSeat("D1", "mine");
  await expect(visitor.button(t.order.payAgain)).toBeVisible();

  await visitor.button(t.order.giveUp).click();
  await expect(page.getByText(t.order.cancelled)).toBeVisible();
  await visitor.expectSeat("D1", "free");
});

test("does not let anyone choose more than 4 seats, or a second order", async ({
  page,
}) => {
  const visitor = new Visitor(page);
  const { t } = visitor;
  await visitor.enter();
  for (const id of ["E1", "E2", "E3", "E4", "E5"]) {
    await visitor.seat(id).click();
  }
  await expect(page.getByText(t.order.limit)).toBeVisible();
  await expect(visitor.seat("E5")).toHaveAttribute("aria-pressed", "false");

  await visitor.button(t.order.reserve).click();
  await visitor.expectSeat("E4", "mine");
  await visitor.seat("E5").click();
  await expect(page.getByText(t.errors.open_order)).toBeVisible();
});
