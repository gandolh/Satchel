// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement, useEffect, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { base64UrlToBytes } from "../../vendor/push/push.js";
import { configureAuth, getAuthClient } from "../../vendor/ward/ward-auth-react.js";
import { ChatList } from "../chats/ChatList";
import { refreshConversations, useConversations, useLiveChats } from "../chats/conversations";
import { live } from "../live";
import { NewChat } from "../people/NewChat";
import { SignInMethods } from "../settings/SignInMethods";
import { drafts } from "../thread/drafts";
import { ThreadScreen } from "../thread/ThreadScreen";
import { unsent } from "../thread/unsent";
import { setUpAuth } from "../ward";
import { AuthGate, SignOutButton } from "./AuthGate";
import { useMe } from "./session";

class FakeSocket {
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;
  onerror: (() => void) | null = null;
  closed = false;
  readonly account = account;
  constructor() {
    sockets.push(this);
    setTimeout(() => (socketsOpen ? this.onopen?.() : this.onclose?.({ code: 1006 })), 0);
  }
  close(): void {
    this.closed = true;
  }
  tell(title: string): void {
    this.onmessage?.({ data: JSON.stringify({ type: "conversation", conversation: group(title) }) });
  }
}

let account: string | null;
let sockets: FakeSocket[];
/** False: every new connection fails, as behind a proxy that lets only plain requests through. */
let socketsOpen: boolean;
/** How many more requests to a path the server refuses, with the status in `refusedBy`. */
let refusals: Record<string, number>;
let refusedBy: number;
/** The requests to these paths get no answer. */
let lost: string[];
let requests: string[];
/** The requests to these paths wait until `release()`. */
let held: string[];
let release: () => void;
/** What the server stored, with the account whose cookie the request had. */
let writes: string[];
/** Every chat list the page has shown, with the account it took itself for. */
let shown: string[];

function group(title: string) {
  return { id: title, kind: "group", title, members: [], lastMessage: null, unreadCount: 0 };
}

/** The chat that both accounts are in, with one message of a friend. */
const CHAT = "shared";

function thread() {
  const members = [String(account), "friend"].map((id) => ({ id, displayName: id, seenUpTo: 0, seenAt: null }));
  const sentAt = "2026-12-25T08:00:00.000Z";
  const clientId = "00000000-0000-4000-8000-000000000001";
  const text = `${account}'s message`;
  const message = { seq: 1, conversationId: CHAT, sender: "friend", clientId, text, sentAt };
  return { conversation: { ...group(`${account}'s chat`), id: CHAT, members }, messages: [message], latestSeq: 1 };
}

function chatRoute(url: string, init: RequestInit): Response | undefined {
  const [, route] = /\/conversations\/shared\/(messages|seen)/.exec(url) ?? [];
  if (route === undefined) return undefined;
  if (init.method === "GET") return Response.json(thread());
  const body = JSON.parse(String(init.body)) as { text?: string; upTo?: number; clientId?: string };
  writes.push(`${account}: ${body.text ?? `seen up to ${body.upTo}`}`);
  if (route === "seen") return Response.json({ seenUpTo: body.upTo });
  const { sentAt } = thread().messages[0] ?? {};
  const message = { seq: 2, conversationId: CHAT, sender: account, clientId: body.clientId, text: body.text, sentAt };
  return Response.json({ message }, { status: 201 });
}

