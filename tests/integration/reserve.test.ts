import { describe, expect, it } from "vitest";
import { DomainError } from "@/lib/errors";
import { reserve, type Order } from "@/lib/orders";
import { createRoom } from "@/lib/rooms";
import { SEAT_IDS } from "@/lib/seats";
import { sql, useCleanDatabase } from "./helpers";

type SeatRow = { seat_id: string; status: string; order_id: string | null };

const seatsOf = (roomId: string) =>
  sql<SeatRow>(
    "select seat_id, status, order_id from seats where room_id = $1 and status <> 'free'",
    [roomId],
  );

const endHold = (orderId: string) =>
  sql(
    `with lapsed as (
       update orders set hold_expires_at = now() - interval '1 second' where id = $1 returning id
     )
     update seats set held_until = now() - interval '1 second'
      where order_id in (select id from lapsed)`,
    [orderId],
  );

function split(results: PromiseSettledResult<Order>[]) {
  const orders: Order[] = [];
  const refusals: unknown[] = [];
  for (const result of results) {
    if (result.status === "fulfilled") orders.push(result.value);
    else {
      const { reason } = result;
      refusals.push(reason instanceof DomainError ? reason.code : reason);
    }
  }
  return { orders, refusals };
}

/** Small deterministic generator, so that a failure can be repeated. */
function randomFrom(seed: number) {
  let state = seed;
  return (limit: number) => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state % limit;
  };
}

describe("reserve", () => {
  useCleanDatabase();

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

  it("gives a seat to exactly one of 200 simultaneous buyers, 20 times in a row", async () => {
    for (let round = 0; round < 20; round += 1) {
      const room = await createRoom(`host-${round}`);
      const { orders, refusals } = split(
        await Promise.allSettled(
          Array.from({ length: 200 }, (_, n) =>
            reserve({
              roomId: room.id,
              buyerId: `buyer-${n}`,
              seatIds: ["D6"],
            }),
          ),
        ),
      );

      expect(orders).toHaveLength(1);
      expect(new Set(refusals)).toEqual(new Set(["seats_taken"]));
      expect(await seatsOf(room.id)).toEqual([
        { seat_id: "D6", status: "held", order_id: orders[0]!.id },
      ]);
      const [count] = await sql(
        "select count(*)::int as orders from orders where room_id = $1",
        [room.id],
      );
      expect(count).toEqual({ orders: 1 });
    }
  }, 90_000);

  it("never leaves overlapping orders stuck or half done", async () => {
    const room = await createRoom("ana");
    const random = randomFrom(7);
    const requests = Array.from({ length: 150 }, (_, n) => {
      const wanted = new Set<string>();
      const size = 2 + random(3);
      while (wanted.size < size) wanted.add(SEAT_IDS[random(16)]!);
      return { roomId: room.id, buyerId: `buyer-${n}`, seatIds: [...wanted] };
    });

    const { orders, refusals } = split(
      await Promise.allSettled(requests.map((request) => reserve(request))),
    );

    expect(orders.length).toBeGreaterThan(0);
    expect(new Set(refusals)).toEqual(new Set(["seats_taken"]));
    const held = (await seatsOf(room.id)).map(
      (seat) => `${seat.order_id} ${seat.seat_id}`,
    );
    const promised = orders.flatMap((order) =>
      order.seatIds.map((seatId) => `${order.id} ${seatId}`),
    );
    expect(held.sort()).toEqual(promised.sort());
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
