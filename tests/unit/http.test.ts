import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { route } from "@/lib/http";
import { proxy } from "@/proxy";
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
});
