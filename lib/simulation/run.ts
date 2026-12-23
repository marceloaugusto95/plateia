import { setTimeout as sleep } from "node:timers/promises";
import type { PoolClient } from "pg";
import { settlePayment } from "@/lib/checkout";
import { getPool, tx } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { reserve } from "@/lib/orders";
import { buildDemand, type SimulatedBuyer } from "@/lib/simulation/demand";
import type { SimulationColumn, SimulationResult } from "@/lib/views";

type Creator = { roomId: string; buyerId: string };

type Options = {
  demand?: SimulatedBuyer[];
  /** Pause between waves, so that people can watch the map fill up. */
  pauseMs?: number;
};

type Attempt = { no: number; sold: boolean; durationMs: number };

const BUYERS_AT_ONCE = 30;
const COOLDOWN_SECONDS = 30;
/** A run takes a few seconds. After this long, its server is certainly gone. */
const STUCK_MINUTES = 2;

/**
 * Sends the same crowd through two versions of the sale: one that checks and
 * then writes, and the one that real purchases use.
 */
export async function runSimulation(
  { roomId, buyerId }: Creator,
  { demand = buildDemand(Date.now()), pauseMs = 250 }: Options = {},
): Promise<SimulationResult> {
  const runId = await tx(async (client) => {
    await lockRoomOf(client, { roomId, buyerId });
    await assertCanRun(client, roomId);
    await deleteSimulatedOrders(client, roomId);
    return startRun(client, roomId);
  });

  try {
    const naive = await inWaves(demand, 0, (buyer) =>
      buyWithoutProtection(runId, roomId, buyer),
    );
    await saveAttempts(runId, false, naive);

    const safe = await inWaves(demand, pauseMs, (buyer) => buy(roomId, buyer));
    await saveAttempts(runId, true, safe);

    return await finishRun(runId, roomId);
  } catch (error) {
    await getPool().query(
      "update simulation_runs set status = 'failed' where id = $1",
      [runId],
    );
    throw error;
  }
}

export async function releaseSimulated(creator: Creator): Promise<void> {
  await tx(async (client) => {
    await lockRoomOf(client, creator);
    await assertNotRunning(client, creator.roomId);
    await deleteSimulatedOrders(client, creator.roomId);
  });
}

/** The code that real purchases use, without the payment page in the middle. */
async function buy(roomId: string, buyer: SimulatedBuyer): Promise<boolean> {
  try {
    const order = await reserve({
      roomId,
      buyerId: `sim-${buyer.no}`,
      seatIds: buyer.seatIds,
      source: "simulation",
    });
    await settlePayment({ orderId: order.id, paymentId: "simulation" });
    return true;
  } catch (error) {
    if (error instanceof DomainError && error.code === "seats_taken") {
      return false;
    }
    throw error;
  }
}

/**
 * The common mistake: look first, write later. It even runs in a transaction,
 * but nothing stops two of them from seeing the same seat free.
 */
async function buyWithoutProtection(
  runId: string,
  roomId: string,
  { no, seatIds }: SimulatedBuyer,
): Promise<boolean> {
  return tx(async (client) => {
    const { rowCount: taken } = await client.query(
      `select seat_id from naive_tickets where run_id = $1 and seat_id = any($3)
       union all
       select seat_id from seats
        where room_id = $2 and seat_id = any($3)
          and (status = 'sold' or (status = 'held' and held_until > now()))`,
      [runId, roomId, seatIds],
    );
    if (taken) return false;
    await client.query(
      `insert into naive_tickets (run_id, seat_id, buyer_no)
       select $1, seat_id, $3 from unnest($2::text[]) as wanted (seat_id)`,
      [runId, seatIds, no],
    );
    return true;
  });
}

async function inWaves(
  demand: SimulatedBuyer[],
  pauseMs: number,
  attempt: (buyer: SimulatedBuyer) => Promise<boolean>,
): Promise<Attempt[]> {
  const attempts: Attempt[] = [];
  for (let start = 0; start < demand.length; start += BUYERS_AT_ONCE) {
    if (start > 0 && pauseMs > 0) await sleep(pauseMs);
    const wave = demand.slice(start, start + BUYERS_AT_ONCE);
    attempts.push(
      ...(await Promise.all(
        wave.map(async (buyer) => {
          const startedAt = performance.now();
          const sold = await attempt(buyer);
          const durationMs = performance.now() - startedAt;
          return { no: buyer.no, sold, durationMs };
        }),
      )),
    );
  }
  return attempts;
}