beforeEach(() => {
  account = "ana";
  sockets = [];
  socketsOpen = true;
  held = [];
  const opened = Promise.withResolvers<void>();
  release = opened.resolve;
  writes = [];
  refusals = {};
  refusedBy = 401;
  lost = [];
  requests = [];
  shown = [];
  vi.useFakeTimers();
  vi.stubGlobal("WebSocket", FakeSocket);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe(): void {}
      disconnect(): void {}
    },
  );
  // jsdom has no animations.
  Object.defineProperty(Element.prototype, "getAnimations", { configurable: true, value: () => [] });
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    requests.push(url);
    if (held.some((end) => url.endsWith(end))) await opened.promise;
    if (lost.some((end) => url.endsWith(end))) throw new TypeError("Failed to fetch");
    const path = Object.keys(refusals).find((end) => url.endsWith(end) && (refusals[end] ?? 0) > 0);
    if (path !== undefined) {
      refusals[path] = (refusals[path] ?? 0) - 1;
      return Response.json({ error: "unauthorized", reason: "ward_unavailable" }, { status: refusedBy });
    }
    const chat = chatRoute(url, init);
    if (chat !== undefined) return chat;
    if (init.method === "POST") {
      writes.push(`${account}: ${url.slice(url.lastIndexOf("/") + 1)}`);
      if (url.endsWith("/logout")) return new Response(null, { status: 204 });
      if (url.endsWith("/conversations")) return Response.json({ conversation: group("Dan") }, { status: 201 });
    }
    if (url.endsWith("/people")) return Response.json({ people: [{ subject: "dan", displayName: "Dan" }] });
    if (url.endsWith("/conversations")) return Response.json({ conversations: [group(`${account}'s chat`)] });
    if (url.endsWith("/me")) return Response.json({ subject: account, displayName: account, inboxId: null });
    const user = account && { id: account, username: account, hasPassword: true };
    const ward = { enabled: false, linked: false };
    return Response.json({ user, session: user && { origin: "local" }, ward });
  });
  configureAuth({ basePath: "/auth" });
});
afterEach(() => {
  cleanup();
  live.stop();
  drafts.signOut();
  Reflect.deleteProperty(Element.prototype, "getAnimations");
  Reflect.deleteProperty(navigator, "serviceWorker");
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function Chats() {
  const { conversations } = useConversations();
  const { subject } = useMe();
  useLiveChats();
  useEffect(() => void refreshConversations(), []);
  const titles = (conversations ?? []).map((chat) => chat.title).join();
  useEffect(() => void shown.push(`${subject} sees ${titles}`), [subject, titles]);
  return createElement("p", null, `Chats: ${titles}`);
}

const pass = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

async function openChats(): Promise<void> {
  render(createElement(AuthGate, null, createElement(Chats)));
  await pass();
  await pass();
  screen.getByText(`Chats: ${account}'s chat`);
  expect(live.connected()).toBe(true);
}

const paths = () => [...new Set(requests.map((url) => new URL(url, "http://localhost").pathname))];
const questions = () => requests.filter((url) => url.endsWith("/me"));
const ACCOUNT = "/satchel-api/api/me";
const CHATS = "/satchel-api/api/conversations";
const MESSAGES = `${CHATS}/${CHAT}/messages`;

async function thePageIs(state: "hidden" | "visible"): Promise<void> {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);
  await act(async () => void document.dispatchEvent(new Event("visibilitychange")));
}

/** The browser stops the page for an hour: its clock goes on, and nothing in it runs. */
async function sleepsForAnHour(): Promise<void> {
  await thePageIs("hidden");
  vi.setSystemTime(Date.now() + 3_600_000);
  requests = [];
}

const focus = () => act(async () => void window.dispatchEvent(new Event("focus")));

async function wakes(): Promise<void> {
  await thePageIs("visible");
  await focus();
}

/** The list and an open chat, as on a wide screen. */
async function openTheChat(): Promise<void> {
  render(createElement(AuthGate, null, createElement(ChatList), createElement(ThreadScreen, { conversationId: CHAT })));
  await pass();
  await pass();
  screen.getByText("ana's message");
  expect(live.connected()).toBe(true);
  expect(writes).toEqual(["ana: seen up to 1"]);
  writes = [];
}

async function send(text: string): Promise<void> {
  fireEvent.change(screen.getByRole("textbox", { name: "Message" }), { target: { value: text } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Send" })));
}

const PUSH_KEY = `B${"A".repeat(86)}`;

/** The device has notifications. What comes back says whether it still does. `unsubscribing` holds their end back. */
function withNotifications(unsubscribing?: Promise<void>): () => boolean {
  let subscribed = true;
  const subscription = {
    options: { applicationServerKey: base64UrlToBytes(PUSH_KEY).buffer },
    toJSON: () => ({ endpoint: "https://push.example/this-device", keys: { p256dh: "key", auth: "auth" } }),
    unsubscribe: async () => {
      await unsubscribing;
      return !(subscribed = false);
    },
  };
  const registration = {
    scope: location.href,
    active: {},
    getNotifications: async () => [],
    pushManager: {
      getSubscription: async () => (subscribed ? subscription : null),
      subscribe: async () => ((subscribed = true), subscription),
    },
  };
  const serviceWorker = { getRegistration: async () => registration };
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: serviceWorker });
  vi.stubGlobal("Notification", { permission: "granted" });
  return () => subscribed;
}

describe("the live connection of an account", () => {
  it("ends when another account takes over the tab, which opens its own", async () => {
    await openChats();

    account = "bo";
    await act(async () => void (await getAuthClient().refresh()));
    await pass();
    await pass();

    const [anas, bos] = sockets;
    expect(anas?.closed).toBe(true);
    await act(async () => anas?.tell("Ana's new chat"));
    screen.getByText("Chats: bo's chat");
    expect(bos?.account).toBe("bo");
    await act(async () => bos?.tell("Bo's new chat"));
    expect(screen.getByText(/^Chats: /).textContent).toContain("Bo's new chat");
  });

  it("comes back after a refused request when the session still lives", async () => {
    await openChats();
    refusals["/conversations"] = 1;
    await act(() => refreshConversations());
    expect(live.connected()).toBe(false);

    await pass(2_000);

    expect(live.connected()).toBe(true);
    expect(sockets).toHaveLength(2);
    expect(sockets[0]?.closed).toBe(true);
  });

  it("is tried again ever more slowly while the server refuses the list and calls the session alive", async () => {
    await openChats();
    refusals["/conversations"] = Infinity;
    await act(() => refreshConversations());

    await pass(60_000);

    expect(live.connected()).toBe(false);
    expect(sockets.length).toBeGreaterThan(3);
    expect(sockets.length).toBeLessThan(10);
  });

  it("stays off after a refused request when the session is over", async () => {
    await openChats();
    account = null;
    refusals["/conversations"] = 1;
    await act(() => refreshConversations());
    await pass(60_000);

    screen.getByRole("button", { name: "Sign in" });
    expect(sockets).toHaveLength(1);
    expect(sockets[0]?.closed).toBe(true);
  });
});

describe("a tab whose live connection opens again", () => {
  const breaks = () => act(async () => sockets.at(-1)?.onclose?.({ code: 1006 }));

  it("goes over to the account that signed in meanwhile, and never shows its chats as the first one's", async () => {
    await openChats();
    account = "bo";
    await breaks();
    await pass(2_000);
    await pass(2_000);

    screen.getByText("Chats: bo's chat");
    expect(shown).not.toContain("ana sees bo's chat");
    expect(live.connected()).toBe(true);
    expect(sockets.at(-1)?.account).toBe("bo");
  });

  it("shows the sign-in page when nobody is signed in any more", async () => {
    await openChats();
    account = null;
    refusals["/me"] = Infinity;
    await breaks();
    await pass(2_000);
    await pass();
    expect(screen.queryByRole("button", { name: "Sign in" })).not.toBeNull();
  });

  it("asks once for each opening, and nothing while it holds", async () => {
    await openChats();
    await breaks();
    requests = [];
    await pass(2_000);
    await pass(5 * 60_000);
    expect(live.connected()).toBe(true);
    expect(requests.filter((url) => url.endsWith("/me"))).toHaveLength(1);
  });

  it("leaves the open chats on the screen while the question gets no answer, and goes on after it does", async () => {
    await openChats();
    lost = ["/me", "/auth/session"];
    await breaks();
    await pass(20_000);
    screen.getByText("Chats: ana's chat");
    expect(live.connected()).toBe(false);

    lost = [];
    await pass(30_000);
    screen.getByText("Chats: ana's chat");
    expect(live.connected()).toBe(true);
  });
});

describe("a tab that wakes up", () => {
  it.each([
    { first: "is shown", wake: wakes },
    { first: "has the focus", wake: () => focus().then(wakes) },
  ])("asks only for the account, and then goes over to the other person, when it first $first", async ({ wake }) => {
    await openTheChat();
    await sleepsForAnHour();
    account = "bo";
    held = ["/me"];
    await wake();
    await send("for a friend of Ana");
    await pass(9_000);

    expect(paths()).toEqual([ACCOUNT]);
    screen.getByText("ana's message");
    screen.getByText("Sending…");

    release();
    await pass();
    await pass();
    await pass();
    screen.getByText("bo's message");
    expect(screen.queryByText("ana's message")).toBeNull();
    await pass(60_000);
    expect(writes).toEqual(["bo: seen up to 1"]);
    const kept: unknown[] = [];
    unsent.follow("ana", CHAT, (action) => kept.push(action))();
    expect(kept).toEqual([
      { type: "unsentKept", pending: [expect.objectContaining({ text: "for a friend of Ana", status: "failed" })] },
    ]);
  });

  it("goes on where it was when it is still the same person, and the text goes out once", async () => {
    await openTheChat();
    await sleepsForAnHour();
    held = ["/me"];
    await wakes();
    await send("back again");
    await pass(3_000);
    expect(paths()).toEqual([ACCOUNT]);
    expect(writes).toEqual([]);

    release();
    await pass();
    await pass();
    expect(writes.filter((write) => write.includes("back again"))).toEqual(["ana: back again"]);
    expect(live.connected()).toBe(true);
  });

  it("polls after one question when no live connection can be had", async () => {
    await openTheChat();
    await sleepsForAnHour();
    socketsOpen = false;
    await wakes();
    await pass(60_000);

    expect(live.connected()).toBe(false);
    expect(questions()).toHaveLength(1);
    expect(requests[0]).toBe(ACCOUNT);
    expect(requests.filter((url) => url.endsWith(CHATS)).length).toBeGreaterThanOrEqual(6);
    expect(requests.filter((url) => url.includes(MESSAGES)).length).toBeGreaterThanOrEqual(20);
    expect(screen.queryByText("Can’t reach Satchel. Trying again.")).toBeNull();
  });

  it("asks again after a question that got no answer, and says so meanwhile", async () => {
    await openTheChat();
    await sleepsForAnHour();
    socketsOpen = false;
    lost = ["/me"];
    await wakes();
    await send("a moment later");
    await pass(7_000);

    expect(paths()).toEqual([ACCOUNT]);
    expect(questions().length).toBeGreaterThan(1);
    screen.getByText("Can’t reach Satchel. Trying again.");
    screen.getByText("Not sent. Tap to retry");

    lost = [];
    requests = [];
    await pass(10_000);
    expect(questions()).toHaveLength(1);
    expect(paths()).toEqual([ACCOUNT, MESSAGES, CHATS]);
    expect(screen.queryByText("Can’t reach Satchel. Trying again.")).toBeNull();
  });

  it("doesn't take a refused question for a refused text", async () => {
    await openTheChat();
    await sleepsForAnHour();
    socketsOpen = false;
    refusedBy = 403;
    refusals["/me"] = Infinity;
    await wakes();
    await send("try me again");
    await pass();

    screen.getByText("Not sent. Tap to retry");
    expect(writes).toEqual([]);
  });
});

describe("a tab in sight while somebody else signs in", () => {
  // The server's rule for the account a request names. Everybody signed in with Ward.
  beforeEach(() => {
    const server = fetch as (url: string, init: RequestInit) => Promise<Response>;
    vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
      const named = new Headers(init.headers).get("x-satchel-account");
      if (named !== null && named !== account) {
        requests.push(url);
        return Response.json({ error: { code: "other_account", message: "Not theirs." } }, { status: 409 });
      }
      const answer = await server(url, init);
      if (!url.endsWith("/auth/session")) return answer;
      const user = { id: account, username: account, hasPassword: true };
      return Response.json({ user, session: { origin: "ward" }, ward: { enabled: true, linked: true } });
    });
  });

  const goesOver = async () => {
    for (let turn = 0; turn < 4; turn += 1) await pass();
  };

  it("stores no text of this page under their name, and keeps it for its writer, who sends it with one press", async () => {
    await openTheChat();
    account = "bo";
    await send("from Ana alone");
    await goesOver();
    screen.getByText("bo's message");
    expect(screen.queryByText("from Ana alone")).toBeNull();
    expect(writes).toEqual(["bo: seen up to 1"]);

    await send("from Bo");
    expect(writes.at(-1)).toBe("bo: from Bo");

    account = "ana";
    await act(async () => void (await getAuthClient().refresh()));
    await goesOver();
    screen.getByText("Not sent. Tap to retry");
    writes = [];
    await act(async () => fireEvent.click(screen.getByText("from Ana alone")));
    await pass(60_000);
    expect(writes).toEqual(["ana: from Ana alone"]);
    expect(screen.queryByText("Not sent. Tap to retry")).toBeNull();
  });

  it("never shows their chats as its own", async () => {
    await openChats();
    account = "bo";
    await act(() => refreshConversations());
    await goesOver();
    screen.getByText("Chats: bo's chat");
    expect(shown).not.toContain("ana sees bo's chat");
  });

  it("goes on when its own person is back before the refusal is", async () => {
    await openTheChat();
    account = "bo";
    const sent = send("wait for me");
    account = "ana";
    await sent;
    await pass(5_000);
    expect(live.connected()).toBe(true);
    screen.getByText("Not sent. Tap to retry");
    await act(async () => fireEvent.click(screen.getByText("wait for me")));
    await pass();
    expect(writes).toEqual(["ana: wait for me"]);
  });

  describe.each([
    { name: "Sign out", page: SignOutButton },
    { name: "Sign out of Ward too", page: SignInMethods },
  ])("and $name is pressed", ({ name, page }) => {
    const press = () => act(async () => fireEvent.click(screen.getByRole("button", { name })));

    async function open(): Promise<void> {
      render(createElement(AuthGate, null, createElement(page)));
      await goesOver();
      drafts.load("ana", CHAT);
      drafts.save("ana", CHAT, "half a sentence");
      requests = [];
    }

    it("ends nothing, and goes over to them", async () => {
      await open();
      account = "bo";
      await press();
      await goesOver();
      expect(writes).toEqual([]);
      expect(paths().slice(0, 2)).toEqual([ACCOUNT, "/auth/session"]);
      expect(getAuthClient().getState()).toMatchObject({ user: { id: "bo" } });
      expect(drafts.load("ana", CHAT)).toBe("half a sentence");
    });

    it("ends nothing either when the page asks again before it has gone over", async () => {
      await open();
      account = "bo";
      held = ["/auth/session"];
      await press();
      expect(paths()).toEqual([ACCOUNT, "/auth/session"]);
      held = ["/me"];
      await act(async () => void refreshConversations());
      await act(async () => void refreshConversations());
      expect(questions()).toHaveLength(2);
      await press();
      await pass(10_000);
      release();
      await goesOver();
      expect(writes).toEqual([]);
      expect(getAuthClient().getState()).toMatchObject({ user: { id: "bo" } });
    });

    it("signs this page's own person out", async () => {
      await open();
      await press();
      await pass();
      expect(writes).toEqual(["ana: logout"]);
    });

    it("signs out once after two seconds without an answer", async () => {
      await open();
      held = ["/me"];
      await press();
      await press();
      await pass(1_999);
      expect(writes).toEqual([]);
      await pass(1);
      expect(writes).toEqual(["ana: logout"]);
    });
  });
});

