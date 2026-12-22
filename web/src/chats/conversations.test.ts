// @vitest-environment jsdom
import type { LiveEvent } from "@satchel/shared";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";

interface Request {
  answer: (title: string, unreadCount?: number) => Promise<void>;
}
let requests: Request[];
let sockets: FakeSocket[];

class FakeSocket {
  onopen: (() => void) | null = null;
  onmessage: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor() {
    sockets.push(this);
  }
  close(): void {}
}

/** The list as the server has it: one group, its title telling one answer from the next. */
const list = (title: string, unreadCount = 0) => ({
  conversations: [
    {
      id: "c1",
      kind: "group",
      title,
      createdAt: "2026-12-22T08:00:00.000Z",
      members: [],
      lastMessage: null,
      unreadCount,
    },
  ],
});

/** Every test loads the modules anew, and without this the window keeps the listeners of the earlier ones. */
let listen: MockInstance<typeof window.addEventListener>;

beforeEach(() => {
  listen = vi.spyOn(window, "addEventListener");
  requests = [];
  sockets = [];
  vi.resetModules();
  vi.useFakeTimers();
  // The real `AbortSignal.timeout` doesn't follow Vitest's made-up clock.
  vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
    const controller = new AbortController();
    setTimeout(() => controller.abort(new DOMException("timed out", "TimeoutError")), ms);
    return controller.signal;
  });
  vi.stubGlobal("WebSocket", FakeSocket);
  vi.stubGlobal("fetch", (_url: string, init: RequestInit) => {
    return new Promise<Response>((resolve, reject) => {
      init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
      requests.push({
        answer: async (title, unreadCount) => {
          resolve(Response.json(list(title, unreadCount)));
          await vi.advanceTimersByTimeAsync(0);
        },
      });
    });
  });
});
afterEach(() => {
  for (const [type, listener] of listen.mock.calls) window.removeEventListener(type, listener);
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function openList() {
  const conversations = await import("./conversations");
  const { live } = await import("../live");
  const hook = renderHook(() => conversations.useConversations());
  const titles = () => hook.result.current.conversations?.map((chat) => chat.title);
  const shown = () => hook.result.current;
  return { ...conversations, live, titles, shown };
}

describe("the chat list", () => {
  it("asks again after a request that never ends, 10 seconds on", async () => {
    const { refreshConversations, titles, shown } = await openList();
    void refreshConversations();
    await act(() => vi.advanceTimersByTimeAsync(9999));
    void refreshConversations();
    expect(requests).toHaveLength(1);

    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(shown().error?.name).toBe("NetworkError");
    void refreshConversations();
    expect(requests).toHaveLength(2);
    await act(() => requests[1]?.answer("Friends") ?? Promise.resolve());
    expect(titles()).toEqual(["Friends"]);
  });

  it("asks anew once the live connection is up, so an answer from before it doesn't count", async () => {
    const { refreshConversations, live, titles } = await openList();
    void refreshConversations();
    live.start();
    await act(async () => sockets[0]?.onopen?.());
    await act(() => requests[0]?.answer("before the message") ?? Promise.resolve());
    await act(() => requests[1]?.answer("with the message") ?? Promise.resolve());
    expect(titles()).toEqual(["with the message"]);
    live.stop();
  });

  it("isn't replaced by an older answer that comes last", async () => {
    const { refreshConversations, live, titles } = await openList();
    void refreshConversations();
    live.start();
    await act(async () => sockets[0]?.onopen?.());
    await act(() => requests[1]?.answer("newer") ?? Promise.resolve());
    await act(() => requests[0]?.answer("older") ?? Promise.resolve());
    expect(titles()).toEqual(["newer"]);
    live.stop();
  });
});

describe("a live event while the list is on its way", () => {
  const event: LiveEvent = {
    type: "seen",
    conversationId: "c1",
    member: "bo",
    seenUpTo: 4,
    seenAt: "2026-12-22T09:00:00.000Z",
  };

  it("makes the list ask again, since the answer may be from before it", async () => {
    const { refreshConversations, applyToConversations, titles } = await openList();
    void refreshConversations();
    applyToConversations(event);
    applyToConversations(event);
    await act(() => requests[0]?.answer("before the event") ?? Promise.resolve());
    expect(titles()).toBeUndefined();
    expect(requests).toHaveLength(2);
    await act(() => requests[1]?.answer("with the event") ?? Promise.resolve());
    expect(titles()).toEqual(["with the event"]);
  });

  it("asks for nothing more once the answer is in", async () => {
    const { refreshConversations, applyToConversations, titles } = await openList();
    void refreshConversations();
    await act(() => requests[0]?.answer("Friends") ?? Promise.resolve());
    applyToConversations(event);
    void refreshConversations();
    await act(() => requests[1]?.answer("Friends again") ?? Promise.resolve());
    expect(titles()).toEqual(["Friends again"]);
    expect(requests).toHaveLength(2);
  });
});

describe("the notification of a chat", () => {
  /** Whether the notification of "c1" is still shown. */
  let shown: boolean;
  let focused: boolean;

  beforeEach(() => {
    shown = true;
    focused = true;
    vi.spyOn(document, "hasFocus").mockImplementation(() => focused);
    const notification = { tag: "c1", close: () => void (shown = false) };
    const getRegistration = async () => ({ getNotifications: async () => [notification] });
    Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { getRegistration } });
  });
  afterEach(() => {
    Reflect.deleteProperty(navigator, "serviceWorker");
  });

  async function loaded(unreadCount: number) {
    const conversations = await openList();
    void conversations.refreshConversations();
    await act(() => requests[0]?.answer("Friends", unreadCount) ?? Promise.resolve());
    return conversations;
  }

  it("goes when the list has no unread message for it, and stays while it has one", async () => {
    const { refreshConversations } = await loaded(1);
    expect(shown).toBe(true);
    void refreshConversations();
    await act(() => requests[1]?.answer("Friends", 0) ?? Promise.resolve());
    expect(shown).toBe(false);
  });

  it("waits for the window to get the focus, and then for an answer as new as that", async () => {
    focused = false;
    await loaded(0);
    expect(shown).toBe(true);

    focused = true;
    await act(async () => void window.dispatchEvent(new Event("focus")));
    expect(shown).toBe(true);
    await act(() => requests[1]?.answer("Friends", 0) ?? Promise.resolve());
    expect(shown).toBe(false);
  });

  /** The chat reads as read, and a message comes while the window is away. Then the window gets the focus. */
  async function backToAnUnreadChat(asked: boolean) {
    focused = false;
    const conversations = await loaded(0);
    if (asked) void conversations.refreshConversations();
    focused = true;
    await act(async () => void window.dispatchEvent(new Event("focus")));
    return conversations;
  }

  it("stays when the answer to a request from before the focus says the chat is read", async () => {
    await backToAnUnreadChat(true);
    await act(() => requests[1]?.answer("Friends", 0) ?? Promise.resolve());
    expect(shown).toBe(true);
    await act(() => requests[2]?.answer("Friends", 1) ?? Promise.resolve());
    expect(shown).toBe(true);
  });

  it("stays when a newer request takes the place of the one for the focus", async () => {
    const { live } = await backToAnUnreadChat(false);
    live.start();
    await act(async () => sockets[0]?.onopen?.());
    await act(() => requests[1]?.answer("Friends", 0) ?? Promise.resolve());
    expect(shown).toBe(true);
    await act(() => requests[2]?.answer("Friends", 1) ?? Promise.resolve());
    expect(shown).toBe(true);
    live.stop();
  });
});
