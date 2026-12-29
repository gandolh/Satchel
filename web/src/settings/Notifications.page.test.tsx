// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { base64UrlToBytes } from "../../vendor/push/push.js";
import { configureAuth } from "../../vendor/ward/ward-auth-react.js";
import { AuthGate, SignOutButton } from "../auth/AuthGate";
import { useMe } from "../auth/session";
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
  configureAuth({ basePath: "/auth" });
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

describe("the error line of the notifications card", () => {
  const NO_NETWORK = "Satchel can't be reached. Check your connection.";
  const NO_ANSWER = "Satchel isn't answering right now.";
  const BROWSER = "This browser couldn't set up notifications. Try again later.";
  let fails: (() => Response) | null;
  /** The looks so far: each one asks for the key once, and so does a press that turns the switch on. */
  let asked: number;
  let seen: DocumentVisibilityState;

  const noNetwork = () => {
    throw new TypeError("Failed to fetch");
  };
  const noAnswer = () => new Response("", { status: 502 });

  beforeEach(() => {
    fails = null;
    asked = 0;
    seen = "visible";
    vi.spyOn(document, "visibilityState", "get").mockImplementation(() => seen);
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      if (url.endsWith("/key")) asked += 1;
      return fails?.() ?? serve(url, init);
    });
  });

  const line = () => screen.queryByRole("alert")?.textContent ?? null;
  const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));
  async function comeBack(state: DocumentVisibilityState = "visible") {
    seen = state;
    document.dispatchEvent(new Event("visibilitychange"));
    await settle();
  }
  async function getNetwork() {
    window.dispatchEvent(new Event("online"));
    await settle();
  }
  async function failToTurnOn(sentence: string) {
    await open();
    await tap();
    await vi.waitFor(() => expect(line()).toBe(sentence));
    asked = 0;
  }

  it.each([
    ["couldn't be reached", noNetwork, NO_NETWORK],
    ["wasn't answering", noAnswer, NO_ANSWER],
  ])("stays while Satchel is away, and goes when a look finds that it is back: %s", async (_, away, sentence) => {
    fails = away;
    await failToTurnOn(sentence);
    await comeBack();
    expect(asked).toBe(1);
    expect(line()).toBe(sentence);

    fails = null;
    await comeBack();
    expect(asked).toBe(2);
    expect(line()).toBeNull();
    expect(isOn()).toBe(false);
  });

  it("goes when the phone gets its network back with the card open", async () => {
    fails = noNetwork;
    await failToTurnOn(NO_NETWORK);
    fails = null;
    await getNetwork();
    expect(asked).toBe(1);
    expect(line()).toBeNull();
  });

  it("waits for the page to be in sight before it looks", async () => {
    fails = noNetwork;
    await failToTurnOn(NO_NETWORK);
    fails = null;
    await comeBack("hidden");
    await getNetwork();
    expect(asked).toBe(0);
    expect(line()).toBe(NO_NETWORK);

    await comeBack();
    expect(asked).toBe(1);
    expect(line()).toBeNull();
  });

  it("goes too when the look finds that push is off on the server", async () => {
    fails = noAnswer;
    await failToTurnOn(NO_ANSWER);
    fails = null;
    refuses = ["GET key"];
    await comeBack();
    screen.getByText("Notifications aren't set up on this Satchel server yet.");
    expect(line()).toBeNull();
  });

  it("stays when a look from before the press answers late", async () => {
    await open();
    asked = 0;
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    const answering = fetch;
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      await held;
      return answering(url, init);
    });
    await comeBack();
    vi.stubGlobal("fetch", async () => noAnswer());
    await tap();
    await vi.waitFor(() => expect(line()).toBe(NO_ANSWER));

    release();
    await settle();
    expect(asked).toBe(1);
    expect(line()).toBe(NO_ANSWER);
  });

  it("stays until the next press when the browser itself failed", async () => {
    const failures: [Error, string][] = [
      [new DOMException("no", "AbortError"), BROWSER],
      [new Error("no keys"), "Couldn't turn notifications on. Try again."],
    ];
    for (const [failure, sentence] of failures) {
      vi.spyOn(registration.pushManager, "subscribe").mockRejectedValueOnce(failure);
      await failToTurnOn(sentence);
      await comeBack();
      await getNetwork();
      expect(asked).toBe(2);
      expect(line()).toBe(sentence);

      await tap();
      await vi.waitFor(() => expect(isOn()).toBe(true));
      expect(line()).toBeNull();
      cleanup();
      subscribed = false;
    }
  });

  it.each([
    ["a refusal", 500, { error: { code: "internal", message: "The server said no." } }, "The server said no."],
    [
      "no sign-in",
      503,
      { error: { code: "unavailable", message: "Satchel can't reach sign-in right now." } },
      "Satchel can't reach sign-in right now.",
    ],
    ["another shape", 200, {}, "Satchel sent an answer this app doesn't understand. Reload the page."],
  ])("stays until the next press when Satchel itself gave the reason: %s", async (_, status, body, sentence) => {
    fails = () => Response.json(body, { status });
    await failToTurnOn(sentence);
    fails = null;
    await comeBack();
    await getNetwork();
    expect(asked).toBe(2);
    expect(line()).toBe(sentence);

    await tap();
    await vi.waitFor(() => expect(isOn()).toBe(true));
    expect(line()).toBeNull();
  });

  it("leaves the note about the permission as it is", async () => {
    answer = "default";
    const note = "Satchel needs your permission to notify you. Turn this on again to be asked.";
    await open();
    await tap();
    await screen.findByText(note);
    await comeBack();
    await getNetwork();
    expect(screen.queryByText(note)).not.toBeNull();
  });

  it("doesn't look any more once the card is gone", async () => {
    await open();
    cleanup();
    asked = 0;
    await comeBack();
    await getNetwork();
    expect(asked).toBe(0);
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

describe("the switch turned off on a page whose session may be another account's", () => {
  /** Whom the server has signed in: the account the question hears of, and the one the session client does. */
  let asked: string;
  let session: string;
  /** What the browser and the page did since the switch was pressed, in order. */
  let done: string[];
  /** The answer to every request, or undefined for the server's own. */
  let away: (() => Promise<never>) | undefined;

  beforeEach(() => {
    asked = session = "ana";
    away = undefined;
    done = [];
    vi.useFakeTimers();
    alreadyOn();
    const { unsubscribe } = subscription;
    vi.spyOn(subscription, "unsubscribe").mockImplementation(() => (done.push("unsubscribe"), unsubscribe()));
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      done.push(`${init.method} ${url.split("/").at(-1)}`);
      if (away !== undefined) return away();
      if (url.endsWith("/me")) return Response.json({ subject: asked, displayName: asked, inboxId: null });
      if (!url.endsWith("/auth/session")) return serve(url, init);
      const user = { id: session, username: session, hasPassword: true };
      return Response.json({ user, session: { origin: "local" }, ward: { enabled: false, linked: false } });
    });
  });
  afterEach(() => vi.useRealTimers());

  const pass = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
  const isBusy = () => screen.getByRole("switch").getAttribute("aria-disabled") === "true";

  function Page() {
    return createElement("div", null, `${useMe().displayName}'s page`, createElement(Notifications));
  }

  /** Ana's page, with the switch on. */
  async function openAnas(): Promise<void> {
    render(createElement(AuthGate, null, createElement(Page)));
    for (let turn = 0; turn < 4; turn += 1) await pass();
    screen.getByText("ana's page");
    expect(isOn()).toBe(true);
    done = [];
  }

  it("leaves another account's notifications alone, and goes over to them", async () => {
    await openAnas();
    asked = session = "bo";
    await tap();
    for (let turn = 0; turn < 4; turn += 1) await pass();

    expect(done).not.toContain("unsubscribe");
    expect(done).not.toContain("DELETE subscriptions");
    screen.getByText("bo's page");
    expect(isOn()).toBe(true);
    expect(subscribed).toBe(true);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("asks whose session it is, and then turns its own off", async () => {
    await openAnas();
    await tap();
    await pass();
    expect(done).toEqual(["GET me", "unsubscribe", "DELETE subscriptions"]);
    expect(isOn()).toBe(false);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("turns off at once without a network", async () => {
    await openAnas();
    away = () => Promise.reject(new TypeError("Failed to fetch"));
    await tap();
    await pass();
    expect(subscribed).toBe(false);
    expect(isOn()).toBe(false);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("turns off after two seconds when the server never answers", async () => {
    await openAnas();
    away = () => new Promise(() => undefined);
    await tap();
    await pass(1_999);
    expect(done).toEqual(["GET me"]);
    expect(isBusy()).toBe(true);
    await pass(1);
    expect(done).toEqual(["GET me", "unsubscribe", "DELETE subscriptions"]);
    await pass(2_000);
    expect(isOn()).toBe(false);
    expect(isBusy()).toBe(false);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("stays on and says nothing when it is the page's own person after all, and a second press turns it off", async () => {
    await openAnas();
    asked = "bo";
    await tap();
    await pass();
    expect(subscribed).toBe(true);
    expect(isOn()).toBe(true);
    expect(isBusy()).toBe(false);
    expect(screen.queryByRole("alert")).toBeNull();

    asked = "ana";
    await tap();
    await pass();
    expect(subscribed).toBe(false);
    expect(isOn()).toBe(false);
  });
});
