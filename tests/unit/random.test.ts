import { describe, expect, it } from "vitest";
import { randomFrom } from "@/lib/random";

const draw = (seed: number, count: number, limit: number) => {
  const random = randomFrom(seed);
  return Array.from({ length: count }, () => random(limit));
};

describe("randomFrom", () => {
  it("repeats the sequence for the same seed and changes it for another", () => {
    expect(draw(7, 50, 1000)).toEqual(draw(7, 50, 1000));
    expect(draw(7, 50, 1000)).not.toEqual(draw(8, 50, 1000));
  });

  it("covers the whole range evenly", () => {
    const counts = new Map<number, number>();
    for (const value of draw(7, 16_000, 16)) {
      counts.set(value, (counts.get(value) ?? 0) + 1);
    }

    expect([...counts.keys()].sort((a, b) => a - b)).toEqual(
      Array.from({ length: 16 }, (_, n) => n),
    );
    for (const count of counts.values()) {
      expect(count).toBeGreaterThan(800);
      expect(count).toBeLessThan(1_200);
    }
  });
});
