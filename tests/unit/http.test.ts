import { unstable_doesMiddlewareMatch as doesProxyMatch } from "next/experimental/testing/server.js";
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { route } from "@/lib/http";
import { LANG_COOKIE } from "@/lib/lang";
import { config, proxy } from "@/proxy";
import { BUYER_COOKIE, signBuyer, verifyBuyer } from "@/lib/session";

describe("route", () => {
  it("does not reveal what went wrong inside", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const handler = route(async () => {
      throw new Error("password of the database is hunter2");
    });

    const response = await handler(
      new NextRequest("https://plateia.test/api"),
      {},
    );

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "unavailable" });
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });
});

describe("proxy", () => {
  vi.stubEnv("SESSION_SECRET", "a-secret-that-is-long-enough-for-this");

  const visit = (cookie?: string) =>
    proxy(
      new NextRequest("https://plateia.test/s/room", {
        headers: cookie ? { cookie: `${BUYER_COOKIE}=${cookie}` } : {},
      }),
    );
  const buyerAfter = (cookie?: string) =>
    verifyBuyer(visit(cookie).cookies.get(BUYER_COOKIE)?.value);

  it.each([
    ["/s/room", true],
    ["/pay/sim_1", true],
    ["/t/ABCD-EFGH-JKMN", true],
    ["/no/such/page", true],
    ["/ptarmigan", true],
    ["/", false],
    ["/pt", false],
    ["/api/rooms", false],
    ["/_next/static/chunk", false],
    ["/icon.svg", false],
    ["/robots.txt", false],
  ])("runs before %s: %s", (url, isExpected) => {
    expect(doesProxyMatch({ config, nextConfig: {}, url })).toBe(isExpected);
  });

  it("gives a new browser an identity that the page can already use", () => {
    const response = visit();
    const token = response.cookies.get(BUYER_COOKIE)!.value;
    expect(verifyBuyer(token)).toBeTruthy();
    expect(response.headers.get("x-middleware-request-cookie")).toContain(
      token,
    );
  });

  it("keeps the identity of a known browser and extends it", () => {
    expect(buyerAfter(signBuyer("ana"))).toBe("ana");
  });

  it("replaces a cookie that was tampered with", () => {
    const [, signature] = signBuyer("bia").split(".");
    expect(buyerAfter(`ana.${signature}`)).not.toBe("ana");
  });

  it("keeps the language of a shared link and cleans the address", () => {
    const open = (address: string) =>
      proxy(new NextRequest(`https://plateia.test${address}`));

    const response = open("/s/room?lang=pt&payment=done");
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "https://plateia.test/s/room?payment=done",
    );
    expect(response.cookies.get(LANG_COOKIE)?.value).toBe("pt");

    const unknown = open("/s/room?lang=xx");
    expect(unknown.headers.get("location")).toBeNull();
    expect(unknown.cookies.get(LANG_COOKIE)).toBeUndefined();
  });
});
