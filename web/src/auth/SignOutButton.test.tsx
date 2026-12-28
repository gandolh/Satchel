// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { configureAuth, getAuthClient } from "../../vendor/ward/ward-auth-react.js";
import { base64UrlToBytes } from "../../vendor/push/push.js";
import { drafts } from "../thread/drafts";
import { SignOutButton } from "./AuthGate";

const NO_WARD = { enabled: false, linked: false };

/** Whether the device still shows a notification of a chat. */
let notified: boolean;

beforeAll(() => configureAuth({ basePath: "/auth" }));
beforeEach(() => {
  notified = true;
  const notification = { tag: "c1", close: () => void (notified = false) };
  const getRegistration = async () => ({
    scope: location.href,
    getNotifications: async () => [notification],
    pushManager: { getSubscription: async () => null },
  });
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { getRegistration } });
});
afterEach(() => {
  Reflect.deleteProperty(navigator, "serviceWorker");
  cleanup();
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

async function pressSignOut(status: number) {
  const fetch = vi.fn(async () => Response.json(status === 200 ? {} : { error: "internal" }, { status }));
  vi.stubGlobal("fetch", fetch);
  drafts.save("ana", "c1", "private");
  render(createElement(SignOutButton));
  await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
  await waitFor(() => expect(fetch).toHaveBeenCalled());
  await screen.findByRole("button", { name: "Sign out" });
}

/** The answer to the sign-out is lost. The server may have ended the session all the same. */
async function pressSignOutUnanswered(session: "over" | "still on") {
  const fetch = vi.fn(async (url: string) => {
    if (url.endsWith("/auth/logout")) throw new TypeError("Failed to fetch");
    if (url.endsWith("/auth/session")) return Response.json({ user: null, session: null, ward: NO_WARD });
    return session === "over"
      ? Response.json({ error: { code: "unauthorized", message: "Sign in." } }, { status: 401 })
      : Response.json({ subject: "ana", displayName: "Ana", inboxId: null });
  });
  vi.stubGlobal("fetch", fetch);
  drafts.load("ana", "c1");
  drafts.save("ana", "c1", "private");
  sessionStorage.setItem("satchel:unsent:ana:c1", "[]");
  render(createElement(SignOutButton));
  await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
  await waitFor(() => expect(fetch.mock.calls.length).toBeGreaterThan(1));
  await screen.findByRole("button", { name: "Sign out" });
}

describe("the Sign out button", () => {
  it("deletes what wasn't sent when the answer is lost and the session is over", async () => {
    await pressSignOutUnanswered("over");
    await waitFor(() => expect(sessionStorage.getItem("satchel:unsent:ana:c1")).toBeNull());
    expect(drafts.load("ana", "c1")).toBe("");
  });

  it("keeps it when the answer is lost and the session still lives", async () => {
    await pressSignOutUnanswered("still on");
    expect(drafts.load("ana", "c1")).toBe("private");
  });

  it("takes the notifications away, so the next person doesn't read them", async () => {
    await pressSignOut(200);
    await waitFor(() => expect(notified).toBe(false));
  });

  it("takes them away when the answer is lost and the session is over, and not while it lives", async () => {
    await pressSignOutUnanswered("still on");
    expect(notified).toBe(true);
    cleanup();
    await pressSignOutUnanswered("over");
    await waitFor(() => expect(notified).toBe(false));
  });

  it("deletes the half-typed messages", async () => {
    await pressSignOut(200);
    await waitFor(() => expect(drafts.load("ana", "c1")).toBe(""));
  });

  it("keeps them when the sign-out didn't happen", async () => {
    await pressSignOut(500);
    expect(drafts.load("ana", "c1")).toBe("private");
  });
});

describe("a sign-out that fails, on a device with notifications", () => {
  const PUBLIC_KEY = `B${"A".repeat(86)}`;
  const OFF = "Notifications are off on this device now.";
  /** The device's own subscription, whether the server knows it, and what it was asked to allow. */
  let subscribed: boolean;
  let known: boolean;
  let questions: number;
  /** The requests that fail, by the end of their path, once the sign-out was tried. */
  let failing: string[];
  let sessionLives: boolean;

  beforeEach(() => {
    subscribed = true;
    known = true;
    questions = 0;
    failing = [];
    sessionLives = true;
    const endpoint = "https://push.example/this-device";
    const subscription = {
      endpoint,
      options: { applicationServerKey: base64UrlToBytes(PUBLIC_KEY).buffer },
      toJSON: () => ({ endpoint, keys: { p256dh: PUBLIC_KEY, auth: "A".repeat(22) } }),
      unsubscribe: async () => !(subscribed = false),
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
    const serviceWorker = { getRegistration: async () => registration, ready: Promise.resolve(registration) };
    Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: serviceWorker });
    vi.stubGlobal("Notification", {
      permission: "granted",
      requestPermission: async () => ((questions += 1), "granted"),
    });
    let tried = false;
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      tried ||= url.endsWith("/auth/logout");
      if (tried && failing.some((end) => url.endsWith(end))) throw new TypeError("Failed to fetch");
      if (url.endsWith("/auth/logout")) return Response.json({ error: "internal" }, { status: 502 });
      if (url.endsWith("/auth/session")) return Response.json({ user: null, session: null, ward: NO_WARD });
      if (!sessionLives && tried) {
        return Response.json({ error: { code: "unauthorized", message: "Sign in." } }, { status: 401 });
      }
      if (url.endsWith("/push/key")) return Response.json({ publicKey: PUBLIC_KEY });
      if (url.endsWith("/push/subscriptions")) {
        known = init.method === "POST";
        return Response.json({ ok: true });
      }
      return Response.json({ subject: "ana", displayName: "Ana", inboxId: null });
    });
  });

  async function press(): Promise<void> {
    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await screen.findByText("Couldn’t sign out. Check your connection and try again.");
  }
  /** Long enough for whatever still runs after the message. */
  const settled = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 20))));

  it("turns them on again, and says nothing of it", async () => {
    render(createElement(SignOutButton));
    await press();
    await waitFor(() => expect({ subscribed, known }).toEqual({ subscribed: true, known: true }));
    await settled();
    expect(screen.queryByText(OFF)).toBeNull();
    expect(questions).toBe(0);
  });

  it.each([
    { what: "the server doesn't take the device", fails: ["/push/subscriptions"] },
    { what: "nothing gets through", fails: ["/logout", "/me", "/key", "/subscriptions"] },
  ])("says that they are off when $what, until they are on again", async ({ fails }) => {
    failing = fails;
    render(createElement(SignOutButton));
    await press();
    await screen.findByText(OFF);
    expect(subscribed).toBe(false);

    await press();
    await settled();
    screen.getByText(OFF);

    subscribed = true;
    failing = [];
    await press();
    await waitFor(() => expect(screen.queryByText(OFF)).toBeNull());
    expect(known).toBe(true);
  });

  it("leaves a device without them alone", async () => {
    subscribed = false;
    known = false;
    render(createElement(SignOutButton));
    await press();
    await settled();
    expect({ subscribed, known }).toEqual({ subscribed: false, known: false });
    expect(screen.queryByText(OFF)).toBeNull();
  });

  it("leaves them on, and ends no session, when somebody else has signed in", async () => {
    let who = "ana";
    const asked: string[] = [];
    const server = fetch as (url: string, init: RequestInit) => Promise<Response>;
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      asked.push(`${init.method} ${url}`);
      if (url.endsWith("/me")) return Response.json({ subject: who, displayName: who, inboxId: null });
      if (!url.endsWith("/auth/session")) return server(url, init);
      return Response.json({ user: { id: who, username: who }, session: { origin: "password" }, ward: NO_WARD });
    });
    await getAuthClient().refresh();
    render(createElement(SignOutButton));
    who = "bo";
    asked.length = 0;
    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await settled();
    expect({ subscribed, known }).toEqual({ subscribed: true, known: true });
    expect(asked).toEqual(["GET /satchel-api/api/me", "GET /auth/session"]);
    configureAuth({ basePath: "/auth" });
  });

  it("leaves them off when the session is over all the same", async () => {
    sessionLives = false;
    render(createElement(SignOutButton));
    await press();
    await settled();
    expect({ subscribed, known }).toEqual({ subscribed: false, known: false });
    expect(screen.queryByText(OFF)).toBeNull();
  });
});
