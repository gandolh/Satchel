// @vitest-environment jsdom
import {
  LIVE_BEAT,
  liveEventSchema,
  type ConversationSummary,
  type LiveEvent,
  type MeResponse,
  type Message,
} from "@satchel/shared";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { configureAuth, getAuthClient } from "../../vendor/ward/ward-auth-react.js";
import { MeContext } from "../auth/session";
import { live } from "../live";
import { drafts } from "./drafts";
import { ThreadScreen } from "./ThreadScreen";

const CHAT = "chat-1";
const PAGE = 200;
const RECONNECT_MS = 2_000;
const TEN_MINUTES_MS = 600_000;
const AT = "2026-12-22T08:00:00.000Z";
const me: MeResponse = { subject: "ana", displayName: "Ana", inboxId: null };
const bob: MeResponse = { subject: "bob", displayName: "Bob", inboxId: null };
const anasSession = {
  user: { id: "ana", username: "ana", hasPassword: true },
  session: { origin: "local" },
  ward: { enabled: false, linked: false },
};

class FakeSocket {
  static last: FakeSocket;
  static opened = 0;
  static opensAtOnce = false;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;
  constructor() {
    FakeSocket.last = this;
    FakeSocket.opened += 1;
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

/** A message on its way to the server, which stores a client ID once. */
interface SendRequest {
  clientId: string;
  arrive: () => void;
  answer: () => void;
  fail: () => void;
  sessionIsOver: () => void;
}

function fakeServer(storedAtOpen: number) {
  const messages: Message[] = [];
  const seen: number[] = [];
  const waiting: PageRequest[] = [];
  const sends: SendRequest[] = [];
  const server = { messages, seen, waiting, sends, answersAtOnce: false, networkIsOff: false, bobWrites };

  function bobWrites(): Message {
    const seq = messages.length + 1;
    const clientId = `00000000-0000-4000-8000-${String(seq).padStart(12, "0")}`;
    const message = { seq, conversationId: CHAT, sender: "bob", clientId, text: `message ${String(seq)}`, sentAt: AT };
    messages.push(message);
    return message;
  }

  function anaWrites(clientId: string, text: string): Message {
    const known = messages.find((message) => message.clientId === clientId);
    if (known) return known;
    const message = { seq: messages.length + 1, conversationId: CHAT, sender: "ana", clientId, text, sentAt: AT };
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
    if (server.networkIsOff) throw new TypeError("Failed to fetch");
    const url = new URL(input, "http://localhost");
    if (url.pathname.endsWith("/auth/session")) return json(200, anasSession);
    if (url.pathname.endsWith("/me")) return json(200, me);
    if (url.pathname.endsWith("/seen")) {
      const { upTo } = JSON.parse(String(init.body)) as { upTo: number };
      seen.push(upTo);
      return json(200, { seenUpTo: upTo });
    }
    if (!url.pathname.endsWith("/messages")) return json(200, { conversations: [conversation()] });
    if (init.method === "POST") {
      const { clientId, text } = JSON.parse(String(init.body)) as { clientId: string; text: string };
      return new Promise<Response>((resolve, reject) => {
        sends.push({
          clientId,
          arrive: () => void anaWrites(clientId, text),
          answer: () => resolve(json(200, { message: anaWrites(clientId, text) })),
          fail: () => reject(new TypeError("Failed to fetch")),
          sessionIsOver: () => resolve(json(401, { error: "unauthorized" })),
        });
      });
    }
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

const theServerSendsABeat = () => act(async () => FakeSocket.last.onmessage?.({ data: LIVE_BEAT }));

async function thePageIs(state: "hidden" | "visible"): Promise<void> {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);
  await act(async () => void document.dispatchEvent(new Event("visibilitychange")));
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

async function openTheChat(as = me): Promise<void> {
  const chat = createElement(ThreadScreen, { conversationId: CHAT });
  await act(async () => void render(createElement(MeContext.Provider, { value: as }, chat)));
}

async function openTheChatWhileLive(storedAtOpen: number): Promise<void> {
  server = fakeServer(storedAtOpen);
  configureAuth({ basePath: "/auth" });
  await getAuthClient().refresh();
  await act(async () => live.start());
  await connectionOpens();
  expect(live.status()).toBe("live");
  await openTheChat();
}

const leaveTheChat = () => act(async () => cleanup());

async function anaSends(text: string): Promise<void> {
  fireEvent.change(screen.getByRole("textbox", { name: "Message" }), { target: { value: text } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Send" })));
}

async function sendRequest(nth: number, how: "arrive" | "answer" | "fail" | "sessionIsOver"): Promise<void> {
  await act(async () => server.sends[nth]?.[how]());
  await wait(0);
}

/** Every bubble with `text`, with what the screen says about it. */
function bubblesWith(text: string): string[] {
  const rows = [...document.querySelectorAll('[aria-label="Messages"] > li')];
  return rows
    .filter((row) => [...row.querySelectorAll("p")].some((line) => line.textContent === text))
    .map((row) => {
      if (row.querySelector('[role="img"]')) return "a tick";
      return row.textContent.replace(text, "");
    });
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
  FakeSocket.opened = 0;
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
  drafts.signOut();
  live.stop();
  vi.useRealTimers();
  vi.restoreAllMocks();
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

  it("the chat no longer says that it can't reach Satchel", () => {
    expect(signAfterTenMinutes).toBe(false);
  });
});

describe("the live connection dies, and no close event says so", () => {
  it("a message stored since is there after 60 seconds and one reconnect", async () => {
    await openTheChatWhileLive(1);
    await theServerSendsABeat();
    await oldestRequest(0, "answer");
    server.bobWrites();
    server.answersAtOnce = true;
    FakeSocket.opensAtOnce = true;
    await wait(59_000);
    expect(messagesOnTheScreen()).toEqual([1]);
    await wait(1_000);
    await wait(0);
    expect(messagesOnTheScreen()).toEqual([1, 2]);
    expect(FakeSocket.opened).toBe(2);
    expect(signIsUp()).toBe(false);
  });

  it("ten quiet minutes with a server that sends no beat cause no reconnect", async () => {
    await openTheChatWhileLive(1);
    await everythingWorksForTenMinutes();
    expect(FakeSocket.opened).toBe(1);
  });
});

describe("a message arrives while the page is hidden", () => {
  it("counts as seen only once the page is shown", async () => {
    await openTheChatWhileLive(1);
    await oldestRequest(0, "answer");
    expect(server.seen).toEqual([1]);
    await thePageIs("hidden");
    await bobWritesOverTheLiveConnection();
    expect(messagesOnTheScreen()).toEqual([1, 2]);
    expect(server.seen).toEqual([1]);
    await thePageIs("visible");
    expect(server.seen).toEqual([1, 2]);
  });
});

describe("a message that wasn't sent", () => {
  const NOT_SENT = "Not sent. Tap to retry";

  async function openAnEmptyChat(): Promise<void> {
    await openTheChatWhileLive(1);
    await oldestRequest(0, "answer");
  }

  it("is there after you leave the chat, with the network still off, and a tap sends it once", async () => {
    await openAnEmptyChat();
    await anaSends("an idea");
    await sendRequest(0, "arrive");
    server.networkIsOff = true;
    await sendRequest(0, "fail");
    expect(bubblesWith("an idea")).toEqual([NOT_SENT]);

    await leaveTheChat();
    await openTheChat();
    expect(document.body.textContent).toContain("Couldn't load this chat. Retrying.");
    expect(bubblesWith("an idea")).toEqual([NOT_SENT]);

    server.networkIsOff = false;
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "an idea" })));
    expect(bubblesWith("an idea")).toEqual(["Sending…"]);
    expect(server.sends.map(({ clientId }) => clientId)).toEqual([
      server.sends[0]?.clientId,
      server.sends[0]?.clientId,
    ]);
    await sendRequest(1, "answer");
    expect(server.messages.filter(({ text }) => text === "an idea")).toHaveLength(1);
    expect(bubblesWith("an idea")).toEqual(["a tick"]);
    await everythingWorksForTenMinutes();
    expect(bubblesWith("an idea")).toEqual(["a tick"]);
  });

  it("is there when it failed after you left", async () => {
    await openAnEmptyChat();
    await anaSends("an idea");
    expect(bubblesWith("an idea")).toEqual(["Sending…"]);
    await leaveTheChat();
    await sendRequest(0, "fail");
    await openTheChat();
    await oldestRequest(0, "answer");
    expect(bubblesWith("an idea")).toEqual([NOT_SENT]);
  });

  it("is there once, with a tick, when the answer came after you left", async () => {
    await openAnEmptyChat();
    await anaSends("an idea");
    await leaveTheChat();
    await sendRequest(0, "answer");
    await openTheChat();
    await oldestRequest(0, "answer");
    expect(bubblesWith("an idea")).toEqual(["a tick"]);
  });

  it("is never shown as unsent when only its answer was lost", async () => {
    await openAnEmptyChat();
    for (let n = 0; n < PAGE; n += 1) server.bobWrites();
    await anaSends("an idea");
    await sendRequest(0, "arrive");
    await leaveTheChat();
    await sendRequest(0, "fail");

    await openTheChat();
    expect(bubblesWith("an idea")).toEqual([]);
    await oldestRequest(0, "answer");
    expect(messagesOnTheScreen()).toEqual(oneTo(PAGE));
    expect(bubblesWith("an idea")).toEqual([]);
    await oldestRequest(PAGE, "answer");
    expect(bubblesWith("an idea")).toEqual(["a tick"]);

    await leaveTheChat();
    server.networkIsOff = true;
    await openTheChat();
    expect(document.body.textContent).toContain("Couldn't load this chat. Retrying.");
    expect(bubblesWith("an idea")).toEqual([]);
  });

  it("stays on the screen from Send to the tick when it is written before the chat has loaded", async () => {
    await openTheChatWhileLive(1);
    await anaSends("an idea");
    expect(bubblesWith("an idea")).toEqual(["Sending…"]);
    await sendRequest(0, "answer");
    expect(bubblesWith("an idea")).toEqual(["a tick"]);
    await oldestRequest(0, "answer");
    expect(messagesOnTheScreen()).toEqual([1]);
    expect(bubblesWith("an idea")).toEqual(["a tick"]);
  });

  it("is only there for its own account, and for nobody after a sign-out", async () => {
    await openAnEmptyChat();
    await anaSends("an idea");
    await sendRequest(0, "sessionIsOver");
    await leaveTheChat();
    server.answersAtOnce = true;

    await openTheChat(bob);
    expect(messagesOnTheScreen()).toEqual([1]);
    expect(bubblesWith("an idea")).toEqual([]);
    await leaveTheChat();
    await openTheChat();
    expect(bubblesWith("an idea")).toEqual([NOT_SENT]);

    await leaveTheChat();
    drafts.signOut();
    await openTheChat();
    expect(messagesOnTheScreen()).toEqual([1]);
    expect(bubblesWith("an idea")).toEqual([]);
  });
});
