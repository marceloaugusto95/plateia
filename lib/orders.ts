import type { PoolClient } from "pg";
import { read, tx } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { isSeatId, sortSeatIds } from "@/lib/seats";

export const HOLD_MINUTES = 10;
export const MAX_SEATS = 4;

export type OrderStatus =
  | "held"
  | "awaiting_payment"
  | "paid"
  | "expired"
  | "cancelled"
  | "refund_pending"
  | "refunded";

export type Order = {
  id: string;
  roomId: string;
  buyerId: string;
  status: OrderStatus;
  seatIds: string[];
  amountCents: number;
  holdExpiresAt: Date;
  checkoutSessionId: string | null;
  checkoutUrl: string | null;
  paymentId: string | null;
};

type ReserveInput = {
  roomId: string;
  buyerId: string;
  seatIds: readonly string[];
  source?: "visitor" | "simulation";
};

const ORDER_COLUMNS = `
  orders.id,
  orders.room_id as "roomId",
  orders.buyer_id as "buyerId",
  orders.status,
  orders.amount_cents as "amountCents",
  orders.hold_expires_at as "holdExpiresAt",
  orders.checkout_session_id as "checkoutSessionId",
  orders.checkout_url as "checkoutUrl",
  orders.payment_id as "paymentId",
  array(select seat_id from order_seats where order_id = orders.id) as "seatIds"`;

/**
 * Holds every requested seat, or none of them.
 *
 * Every operation locks the order first and then its seats by id. With the same
 * sequence everywhere, two buyers never end up waiting for each other.
 */
export async function reserve(input: ReserveInput): Promise<Order> {
  const { roomId, buyerId, source = "visitor" } = input;
  const seatIds = sortSeatIds(input.seatIds);
  if (!isValidChoice(seatIds)) throw new DomainError("invalid_request");

  return tx(async (client) => {
    await assertRoomSells(client, roomId);
    await takeTurn(client, roomId, buyerId);

    const current = await findOpenOrder(client, roomId, buyerId);
    if (current?.alive) {
      // A double click, or a request the browser sent again.
      if (isSameChoice(current.order, seatIds)) return current.order;
      throw new DomainError("open_order");
    }
    if (current) await setStatus(client, current.order.id, "expired");

    const order = await insertOrder(client, {
      roomId,
      buyerId,
      source,
      seatIds,
    });
    await lockFreeSeats(client, order, current?.order.id ?? null);
    if (current) await releaseSeats(client, current.order.id);
    await holdSeats(client, order);
    return order;
  });
}

export async function findOrder(id: string): Promise<Order | null> {
  const [order] = await read<Order>(
    `select ${ORDER_COLUMNS} from orders where id = $1`,
    [id],
  );
  return order ? withSortedSeats(order) : null;
}

export async function findLatestOrder(
  roomId: string,
  buyerId: string,
): Promise<Order | null> {
  const [order] = await read<Order>(
    `select ${ORDER_COLUMNS} from orders
      where room_id = $1 and buyer_id = $2
      order by created_at desc limit 1`,
    [roomId, buyerId],
  );
  return order ? withSortedSeats(order) : null;
}

export async function lockOrder(
  client: PoolClient,
  id: string,
): Promise<Order | null> {
  const { rows } = await client.query<Order>(
    `select ${ORDER_COLUMNS} from orders where id = $1 for update`,
    [id],
  );
  return rows[0] ? withSortedSeats(rows[0]) : null;
}

/** Locks the seats that still belong to the order and says which ones they are. */
export async function lockSeats(
  client: PoolClient,
  orderId: string,
): Promise<string[]> {
  const { rows } = await client.query<{ seatId: string }>(
    `select seat_id as "seatId" from seats
      where order_id = $1 order by seat_id for update`,
    [orderId],
  );
  return rows.map((seat) => seat.seatId);
}

function isValidChoice(seatIds: string[]): boolean {
  return (
    seatIds.length >= 1 &&
    seatIds.length <= MAX_SEATS &&
    new Set(seatIds).size === seatIds.length &&
    seatIds.every(isSeatId)
  );
}

