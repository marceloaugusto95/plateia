import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/** Visitors have no account. A signed random id is all we know about them. */
export const BUYER_COOKIE = "plateia_buyer";

export function newBuyerId(): string {
  return randomBytes(12).toString("base64url");
}

export function signBuyer(id: string): string {
  return `${id}.${signatureOf(id).toString("base64url")}`;
}

export function verifyBuyer(token: string | undefined): string | null {
  const split = token?.lastIndexOf(".") ?? -1;
  if (!token || split < 1) return null;
  const id = token.slice(0, split);
  const received = Buffer.from(token.slice(split + 1), "base64url");
  const expected = signatureOf(id);
  const matches =
    received.length === expected.length && timingSafeEqual(received, expected);
  return matches ? id : null;
}

function signatureOf(id: string): Buffer {
  const secret = process.env.SESSION_SECRET ?? "";
  if (secret.length < 32) {
    throw new Error("SESSION_SECRET must have at least 32 characters");
  }
  return createHmac("sha256", secret).update(`buyer:${id}`).digest();
}
