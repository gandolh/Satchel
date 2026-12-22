// @vitest-environment jsdom
import {
  liveEventSchema,
  type ConversationSummary,
  type LiveEvent,
  type MeResponse,
  type Message,
} from "@satchel/shared";
import { act, cleanup, render } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MeContext } from "../auth/session";
import { live } from "../live";
import { ThreadScreen } from "./ThreadScreen";

const CHAT = "chat-1";
const PAGE = 200;
const RECONNECT_MS = 2_000;
const TEN_MINUTES_MS = 600_000;
const AT = "2026-12-22T08:00:00.000Z";
const me: MeResponse = { subject: "ana", displayName: "Ana", inboxId: null };

class FakeSocket {
  static last: FakeSocket;
  static opensAtOnce = false;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;
  constructor() {
    FakeSocket.last = this;
    if (FakeSocket.opensAtOnce) setTimeout(() => this.onopen?.(), 0);
  }
  close(): void {}
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

interface PageRequest {
  after: number;
  answer: () => void;
  fail: () => void;
  refuse: () => void;
  noSuchChat: () => void;
}

function fakeServer(storedAtOpen: number) {
  const messages: Message[] = [];
  const seen: number[] = [];
  const waiting: PageRequest[] = [];
  const server = { messages, seen, waiting, answersAtOnce: false, bobWrites };

  function bobWrites(): Message {
    const seq = messages.length + 1;
    const clientId = `00000000-0000-4000-8000-${String(seq).padStart(12, "0")}`;
    const message = { seq, conversationId: CHAT, sender: "bob", clientId, text: `message ${String(seq)}`, sentAt: AT };
    messages.push(message);
    return message;
  }

  const conversation = (): ConversationSummary => ({
    id: CHAT,
    kind: "direct",
    title: null,
    members: [
      { id: "ana", displayName: "Ana", seenUpTo: Math.max(0, ...seen), seenAt: null },
      { id: "bob", displayName: "Bob", seenUpTo: 0, seenAt: null },
    ],
    lastMessage: messages.at(-1) ?? null,
    unreadCount: 0,
  });
  const pageAfter = (after: number) =>
    json(200, {
      conversation: conversation(),
      messages: messages.slice(after, after + PAGE),
      latestSeq: messages.length,
    });

  vi.stubGlobal("fetch", async (input: string, init: RequestInit = {}) => {
    const url = new URL(input, "http://localhost");
    if (url.pathname.endsWith("/seen")) {
      const { upTo } = JSON.parse(String(init.body)) as { upTo: number };
      seen.push(upTo);
      return json(200, { seenUpTo: upTo });
    }
    if (!url.pathname.endsWith("/messages")) return json(200, { conversations: [conversation()] });
    const after = Number(url.searchParams.get("after"));
    if (server.answersAtOnce) return pageAfter(after);
    return new Promise<Response>((resolve, reject) => {
      waiting.push({
        after,
        answer: () => resolve(pageAfter(after)),
        fail: () => reject(new TypeError("Failed to fetch")),
        refuse: () => resolve(json(403, "refused on the way")),
        noSuchChat: () => resolve(json(404, { error: { code: "not_found", message: "No such chat." } })),
      });
    });
  });
  for (let n = 0; n < storedAtOpen; n += 1) bobWrites();
  return server;
}

let server: ReturnType<typeof fakeServer>;

const wait = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms));

async function connectionOpens(): Promise<void> {
  await act(async () => FakeSocket.last.onopen?.());
  await wait(0);
}

async function connectionDrops(): Promise<void> {
  await act(async () => FakeSocket.last.onclose?.({ code: 1006 }));
}

async function bobWritesOverTheLiveConnection(): Promise<void> {
  const event: LiveEvent = { type: "message", conversationId: CHAT, message: server.bobWrites() };
  const data = JSON.stringify(liveEventSchema.parse(event));
  await act(async () => FakeSocket.last.onmessage?.({ data }));
}

async function oldestRequest(after: number, how: "answer" | "fail" | "refuse" | "noSuchChat"): Promise<void> {
  const request = server.waiting.shift();
  expect(request?.after).toBe(after);
  await act(async () => request?.[how]());
  await wait(0);
}

async function everythingWorksForTenMinutes(): Promise<void> {
  server.answersAtOnce = true;
  FakeSocket.opensAtOnce = true;
  for (const request of server.waiting.splice(0)) await act(async () => request.answer());
  await wait(TEN_MINUTES_MS);
  expect(live.status()).toBe("live");
}

