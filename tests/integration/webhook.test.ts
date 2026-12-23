import Stripe from "stripe";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/payments/webhook/route";
import { startPayment } from "@/lib/checkout";
import { reserve } from "@/lib/orders";
import { createRoom } from "@/lib/rooms";
import { listTickets } from "@/lib/tickets";
import { FakeGateway } from "./fake-gateway";
import { endHold, seatsOf, startWithCleanDatabase } from "./helpers";

const SECRET = "whsec_test_secret";
const gateway = vi.hoisted(() => ({ current: null as unknown }));
vi.mock("@/lib/payments", () => ({ getGateway: () => gateway.current }));

function deliver(
  type: string,
  session: Record<string, unknown>,
  secret = SECRET,
) {
  const payload = JSON.stringify({
    id: "evt_1",
    object: "event",
    type,
    data: { object: { object: "checkout.session", ...session } },
  });
  const signature = Stripe.webhooks.generateTestHeaderString({
    payload,
    secret,
  });
  return POST(
    new Request("https://plateia.test/api/payments/webhook", {
      method: "POST",
      headers: { "stripe-signature": signature },
      body: payload,
    }),
  );
}

describe("payment webhook", () => {
  startWithCleanDatabase();
  let provider: FakeGateway;
  let roomId: string;

  beforeEach(async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_123");
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", SECRET);
    provider = new FakeGateway();
    gateway.current = provider;
    roomId = (await createRoom("ana")).id;
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  async function waitingOrder() {
    const order = await reserve({ roomId, buyerId: "ana", seatIds: ["A1"] });
    await startPayment({
      orderId: order.id,
      buyerId: "ana",
      lang: "en",
      origin: "https://plateia.test",
    });
    return order;
  }

  const paid = (orderId: string) => ({
    id: `session-${orderId}-1`,
    client_reference_id: orderId,
    payment_status: "paid",
    payment_intent: "pi_1",
  });

  it("issues the tickets when the page was paid", async () => {
    const order = await waitingOrder();
    const response = await deliver(
      "checkout.session.completed",
      paid(order.id),
    );

    expect(response.status).toBe(200);
    expect(await listTickets(order.id)).toHaveLength(1);
  });

  it("frees the seats when the page expired", async () => {
    const order = await waitingOrder();
    const response = await deliver("checkout.session.expired", {
      id: `session-${order.id}-1`,
      client_reference_id: order.id,
      payment_status: "unpaid",
    });

    expect(response.status).toBe(200);
    expect(await seatsOf(roomId)).toEqual([]);
  });

  it("refuses a message that was not signed with our secret", async () => {
    const order = await waitingOrder();
    const response = await deliver(
      "checkout.session.completed",
      paid(order.id),
      "whsec_someone_else",
    );

    expect(response.status).toBe(400);
    expect(await listTickets(order.id)).toEqual([]);
  });

  it("does not issue tickets while the payment is not confirmed", async () => {
    const order = await waitingOrder();
    const response = await deliver("checkout.session.completed", {
      ...paid(order.id),
      payment_status: "unpaid",
    });

    expect(response.status).toBe(200);
    expect(await listTickets(order.id)).toEqual([]);
  });

  it.each([
    ["an order that was deleted", "00000000-0000-4000-8000-000000000000"],
    ["an order of another system", "not-ours"],
    ["no order at all", null],
  ])("accepts and ignores a payment for %s", async (_, reference) => {
    const response = await deliver("checkout.session.completed", {
      ...paid("x"),
      client_reference_id: reference,
    });
    expect(response.status).toBe(200);
  });

  it("asks the provider to send it again when a refund fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const order = await waitingOrder();
    await endHold(order.id);
    await reserve({ roomId, buyerId: "bia", seatIds: ["A1"] });
    provider.failures.refund = 1;

    const first = await deliver("checkout.session.completed", paid(order.id));
    const second = await deliver("checkout.session.completed", paid(order.id));

    expect([first.status, second.status]).toEqual([500, 200]);
    expect(provider.moneyReturned).toEqual(["pi_1"]);
    log.mockRestore();
  });

  it("does not exist while Stripe is not configured", async () => {
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "");
    const response = await deliver("checkout.session.completed", paid("x"));
    expect(response.status).toBe(404);
  });
});
