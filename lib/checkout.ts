import type { PoolClient } from "pg";
import { getPool, tx } from "@/lib/db";
import { DomainError } from "@/lib/errors";
import type { Lang } from "@/lib/lang";
import {
  findOrder,
  lockOrder,
  lockSeats,
  releaseSeats,
  setStatus,
  type Order,
} from "@/lib/orders";
import { getGateway } from "@/lib/payments";
import type { CheckoutInput, PaymentGateway } from "@/lib/payments/types";
import { issueTickets } from "@/lib/tickets";

/**
 * The payment page lives for 31 minutes, because the provider accepts no less
 * than 30. The seats stay held a little longer than that, so a seat never
 * changes hands while someone can still pay for it.
 */
export const PAGE_MINUTES = 31;
export const PAYMENT_HOLD_MINUTES = 35;

/** Beyond this, a page created with the original deadline would live for less than 30 minutes. */
const SAME_ATTEMPT_SECONDS = 60;

type OwnOrder = { orderId: string; buyerId: string };
type Payment = { orderId: string; paymentId: string };

/** Opens the payment page, or gives back the one that is already open. */
export async function startPayment(
  input: OwnOrder & { lang: Lang; origin: string },
  gateway: PaymentGateway = getGateway(),
): Promise<{ url: string }> {
  const plan = await tx((client) => planCheckout(client, input));
  if ("url" in plan) return plan;

  const { orderId, lang, origin } = input;
  const page = await gateway.createCheckout({ ...plan, orderId, lang, origin });

  const { rows } = await getPool().query<{ sessionId: string; url: string }>(
    `update orders
        set checkout_session_id = coalesce(checkout_session_id, $3),
            checkout_url = coalesce(checkout_url, $4)
      where id = $1 and checkout_attempt = $2 and status = 'awaiting_payment'
      returning checkout_session_id as "sessionId", checkout_url as url`,
    [orderId, plan.attempt, page.sessionId, page.url],
  );
  const current = rows[0];
  // While the page was being created, another tab came first or the order was
  // cancelled. A page that nobody keeps track of must not stay open.
  if (current?.sessionId !== page.sessionId) {
    await gateway.closeCheckout(page.sessionId);
  }
  if (!current) throw new DomainError("order_closed");
  return { url: current.url };
}

type CheckoutPlan = Pick<
  CheckoutInput,
  "attempt" | "roomId" | "seats" | "expiresAt"
>;

async function planCheckout(
  client: PoolClient,
  { orderId, buyerId }: OwnOrder,
): Promise<{ url: string } | CheckoutPlan> {
  const order = await lockOrder(client, orderId);
  if (order?.buyerId !== buyerId) throw new DomainError("order_not_found");

  const { rows } = await client.query<{ alive: boolean; sameAttempt: boolean }>(
    // The page may already be over while the seats are still held.
    `select status in ('held', 'awaiting_payment')
              and hold_expires_at > now()
              and (checkout_url is null
                or checkout_started_at > now() - make_interval(mins => $2))
              as alive,
            coalesce(checkout_started_at > now() - make_interval(secs => $3), false)
              as "sameAttempt"
       from orders where id = $1`,
    [orderId, PAGE_MINUTES, SAME_ATTEMPT_SECONDS],
  );
  const { alive, sameAttempt } = rows[0]!;
  if (!alive) throw new DomainError("order_closed");
  if (order.checkoutUrl) return { url: order.checkoutUrl };
  if (!sameAttempt) await beginAttempt(client, order);

  return describeCheckout(client, order);
}

async function beginAttempt(client: PoolClient, order: Order) {
  const seats = await lockSeats(client, order.id);
  // In the last instant of the hold, someone else may have got a seat first.
  if (seats.length < order.seatIds.length) {
    throw new DomainError("order_closed");
  }
  await client.query(
    `with started as (
       update orders
          set status = 'awaiting_payment',
              checkout_attempt = checkout_attempt + 1,
              checkout_started_at = now(),
              hold_expires_at = now() + make_interval(mins => $2)
        where id = $1
       returning id, hold_expires_at
     )
     update seats set held_until = started.hold_expires_at
       from started where seats.order_id = started.id`,
    [order.id, PAYMENT_HOLD_MINUTES],
  );
}

async function describeCheckout(
  client: PoolClient,
  order: Order,
): Promise<CheckoutPlan> {
  const { rows } = await client.query<{ attempt: number; expiresAt: Date }>(
    `select checkout_attempt as attempt,
            checkout_started_at + make_interval(mins => $2) as "expiresAt"
       from orders where id = $1`,
    [order.id, PAGE_MINUTES],
  );
  const { rows: prices } = await client.query<{
    seatId: string;
    priceCents: number;
  }>(
    `select seat_id as "seatId", price_cents as "priceCents"
       from order_seats where order_id = $1`,
    [order.id],
  );
  const priceOf = new Map(prices.map((row) => [row.seatId, row.priceCents]));
  return {
    ...rows[0]!,
    roomId: order.roomId,
    seats: order.seatIds.map((seatId) => ({
      seatId,
      priceCents: priceOf.get(seatId)!,
    })),
  };
}

/**
 * Called when the provider says that an order was paid, by webhook or because
 * we asked. The answer depends only on the state of the order, so hearing the
 * same news twice, or five times at once, changes nothing.
 *
 * Null means that the order no longer exists.
 */
