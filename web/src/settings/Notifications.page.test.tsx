// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { base64UrlToBytes } from "../../vendor/push/push.js";
import { configureAuth } from "../../vendor/ward/ward-auth-react.js";
import { SignOutButton } from "../auth/AuthGate";
import { deniedHelp, Notifications } from "./Notifications";

const PUBLIC_KEY = `B${"A".repeat(86)}`;
const ENDPOINT = "https://push.example/this-device";

/** What this browser has: its answer to the permission question, and the subscription of this device. */
let permission: NotificationPermission;
let answer: NotificationPermission;
let subscribed: boolean;
/** The server: the endpoints it knows, and which of its answers fail. */
let known: Set<string>;
let refuses: string[];

const subscription = {
  endpoint: ENDPOINT,
  options: { applicationServerKey: base64UrlToBytes(PUBLIC_KEY).buffer },
  toJSON: () => ({ endpoint: ENDPOINT, keys: { p256dh: PUBLIC_KEY, auth: "A".repeat(22) } }),
  unsubscribe: async () => {
    subscribed = false;
    return true;
  },
};
const registration = {
  scope: new URL("/", location.href).href,
  active: {},
  pushManager: {
    getSubscription: async () => (subscribed ? subscription : null),
    subscribe: async () => {
      subscribed = true;
      return subscription;
    },
  },
};

function serve(url: string, init: RequestInit): Response {
  const action = `${init.method} ${url.split("/").at(-1)}`;
  if (refuses.includes(action)) {
    const missing = action === "GET key";
    const error = { code: missing ? "not_found" : "internal", message: "The server said no." };
    return Response.json({ error }, { status: missing ? 404 : 500 });
  }
  if (action === "GET key") return Response.json({ publicKey: PUBLIC_KEY });
  const { endpoint } = JSON.parse(String(init.body)) as { endpoint: string };
  if (init.method === "DELETE") known.delete(endpoint);
  else known.add(endpoint);
  return Response.json({ ok: true });
}

