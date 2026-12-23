import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { newBuyerId, signBuyer, verifyBuyer } from "@/lib/session";

describe("buyer cookie", () => {
  beforeEach(() => {
    vi.stubEnv("SESSION_SECRET", "a-secret-that-is-long-enough-for-this");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("gives back the buyer it was signed for", () => {
    const id = newBuyerId();
    expect(verifyBuyer(signBuyer(id))).toBe(id);
  });

  it("rejects a cookie edited to name another buyer", () => {
    const [, signature] = signBuyer("me").split(".");
    expect(verifyBuyer(`someone-else.${signature}`)).toBeNull();
  });

  it("rejects a cookie signed with another secret", () => {
    const token = signBuyer("me");
    vi.stubEnv("SESSION_SECRET", "another-secret-that-is-long-enough-too");
    expect(verifyBuyer(token)).toBeNull();
  });

  it.each([undefined, "", "me", "me.", ".x", "me.not-a-signature", "a.b.c"])(
    "rejects %j",
    (token) => {
      expect(verifyBuyer(token)).toBeNull();
    },
  );

  it("refuses to work with a short secret", () => {
    vi.stubEnv("SESSION_SECRET", "short");
    expect(() => signBuyer("me")).toThrow("SESSION_SECRET");
  });
});
