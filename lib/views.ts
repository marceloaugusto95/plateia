import type { Order, OrderStatus } from "@/lib/orders";

/** What the browser gets to know. Times are in milliseconds since 1970. */

export type SeatView = {
  id: string;
  status: "free" | "held" | "sold";
  mine: boolean;
  /** A held seat is free again after this moment, with no further notice. */
  heldUntil: number | null;
};

export type OrderView = {
  id: string;
  status: OrderStatus;
  seatIds: string[];
  amountCents: number;
  expiresAt: number;
};

export type TicketView = { seatId: string; code: string };

export type RoomState = {
  room: {
    id: string;
    isCreator: boolean;
    salesEndAt: number;
    expiresAt: number;
  };
  /** The clock of the database, which is the one that decides when a hold ends. */
  now: number;
  seats: SeatView[];
  /** The latest order of this buyer in the room. */
  order: OrderView | null;
  /** Every ticket of this buyer in the room. */
  tickets: TicketView[];
};

export function toOrderView(order: Order): OrderView {
  return {
    id: order.id,
    status: order.status,
    seatIds: order.seatIds,
    amountCents: order.amountCents,
    expiresAt: order.holdExpiresAt.getTime(),
  };
}
