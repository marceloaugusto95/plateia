import { describe, expect, it } from "vitest";
import {
  applySeats,
  countdown,
  lookOf,
  nextSeat,
  openOrder,
  outcomeOf,
  paymentQuestion,
  reduceScreen,
  splitChoice,
} from "@/lib/screen/room";
import { SEAT_IDS } from "@/lib/seats";
import type { OrderStatus } from "@/lib/orders";
import type { OrderView, RoomState, SeatView } from "@/lib/views";

const NOW = 1_800_000_000_000;

const seat = (id: string, change: Partial<SeatView> = {}): SeatView => ({
  id,
  status: "free",
  mine: false,
  heldUntil: null,
  ...change,
});

const held = (id: string, heldUntil: number, mine = false) =>
  seat(id, { status: "held", heldUntil, mine });

const room = (change: Partial<RoomState> = {}): RoomState => ({
  room: { id: "room", isCreator: true, salesEndAt: 0, expiresAt: 0 },
  now: NOW,
  seats: SEAT_IDS.map((id) => seat(id)),
  order: null,
  tickets: [],
  simulation: null,
  ...change,
});

describe("what a seat looks like", () => {
  it("is free, held, sold or yours", () => {
    expect(lookOf(seat("A1"), NOW)).toBe("free");
    expect(lookOf(held("A1", NOW + 1), NOW)).toBe("held");
    expect(lookOf(held("A1", NOW + 1, true), NOW)).toBe("mine");
    expect(lookOf(seat("A1", { status: "sold" }), NOW)).toBe("sold");
    expect(lookOf(seat("A1", { status: "sold", mine: true }), NOW)).toBe(
      "mine",
    );
  });

  it("is free again when the hold runs out, with no news from the server", () => {
    expect(lookOf(held("A1", NOW), NOW)).toBe("free");
    expect(lookOf(held("A1", NOW, true), NOW)).toBe("free");
  });
});

describe("changes that arrive live", () => {
  it("replace only the seats they talk about", () => {
    const before = room();
    const after = applySeats(before, [held("A2", NOW + 1)]);
    expect(after.seats[1]).toEqual(held("A2", NOW + 1));
    expect(after.seats[0]).toBe(before.seats[0]);
    expect(after.seats).toHaveLength(96);
    expect(before.seats[1]!.status).toBe("free");
  });
});

describe("choosing seats", () => {
  it("separates the ones that somebody else took in the meantime", () => {
    const state = applySeats(room(), [
      held("B3", NOW + 1000),
      held("B4", NOW - 1000),
    ]);
    expect(splitChoice(["B3", "B4", "B5"], state, NOW)).toEqual({
      chosen: ["B4", "B5"],
      lost: ["B3"],
    });
  });
});

describe("choosing seats and then reserving them", () => {
  it("does not take the seats that became yours for lost ones", () => {
    const state = applySeats(room(), [held("B3", NOW + 1000, true)]);
    expect(splitChoice(["B3"], state, NOW)).toEqual({ chosen: [], lost: [] });
  });
});

describe("the open order", () => {
  const order = {
    id: "order",
    status: "held",
    seatIds: ["A1"],
    amountCents: 18_000,
    expiresAt: NOW + 1000,
  } as const;
  const withOrder = (change: object) =>
    room({ order: { ...order, seatIds: ["A1"], ...change } });

  it("is the one that is held or being paid, until its time is up", () => {
    expect(openOrder(withOrder({}), NOW)?.id).toBe("order");
    expect(openOrder(withOrder({ status: "awaiting_payment" }), NOW)?.id).toBe(
      "order",
    );
    expect(openOrder(withOrder({}), NOW + 1000)).toBeNull();
    expect(openOrder(withOrder({ status: "paid" }), NOW)).toBeNull();
    expect(openOrder(room(), NOW)).toBeNull();
  });
});

describe("asking how a payment went", () => {
  const order = (status: OrderStatus, expiresAt = NOW + 1000): OrderView => ({
    id: "order",
    status,
    seatIds: ["A1"],
    amountCents: 18_000,
    expiresAt,
  });

  it("is done once for an order that waits for a payment or a refund", () => {
    expect(paymentQuestion(order("awaiting_payment"), NOW, null)).toBe("once");
    expect(paymentQuestion(order("refund_pending"), NOW, null)).toBe("once");
  });

  it("is repeated when the answer is about to change", () => {
    const waiting = order("awaiting_payment");
    // The buyer has just come back from the payment page.
    expect(paymentQuestion(waiting, NOW, "order")).toBe("often");
    // The page has just closed, and the seats have to be let go.
    expect(paymentQuestion(waiting, NOW + 1000, null)).toBe("often");
  });

  it("is not needed for any other order", () => {
    expect(paymentQuestion(order("held", NOW), NOW, null)).toBeNull();
    expect(paymentQuestion(order("paid"), NOW, "order")).toBeNull();
    expect(paymentQuestion(null, NOW, null)).toBeNull();
  });
});

