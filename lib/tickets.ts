import { randomInt } from "node:crypto";
import type { PoolClient } from "pg";
import { read } from "@/lib/db";
import { sortSeatIds } from "@/lib/seats";

export type Ticket = {
  code: string;
  roomId: string;
  seatId: string;
  priceCents: number;
  issuedAt: Date;
};

const TICKETS = `
  select tickets.code, tickets.room_id as "roomId", tickets.seat_id as "seatId",
         seats.price_cents as "priceCents", tickets.issued_at as "issuedAt"
    from tickets join seats using (room_id, seat_id)`;

/** A ticket only exists after its order was paid, so finding it means it is valid. */
export async function findTicket(code: string): Promise<Ticket | null> {
  const [ticket] = await read<Ticket>(`${TICKETS} where tickets.code = $1`, [
    code,
  ]);
  return ticket ?? null;
}

export async function listTickets(orderId: string): Promise<Ticket[]> {
  const tickets = await read<Ticket>(`${TICKETS} where tickets.order_id = $1`, [
    orderId,
  ]);
  const bySeat = new Map(tickets.map((ticket) => [ticket.seatId, ticket]));
  return sortSeatIds([...bySeat.keys()]).map((seatId) => bySeat.get(seatId)!);
}

export async function issueTickets(
  client: PoolClient,
  order: { id: string; roomId: string; seatIds: string[] },
) {
  await client.query(
    `insert into tickets (code, room_id, seat_id, order_id)
     select code, $1, seat_id, $2
       from unnest($3::text[], $4::text[]) as issued (code, seat_id)`,
    [order.roomId, order.id, order.seatIds.map(newTicketCode), order.seatIds],
  );
}

/** Without 0, 1, I, L and O, which are easy to confuse on a printed ticket. */
const CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

function newTicketCode(): string {
  const group = () =>
    Array.from(
      { length: 4 },
      () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)],
    ).join("");
  return [group(), group(), group()].join("-");
}
