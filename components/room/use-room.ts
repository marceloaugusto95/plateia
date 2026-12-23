"use client";

import {
  useCallback,
  useEffect,
  useEffectEvent,
  useReducer,
  useRef,
  useState,
} from "react";
import { asProblem, send } from "@/lib/screen/api";
import { watchAttention } from "@/lib/screen/attention";
import { LiveConnection } from "@/lib/screen/live";
import { reduceScreen } from "@/lib/screen/room";
import type { RoomState, SeatView } from "@/lib/views";

/** The room as this screen knows it: kept up to date, and on the clock of the server. */
export function useRoom(initial: RoomState) {
  const roomId = initial.room.id;
  const [screen, tell] = useReducer(reduceScreen, {
    state: initial,
    status: "connecting",
  });
  const [now, setNow] = useState(initial.now);
  /** How far the clock of the server is ahead of the one in this device. */
  const clockGap = useRef(0);

  const setClock = useCallback((serverNow: number) => {
    clockGap.current = serverNow - Date.now();
    setNow(serverNow);
  }, []);

  /** Asks for what does not come live: the order, the tickets and the last simulation. */
  const refresh = useCallback(async () => {
    const state = await readState(roomId).catch(() => undefined);
    if (state === null) tell({ type: "status", status: "gone" });
    if (!state) return;
    setClock(state.now);
    tell({ type: "answer", state });
  }, [roomId, setClock]);

  const onSeats = useEffectEvent((changed: SeatView[]) => {
    const { seats } = screen.state;
    const mine = new Set(seats.filter((seat) => seat.mine).map(({ id }) => id));
    tell({ type: "seats", seats: changed });
    // The order moves together with its seats, even when it was paid somewhere else.
    if (changed.some((seat) => seat.mine || mine.has(seat.id))) void refresh();
  });

  useEffect(() => {
    clockGap.current = initial.now - Date.now();
    const ticking = setInterval(
      () => setNow(Date.now() + clockGap.current),
      1000,
    );
    return () => clearInterval(ticking);
  }, [initial.now]);

  useEffect(() => {
    const live = new LiveConnection(
      {
        openSource: () => new EventSource(`/api/rooms/${roomId}/live`),
        readState: () => readState(roomId),
      },
      {
        onStatus: (status) => tell({ type: "status", status }),
        onState: (state) => {
          setClock(state.now);
          tell({ type: "room", state });
        },
        onSeats: (seats) => onSeats(seats),
      },
    );
    live.start();
    const stopWatching = watchAttention(document, (isHere) =>
      isHere ? live.resume() : live.pause(),
    );
    return () => {
      stopWatching();
      live.stop();
    };
  }, [roomId, setClock]);

  return { ...screen, now, refresh };
}

/** Null when the room no longer exists. */
async function readState(roomId: string): Promise<RoomState | null> {
  try {
    return await send<RoomState>("GET", `/api/rooms/${roomId}/state`);
  } catch (error) {
    if (asProblem(error).code === "room_not_found") return null;
    throw error;
  }
}
