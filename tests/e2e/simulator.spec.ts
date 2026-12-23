import { expect, test } from "@playwright/test";
import { Visitor } from "./visitor";

test("300 buyers never get a seat twice, nor the one that is already yours", async ({
  browser,
  page,
}) => {
  const ana = new Visitor(page);
  const { t } = ana;
  await ana.enter();
  await ana.reserve("B6", "B7");
  await ana.expectSeat("B6", "mine");
  const bia = await ana.invite(browser);
  await expect(bia.page.getByText(t.simulator.guest)).toBeVisible();
  await expect(bia.button(t.simulator.run)).toHaveCount(0);

  await ana.button(t.simulator.run).click();

  const row = (name: string) =>
    page.getByRole("row", { name: new RegExp(`^${name}`) }).getByRole("cell");
  // The whole run takes a few seconds.
  await expect(row(t.simulator.doubleSold).last()).toHaveText("0", {
    timeout: 30_000,
  });
  await expect(row(t.simulator.attempts)).toHaveText(["300", "300"]);
  await ana.expectSeat("B6", "mine");
  await bia.expectSeat("B6", "held");

  const sold = bia.page.getByRole("button", { name: /, sold$/ });
  const tickets = Number(await row(t.simulator.tickets).last().textContent());
  await expect(sold).toHaveCount(tickets);

  await ana.button(t.simulator.release).click();
  await expect(sold).toHaveCount(0);
  await ana.expectSeat("B7", "mine");
});
