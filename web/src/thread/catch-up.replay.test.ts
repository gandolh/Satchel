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

/** "newest", or "after" or "before" a number. */
type Asks = "newest" | `after ${number}` | `before ${number}`;

interface PageRequest {
  asks: Asks;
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

function fakeServer(storedAtOpen: number, seenAtOpen = 0) {
  const messages: Message[] = [];
  const seen: number[] = [];
  const waiting: PageRequest[] = [];
  const sends: SendRequest[] = [];
  let marker = seenAtOpen;
  const server = {
    messages,
    seen,
    waiting,
    sends,
    answersAtOnce: false,
    networkIsOff: false,
    /** From before a chat opened at its newest messages: it counts up from the first one. */
    isOld: false,
    pagesAskedFor: 0,
    bobWrites,
  };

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
    marker = message.seq;
    return message;
  }

  const conversation = (): ConversationSummary => ({
    id: CHAT,
    kind: "direct",
    title: null,
    members: [
      { id: "ana", displayName: "Ana", seenUpTo: marker, seenAt: null },
      { id: "bob", displayName: "Bob", seenUpTo: 0, seenAt: null },
    ],
    lastMessage: messages.at(-1) ?? null,
    unreadCount: 0,
  });
  function page(asks: Asks): Response {
    const [kind, seq] = asks.split(" ");
    const end = kind === "before" ? Number(seq) - 1 : messages.length;
    const upwards = kind === "after" || server.isOld;
    const start = upwards ? Number(kind === "after" ? seq : 0) : Math.max(0, end - PAGE);
    return json(200, {
      conversation: conversation(),
      messages: messages.slice(start, upwards ? start + PAGE : end),
      latestSeq: messages.length,
      ...(upwards ? {} : { older: start > 0 }),
    });
  }

