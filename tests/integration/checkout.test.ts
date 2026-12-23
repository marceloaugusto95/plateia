import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  cancelOrder,
  expireCheckout,
  settlePayment,
  startPayment,
  syncOrder,
} from "@/lib/checkout";
import type { Lang } from "@/lib/lang";
import { reserve } from "@/lib/orders";
import { createRoom } from "@/lib/rooms";
import { toOrderView } from "@/lib/views";
import { FakeGateway, pageOf } from "./fake-gateway";
import { endHold, seatsOf, sql, startWithCleanDatabase } from "./helpers";

let gateway: FakeGateway;
let roomId: string;

const orderFor = (buyerId: string, ...seatIds: string[]) =>
  reserve({ roomId, buyerId, seatIds });

const payClick = (orderId: string, buyerId = "ana", lang: Lang = "en") =>
  startPayment(
    { orderId, buyerId, lang, origin: "https://plateia.test" },
    gateway,
  );

/** Reserves, opens the payment page and pays on it. The site has not been told yet. */
async function paidOnTheProvider(buyerId: string, ...seatIds: string[]) {
  const order = await orderFor(buyerId, ...seatIds);
  await payClick(order.id, buyerId);
  const sessionId = pageOf(order.id);
  return { order, sessionId, paymentId: gateway.pay(sessionId) };
}

const settle = (orderId: string, paymentId: string) =>
  settlePayment({ orderId, paymentId }, gateway);

const statusOf = async (orderId: string) =>
  (
    await sql<{ status: string }>("select status from orders where id = $1", [
      orderId,
    ])
  )[0]?.status;

const ticketsOf = async (orderId: string) =>
  (
    await sql<{ seat_id: string }>(
      "select seat_id from tickets where order_id = $1 order by seat_id",
      [orderId],
    )
  ).map((ticket) => ticket.seat_id);

const minutesUntil = (date: Date) => (date.getTime() - Date.now()) / 60_000;

startWithCleanDatabase();

beforeEach(async () => {
  gateway = new FakeGateway();
  roomId = (await createRoom("ana")).id;
});

