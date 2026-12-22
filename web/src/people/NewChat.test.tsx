// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { refreshConversations, useConversations } from "../chats/conversations";
import { NewChat } from "./NewChat";

const PEOPLE = ["Bo", "Cleo"].map((name) => ({ subject: name.toLowerCase(), displayName: name }));

/** Answers the chat lists asked for, in the order they were asked for. */
let lists: ((title: string) => void)[];

beforeEach(() => {
  lists = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url.endsWith("/people")) return Response.json({ people: PEOPLE });
    if (init.method === "POST") throw new DOMException("timed out", "TimeoutError");
    return new Promise<Response>((resolve) => {
      lists.push((title) => {
        const group = { id: "g1", kind: "group", title, members: [], lastMessage: null, unreadCount: 0 };
        resolve(Response.json({ conversations: [group] }));
      });
    });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function Chats() {
  const { conversations } = useConversations();
  return createElement("p", null, `Chats: ${(conversations ?? []).map((chat) => chat.title).join()}`);
}

describe("a new chat whose answer is lost", () => {
  it("says the group may be there, and asks for a list newer than the attempt", async () => {
    render(createElement("div", null, createElement(NewChat), createElement(Chats)));
    fireEvent.click(await screen.findByRole("button", { name: "New group" }));
    fireEvent.change(screen.getByLabelText("Group name"), { target: { value: "Friends" } });
    for (const box of screen.getAllByRole("checkbox")) fireEvent.click(box);
    void refreshConversations();
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Create group" })));

    expect(screen.getByRole("alert").textContent).toBe(
      "Satchel didn’t answer, so the group may already be there. Look in your chats before you create it again.",
    );
    await act(async () => lists[0]?.("from before"));
    await act(async () => lists[1]?.("Friends"));
    await screen.findByText("Chats: Friends");
  });

  it("only says that Satchel can't be reached for a chat with one person, which can't be there twice", async () => {
    render(createElement(NewChat));
    const bo = await screen.findByRole("button", { name: /Bo/ });
    await act(async () => void fireEvent.click(bo));
    expect(screen.getByRole("alert").textContent).toBe("Satchel can't be reached. Check your connection.");
  });
});