  vi.stubGlobal("fetch", async (input: string, init: RequestInit = {}) => {
    if (server.networkIsOff) throw new TypeError("Failed to fetch");
    const url = new URL(input, "http://localhost");
    if (url.pathname.endsWith("/auth/session")) return json(200, anasSession);
    if (url.pathname.endsWith("/me")) return json(200, me);
    if (url.pathname.endsWith("/seen")) {
      const { upTo } = JSON.parse(String(init.body)) as { upTo: number };
      seen.push(upTo);
      marker = Math.max(marker, upTo);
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
    const before = url.searchParams.get("before");
    const after = url.searchParams.get("after");
    const asks: Asks = before ? `before ${Number(before)}` : after ? `after ${Number(after)}` : "newest";
    server.pagesAskedFor += 1;
    if (server.answersAtOnce) return page(asks);
    return new Promise<Response>((resolve, reject) => {
      waiting.push({
        asks,
        answer: () => resolve(page(asks)),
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

async function oldestRequest(asks: Asks, how: "answer" | "fail" | "refuse" | "noSuchChat"): Promise<void> {
  const request = server.waiting.shift();
  expect(request?.asks).toBe(asks);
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

async function openTheChatWhileLive(storedAtOpen: number, seenAtOpen = 0): Promise<void> {
  server = fakeServer(storedAtOpen, seenAtOpen);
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
const between = (first: number, last: number) => oneTo(last).slice(first - 1);
const asksWaiting = () => server.waiting.map(({ asks }) => asks);

const LOAD_OLDER = "Load older messages";
const LOADING_OLDER = "Loading older messages…";
const NOT_LOADED = "Couldn’t load older messages.";
const START_OF_CHAT = "Claude has no access to this chat";
const isThere = (text: string) => document.body.textContent.includes(text);
const olderButton = () => screen.queryByRole("button", { name: LOAD_OLDER });

async function press(button: HTMLElement | null): Promise<void> {
  if (!button) throw new Error("There is no such button.");
  button.focus();
  await act(async () => fireEvent.click(button));
}

/** jsdom has no layout, so a test says where the reader is. */
async function theReaderIsAt(scrollTop: number): Promise<void> {
  const scroller = screen.getByRole("list", { name: "Messages" }).parentElement;
  if (!scroller) throw new Error("The list has no scroller.");
  Object.defineProperties(scroller, {
    scrollHeight: { value: 8000, configurable: true },
    clientHeight: { value: 500, configurable: true },
    scrollTop: { value: scrollTop, configurable: true, writable: true },
  });
  await act(async () => fireEvent.scroll(scroller));
}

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
    await oldestRequest("newest", "answer");
    expect(messagesOnTheScreen()).toEqual(between(251, 450));
    await bobWritesOverTheLiveConnection();
    whenItArrived = { shown: messagesOnTheScreen(), seen: [...server.seen] };
    await oldestRequest("before 251", "fail");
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

describe("a long chat is opened", () => {
  it("2,001 messages, all seen: the newest 200 are there after one request, and no other goes out", async () => {
    await openTheChatWhileLive(2001, 2001);
    await oldestRequest("newest", "answer");
    expect(messagesOnTheScreen()).toEqual(between(1802, 2001));
    await everythingWorksForTenMinutes();
    expect(server.pagesAskedFor).toBe(1);
    expect(messagesOnTheScreen()).toEqual(between(1802, 2001));
    expect(server.seen).toEqual([]);
    expect(signIsUp()).toBe(false);
  });

  it("450 unread messages: seen goes out once, after the third request, when all of them are there", async () => {
    await openTheChatWhileLive(1000, 550);
    await oldestRequest("newest", "answer");
    expect(isThere(LOADING_OLDER)).toBe(true);
    await oldestRequest("before 801", "answer");
    expect(messagesOnTheScreen()).toEqual(between(601, 1000));
    expect(server.seen).toEqual([]);
    await oldestRequest("before 601", "answer");
    expect(messagesOnTheScreen()).toEqual(between(401, 1000));
    expect(server.seen).toEqual([1000]);
    await everythingWorksForTenMinutes();
    expect(server.pagesAskedFor).toBe(3);
    expect(server.seen).toEqual([1000]);
  });

  it("450 unread messages, and the second request fails: all of them are there after the next poll", async () => {
    await openTheChatWhileLive(1000, 550);
    await oldestRequest("newest", "answer");
    await oldestRequest("before 801", "fail");
    expect(live.status()).toBe("waiting");
    expect(server.seen).toEqual([]);
    await oldestRequest("after 1000", "answer");
    expect(server.seen).toEqual([]);
    await oldestRequest("before 801", "answer");
    await oldestRequest("before 601", "answer");
    expect(messagesOnTheScreen()).toEqual(between(401, 1000));
    expect(server.seen).toEqual([1000]);
    await everythingWorksForTenMinutes();
    expect(signIsUp()).toBe(false);
  });

  it("a message sent before the first page is in doesn't mark the unread ones above it as seen", async () => {
    await openTheChatWhileLive(450);
    await anaSends("an idea");
    await sendRequest(0, "answer");
    await oldestRequest("newest", "answer");
    expect(messagesOnTheScreen()).toEqual(between(252, 450));
    await bobWritesOverTheLiveConnection();
    expect(server.seen).toEqual([]);
    await oldestRequest("before 252", "answer");
    expect(server.seen).toEqual([]);
    await oldestRequest("before 52", "answer");
    expect(messagesOnTheScreen()).toEqual([...oneTo(450), 452]);
    expect(server.seen).toEqual([452]);
  });

  it("two openings at once, with a gap between their pages: nothing seen goes away, and nothing is missing", async () => {
    server = fakeServer(1);
    configureAuth({ basePath: "/auth" });
    await getAuthClient().refresh();
    await act(async () => live.start());
    await openTheChat();
    await connectionOpens();
    expect(asksWaiting()).toEqual(["newest", "newest"]);
    await oldestRequest("newest", "answer");
    expect(server.seen).toEqual([1]);
    for (let n = 0; n < 250; n += 1) server.bobWrites();
    await oldestRequest("newest", "answer");
    expect(messagesOnTheScreen()).toEqual([1]);
    await oldestRequest("after 1", "answer");
    await oldestRequest("after 201", "answer");
    expect(messagesOnTheScreen()).toEqual(oneTo(251));
    expect(live.status()).toBe("live");
  });

  it("a server from before that counts up from the first message, and the page follows it to the end", async () => {
    await openTheChatWhileLive(450, 450);
    server.isOld = true;
    await oldestRequest("newest", "answer");
    expect(messagesOnTheScreen()).toEqual(oneTo(200));
    await oldestRequest("after 200", "answer");
    await oldestRequest("after 400", "answer");
    expect(messagesOnTheScreen()).toEqual(oneTo(450));
    expect(asksWaiting()).toEqual([]);
    expect(isThere(START_OF_CHAT)).toBe(true);
    expect(olderButton()).toBeNull();
  });
});

describe("more than one page of messages came while the connection was down", () => {
  it("they are all there once it is back", async () => {
    await openTheChatWhileLive(1);
    await oldestRequest("newest", "answer");
    await connectionDrops();
    server.waiting.splice(0);
    for (let n = 0; n < 450; n += 1) server.bobWrites();
    await wait(RECONNECT_MS);
    await connectionOpens();
    await oldestRequest("after 1", "answer");
    await oldestRequest("after 201", "answer");
    await oldestRequest("after 401", "answer");
    expect(live.status()).toBe("live");
    expect(messagesOnTheScreen()).toEqual(oneTo(451));
  });
});

describe("the messages before the first one on the screen", () => {
  const openALongChat = async (stored = 2001): Promise<void> => {
    await openTheChatWhileLive(stored, stored);
    await oldestRequest("newest", "answer");
    expect(server.waiting).toEqual([]);
  };

  it("a request that fails leaves the chat as it is and says so, and the button asks again", async () => {
    await openALongChat();
    expect(isThere(START_OF_CHAT)).toBe(false);
    await press(olderButton());
    expect(isThere(LOADING_OLDER)).toBe(true);
    expect(olderButton()).toBeNull();
    await oldestRequest("before 1802", "fail");
    expect(messagesOnTheScreen()).toEqual(between(1802, 2001));
    expect(isThere(NOT_LOADED)).toBe(true);
    expect(signIsUp()).toBe(false);
    expect(live.status()).toBe("live");

    await press(olderButton());
    expect(isThere(NOT_LOADED)).toBe(false);
    await oldestRequest("before 1802", "answer");
    expect(messagesOnTheScreen()).toEqual(between(1602, 2001));
    expect(olderButton()).not.toBeNull();
    expect(isThere(NOT_LOADED)).toBe(false);
  });

  it("the keyboard keeps its place when a page comes, when it fails, and when nothing older is left", async () => {
    await openALongChat(450);
    const row = () => olderButton()?.closest("li") ?? null;
    const theRow = row();
    await press(olderButton());
    expect(document.activeElement).toBe(theRow);
    await oldestRequest("before 251", "fail");
    expect(document.activeElement).toBe(olderButton());
    await press(olderButton());
    await oldestRequest("before 251", "answer");
    expect(document.activeElement).toBe(olderButton());
    await press(olderButton());
    await oldestRequest("before 51", "answer");
    expect(messagesOnTheScreen()).toEqual(oneTo(450));
    expect(olderButton()).toBeNull();
    expect(isThere(START_OF_CHAT)).toBe(true);
    expect(document.activeElement).toBe(screen.getByRole("list", { name: "Messages" }));
  });

  it("the focus stays in the text field when you went there while the page was loading", async () => {
    await openALongChat();
    await press(olderButton());
    const field = screen.getByRole("textbox", { name: "Message" });
    field.focus();
    await oldestRequest("before 1802", "answer");
    expect(document.activeElement).toBe(field);
  });

  it("the focus stays in the text field when you went there between two pages of the opening", async () => {
    await openTheChatWhileLive(1000, 550);
    await oldestRequest("newest", "answer");
    const row = screen.getByText(LOADING_OLDER).closest("li");
    row?.focus();
    await oldestRequest("before 801", "answer");
    expect(document.activeElement).toBe(row);
    const field = screen.getByRole("textbox", { name: "Message" });
    field.focus();
    await oldestRequest("before 601", "answer");
    expect(olderButton()).not.toBeNull();
    expect(document.activeElement).toBe(field);
  });

  it("less than one screen above asks for one page, and only a friend's message raises New messages", async () => {
    await openALongChat();
    await theReaderIsAt(500);
    expect(server.waiting).toEqual([]);
    await theReaderIsAt(499);
    await theReaderIsAt(300);
    expect(asksWaiting()).toEqual(["before 1802"]);
    await oldestRequest("before 1802", "answer");
    expect(messagesOnTheScreen()).toEqual(between(1602, 2001));
    expect(screen.queryByRole("button", { name: "New messages" })).toBeNull();
    await bobWritesOverTheLiveConnection();
    expect(screen.queryByRole("button", { name: "New messages" })).not.toBeNull();
  });

  it("scrolling doesn't ask again by itself after a request that failed", async () => {
    await openALongChat();
    await theReaderIsAt(300);
    await oldestRequest("before 1802", "fail");
    await theReaderIsAt(200);
    expect(server.waiting).toEqual([]);
    expect(isThere(NOT_LOADED)).toBe(true);
  });

  it("an answer from a server that can't look back is a failure, not the start of the chat", async () => {
    await openALongChat();
    await press(olderButton());
    server.isOld = true;
    await oldestRequest("before 1802", "answer");
    expect(messagesOnTheScreen()).toEqual(between(1802, 2001));
    expect(isThere(NOT_LOADED)).toBe(true);
    expect(isThere(START_OF_CHAT)).toBe(false);
  });
});

describe("the second page is refused with an error the page doesn't retry", () => {
  let shown: number[] = [];

  it("the first page is there, and no sign", async () => {
    await openTheChatWhileLive(450);
    await oldestRequest("newest", "answer");
    await oldestRequest("before 251", "refuse");
    await everythingWorksForTenMinutes();
    shown = messagesOnTheScreen();
    expect(shown.slice(-200)).toEqual(between(251, 450));
    expect(signIsUp()).toBe(false);
  });

  it("every stored message is on the screen", () => {
    expect(shown).toEqual(oneTo(450));
  });
});

describe("a chat that doesn't exist is opened", () => {
  it("says so, and the live connection stays up", async () => {
    await openTheChatWhileLive(0);
    await oldestRequest("newest", "noSuchChat");
    expect(document.body.textContent).toContain("No such chat.");
    expect(live.status()).toBe("live");
  });
});

describe("a request from before the reconnect fails after it", () => {
  let signAfterTenMinutes = false;

  it("the connection is back, and every message is there", async () => {
    await openTheChatWhileLive(1);
    await oldestRequest("newest", "answer");
    await connectionDrops();
    expect(asksWaiting()).toEqual(["after 1"]);
    const [hangs] = server.waiting.splice(0);

    await wait(RECONNECT_MS);
    await connectionOpens();
    await oldestRequest("after 1", "answer");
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
    await oldestRequest("newest", "answer");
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
    await oldestRequest("newest", "answer");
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
    await oldestRequest("newest", "answer");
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
    await oldestRequest("newest", "answer");
    expect(bubblesWith("an idea")).toEqual([NOT_SENT]);
  });

  it("is there once, with a tick, when the answer came after you left", async () => {
    await openAnEmptyChat();
    await anaSends("an idea");
    await leaveTheChat();
    await sendRequest(0, "answer");
    await openTheChat();
    await oldestRequest("newest", "answer");
    expect(bubblesWith("an idea")).toEqual(["a tick"]);
  });

  it("is never shown as unsent when only its answer was lost", async () => {
    await openAnEmptyChat();
    await anaSends("an idea");
    await sendRequest(0, "arrive");
    for (let n = 0; n < PAGE; n += 1) server.bobWrites();
    await leaveTheChat();
    await sendRequest(0, "fail");

    await openTheChat();
    expect(bubblesWith("an idea")).toEqual([]);
    await oldestRequest("newest", "answer");
    expect(messagesOnTheScreen()).toEqual(between(3, PAGE + 2));
    expect(bubblesWith("an idea")).toEqual([]);
    await oldestRequest("before 3", "answer");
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
    await oldestRequest("newest", "answer");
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