describe("startPayment", () => {
  it("opens one page and gives the same address on every click", async () => {
    const order = await orderFor("ana", "A1", "A2");

    const together = await Promise.all([
      payClick(order.id),
      payClick(order.id),
    ]);
    const later = await payClick(order.id);

    const [sessionId, page] = gateway.onlyPage();
    const urls = [...together, later].map(({ url }) => url);
    expect(new Set(urls)).toEqual(new Set([`https://pay.test/${sessionId}`]));
    expect(page.input.seats).toEqual([
      { seatId: "A1", priceCents: 18_000 },
      { seatId: "A2", priceCents: 18_000 },
    ]);
  });

  it("keeps the seats longer than the page lives, counting from the first click", async () => {
    const order = await orderFor("ana", "A1");
    await payClick(order.id);
    const [, page] = gateway.onlyPage();
    await sql(
      "update orders set hold_expires_at = hold_expires_at - interval '5 minutes' where id = $1",
      [order.id],
    );
    await payClick(order.id);

    expect(minutesUntil(page.input.expiresAt)).toBeCloseTo(31, 0);
    const [hold] = await sql<{ order: Date; seat: Date }>(
      `select hold_expires_at as "order", held_until as seat
         from orders join seats on seats.order_id = orders.id`,
    );
    expect(minutesUntil(hold!.seat)).toBeCloseTo(35, 0);
    expect(minutesUntil(hold!.order)).toBeCloseTo(30, 0);
  });

  it("tells the buyer when the page closes, not when the seats are let go", async () => {
    const order = await orderFor("ana", "A1");
    const deadline = async () => {
      const current = await syncOrder(
        { orderId: order.id, buyerId: "ana" },
        gateway,
      );
      return minutesUntil(new Date(toOrderView(current).expiresAt));
    };
    expect(await deadline()).toBeCloseTo(10, 0);
    await payClick(order.id);
    expect(await deadline()).toBeCloseTo(31, 0);
  });

  it("leaves a single page open when two tabs ask in different languages", async () => {
    const order = await orderFor("ana", "A1");
    let arrived = 0;
    let letBothGo = () => {};
    const both = new Promise<void>((resolve) => (letBothGo = resolve));
    gateway.beforeCreate = () => {
      arrived += 1;
      if (arrived === 2) letBothGo();
      return both;
    };

    const [english, portuguese] = await Promise.all([
      payClick(order.id, "ana", "en"),
      payClick(order.id, "ana", "pt"),
    ]);

    expect(portuguese).toEqual(english);
    const pages = [...gateway.pages.values()].map((page) => page.status);
    expect(pages.sort()).toEqual(["expired", "open"]);
  });

  it("does not open a page for a seat that was lost at the last moment", async () => {
    const order = await orderFor("ana", "A1");
    await endHold(order.id);
    await orderFor("bia", "A1");
    // As if the click had been a moment earlier, with the hold still running.
    await sql(
      "update orders set hold_expires_at = now() + interval '1 minute' where id = $1",
      [order.id],
    );

    await expect(payClick(order.id)).rejects.toMatchObject({
      code: "order_closed",
    });
    expect(gateway.pages.size).toBe(0);
  });

  it("does not open a page for someone else's order", async () => {
    const order = await orderFor("ana", "A1");
    await expect(payClick(order.id, "bia")).rejects.toMatchObject({
      code: "order_not_found",
    });
  });

  it("does not open a page once the hold ran out", async () => {
    const order = await orderFor("ana", "A1");
    await endHold(order.id);
    await expect(payClick(order.id)).rejects.toMatchObject({
      code: "order_closed",
    });
    expect(gateway.pages.size).toBe(0);
  });

  it("does not give the address of a page that is already over", async () => {
    const order = await orderFor("ana", "A1");
    await payClick(order.id);
    await sql(
      "update orders set checkout_started_at = now() - interval '32 minutes'",
    );

    await expect(payClick(order.id)).rejects.toMatchObject({
      code: "order_closed",
    });
  });

  it("can be tried again when the provider fails", async () => {
    const order = await orderFor("ana", "A1");
    gateway.failures.createCheckout = 1;
    await expect(payClick(order.id)).rejects.toThrow("createCheckout failed");

    await payClick(order.id);

    const [, page] = gateway.onlyPage();
    expect(page.input.attempt).toBe(1);
  });

  it("starts over with a full deadline when the retry comes too late", async () => {
    const order = await orderFor("ana", "A1");
    gateway.failures.createCheckout = 1;
    await expect(payClick(order.id)).rejects.toThrow("createCheckout failed");
    await sql(
      "update orders set checkout_started_at = now() - interval '2 minutes'",
    );

    await payClick(order.id);

    const [, page] = gateway.onlyPage();
    expect(page.input.attempt).toBe(2);
    expect(minutesUntil(page.input.expiresAt)).toBeCloseTo(31, 0);
  });

  it("closes the page if the order was cancelled while it was being created", async () => {
    const order = await orderFor("ana", "A1");
    gateway.beforeCreate = async () => {
      await cancelOrder({ orderId: order.id, buyerId: "ana" }, gateway);
    };

    await expect(payClick(order.id)).rejects.toMatchObject({
      code: "order_closed",
    });
    expect(gateway.onlyPage()[1].status).toBe("expired");
    expect(await seatsOf(roomId)).toEqual([]);
  });
});

