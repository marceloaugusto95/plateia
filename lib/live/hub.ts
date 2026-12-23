import { setTimeout as sleep } from "node:timers/promises";
import pg from "pg";
import { directConnectionString } from "@/lib/db";
import { addLiveSeconds, LIVE_SECONDS_PER_DAY } from "@/lib/live/budget";
import type { SeatView } from "@/lib/views";

export type Subscriber = {
  roomId: string;
  buyerId: string | null;
  onSeats(seats: SeatView[]): void;
  /** Listening just began, or began again. Anything before this may have been missed. */
  onReset(): void;
  /** The daily allowance is over. */
  onEconomy(): void;
};

/** What the database trigger sends. Buyer ids stop here and never reach a browser. */
type Notice = {
  roomId: string;
  seats: {
    id: string;
    status: SeatView["status"];
    until: number | null;
    buyer: string | null;
  }[];
};

type Options = { closeAfterMs: number; tickSeconds: number };

const FIRST_RETRY_MS = 250;
const SLOWEST_RETRY_MS = 5_000;

/**
 * Keeps one database connection that listens for changes and passes them on to
 * every screen connected to this server.
 */
export class LiveHub {
  readonly #options: Options;
  readonly #subscribers = new Set<Subscriber>();
  #client: pg.Client | null = null;
  #connecting = false;
  #closing: NodeJS.Timeout | undefined;
  #ticking: NodeJS.Timeout | undefined;

  constructor(options: Options) {
    this.#options = options;
  }

  /** Calls `onReset` as soon as it is listening. Returns the way out. */
  subscribe(subscriber: Subscriber): () => void {
    clearTimeout(this.#closing);
    this.#subscribers.add(subscriber);
    if (this.#subscribers.size === 1) this.#wakeUp();
    else if (this.#client) queueMicrotask(() => subscriber.onReset());

    return () => {
      if (!this.#subscribers.delete(subscriber)) return;
      if (this.#subscribers.size > 0) return;
      clearInterval(this.#ticking);
      this.#closing = setTimeout(
        () => void this.close(),
        this.#options.closeAfterMs,
      );
    };
  }

  async close(): Promise<void> {
    clearTimeout(this.#closing);
    clearInterval(this.#ticking);
    this.#subscribers.clear();
    const client = this.#client;
    this.#client = null;
    await client?.end().catch(ignore);
  }

  /** The first screen in a while. The old connection may have died while the server was frozen. */
  #wakeUp() {
    this.#ticking = setInterval(
      () => void this.#tick(),
      this.#options.tickSeconds * 1000,
    );
    if (!this.#client) void this.#connect();
    else {
      void this.#tick().then((alive) => {
        if (alive) this.#resetAll();
      });
    }
  }

  async #connect(): Promise<void> {
    if (this.#connecting) return;
    this.#connecting = true;
    let wait = FIRST_RETRY_MS;
    while (this.#subscribers.size > 0 && !this.#client) {
      try {
        this.#client = await this.#listen();
      } catch (error) {
        console.error("Could not listen for changes, trying again", error);
        await sleep(wait);
        wait = Math.min(wait * 2, SLOWEST_RETRY_MS);
      }
    }
    this.#connecting = false;
    if (this.#subscribers.size === 0) await this.close();
    else if (await this.#tick()) this.#resetAll();
  }

  async #listen(): Promise<pg.Client> {
    const client = new pg.Client({
      connectionString: directConnectionString(),
      application_name: "plateia-live",
      connectionTimeoutMillis: 10_000,
      query_timeout: 5_000,
    });
    client.on("error", () => this.#lose(client));
    client.on("end", () => this.#lose(client));
    client.on("notification", ({ payload }) => this.#pass(payload));
    try {
      await client.connect();
      await client.query("listen seats");
      return client;
    } catch (error) {
      client.end().catch(ignore);
      throw error;
    }
  }

  #lose(client: pg.Client) {
    if (this.#client !== client) return;
    this.#client = null;
    client.end().catch(ignore);
    void this.#connect();
  }

  /** Counts the time and, by doing so, finds out whether the connection still works. */
  async #tick(): Promise<boolean> {
    const client = this.#client;
    if (!client) return false;
    try {
      const used = await addLiveSeconds(this.#options.tickSeconds, client);
      if (used < LIVE_SECONDS_PER_DAY) return true;
      for (const subscriber of [...this.#subscribers]) subscriber.onEconomy();
    } catch {
      this.#lose(client);
    }
    return false;
  }

  #resetAll() {
    for (const subscriber of [...this.#subscribers]) subscriber.onReset();
  }

  #pass(payload = "") {
    const { roomId, seats } = JSON.parse(payload) as Notice;
    for (const subscriber of [...this.#subscribers]) {
      if (subscriber.roomId !== roomId) continue;
      subscriber.onSeats(
        seats.map(({ id, status, until, buyer }) => ({
          id,
          status,
          mine: buyer !== null && buyer === subscriber.buyerId,
          heldUntil: until,
        })),
      );
    }
  }
}

const shared = globalThis as typeof globalThis & { plateiaHub?: LiveHub };

/** One per server, however many screens it serves. */
export function getHub(): LiveHub {
  shared.plateiaHub ??= new LiveHub({ closeAfterMs: 30_000, tickSeconds: 30 });
  return shared.plateiaHub;
}

function ignore() {}
