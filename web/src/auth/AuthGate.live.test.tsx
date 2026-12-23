// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { createElement, useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { configureAuth, getAuthClient } from "../../vendor/ward/ward-auth-react.js";
import { refreshConversations, useConversations, useLiveChats } from "../chats/conversations";
import { live } from "../live";
import { AuthGate } from "./AuthGate";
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
    setTimeout(() => this.onopen?.(), 0);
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
/** How many more requests to a path the server refuses with a 401. */
let refusals: Record<string, number>;
/** The requests to these paths get no answer. */
let lost: string[];
let requests: string[];
/** Every chat list the page has shown, with the account it took itself for. */
let shown: string[];

function group(title: string) {
  return { id: title, kind: "group", title, members: [], lastMessage: null, unreadCount: 0 };
}

beforeEach(() => {
  account = "ana";
  sockets = [];
  refusals = {};
  lost = [];
  requests = [];
  shown = [];
  vi.useFakeTimers();
  vi.stubGlobal("WebSocket", FakeSocket);
  vi.stubGlobal("fetch", async (url: string) => {
    requests.push(url);
    if (lost.some((end) => url.endsWith(end))) throw new TypeError("Failed to fetch");
    const path = Object.keys(refusals).find((end) => url.endsWith(end) && (refusals[end] ?? 0) > 0);
    if (path !== undefined) {
      refusals[path] = (refusals[path] ?? 0) - 1;
      return Response.json({ error: "unauthorized", reason: "ward_unavailable" }, { status: 401 });
    }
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
  vi.useRealTimers();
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
