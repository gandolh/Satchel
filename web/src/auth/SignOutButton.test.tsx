// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { configureAuth } from "../../vendor/ward/ward-auth-react.js";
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
