import { expect, test } from "@playwright/test";
import { Visitor } from "./visitor";

test("a room that is over offers a new one", async ({ page }) => {
  const visitor = new Visitor(page);
  const { t } = visitor;
  const response = await page.goto("/s/a-room-that-is-over");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: t.gone.title })).toBeVisible();

  await visitor.button(t.room.open).click();
  await visitor.waitUntilLive();
});

test("a wrong address is answered in the language of the visitor", async ({
  page,
}) => {
  const { t } = new Visitor(page, "pt");
  await page.goto("/no/such/page");
  await page.getByRole("link", { name: "pt", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: t.missing.title }),
  ).toBeVisible();
  const response = await page.goto("/t/AAAA-BBBB-CCCC");
  expect(response?.status()).toBe(404);
  await expect(
    page.getByRole("heading", { name: t.missing.title }),
  ).toBeVisible();
});

test("a payment page that was already used says so", async ({ page }) => {
  const visitor = new Visitor(page);
  const { t } = visitor;
  await visitor.enter();
  await visitor.reserve("H1");
  await visitor.payButton().click();
  await page.waitForURL("**/pay/*");
  const address = page.url();
  await visitor.payButton().click();
  await expect(page.getByText(t.order.paid)).toBeVisible();

  await page.goto(address);
  await expect(
    page.getByRole("heading", { name: t.payment.closedTitle }),
  ).toBeVisible();
});
