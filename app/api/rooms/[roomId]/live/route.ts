import { DomainError } from "@/lib/errors";
import { buyerOf, route } from "@/lib/http";
import { LIVE_SECONDS_PER_DAY, secondsUsedToday } from "@/lib/live/budget";
import { getHub } from "@/lib/live/hub";
import { openLiveStream } from "@/lib/live/stream";
import { findRoom } from "@/lib/rooms";

export const maxDuration = 300;

export const GET = route(
  async (request, { params }: RouteContext<"/api/rooms/[roomId]/live">) => {
    const { roomId } = await params;
    const [room, used] = await Promise.all([
      findRoom(roomId),
      secondsUsedToday(),
    ]);
    if (!room) throw new DomainError("room_not_found");
    // For a browser, 204 means "do not connect again".
    if (used >= LIVE_SECONDS_PER_DAY)
      return new Response(null, { status: 204 });

    return new Response(
      openLiveStream(
        getHub(),
        { roomId, buyerId: buyerOf(request) },
        { signal: request.signal },
      ),
      {
        headers: {
          "content-type": "text/event-stream",
          // "no-transform" keeps servers from compressing it, which would hold messages back.
          "cache-control": "no-store, no-transform",
        },
      },
    );
  },
);
