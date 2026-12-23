import { z } from "zod";
import { buyerOf, json, readBody, route } from "@/lib/http";
import { createRoom, enterRoom } from "@/lib/rooms";
import { buyerCookie, newBuyerId } from "@/lib/session";

const Body = z.object({ fresh: z.boolean().optional() }).optional();

export const POST = route(async (request) => {
  const body = await readBody(request, Body);
  const buyerId = buyerOf(request) ?? newBuyerId();
  const room = body?.fresh
    ? await createRoom(buyerId)
    : await enterRoom(buyerId);
  const response = json({ roomId: room.id });
  response.cookies.set(buyerCookie(buyerId, request));
  return response;
});
