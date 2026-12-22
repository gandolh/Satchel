import { sessionEnded } from "../ward";

export const DRAFT_PREFIX = "satchel:draft:";
export const UNSENT_PREFIX = "satchel:unsent:";
export const SIGNED_OUT_KEY = "satchel:signed-out";
const SIGNED_OUT_SEEN_KEY = "satchel:signed-out-seen";

export type TabStorage = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;
type DeviceStorage = Pick<Storage, "getItem" | "setItem">;

/** `after` is the draft set aside under a shared text, back once that one is sent. */
interface Entry {
  text: string;
  after?: string;
}

/**
 * Half-typed messages: one per account and conversation, in the tab's storage. A sign-out leaves a mark on the device,
 * so another tab of this app drops its copies too, and keeps nothing more from the chat it still shows. Unsent messages
 * go with them. Where storage is blocked or full, nothing is kept.
 */
export function createDraftStore(tab: TabStorage | null, device: DeviceStorage | null) {
  const keyOf = (account: string, conversationId: string) => `${DRAFT_PREFIX}${account}:${conversationId}`;
  /** From a sign-out until a chat is opened again. */
  let signedOut = false;
  const dropListeners = new Set<() => void>();

  function removeAll(): void {
    signedOut = true;
    try {
      const keys = tab ? Array.from({ length: tab.length }, (_, i) => tab.key(i)) : [];
      for (const key of keys) {
        if (key?.startsWith(DRAFT_PREFIX) || key?.startsWith(UNSENT_PREFIX)) tab?.removeItem(key);
      }
    } catch {
      // Blocked: nothing was kept.
    }
    for (const listener of dropListeners) listener();
  }

  function signOutMark(): string {
    try {
      return device?.getItem(SIGNED_OUT_KEY) ?? "";
    } catch {
      return "";
    }
  }

  function dropIfSignedOut(): void {
    const mark = signOutMark();
    try {
      if (!tab || mark === (tab.getItem(SIGNED_OUT_SEEN_KEY) ?? "")) return;
      removeAll();
      tab.setItem(SIGNED_OUT_SEEN_KEY, mark);
    } catch {
      // Blocked or full: the drafts are gone or were never kept.
    }
  }

  function read(key: string): Entry {
    dropIfSignedOut();
    try {
      const stored = JSON.parse(tab?.getItem(key) ?? "null") as Partial<Entry> | null;
      if (typeof stored?.text !== "string") return { text: "" };
      return { text: stored.text, after: typeof stored.after === "string" ? stored.after : undefined };
    } catch {
      return { text: "" };
    }
  }

  function write(key: string, entry: Entry): void {
    try {
      if (entry.text === "" && !entry.after) tab?.removeItem(key);
      else tab?.setItem(key, JSON.stringify(entry));
    } catch {
      // Full: an older, shorter text would come back as if it were the last one.
      try {
        tab?.removeItem(key);
      } catch {
        // Blocked.
      }
    }
  }

  return {
    load(account: string, conversationId: string): string {
      const key = keyOf(account, conversationId);
      const { text, after } = read(key);
      signedOut = false;
      if (text !== "" || !after) return text;
      write(key, { text: after });
      return after;
    },
    save(account: string, conversationId: string, text: string): void {
      const key = keyOf(account, conversationId);
      const { after } = read(key);
      if (!signedOut) write(key, { text, after });
    },
    /** A text shared into the app takes the field; what was typed there waits under it. */
    share(account: string, conversationId: string, shared: string): void {
      const key = keyOf(account, conversationId);
      const stored = read(key);
      signedOut = false;
      const typed = stored.text === shared ? undefined : stored.text || undefined;
      write(key, { text: shared, after: stored.after ?? typed });
    },
    /** The field's text was sent. Returns what the field holds now. */
    sent(account: string, conversationId: string): string {
      const key = keyOf(account, conversationId);
      const next = read(key).after ?? "";
      write(key, { text: next });
      return next;
    },
    dropIfSignedOut,
    /** False from a sign-out on this device until a chat is opened again. */
    keeps(): boolean {
      dropIfSignedOut();
      return !signedOut;
    },
    onDrop(listener: () => void): void {
      dropListeners.add(listener);
    },
    signOut(): void {
      removeAll();
      const mark = crypto.randomUUID();
      try {
        device?.setItem(SIGNED_OUT_KEY, mark);
        tab?.setItem(SIGNED_OUT_SEEN_KEY, mark);
      } catch {
        // Blocked: the other tabs aren't told.
      }
    },
  };
}

export function storage(kind: "sessionStorage" | "localStorage"): Storage | null {
  try {
    return typeof window === "undefined" ? null : (window[kind] ?? null);
  } catch {
    return null;
  }
}

export const drafts = createDraftStore(storage("sessionStorage"), storage("localStorage"));

if (typeof window !== "undefined") {
  drafts.dropIfSignedOut();
  window.addEventListener?.("storage", (event) => {
    if (event.key !== SIGNED_OUT_KEY) return;
    drafts.dropIfSignedOut();
    // So that a chat of the account that signed out doesn't stay on this screen.
    sessionEnded();
  });
}
