import type { Lang } from "@/lib/lang";

export type PaymentMode = "stripe" | "simulated";

export type CheckoutInput = {
  orderId: string;
  /** Asking again with the same attempt gives back the same page. */
  attempt: number;
  roomId: string;
  seats: { seatId: string; priceCents: number }[];
  expiresAt: Date;
  lang: Lang;
  /** Address of this site, for the links back. */
  origin: string;
};

export type CheckoutState = {
  status: "open" | "paid" | "expired";
  paymentId: string | null;
};

export interface PaymentGateway {
  readonly mode: PaymentMode;
  createCheckout(
    input: CheckoutInput,
  ): Promise<{ sessionId: string; url: string }>;
  readCheckout(sessionId: string): Promise<CheckoutState>;
  /** Does nothing if the page was already paid or expired. */
  closeCheckout(sessionId: string): Promise<void>;
  /** Returns the whole amount. Does nothing if it was already returned. */
  refund(input: { paymentId: string; key: string }): Promise<void>;
}
