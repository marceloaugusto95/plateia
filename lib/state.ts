import { read } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import { findLatestOrder } from "@/lib/orders";
import { SEAT_IDS } from "@/lib/seats";
import { listBuyerTickets } from "@/lib/tickets";
import {
  toOrderView,
  type RoomState,
  type SeatView,
  type SimulationResult,
} from "@/lib/views";

/** Everything a screen needs to draw the room for one buyer, or for a visitor without a cookie. */
export async function getRoomState(
  roomId: string,
  buyerId: string | null,
): Promise<RoomState> {
  const [room, seats, order, tickets, simulation] = await Promise.all([
    readRoom(roomId, buyerId),
    readSeats(roomId, buyerId),
    buyerId ? findLatestOrder(roomId, buyerId) : null,
    buyerId ? listBuyerTickets(roomId, buyerId) : [],
    readSimulation(roomId),
  ]);
  if (!room) throw new DomainError("room_not_found");

  return {
    room: {
      id: roomId,
      isCreator: room.isCreator,
      salesEndAt: room.salesEndAt.getTime(),
      expiresAt: room.expiresAt.getTime(),
    },
    now: room.now.getTime(),
    seats,
    order: order && toOrderView(order),
    tickets: tickets.map(({ seatId, code }) => ({ seatId, code })),
    simulation,
  };
}

async function readSimulation(
  roomId: string,
): Promise<SimulationResult | null> {
  const [run] = await read<{ result: SimulationResult }>(
    "select result from simulation_runs where room_id = $1 and status = 'finished'",
    [roomId],
  );
  return run?.result ?? null;
}

async function readRoom(roomId: string, buyerId: string | null) {
  const [room] = await read<{
    isCreator: boolean;
    salesEndAt: Date;
    expiresAt: Date;
    now: Date;
  }>(
    `select coalesce(creator_id = $2, false) as "isCreator",
            sales_end_at as "salesEndAt", expires_at as "expiresAt", now() as now
       from rooms where id = $1 and expires_at > now()`,
    [roomId, buyerId],
  );
  return room;
}

async function readSeats(
  roomId: string,
  buyerId: string | null,
): Promise<SeatView[]> {
  const rows = await read<
    Omit<SeatView, "heldUntil"> & { heldUntil: Date | null }
  >(
    `select seats.seat_id as id, seats.status, seats.held_until as "heldUntil",
            coalesce(orders.buyer_id = $2, false) as mine
       from seats left join orders on orders.id = seats.order_id
      where seats.room_id = $1`,
    [roomId, buyerId],
  );
  const byId = new Map(rows.map((row) => [row.id, row]));
  return SEAT_IDS.flatMap((id) => {
    const seat = byId.get(id);
    if (!seat) return [];
    return { ...seat, heldUntil: seat.heldUntil?.getTime() ?? null };
  });
}
