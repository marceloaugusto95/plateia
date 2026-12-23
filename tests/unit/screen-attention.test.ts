import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { watchAttention } from "@/lib/screen/attention";

class FakePage extends EventTarget {
  visibilityState: DocumentVisibilityState = "visible";

  turn(visibilityState: DocumentVisibilityState) {
    this.visibilityState = visibilityState;
    this.dispatchEvent(new Event("visibilitychange"));
  }
}

describe("attention", () => {
  let page: FakePage;
  let changes: boolean[];
  let stop: () => void;

  const minutes = (count: number) => vi.advanceTimersByTime(count * 60_000);

  beforeEach(() => {
    vi.useFakeTimers();
    page = new FakePage();
    changes = [];
    stop = watchAttention(page as unknown as Document, (isHere) =>
      changes.push(isHere),
    );
  });

  afterEach(() => {
    stop();
    vi.useRealTimers();
  });

  it("is lost after 10 minutes without a touch or a key, and comes back with one", () => {
    minutes(9);
    page.dispatchEvent(new Event("keydown"));
    minutes(9);
    expect(changes).toEqual([]);
    minutes(1);
    expect(changes).toEqual([false]);
    page.dispatchEvent(new Event("pointerdown"));
    expect(changes).toEqual([false, true]);
  });

  it("is lost while the tab is hidden", () => {
    page.turn("hidden");
    page.turn("visible");
    expect(changes).toEqual([false, true]);
  });

  it("does not come back from a key pressed while the tab is hidden", () => {
    page.turn("hidden");
    page.dispatchEvent(new Event("pointermove"));
    expect(changes).toEqual([false]);
  });

  it("stops watching", () => {
    stop();
    page.turn("hidden");
    minutes(20);
    expect(changes).toEqual([]);
  });
});
