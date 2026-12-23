import { beforeEach, describe, expect, it } from "vitest";
import { reserve, type Order } from "@/lib/orders";
import {
  findSimulatedPage,
  paySimulatedCheckout,
  simulatedGateway as gateway,
} from "@/lib/payments/simulated";
import { createRoom } from "@/lib/rooms";
import { sql, startWithCleanDatabase } from "./helpers";

describe("simulated payment page", () => {
  startWithCleanDatabase();
  let order: Order;

  beforeEach(async () => {
    const room = await createRoom("ana");
    order = await reserve({
      roomId: room.id,
      buyerId: "ana",
      seatIds: ["A1"],
    });
  });

  const open = (attempt = 1) =>
    gateway.createCheckout({
      orderId: order.id,
      attempt,
      seats: [{ seatId: "A1", priceCents: 18_000 }],
      expiresAt: new Date(Date.now() + 60_000),
      lang: "en",
      roomId: order.roomId,
      origin: "https://plateia.test",
    });

  it("gives the same page for the same attempt", async () => {
    const [first, second] = await Promise.all([open(), open()]);
    expect(second).toEqual(first);
    expect(first.url).toBe(`https://plateia.test/pay/${first.sessionId}`);
    expect((await open(2)).sessionId).not.toBe(first.sessionId);
  });

  it("can be paid once and then refunded", async () => {
    const { sessionId } = await open();
    expect(await gateway.readCheckout(sessionId)).toEqual({
      status: "open",
      paymentId: null,
    });

    expect(await paySimulatedCheckout(sessionId)).toEqual({
      orderId: order.id,
      paymentId: sessionId,
    });
    await gateway.closeCheckout(sessionId);
    expect(await gateway.readCheckout(sessionId)).toEqual({
      status: "paid",
      paymentId: sessionId,
    });

    await gateway.refund(sessionId);
    await gateway.refund(sessionId);
    const [row] = await sql("select status from simulated_checkouts");
    expect(row).toEqual({ status: "refunded" });
    expect((await gateway.readCheckout(sessionId)).status).toBe("paid");
  });

  it("gives the same payment to who presses the button again", async () => {
    const { sessionId } = await open();
    const payment = await paySimulatedCheckout(sessionId);
    expect(await paySimulatedCheckout(sessionId)).toEqual(payment);

    await gateway.refund(sessionId);
    expect(await paySimulatedCheckout(sessionId)).toEqual(payment);
    const [row] = await sql("select status from simulated_checkouts");
    expect(row).toEqual({ status: "refunded" });
  });

  it("knows what is being paid, and whether it still can be", async () => {
    const { sessionId } = await open();
    const page = {
      roomId: order.roomId,
      seatIds: ["A1"],
      amountCents: 18_000,
      isOpen: true,
    };
    expect(await findSimulatedPage(sessionId)).toEqual(page);
    await gateway.closeCheckout(sessionId);
    expect(await findSimulatedPage(sessionId)).toEqual({
      ...page,
      isOpen: false,
    });
    expect(await findSimulatedPage("unknown")).toBeNull();
  });

  it("cannot be paid after it closes", async () => {
    const { sessionId } = await open();
    await gateway.closeCheckout(sessionId);
    expect((await gateway.readCheckout(sessionId)).status).toBe("expired");
    expect(await paySimulatedCheckout(sessionId)).toBeNull();
  });

  it("cannot be paid after its time is over", async () => {
    const { sessionId } = await open();
    await sql("update simulated_checkouts set expires_at = now()");
    expect((await gateway.readCheckout(sessionId)).status).toBe("expired");
    expect(await paySimulatedCheckout(sessionId)).toBeNull();
  });
});