describe("somebody else signs in between the press and its request", () => {
  // The server's rule for the account a request names. Everybody signed in with Ward, and push is on.
  beforeEach(() => {
    const server = fetch as (url: string, init: RequestInit) => Promise<Response>;
    vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
      const named = new Headers(init.headers).get("x-satchel-account");
      if (named !== null && named !== account && !url.endsWith("/auth/session")) {
        after["a refusal"]?.();
        return Response.json({ error: { code: "other_account", message: "Not theirs." } }, { status: 409 });
      }
      const answer = await server(url, init);
      after[url.slice(url.lastIndexOf("/"))]?.();
      if (url.endsWith("/push/key")) return Response.json({ publicKey: PUSH_KEY });
      if (url.endsWith("/push/subscriptions")) return Response.json({ ok: true });
      if (!url.endsWith("/auth/session")) return answer;
      const user = { id: account, username: account, hasPassword: true };
      return Response.json({ user, session: { origin: "ward" }, ward: { enabled: true, linked: true } });
    });
    after = {};
    drawn = [];
    setUpAuth();
  });
  afterEach(() => watcher.disconnect());

  /** What happens once the server has answered a request, by the end of its path, or has refused another account's. */
  let after: Record<string, () => unknown>;
  /** Every error line the page has shown, also one that was gone again at once. */
  let drawn: string[];
  const watcher = new MutationObserver(() => {
    for (const line of screen.queryAllByRole("alert")) drawn.push(String(line.textContent));
  });

  const turns = async () => {
    for (let turn = 0; turn < 4; turn += 1) await pass();
  };

  async function open(page: ReactNode): Promise<void> {
    render(createElement(AuthGate, null, createElement(Chats), page));
    await turns();
    drafts.load("ana", CHAT);
    drafts.save("ana", CHAT, "half a sentence");
    writes = [];
    watcher.observe(document.body, { childList: true, subtree: true, characterData: true });
  }

  const press = (name: string) => act(async () => fireEvent.click(screen.getByRole("button", { name })));

  /** Bo is signed in, on his own page, and nothing on the way there read as an error. */
  function theyAreIn(): void {
    expect(writes.filter((write) => !write.endsWith("subscriptions"))).toEqual([]);
    screen.getByText("Chats: bo's chat");
    expect(drawn).toEqual([]);
    expect(drafts.load("ana", CHAT)).toBe("half a sentence");
  }

  describe.each([
    { name: "Sign out", page: SignOutButton },
    { name: "Sign out of Ward too", page: SignInMethods },
  ])("$name", ({ name, page }) => {
    it("ends nothing when they come after the question was answered", async () => {
      await open(createElement(page));
      after["/me"] = () => (account = "bo");
      await press(name);
      await turns();
      await pass(10_000);
      expect(getAuthClient().getState()).toMatchObject({ user: { id: "bo" } });
      theyAreIn();
    });

    it("ends nothing when the page goes over to them while the question has no answer", async () => {
      await open(createElement(page));
      held = ["/me"];
      await press(name);
      account = "bo";
      await act(() => refreshConversations());
      await turns();
      expect(getAuthClient().getState()).toMatchObject({ user: { id: "bo" } });
      await pass(10_000);
      release();
      await turns();
      theyAreIn();
    });
  });

  it("leaves a device without notifications after a refused sign-out, with nothing subscribed under them", async () => {
    const subscribed = withNotifications();
    await open(createElement(SignOutButton));
    after["/me"] = () => (account = "bo");
    await press("Sign out");
    await turns();
    await pass(10_000);
    theyAreIn();
    expect(subscribed()).toBe(false);
    expect(writes).toEqual([]);
  });

  it("ends nothing when the page goes over to them while the device's notifications go", async () => {
    const unsubscribing = Promise.withResolvers<void>();
    withNotifications(unsubscribing.promise);
    await open(createElement(SignOutButton));
    after["/me"] = () => (account = "bo");
    await press("Sign out");
    await turns();
    expect(getAuthClient().getState()).toMatchObject({ user: { id: "bo" } });
    unsubscribing.resolve();
    await turns();
    await pass(10_000);
    theyAreIn();
  });

  it("has the notifications on again after a refused sign-out when its own person is back", async () => {
    const subscribed = withNotifications();
    await open(createElement(SignOutButton));
    after["/subscriptions"] = () => (account = "bo");
    after["a refusal"] = () => (account = "ana");
    await press("Sign out");
    await turns();
    screen.getByText("Couldn’t sign out. Check your connection and try again.");
    expect(subscribed()).toBe(true);
    expect(writes).toEqual(["ana: subscriptions"]);
  });

  it("subscribes nothing under them when they come while a failed sign-out waits for the unsubscribing", async () => {
    const unsubscribing = Promise.withResolvers<void>();
    const subscribed = withNotifications(unsubscribing.promise);
    await open(createElement(SignOutButton));
    held = ["/me"];
    refusals["/logout"] = 1;
    refusedBy = 502;
    await press("Sign out");
    held = [];
    await pass(2_000);
    expect(refusals["/logout"]).toBe(0);

    account = "bo";
    await act(() => refreshConversations());
    await turns();
    unsubscribing.resolve();
    await turns();
    await pass(10_000);
    screen.getByText("Chats: bo's chat");
    expect(subscribed()).toBe(false);
  });

  describe("a new username", () => {
    const username = () => screen.getByRole<HTMLInputElement>("textbox", { name: "Username" });

    async function rename(): Promise<void> {
      await open(createElement(SignInMethods));
      fireEvent.change(username(), { target: { value: "anabel" } });
      account = "bo";
      await press("Change username");
      await turns();
    }

    it("is not given to them", async () => {
      await rename();
      theyAreIn();
      expect(username().value).toBe("bo");
    });

    it("is asked for again when its own person is back", async () => {
      after["a refusal"] = () => (account = "ana");
      await rename();
      expect(writes).toEqual([]);
      expect(username().value).toBe("anabel");
      screen.getByRole("alert");
      await press("Change username");
      expect(writes).toEqual(["ana: username"]);
    });
  });
});