describe("settlePayment", () => {
  it("sells the seats and issues one ticket for each", async () => {
    const { order, paymentId } = await paidOnTheProvider("ana", "A1", "A2");

    const settled = await settle(order.id, paymentId);

    expect(settled).toMatchObject({ id: order.id, status: "paid" });
    expect(await ticketsOf(order.id)).toEqual(["A1", "A2"]);
    expect(await seatsOf(roomId)).toEqual([
      { seat_id: "A1", status: "sold", order_id: order.id },
      { seat_id: "A2", status: "sold", order_id: order.id },
    ]);
  });

  it("changes nothing when the same confirmation arrives again", async () => {
    const { order, paymentId } = await paidOnTheProvider("ana", "A1", "A2");
    const confirm = () => settle(order.id, paymentId);

    await Promise.all([1, 2, 3, 4, 5].map(confirm));
    for (let again = 0; again < 5; again += 1) await confirm();

    expect(await ticketsOf(order.id)).toEqual(["A1", "A2"]);
    expect(await statusOf(order.id)).toBe("paid");
    expect(gateway.moneyReturned).toEqual([]);
  });

  it("still sells after the hold ran out if nobody took the seats", async () => {
    const { order, paymentId } = await paidOnTheProvider("ana", "A1");
    await endHold(order.id);

    await settle(order.id, paymentId);

    expect(await ticketsOf(order.id)).toEqual(["A1"]);
  });

  it("returns the whole amount when one of three seats was lost", async () => {
    const late = await paidOnTheProvider("ana", "A1", "A2", "A3");
    await endHold(late.order.id);
    const other = await orderFor("bia", "A2");

    await settle(late.order.id, late.paymentId);

    expect(await statusOf(late.order.id)).toBe("refunded");
    expect(gateway.moneyReturned).toEqual([late.paymentId]);
    expect(await ticketsOf(late.order.id)).toEqual([]);
    expect(await seatsOf(roomId)).toEqual([
      { seat_id: "A2", status: "held", order_id: other.id },
    ]);
  });

  it("returns the money of an order that a newer one had closed", async () => {
    const late = await paidOnTheProvider("ana", "A1");
    await endHold(late.order.id);
    const newer = await orderFor("ana", "B1");

    await settle(late.order.id, late.paymentId);

    expect(await statusOf(late.order.id)).toBe("refunded");
    expect(gateway.moneyReturned).toEqual([late.paymentId]);
    expect(await seatsOf(roomId)).toEqual([
      { seat_id: "B1", status: "held", order_id: newer.id },
    ]);
  });

  it("returns only the second payment when an order is paid twice", async () => {
    const { order, paymentId } = await paidOnTheProvider("ana", "A1");
    await settle(order.id, paymentId);

    await settle(order.id, "another-payment");
    await settle(order.id, "another-payment");

    expect(await statusOf(order.id)).toBe("paid");
    expect(gateway.moneyReturned).toEqual(["another-payment"]);
    expect(await ticketsOf(order.id)).toEqual(["A1"]);
  });

  it("returns a second payment even when the first try fails", async () => {
    const { order, paymentId } = await paidOnTheProvider("ana", "A1");
    await settle(order.id, paymentId);
    gateway.failures.refund = 1;
    await expect(settle(order.id, "another-payment")).rejects.toThrow();

    await settle(order.id, "another-payment");

    expect(gateway.moneyReturned).toEqual(["another-payment"]);
  });

  it.each([
    { name: "failed", prepare: () => void (gateway.failures.refund = 1) },
    {
      name: "went through without an answer",
      prepare: () => void (gateway.loseRefundAnswer = true),
    },
  ])(
    "finishes a refund that $name, without returning the money twice",
    async ({ prepare }) => {
      const { order, paymentId } = await paidOnTheProvider("ana", "A1");
      await endHold(order.id);
      await orderFor("bia", "A1");
      prepare();
      await expect(settle(order.id, paymentId)).rejects.toThrow();
      expect(await statusOf(order.id)).toBe("refund_pending");

      await settle(order.id, paymentId);

      expect(await statusOf(order.id)).toBe("refunded");
      expect(gateway.moneyReturned).toEqual([paymentId]);
    },
  );

  it("answers null for an order that no longer exists", async () => {
    expect(
      await settle("00000000-0000-4000-8000-000000000000", "payment"),
    ).toBeNull();
    expect(gateway.moneyReturned).toEqual([]);
  });
});