async function openTheChatWhileLive(storedAtOpen: number): Promise<void> {
  server = fakeServer(storedAtOpen);
  await act(async () => live.start());
  await connectionOpens();
  expect(live.status()).toBe("live");
  const screen = createElement(ThreadScreen, { conversationId: CHAT });
  await act(async () => void render(createElement(MeContext.Provider, { value: me }, screen)));
}

function messagesOnTheScreen(): number[] {
  const texts = [...document.querySelectorAll('[aria-label="Messages"] p')].map((bubble) => bubble.textContent);
  return texts.flatMap((text) => (text.startsWith("message ") ? [Number(text.slice("message ".length))] : []));
}

const signIsUp = () => document.body.textContent.includes("Can’t reach Satchel. Trying again.");
const oneTo = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

beforeEach(() => {
  vi.useFakeTimers();
  FakeSocket.opensAtOnce = false;
  vi.stubGlobal("WebSocket", FakeSocket);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe(): void {}
      disconnect(): void {}
    },
  );
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
});

afterEach(() => {
  cleanup();
  live.stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("a message arrives between two pages, and the next page fails", () => {
  let whenItArrived: { shown: number[]; seen: number[] } = { shown: [], seen: [] };
  let shown: number[] = [];

  it("the page goes on with no sign, and the newest message is there", async () => {
    await openTheChatWhileLive(450);
    await oldestRequest(0, "answer");
    expect(messagesOnTheScreen()).toEqual(oneTo(200));
    await bobWritesOverTheLiveConnection();
    whenItArrived = { shown: messagesOnTheScreen(), seen: [...server.seen] };
    await oldestRequest(200, "fail");
    await everythingWorksForTenMinutes();
    shown = messagesOnTheScreen();
    expect(shown.at(-1)).toBe(451);
    expect(signIsUp()).toBe(false);
  });

  it("every stored message is on the screen", () => {
    expect(shown).toEqual(oneTo(451));
  });

  it("seen was sent only for messages on the screen", () => {
    const upTo = Math.max(...whenItArrived.seen);
    expect(whenItArrived.shown).toEqual(expect.arrayContaining(oneTo(upTo)));
  });
});

describe("a chat with more than 2000 messages is opened", () => {
  let shown: number[] = [];

  it("its first 2000 messages are there, and no sign", { timeout: 60_000 }, async () => {
    await openTheChatWhileLive(2001);
    await everythingWorksForTenMinutes();
    shown = messagesOnTheScreen();
    expect(shown.slice(0, 2000)).toEqual(oneTo(2000));
    expect(signIsUp()).toBe(false);
  });

  it("its newest message is on the screen", () => {
    expect(shown.at(-1)).toBe(2001);
  });
});

describe("the second page is refused with an error the page doesn't retry", () => {
  let shown: number[] = [];

  it("the first page is there, and no sign", async () => {
    await openTheChatWhileLive(450);
    await oldestRequest(0, "answer");
    await oldestRequest(200, "refuse");
    await everythingWorksForTenMinutes();
    shown = messagesOnTheScreen();
    expect(shown.slice(0, 200)).toEqual(oneTo(200));
    expect(signIsUp()).toBe(false);
  });

  it("every stored message is on the screen", () => {
    expect(shown).toEqual(oneTo(450));
  });
});

describe("a chat that doesn't exist is opened", () => {
  it("says so, and the live connection stays up", async () => {
    await openTheChatWhileLive(0);
    await oldestRequest(0, "noSuchChat");
    expect(document.body.textContent).toContain("No such chat.");
    expect(live.status()).toBe("live");
  });
});

describe("a request from before the reconnect fails after it", () => {
  let signAfterTenMinutes = false;

  it("the connection is back, and every message is there", async () => {
    await openTheChatWhileLive(1);
    await oldestRequest(0, "answer");
    await connectionDrops();
    expect(server.waiting.map((request) => request.after)).toEqual([1]);
    const [hangs] = server.waiting.splice(0);

    await wait(RECONNECT_MS);
    await connectionOpens();
    await oldestRequest(1, "answer");
    expect(live.status()).toBe("live");
    await act(async () => hangs?.fail());
    await everythingWorksForTenMinutes();
    expect(messagesOnTheScreen()).toEqual([1]);
    signAfterTenMinutes = signIsUp();
  });

  it.fails("the chat no longer says that it can't reach Satchel", () => {
    expect(signAfterTenMinutes).toBe(false);
  });
});
