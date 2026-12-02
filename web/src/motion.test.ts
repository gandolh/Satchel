import { afterEach, describe, expect, it, vi } from "vitest";
import { jumpToBottom, leaveAfter, motionOk, nextPresence, REDUCED_MOTION, type Presence } from "./motion";

function prefersReduced(reduced: boolean): void {
  vi.stubGlobal("window", {
    matchMedia: (query: string) => ({ matches: query === REDUCED_MOTION && reduced }),
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("motionOk", () => {
  it("follows the reduced-motion media query on every call", () => {
    prefersReduced(false);
    expect(motionOk()).toBe(true);
    prefersReduced(true);
    expect(motionOk()).toBe(false);
  });
});

describe("jumpToBottom", () => {
  const scroller = () => ({ scrollHeight: 900, scrollTo: vi.fn() });

  it("scrolls smoothly when motion is fine", () => {
    prefersReduced(false);
    const el = scroller();
    jumpToBottom(el);
    expect(el.scrollTo).toHaveBeenCalledWith({ top: 900, behavior: "smooth" });
  });

  it("jumps at once under reduced motion", () => {
    prefersReduced(true);
    const el = scroller();
    jumpToBottom(el);
    expect(el.scrollTo).toHaveBeenCalledWith({ top: 900, behavior: "auto" });
  });
});

describe("the pill's presence", () => {
  it("stays mounted while it leaves, then is removed when the exit ends", () => {
    vi.useFakeTimers();
    let presence: Presence = nextPresence("hidden", true, true);
    expect(presence).toBe("shown");
    presence = nextPresence(presence, false, true);
    expect(presence).toBe("leaving");
    leaveAfter(120, () => (presence = "hidden"));
    vi.advanceTimersByTime(119);
    expect(presence).toBe("leaving");
    vi.advanceTimersByTime(1);
    expect(presence).toBe("hidden");
  });

  it("is removed at once under reduced motion", () => {
    expect(nextPresence("shown", false, false)).toBe("hidden");
    expect(nextPresence("leaving", false, false)).toBe("hidden");
  });

  it("comes back if it is asked for while it leaves, and the exit timer can be cancelled", () => {
    vi.useFakeTimers();
    expect(nextPresence("leaving", true, true)).toBe("shown");
    const done = vi.fn();
    const cancel = leaveAfter(120, done);
    cancel();
    vi.advanceTimersByTime(200);
    expect(done).not.toHaveBeenCalled();
  });
});
