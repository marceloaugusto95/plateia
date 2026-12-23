import { notFound } from "next/navigation";
import { Room } from "@/components/room/room";
import { Share } from "@/components/room/share";
import { DomainError } from "@/lib/errors";
import { getGateway } from "@/lib/payments";
import { currentOrigin } from "@/lib/site";
import { getRoomState } from "@/lib/state";
import { readVisitor } from "@/lib/visitor";
import type { RoomState } from "@/lib/views";

export default async function RoomPage({
  params,
  searchParams,
}: PageProps<"/s/[roomId]">) {
  const { roomId } = await params;
  const { lang, buyerId } = await readVisitor();
  const [state, { payment }, origin] = await Promise.all([
    findState(roomId, buyerId),
    searchParams,
    currentOrigin(),
  ]);
  if (!state) notFound();

  return (
    <Room
      initial={state}
      payment={getGateway().mode}
      isBack={payment === "done"}
      share={
        <Share lang={lang} address={`${origin}/s/${roomId}?lang=${lang}`} />
      }
    />
  );
}

async function findState(
  roomId: string,
  buyerId: string | null,
): Promise<RoomState | null> {
  try {
    return await getRoomState(roomId, buyerId);
  } catch (error) {
    if (error instanceof DomainError) return null;
    throw error;
  }
}
