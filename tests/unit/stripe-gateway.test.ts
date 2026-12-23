import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import Stripe from "stripe";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createStripeGateway, stripeClient } from "@/lib/payments/stripe";
import type { CheckoutInput, PaymentGateway } from "@/lib/payments/types";

type Call = {
  request: string;
  key: string | undefined;
  params: Record<string, string>;
};

/** A local server in place of Stripe, so the tests see what really goes over the wire. */
let server: Server;
let calls: Call[];
let answers: { status: number; body: unknown }[];
let gateway: PaymentGateway;

beforeEach(async () => {
  calls = [];
  answers = [];
  server = createServer(async (request, response) => {
    let body = "";
    for await (const chunk of request) body += chunk;
    calls.push({
      request: `${request.method} ${request.url}`,
      key: request.headers["idempotency-key"] as string | undefined,
      params: Object.fromEntries(new URLSearchParams(body)),
    });
    const answer = answers.shift() ?? { status: 200, body: {} };
    response.writeHead(answer.status, { "content-type": "application/json" });
    response.end(JSON.stringify(answer.body));
  });
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  const { port } = server.address() as AddressInfo;
  gateway = createStripeGateway(
    new Stripe("sk_test_123", {
      host: "127.0.0.1",
      port,
      protocol: "http",
      maxNetworkRetries: 0,
      telemetry: false,
    }),
  );
});

afterEach(() => {
  server.closeAllConnections();
  server.close();
});

const input: CheckoutInput = {
  orderId: "order-1",
  attempt: 2,
  roomId: "room-1",
  seats: [
    { seatId: "B3", priceCents: 18_000 },
    { seatId: "D4", priceCents: 12_000 },
  ],
  expiresAt: new Date("2026-12-23T12:31:00.900Z"),
  lang: "pt",
  origin: "https://plateia.test",
};

const failure = (code: string, status = 400) => ({
  status,
  body: {
    error: { type: "invalid_request_error", code, message: "refused by test" },
  },
});

describe("Stripe gateway", () => {
  it("creates a card page in reais that closes at the deadline", async () => {
    answers.push({
      status: 200,
      body: { id: "cs_1", url: "https://checkout.stripe.com/cs_1" },
    });

    expect(await gateway.createCheckout(input)).toEqual({
      sessionId: "cs_1",
      url: "https://checkout.stripe.com/cs_1",
    });

    const [call] = calls;
    expect(call!.request).toBe("POST /v1/checkout/sessions");
    expect(call!.key).toBe("checkout-order-1-2-pt");
    expect(call!.params).toMatchObject({
      mode: "payment",
      client_reference_id: "order-1",
      customer_email: "buyer@example.com",
      expires_at: String(Date.parse("2026-12-23T12:31:00Z") / 1000),
      locale: "pt-BR",
      "allowed_payment_method_types[0]": "card",
      "adaptive_pricing[enabled]": "false",
      "line_items[0][price_data][currency]": "brl",
      "line_items[0][price_data][unit_amount]": "18000",
      "line_items[0][quantity]": "1",
      "line_items[1][price_data][unit_amount]": "12000",
      success_url: "https://plateia.test/s/room-1?payment=done",
      cancel_url: "https://plateia.test/s/room-1",
    });
    expect(
      call!.params["line_items[0][price_data][product_data][name]"],
    ).toContain("B3");
  });

  it.each([
    [{ status: "open", payment_status: "unpaid" }, "open", null],
    [{ status: "expired", payment_status: "unpaid" }, "expired", null],
    [
      { status: "complete", payment_status: "paid", payment_intent: "pi_1" },
      "paid",
      "pi_1",
    ],
  ])("reads %j as %s", async (session, status, paymentId) => {
    answers.push({ status: 200, body: { id: "cs_1", ...session } });
    expect(await gateway.readCheckout("cs_1")).toEqual({ status, paymentId });
    expect(calls[0]!.request).toBe("GET /v1/checkout/sessions/cs_1");
  });

  it("closes a page and accepts that it may already be over", async () => {
    answers.push({ status: 200, body: { id: "cs_1", status: "expired" } });
    await gateway.closeCheckout("cs_1");
    expect(calls[0]!.request).toBe("POST /v1/checkout/sessions/cs_1/expire");

    answers.push(failure("checkout_session_not_open"));
    await expect(gateway.closeCheckout("cs_1")).resolves.toBeUndefined();
  });

  it("does not hide other failures when closing a page", async () => {
    answers.push({ status: 500, body: { error: { type: "api_error" } } });
    await expect(gateway.closeCheckout("cs_1")).rejects.toThrow();
  });

  it("refunds a payment in full and accepts that it was already refunded", async () => {
    answers.push({ status: 200, body: { id: "re_1", status: "succeeded" } });
    await gateway.refund("pi_1");
    expect(calls[0]).toMatchObject({
      request: "POST /v1/refunds",
      params: { payment_intent: "pi_1" },
    });

    answers.push(failure("charge_already_refunded"));
    await expect(gateway.refund("pi_1")).resolves.toBeUndefined();
  });

  it("tries a refund that failed again as a new request", async () => {
    answers.push(failure("balance_insufficient"));
    await expect(gateway.refund("pi_1")).rejects.toThrow("refused by test");
    answers.push({ status: 200, body: { id: "re_1", status: "succeeded" } });
    await gateway.refund("pi_1");

    // For a key it has seen, Stripe would repeat the failure.
    const [first, second] = calls.map((call) => call.key);
    expect(first).toBeTruthy();
    expect(second).not.toBe(first);
  });
});

describe("Stripe key", () => {
  it("only accepts test keys, because this demo never takes real money", () => {
    expect(stripeClient("sk_test_123")).toBeInstanceOf(Stripe);
    expect(stripeClient("rk_test_123")).toBeInstanceOf(Stripe);
    expect(() => stripeClient("sk_live_123")).toThrow("test key");
  });
});
