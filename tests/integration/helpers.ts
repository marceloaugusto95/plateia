import { afterAll, beforeEach } from "vitest";
import { getPool } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import type { Order } from "@/lib/orders";

export async function sql<T extends object = Record<string, unknown>>(
  text: string,
  values: unknown[] = [],
): Promise<T[]> {
  const { rows } = await getPool().query<T>(text, values);
  return rows;
}

export function startWithCleanDatabase() {
  beforeEach(async () => {
    await sql("truncate rooms cascade");
  });
  afterAll(async () => {
    await getPool().end();
  });
}

/** Opening connections is slow. Without this, "simultaneous" requests would queue up behind it. */
export async function warmUpPool() {
  const { max } = getPool().options;
  await Promise.all(
    Array.from({ length: max }, () => sql("select pg_sleep(0.2)")),
  );
}

type SeatRow = { seat_id: string; status: string; order_id: string | null };

/** The seats of a room that are not free. */
export const seatsOf = (roomId: string) =>
  sql<SeatRow>(
    "select seat_id, status, order_id from seats where room_id = $1 and status <> 'free' order by seat_id",
    [roomId],
  );

export const endHold = (orderId: string) =>
  sql(
    `with lapsed as (
       update orders set hold_expires_at = now() - interval '1 second' where id = $1 returning id
     )
     update seats set held_until = now() - interval '1 second'
      where order_id in (select id from lapsed)`,
    [orderId],
  );

/** Separates the orders that went through from the reasons of the others. */
export function split(results: PromiseSettledResult<Order>[]) {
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
