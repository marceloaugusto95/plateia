import { describe, expect, it } from "vitest";
import { isSeatId, seatInfo, SEAT_IDS, sortSeatIds } from "@/lib/seats";

describe("seat map", () => {
  it("has 96 seats, from A1 to H12", () => {
    expect(SEAT_IDS).toHaveLength(96);
    expect(new Set(SEAT_IDS).size).toBe(96);
    expect(SEAT_IDS[0]).toBe("A1");
    expect(SEAT_IDS.at(-1)).toBe("H12");
  });

  it.each([
    ["A1", "premium", 18_000],
    ["C12", "premium", 18_000],
    ["D1", "standard", 12_000],
    ["H12", "standard", 12_000],
  ])("prices %s as %s", (id, zone, priceCents) => {
    expect(seatInfo(id)).toMatchObject({ id, zone, priceCents });
  });

  it.each(["A0", "A13", "I1", "a1", "", "A1 ", 1, null, undefined])(
    "rejects %j as a seat",
    (value) => {
      expect(isSeatId(value)).toBe(false);
    },
  );

  it("sorts seats as people read them, not as text", () => {
    expect(sortSeatIds(["B1", "A10", "A2"])).toEqual(["A2", "A10", "B1"]);
  });
});
