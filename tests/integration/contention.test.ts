import { describe, expect, it } from "vitest";
import { reserve } from "@/lib/orders";
import { randomFrom } from "@/lib/random";
import { createRoom } from "@/lib/rooms";
import { SEAT_IDS } from "@/lib/seats";
import {
  seatsOf,
  split,
  sql,
  startWithCleanDatabase,
  warmUpPool,
} from "./helpers";

describe("many buyers at once", () => {
  startWithCleanDatabase();

  it("gives a seat to exactly one of 200 simultaneous buyers, 20 times in a row", async () => {
    await warmUpPool();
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
    await warmUpPool();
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
});
