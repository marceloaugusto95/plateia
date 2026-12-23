"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { Notice } from "@/components/notice";
import { OpenRoom } from "@/components/open-room";
import { OrderPanel } from "@/components/room/order-panel";
import { SeatMap } from "@/components/room/seat-map";
import { Simulator } from "@/components/room/simulator";
import { useRoom } from "@/components/room/use-room";
import { useText } from "@/components/text";
import { useAction } from "@/components/use-action";
import { EVENT } from "@/lib/event";
import { describeProblem, seatList } from "@/lib/i18n";
import type { PaymentMode } from "@/lib/payments/types";
import type { LiveStatus } from "@/lib/screen/live";
import { openOrder, splitChoice } from "@/lib/screen/room";
import { MAX_SEATS } from "@/lib/seats";
import type { RoomState, TicketView } from "@/lib/views";

const HOUR = 60 * 60_000;

type Props = {
  initial: RoomState;
  payment: PaymentMode;
  /** The visitor has just come from the payment page. */
  isBack: boolean;
  /** The link and the QR code, already drawn on the server. */
  share: ReactNode;
};

export function Room({ initial, payment, isBack, share }: Props) {
  const { lang, t } = useText();
  const { state, status, now, refresh } = useRoom(initial);
  const [picked, setPicked] = useState<string[]>([]);
  const [hint, setHint] = useState<string | null>(null);
  const action = useAction();
  const [justPaidId] = useState(isBack ? (initial.order?.id ?? null) : null);
  const { chosen, lost } = splitChoice(picked, state, now);

  // Reloading the page later should not look like coming back from a payment.
  useEffect(() => {
    if (isBack) window.history.replaceState(null, "", window.location.pathname);
  }, [isBack]);

  if (status === "gone") {
    return (
      <Notice {...t.gone}>
        <OpenRoom label={t.room.open} />
      </Notice>
    );
  }

  function pick(seatId: string) {
    setHint(null);
    action.forget();
    if (openOrder(state, now)) return setHint(t.errors.open_order);
    if (chosen.includes(seatId)) {
      return setPicked(chosen.filter((id) => id !== seatId));
    }
    const isTaken = splitChoice([seatId], state, now).lost.length > 0;
    if (isTaken) return setHint(t.order.taken(seatId));
    if (chosen.length === MAX_SEATS) return setHint(t.order.limit);
    setPicked([...chosen, seatId]);
  }

  const notices = hint ? [hint] : [];
  const { problem } = action;
  if (problem) notices.push(describeProblem(lang, problem));
  // A refusal already named the seats that were in its way.
  const news = lost.filter((id) => !problem?.details.seatIds?.includes(id));
  if (news.length > 0) {
    notices.push(t.order.lost(seatList(lang, news), news.length));
  }

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1 pt-2 lg:pt-6">
        <div>
          <h1 className="font-poster text-4xl leading-none font-black uppercase lg:text-6xl">
            {EVENT.title}
          </h1>
          <p className="mt-1 text-sm text-haze lg:text-base">{t.event}</p>
        </div>
        <Connection status={status} />
      </div>
      <div className="mt-4 lg:mt-8 lg:grid lg:grid-cols-[minmax(0,1fr)_23rem] lg:gap-x-12">
        <div id="map" className="scroll-mt-4 self-start lg:sticky lg:top-6">
          <Stage />
          <SeatMap
            seats={state.seats}
            now={now}
            chosen={chosen}
            onPick={pick}
          />
        </div>
        {/* On small screens these belong to the page itself, so that the order can stick to the bottom of it. */}
        <div className="contents space-y-10 lg:block">
          <OrderPanel
            state={state}
            now={now}
            chosen={chosen}
            notices={notices}
            action={action}
            payment={payment}
            justPaidId={justPaidId}
            refresh={refresh}
            onReserved={() => setPicked([])}
          />
          <Tickets tickets={state.tickets} />
          <Simulator
            roomId={state.room.id}
            isCreator={state.room.isCreator}
            result={state.simulation}
            refresh={refresh}
          />
          {share}
          <div>
            <OpenRoom look="quiet" label={t.room.open} fresh />
            <p className="mt-2 text-sm text-haze">
              {t.room.closesIn(
                Math.max(1, Math.round((state.room.expiresAt - now) / HOUR)),
              )}
            </p>
          </div>
        </div>
      </div>
    </>
  );
}

function Connection({ status }: { status: LiveStatus }) {
  const { t } = useText();
  const isLive = status === "live";
  return (
    <p className="flex items-center gap-2 text-sm">
      <span
        aria-hidden
        className={`size-2.5 rounded-full border-2 border-ipe ${isLive ? "bg-ipe motion-safe:animate-pulse" : ""}`}
      />
      {t.room.connection[status]}
    </p>
  );
}

function Stage() {
  const { t } = useText();
  return (
    <div className="mx-auto w-4/5 text-center">
      <div
        aria-hidden
        className="h-4 rounded-[0_0_50%_50%/0_0_100%_100%] border-b-4 border-ipe"
      />
      <p className="mt-1 text-sm text-haze">{t.room.stage}</p>
    </div>
  );
}

function Tickets({ tickets }: { tickets: TicketView[] }) {
  const { t } = useText();
  if (tickets.length === 0) return null;
  return (
    <section aria-labelledby="tickets">
      <h2
        id="tickets"
        className="font-poster text-2xl leading-none font-extrabold"
      >
        {t.tickets.title}
      </h2>
      <ul className="mt-3 flex flex-wrap gap-2">
        {tickets.map(({ seatId, code }) => (
          <li key={code}>
            <Link
              href={`/t/${code}`}
              aria-label={t.tickets.open(seatId)}
              className="block rounded-md bg-ipe px-4 py-2 font-poster text-2xl leading-none font-black text-night hover:bg-[#ffd668]"
            >
              {seatId}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
