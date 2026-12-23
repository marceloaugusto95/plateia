"use client";

import { useRef } from "react";
import { Button } from "@/components/button";
import { CopyButton } from "@/components/copy-button";
import { usePaymentAnswer } from "@/components/room/use-payment-answer";
import { Status } from "@/components/status";
import { useText } from "@/components/text";
import { leaveFor, type Action } from "@/components/use-action";
import { TEST_CARD } from "@/lib/event";
import { money, seatList } from "@/lib/i18n";
import type { PaymentMode } from "@/lib/payments/types";
import { send } from "@/lib/screen/api";
import { countdown, openOrder, outcomeOf } from "@/lib/screen/room";
import { seatInfo } from "@/lib/seats";
import type { RoomState } from "@/lib/views";

type Props = {
  state: RoomState;
  now: number;
  chosen: string[];
  /** What to say about the choice, such as a seat that was lost. */
  notices: string[];
  action: Action;
  payment: PaymentMode;
  justPaidId: string | null;
  refresh: () => Promise<void>;
  onReserved: () => void;
};

export function OrderPanel(props: Props) {
  const { state, now, chosen, notices, payment, justPaidId, refresh } = props;
  const { running, run } = props.action;
  const { lang, t } = useText();
  const title = useRef<HTMLHeadingElement>(null);
  const order = openOrder(state, now);
  const outcome = outcomeOf(state, now);
  const { isConfirming, isSlow } = usePaymentAnswer(
    state.order,
    now,
    justPaidId,
    refresh,
  );

  /** The buttons change after each step, so the focus moves to a place that stays. */
  async function step(name: string, work: () => Promise<unknown>) {
    const worked = await run(name, work);
    await refresh();
    if (worked) title.current?.focus();
    return worked;
  }

  async function reserve() {
    const path = `/api/rooms/${state.room.id}/orders`;
    const worked = await step("reserve", () =>
      send("POST", path, { seatIds: chosen }),
    );
    if (worked) props.onReserved();
  }

  const pay = () =>
    step("pay", async () => {
      const path = `/api/orders/${order?.id}/pay`;
      const { url } = await send<{ url: string }>("POST", path, { lang });
      await leaveFor(url);
    });

  const giveUp = () =>
    step("give-up", () => send("POST", `/api/orders/${order?.id}/cancel`));

  return (
    <section
      aria-labelledby="order"
      className="sticky bottom-0 z-10 -mx-3 border-t border-line bg-night px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:-mx-6 sm:px-6 lg:static lg:mx-0 lg:rounded-lg lg:border lg:bg-curtain lg:p-5"
    >
      <h2
        id="order"
        ref={title}
        tabIndex={-1}
        className="font-poster text-2xl leading-none font-extrabold outline-none max-lg:sr-only"
      >
        {t.order.title}
      </h2>
      <div className="lg:mt-3">
        {order ? renderOpenOrder(order) : renderChoice()}
      </div>
      <Status>
        {notices.map((notice) => (
          <p key={notice}>{notice}</p>
        ))}
      </Status>
    </section>
  );

  function renderChoice() {
    if (state.room.salesEndAt <= now) return <p>{t.errors.sales_closed}</p>;
    const total = chosen.reduce((sum, id) => sum + seatInfo(id).priceCents, 0);
    return (
      <div className="flex items-center justify-between gap-4 lg:flex-col lg:items-stretch">
        <p role="status">
          {chosen.length > 0 ? (
            <Summary seatIds={chosen} cents={total} />
          ) : (
            (outcome && t.order[outcome]) || t.order.empty
          )}
        </p>
        <Button
          disabled={chosen.length === 0}
          isBusy={running === "reserve"}
          onClick={reserve}
        >
          {running === "reserve" ? t.order.reserving : t.order.reserve}
        </Button>
      </div>
    );
  }

  function renderOpenOrder({
    status,
    seatIds,
    amountCents,
    expiresAt,
  }: NonNullable<typeof order>) {
    const isHeld = status === "held";
    return (
      <>
        <p>
          <Summary seatIds={seatIds} cents={amountCents} />
        </p>
        {isConfirming && (
          <p role="status" className="mt-2">
            {isSlow ? t.order.confirmingSlowly : t.order.confirming}
          </p>
        )}
        {(!isConfirming || isSlow) && (
          <>
            <p className="mt-1 flex items-baseline gap-2 text-haze">
              {isHeld ? t.order.heldFor : t.order.payWithin}
              <strong
                role="timer"
                className="font-poster text-3xl leading-none text-ipe tabular-nums"
              >
                {countdown(expiresAt - now)}
              </strong>
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button className="grow" isBusy={running === "pay"} onClick={pay}>
                {running === "pay"
                  ? t.order.paying
                  : isHeld
                    ? t.order.pay(money(lang, amountCents))
                    : t.order.payAgain}
              </Button>
              <Button
                look="quiet"
                isBusy={running === "give-up"}
                onClick={giveUp}
              >
                {running === "give-up" ? t.order.givingUp : t.order.giveUp}
              </Button>
            </div>
            <PaymentNote payment={payment} />
          </>
        )}
      </>
    );
  }
}

function Summary({ seatIds, cents }: { seatIds: string[]; cents: number }) {
  const { lang } = useText();
  return (
    <>
      <span className="text-lg font-bold">{seatList(lang, seatIds)}</span>{" "}
      <span className="whitespace-nowrap text-haze">{money(lang, cents)}</span>
    </>
  );
}

function PaymentNote({ payment }: { payment: PaymentMode }) {
  const { t } = useText();
  if (payment === "simulated") {
    return <p className="mt-3 text-sm text-haze">{t.order.simulated}</p>;
  }
  return (
    <div className="mt-3 text-sm text-haze">
      <p>{t.order.stripe}</p>
      <p className="mt-1 flex flex-wrap items-center gap-x-3">
        <span className="text-base font-bold text-mist tabular-nums">
          {TEST_CARD}
        </span>
        <CopyButton text={TEST_CARD.replaceAll(" ", "")} label={t.copy.card} />
      </p>
    </div>
  );
}
