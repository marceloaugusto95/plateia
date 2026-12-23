import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { DomainError, type ErrorCode } from "@/lib/errors";
import { BUYER_COOKIE, verifyBuyer } from "@/lib/session";

const STATUS: Record<ErrorCode, number> = {
  invalid_request: 400,
  cookie_required: 400,
  wrong_origin: 403,
  not_creator: 403,
  room_not_found: 404,
  order_not_found: 404,
  sales_closed: 409,
  open_order: 409,
  seats_taken: 409,
  order_closed: 409,
  simulation_running: 409,
  simulation_cooldown: 409,
  rooms_full: 503,
};

type Handler<Context> = (
  request: NextRequest,
  context: Context,
) => Promise<Response>;

/** Turns the rules of the box office into HTTP answers. */
export function route<Context>(handler: Handler<Context>): Handler<Context> {
  return async (request, context) => {
    try {
      if (request.method !== "GET") originOf(request);
      return await handler(request, context);
    } catch (error) {
      if (error instanceof DomainError) {
        const { code, details } = error;
        return json({ error: code, details }, STATUS[code]);
      }
      console.error(
        `${request.method} ${request.nextUrl.pathname} failed`,
        error,
      );
      return json({ error: "unavailable" }, 503);
    }
  };
}

export function json(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: { "cache-control": "no-store" },
  });
}

/**
 * The address of this site, as the browser sees it. Browsers always say where a
 * change comes from, so one that comes from another site stops here.
 */
export function originOf(request: NextRequest): string {
  const { headers } = request;
  const origin = headers.get("origin") ?? "";
  const host = headers.get("x-forwarded-host") ?? headers.get("host");
  if (!URL.canParse(origin) || new URL(origin).host !== host) {
    throw new DomainError("wrong_origin");
  }
  return origin;
}

export async function readBody<T>(
  request: NextRequest,
  schema: z.ZodType<T>,
): Promise<T> {
  const body: unknown = await request.json().catch(() => undefined);
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new DomainError("invalid_request");
  return parsed.data;
}

export function buyerOf(request: NextRequest): string | null {
  return verifyBuyer(request.cookies.get(BUYER_COOKIE)?.value);
}

/** The order in the address, on behalf of the browser that is asking. */
export async function orderOf(
  request: NextRequest,
  params: Promise<{ orderId: string }>,
): Promise<{ orderId: string; buyerId: string }> {
  const orderId = z.uuid().safeParse((await params).orderId);
  const buyerId = buyerOf(request);
  if (!orderId.success || !buyerId) throw new DomainError("order_not_found");
  return { orderId: orderId.data, buyerId };
}
