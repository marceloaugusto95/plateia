import { describe, expect, it } from "vitest";
import { seatInfo } from "@/lib/seats";
import { buildDemand } from "@/lib/simulation/demand";

describe("simulated demand", () => {
  const demand = buildDemand(42);

  it("has 300 numbered buyers and is the same for the same seed", () => {
    expect(demand.map((buyer) => buyer.no)).toEqual(
      Array.from({ length: 300 }, (_, index) => index + 1),
    );
    expect(buildDemand(42)).toEqual(demand);
    expect(buildDemand(43)).not.toEqual(demand);
  });

  it("asks for one seat, or for two side by side without the aisle in between", () => {
    const sizes = new Set(demand.map((buyer) => buyer.seatIds.length));
    expect(sizes).toEqual(new Set([1, 2]));

    for (const { seatIds } of demand) {
      if (seatIds.length < 2) continue;
      const [left, right] = seatIds.map(seatInfo);
      expect(right!.row).toBe(left!.row);
      expect(right!.number).toBe(left!.number + 1);
      expect(left!.number).not.toBe(6);
    }
  });

  it("prefers the front rows and the middle of the row", () => {
    const seats = demand.flatMap((buyer) => buyer.seatIds).map(seatInfo);
    const count = (test: (seat: (typeof seats)[number]) => boolean) =>
      seats.filter(test).length;

    expect(count((seat) => "ABCD".includes(seat.row))).toBeGreaterThan(
      2 * count((seat) => "EFGH".includes(seat.row)),
    );
    expect(
      count((seat) => seat.number > 3 && seat.number < 10),
    ).toBeGreaterThan(count((seat) => seat.number < 4 || seat.number > 9));
  });
});
