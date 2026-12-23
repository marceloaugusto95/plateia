import Stripe from "stripe";
import { EVENT, TEST_CARD } from "@/lib/event";
import type { Lang } from "@/lib/lang";
import type { PaymentGateway } from "@/lib/payments/types";

const TEXT: Record<Lang, { seat: string; howToPay: string }> = {
  en: {
    seat: "Seat",
    howToPay: `This is a demo and no money moves. Use the card ${TEST_CARD}, any future date and any CVC.`,
  },
  pt: {
    seat: "Assento",
    howToPay: `Isto é uma demonstração e nenhum valor é cobrado. Use o cartão ${TEST_CARD}, qualquer data futura e qualquer CVC.`,
  },
};

export function stripeClient(key: string): Stripe {
  if (!/^(sk|rk)_test_/.test(key)) {
    throw new Error(
      "STRIPE_SECRET_KEY must be a test key: this demo never takes real money",
    );
  }
  return new Stripe(key, { maxNetworkRetries: 2, timeout: 10_000 });
}

export function createStripeGateway(client: Stripe): PaymentGateway {
  return {
    mode: "stripe",

    async createCheckout(input) {
      const { orderId, attempt, lang, seats } = input;
      const room = `${input.origin}/s/${input.roomId}`;
      const session = await client.checkout.sessions.create(
        {
          mode: "payment",
          client_reference_id: orderId,
          allowed_payment_method_types: ["card"],
          // Stripe asks for an e-mail. Filling it in keeps visitors from typing theirs.
          customer_email: "buyer@example.com",
          locale: lang === "pt" ? "pt-BR" : "en",
          adaptive_pricing: { enabled: false },
          expires_at: Math.floor(input.expiresAt.getTime() / 1000),
          line_items: seats.map(({ seatId, priceCents }) => ({
            quantity: 1,
            price_data: {
              currency: "brl",
              unit_amount: priceCents,
              product_data: {
                name: `${EVENT.title} · ${TEXT[lang].seat} ${seatId}`,
              },
            },
          })),
          custom_text: { submit: { message: TEXT[lang].howToPay } },
          success_url: `${room}?payment=done`,
          cancel_url: room,
        },
        // Stripe refuses a known key with other contents, and the language is part of them.
        { idempotencyKey: `checkout-${orderId}-${attempt}-${lang}` },
      );
      if (!session.url) throw new Error("Stripe created a page without a URL");
      return { sessionId: session.id, url: session.url };
    },

    async readCheckout(sessionId) {
      const session = await client.checkout.sessions.retrieve(sessionId);
      const paymentId = paymentOf(session);
      if (paymentId) return { status: "paid", paymentId };
      const status = session.status === "expired" ? "expired" : "open";
      return { status, paymentId: null };
    },

    async closeCheckout(sessionId) {
      try {
        await client.checkout.sessions.expire(sessionId);
      } catch (error) {
        // Refused because the page is already paid or expired. The caller reads which one.
        if (!(error instanceof Stripe.errors.StripeInvalidRequestError)) {
          throw error;
        }
      }
    },

    async refund(paymentId) {
      try {
        // Without a key of ours: Stripe repeats its first answer, even an error,
        // for a key it has seen, and a refund that failed has to be tried again.
        await client.refunds.create({ payment_intent: paymentId });
      } catch (error) {
        const alreadyDone =
          error instanceof Stripe.errors.StripeError &&
          error.code === "charge_already_refunded";
        if (!alreadyDone) throw error;
      }
    },
  };
}

/** The payment of a page, or null while Stripe has not confirmed it. */
export function paymentOf(session: Stripe.Checkout.Session): string | null {
  if (session.payment_status !== "paid") return null;
  const payment = session.payment_intent;
  return typeof payment === "string" ? payment : (payment?.id ?? null);
}
