import { simulatedGateway } from "@/lib/payments/simulated";
import { createStripeGateway, stripeClient } from "@/lib/payments/stripe";
import type { PaymentGateway } from "@/lib/payments/types";

let stripe: PaymentGateway | undefined;

/** Stripe when there is a key for it, the simulated page otherwise. */
export function getGateway(): PaymentGateway {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return simulatedGateway;
  stripe ??= createStripeGateway(stripeClient(key));
  return stripe;
}
