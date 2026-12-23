import { describe, expect, it } from "vitest";
import { reserve } from "@/lib/orders";
import { createRoom } from "@/lib/rooms";
import {
  endHold,
  seatsOf,
  split,
  sql,
  startWithCleanDatabase,
} from "./helpers";

describe("reserve", () => {
  startWithCleanDatabase();

  it("holds the chosen seats for ten minutes", async () => {
    const room = await createRoom("ana");
    const order = await reserve({
      roomId: room.id,
      buyerId: "ana",
      seatIds: ["B4", "B3"],
    });

    expect(order).toMatchObject({
      roomId: room.id,
      buyerId: "ana",
      status: "held",
      seatIds: ["B3", "B4"],
      amountCents: 36_000,
    });
    const minutes = (order.holdExpiresAt.getTime() - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(9.8);
    expect(minutes).toBeLessThan(10.2);
    expect(await seatsOf(room.id)).toEqual([
      { seat_id: "B3", status: "held", order_id: order.id },
      { seat_id: "B4", status: "held", order_id: order.id },
    ]);
  });

  it("says which seats were lost and holds none of the others", async () => {
    const room = await createRoom("ana");
    await reserve({ roomId: room.id, buyerId: "ana", seatIds: ["A2", "A3"] });

    await expect(
      reserve({
        roomId: room.id,
        buyerId: "bia",
        seatIds: ["A1", "A2", "A3", "A4"],
      }),
    ).rejects.toMatchObject({
      code: "seats_taken",
      details: { seatIds: ["A2", "A3"] },
    });
    expect((await seatsOf(room.id)).map((seat) => seat.seat_id)).toEqual([
      "A2",
      "A3",
    ]);
  });

  it.each([
    { name: "no seats", seatIds: [] },
    { name: "five seats", seatIds: ["A1", "A2", "A3", "A4", "A5"] },
    { name: "a repeated seat", seatIds: ["A1", "A1"] },
    { name: "a seat that does not exist", seatIds: ["A1", "Z9"] },
  ])("rejects an order with $name", async ({ seatIds }) => {
    const room = await createRoom("ana");
    await expect(
      reserve({ roomId: room.id, buyerId: "ana", seatIds }),
    ).rejects.toMatchObject({ code: "invalid_request" });
  });

  it("gives a seat to the next buyer once the hold runs out", async () => {
    const room = await createRoom("ana");
    const late = await reserve({
      roomId: room.id,
      buyerId: "ana",
      seatIds: ["A1"],
    });
    await endHold(late.id);

    const order = await reserve({
      roomId: room.id,
      buyerId: "bia",
      seatIds: ["A1"],
    });

    expect(await seatsOf(room.id)).toEqual([
      { seat_id: "A1", status: "held", order_id: order.id },
    ]);
  });

  it("lets buyers order again after their own hold runs out, closing the old order", async () => {
    const room = await createRoom("ana");
    const late = await reserve({
      roomId: room.id,
      buyerId: "ana",
      seatIds: ["A1", "A2"],
    });
    await endHold(late.id);

    const order = await reserve({
      roomId: room.id,
      buyerId: "ana",
      seatIds: ["A2"],
    });

    expect(order.id).not.toBe(late.id);
    expect(
      await sql("select status from orders where id = $1", [late.id]),
    ).toEqual([{ status: "expired" }]);
    expect(await seatsOf(room.id)).toEqual([
      { seat_id: "A2", status: "held", order_id: order.id },
    ]);
  });

  it("allows one open order per buyer", async () => {
    const room = await createRoom("ana");
    await reserve({ roomId: room.id, buyerId: "ana", seatIds: ["A1"] });

    await expect(
      reserve({ roomId: room.id, buyerId: "ana", seatIds: ["B1"] }),
    ).rejects.toMatchObject({ code: "open_order" });
  });

  it("allows one open order per buyer even when two different ones arrive together", async () => {
    const room = await createRoom("ana");
    const { orders, refusals } = split(
      await Promise.allSettled(
        ["A1", "B1", "C1", "D1"].map((seatId) =>
          reserve({ roomId: room.id, buyerId: "ana", seatIds: [seatId] }),
        ),
      ),
    );

    expect(orders).toHaveLength(1);
    expect(refusals).toEqual(["open_order", "open_order", "open_order"]);
    expect(await seatsOf(room.id)).toHaveLength(1);
  });

  it("answers a repeated request with the same order", async () => {
    const room = await createRoom("ana");
    const request = {
      roomId: room.id,
      buyerId: "ana",
      seatIds: ["A1", "A2"],
    };

    const together = await Promise.all([1, 2, 3].map(() => reserve(request)));
    const later = await reserve({ ...request, seatIds: ["A2", "A1"] });

    expect(new Set([...together, later].map((order) => order.id)).size).toBe(1);
  });

  it("does not sell in a room that is closed or unknown", async () => {
    const room = await createRoom("ana");
    await sql("update rooms set sales_end_at = now() where id = $1", [room.id]);

    await expect(
      reserve({ roomId: room.id, buyerId: "ana", seatIds: ["A1"] }),
    ).rejects.toMatchObject({ code: "sales_closed" });
    await expect(
      reserve({ roomId: "unknown", buyerId: "ana", seatIds: ["A1"] }),
    ).rejects.toMatchObject({ code: "room_not_found" });
  });
});
