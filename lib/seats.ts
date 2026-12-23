export type Zone = "premium" | "standard";

export type SeatInfo = {
  id: string;
  row: string;
  number: number;
  zone: Zone;
  priceCents: number;
};

export const ROWS = ["A", "B", "C", "D", "E", "F", "G", "H"] as const;
export const SEATS_PER_ROW = 12;

/** Per order. */
export const MAX_SEATS = 4;

export const PRICE_CENTS: Record<Zone, number> = {
  premium: 18_000,
  standard: 12_000,
};

const PREMIUM_ROWS: readonly string[] = ["A", "B", "C"];

export const SEATS: readonly SeatInfo[] = ROWS.flatMap((row) =>
  Array.from({ length: SEATS_PER_ROW }, (_, index) => {
    const zone: Zone = PREMIUM_ROWS.includes(row) ? "premium" : "standard";
    return {
      id: `${row}${index + 1}`,
      row,
      number: index + 1,
      zone,
      priceCents: PRICE_CENTS[zone],
    };
  }),
);

export const SEAT_IDS: readonly string[] = SEATS.map((seat) => seat.id);

const POSITION = new Map(SEAT_IDS.map((id, index) => [id, index]));

export function isSeatId(value: unknown): value is string {
  return typeof value === "string" && POSITION.has(value);
}

export function seatInfo(id: string): SeatInfo {
  const seat = SEATS[POSITION.get(id) ?? -1];
  if (!seat) throw new RangeError(`Unknown seat: ${id}`);
  return seat;
}

/** Row by row, then by number: A2 comes before A10. */
export function sortSeatIds(ids: readonly string[]): string[] {
  return [...ids].sort(
    (a, b) => (POSITION.get(a) ?? 0) - (POSITION.get(b) ?? 0),
  );
}
