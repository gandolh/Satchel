// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement, useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { configureAuth, getAuthClient } from "../../vendor/ward/ward-auth-react.js";
import { refreshConversations, useConversations } from "../chats/conversations";
import { setUpAuth } from "../ward";
import { AuthGate, SignOutButton } from "./AuthGate";

const ward = { enabled: false, linked: false };
let account: string | null;
/** The chat lists asked for and not yet answered. */
let lists: ((title: string) => void)[];

function group(title: string) {
  return {
    id: title,
    kind: "group",
    title,
    createdAt: "2026-12-22T08:00:00.000Z",
    members: [],
    lastMessage: null,
    unreadCount: 0,
  };
}

beforeEach(() => {
  account = "ana";
  lists = [];
  vi.stubGlobal("fetch", (url: string) => {
    if (url.endsWith("/conversations")) {
      return new Promise<Response>((resolve) => {
        lists.push((title) => resolve(Response.json({ conversations: [group(title)] })));
      });
    }
    if (url.endsWith("/me"))
      return Promise.resolve(Response.json({ subject: account, displayName: "A", inboxId: null }));
    if (url.endsWith("/auth/login")) account = "bo";
    if (url.endsWith("/auth/logout")) account = null;
    const user = account && { id: account, username: account, hasPassword: true };
    return Promise.resolve(Response.json({ user, session: user && { origin: "local" }, ward }));
  });
  configureAuth({ basePath: "/auth" });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function Titles() {
  const { conversations } = useConversations();
  useEffect(() => void refreshConversations(), []);
  return createElement("p", null, `Chats: ${(conversations ?? []).map((chat) => chat.title).join()}`);
}

const openGate = () => render(createElement(AuthGate, null, createElement(Titles)));
/** The text of a screen can be there before the effect that asks for the list has run. */
async function answer(index: number, title: string) {
  await vi.waitFor(() => expect(lists.length).toBeGreaterThan(index));
  await act(async () => lists[index]?.(title));
}

describe("another account in the same tab", () => {
  it("starts with no list, and an older account's late answer is dropped", async () => {
    openGate();
    await screen.findByText("Chats:");
    await answer(0, "Ana's chat");
    await screen.findByText("Chats: Ana's chat");
    void refreshConversations();

    await act(async () => void (await getAuthClient().logout()));
    await act(async () => void (await getAuthClient().login("bo", "password")));
    await screen.findByText("Chats:");

    await answer(1, "Ana's late chat");
    expect(screen.queryByText(/Ana/)).toBeNull();
    await answer(2, "Bo's chat");
    await screen.findByText("Chats: Bo's chat");
  });

  const ways = {
    "the session ended elsewhere and she signs in here": async () => {
      account = null;
      await getAuthClient().refresh();
      await getAuthClient().login("bo", "password");
    },
    "she signed in from another tab": async () => {
      account = "bo";
      await getAuthClient().refresh();
    },
  };

  describe.each(Object.keys(ways) as (keyof typeof ways)[])("when %s", (way) => {
    beforeEach(async () => {
      openGate();
      await screen.findByText("Chats:");
      await answer(0, "Ana's chat");
      await screen.findByText("Chats: Ana's chat");
    });

    it("shows none of the first person's chats while her own list never comes", async () => {
      await act(ways[way]);
      await vi.waitFor(() => expect(lists).toHaveLength(2));
      screen.getByText("Chats:");
    });

    it("drops the first person's answer that comes after she signed in, before she has asked for hers", async () => {
      void refreshConversations();
      const plainFetch = fetch;
      let letHerIn = () => {};
      vi.stubGlobal("fetch", (url: string) => {
        if (!url.endsWith("/me")) return plainFetch(url);
        return new Promise((resolve) => (letHerIn = () => resolve(plainFetch(url))));
      });
      await act(ways[way]);
      await screen.findByText("Loading…");

      await answer(1, "Ana's late chat");
      await act(async () => letHerIn());
      await vi.waitFor(() => expect(lists).toHaveLength(3));
      screen.getByText("Chats:");
      await answer(2, "Bo's chat");
      await screen.findByText("Chats: Bo's chat");
    });
  });
});

describe("a start without the network", () => {
  /** Which of the two checks fail: the session's, then the one for the account. */
  let down: { session: boolean; me: boolean };
  let requests: number;
  let visibility: DocumentVisibilityState;

  beforeEach(() => {
    requests = 0;
    visibility = "visible";
    vi.useFakeTimers();
    vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
    vi.stubGlobal("fetch", async (url: string) => {
      requests += 1;
      const me = url.endsWith("/me");
      if (me ? down.me : down.session) throw new TypeError("Failed to fetch");
      if (me) return Response.json({ subject: "ana", displayName: "Ana", inboxId: null });
      const user = { id: "ana", username: "ana", hasPassword: true };
      return Response.json({ user, session: { origin: "local" }, ward });
    });
    configureAuth({ basePath: "/auth" });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const pass = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
  const signals = {
    "the browser is back online": async () => {
      window.dispatchEvent(new Event("online"));
      await pass(0);
    },
    "the page is shown again": async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      await pass(0);
    },
    "10 seconds pass": () => pass(10_000),
  };

  async function openUnreachable(failing: "session" | "me") {
    down = { session: failing === "session", me: failing === "me" };
    render(createElement(AuthGate, null, createElement("p", null, "The chats")));
    await pass(0);
    screen.getByRole("button", { name: "Try again" });
  }

  describe.each(["session", "me"] as const)("when the %s check fails", (failing) => {
    it.each(Object.keys(signals) as (keyof typeof signals)[])("draws the chats once %s", async (signal) => {
      await openUnreachable(failing);
      down = { session: false, me: false };
      await signals[signal]();
      expect(screen.queryByText("The chats")).not.toBeNull();
    });

    it("keeps the screen as it is while it tries in vain", async () => {
      await openUnreachable(failing);
      const before = requests;
      await pass(10_000);
      expect(requests).toBeGreaterThan(before);
      screen.getByRole("button", { name: "Try again" });
      expect(screen.queryByText("Loading…")).toBeNull();
    });

    it("asks nothing while the page is hidden", async () => {
      await openUnreachable(failing);
      visibility = "hidden";
      const before = requests;
      for (const signal of Object.values(signals)) await signal();
      expect(requests).toBe(before);
    });
  });
});

describe("a session the server refuses while it can't ask Ward", () => {
  type Answer = "ana" | "ward_unavailable" | "ward_session_ended" | "none";
  /** What the session check says now. "none": the request fails. */
  let says: Answer;
  let checks: number;
  /** Holds the answer of every session check back until it is called. */
  let release: (() => void) | undefined;
  let held: boolean;

  beforeEach(() => {
    says = "ward_unavailable";
    checks = 0;
    held = false;
    vi.useFakeTimers();
    vi.stubGlobal("fetch", async (url: string) => {
      if (url.endsWith("/me")) return Response.json({ subject: "ana", displayName: "Ana", inboxId: null });
      const user = { id: "ana", username: "ana", hasPassword: true };
      const signedIn = { user, session: { origin: "local" }, ward };
      if (url.endsWith("/auth/login")) return Response.json(signedIn);
      checks += 1;
      const now = says;
      if (held) await new Promise<void>((resolve) => (release = resolve));
      if (now === "none") throw new TypeError("Failed to fetch");
      if (now === "ana") return Response.json(signedIn);
      return Response.json({ user: null, session: null, reason: now, ward: { enabled: true, linked: false } });
    });
    setUpAuth();
  });
  afterEach(() => void vi.useRealTimers());

  const pass = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
  const password = () => screen.getByLabelText<HTMLInputElement>("Password");
  const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

  async function openSignIn() {
    render(createElement(AuthGate, null, createElement("p", null, "The chats")));
    await pass(0);
    screen.getByRole("button", { name: "Sign in" });
  }

  it("opens the chats by itself once Ward answers again", async () => {
    await openSignIn();
    says = "ana";
    await pass(10_000);
    expect(screen.queryByText("The chats")).not.toBeNull();
  });

  it("asks at once when the browser is back online", async () => {
    await openSignIn();
    says = "ana";
    window.dispatchEvent(new Event("online"));
    await pass(0);
    expect(screen.queryByText("The chats")).not.toBeNull();
  });

  it("isn't asked about again once it is over", async () => {
    says = "ward_session_ended";
    await openSignIn();
    const before = checks;
    await pass(60_000);
    expect(checks).toBe(before);
  });

  it("keeps what is typed on the sign-in page, whatever the tries bring, and goes on trying", async () => {
    await openSignIn();
    type("Password", "half a pass");
    const field = password();
    for (const next of ["ward_unavailable", "none", "none", "ward_unavailable"] as const) {
      says = next;
      const before = checks;
      await pass(10_000);
      expect(checks).toBe(before + 1);
      expect(password()).toBe(field);
      expect(field.value).toBe("half a pass");
      screen.getByRole("button", { name: "Sign in with Ward" });
    }
  });

  it("lets somebody in whose sign-in overtakes a try", async () => {
    await openSignIn();
    held = true;
    await pass(10_000);
    type("Username", "ana");
    type("Password", "a whole password");
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await pass(0);
    says = "ward_session_ended";
    held = false;
    release?.();
    await pass(0);
    await pass(0);
    expect(screen.queryByText("The chats")).not.toBeNull();
  });
});

describe("two tries for the account at once", () => {
  it.each([
    ["the automatic one", 0, 1],
    ["the button's", 1, 0],
  ])("keeps the app open when %s fails after the other got in", async (_which, late, first) => {
    const tries: { answer: (response: Response) => void; fail: (error: Error) => void }[] = [];
    let down = true;
    vi.stubGlobal("fetch", (url: string) => {
      if (!url.endsWith("/me")) {
        const user = { id: "ana", username: "ana", hasPassword: true };
        return Promise.resolve(Response.json({ user, session: { origin: "local" }, ward }));
      }
      if (down) return Promise.reject(new TypeError("Failed to fetch"));
      return new Promise<Response>((answer, fail) => tries.push({ answer, fail }));
    });
    configureAuth({ basePath: "/auth" });
    render(createElement(AuthGate, null, createElement("p", null, "The chats")));
    await screen.findByRole("button", { name: "Try again" });

    down = false;
    await vi.waitFor(() => {
      window.dispatchEvent(new Event("online"));
      expect(tries).toHaveLength(1);
    });
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Try again" })));
    expect(tries).toHaveLength(2);

    const me = Response.json({ subject: "ana", displayName: "Ana", inboxId: null });
    await act(async () => tries[first]?.answer(me));
    await screen.findByText("The chats");
    await act(async () => tries[late]?.fail(new DOMException("timed out", "TimeoutError")));
    expect(screen.queryByText("The chats")).not.toBeNull();
  });
});

describe("push at sign-in and sign-out", () => {
  let logoutStatus: number;
  /** What the server was asked about this device and the session, in order. */
  let asked: string[];

  beforeEach(() => {
    asked = [];
    logoutStatus = 200;
    const endpoint = "https://push.example/this-device";
    const subscription = {
      endpoint,
      toJSON: () => ({ endpoint, keys: { p256dh: `B${"A".repeat(86)}`, auth: "A".repeat(22) } }),
      unsubscribe: async () => true,
    };
    const registration = { scope: location.href, pushManager: { getSubscription: async () => subscription } };
    const serviceWorker = { getRegistration: async () => registration };
    Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: serviceWorker });
    vi.stubGlobal("Notification", { permission: "granted" });
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      if (url.endsWith("/push/subscriptions")) {
        asked.push(init.method === "DELETE" ? "forget" : "rebind");
        return Response.json({ ok: true });
      }
      if (url.endsWith("/me")) return Response.json({ subject: "ana", displayName: "Ana", inboxId: null });
      if (url.endsWith("/auth/logout")) {
        asked.push("logout");
        return Response.json({ error: "internal" }, { status: logoutStatus });
      }
      const user = { id: "ana", username: "ana", hasPassword: true };
      return Response.json({ user, session: { origin: "local" }, ward });
    });
    configureAuth({ basePath: "/auth" });
  });

  afterEach(() => {
    Reflect.deleteProperty(navigator, "serviceWorker");
  });

  const press = () => act(async () => void fireEvent.click(screen.getByRole("button", { name: "Sign out" })));

  it("binds the device at a signed-in start, and forgets it before the session ends", async () => {
    render(createElement(AuthGate, null, createElement(SignOutButton)));
    await screen.findByRole("button", { name: "Sign out" });
    await vi.waitFor(() => expect(asked).toEqual(["rebind"]));
    await press();
    await vi.waitFor(() => expect(asked).toEqual(["rebind", "forget", "logout"]));
  });

  it("says so when the sign-out fails, stays signed in, and takes the line away at the next try", async () => {
    logoutStatus = 502;
    render(createElement(AuthGate, null, createElement(SignOutButton)));
    await screen.findByRole("button", { name: "Sign out" });
    await press();
    await screen.findByText("Couldn’t sign out. Check your connection and try again.");
    expect(getAuthClient().getState().status).toBe("signed_in");

    logoutStatus = 200;
    await press();
    await vi.waitFor(() => expect(getAuthClient().getState().status).toBe("signed_out"));
    expect(screen.queryByText(/Couldn’t sign out/)).toBeNull();
  });
});
