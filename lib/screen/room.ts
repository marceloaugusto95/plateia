import type { LiveStatus } from "@/lib/screen/live";
import { ROWS, SEATS_PER_ROW, seatInfo } from "@/lib/seats";
import type { OrderView, RoomState, SeatView } from "@/lib/views";

export type Look = "free" | "held" | "sold" | "mine";

/**
 * A hold ends by the clock, with no news from the server. "now" is the time of
 * the database, so every screen frees the seat at the same moment.
 */
export function lookOf(seat: SeatView, now: number): Look {
  const isOver = seat.status === "held" && (seat.heldUntil ?? 0) <= now;
  if (seat.status === "free" || isOver) return "free";
  return seat.mine ? "mine" : seat.status;
}

export function applySeats(state: RoomState, changed: SeatView[]): RoomState {
  const changes = new Map(changed.map((seat) => [seat.id, seat]));
  return {
    ...state,
    seats: state.seats.map((seat) => changes.get(seat.id) ?? seat),
  };
}

export type Screen = { state: RoomState; status: LiveStatus };

export type News =
  | { type: "status"; status: LiveStatus }
  | { type: "seats"; seats: SeatView[] }
  /** The whole room, from the live connection. */
  | { type: "room"; state: RoomState }
  /** The whole room, because this screen asked. */
  | { type: "answer"; state: RoomState };

export function reduceScreen(screen: Screen, news: News): Screen {
  switch (news.type) {
    case "status":
      return { ...screen, status: news.status };
    case "seats":
      return { ...screen, state: applySeats(screen.state, news.seats) };
    case "room":
      return { ...screen, state: news.state };
    case "answer": {
      // Live changes arrive in order. An answer may be older than the last one.
      const isLive = screen.status === "live";
      const seats = isLive ? screen.state.seats : news.state.seats;
      return { ...screen, state: { ...news.state, seats } };
    }
  }
}

/** Somebody else may take a seat between the click on it and the reservation. */
export function splitChoice(
  seatIds: string[],
  state: RoomState,
  now: number,
): { chosen: string[]; lost: string[] } {
  const looks = new Map(
    state.seats.map((seat) => [seat.id, lookOf(seat, now)]),
  );
  return {
    chosen: seatIds.filter((id) => looks.get(id) === "free"),
    lost: seatIds.filter((id) => ["held", "sold"].includes(looks.get(id)!)),
  };
}

export function openOrder(state: RoomState, now: number): OrderView | null {
  const { order } = state;
  const isOpen =
    order?.status === "held" || order?.status === "awaiting_payment";
  return isOpen && order.expiresAt > now ? order : null;
}

export type Outcome =
  "paid" | "expired" | "cancelled" | "refundPending" | "refunded";

const RECENT_MS = 10 * 60_000;

/** How the last order ended, if that is still worth saying. */
export function outcomeOf({ order }: RoomState, now: number): Outcome | null {
  switch (order?.status) {
    case "refund_pending":
      return "refundPending";
    case "refunded":
      return "refunded";
    case "paid":
    case "cancelled":
    case "expired":
      return order.expiresAt > now - RECENT_MS ? order.status : null;
    case "held":
    case "awaiting_payment":
      return order.expiresAt > now ? null : "expired";
    default:
      return null;
  }
}

/** Rounds up, so that it only shows zero when the time is really over. */
export function countdown(milliseconds: number): string {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** Where a key leads to on the map, or null when it leads nowhere. */
export function nextSeat(from: string, key: string): string | null {
  const { row, number } = seatInfo(from);
  const line = ROWS.findIndex((name) => name === row);
  const steps: Record<string, [line: number, number: number]> = {
    ArrowLeft: [line, number - 1],
    ArrowRight: [line, number + 1],
    ArrowUp: [line - 1, number],
    ArrowDown: [line + 1, number],
    Home: [line, 1],
    End: [line, SEATS_PER_ROW],
  };
  const [toLine, toNumber] = steps[key] ?? [line, number];

  const toRow = ROWS[toLine];
  if (!toRow || toNumber < 1 || toNumber > SEATS_PER_ROW) return null;
  const to = `${toRow}${toNumber}`;
  return to === from ? null : to;
}
