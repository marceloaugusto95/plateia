import { randomBytes } from "node:crypto";
import { getPool, read } from "@/lib/db";
import type { CheckoutState, PaymentGateway } from "@/lib/payments/types";
import { sortSeatIds } from "@/lib/seats";

/** Lets the whole purchase run without a Stripe account. No card is asked for. */
export const simulatedGateway: PaymentGateway = {
  mode: "simulated",

  async createCheckout({ orderId, attempt, expiresAt, origin }) {
    const { rows } = await getPool().query<{ id: string }>(
      `insert into simulated_checkouts (id, order_id, attempt, expires_at)
       values ($1, $2, $3, $4)
       on conflict (order_id, attempt) do update set attempt = excluded.attempt
       returning id`,
      [
        `sim_${randomBytes(15).toString("base64url")}`,
        orderId,
        attempt,
        expiresAt,
      ],
    );
    const sessionId = rows[0]!.id;
    return { sessionId, url: `${origin}/pay/${sessionId}` };
  },

  async readCheckout(sessionId) {
    const [page] = await read<{ status: CheckoutState["status"] }>(
      `select case
                when status in ('paid', 'refunded') then 'paid'
                when status = 'open' and expires_at > now() then 'open'
                else 'expired'
              end as status
         from simulated_checkouts where id = $1`,
      [sessionId],
    );
    const status = page?.status ?? "expired";
    return { status, paymentId: status === "paid" ? sessionId : null };
  },

  async closeCheckout(sessionId) {
    await getPool().query(
      "update simulated_checkouts set status = 'expired' where id = $1 and status = 'open'",
      [sessionId],
    );
  },

  async refund(paymentId) {
    await getPool().query(
      "update simulated_checkouts set status = 'refunded' where id = $1 and status = 'paid'",
      [paymentId],
    );
  },
};

export type SimulatedPage = {
  roomId: string;
  seatIds: string[];
  amountCents: number;
  isOpen: boolean;
};

export async function findSimulatedPage(
  sessionId: string,
): Promise<SimulatedPage | null> {
  const [page] = await read<SimulatedPage>(
    `select orders.room_id as "roomId", orders.amount_cents as "amountCents",
            pages.status = 'open' and pages.expires_at > now() as "isOpen",
            array(select seat_id from order_seats where order_id = orders.id) as "seatIds"
       from simulated_checkouts as pages join orders on orders.id = pages.order_id
      where pages.id = $1`,
    [sessionId],
  );
  return page ? { ...page, seatIds: sortSeatIds(page.seatIds) } : null;
}

/**
 * What happens when someone presses "Pay" on the simulated page. Pressing it again
 * gives the same payment, because the first answer may get lost. Null if it is closed.
 */
export async function paySimulatedCheckout(
  sessionId: string,
): Promise<{ orderId: string; paymentId: string } | null> {
  const { rows } = await getPool().query<{ orderId: string }>(
    `update simulated_checkouts
        set status = case status when 'open' then 'paid' else status end
      where id = $1
        and (status in ('paid', 'refunded') or (status = 'open' and expires_at > now()))
      returning order_id as "orderId"`,
    [sessionId],
  );
  return rows[0] ? { ...rows[0], paymentId: sessionId } : null;
}