describe("how the last order ended", () => {
  const MINUTE = 60_000;
  const ended = (status: OrderStatus, expiresAt = NOW + MINUTE) =>
    outcomeOf(
      room({
        order: {
          id: "order",
          status,
          seatIds: ["A1"],
          amountCents: 18_000,
          expiresAt,
        },
      }),
      NOW,
    );

  it("is said while it is recent", () => {
    expect(ended("paid")).toBe("paid");
    expect(ended("cancelled")).toBe("cancelled");
    expect(ended("expired", NOW - MINUTE)).toBe("expired");
    expect(ended("paid", NOW - 60 * MINUTE)).toBeNull();
    expect(ended("expired", NOW - 60 * MINUTE)).toBeNull();
  });

  it("follows the clock when nobody closed the order yet", () => {
    expect(ended("held")).toBeNull();
    expect(ended("held", NOW)).toBe("expired");
    expect(ended("awaiting_payment", NOW)).toBe("expired");
  });

  it("always says that money was returned", () => {
    expect(ended("refund_pending", NOW - 60 * MINUTE)).toBe("refundPending");
    expect(ended("refunded", NOW - 60 * MINUTE)).toBe("refunded");
  });

  it("says nothing without an order", () => {
    expect(outcomeOf(room(), NOW)).toBeNull();
  });
});

describe("what the screen knows", () => {
  const sold = seat("A1", { status: "sold" });
  const tickets = [{ seatId: "B1", code: "code" }];

  it("keeps the live seats when an older answer arrives", () => {
    const live = reduceScreen(
      { state: room(), status: "live" },
      { type: "seats", seats: [sold] },
    );
    const { state } = reduceScreen(live, {
      type: "answer",
      state: room({ tickets }),
    });
    expect(state.tickets).toBe(tickets);
    expect(state.seats[0]).toBe(sold);
  });

  it("takes the seats from the answer when nothing arrives live", () => {
    const { state } = reduceScreen(
      { state: applySeats(room(), [sold]), status: "polling" },
      { type: "answer", state: room({ tickets }) },
    );
    expect(state.seats[0]!.status).toBe("free");
  });

  it("ignores an answer that is older than what it already shows", () => {
    const screen = { state: room({ tickets }), status: "polling" } as const;
    const late = { type: "answer", state: room({ now: NOW - 1 }) } as const;
    expect(reduceScreen(screen, late).state).toBe(screen.state);
  });

  it("takes only the seats from a live room that is older than an answer", () => {
    const { state } = reduceScreen(
      { state: room({ tickets }), status: "live" },
      { type: "room", state: applySeats(room({ now: NOW - 1 }), [sold]) },
    );
    expect(state).toMatchObject({ now: NOW, tickets });
    expect(state.seats[0]).toBe(sold);
  });

  it("starts over with the whole room", () => {
    const next = room({ tickets });
    expect(
      reduceScreen(
        { state: applySeats(room(), [sold]), status: "live" },
        { type: "room", state: next },
      ).state,
    ).toEqual(next);
  });
});

describe("the countdown", () => {
  it("shows minutes and seconds, and never goes below zero", () => {
    expect(countdown(10 * 60_000)).toBe("10:00");
    expect(countdown(65_000)).toBe("1:05");
    expect(countdown(900)).toBe("0:01");
    expect(countdown(0)).toBe("0:00");
    expect(countdown(-5000)).toBe("0:00");
  });
});

describe("walking through the map with the keyboard", () => {
  it("moves to the neighbour, also across the aisle", () => {
    expect(nextSeat("B6", "ArrowRight")).toBe("B7");
    expect(nextSeat("B6", "ArrowLeft")).toBe("B5");
    expect(nextSeat("B6", "ArrowUp")).toBe("A6");
    expect(nextSeat("B6", "ArrowDown")).toBe("C6");
    expect(nextSeat("B6", "Home")).toBe("B1");
    expect(nextSeat("B6", "End")).toBe("B12");
  });

  it("stops at the edges, so that the page can scroll", () => {
    expect(nextSeat("A1", "ArrowLeft")).toBeNull();
    expect(nextSeat("A1", "ArrowUp")).toBeNull();
    expect(nextSeat("H12", "ArrowRight")).toBeNull();
    expect(nextSeat("H12", "ArrowDown")).toBeNull();
    expect(nextSeat("A1", "Home")).toBeNull();
    expect(nextSeat("A1", "a")).toBeNull();
  });
});
