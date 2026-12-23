"use client";

import { useState, type KeyboardEvent } from "react";
import { SeatFace } from "@/components/room/seat-face";
import { useText } from "@/components/text";
import { money } from "@/lib/i18n";
import { lookOf, nextSeat, type Look } from "@/lib/screen/room";
import {
  PRICE_CENTS,
  ROWS,
  SEATS_PER_ROW,
  seatInfo,
  SEATS,
  type SeatInfo,
  type Zone,
} from "@/lib/seats";
import type { SeatView } from "@/lib/views";

const ZONES = (["premium", "standard"] satisfies Zone[]).map((zone) => ({
  zone,
  rows: ROWS.filter((row) => seatInfo(`${row}1`).zone === zone),
}));
const LEGEND: Look[] = ["free", "mine", "held", "sold"];
const FIRST_AFTER_AISLE = SEATS_PER_ROW / 2 + 1;

type Props = {
  seats: SeatView[];
  now: number;
  chosen: string[];
  onPick: (seatId: string) => void;
};

export function SeatMap({ seats, now, chosen, onPick }: Props) {
  const { lang, t } = useText();
  /** The only seat that Tab stops at. The arrows lead to the others. */
  const [current, setCurrent] = useState("A1");
  const looks = new Map(seats.map((seat) => [seat.id, lookOf(seat, now)]));

  function walk(event: KeyboardEvent) {
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) {
      return;
    }
    const next = nextSeat(current, event.key);
    // At the edge of the map the key scrolls the page, as anywhere else.
    if (!next) return;
    event.preventDefault();
    document.getElementById(`seat-${next}`)?.focus();
  }

  const drawSeat = ({ id, row, number, zone, priceCents }: SeatInfo) => {
    const look = looks.get(id) ?? "sold";
    const isChosen = chosen.includes(id);
    const price = money(lang, priceCents, "short");
    const details = [t.room.zones[zone], price, t.room.looks[look]].join(", ");
    return (
      <div
        key={id}
        role="gridcell"
        className={number === FIRST_AFTER_AISLE ? "col-start-9" : undefined}
      >
        <button
          type="button"
          id={`seat-${id}`}
          tabIndex={id === current ? 0 : -1}
          aria-label={t.room.seat(row, number, details)}
          aria-pressed={isChosen}
          aria-disabled={look !== "free"}
          onFocus={() => setCurrent(id)}
          onClick={() => onPick(id)}
          className="block h-8 w-full scroll-mt-4 scroll-mb-48 rounded-md p-[1.5px] not-aria-disabled:cursor-pointer aria-disabled:cursor-default sm:h-10 sm:p-[3px] lg:h-12"
        >
          {/* A new key makes the seat pop when it changes hands. */}
          <span key={look} className="block size-full motion-safe:animate-seat">
            <SeatFace look={isChosen ? "chosen" : look}>{number}</SeatFace>
          </span>
        </button>
      </div>
    );
  };

  return (
    <div>
      <div
        role="grid"
        aria-label={t.room.map}
        onKeyDown={walk}
        className="overflow-x-auto pb-1"
      >
        {ZONES.map(({ zone, rows }) => (
          <div role="rowgroup" key={zone} className="mt-3">
            <p aria-hidden className="mb-1 pl-5 text-sm text-haze sm:pl-8">
              {t.room.zones[zone]}{" "}
              <span className="font-bold text-mist">
                {money(lang, PRICE_CENTS[zone], "short")}
              </span>
            </p>
            {rows.map((row) => (
              <div
                role="row"
                key={row}
                className="grid grid-cols-[1rem_repeat(6,minmax(1.5rem,1fr))_0.75rem_repeat(6,minmax(1.5rem,1fr))] items-center sm:grid-cols-[1.75rem_repeat(6,minmax(1.5rem,1fr))_2rem_repeat(6,minmax(1.5rem,1fr))_1.75rem]"
              >
                <span
                  role="rowheader"
                  aria-label={t.room.row(row)}
                  className="text-sm text-haze"
                >
                  {row}
                </span>
                {SEATS.filter((seat) => seat.row === row).map(drawSeat)}
              </div>
            ))}
          </div>
        ))}
      </div>
      <ul className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1 text-sm text-haze">
        {LEGEND.map((look) => (
          <li key={look} className="flex items-center gap-1.5">
            <span className="block size-5">
              <SeatFace look={look} />
            </span>
            {t.room.looks[look]}
          </li>
        ))}
      </ul>
    </div>
  );
}
