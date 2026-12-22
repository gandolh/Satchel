import type { Message } from "@satchel/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDraftStore, UNSENT_PREFIX } from "./drafts";
import { initialThreadState, threadReducer, type PendingMessage } from "./model";
import { createUnsentStore } from "./unsent";

function memoryStorage(options: { blocked?: boolean; room?: number } = {}) {
  const items = new Map<string, string>();
  const gate = () => {
    if (options.blocked) throw new Error("blocked");
  };
  return {
    items,
    get length() {
      gate();
      return items.size;
    },
    key(index: number) {
      gate();
      return [...items.keys()][index] ?? null;
    },
    getItem(key: string) {
      gate();
      return items.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      gate();
      if (value.length > (options.room ?? Infinity)) throw new Error("full");
      items.set(key, value);
    },
    removeItem(key: string) {
      gate();
      items.delete(key);
    },
  };
}
type MemoryStorage = ReturnType<typeof memoryStorage>;

/** One load of the page in a tab. */
function openPage(tab: MemoryStorage, device: MemoryStorage = memoryStorage()) {
  const drafts = createDraftStore(tab, device);
  const unsent = createUnsentStore(tab, drafts);
  /** Opens the chat as the screen does, composer included. */
  const openChat = (account: string, conversationId = "c1") => {
    drafts.load(account, conversationId);
    let state = initialThreadState;
    const leave = unsent.follow(account, conversationId, (action) => {
      state = threadReducer(state, action);
    });
    return { leave, shown: () => state.pending, stored: () => state.messages.map((message) => message.text) };
  };
  return { drafts, unsent, openChat };
}

interface Request {
  clientId: string;
  text: string;
  answer: () => Promise<void>;
  refuse: (status: number, message?: string) => Promise<void>;
  fail: () => Promise<void>;
}
let requests: Request[] = [];
const settle = () => new Promise<void>((done) => setTimeout(done, 0));
const statuses = (list: readonly PendingMessage[]) => list.map(({ text, status }) => `${text}: ${status}`);

