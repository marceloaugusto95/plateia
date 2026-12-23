import { z } from "zod";
import { startPayment } from "@/lib/checkout";
import { json, orderOf, originOf, readBody, route } from "@/lib/http";
import { LANGS } from "@/lib/lang";

const Body = z.object({ lang: z.enum(LANGS) });

export const POST = route(
  async (request, { params }: RouteContext<"/api/orders/[orderId]/pay">) => {
    const { lang } = await readBody(request, Body);
    const order = await orderOf(request, params);
    return json(
      await startPayment({ ...order, lang, origin: originOf(request) }),
    );
  },
);