beforeEach(() => {
  permission = "default";
  answer = "granted";
  subscribed = false;
  known = new Set();
  refuses = [];
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("PushManager", class {});
  vi.stubGlobal("Notification", {
    get permission() {
      return permission;
    },
    requestPermission: async () => (permission = answer),
  });
  const serviceWorker = { getRegistration: async () => registration, ready: Promise.resolve(registration) };
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: serviceWorker });
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => serve(url, init));
});
afterEach(() => {
  cleanup();
  Reflect.deleteProperty(navigator, "serviceWorker");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function alreadyOn() {
  permission = "granted";
  subscribed = true;
}

async function open() {
  render(createElement(Notifications));
  return screen.findByRole("switch");
}
const isOn = () => screen.getByRole("switch").getAttribute("aria-checked") === "true";
const tap = () => act(async () => void fireEvent.click(screen.getByRole("switch")));

describe("the notifications switch", () => {
  it("turns on after the browser's question, and the server knows the device", async () => {
    await open();
    expect(isOn()).toBe(false);
    await tap();
    await vi.waitFor(() => expect(isOn()).toBe(true));
    expect([...known]).toEqual([ENDPOINT]);
  });

  it("is on where the device is subscribed, and tells the server again", async () => {
    alreadyOn();
    await open();
    expect(isOn()).toBe(true);
    await vi.waitFor(() => expect([...known]).toEqual([ENDPOINT]));
  });

  it("reads on too when the server doesn't take the subscription again", async () => {
    alreadyOn();
    refuses = ["POST subscriptions"];
    await open();
    expect(isOn()).toBe(true);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("turns off here and on the server, and off here when the server fails", async () => {
    for (const refused of [[], ["DELETE subscriptions"]]) {
      alreadyOn();
      refuses = refused;
      await open();
      await vi.waitFor(() => expect([...known]).toEqual([ENDPOINT]));
      await tap();
      await vi.waitFor(() => expect(isOn()).toBe(false));
      expect(subscribed).toBe(false);
      expect(known.size).toBe(refused.length);
      expect(screen.queryByRole("alert")).toBeNull();
      cleanup();
    }
  });

  it("stays off with the server's reason when the device can't be saved", async () => {
    refuses = ["POST subscriptions"];
    await open();
    await tap();
    expect((await screen.findByRole("alert")).textContent).toBe("The server said no.");
    expect(isOn()).toBe(false);
    expect(subscribed).toBe(false);
  });

  it("asks for another try when the browser's question was closed without an answer", async () => {
    answer = "default";
    await open();
    await tap();
    await screen.findByText("Satchel needs your permission to notify you. Turn this on again to be asked.");
    expect(isOn()).toBe(false);
  });

  it("can't be used once notifications are blocked, and says how to allow them", async () => {
    answer = "denied";
    await open();
    await tap();
    await screen.findByText(deniedHelp(false));
    expect(screen.getByRole("switch").getAttribute("aria-disabled")).toBe("true");
    cleanup();
    await open();
    await screen.findByText(deniedHelp(false));
  });

  it("says this browser can't show notifications when it has no worker to show them", async () => {
    await open();
    const nobody = { getRegistration: async () => undefined, ready: Promise.resolve(null) };
    Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: nobody });
    await tap();
    await screen.findByText("This browser can't show notifications from Satchel.");
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("stays as you left it when a check from before that answers late", async () => {
    alreadyOn();
    await open();
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      if (init.method === "POST") await held;
      return serve(url, init);
    });
    await act(async () => void document.dispatchEvent(new Event("visibilitychange")));
    await tap();
    await vi.waitFor(() => expect(isOn()).toBe(false));
    await act(async () => {
      release();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(isOn()).toBe(false);
  });

  it("isn't there while push is off on the server", async () => {
    refuses = ["GET key"];
    render(createElement(Notifications));
    await screen.findByText("Notifications aren't set up on this Satchel server yet.");
    expect(screen.queryByRole("switch")).toBeNull();
  });
});

describe("the notifications card while the server doesn't answer", () => {
  const COULD_NOT_CHECK = "Couldn't check notifications. Try again.";
  let away: boolean;

  beforeEach(() => {
    away = true;
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) =>
      away ? new Response("", { status: 502 }) : serve(url, init),
    );
  });

  const isDisabled = () => screen.getByRole("switch").getAttribute("aria-disabled") === "true";
  const comeBack = () => act(async () => void document.dispatchEvent(new Event("visibilitychange")));

  it("says that notifications are blocked, with the switch off and shut", async () => {
    permission = "denied";
    await open();
    screen.getByText(deniedHelp(false));
    expect(isOn()).toBe(false);
    expect(isDisabled()).toBe(true);
    expect(screen.queryByText(COULD_NOT_CHECK)).toBeNull();
  });

  it.each<NotificationPermission>(["default", "granted"])(
    "has the switch off and usable on a device with no subscription (permission: %s)",
    async (given) => {
      permission = given;
      await open();
      expect(isOn()).toBe(false);
      expect(isDisabled()).toBe(false);
      expect(screen.queryByText(COULD_NOT_CHECK)).toBeNull();
      expect(screen.queryByText(deniedHelp(false))).toBeNull();
    },
  );

  it("says why it stays off when it is turned on, and turns on once the server is back", async () => {
    await open();
    await tap();
    expect((await screen.findByRole("alert")).textContent).toBe("Satchel isn't answering right now.");
    expect(isOn()).toBe(false);
    expect(subscribed).toBe(false);

    away = false;
    await tap();
    await vi.waitFor(() => expect(isOn()).toBe(true));
    expect(screen.queryByRole("alert")).toBeNull();
    expect([...known]).toEqual([ENDPOINT]);
  });

  it("can't tell for a device with a subscription, until Try again finds the server back", async () => {
    alreadyOn();
    render(createElement(Notifications));
    await screen.findByText(COULD_NOT_CHECK);
    expect(screen.queryByRole("switch")).toBeNull();
    expect(subscribed).toBe(true);

    away = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByRole("switch");
    expect(isOn()).toBe(true);
  });

  it("can't tell either when the browser doesn't say what it has", async () => {
    vi.spyOn(registration.pushManager, "getSubscription").mockRejectedValue(new DOMException("no", "AbortError"));
    render(createElement(Notifications));
    await screen.findByText(COULD_NOT_CHECK);
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("keeps a switch that was on when the server goes away", async () => {
    away = false;
    alreadyOn();
    await open();
    expect(isOn()).toBe(true);

    away = true;
    await comeBack();
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(isOn()).toBe(true);
    expect(screen.queryByText(COULD_NOT_CHECK)).toBeNull();
  });

  it("follows a block and its end while the card is open", async () => {
    away = false;
    alreadyOn();
    await open();
    expect(isOn()).toBe(true);
    away = true;

    permission = "denied";
    subscribed = false;
    await comeBack();
    await screen.findByText(deniedHelp(false));
    expect(isOn()).toBe(false);
    expect(isDisabled()).toBe(true);

    permission = "default";
    await comeBack();
    await vi.waitFor(() => expect(isDisabled()).toBe(false));
    expect(screen.queryByText(deniedHelp(false))).toBeNull();
  });

  it("doesn't call a device blocked that is allowed and subscribed again", async () => {
    permission = "denied";
    await open();
    alreadyOn();
    await comeBack();
    await screen.findByText(COULD_NOT_CHECK);
    expect(screen.queryByText(deniedHelp(false))).toBeNull();
  });

  it("doesn't count what the device said before the switch was used", async () => {
    await open();
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    const read = vi.spyOn(registration.pushManager, "getSubscription").mockImplementationOnce(async () => {
      await held;
      return null;
    });
    await comeBack();
    await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(1));

    away = false;
    await tap();
    await vi.waitFor(() => expect(isOn()).toBe(true));
    await act(async () => {
      release();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(isOn()).toBe(true);
  });
});

describe("the notifications card on a phone with no network", () => {
  let offline: boolean;

  beforeEach(() => {
    offline = false;
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      if (offline) throw new TypeError("Failed to fetch");
      return serve(url, init);
    });
  });

  it("says that Satchel can't be reached when it is turned on, and stays off", async () => {
    await open();
    offline = true;
    await tap();
    expect((await screen.findByRole("alert")).textContent).toBe("Satchel can't be reached. Check your connection.");
    expect(isOn()).toBe(false);
    expect(subscribed).toBe(false);
  });

  it("keeps the other sentences for a failure inside the browser", async () => {
    const failures: [Error, string][] = [
      [new DOMException("no", "AbortError"), "This browser couldn't set up notifications. Try again later."],
      [new Error("no keys"), "Couldn't turn notifications on. Try again."],
    ];
    for (const [failure, sentence] of failures) {
      vi.spyOn(registration.pushManager, "subscribe").mockRejectedValueOnce(failure);
      await open();
      await tap();
      expect((await screen.findByRole("alert")).textContent).toBe(sentence);
      expect(isOn()).toBe(false);
      cleanup();
    }
  });
});

describe("the switch and the Sign out button on one page", () => {
  const LOST = "Notifications are off on this device now.";
  const FAILED = "Couldn’t sign out. Check your connection and try again.";
  /** The requests the server never answers, by the end of their path. */
  let unanswered: string[];
  /** Holds back the next answer to a save until `release`. */
  let holding: boolean;
  let release: (() => void) | null;

  beforeEach(() => {
    configureAuth({ basePath: "/auth" });
    alreadyOn();
    unanswered = ["/logout"];
    holding = false;
    release = null;
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      if (unanswered.some((end) => url.endsWith(end))) throw new TypeError("Failed to fetch");
      if (url.endsWith("/auth/session") || url.endsWith("/me")) throw new TypeError("Failed to fetch");
      if (holding && init.method === "POST") {
        holding = false;
        await new Promise<void>((resolve) => (release = resolve));
      }
      return serve(url, init);
    });
  });

  const nothingGetsThrough = () => (unanswered = ["/logout", "/key", "/subscriptions"]);
  const signOutButton = () => screen.getByRole<HTMLButtonElement>("button", { name: "Sign out" });
  const signOut = () => act(async () => void fireEvent.click(signOutButton()));

  async function openBoth() {
    render(createElement("div", null, createElement(Notifications), createElement(SignOutButton)));
    await screen.findByRole("switch");
    await vi.waitFor(() => expect([...known]).toEqual([ENDPOINT]));
  }

  it("reads off beside the line when the notifications can't be brought back, until it is turned on", async () => {
    await openBoth();
    expect(isOn()).toBe(true);
    nothingGetsThrough();
    await signOut();
    await screen.findByText(LOST);
    await vi.waitFor(() => expect(isOn()).toBe(false));
    screen.getByText(FAILED);

    unanswered = [];
    await tap();
    await vi.waitFor(() => expect(isOn()).toBe(true));
    expect(screen.queryByText(LOST)).toBeNull();
  });

  it("stays on with no line when they are brought back", async () => {
    await openBoth();
    await signOut();
    await screen.findByText(FAILED);
    await vi.waitFor(() => expect(signOutButton().disabled).toBe(false));
    expect(isOn()).toBe(true);
    expect(screen.queryByText(LOST)).toBeNull();
    expect(subscribed).toBe(true);
  });

  it("takes the line away when a later look finds them on", async () => {
    await openBoth();
    nothingGetsThrough();
    await signOut();
    await screen.findByText(LOST);

    unanswered = [];
    subscribed = true;
    await act(async () => void document.dispatchEvent(new Event("visibilitychange")));
    await vi.waitFor(() => expect(screen.queryByText(LOST)).toBeNull());
    expect(isOn()).toBe(true);
  });

  it("doesn't count the answer of a look from before the sign-out", async () => {
    await openBoth();
    holding = true;
    await act(async () => void document.dispatchEvent(new Event("visibilitychange")));
    await vi.waitFor(() => expect(release).not.toBeNull());
    nothingGetsThrough();
    await signOut();
    await screen.findByText(LOST);
    await vi.waitFor(() => expect(isOn()).toBe(false));

    await act(async () => {
      release?.();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(isOn()).toBe(false);
    screen.getByText(LOST);
  });

  it("keeps Sign out shut until the notifications are back, so a second press can't lose them", async () => {
    await openBoth();
    holding = true;
    await signOut();
    await vi.waitFor(() => expect(release).not.toBeNull());
    expect(signOutButton().disabled).toBe(true);
    await signOut();

    await act(async () => void release?.());
    await vi.waitFor(() => expect(signOutButton().disabled).toBe(false));
    expect(subscribed).toBe(true);
    expect([...known]).toEqual([ENDPOINT]);
    expect(isOn()).toBe(true);
  });
});
