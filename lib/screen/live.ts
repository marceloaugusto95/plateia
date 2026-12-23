import type { RoomState, SeatView } from "@/lib/views";

export type LiveStatus = "connecting" | "live" | "polling" | "paused" | "gone";

type Server = {
  openSource(): EventSource;
  /** Null when the room no longer exists. */
  readState(): Promise<RoomState | null>;
};

type Screen = {
  onStatus(status: LiveStatus): void;
  onState(state: RoomState): void;
  onSeats(seats: SeatView[]): void;
};

/** The server sends a pulse every 20 seconds, so this means that the line is dead. */
const SILENCE_MS = 45_000;
/** Enough for a database that was asleep. After this, asking is better than waiting. */
const PATIENCE_MS = 10_000;
const POLL_MS = 5_000;
const POLLS_BEFORE_TRYING_LIVE = 12;

/**
 * Keeps one screen up to date. It listens while the server and the network allow
 * it, asks every few seconds when they do not, and rests while nobody is looking.
 */
export class LiveConnection {
  readonly #server: Server;
  readonly #screen: Screen;
  #status: LiveStatus | null = null;
  #source: EventSource | null = null;
  #timer: ReturnType<typeof setTimeout> | undefined;
  /** Goes up on every restart, so that late answers can be told apart. */
  #round = 0;
  #polls = 0;

  constructor(server: Server, screen: Screen) {
    this.#server = server;
    this.#screen = screen;
  }

  start() {
    this.#listen();
  }

  pause() {
    if (this.#status === "gone") return;
    this.stop();
    this.#report("paused");
  }

  resume() {
    if (this.#status === "paused") this.#listen();
  }

  stop() {
    this.#round += 1;
    clearTimeout(this.#timer);
    this.#source?.close();
    this.#source = null;
  }

  #listen() {
    this.stop();
    this.#polls = 0;
    if (this.#status !== "polling") this.#report("connecting");

    const source = this.#server.openSource();
    this.#source = source;
    source.addEventListener("state", (event) => {
      this.#report("live");
      this.#waitForPulse();
      this.#screen.onState(JSON.parse(event.data));
    });
    source.addEventListener("seats", (event) => {
      this.#waitForPulse();
      this.#screen.onSeats(JSON.parse(event.data));
    });
    source.addEventListener("pulse", () => this.#waitForPulse());
    source.addEventListener("economy", () => void this.#poll());
    source.addEventListener("error", () => {
      const wasRefused = source.readyState === source.CLOSED;
      if (wasRefused) return void this.#poll();
      // Otherwise the connection dropped, and the browser is already trying again.
      if (this.#status !== "live") return;
      this.#report("connecting");
      this.#waitForRoom();
    });
    this.#waitForRoom();
  }

  /** Some networks hold live updates back, or cut them before the first one. */
  #waitForRoom() {
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => void this.#poll(), PATIENCE_MS);
  }

  #waitForPulse() {
    if (this.#status !== "live") return;
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.#listen(), SILENCE_MS);
  }

  async #poll(): Promise<void> {
    this.stop();
    const round = this.#round;
    const state = await this.#server.readState().catch(() => undefined);
    if (round !== this.#round) return;

    if (state === null) return this.#report("gone");
    this.#report(state ? "polling" : "connecting");
    if (state) this.#screen.onState(state);
    this.#polls += 1;
    this.#timer = setTimeout(() => {
      if (this.#polls < POLLS_BEFORE_TRYING_LIVE) void this.#poll();
      else this.#listen();
    }, POLL_MS);
  }

  #report(status: LiveStatus) {
    if (status === this.#status) return;
    this.#status = status;
    this.#screen.onStatus(status);
  }
}
