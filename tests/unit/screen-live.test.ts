import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LiveConnection, type LiveStatus } from "@/lib/screen/live";
import type { RoomState, SeatView } from "@/lib/views";

/** Stands in for the browser's EventSource, which Node does not have. */
class FakeSource extends EventTarget {
  readonly CLOSED = 2;
  readyState = 0;

  say(event: string, data: unknown = null) {
    this.dispatchEvent(new MessageEvent(event, { data: JSON.stringify(data) }));
  }
  /** The connection dropped, and the browser is already trying again. */
  drop() {
    this.readyState = 0;
    this.dispatchEvent(new Event("error"));
  }
  /** The server answered something that is not a stream, such as 204 or 404. */
  refuse() {
    this.readyState = 2;
    this.dispatchEvent(new Event("error"));
  }
  close() {
    this.readyState = 2;
  }
}

const STATE = { now: 1 } as RoomState;
const SEATS: SeatView[] = [
  { id: "A1", status: "sold", mine: false, heldUntil: null },
];

describe("live connection", () => {
  let sources: FakeSource[];
  let statuses: LiveStatus[];
  let states: RoomState[];
  let seats: SeatView[][];
  let readState: ReturnType<typeof vi.fn<() => Promise<RoomState | null>>>;
  let live: LiveConnection;

  const seconds = (count: number) => vi.advanceTimersByTimeAsync(count * 1000);
  const latest = () => sources.at(-1)!;

  beforeEach(() => {
    vi.useFakeTimers();
    sources = [];
    statuses = [];
    states = [];
    seats = [];
    readState = vi.fn(async () => STATE);
    live = new LiveConnection(
      {
        openSource: () => {
          sources.push(new FakeSource());
          return latest() as unknown as EventSource;
        },
        readState,
      },
      {
        onStatus: (status) => statuses.push(status),
        onState: (state) => states.push(state),
        onSeats: (changed) => seats.push(changed),
      },
    );
  });

  afterEach(() => {
    live.stop();
    vi.useRealTimers();
  });

  it("is live once the whole room arrived, and passes the changes on", () => {
    live.start();
    expect(statuses).toEqual(["connecting"]);
    latest().say("state", STATE);
    latest().say("seats", SEATS);
    expect(statuses).toEqual(["connecting", "live"]);
    expect(states).toEqual([STATE]);
    expect(seats).toEqual([SEATS]);
  });

  it("lets the browser reconnect by itself when the connection drops", async () => {
    live.start();
    latest().say("state", STATE);
    latest().drop();
    expect(statuses.at(-1)).toBe("connecting");
    latest().say("state", STATE);
    expect(statuses.at(-1)).toBe("live");
    expect(sources).toHaveLength(1);
    expect(readState).not.toHaveBeenCalled();
  });

  it("connects again after 45 seconds of silence, but a pulse is not silence", async () => {
    live.start();
    latest().say("state", STATE);
    await seconds(40);
    latest().say("pulse");
    await seconds(40);
    expect(sources).toHaveLength(1);
    await seconds(6);
    expect(sources).toHaveLength(2);
    expect(sources[0]!.readyState).toBe(2);
  });

  it("asks every 5 seconds when the server stops the live updates", async () => {
    live.start();
    latest().say("state", STATE);
    latest().say("economy");
    await seconds(0);
    expect(latest().readyState).toBe(2);
    expect(statuses.at(-1)).toBe("polling");
    expect(readState).toHaveBeenCalledTimes(1);
    await seconds(10);
    expect(readState).toHaveBeenCalledTimes(3);
    expect(states).toHaveLength(4);
    expect(sources).toHaveLength(1);
  });

  it.each<{ name: string; everySecond: () => void }>([
    { name: "a proxy holds everything back", everySecond: () => {} },
    { name: "each connection is cut", everySecond: () => latest().drop() },
    {
      name: "only signs of life get through",
      everySecond: () => latest().say("pulse"),
    },
  ])(
    "asks for the room when it does not come live in 10 seconds: $name",
    async ({ everySecond }) => {
      live.start();
      for (let second = 1; second < 10; second += 1) {
        await seconds(1);
        everySecond();
      }
      expect(readState).not.toHaveBeenCalled();
      await seconds(1);
      expect(statuses).toEqual(["connecting", "polling"]);
      await seconds(5);
      expect(readState).toHaveBeenCalledTimes(2);
    },
  );

  it("asks for the room when a live connection drops for good", async () => {
    live.start();
    latest().say("state", STATE);
    await seconds(30);
    latest().drop();
    await seconds(9);
    latest().drop();
    expect(readState).not.toHaveBeenCalled();
    await seconds(1);
    expect(statuses).toEqual(["connecting", "live", "connecting", "polling"]);
  });

  it("tries to go back to live once a minute, without flickering", async () => {
    live.start();
    latest().refuse();
    await seconds(56);
    expect(sources).toHaveLength(1);
    const before = statuses.length;
    await seconds(5);
    expect(sources).toHaveLength(2);
    latest().drop();
    latest().refuse();
    await seconds(0);
    expect(statuses).toHaveLength(before);
    expect(statuses.at(-1)).toBe("polling");
  });

  it("says that the room is gone, and stops there", async () => {
    readState.mockResolvedValue(null);
    live.start();
    latest().refuse();
    await seconds(120);
    expect(statuses).toEqual(["connecting", "gone"]);
    expect(sources).toHaveLength(1);
    expect(readState).toHaveBeenCalledTimes(1);
  });

  it("keeps trying while the server is down", async () => {
    readState.mockRejectedValueOnce(new Error("down"));
    live.start();
    latest().refuse();
    await seconds(0);
    expect(statuses.at(-1)).toBe("connecting");
    await seconds(5);
    expect(statuses.at(-1)).toBe("polling");
  });

  it("spends nothing while paused, and starts over when it resumes", async () => {
    live.start();
    latest().say("state", STATE);
    live.pause();
    expect(statuses.at(-1)).toBe("paused");
    expect(latest().readyState).toBe(2);
    await seconds(600);
    expect(sources).toHaveLength(1);
    expect(readState).not.toHaveBeenCalled();
    live.resume();
    live.resume();
    expect(sources).toHaveLength(2);
    latest().say("state", STATE);
    expect(statuses.at(-1)).toBe("live");
  });

  it("ignores an answer that arrives after the pause", async () => {
    let answer: (state: RoomState) => void = () => {};
    readState.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    live.start();
    latest().refuse();
    live.pause();
    answer(STATE);
    await seconds(10);
    expect(statuses.at(-1)).toBe("paused");
    expect(states).toEqual([]);
  });
});
