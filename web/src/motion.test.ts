import { afterEach, describe, expect, it, vi } from "vitest";
import {
  badgePops,
  jumpToBottom,
  keepsTabBar,
  leaveAfter,
  motionOk,
  movedKeys,
  navKind,
  nextPresence,
  REDUCED_MOTION,
  slideRows,
  withTransition,
  type Presence,
} from "./motion";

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

describe("withTransition", () => {
  function setup(reduced: boolean, withApi: boolean) {
    const dataset: Record<string, string> = {};
    const started = vi.fn((update: () => void) => {
      update();
      return { finished: Promise.resolve() };
    });
    vi.stubGlobal("window", { matchMedia: (query: string) => ({ matches: query === REDUCED_MOTION && reduced }) });
    vi.stubGlobal("document", {
      documentElement: { dataset },
      ...(withApi ? { startViewTransition: started } : {}),
    });
    return { dataset, started };
  }

  it("calls the update directly when the API is missing", () => {
    const { dataset } = setup(false, false);
    const update = vi.fn();
    withTransition(update, "forward");
    expect(update).toHaveBeenCalledOnce();
    expect(dataset).toEqual({});
  });

  it("calls the update directly under reduced motion", () => {
    const { started } = setup(true, true);
    const update = vi.fn();
    withTransition(update, "forward");
    expect(update).toHaveBeenCalledOnce();
    expect(started).not.toHaveBeenCalled();
  });

  it("calls the update directly for a change that has no transition", () => {
    const { started } = setup(false, true);
    const update = vi.fn();
    withTransition(update, "none");
    expect(update).toHaveBeenCalledOnce();
    expect(started).not.toHaveBeenCalled();
  });

  it("wraps the update in a view transition and marks the root while it runs", async () => {
    const { dataset, started } = setup(false, true);
    const update = vi.fn();
    withTransition(update, "back", true);
    expect(started).toHaveBeenCalledOnce();
    expect(update).toHaveBeenCalledOnce();
    expect(dataset).toEqual({ nav: "back", navTabs: "" });
    await Promise.resolve();
    await Promise.resolve();
    expect(dataset).toEqual({});
  });
});

describe("navKind", () => {
  it("slides forward into a screen and back out of it on a phone", () => {
    expect(navKind("chats", "thread", false)).toBe("forward");
    expect(navKind("thread", "chats", false)).toBe("back");
    expect(navKind("chats", "new", false)).toBe("forward");
    expect(navKind("share", "chats", false)).toBe("back");
    expect(navKind("chats", "settings", false)).toBe("forward");
    expect(navKind("settings", "chats", false)).toBe("back");
  });

  it("crossfades the pane on a wide screen and never slides", () => {
    for (const [from, to] of [
      ["chats", "thread"],
      ["thread", "thread"],
      ["thread", "settings"],
    ] as const) {
      expect(navKind(from, to, true)).toBe("pane");
    }
  });

  it("has no transition for the same screen", () => {
    expect(navKind("chats", "chats", false)).toBe("none");
  });

  it("keeps the tab bar still between the two tabs only", () => {
    expect(keepsTabBar("chats", "settings")).toBe(true);
    expect(keepsTabBar("chats", "thread")).toBe(false);
  });
});

describe("badgePops", () => {
  it("pops when the count rises and not when it falls or holds", () => {
    expect(badgePops(0, 1)).toBe(true);
    expect(badgePops(2, 3)).toBe(true);
    expect(badgePops(3, 0)).toBe(false);
    expect(badgePops(3, 2)).toBe(false);
    expect(badgePops(2, 2)).toBe(false);
  });
});

describe("movedKeys", () => {
  it("lists only keys whose index changed, and nothing on the first load", () => {
    expect(movedKeys([], ["a", "b"])).toEqual([]);
    expect(movedKeys(["a", "b", "c"], ["a", "b", "c"])).toEqual([]);
    expect(movedKeys(["a", "b", "c", "d"], ["c", "a", "b", "d"])).toEqual(["c", "a", "b"]);
  });

  it("leaves out a key that is new", () => {
    expect(movedKeys(["a", "b"], ["n", "a", "b"])).toEqual(["a", "b"]);
  });
});

describe("slideRows", () => {
  it("animates only the rows that have a delta", () => {
    const a = { animate: vi.fn() };
    const b = { animate: vi.fn() };
    slideRows(
      new Map([
        ["a", a],
        ["b", b],
      ]),
      new Map([["a", 76]]),
    );
    expect(a.animate).toHaveBeenCalledWith([{ transform: "translateY(76px)" }, { transform: "none" }], {
      duration: 200,
      easing: "cubic-bezier(0.16, 1, 0.3, 1)",
    });
    expect(b.animate).not.toHaveBeenCalled();
  });
});
