"use client";

import { useEffect, useState } from "react";
import { send } from "@/lib/screen/api";
import { paymentQuestion } from "@/lib/screen/room";
import type { OrderView } from "@/lib/views";

const ASK_EVERY_MS = 1_500;
const SLOW_AFTER_MS = 20_000;

/**
 * Asks the server how a payment went, and the server asks the provider. So the
 * answer comes even when the webhook is late.
 */
export function usePaymentAnswer(
  order: OrderView | null,
  now: number,
  justPaidId: string | null,
  refresh: () => Promise<void>,
): { isConfirming: boolean; isSlow: boolean } {
  const [isSlow, setSlow] = useState(false);
  const orderId = order?.id;
  const question = paymentQuestion(order, now, justPaidId);

  useEffect(() => {
    if (!question) return;
    let isOver = false;
    let next: ReturnType<typeof setTimeout> | undefined;
    const slow = setTimeout(() => setSlow(true), SLOW_AFTER_MS);

    const ask = async () => {
      const path = `/api/orders/${orderId}`;
      const answer = await send<OrderView>("GET", path).catch(() => null);
      if (isOver) return;
      if (answer && answer.status !== "awaiting_payment") await refresh();
      else if (question === "often") next = setTimeout(ask, ASK_EVERY_MS);
    };
    void ask();
    return () => {
      isOver = true;
      clearTimeout(next);
      clearTimeout(slow);
    };
  }, [orderId, question, refresh]);

  const isAwaiting = order?.status === "awaiting_payment";
  return { isConfirming: isAwaiting && orderId === justPaidId, isSlow };
}
