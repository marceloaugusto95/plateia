"use client";

import { useEffect, useState } from "react";
import { send } from "@/lib/screen/api";
import type { OrderView } from "@/lib/views";

const ASK_EVERY_MS = 1_500;
const SLOW_AFTER_MS = 20_000;

/**
 * Asks the server how a payment went, and the server asks the provider. So the
 * answer comes even when the webhook is late. For the order that has just been
 * through the payment page it keeps asking; for any other, once is enough.
 */
export function usePaymentAnswer(
  order: OrderView | null,
  justPaidId: string | null,
  refresh: () => Promise<void>,
): { isConfirming: boolean; isSlow: boolean } {
  const [isSlow, setSlow] = useState(false);
  const orderId = order?.id;
  const isAwaiting = order?.status === "awaiting_payment";
  const hasQuestion = isAwaiting || order?.status === "refund_pending";
  const keepsAsking = isAwaiting && orderId === justPaidId;

  useEffect(() => {
    if (!hasQuestion) return;
    let isOver = false;
    let next: ReturnType<typeof setTimeout> | undefined;
    const slow = setTimeout(() => setSlow(true), SLOW_AFTER_MS);

    const ask = async () => {
      const path = `/api/orders/${orderId}`;
      const answer = await send<OrderView>("GET", path).catch(() => null);
      if (isOver) return;
      if (answer && answer.status !== "awaiting_payment") await refresh();
      else if (keepsAsking) next = setTimeout(ask, ASK_EVERY_MS);
    };
    void ask();
    return () => {
      isOver = true;
      clearTimeout(next);
      clearTimeout(slow);
    };
  }, [orderId, hasQuestion, keepsAsking, refresh]);

  return { isConfirming: keepsAsking, isSlow };
}
