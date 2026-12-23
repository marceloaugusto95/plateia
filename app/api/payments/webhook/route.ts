import Stripe from "stripe";
import { z } from "zod";
import { expireCheckout, settlePayment } from "@/lib/checkout";
import { paymentOf } from "@/lib/payments/stripe";

const OrderId = z.uuid();

export async function POST(request: Request): Promise<Response> {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return new Response(null, { status: 404 });

  let event: Stripe.Event;
  try {
    event = Stripe.webhooks.constructEvent(
      await request.text(),
      request.headers.get("stripe-signature") ?? "",
      secret,
    );
  } catch {
    return new Response("Invalid signature", { status: 400 });
  }

  try {
    await handle(event);
  } catch (error) {
    // Any answer other than 2xx makes Stripe send the event again later.
    console.error(`Could not handle ${event.type} ${event.id}`, error);
    return new Response("Try again later", { status: 500 });
  }
  return new Response(null, { status: 200 });
}

async function handle(event: Stripe.Event): Promise<void> {
  if (
    event.type !== "checkout.session.completed" &&
    event.type !== "checkout.session.expired"
  ) {
    return;
  }
  const session = event.data.object;
  const order = OrderId.safeParse(session.client_reference_id);
  // Not one of our orders. Sending it again would not change that.
  if (!order.success) return;

  if (event.type === "checkout.session.expired") {
    await expireCheckout({ orderId: order.data, sessionId: session.id });
    return;
  }
  const paymentId = paymentOf(session);
  if (paymentId) await settlePayment({ orderId: order.data, paymentId });
}