beforeEach(() => {
  requests = [];
  vi.stubGlobal("fetch", (_url: string, init: RequestInit) => {
    if (init.method !== "POST") return Promise.resolve(Response.json({ conversations: [] }));
    const { clientId, text } = JSON.parse(String(init.body)) as { clientId: string; text: string };
    return new Promise<Response>((resolve, reject) => {
      const seq = requests.length + 1;
      const sentAt = "2026-12-22T08:00:00.000Z";
      const message: Message = { seq, conversationId: "c1", sender: "ana", clientId, text, sentAt };
      const refusal = (status: number, words: string) =>
        Response.json({ error: { code: "invalid_request", message: words } }, { status });
      requests.push({
        clientId,
        text,
        answer: () => (resolve(Response.json({ message }, { status: 201 })), settle()),
        refuse: (status, words = "Refused.") => (resolve(refusal(status, words)), settle()),
        fail: () => (reject(new TypeError("Failed to fetch")), settle()),
      });
    });
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("an unsent message", () => {
  it("fails after you left the chat, and is there when you come back", async () => {
    const { unsent, openChat } = openPage(memoryStorage());
    const visit = openChat("ana");
    unsent.send("ana", "c1", "hello");
    expect(statuses(visit.shown())).toEqual(["hello: sending"]);
    visit.leave();
    await requests[0]?.fail();
    expect(statuses(openChat("ana").shown())).toEqual(["hello: failed"]);
    expect(openChat("ana", "c2").shown()).toEqual([]);
    expect(openChat("bob").shown()).toEqual([]);
  });

  it("is gone from the list when the answer comes after you left the chat", async () => {
    const tab = memoryStorage();
    const { unsent, openChat } = openPage(tab);
    const visit = openChat("ana");
    unsent.send("ana", "c1", "hello");
    visit.leave();
    await requests[0]?.answer();
    expect(openChat("ana").shown()).toEqual([]);
    expect(tab.items.has(`${UNSENT_PREFIX}ana:c1`)).toBe(false);
  });

  it("reads as not sent after a reload, isn't sent by itself, and goes out again with its client ID", async () => {
    const tab = memoryStorage();
    const before = openPage(tab);
    before.openChat("ana");
    before.unsent.send("ana", "c1", "hello");

    const after = openPage(tab);
    const visit = after.openChat("ana");
    expect(statuses(visit.shown())).toEqual(["hello: failed"]);
    await settle();
    expect(requests).toHaveLength(1);

    const [bubble] = visit.shown();
    after.unsent.retry("ana", "c1", bubble?.clientId ?? "");
    after.unsent.retry("ana", "c1", bubble?.clientId ?? "");
    expect(requests.map(({ text }) => text)).toEqual(["hello", "hello"]);
    expect(requests[1]?.clientId).toBe(requests[0]?.clientId);
    await requests[1]?.answer();
    expect(visit.shown()).toEqual([]);
    expect(visit.stored()).toEqual(["hello"]);
    expect(openPage(tab).openChat("ana").shown()).toEqual([]);
  });

  it("isn't kept once the chat shows it as stored", () => {
    const tab = memoryStorage();
    const { unsent, openChat } = openPage(tab);
    openChat("ana");
    unsent.send("ana", "c1", "one");
    unsent.send("ana", "c1", "two");
    const clientId = requests[0]?.clientId ?? "";
    const sentAt = "2026-12-22T08:00:00.000Z";
    unsent.stored("ana", "c1", [{ seq: 1, conversationId: "c1", sender: "ana", clientId, text: "one", sentAt }]);
    expect(statuses(openPage(tab).openChat("ana").shown())).toEqual(["two: failed"]);
  });

  it("keeps the reason of a refusal, and is never sent again", async () => {
    const tab = memoryStorage();
    const before = openPage(tab);
    before.openChat("ana");
    before.unsent.send("ana", "c1", "hello");
    await requests[0]?.refuse(400, "Too long.");

    const after = openPage(tab);
    const [bubble] = after.openChat("ana").shown();
    expect(bubble).toMatchObject({ status: "rejected", error: "Too long." });
    after.unsent.retry("ana", "c1", bubble?.clientId ?? "");
    expect(requests).toHaveLength(1);
  });

  it("is deleted from its chat on ask, once refused, and only then", async () => {
    const tab = memoryStorage();
    const { unsent, openChat } = openPage(tab);
    const visit = openChat("ana");
    unsent.send("ana", "c1", "too long");
    unsent.send("ana", "c1", "kept");
    await requests[0]?.refuse(400);
    await requests[1]?.fail();

    unsent.discard("ana", "c1", requests[0]?.clientId ?? "");
    expect(statuses(visit.shown())).toEqual(["kept: failed"]);
    expect(statuses(openPage(tab).openChat("ana").shown())).toEqual(["kept: failed"]);
  });

  it("waits for the same account when the session ran out", async () => {
    const tab = memoryStorage();
    const { unsent, openChat } = openPage(tab);
    const visit = openChat("ana");
    unsent.send("ana", "c1", "hello");
    await requests[0]?.refuse(401);
    visit.leave();
    expect(openChat("bob").shown()).toEqual([]);
    expect(statuses(openChat("ana").shown())).toEqual(["hello: failed"]);
    expect(statuses(openPage(tab).openChat("ana").shown())).toEqual(["hello: failed"]);
  });

  it("lasts until a reload where storage is blocked or full", async () => {
    for (const tab of [memoryStorage({ blocked: true }), memoryStorage({ room: 10 })]) {
      requests = [];
      const { unsent, openChat } = openPage(tab);
      const visit = openChat("ana");
      unsent.send("ana", "c1", "hello");
      await requests[0]?.fail();
      visit.leave();
      const [bubble] = openChat("ana").shown();
      expect(bubble).toMatchObject({ text: "hello", status: "failed" });
      unsent.retry("ana", "c1", bubble?.clientId ?? "");
      await requests[1]?.answer();
      expect(openChat("ana").shown()).toEqual([]);
      expect(openPage(tab).openChat("ana").shown()).toEqual([]);
    }
  });

  it("isn't made up from a copy that can't be read", () => {
    const tab = memoryStorage();
    tab.setItem(`${UNSENT_PREFIX}ana:c1`, "{");
    tab.setItem(`${UNSENT_PREFIX}ana:c2`, '[null, 3, { "text": "no client ID" }]');
    expect(openPage(tab).openChat("ana", "c1").shown()).toEqual([]);
    expect(openPage(tab).openChat("ana", "c2").shown()).toEqual([]);
  });
});

describe("a sign-out", () => {
  const holds = (tab: MemoryStorage, text: string) => [...tab.items.values()].some((value) => value.includes(text));

  it("deletes every list in this tab, and a late failure brings nothing back", async () => {
    const tab = memoryStorage();
    const { drafts, unsent, openChat } = openPage(tab);
    openChat("ana");
    unsent.send("ana", "c1", "private one");
    openChat("bob", "c2");
    unsent.send("bob", "c2", "private two");
    drafts.signOut();
    expect(holds(tab, "private")).toBe(false);
    await requests[0]?.fail();
    await requests[1]?.fail();
    expect(holds(tab, "private")).toBe(false);
    expect(openChat("ana").shown()).toEqual([]);
    expect(openChat("bob", "c2").shown()).toEqual([]);
  });

  it("in another tab takes the message off an open chat, and nothing sends it", async () => {
    const device = memoryStorage();
    const tab = memoryStorage();
    const { drafts, unsent, openChat } = openPage(tab, device);
    const visit = openChat("ana");
    unsent.send("ana", "c1", "private");
    await requests[0]?.fail();
    const [bubble] = visit.shown();
    openPage(memoryStorage(), device).drafts.signOut();

    unsent.retry("ana", "c1", bubble?.clientId ?? "");
    expect(requests).toHaveLength(1);
    expect(visit.shown()).toEqual([]);
    expect(holds(tab, "private")).toBe(false);

    drafts.dropIfSignedOut();
    expect(visit.shown()).toEqual([]);
  });

  it("in another tab: what this one sends before it notices is gone once the chat is left", async () => {
    const device = memoryStorage();
    const tab = memoryStorage();
    const { unsent, openChat } = openPage(tab, device);
    const visit = openChat("ana");
    openPage(memoryStorage(), device).drafts.signOut();
    unsent.send("ana", "c1", "private");
    expect(statuses(visit.shown())).toEqual(["private: sending"]);
    await requests[0]?.refuse(401);
    expect(holds(tab, "private")).toBe(false);
    visit.leave();
    expect(openChat("ana").shown()).toEqual([]);
  });
});
