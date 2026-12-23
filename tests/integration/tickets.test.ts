import { describe, expect, it } from "vitest";
import { settlePayment } from "@/lib/checkout";
import { reserve } from "@/lib/orders";
import { createRoom } from "@/lib/rooms";
import { findTicket, listTickets } from "@/lib/tickets";
import { FakeGateway } from "./fake-gateway";
import { startWithCleanDatabase } from "./helpers";

describe("tickets", () => {
  startWithCleanDatabase();

  it("can be found by their code, and only by it", async () => {
    const room = await createRoom("ana");
    const order = await reserve({
      roomId: room.id,
      buyerId: "ana",
      seatIds: ["A10", "A2"],
    });
    await settlePayment(
      { orderId: order.id, paymentId: "payment" },
      new FakeGateway(),
    );

    const tickets = await listTickets(order.id);

    expect(tickets.map((ticket) => ticket.seatId)).toEqual(["A2", "A10"]);
    for (const { code, seatId } of tickets) {
      expect(code).toMatch(/^[2-9A-Z]{4}-[2-9A-Z]{4}-[2-9A-Z]{4}$/);
      expect(await findTicket(code)).toMatchObject({
        code,
        seatId,
        roomId: room.id,
        priceCents: 18_000,
      });
    }
    expect(await findTicket("AAAA-AAAA-AAAA")).toBeNull();
  });
});
