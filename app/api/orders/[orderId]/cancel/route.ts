import { cancelOrder } from "@/lib/checkout";
import { json, orderOf, route } from "@/lib/http";
import { toOrderView } from "@/lib/views";

export const POST = route(
  async (request, { params }: RouteContext<"/api/orders/[orderId]/cancel">) =>
    json(toOrderView(await cancelOrder(await orderOf(request, params)))),
);