describe("a sign-out on a device with notifications", () => {
  /** Every request with its answer still to come, by its method and the end of its path. */
  let asked: string[];
  /** How the server answers each of them, or undefined for no answer at all. A path that isn't here has its own answer. */
  let answers: Record<string, (() => Promise<Response>) | undefined>;

  const ok = async () => Response.json({ ok: true });
  const never = undefined;

  beforeEach(() => {
    asked = [];
    answers = { "DELETE subscriptions": ok, "POST subscriptions": ok };
    const server = fetch as (url: string, init: RequestInit) => Promise<Response>;
    vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
      const request = `${init.method} ${url.slice(url.lastIndexOf("/") + 1)}`;
      asked.push(request);
      if (url.endsWith("/push/key")) return Response.json({ publicKey: PUSH_KEY });
      if (!(request in answers)) return server(url, init);
      return answers[request]?.() ?? new Promise<never>(() => undefined);
    });
  });

  /** Ana's page, and the button pressed. */
  async function pressSignOut(): Promise<void> {
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Sign out" })));
  }
  async function open(): Promise<void> {
    render(createElement(AuthGate, null, createElement(SignOutButton)));
    for (let turn = 0; turn < 4; turn += 1) await pass();
    asked = [];
  }
  const signOuts = () => asked.filter((request) => request === "POST logout").length;
  const after = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

  it("asks, takes the notifications away and signs out, in that order, when everything answers", async () => {
    const subscribed = withNotifications();
    await open();
    await pressSignOut();
    await pass();
    expect(asked).toEqual(["GET me", "DELETE subscriptions", "POST logout"]);
    expect(subscribed()).toBe(false);
  });

  it("goes two seconds after the press, once, when nothing answers", async () => {
    const subscribed = withNotifications();
    await open();
    answers = { "GET me": never, "DELETE subscriptions": never };
    await pressSignOut();
    await pass(1_999);
    expect(asked).toEqual(["GET me"]);
    await pass(1);
    expect(signOuts()).toBe(1);
    await pass(10_000);
    expect(signOuts()).toBe(1);
    expect(subscribed()).toBe(false);
  });

  it("goes two seconds after the press when the question took one of them and the delete has no answer", async () => {
    withNotifications();
    await open();
    answers = {
      "GET me": () => after(1_000).then(() => Response.json({ subject: "ana", displayName: "ana", inboxId: null })),
      "DELETE subscriptions": never,
    };
    await pressSignOut();
    await pass(1_999);
    expect(asked).toEqual(["GET me", "DELETE subscriptions"]);
    await pass(1);
    expect(asked).toEqual(["GET me", "DELETE subscriptions", "POST logout"]);
  });

  it("has them on again after a sign-out that failed, also when the browser was slow to end them", async () => {
    const subscribed = withNotifications(after(3_500));
    await open();
    answers = { ...answers, "GET me": never, "POST logout": async () => new Response(null, { status: 502 }) };
    await pressSignOut();
    delete answers["GET me"];
    await pass(2_000);
    expect(signOuts()).toBe(1);
    screen.getByText("Couldn’t sign out. Check your connection and try again.");

    await pass(10_000);
    expect(subscribed()).toBe(true);
    expect(asked.at(-1)).toBe("POST subscriptions");
    expect(screen.queryByText("Notifications are off on this device now.")).toBeNull();
  });
});

