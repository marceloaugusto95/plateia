import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as openLive } from "@/app/api/rooms/[roomId]/live/route";
import { tx } from "@/lib/db";
import { LIVE_SECONDS_PER_DAY, secondsUsedToday } from "@/lib/live/budget";
import { LiveHub, type Subscriber } from "@/lib/live/hub";
import { openLiveStream } from "@/lib/live/stream";
import { cancelOrder } from "@/lib/checkout";
import { reserve } from "@/lib/orders";
import { createRoom } from "@/lib/rooms";
import type { RoomState, SeatView } from "@/lib/views";
import { sql, startWithCleanDatabase } from "./helpers";
import { NextRequest } from "next/server";

let hub: LiveHub;
let roomId: string;

startWithCleanDatabase();

beforeEach(async () => {
  await sql("truncate live_usage");
  hub = new LiveHub({ closeAfterMs: 50, tickSeconds: 60 });
  roomId = (await createRoom("ana")).id;
});

afterEach(async () => {
  await hub.close();
});

const eventually = <T>(check: () => T | Promise<T>) =>
  vi.waitFor(check, { timeout: 5_000, interval: 20 });

/** Subscribes and waits until the hub is really listening. */
async function watch(buyerId: string | null, room = roomId) {
  const seen = { seats: [] as SeatView[][], resets: 0, economy: 0 };
  const subscriber: Subscriber = {
    roomId: room,
    buyerId,
    onSeats: (seats) => void seen.seats.push(seats),
    onReset: () => void (seen.resets += 1),
    onEconomy: () => void (seen.economy += 1),
  };
  const leave = hub.subscribe(subscriber);
  await eventually(() => expect(seen.resets).toBe(1));
  return { seen, leave };
}

const listeners = async () => {
  const [row] = await sql<{ count: number }>(
    `select count(*)::int as count from pg_stat_activity
      where application_name = 'plateia-live' and datname = current_database()`,
  );
  return row!.count;
};

const hold = (buyerId: string, ...seatIds: string[]) =>
  reserve({ roomId, buyerId, seatIds });

describe("live hub", () => {
  it("tells every screen of the room, and each buyer which seats are theirs", async () => {
    const ana = await watch("ana");
    const bia = await watch("bia");
    const anonymous = await watch(null);

    const order = await hold("ana", "A1", "A2");

    const expected = (mine: boolean) => [
      ["A1", "A2"].map((id) => ({
        id,
        status: "held",
        mine,
        heldUntil: order.holdExpiresAt.getTime(),
      })),
    ];
    await eventually(() => expect(ana.seen.seats).toEqual(expected(true)));
    await eventually(() => expect(bia.seen.seats).toEqual(expected(false)));
    await eventually(() =>
      expect(anonymous.seen.seats).toEqual(expected(false)),
    );
  });

  it("only tells the screens of that room", async () => {
    const other = await createRoom("bia");
    const here = await watch("ana");
    const there = await watch("bia", other.id);

    await hold("ana", "A1");

    await eventually(() => expect(here.seen.seats).toHaveLength(1));
    expect(there.seen.seats).toEqual([]);
  });

  it("does not announce a change that was undone", async () => {
    const { seen } = await watch("ana");
    await tx(async (client) => {
      await client.query(
        "update seats set price_cents = 1 where seat_id = 'H12'",
      );
      throw new Error("undo");
    }).catch(() => {});

    await hold("ana", "A1");

    // Notices arrive in order, so the first one would have been the undone change.
    await eventually(() => expect(seen.seats).toHaveLength(1));
    expect(seen.seats[0]!.map((seat) => seat.id)).toEqual(["A1"]);
  });

  it("can announce the whole room at once", async () => {
    const { seen } = await watch("ana");
    const order = await hold("a-buyer-with-a-long-id-1234567890", "A1");
    await sql(
      `update seats set status = 'sold', order_id = $1, held_until = null where room_id = $2`,
      [order.id, roomId],
    );
    const sold = () =>
      seen.seats.flat().filter((seat) => seat.status === "sold");
    await eventually(() =>
      expect(new Set(sold().map((seat) => seat.id)).size).toBe(96),
    );
  });

  it("connects again when the connection drops, and says that something may be missing", async () => {
    const { seen } = await watch("ana");
    await sql(
      `select pg_terminate_backend(pid) from pg_stat_activity
        where application_name = 'plateia-live' and datname = current_database()`,
    );

    await eventually(() => expect(seen.resets).toBe(2));
    await hold("ana", "A1");
    await eventually(() => expect(seen.seats).toHaveLength(1));
  });

  it("shares one connection and closes it after the last screen leaves", async () => {
    const first = await watch("ana");
    const second = await watch("bia");
    expect(await listeners()).toBe(1);

    first.leave();
    second.leave();

    await eventually(async () => expect(await listeners()).toBe(0));
  });
});

