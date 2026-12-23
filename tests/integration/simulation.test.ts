import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DELETE as release,
  POST as simulate,
} from "@/app/api/rooms/[roomId]/simulations/route";
import { GET as readState } from "@/app/api/rooms/[roomId]/state/route";
import { POST as enterRoom } from "@/app/api/rooms/route";
import { settlePayment } from "@/lib/checkout";
import { getPool } from "@/lib/db";
import { reserve } from "@/lib/orders";
import { createRoom } from "@/lib/rooms";
import { buildDemand } from "@/lib/simulation/demand";
import { releaseSimulated, runSimulation } from "@/lib/simulation/run";
import { seatsOf, sql, startWithCleanDatabase, warmUpPool } from "./helpers";
import { Visitor } from "./visitor";

const CROWD = buildDemand(42);

describe("simulator", () => {
  startWithCleanDatabase();
  let roomId: string;

  beforeEach(async () => {
    roomId = (await createRoom("ana")).id;
  });

  const run = (options = {}) =>
    runSimulation(
      { roomId, buyerId: "ana" },
      { demand: CROWD.slice(0, 40), pauseMs: 0, ...options },
    );

  const letTimePass = () =>
    sql(
      "update simulation_runs set finished_at = finished_at - interval '1 minute'",
    );

  const simulatedTickets = () =>
    sql<{ seat_id: string; buyer_id: string }>(
      `select tickets.seat_id, orders.buyer_id
         from tickets join orders on orders.id = tickets.order_id
        where orders.source = 'simulation'`,
    );

  it("sells seats twice without protection and never with it", async () => {
    await warmUpPool();
    const result = await run({ demand: CROWD });

    expect(result.naive.attempts).toBe(300);
    expect(result.naive.doubleSold).toBeGreaterThan(0);

    const tickets = await simulatedTickets();
    const buyers = new Set(tickets.map((ticket) => ticket.buyer_id)).size;
    expect(result.protected).toMatchObject({
      attempts: 300,
      tickets: tickets.length,
      refused: 300 - buyers,
      doubleSold: 0,
    });
    expect(new Set(tickets.map((ticket) => ticket.seat_id)).size).toBe(
      tickets.length,
    );
    for (const { p50, p95 } of [result.naive, result.protected]) {
      expect(p50).toBeGreaterThan(0);
      expect(p95).toBeGreaterThanOrEqual(p50);
    }
  });

  it("leaves alone the seats that visitors hold or bought", async () => {
    const bought = await reserve({
      roomId,
      buyerId: "ana",
      seatIds: ["A6"],
    });
    await settlePayment({ orderId: bought.id, paymentId: "payment" });
    const held = await reserve({
      roomId,
      buyerId: "bia",
      seatIds: ["A7", "A8"],
    });

    await run();

    const seats = await seatsOf(roomId);
    expect(seats.filter((seat) => seat.order_id === bought.id)).toHaveLength(1);
    expect(seats.filter((seat) => seat.order_id === held.id)).toHaveLength(2);
    const naive = await sql(
      "select 1 from naive_tickets where seat_id in ('A6', 'A7', 'A8')",
    );
    expect(naive).toEqual([]);
  });

  it("starts each run from the seats that are really free", async () => {
    const first = await run();
    await letTimePass();
    const second = await run();

    expect(await simulatedTickets()).toHaveLength(second.protected.tickets);
    // The demand is the same, so an empty room sells about the same again.
    expect(second.protected.tickets).toBeGreaterThan(
      first.protected.tickets * 0.8,
    );
  });

  it("frees only the simulated seats and keeps the last result", async () => {
    const held = await reserve({ roomId, buyerId: "bia", seatIds: ["A7"] });
    await run();

    await releaseSimulated({ roomId, buyerId: "ana" });

    expect(await seatsOf(roomId)).toEqual([
      { seat_id: "A7", status: "held", order_id: held.id },
    ]);
    expect(await simulatedTickets()).toEqual([]);
    const [last] = await sql("select result from simulation_runs");
    expect(last).toMatchObject({ result: { protected: { doubleSold: 0 } } });
  });

  it("locks the seats in the same order as the buyers, so nobody gets stuck", async () => {
    await run();
    const [first, ...others] = (await seatsOf(roomId)).map(
      (seat) => seat.seat_id,
    );
    const lock =
      "select 1 from seats where room_id = $1 and seat_id = any($2) for update";
    const buyer = await getPool().connect();
    try {
      await buyer.query("begin");
      await buyer.query(lock, [roomId, [first]]);
      const releasing = releaseSimulated({ roomId, buyerId: "ana" });
      await vi.waitFor(async () => {
        const waiting = await sql(
          "select 1 from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'",
        );
        expect(waiting).toHaveLength(1);
      });

      // It waits for the first seat, so it cannot have any of the others yet.
      await buyer.query(`${lock} nowait`, [roomId, others]);

      await buyer.query("commit");
      await releasing;
    } finally {
      await buyer.query("rollback");
      buyer.release();
    }
    expect(await seatsOf(roomId)).toEqual([]);
  });

  it("runs one at a time in each room", async () => {
    const results = await Promise.allSettled([run(), run()]);
    const refused = results.filter((result) => result.status === "rejected");
    expect(refused).toHaveLength(1);
    expect(refused[0]!.reason).toMatchObject({ code: "simulation_running" });
  });

  it("asks for a pause of 30 seconds between runs", async () => {
    await run();
    const again = run();
    await expect(again).rejects.toMatchObject({ code: "simulation_cooldown" });
    const { details } = await again.catch((error) => error);
    expect(details.retryAfterSeconds).toBeGreaterThan(20);
    expect(details.retryAfterSeconds).toBeLessThanOrEqual(30);
  });

  it("is not blocked by a run that broke or was cut short", async () => {
    await expect(
      run({ demand: [{ no: 1, seatIds: ["Z99"] }] }),
    ).rejects.toThrow();
    await expect(run()).resolves.toBeTruthy();

    await sql(
      "update simulation_runs set status = 'running', finished_at = null, started_at = now() - interval '3 minutes'",
    );
    await expect(run()).resolves.toBeTruthy();
  });

  it("only works for whoever opened the room", async () => {
    const guest = { roomId, buyerId: "bia" };
    await expect(runSimulation(guest)).rejects.toMatchObject({
      code: "not_creator",
    });
    await expect(releaseSimulated(guest)).rejects.toMatchObject({
      code: "not_creator",
    });
    await expect(
      runSimulation({ roomId: "unknown", buyerId: "ana" }),
    ).rejects.toMatchObject({ code: "room_not_found" });
  });

  it("is available over HTTP and shows up in the state of the room", async () => {
    const ana = new Visitor();
    const { body } = await ana.send(enterRoom, "POST");
    const params = { roomId: body.roomId };
    expect(
      (await new Visitor().send(simulate, "POST", { params })).status,
    ).toBe(403);
    expect(
      (await ana.send(readState, "GET", { params })).body.simulation,
    ).toBeNull();

    const result = await ana.send(simulate, "POST", { params });

    expect(result.status).toBe(200);
    expect(result.body.protected.doubleSold).toBe(0);
    expect(
      (await ana.send(readState, "GET", { params })).body.simulation,
    ).toEqual(result.body);

    expect((await ana.send(release, "DELETE", { params })).status).toBe(204);
    const state = (await ana.send(readState, "GET", { params })).body;
    expect(
      state.seats.filter((seat: { status: string }) => seat.status !== "free"),
    ).toEqual([]);
  });
});