describe("cancelOrder", () => {
  const cancel = (orderId: string, buyerId = "ana") =>
    cancelOrder({ orderId, buyerId }, gateway);

  it("frees the seats of an order without a payment page", async () => {
    const order = await orderFor("ana", "A1", "A2");
    expect((await cancel(order.id)).status).toBe("cancelled");
    expect(await seatsOf(roomId)).toEqual([]);
  });

  it("closes the payment page before it frees the seats", async () => {
    const order = await orderFor("ana", "A1");
    await payClick(order.id);
    let seatsWhileClosing: unknown[] = [];
    gateway.beforeClose = async () => {
      seatsWhileClosing = await seatsOf(roomId);
    };

    await cancel(order.id);

    expect(seatsWhileClosing).toHaveLength(1);
    expect(gateway.onlyPage()[1].status).toBe("expired");
    expect(await seatsOf(roomId)).toEqual([]);
  });

  it("ends as paid when the page had just been paid", async () => {
    const { order } = await paidOnTheProvider("ana", "A1");

    expect((await cancel(order.id)).status).toBe("paid");
    expect(await ticketsOf(order.id)).toEqual(["A1"]);
  });

  it("keeps the seats when the provider cannot confirm that the page is closed", async () => {
    const order = await orderFor("ana", "A1");
    await payClick(order.id);
    gateway.failures.readCheckout = 1;

    await expect(cancel(order.id)).rejects.toThrow("readCheckout failed");
    expect(await seatsOf(roomId)).toHaveLength(1);
  });

  it("returns the money if a payment still arrives afterwards", async () => {
    const order = await orderFor("ana", "A1");
    await cancel(order.id);

    await settle(order.id, "late-payment");

    expect(await statusOf(order.id)).toBe("refunded");
    expect(gateway.moneyReturned).toEqual(["late-payment"]);
    expect(await seatsOf(roomId)).toEqual([]);
  });

  it("does not cancel someone else's order", async () => {
    const order = await orderFor("ana", "A1");
    await expect(cancel(order.id, "bia")).rejects.toMatchObject({
      code: "order_not_found",
    });
    expect(await seatsOf(roomId)).toHaveLength(1);
  });
});

describe("expireCheckout", () => {
  it("frees the seats when the payment page expires", async () => {
    const order = await orderFor("ana", "A1");
    await payClick(order.id);

    await expireCheckout({
      orderId: order.id,
      sessionId: pageOf(order.id),
    });

    expect(await statusOf(order.id)).toBe("expired");
    expect(await seatsOf(roomId)).toEqual([]);
  });

  it("ignores a page that was replaced by a newer one", async () => {
    const order = await orderFor("ana", "A1");
    await payClick(order.id);

    await expireCheckout({ orderId: order.id, sessionId: "older-page" });

    expect(await statusOf(order.id)).toBe("awaiting_payment");
    expect(await seatsOf(roomId)).toHaveLength(1);
  });

  it("does not touch an order that was paid", async () => {
    const { order, sessionId, paymentId } = await paidOnTheProvider(
      "ana",
      "A1",
    );
    await settle(order.id, paymentId);

    await expireCheckout({ orderId: order.id, sessionId });

    expect(await statusOf(order.id)).toBe("paid");
  });
});

describe("syncOrder", () => {
  const sync = (orderId: string, buyerId = "ana") =>
    syncOrder({ orderId, buyerId }, gateway);

  it("asks the provider and issues the tickets if the page was paid", async () => {
    const { order } = await paidOnTheProvider("ana", "A1");
    expect((await sync(order.id)).status).toBe("paid");
    expect(await ticketsOf(order.id)).toEqual(["A1"]);
  });

  it("frees the seats if the page expired", async () => {
    const order = await orderFor("ana", "A1");
    await payClick(order.id);
    await gateway.closeCheckout(gateway.onlyPage()[0]);

    expect((await sync(order.id)).status).toBe("expired");
    expect(await seatsOf(roomId)).toEqual([]);
  });

  it("keeps waiting while the page is open", async () => {
    const order = await orderFor("ana", "A1");
    await payClick(order.id);
    expect((await sync(order.id)).status).toBe("awaiting_payment");
  });

  it("finishes a pending refund", async () => {
    const { order, paymentId } = await paidOnTheProvider("ana", "A1");
    await endHold(order.id);
    await orderFor("bia", "A1");
    gateway.failures.refund = 1;
    await expect(settle(order.id, paymentId)).rejects.toThrow();

    expect((await sync(order.id)).status).toBe("refunded");
  });

  it("answers with what it knows when the provider is down", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { order } = await paidOnTheProvider("ana", "A1");
    gateway.failures.readCheckout = 1;

    expect((await sync(order.id)).status).toBe("awaiting_payment");
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });

  it("does not show someone else's order", async () => {
    const order = await orderFor("ana", "A1");
    await expect(sync(order.id, "bia")).rejects.toMatchObject({
      code: "order_not_found",
    });
  });
});
