import { beforeEach, describe, expect, it } from "vitest";
import { POST as cancelOrder } from "@/app/api/orders/[orderId]/cancel/route";
import { POST as payOrder } from "@/app/api/orders/[orderId]/pay/route";
import { GET as readOrder } from "@/app/api/orders/[orderId]/route";
import { POST as paySimulated } from "@/app/api/payments/simulated/route";
import { POST as createOrder } from "@/app/api/rooms/[roomId]/orders/route";
import { GET as readState } from "@/app/api/rooms/[roomId]/state/route";
import { POST as enterRoom } from "@/app/api/rooms/route";
import type { RoomState, SeatView } from "@/lib/views";
import { sql, startWithCleanDatabase } from "./helpers";
import { SITE, Visitor } from "./visitor";

const busy = (state: RoomState) =>
  state.seats.filter((seat: SeatView) => seat.status !== "free");

describe("HTTP routes", () => {
  startWithCleanDatabase();
  let ana: Visitor;
  let bia: Visitor;
  let roomId: string;

  beforeEach(async () => {
    ana = new Visitor();
    bia = new Visitor();
    roomId = (await ana.send(enterRoom, "POST")).body.roomId;
    await bia.send(enterRoom, "POST");
  });

  const state = async (visitor: Visitor): Promise<RoomState> =>
    (await visitor.send(readState, "GET", { params: { roomId } })).body;

  const order = (visitor: Visitor, ...seatIds: string[]) =>
    visitor.send(createOrder, "POST", {
      params: { roomId },
      body: { seatIds },
    });

  describe("entering", () => {
    it("gives each browser a cookie that scripts cannot read", async () => {
      const response = await new Visitor().send(enterRoom, "POST");
      const cookie = response.headers.get("set-cookie")!.toLowerCase();
      for (const part of [
        "httponly",
        "secure",
        "samesite=lax",
        "path=/",
        "max-age=86400",
      ]) {
        expect(cookie).toContain(part);
      }
    });

    it("goes back to the same room unless a fresh one is asked for", async () => {
      const again = await ana.send(enterRoom, "POST", { body: {} });
      const fresh = await ana.send(enterRoom, "POST", {
        body: { fresh: true },
      });
      expect(again.body.roomId).toBe(roomId);
      expect(fresh.body.roomId).not.toBe(roomId);
    });
  });

  describe("state of the room", () => {
    it("has every seat and says who opened the room", async () => {
      const mine = await state(ana);
      expect(mine.seats).toHaveLength(96);
      expect(mine.room).toMatchObject({ id: roomId, isCreator: true });
      expect(mine).toMatchObject({ order: null, tickets: [] });
      expect(Math.abs(mine.now - Date.now())).toBeLessThan(5_000);
      expect((await state(bia)).room.isCreator).toBe(false);
    });

    it("can be seen without a cookie", async () => {
      await order(ana, "A1");
      const seen = await state(new Visitor());
      expect(seen.order).toBeNull();
      expect(busy(seen)).toMatchObject([{ id: "A1", mine: false }]);
    });

    it("is gone once the room expires", async () => {
      await sql(
        "update rooms set sales_end_at = now() - interval '1 hour', expires_at = now() where id = $1",
        [roomId],
      );
      const response = await ana.send(readState, "GET", { params: { roomId } });
      expect(response.status).toBe(404);
      expect(response.body.error).toBe("room_not_found");
    });

    it("is never stored by a cache", async () => {
      const response = await ana.send(readState, "GET", { params: { roomId } });
      expect(response.headers.get("cache-control")).toBe("no-store");
    });
  });

  describe("ordering", () => {
    it("holds the seats and shows them as mine only to their buyer", async () => {
      const response = await order(ana, "A2", "A1");
      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        status: "held",
        seatIds: ["A1", "A2"],
        amountCents: 36_000,
      });

      const mine = await state(ana);
      const theirs = await state(bia);
      expect(mine.order).toEqual(response.body);
      expect(theirs.order).toBeNull();
      expect(busy(mine)).toEqual([
        {
          id: "A1",
          status: "held",
          mine: true,
          heldUntil: response.body.expiresAt,
        },
        {
          id: "A2",
          status: "held",
          mine: true,
          heldUntil: response.body.expiresAt,
        },
      ]);
      expect(busy(theirs).map((seat) => seat.mine)).toEqual([false, false]);
    });

    it("never shows the id of a buyer", async () => {
      await order(ana, "A1");
      const [{ buyer_id }] = (await sql("select buyer_id from orders")) as [
        { buyer_id: string },
      ];
      expect(JSON.stringify(await state(ana))).not.toContain(buyer_id);
      expect(JSON.stringify(await state(bia))).not.toContain(buyer_id);
    });

    it("treats a double click as one order", async () => {
      const [first, second] = await Promise.all([
        order(ana, "A1", "A2"),
        order(ana, "A1", "A2"),
      ]);
      expect([first.status, second.status]).toEqual([200, 200]);
      expect(second.body).toEqual(first.body);
    });

    it("says which seats somebody else took", async () => {
      await order(ana, "A1");
      const response = await order(bia, "A1", "A2");
      expect(response.status).toBe(409);
      expect(response.body).toEqual({
        error: "seats_taken",
        details: { seatIds: ["A1"] },
      });
    });

    it.each([
      ["no body", undefined],
      ["something that is not JSON", "{"],
      ["the wrong type", { seatIds: "A1" }],
      ["too many seats", { seatIds: ["A1", "A2", "A3", "A4", "A5"] }],
      ["an unknown seat", { seatIds: ["Z1"] }],
    ])("rejects %s", async (_, body) => {
      const response = await ana.send(createOrder, "POST", {
        params: { roomId },
        body,
      });
      expect(response.status).toBe(400);
      expect(response.body.error).toBe("invalid_request");
    });

    it("asks for a cookie, because it says whose seats they are", async () => {
      const response = await order(new Visitor(), "A1");
      expect(response.status).toBe(400);
      expect(response.body.error).toBe("cookie_required");
    });
  });

  describe("paying on the simulated page", () => {
    it("goes from the order to the tickets", async () => {
      const { body: held } = await order(ana, "A1", "A2");
      const params = { orderId: held.id };

      const pay = await ana.send(payOrder, "POST", {
        params,
        body: { lang: "pt" },
      });
      expect(pay.body.url).toMatch(/^https:\/\/plateia\.test\/pay\/sim_/);
      expect((await ana.send(readOrder, "GET", { params })).body.status).toBe(
        "awaiting_payment",
      );

      const sessionId = pay.body.url.split("/pay/")[1];
      const paid = await ana.send(paySimulated, "POST", {
        body: { sessionId },
      });
      expect(paid.body.url).toBe(`${SITE}/s/${roomId}?payment=done`);
      // The first answer may get lost on the way, and the buyer presses it again.
      const again = await ana.send(paySimulated, "POST", {
        body: { sessionId },
      });
      expect(again).toEqual(paid);

      const after = await state(ana);
      expect(after.order).toMatchObject({ id: held.id, status: "paid" });
      expect(after.tickets.map((ticket) => ticket.seatId)).toEqual([
        "A1",
        "A2",
      ]);
      expect((await state(bia)).tickets).toEqual([]);
    });

    it("does not accept a page that is closed or unknown", async () => {
      const response = await ana.send(paySimulated, "POST", {
        body: { sessionId: "sim_unknown" },
      });
      expect(response.status).toBe(409);
      expect(response.body.error).toBe("order_closed");
    });
  });

  it("frees the seats when the buyer gives up", async () => {
    const { body: held } = await order(ana, "A1");
    const response = await ana.send(cancelOrder, "POST", {
      params: { orderId: held.id },
    });
    expect(response.body.status).toBe("cancelled");
    expect(busy(await state(bia))).toEqual([]);
  });

  describe("protection", () => {
    it("hides an order from everyone but its buyer", async () => {
      const { body: held } = await order(ana, "A1");
      const params = { orderId: held.id };
      const attempts = [
        await bia.send(readOrder, "GET", { params }),
        await bia.send(cancelOrder, "POST", { params }),
        await bia.send(payOrder, "POST", { params, body: { lang: "en" } }),
        await ana.send(readOrder, "GET", { params: { orderId: "1" } }),
      ];
      for (const { status, body } of attempts) {
        expect(status).toBe(404);
        expect(body.error).toBe("order_not_found");
      }
      expect((await state(ana)).order?.status).toBe("held");
    });

    it.each(["https://evil.test", "https://plateia.test.evil.test", null])(
      "refuses changes sent from %s",
      async (origin) => {
        const response = await ana.send(createOrder, "POST", {
          params: { roomId },
          body: { seatIds: ["A1"] },
          origin,
        });
        expect(response.status).toBe(403);
        expect(response.body.error).toBe("wrong_origin");
        expect(busy(await state(ana))).toEqual([]);
      },
    );
  });
});
