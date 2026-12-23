import type { ReactNode } from "react";

/**
 * News about what the visitor has just done. It stays on the page even when
 * empty: a screen reader only announces what changes in a region it already knows.
 */
export function Status({ children }: { children: ReactNode }) {
  return (
    <div role="status" className="text-earth not-empty:mt-2">
      {children}
    </div>
  );
}
