import type { CSSProperties } from "react";

const ROWS = 7;
const WIDTH = 480;
const FIRST_RADIUS = 170;
const ROW_DEPTH = 34;
const SEAT_PITCH = 27;
const LAST_ROW_STANDING = 3;

/** The house sells out while you watch, until a single seat is left. */
export function Auditorium({ className }: { className?: string }) {
  const seats = Array.from({ length: ROWS }, (_, row) => {
    const radius = FIRST_RADIUS + row * ROW_DEPTH;
    const count = 11 + 2 * Math.floor(row / 2);
    return Array.from({ length: count }, (_, index) => {
      const fromCentre = index - (count - 1) / 2;
      const angle = (fromCentre * SEAT_PITCH) / radius;
      return {
        key: `${row}-${index}`,
        isLast: row === LAST_ROW_STANDING && fromCentre === 0,
        x: WIDTH / 2 + radius * Math.sin(angle),
        y: radius * Math.cos(angle) - 110,
        turn: (-angle * 180) / Math.PI,
        // Looks random, but it is the same on every visit.
        delay: 400 + ((row * 53 + index * 37) % 101) * 22,
      };
    });
  }).flat();

  return (
    <svg aria-hidden viewBox={`0 -26 ${WIDTH} 316`} className={className}>
      <defs>
        <radialGradient id="spotlight">
          <stop offset="0" stopColor="#ffc42e" stopOpacity="0.45" />
          <stop offset="1" stopColor="#ffc42e" stopOpacity="0" />
        </radialGradient>
      </defs>
      <path
        d="M130 -20q110 40 220 0"
        fill="none"
        stroke="#ffc42e"
        strokeWidth="4"
        strokeLinecap="round"
      />
      {seats.map(({ key, isLast, x, y, turn, delay }) => (
        <g
          key={key}
          transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${turn.toFixed(1)})`}
        >
          {isLast && <circle r="58" fill="url(#spotlight)" />}
          <path
            d="M-9 1a9 9 0 0 1 18 0v6a3 3 0 0 1-3 3H-6a3 3 0 0 1-3-3z"
            style={{ animationDelay: `${delay}ms` } as CSSProperties}
            className={
              isLast
                ? "fill-ipe"
                : "animate-lights-out fill-lit motion-reduce:animate-none motion-reduce:fill-[#262c55]"
            }
          />
        </g>
      ))}
    </svg>
  );
}
