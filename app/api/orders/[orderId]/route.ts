import { syncOrder } from "@/lib/checkout";
import { json, orderOf, route } from "@/lib/http";
import { toOrderView } from "@/lib/views";

/** Asks the payment provider first, so the answer does not depend on the webhook. */
export const GET = route(
  async (request, { params }: RouteContext<"/api/orders/[orderId]">) =>
    json(toOrderView(await syncOrder(await orderOf(request, params)))),
);