/** Holding the room keeps two clicks from starting two runs. */
async function lockRoomOf(client: PoolClient, { roomId, buyerId }: Creator) {
  const { rows } = await client.query<{ creatorId: string; sells: boolean }>(
    `select creator_id as "creatorId", sales_end_at > now() as sells
       from rooms where id = $1 and expires_at > now()
        for no key update`,
    [roomId],
  );
  if (!rows[0]) throw new DomainError("room_not_found");
  if (rows[0].creatorId !== buyerId) throw new DomainError("not_creator");
  if (!rows[0].sells) throw new DomainError("sales_closed");
}

async function assertNotRunning(client: PoolClient, roomId: string) {
  const { rowCount } = await client.query(
    `select 1 from simulation_runs
      where room_id = $1 and status = 'running'
        and started_at > now() - make_interval(mins => $2)`,
    [roomId, STUCK_MINUTES],
  );
  if (rowCount) throw new DomainError("simulation_running");
}

async function assertCanRun(client: PoolClient, roomId: string) {
  await assertNotRunning(client, roomId);
  const { rows } = await client.query<{ wait: number }>(
    `select ceil($2 - extract(epoch from now() - finished_at))::int as wait
       from simulation_runs
      where room_id = $1 and finished_at > now() - make_interval(secs => $2)`,
    [roomId, COOLDOWN_SECONDS],
  );
  if (rows[0]) {
    throw new DomainError("simulation_cooldown", {
      retryAfterSeconds: rows[0].wait,
    });
  }
}

/** Locks as every other operation does: the orders first, then the seats by id. */
async function deleteSimulatedOrders(client: PoolClient, roomId: string) {
  const { rows } = await client.query<{ id: string }>(
    `select id from orders
      where room_id = $1 and source = 'simulation' order by id for update`,
    [roomId],
  );
  const orderIds = rows.map((order) => order.id);
  await client.query(
    "select from seats where order_id = any($1) order by seat_id for update",
    [orderIds],
  );
  await client.query(
    `update seats set status = 'free', order_id = null, held_until = null
      where order_id = any($1)`,
    [orderIds],
  );
  await client.query("delete from orders where id = any($1)", [orderIds]);
}

/** Only the latest run of a room is kept. */
async function startRun(client: PoolClient, roomId: string): Promise<string> {
  await client.query("delete from simulation_runs where room_id = $1", [
    roomId,
  ]);
  const { rows } = await client.query<{ id: string }>(
    "insert into simulation_runs (room_id) values ($1) returning id",
    [roomId],
  );
  return rows[0]!.id;
}

async function saveAttempts(
  runId: string,
  isProtected: boolean,
  attempts: Attempt[],
) {
  await getPool().query(
    `insert into simulation_attempts (run_id, protected, buyer_no, sold, duration_ms)
     select $1, $2, buyer_no, sold, duration_ms
       from unnest($3::int[], $4::bool[], $5::float8[]) as made (buyer_no, sold, duration_ms)`,
    [
      runId,
      isProtected,
      attempts.map((attempt) => attempt.no),
      attempts.map((attempt) => attempt.sold),
      attempts.map((attempt) => attempt.durationMs),
    ],
  );
}

/** Every number on the screen is counted from what the database recorded. */
async function finishRun(
  runId: string,
  roomId: string,
): Promise<SimulationResult> {
  // One row for each version. In Postgres, false comes before true.
  const { rows } = await getPool().query<SimulationColumn>(
    `with sold_seats as (
       select false as protected, seat_id, count(*)::int as tickets
         from naive_tickets where run_id = $1 group by seat_id
       union all
       select true, tickets.seat_id, count(*)::int
         from tickets join orders on orders.id = tickets.order_id
        where orders.room_id = $2 and orders.source = 'simulation'
        group by tickets.seat_id
     ), sales as (
       select protected, sum(tickets)::int as tickets,
              count(*) filter (where tickets > 1)::int as "doubleSold"
         from sold_seats group by protected
     ), answers as (
       select protected, count(*)::int as attempts,
              count(*) filter (where not sold)::int as refused,
              percentile_disc(0.5) within group (order by duration_ms) as p50,
              percentile_disc(0.95) within group (order by duration_ms) as p95
         from simulation_attempts where run_id = $1 group by protected
     )
     select attempts, refused, p50, p95,
            coalesce(tickets, 0) as tickets, coalesce("doubleSold", 0) as "doubleSold"
       from answers left join sales using (protected)
      order by protected`,
    [runId, roomId],
  );
  const [naive, safe] = rows as [SimulationColumn, SimulationColumn];
  const result = { finishedAt: Date.now(), naive, protected: safe };
  await getPool().query(
    "update simulation_runs set status = 'finished', finished_at = now(), result = $2 where id = $1",
    [runId, result],
  );
  return result;
}
