import { randomFrom } from "@/lib/random";
import { ROWS, SEATS_PER_ROW } from "@/lib/seats";

export type SimulatedBuyer = { no: number; seatIds: string[] };

export const BUYERS = 300;

const SEATS_PER_SIDE = SEATS_PER_ROW / 2;

/**
 * What 300 people want, before anyone knows what is free. Everyone likes the
 * front rows and the middle of the row, so the good seats are fought over.
 * The same seed always gives the same crowd.
 */
export function buildDemand(seed: number): SimulatedBuyer[] {
  const random = randomFrom(seed);
  const rows = ROWS.flatMap((row, index) => repeat(row, ROWS.length - index));
  const numbers = Array.from({ length: SEATS_PER_ROW }, (_, index) => {
    const steps = index < SEATS_PER_SIDE ? index : SEATS_PER_ROW - 1 - index;
    return repeat(index + 1, steps + 1);
  }).flat();
  const pick = <T>(options: T[]) => options[random(options.length)]!;

  return Array.from({ length: BUYERS }, (_, index) => {
    const row = pick(rows);
    const number = pick(numbers);
    const wanted = random(2) === 0 ? [number] : withNeighbour(number);
    return { no: index + 1, seatIds: wanted.map((seat) => `${row}${seat}`) };
  });
}

/** Two seats on the same side of the aisle, which runs through the middle. */
function withNeighbour(number: number): [number, number] {
  const isLastOfItsSide = number % SEATS_PER_SIDE === 0;
  return isLastOfItsSide ? [number - 1, number] : [number, number + 1];
}

function repeat<T>(value: T, times: number): T[] {
  return Array.from({ length: times }, () => value);
}