describe("a tab that is away in the background", () => {
  /** What the woken tab asks for while the answer to the account question is on its way. */
  async function wakesUnderAnother(name: string): Promise<string[]> {
    account = name;
    held = ["/me"];
    requests = [];
    await wakes();
    await pass(9_000);
    return paths();
  }

  it("asks first when it went over to another account there, whose requests were answered there too", async () => {
    await openChats();
    await thePageIs("hidden");
    account = "bo";
    await act(async () => void (await getAuthClient().refresh()));
    await pass();
    await pass();
    await act(() => refreshConversations());
    screen.getByText("Chats: bo's chat");

    vi.setSystemTime(Date.now() + 3_600_000);
    expect(await wakesUnderAnother("cy")).toEqual([ACCOUNT]);
    release();
    await pass();
    await pass();
    screen.getByText("Chats: cy's chat");
    expect(shown).not.toContain("bo sees cy's chat");
  });

  it("asks first when it was loaded there, whose request was answered there too", async () => {
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    vi.resetModules();
    const ward = await import("../ward");
    const { getAuthClient: client } = await import("../../vendor/ward/ward-auth-react.js");
    const { listConversations } = await import("../api");
    const page = (await import("../live")).live;
    ward.setUpAuth();
    await client().refresh();
    page.stop("ana");
    page.start();
    await listConversations();
    expect(paths().slice(-2)).toEqual([ACCOUNT, CHATS]);

    vi.setSystemTime(Date.now() + 3_600_000);
    account = "bo";
    requests = [];
    await thePageIs("visible");
    const list = listConversations();
    await expect(list).rejects.toMatchObject({ name: "SignedOut" });
    expect(paths()).toEqual([ACCOUNT, "/satchel-api/auth/session"]);
    page.stop();
  });

  it("asks first when the clock was set back meanwhile", async () => {
    await openChats();
    await thePageIs("hidden");
    await pass(3_600_000);
    vi.setSystemTime(Date.now() - 3_600_000);
    expect(await wakesUnderAnother("bo")).toEqual([ACCOUNT]);
  });
});

