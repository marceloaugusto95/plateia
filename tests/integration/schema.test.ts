import { describe, expect, it } from "vitest";
import { sql, startWithCleanDatabase } from "./helpers";

async function insertRoom(id: string) {
  await sql(
    `insert into rooms (id, creator_id, sales_end_at, expires_at)
     values ($1, 'creator', now() + interval '23 hours', now() + interval '24 hours')`,
    [id],
  );
  await sql(
    `insert into seats (room_id, seat_id, price_cents)
     values ($1, 'A1', 18000), ($1, 'A2', 18000)`,
    [id],
  );
}

async function insertOrder(roomId: string, buyerId: string, status: string) {
  const [order] = await sql<{ id: string }>(
    `insert into orders (room_id, buyer_id, status, amount_cents, hold_expires_at)
     values ($1, $2, $3, 18000, now() + interval '10 minutes') returning id`,
    [roomId, buyerId, status],
  );
  return order!.id;
}

const insertTicket = (code: string, seatId: string, orderId: string) =>
  sql(
    `insert into tickets (code, room_id, seat_id, order_id) values ($1, 'room', $2, $3)`,
    [code, seatId, orderId],
  );

describe("schema", () => {
  startWithCleanDatabase();

  it("refuses a second ticket for the same seat", async () => {
    await insertRoom("room");
    const first = await insertOrder("room", "buyer-1", "paid");
    const second = await insertOrder("room", "buyer-2", "paid");
    await insertTicket("T-1", "A1", first);

    await expect(insertTicket("T-2", "A1", second)).rejects.toMatchObject({
      code: "23505",
      constraint: "tickets_one_per_seat",
    });
  });

  it("refuses a second open order for the same buyer in a room", async () => {
    await insertRoom("room");
    await insertOrder("room", "buyer", "held");

    await expect(
      insertOrder("room", "buyer", "awaiting_payment"),
    ).rejects.toMatchObject({
      code: "23505",
      constraint: "orders_one_open_per_buyer",
    });
  });

  it("allows a new order once the previous one is closed", async () => {
    await insertRoom("room");
    await insertOrder("room", "buyer", "expired");

    await expect(insertOrder("room", "buyer", "held")).resolves.toBeTruthy();
  });

  it("refuses a held seat without an order or a deadline", async () => {
    await insertRoom("room");

    await expect(
      sql("update seats set status = 'held' where seat_id = 'A1'"),
    ).rejects.toMatchObject({ code: "23514" });
  });

  it("removes everything a room owns when the room is deleted", async () => {
    await insertRoom("room");
    const paid = await insertOrder("room", "buyer-1", "paid");
    const held = await insertOrder("room", "buyer-2", "held");
    await sql(
      "insert into order_seats (order_id, seat_id, price_cents) values ($1, 'A1', 18000), ($2, 'A2', 18000)",
      [paid, held],
    );
    await sql(
      "update seats set status = 'sold', order_id = $1 where seat_id = 'A1'",
      [paid],
    );
    await sql(
      "update seats set status = 'held', order_id = $1, held_until = now() where seat_id = 'A2'",
      [held],
    );
    await insertTicket("T-1", "A1", paid);

    await sql("delete from rooms where id = 'room'");

    const [left] = await sql(`
      select (select count(*)::int from seats) as seats,
             (select count(*)::int from orders) as orders,
             (select count(*)::int from order_seats) as order_seats,
             (select count(*)::int from tickets) as tickets`);
    expect(left).toEqual({ seats: 0, orders: 0, order_seats: 0, tickets: 0 });
  });
});
