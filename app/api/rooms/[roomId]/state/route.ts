import { buyerOf, json, route } from "@/lib/http";
import { getRoomState } from "@/lib/state";

export const GET = route(
  async (request, { params }: RouteContext<"/api/rooms/[roomId]/state">) => {
    const { roomId } = await params;
    return json(await getRoomState(roomId, buyerOf(request)));
  },
);