export async function settlePayment(
  payment: Payment,
  gateway: PaymentGateway = getGateway(),
): Promise<Order | null> {
  const { orderId, paymentId } = payment;
  const next = await tx((client) => applyPayment(client, payment));
  if (next === "refund_order") await refundOrder(orderId, gateway);
  if (next === "refund_extra") await gateway.refund(paymentId);
  return findOrder(orderId);
}

async function applyPayment(
  client: PoolClient,
  { orderId, paymentId }: Payment,
): Promise<"nothing" | "refund_order" | "refund_extra"> {
  const order = await lockOrder(client, orderId);
  if (!order) return "nothing";
  if (order.paymentId && order.paymentId !== paymentId) return "refund_extra";
  if (order.status === "paid" || order.status === "refunded") return "nothing";
  if (order.status === "refund_pending") return "refund_order";

  await client.query("update orders set payment_id = $2 where id = $1", [
    orderId,
    paymentId,
  ]);
  const seats = await lockSeats(client, orderId);
  const isOpen = order.status === "held" || order.status === "awaiting_payment";
  // A hold that ran out still counts if nobody took the seats in the meantime.
  if (isOpen && seats.length === order.seatIds.length) {
    await client.query(
      "update seats set status = 'sold', held_until = null where order_id = $1",
      [orderId],
    );
    await issueTickets(client, order);
    await setStatus(client, orderId, "paid");
    return "nothing";
  }
  await releaseSeats(client, orderId);
  await setStatus(client, orderId, "refund_pending");
  return "refund_order";
}

/**
 * If this fails halfway, the order stays in "refund_pending" and the next
 * webhook or visit tries again. It is the provider that refuses to return the
 * same payment twice.
 */
async function refundOrder(orderId: string, gateway: PaymentGateway) {
  const order = await findOrder(orderId);
  if (order?.status !== "refund_pending" || !order.paymentId) return;
  await gateway.refund(order.paymentId);
  await getPool().query(
    "update orders set status = 'refunded' where id = $1 and status = 'refund_pending'",
    [orderId],
  );
}

/** Frees the seats once nobody can pay for them anymore. */
export async function expireCheckout({
  orderId,
  sessionId,
}: {
  orderId: string;
  sessionId: string;
}): Promise<void> {
  await tx(async (client) => {
    const order = await lockOrder(client, orderId);
    const isCurrentPage =
      order?.status === "awaiting_payment" &&
      order.checkoutSessionId === sessionId;
    if (isCurrentPage) await closeOrder(client, orderId, "expired");
  });
}

/**
 * Closes the payment page first and frees the seats only after that. If the
 * page turns out to be paid, the order goes on as paid.
 */
export async function cancelOrder(
  { orderId, buyerId }: OwnOrder,
  gateway: PaymentGateway = getGateway(),
): Promise<Order> {
  const order = await findOwnOrder(orderId, buyerId);
  const { checkoutSessionId } = order;

  if (order.status === "awaiting_payment" && checkoutSessionId) {
    await gateway.closeCheckout(checkoutSessionId);
    const page = await gateway.readCheckout(checkoutSessionId);
    if (page.status === "open") {
      throw new Error("The provider did not close the payment page");
    }
    if (page.paymentId) {
      await settlePayment({ orderId, paymentId: page.paymentId }, gateway);
      return findOwnOrder(orderId, buyerId);
    }
  }

  const pageIsTheSame = await tx(async (client) => {
    const current = await lockOrder(client, orderId);
    const isOpen =
      current?.status === "held" || current?.status === "awaiting_payment";
    if (!isOpen) return true;
    if (current.checkoutSessionId !== checkoutSessionId) return false;
    await closeOrder(client, orderId, "cancelled");
    return true;
  });
  // A page was opened in another tab in the meantime. It has to be closed too.
  if (!pageIsTheSame) return cancelOrder({ orderId, buyerId }, gateway);
  return findOwnOrder(orderId, buyerId);
}

/**
 * Asks the provider how the order is doing, in case the webhook is late, and
 * finishes a refund that failed. If the provider is down, the answer is what
 * the database knows.
 */
export async function syncOrder(
  { orderId, buyerId }: OwnOrder,
  gateway: PaymentGateway = getGateway(),
): Promise<Order> {
  const order = await findOwnOrder(orderId, buyerId);
  try {
    if (order.status === "refund_pending") await refundOrder(orderId, gateway);
    if (order.status === "awaiting_payment" && order.checkoutSessionId) {
      const sessionId = order.checkoutSessionId;
      const { status, paymentId } = await gateway.readCheckout(sessionId);
      if (paymentId) await settlePayment({ orderId, paymentId }, gateway);
      if (status === "expired") await expireCheckout({ orderId, sessionId });
    }
  } catch (error) {
    console.error("Could not sync the order with the provider", error);
  }
  return findOwnOrder(orderId, buyerId);
}

async function findOwnOrder(orderId: string, buyerId: string): Promise<Order> {
  const order = await findOrder(orderId);
  if (order?.buyerId !== buyerId) throw new DomainError("order_not_found");
  return order;
}

async function closeOrder(
  client: PoolClient,
  orderId: string,
  status: "expired" | "cancelled",
) {
  await lockSeats(client, orderId);
  await releaseSeats(client, orderId);
  await setStatus(client, orderId, status);
}
