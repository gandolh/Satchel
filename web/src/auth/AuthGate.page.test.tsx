// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { createElement, useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { configureAuth, getAuthClient } from "../../vendor/ward/ward-auth-react.js";
import { refreshConversations, useConversations } from "../chats/conversations";
import { AuthGate } from "./AuthGate";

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
const answer = (index: number, title: string) => act(async () => lists[index]?.(title));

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
});
