import { describe, expect, it } from "vitest";
import { createRoom, enterRoom, findRoom, ROOM_LIMIT } from "@/lib/rooms";
import { sql, startWithCleanDatabase } from "./helpers";

const HOUR = 60 * 60 * 1000;

async function ageRoom(id: string, hoursPastExpiry: number) {
  await sql(
    `update rooms
        set sales_end_at = now() - make_interval(hours => $2 + 1),
            expires_at = now() - make_interval(hours => $2)
      where id = $1`,
    [id, hoursPastExpiry],
  );
}

async function addOrder(roomId: string, status: string) {
  await sql(
    `insert into orders (room_id, buyer_id, status, amount_cents, hold_expires_at)
     values ($1, 'buyer', $2, 12000, now())`,
    [roomId, status],
  );
}

const exists = async (id: string) =>
  (await sql("select 1 from rooms where id = $1", [id])).length === 1;

describe("rooms", () => {
  startWithCleanDatabase();

  it("opens with 96 free seats at their prices", async () => {
    const room = await createRoom("ana");

    const [seats] = await sql(
      `select count(*)::int as total,
              count(*) filter (where status = 'free')::int as free,
              sum(price_cents)::int as value
         from seats where room_id = $1`,
      [room.id],
    );
    expect(seats).toEqual({
      total: 96,
      free: 96,
      value: 36 * 18_000 + 60 * 12_000,
    });
  });

  it("stops selling one hour before it expires, 24 hours after opening", async () => {
    const before = Date.now();
    const room = await createRoom("ana");

    expect(room.expiresAt.getTime() - room.salesEndAt.getTime()).toBe(HOUR);
    expect(room.expiresAt.getTime()).toBeGreaterThan(before + 23.9 * HOUR);
    expect(room.expiresAt.getTime()).toBeLessThan(before + 24.1 * HOUR);
  });

  it("takes a returning visitor back to their room", async () => {
    const first = await enterRoom("ana");
    const again = await enterRoom("ana");
    const other = await enterRoom("bia");

    expect(again.id).toBe(first.id);
    expect(other.id).not.toBe(first.id);
  });

  it("opens another room when the visitor asks for a fresh one", async () => {
    const first = await enterRoom("ana");
    const fresh = await createRoom("ana");

    expect(fresh.id).not.toBe(first.id);
    expect((await enterRoom("ana")).id).toBe(fresh.id);
  });

  it("does not take a visitor back to a room that no longer sells", async () => {
    const first = await enterRoom("ana");
    await sql("update rooms set sales_end_at = now() where id = $1", [
      first.id,
    ]);

    expect((await enterRoom("ana")).id).not.toBe(first.id);
  });

  it("does not find an expired or unknown room", async () => {
    const room = await createRoom("ana");
    expect(await findRoom(room.id)).toEqual(room);

    await ageRoom(room.id, 0);
    expect(await findRoom(room.id)).toBeNull();
    expect(await findRoom("unknown")).toBeNull();
  });

  it("clears rooms that expired more than an hour ago", async () => {
    const old = await createRoom("ana");
    const recent = await createRoom("ana");
    await ageRoom(old.id, 2);
    await ageRoom(recent.id, 0);

    await createRoom("bia");

    expect(await exists(old.id)).toBe(false);
    expect(await exists(recent.id)).toBe(true);
  });

  it.each(["awaiting_payment", "refund_pending"])(
    "keeps an expired room with an order in %s, for up to three days",
    async (status) => {
      const room = await createRoom("ana");
      await addOrder(room.id, status);

      await ageRoom(room.id, 48);
      await createRoom("bia");
      expect(await exists(room.id)).toBe(true);

      await ageRoom(room.id, 73);
      await createRoom("bia");
      expect(await exists(room.id)).toBe(false);
    },
  );

  it("refuses to open more rooms than the limit", async () => {
    await sql(
      `insert into rooms (id, creator_id, sales_end_at, expires_at)
       select 'filler-' || n, 'filler', now() + interval '1 hour', now() + interval '2 hours'
         from generate_series(1, $1) as n`,
      [ROOM_LIMIT],
    );

    await expect(createRoom("ana")).rejects.toMatchObject({
      code: "rooms_full",
    });
  });
});
