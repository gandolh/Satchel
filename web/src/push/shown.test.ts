import { afterEach, describe, expect, it, vi } from "vitest";
import { closeReadNotifications } from "./shown";

afterEach(() => vi.unstubAllGlobals());

/** A registration showing one notification per tag. Returns the tags still shown. */
function shows(...tags: string[]) {
  const shown = new Set(tags);
  const getNotifications = async () => [...shown].map((tag) => ({ tag, close: () => void shown.delete(tag) }));
  vi.stubGlobal("navigator", { serviceWorker: { getRegistration: async () => ({ getNotifications }) } });
  return shown;
}

const chats = [
  { id: "read", unreadCount: 0 },
  { id: "unread", unreadCount: 2 },
];

describe("closeReadNotifications", () => {
  it("closes a read chat's, and keeps an unread one's and one that is no chat", async () => {
    const shown = shows("read", "unread", "satchel");
    await closeReadNotifications(chats);
    expect([...shown]).toEqual(["unread", "satchel"]);
  });

  it.each([
    ["no service worker", {}],
    ["no registration", { serviceWorker: { getRegistration: async () => undefined } }],
    ["no way to list", { serviceWorker: { getRegistration: async () => ({}) } }],
    ["a refusal", { serviceWorker: { getRegistration: () => Promise.reject(new Error("denied")) } }],
  ])("does nothing and fails nothing with %s", async (_label, navigator) => {
    vi.stubGlobal("navigator", navigator);
    await expect(closeReadNotifications(chats)).resolves.toBeUndefined();
  });
});
