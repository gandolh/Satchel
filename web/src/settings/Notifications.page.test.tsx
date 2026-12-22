// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { base64UrlToBytes } from "../../vendor/push/push.js";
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