function isSameChoice(order: Order, seatIds: string[]): boolean {
  return order.seatIds.join() === seatIds.join();
}

async function assertRoomSells(client: PoolClient, roomId: string) {
  const { rows } = await client.query<{ sells: boolean }>(
    `select sales_end_at > now() as sells
       from rooms where id = $1 and expires_at > now()`,
    [roomId],
  );
  if (!rows[0]) throw new DomainError("room_not_found");
  if (!rows[0].sells) throw new DomainError("sales_closed");
}

/** Requests from the same buyer wait for each other. Other buyers are not affected. */
async function takeTurn(client: PoolClient, roomId: string, buyerId: string) {
  await client.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [
    `${roomId}:${buyerId}`,
  ]);
}

async function findOpenOrder(
  client: PoolClient,
  roomId: string,
  buyerId: string,
): Promise<{ order: Order; alive: boolean } | null> {
  const { rows } = await client.query<Order & { alive: boolean }>(
    `select ${ORDER_COLUMNS}, orders.hold_expires_at > now() as alive
       from orders
      where room_id = $1 and buyer_id = $2
        and status in ('held', 'awaiting_payment')
        for update`,
    [roomId, buyerId],
  );
  if (!rows[0]) return null;
  const { alive, ...order } = rows[0];
  return { order: withSortedSeats(order), alive };
}

async function insertOrder(
  client: PoolClient,
  input: Required<ReserveInput>,
): Promise<Order> {
  const { rows } = await client.query<Order>(
    `insert into orders (room_id, buyer_id, source, amount_cents, hold_expires_at)
     select $1, $2, $3, sum(price_cents), now() + make_interval(mins => $5)
       from seats where room_id = $1 and seat_id = any($4)
     returning ${ORDER_COLUMNS}`,
    [input.roomId, input.buyerId, input.source, input.seatIds, HOLD_MINUTES],
  );
  return { ...rows[0]!, seatIds: [...input.seatIds] };
}

/**
 * This is where buyers of the same seat queue up. Whoever gets the lock first
 * keeps the seat, and the others see it as taken once their turn comes.
 */
async function lockFreeSeats(
  client: PoolClient,
  order: Order,
  lapsedOrderId: string | null,
) {
  const { rows } = await client.query<{ seatId: string; taken: boolean }>(
    `select seat_id as "seatId",
            status = 'sold' or (status = 'held' and held_until > now()) as taken
       from seats
      where room_id = $1 and (seat_id = any($2) or order_id = $3)
      order by seat_id
        for update`,
    [order.roomId, order.seatIds, lapsedOrderId],
  );
  const taken = rows.filter((seat) => seat.taken).map((seat) => seat.seatId);
  if (taken.length > 0) {
    throw new DomainError("seats_taken", { seatIds: sortSeatIds(taken) });
  }
}

async function holdSeats(client: PoolClient, order: Order) {
  await client.query(
    `with held as (
       update seats
          set status = 'held', order_id = $1, held_until = $2
        where room_id = $3 and seat_id = any($4)
       returning seat_id, price_cents
     )
     insert into order_seats (order_id, seat_id, price_cents)
     select $1, seat_id, price_cents from held`,
    [order.id, order.holdExpiresAt, order.roomId, order.seatIds],
  );
}

/** Seats that already moved on to another order are left alone. */
export async function releaseSeats(client: PoolClient, orderId: string) {
  await client.query(
    `update seats set status = 'free', order_id = null, held_until = null
      where order_id = $1`,
    [orderId],
  );
}

export async function setStatus(
  client: PoolClient,
  orderId: string,
  status: OrderStatus,
) {
  await client.query("update orders set status = $2 where id = $1", [
    orderId,
    status,
  ]);
}

function withSortedSeats(order: Order): Order {
  return { ...order, seatIds: sortSeatIds(order.seatIds) };
}
