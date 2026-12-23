import { z } from "zod";
import { DomainError } from "@/lib/errors";
import { buyerOf, json, readBody, route } from "@/lib/http";
import { reserve } from "@/lib/orders";
import { toOrderView } from "@/lib/views";

const Body = z.object({ seatIds: z.array(z.string()) });

export const POST = route(
  async (request, { params }: RouteContext<"/api/rooms/[roomId]/orders">) => {
    const { roomId } = await params;
    const { seatIds } = await readBody(request, Body);
    const buyerId = buyerOf(request);
    if (!buyerId) throw new DomainError("cookie_required");
    return json(toOrderView(await reserve({ roomId, buyerId, seatIds })));
  },
);