describe("daily allowance", () => {
  const useUp = (seconds: number) =>
    sql("insert into live_usage (day, seconds) values (current_date, $1)", [
      seconds,
    ]);

  it("counts the time of the server, not of each screen", async () => {
    await watch("ana");
    await watch("bia");
    expect(await secondsUsedToday()).toBe(60);
  });

  it("asks the screens to save when it runs out", async () => {
    await useUp(LIVE_SECONDS_PER_DAY - 60);
    const seen = { economy: 0 };
    hub.subscribe({
      roomId,
      buyerId: null,
      onSeats: () => {},
      onReset: () => {},
      onEconomy: () => void (seen.economy += 1),
    });
    await eventually(() => expect(seen.economy).toBe(1));
  });

  const ask = (id: string) =>
    openLive(new NextRequest(`https://plateia.test/api/rooms/${id}/live`), {
      params: Promise.resolve({ roomId: id }),
    });

  it("answers 204 afterwards, which tells the browser not to insist", async () => {
    await useUp(LIVE_SECONDS_PER_DAY);
    expect((await ask(roomId)).status).toBe(204);
  });

  it("answers 404 for a room that is gone", async () => {
    expect((await ask("unknown")).status).toBe(404);
  });
});

describe("live stream", () => {
  type Message = { event: string; data: unknown };

  /** Reads the stream the way a browser does. */
  function listen(stream: ReadableStream<Uint8Array>) {
    const messages: Message[] = [];
    const reader = stream.getReader();
    const ended = (async () => {
      const decoder = new TextDecoder();
      let text = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) return;
        text += decoder.decode(value, { stream: true });
        const blocks = text.split("\n\n");
        text = blocks.pop()!;
        for (const block of blocks) {
          const event = /^event: (.+)$/m.exec(block)?.[1];
          const data = /^data: (.+)$/m.exec(block)?.[1];
          if (event && data) messages.push({ event, data: JSON.parse(data) });
        }
      }
    })();
    return { messages, ended, leave: () => reader.cancel() };
  }

  const events = (messages: Message[]) => messages.map(({ event }) => event);
  const open = (options = {}) =>
    listen(openLiveStream(hub, { roomId, buyerId: "ana" }, options));

  it("starts with the whole room and goes on with the changes", async () => {
    await hold("bia", "B1");
    const { messages, leave } = open();
    await eventually(() => expect(events(messages)).toEqual(["state"]));
    const state = messages[0]!.data as RoomState;
    expect(state.seats.find((seat) => seat.id === "B1")).toMatchObject({
      status: "held",
      mine: false,
    });

    const order = await hold("ana", "A1");
    await cancelOrder({ orderId: order.id, buyerId: "ana" });

    await eventually(() =>
      expect(messages.slice(1)).toMatchObject([
        { event: "seats", data: [{ id: "A1", status: "held", mine: true }] },
        { event: "seats", data: [{ id: "A1", status: "free", mine: false }] },
      ]),
    );
    await leave();
  });

  it("sends the whole room again after a lost connection", async () => {
    const { messages, leave } = open();
    await eventually(() => expect(events(messages)).toEqual(["state"]));
    await sql(
      `select pg_terminate_backend(pid) from pg_stat_activity
        where application_name = 'plateia-live' and datname = current_database()`,
    );
    await eventually(() =>
      expect(events(messages)).toEqual(["state", "state"]),
    );
    await leave();
  });

  it("asks the browser to come back quickly when it ends", async () => {
    const reader = openLiveStream(hub, { roomId, buyerId: null }).getReader();
    const { value } = await reader.read();
    expect(new TextDecoder().decode(value)).toContain("retry: 1000\n");
    await reader.cancel();
  });

  it("stops listening when the browser goes away", async () => {
    const { messages, leave } = open();
    await eventually(() => expect(messages).toHaveLength(1));
    await leave();
    await eventually(async () => expect(await listeners()).toBe(0));
  });

  it("stops listening when the request is cancelled", async () => {
    const request = new AbortController();
    const { messages, ended } = open({ signal: request.signal });
    await eventually(() => expect(messages).toHaveLength(1));
    request.abort();
    await ended;
    await eventually(async () => expect(await listeners()).toBe(0));
  });

  it("does not even start when the browser had already left", async () => {
    const { messages, ended } = open({ signal: AbortSignal.abort() });
    await ended;
    expect(messages).toEqual([]);
    expect(await listeners()).toBe(0);
  });

  it("gives a sign of life and ends on its own before the server cuts it", async () => {
    const { messages, ended } = open({ pulseMs: 30, endsAfterMs: 400 });
    await ended;
    expect(events(messages)).toContain("pulse");
    await eventually(async () => expect(await listeners()).toBe(0));
  });

  it("says goodbye when the daily allowance runs out", async () => {
    await sql(
      "insert into live_usage (day, seconds) values (current_date, $1)",
      [LIVE_SECONDS_PER_DAY - 60],
    );
    const { messages, ended } = open();
    await ended;
    expect(events(messages).at(-1)).toBe("economy");
  });
});
