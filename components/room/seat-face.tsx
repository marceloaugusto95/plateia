import type { ReactNode } from "react";
import type { Look } from "@/lib/screen/room";

/**
 * Each look has its own colour and its own drawing, so none depends on colour
 * alone. In high contrast mode the system keeps only its own colours.
 */
const LOOKS: Record<Look | "chosen", string> = {
  free: "bg-lit text-night",
  chosen:
    "scale-110 bg-ipe text-night ring-2 ring-mist forced-color-adjust-none forced-colors:bg-[Highlight] forced-colors:text-[HighlightText]",
  mine: "bg-ipe text-night",
  held: "border border-dashed border-lit text-lit",
  sold: "bg-curtain text-[#7f89bf]",
};

const DRAWINGS: Partial<Record<Look | "chosen", string>> = {
  mine: "M5 12.5l4.5 4.5L19 7.5",
  held: "M12 6.5v6l4 2M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18",
  sold: "M7 7l10 10M17 7L7 17",
};

export function SeatFace({
  look,
  children,
}: {
  look: Look | "chosen";
  children?: ReactNode;
}) {
  const drawing = DRAWINGS[look];
  return (
    <span
      aria-hidden
      className={`flex size-full items-center justify-center rounded-[36%_36%_20%_20%] text-xs font-semibold tabular-nums transition-transform sm:text-sm ${LOOKS[look]}`}
    >
      {drawing ? (
        <svg
          viewBox="0 0 24 24"
          className="h-[62%] max-w-[70%]"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d={drawing} />
        </svg>
      ) : (
        children
      )}
    </span>
  );
}
