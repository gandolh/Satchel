import type { Message } from "@satchel/shared";
import { sendMessage } from "../api";
import { refreshConversations } from "../chats/conversations";
import { isLiveConnected } from "../live";
import { drafts, storage, UNSENT_PREFIX, type TabStorage } from "./drafts";
import { isRetryable, pendingAfter, reconcilePending, type PendingMessage, type SendAction } from "./model";

export const SEND_TIMEOUT_MS = 10_000;

type Follower = (action: SendAction) => void;

/** A page that reloads never gets the answer to what it was sending, so that one reads "Not sent". */
function kept(stored: string | null): PendingMessage[] {
  const list: unknown = JSON.parse(stored ?? "[]");
  if (!Array.isArray(list)) return [];
  return (list as (Partial<PendingMessage> | null)[]).flatMap((bubble): PendingMessage[] => {
    if (typeof bubble?.clientId !== "string" || typeof bubble.text !== "string") return [];
    const { clientId, text, error } = bubble;
    return [
      bubble.status === "rejected"
        ? { clientId, text, status: "rejected", error }
        : { clientId, text, status: "failed" },
    ];
  });
}

/**
 * Messages that weren't sent yet, as far as this tab knows: one list per account and conversation, with a copy in the
 * tab's storage. They are sent from here, so an answer that comes after you left the chat still counts. None is sent by
 * itself. Where storage is blocked or full, a list lasts until the page reloads. A sign-out deletes them all.
 */
export function createUnsentStore(tab: TabStorage | null, signOuts: Pick<typeof drafts, "keeps" | "onDrop">) {
  const lists = new Map<string, readonly PendingMessage[]>();
  const followers = new Map<string, Set<Follower>>();
  const keyOf = (account: string, conversationId: string) => `${UNSENT_PREFIX}${account}:${conversationId}`;

  function read(key: string): PendingMessage[] {
    try {
      return kept(tab?.getItem(key) ?? null);
    } catch {
      return [];
    }
  }

  function listOf(key: string): readonly PendingMessage[] {
    signOuts.keeps();
    const list = lists.get(key) ?? read(key);
    lists.set(key, list);
    return list;
  }

  function put(key: string, list: readonly PendingMessage[]): void {
    lists.set(key, list);
    if (!signOuts.keeps()) return;
    try {
      if (list.length === 0) tab?.removeItem(key);
      else tab?.setItem(key, JSON.stringify(list));
    } catch {
      // Blocked or full. An older copy may stay: a message in it that was sent since goes when the chat loads.
    }
  }

  function change(key: string, action: SendAction): void {
    put(key, pendingAfter(listOf(key), action));
    for (const follower of followers.get(key) ?? []) follower(action);
  }

  function clear(): void {
    lists.clear();
    for (const chat of followers.values()) for (const follower of chat) follower({ type: "unsentKept", pending: [] });
  }
  signOuts.onDrop(clear);

  /** A retry has the client ID of the first try, and the server stores a client ID once. */
  async function post(key: string, conversationId: string, clientId: string, text: string): Promise<void> {
    try {
      const signal = AbortSignal.timeout(SEND_TIMEOUT_MS);
      const { message } = await sendMessage(conversationId, { clientId, text }, { signal });
      change(key, { type: "sendSucceeded", message });
      if (!isLiveConnected()) void refreshConversations();
    } catch (error) {
      change(key, {
        type: "sendFailed",
        clientId,
        retryable: isRetryable(error),
        error: error instanceof Error ? error.message : "Couldn't send this message.",
      });
    }
  }

  return {
    send(account: string, conversationId: string, text: string): void {
      const key = keyOf(account, conversationId);
      const clientId = crypto.randomUUID();
      change(key, { type: "sendStarted", clientId, text });
      void post(key, conversationId, clientId, text);
    },
    retry(account: string, conversationId: string, clientId: string): void {
      const key = keyOf(account, conversationId);
      const bubble = listOf(key).find((unsent) => unsent.clientId === clientId);
      if (bubble?.status !== "failed") return;
      change(key, { type: "retryStarted", clientId });
      void post(key, conversationId, clientId, bubble.text);
    },
    /** Takes a refused message out of its chat: sending it again would get the same answer. */
    discard(account: string, conversationId: string, clientId: string): void {
      change(keyOf(account, conversationId), { type: "discarded", clientId });
    },
    /** The chat shows these, so the server has them. */
    stored(account: string, conversationId: string, messages: readonly Message[]): void {
      const key = keyOf(account, conversationId);
      const list = listOf(key);
      const rest = reconcilePending(list, messages);
      if (rest.length < list.length) put(key, rest);
    },
    /** Tells an open chat its list, then every change to it. */
    follow(account: string, conversationId: string, follower: Follower): () => void {
      const key = keyOf(account, conversationId);
      follower({ type: "unsentKept", pending: listOf(key) });
      const chat = followers.get(key) ?? new Set();
      followers.set(key, chat.add(follower));
      return () => {
        chat.delete(follower);
        if (!signOuts.keeps()) clear();
      };
    },
  };
}

export const unsent = createUnsentStore(storage("sessionStorage"), drafts);