describe("a tab where the chats weren't opened yet", () => {
  async function open(page: ReactNode) {
    const { rerender } = render(createElement(AuthGate, null, page));
    await pass();
    await pass();
    expect(live.status()).toBe("off");
    return { goTo: (next: ReactNode) => act(async () => rerender(createElement(AuthGate, null, next))) };
  }

  it("starts no chat after it was away, before the account is known", async () => {
    await open(createElement(NewChat));
    await sleepsForAnHour();
    account = "bo";
    held = ["/me"];
    await wakes();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /Dan/ })));
    await pass(9_000);
    expect(paths()).toEqual([ACCOUNT]);

    release();
    await pass();
    await pass();
    await pass(60_000);
    expect(writes).toEqual([]);
    expect(live.status()).toBe("off");
  });

  it.each([
    { after: "it was away", hour: () => sleepsForAnHour().then(wakes) },
    { after: "an hour in sight", hour: () => pass(3_600_000) },
  ])("asks first when the chats are opened after $after", async ({ hour }) => {
    const { goTo } = await open(createElement("p", null, "Settings"));
    await hour();
    requests = [];
    account = "bo";
    held = ["/me"];
    await goTo(createElement(Chats));
    await pass(9_000);
    expect(paths()).toEqual([ACCOUNT]);

    release();
    await pass();
    await pass();
    screen.getByText("Chats: bo's chat");
    expect(shown).not.toContain("ana sees bo's chat");
  });

  it("asks nothing more for a sign-in on a page that was away", async () => {
    setUpAuth();
    account = null;
    await open(createElement(Chats));
    await sleepsForAnHour();
    await wakes();
    fireEvent.change(screen.getByLabelText("Username"), { target: { value: "ana" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "a long password" } });
    account = "ana";
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Sign in" })));
    await pass();
    await pass();
    screen.getByText("Chats: ana's chat");
    expect(paths()).toEqual(["/satchel-api/auth/login", ACCOUNT, CHATS]);
    expect(questions()).toHaveLength(1);
  });
});

