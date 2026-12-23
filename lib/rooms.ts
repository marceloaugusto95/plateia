import { randomInt } from "node:crypto";
import { read, tx } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { SEATS } from "@/lib/seats";

export type Room = {
  id: string;
  creatorId: string;
  salesEndAt: Date;
  expiresAt: Date;
};

/** Keeps the free database far from its size limit. */
export const ROOM_LIMIT = 2_000;

const COLUMNS = `id, creator_id as "creatorId", sales_end_at as "salesEndAt", expires_at as "expiresAt"`;

/** Takes the visitor to the room they already have, or opens one. */
export async function enterRoom(buyerId: string): Promise<Room> {
  const [room] = await read<Room>(
    `select ${COLUMNS} from rooms
      where creator_id = $1 and sales_end_at > now()
      order by created_at desc
      limit 1`,
    [buyerId],
  );
  return room ?? createRoom(buyerId);
}

export async function createRoom(buyerId: string): Promise<Room> {
  await deleteOldRooms();
  const [count] = await read<{ open: number }>(
    "select count(*)::int as open from rooms where expires_at > now()",
  );
  if ((count?.open ?? 0) >= ROOM_LIMIT) throw new DomainError("rooms_full");

  return tx(async (client) => {
    // Sales stop an hour early so that no payment is still under way when the room goes.
    const { rows } = await client.query<Room>(
      `insert into rooms (id, creator_id, sales_end_at, expires_at)
       values ($1, $2, now() + interval '23 hours', now() + interval '24 hours')
       returning ${COLUMNS}`,
      [newRoomId(), buyerId],
    );
    const room = rows[0]!;
    await client.query(
      `insert into seats (room_id, seat_id, price_cents)
       select $1, seat_id, price_cents
         from unnest($2::text[], $3::int[]) as map (seat_id, price_cents)`,
      [
        room.id,
        SEATS.map((seat) => seat.id),
        SEATS.map((seat) => seat.priceCents),
      ],
    );
    return room;
  });
}

export async function findRoom(id: string): Promise<Room | null> {
  const [room] = await read<Room>(
    `select ${COLUMNS} from rooms where id = $1 and expires_at > now()`,
    [id],
  );
  return room ?? null;
}

/**
 * Opening a room pays for the cleaning, so there is no scheduled job. Rooms with
 * a payment or refund under way stay for up to three days, because the payment
 * provider may still have something to say about them.
 */
async function deleteOldRooms(): Promise<void> {
  await tx((client) =>
    client.query(`
      delete from rooms where id in (
        select id from rooms
         where expires_at < now() - interval '1 hour'
           and (
             expires_at < now() - interval '3 days'
             or not exists (
               select 1 from orders
                where orders.room_id = rooms.id
                  and orders.status in ('awaiting_payment', 'refund_pending')
             )
           )
         order by expires_at
         limit 20
           for update skip locked
      )`),
  );
}

/** Without 0, 1, i, l and o, which are easy to confuse when typed from another screen. */
const ID_ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz";

function newRoomId(): string {
  return Array.from(
    { length: 10 },
    () => ID_ALPHABET[randomInt(ID_ALPHABET.length)],
  ).join("");
}
