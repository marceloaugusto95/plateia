import type { LiveHub } from "@/lib/live/hub";
import { getRoomState } from "@/lib/state";
import type { SeatView } from "@/lib/views";

type Screen = { roomId: string; buyerId: string | null };

type Options = {
  /** Aborted when the browser goes away. */
  signal?: AbortSignal;
  /** Lets the browser notice a connection that died without a goodbye. */
  pulseMs?: number;
  /** The host cuts a response at 300 seconds. Ending earlier is cleaner. */
  endsAfterMs?: number;
};

/**
 * What one screen receives, as Server-Sent Events: the whole room first, then
 * only what changes. The browser connects again by itself when it ends.
 */
export function openLiveStream(
  hub: LiveHub,
  screen: Screen,
  { signal, pulseMs = 20_000, endsAfterMs = 290_000 }: Options = {},
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  let stop = () => {};

  return new ReadableStream<Uint8Array>({
    start(controller) {
      // The browser may leave while the room is being looked up.
      if (signal?.aborted) return controller.close();
      let open = true;
      let loading = 0;
      let waiting: SeatView[][] = [];

      const send = (event: string, data: unknown) => {
        if (!open) return;
        controller.enqueue(
          encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
        );
      };
      const end = () => {
        if (!open) return;
        stop();
        controller.close();
      };

      controller.enqueue(encoder.encode("retry: 1000\n\n"));
      const pulse = setInterval(() => send("pulse", Date.now()), pulseMs);
      const deadline = setTimeout(end, endsAfterMs);
      const leave = hub.subscribe({
        ...screen,
        async onReset() {
          // Changes that arrive while the room is being read go out after it.
          loading += 1;
          try {
            send("state", await getRoomState(screen.roomId, screen.buyerId));
          } catch {
            // The room is gone, or the database is. The browser will ask again and find out.
            end();
          }
          loading -= 1;
          if (loading > 0) return;
          for (const seats of waiting) send("seats", seats);
          waiting = [];
        },
        onSeats(seats) {
          if (loading > 0) waiting.push(seats);
          else send("seats", seats);
        },
        onEconomy() {
          send("economy", null);
          end();
        },
      });

      signal?.addEventListener("abort", end);
      stop = () => {
        open = false;
        signal?.removeEventListener("abort", end);
        clearInterval(pulse);
        clearTimeout(deadline);
        leave();
      };
    },
    cancel() {
      stop();
    },
  });
}
