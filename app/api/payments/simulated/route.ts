import { z } from "zod";
import { settlePayment } from "@/lib/checkout";
import { DomainError } from "@/lib/errors";
import { json, originOf, readBody, route } from "@/lib/http";
import {
  paySimulatedCheckout,
  simulatedGateway,
} from "@/lib/payments/simulated";

const Body = z.object({ sessionId: z.string() });

/** Plays the part of the provider: takes the payment and then confirms it. */
export const POST = route(async (request) => {
  const { sessionId } = await readBody(request, Body);
  const payment = await paySimulatedCheckout(sessionId);
  const order = payment && (await settlePayment(payment, simulatedGateway));
  if (!order) throw new DomainError("order_closed");
  return json({ url: `${originOf(request)}/s/${order.roomId}?payment=done` });
});