describe("the account's own settings on a tab that was away", () => {
  async function open(page: ReactNode): Promise<void> {
    setUpAuth();
    render(createElement(AuthGate, null, page));
    await pass();
    await pass();
    await sleepsForAnHour();
    held = ["/me"];
    await wakes();
  }

  async function rename(): Promise<void> {
    fireEvent.change(screen.getByRole("textbox", { name: "Username" }), { target: { value: "anabel" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Change username" })));
    await pass(9_000);
  }

  it("change nothing before the account is known, and nothing at all for another one", async () => {
    await open(createElement(SignInMethods));
    account = "bo";
    await rename();
    expect(paths()).toEqual([ACCOUNT]);
    screen.getByRole("button", { name: "Saving…" });

    release();
    await pass();
    await pass();
    expect(writes).toEqual([]);
    expect(screen.getByRole<HTMLInputElement>("textbox", { name: "Username" }).value).toBe("bo");
  });

  it("change once it is still the same one", async () => {
    await open(createElement(SignInMethods));
    await rename();
    release();
    await pass();
    expect(writes).toEqual(["ana: username"]);
  });

  describe.each([
    { name: "Sign out", page: SignOutButton },
    { name: "Sign out of Ward too", page: SignInMethods },
  ])("when $name is pressed there", ({ name, page }) => {
    /** The requests that delete a device's notifications on the server. */
    let deletes: string[];

    // Everybody signed in with Ward.
    beforeEach(() => {
      deletes = [];
      const server = fetch as (url: string, init: RequestInit) => Promise<Response>;
      vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
        if (init.method === "DELETE") deletes.push(url);
        const answer = await server(url, init);
        if (url.endsWith("/ward/logout")) return Response.json({ url: null });
        if (!url.endsWith("/auth/session") || account === null) return answer;
        const user = { id: account, username: account, hasPassword: true };
        return Response.json({ user, session: { origin: "ward" }, ward: { enabled: true, linked: true } });
      });
    });
    const press = () => act(async () => fireEvent.click(screen.getByRole("button", { name })));

    /** The tab is back after an hour, and a request of it waits for the question whose account this is. */
    async function openInDoubt(): Promise<void> {
      await open(createElement(page));
      await act(async () => void refreshConversations());
      expect(questions()).toHaveLength(1);
      writes = [];
    }

    it("lets a sign-out go after two seconds without an answer, and asks no second question", async () => {
      await openInDoubt();
      await press();
      await pass(1_999);
      expect(writes).toEqual([]);
      expect(questions()).toHaveLength(1);
      await pass(1);
      expect(writes).toEqual(["ana: logout"]);
      screen.getByRole("button", { name: "Sign in" });
    });

    it("ends nothing when the answer is another account, and goes over to them", async () => {
      const subscribed = withNotifications();
      await openInDoubt();
      account = "bo";
      await press();
      await pass(1_000);
      expect(writes).toEqual([]);

      release();
      await pass();
      await pass();
      await pass(10_000);
      expect(writes.filter((write) => write.endsWith("logout"))).toEqual([]);
      expect(getAuthClient().getState()).toMatchObject({ user: { id: "bo" } });
      screen.getByRole("button", { name });
      expect(subscribed()).toBe(true);
      expect(deletes).toEqual([]);
    });

    it("signs out as soon as the answer is the same account", async () => {
      await openInDoubt();
      await press();
      await pass(1_000);
      expect(writes).toEqual([]);

      release();
      await pass();
      await pass();
      expect(writes).toEqual(["ana: logout"]);
      screen.getByRole("button", { name: "Sign in" });
    });

    it("signs out when the question fails, also on a page that has gone over before", async () => {
      await openInDoubt();
      account = "bo";
      await press();
      release();
      await pass();
      await pass();

      await sleepsForAnHour();
      lost = ["/me"];
      await wakes();
      writes = [];
      await press();
      await pass();
      expect(writes).toEqual(["bo: logout"]);
    });
  });
});

describe("a start where the account check is refused and the session lives", () => {
  const start = () => render(createElement(AuthGate, null, createElement(Chats)));

  it("draws the chats when the refusal was for a moment", async () => {
    refusals["/me"] = 1;
    start();
    await pass();
    await pass();
    expect(screen.queryByText("Chats: ana's chat")).not.toBeNull();
  });

  it("says so while it goes on, and draws the chats once it is over", async () => {
    refusals["/me"] = Infinity;
    start();
    await pass();
    await pass();
    screen.getByRole("button", { name: "Try again" });

    refusals = {};
    await pass(10_000);
    await pass();
    expect(screen.queryByText("Chats: ana's chat")).not.toBeNull();
  });
});
