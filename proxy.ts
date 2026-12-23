import { NextResponse, type NextRequest } from "next/server";
import {
  BUYER_COOKIE,
  buyerCookie,
  newBuyerId,
  verifyBuyer,
} from "@/lib/session";

/** Someone who opens the link of a room gets an identity before the page is drawn. */
export function proxy(request: NextRequest): NextResponse {
  const known = verifyBuyer(request.cookies.get(BUYER_COOKIE)?.value);
  const cookie = buyerCookie(known ?? newBuyerId(), request);
  request.cookies.set(cookie.name, cookie.value);
  const response = NextResponse.next({ request });
  response.cookies.set(cookie);
  return response;
}

export const config = { matcher: "/s/:path*" };
