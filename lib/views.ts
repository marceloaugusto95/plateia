import { PAGE_MINUTES, PAYMENT_HOLD_MINUTES } from "@/lib/checkout";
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
  /** Until when the buyer can act: reserve and pay, or pay on the page that is open. */
  expiresAt: number;
};

export type TicketView = { seatId: string; code: string };

export type SimulationColumn = {
  attempts: number;
  tickets: number;
  refused: number;
  /** Seats with more than one ticket. */
  doubleSold: number;
  /** Milliseconds per attempt. */
  p50: number;
  p95: number;
};

export type SimulationResult = {
  finishedAt: number;
  naive: SimulationColumn;
  protected: SimulationColumn;
};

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
  /** The last run of the simulator in this room. */
  simulation: SimulationResult | null;
};

/** The seats stay held a little longer than the payment page is open. */
const AFTER_THE_PAGE_MS = (PAYMENT_HOLD_MINUTES - PAGE_MINUTES) * 60_000;

export function toOrderView(order: Order): OrderView {
  const holdEndsAt = order.holdExpiresAt.getTime();
  const isPaying = order.status === "awaiting_payment";
  return {
    id: order.id,
    status: order.status,
    seatIds: order.seatIds,
    amountCents: order.amountCents,
    expiresAt: isPaying ? holdEndsAt - AFTER_THE_PAGE_MS : holdEndsAt,
  };
}
