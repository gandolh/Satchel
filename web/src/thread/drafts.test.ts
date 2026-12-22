import { afterEach, describe, expect, it, vi } from "vitest";
import { createDraftStore, UNSENT_PREFIX } from "./drafts";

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

afterEach(() => vi.unstubAllGlobals());

describe("drafts", () => {
  it("keeps one per account and conversation, across a reload of the tab", () => {
    const tab = memoryStorage();
    const before = createDraftStore(tab, memoryStorage());
    before.save("ana", "c1", "see you at");
    before.save("ana", "c2", "other chat");

    const after = createDraftStore(tab, memoryStorage());
    expect(after.load("ana", "c1")).toBe("see you at");
    expect(after.load("ana", "c2")).toBe("other chat");
    expect(after.load("bob", "c1")).toBe("");
  });

  it("forgets a draft that was emptied or sent", () => {
    const tab = memoryStorage();
    const drafts = createDraftStore(tab, null);
    drafts.save("ana", "c1", "a");
    drafts.save("ana", "c1", "");
    drafts.save("ana", "c2", "b");
    expect(drafts.sent("ana", "c2")).toBe("");
    expect(tab.items.size).toBe(0);
  });

  it("sets the typed text aside under a shared one until that is sent", () => {
    const drafts = createDraftStore(memoryStorage(), null);
    drafts.save("ana", "c1", "typed");
    drafts.share("ana", "c1", "https://example.com");
    drafts.share("ana", "c1", "https://example.com");
    drafts.save("ana", "c1", "https://example.com look");
    expect(drafts.load("ana", "c1")).toBe("https://example.com look");
    expect(drafts.sent("ana", "c1")).toBe("typed");
    expect(drafts.load("ana", "c1")).toBe("typed");
    expect(drafts.sent("ana", "c1")).toBe("");
  });

  it("brings the typed text back once a shared one is emptied and the chat is opened again", () => {
    const drafts = createDraftStore(memoryStorage(), null);
    drafts.save("ana", "c1", "typed");
    drafts.share("ana", "c1", "shared");
    drafts.save("ana", "c1", "");
    expect(drafts.load("ana", "c1")).toBe("typed");
    expect(drafts.sent("ana", "c1")).toBe("");
  });

  it("deletes every account's drafts at sign-out, and nothing else", () => {
    const tab = memoryStorage();
    tab.setItem("satchel:shared-text", "kept");
    const drafts = createDraftStore(tab, memoryStorage());
    drafts.save("ana", "c1", "a");
    drafts.save("ana", "c2", "b");
    drafts.save("bob", "c1", "c");
    drafts.signOut();
    expect([...tab.items.values()]).not.toContainEqual(expect.stringContaining('"text"'));
    expect(tab.getItem("satchel:shared-text")).toBe("kept");
  });

  it("drops another tab's drafts after a sign-out on the device", () => {
    const device = memoryStorage();
    const otherTab = createDraftStore(memoryStorage(), device);
    otherTab.save("ana", "c1", "private");
    createDraftStore(memoryStorage(), device).signOut();
    expect(otherTab.load("ana", "c1")).toBe("");
    otherTab.save("ana", "c1", "typed since");
    expect(otherTab.load("ana", "c1")).toBe("typed since");
  });

  it("keeps nothing more from a chat that was open at the sign-out, until a chat is opened again", () => {
    const device = memoryStorage();
    const tab = memoryStorage();
    const otherTab = createDraftStore(tab, device);
    otherTab.load("ana", "c1");
    otherTab.save("ana", "c1", "private");
    createDraftStore(memoryStorage(), device).signOut();
    otherTab.save("ana", "c1", "private and");
    otherTab.save("ana", "c1", "private and more");
    expect(JSON.stringify([...tab.items])).not.toContain("private");

    expect(otherTab.load("bob", "c2")).toBe("");
    otherTab.save("bob", "c2", "hello");
    expect(otherTab.load("bob", "c2")).toBe("hello");
  });

  it("keeps a text shared into the app after a sign-out", () => {
    const device = memoryStorage();
    const drafts = createDraftStore(memoryStorage(), device);
    createDraftStore(memoryStorage(), device).signOut();
    drafts.share("ana", "c1", "shared");
    drafts.save("ana", "c1", "shared and edited");
    expect(drafts.load("ana", "c1")).toBe("shared and edited");
  });

  it("drops everything as a tab is opened again after a sign-out, before any chat is", async () => {
    const localStorage = memoryStorage();
    const sessionStorage = memoryStorage();
    createDraftStore(sessionStorage, localStorage).save("ana", "c1", "private");
    sessionStorage.setItem(`${UNSENT_PREFIX}ana:c1`, "private");
    createDraftStore(memoryStorage(), localStorage).signOut();
    vi.stubGlobal("window", { sessionStorage, localStorage });
    vi.resetModules();
    await import("./drafts");
    expect(JSON.stringify([...sessionStorage.items])).not.toContain("private");
  });

  it("keeps nothing and throws nothing where storage is blocked", () => {
    const drafts = createDraftStore(memoryStorage({ blocked: true }), memoryStorage({ blocked: true }));
    drafts.save("ana", "c1", "a");
    drafts.share("ana", "c1", "b");
    expect(drafts.load("ana", "c1")).toBe("");
    expect(drafts.sent("ana", "c1")).toBe("");
    drafts.signOut();
  });

  it("brings back no stale text when storage is too full for the newer one", () => {
    const drafts = createDraftStore(memoryStorage({ room: 20 }), null);
    drafts.save("ana", "c1", "short");
    drafts.save("ana", "c1", "short and then a long tail");
    expect(drafts.load("ana", "c1")).toBe("");
  });
});
