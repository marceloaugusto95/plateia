import { AxeBuilder } from "@axe-core/playwright";
import {
  expect,
  type Browser,
  type Locator,
  type Page,
} from "@playwright/test";
import { dictionaryOf, type Dictionary } from "@/lib/i18n";
import type { Lang } from "@/lib/lang";
import type { Look } from "@/lib/screen/room";
import { seatInfo } from "@/lib/seats";

/** What a person does on the site, in either language. */
export class Visitor {
  readonly page: Page;
  readonly t: Dictionary;
  readonly #lang: Lang;

  constructor(page: Page, lang: Lang = "en") {
    this.page = page;
    this.t = dictionaryOf(lang);
    this.#lang = lang;
  }

  async enter() {
    await this.page.goto(this.#lang === "en" ? "/" : "/pt");
    await this.button(this.t.home.enter).click();
    await this.waitUntilLive();
  }

  async waitUntilLive() {
    const live = this.page.getByText(this.t.room.connection.live, {
      exact: true,
    });
    await expect(live).toBeVisible();
  }

  /** Someone else opens the link of this room, in another browser. */
  async invite(browser: Browser): Promise<Visitor> {
    const address = await this.page
      .getByRole("link", { name: this.t.share.link, includeHidden: true })
      .getAttribute("href");
    const page = await (await browser.newContext()).newPage();
    await page.goto(address!);
    return new Visitor(page, this.#lang);
  }

  button(name: string): Locator {
    return this.page.getByRole("button", { name, exact: true });
  }

  payButton(): Locator {
    return this.page.getByRole("button", {
      name: new RegExp(`^${this.t.payment.pay("")}`),
    });
  }

  seat(id: string): Locator {
    const { row, number } = seatInfo(id);
    return this.page.getByRole("button", {
      name: new RegExp(`^${this.t.room.seat(row, number, "")}`),
    });
  }

  async expectSeat(id: string, look: Look) {
    const name = new RegExp(`, ${this.t.room.looks[look]}$`);
    await expect(this.seat(id)).toHaveAccessibleName(name);
  }

  async reserve(...seatIds: string[]) {
    for (const id of seatIds) await this.seat(id).click();
    await this.button(this.t.order.reserve).click();
  }

  /** From the room to the payment page and back. */
  async pay() {
    await this.payButton().click();
    await this.page.waitForURL("**/pay/*");
    await this.payButton().click();
    await expect(this.page.getByText(this.t.order.paid)).toBeVisible();
  }

  ticket(seatId: string): Locator {
    return this.page.getByRole("link", { name: this.t.tickets.open(seatId) });
  }

  async expectAccessiblePage() {
    const { violations } = await new AxeBuilder({ page: this.page }).analyze();
    expect(
      violations.map(({ id, nodes }) => ({
        id,
        where: nodes.map((node) => node.target.join(" ")),
      })),
    ).toEqual([]);

    const small = await this.page
      .locator("a, button, summary")
      .evaluateAll((targets) =>
        targets
          .filter((target) => {
            const { width, height } = target.getBoundingClientRect();
            return width > 0 && Math.min(width, height) < 24;
          })
          .map((target) => target.textContent),
      );
    expect(small, "targets smaller than 24 by 24 pixels").toEqual([]);

    // A screen reader only announces what changes in a region it already knows.
    const unknown = await this.page
      .getByRole("status", { includeHidden: true })
      .evaluateAll(
        (regions) =>
          regions.filter((node) => getComputedStyle(node).display === "none")
            .length,
      );
    expect(unknown, "regions that will not be announced").toBe(0);
  }
}
