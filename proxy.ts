import { NextResponse, type NextRequest } from "next/server";
import { isLang, LANG_COOKIE, LANG_COOKIE_SECONDS } from "@/lib/lang";
import {
  BUYER_COOKIE,
  buyerCookie,
  newBuyerId,
  verifyBuyer,
} from "@/lib/session";

/** Settles who is visiting, and in which language, before the page is drawn. */
export function proxy(request: NextRequest): NextResponse {
  return keepSharedLanguage(request) ?? identify(request);
}

/** The link carries the language of whoever shared it. It moves to a cookie, so it can be changed later. */
function keepSharedLanguage({ nextUrl }: NextRequest): NextResponse | null {
  const lang = nextUrl.searchParams.get("lang");
  if (!isLang(lang)) return null;
  const address = nextUrl.clone();
  address.searchParams.delete("lang");
  const response = NextResponse.redirect(address);
  response.cookies.set(LANG_COOKIE, lang, {
    sameSite: "lax",
    path: "/",
    maxAge: LANG_COOKIE_SECONDS,
  });
  return response;
}

/** A new browser gets an identity before its first page is drawn. */
function identify(request: NextRequest): NextResponse {
  const known = verifyBuyer(request.cookies.get(BUYER_COOKIE)?.value);
  const cookie = buyerCookie(known ?? newBuyerId(), request);
  request.cookies.set(cookie.name, cookie.value);
  const response = NextResponse.next({ request });
  response.cookies.set(cookie);
  return response;
}

/** Every page that is drawn on request. The home pages are static, and files and the API do not need this. */
export const config = { matcher: "/((?!api/|_next/|pt$|.*\\.).+)" };
