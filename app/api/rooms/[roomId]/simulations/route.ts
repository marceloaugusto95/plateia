import type { NextRequest } from "next/server";
import { DomainError } from "@/lib/errors";
import { buyerOf, json, route } from "@/lib/http";
import { releaseSimulated, runSimulation } from "@/lib/simulation/run";

type Context = RouteContext<"/api/rooms/[roomId]/simulations">;

export const maxDuration = 60;

export const POST = route(async (request, context: Context) =>
  json(await runSimulation(await creatorOf(request, context))),
);

export const DELETE = route(async (request, context: Context) => {
  await releaseSimulated(await creatorOf(request, context));
  return new Response(null, { status: 204 });
});

async function creatorOf(request: NextRequest, { params }: Context) {
  const { roomId } = await params;
  const buyerId = buyerOf(request);
  if (!buyerId) throw new DomainError("not_creator");
  return { roomId, buyerId };
}
