import type { ConversationSummary, LiveEvent } from "@satchel/shared";
import { useEffect, useSyncExternalStore } from "react";
import { listConversations, SignedOut } from "../api";
import { useMe } from "../auth/session";
import { live, useLiveConnected, useLiveConnection } from "../live";
import { closeReadNotifications } from "../push/shown";
import { applyLiveEvent, sortConversations } from "./conversation";

export const CHAT_LIST_POLL_MS = 10_000;

export interface ConversationsSnapshot {
  conversations: ConversationSummary[] | null;
  error: Error | null;
}

const EMPTY: ConversationsSnapshot = { conversations: null, error: null };

let snapshot = EMPTY;
let inFlight: Promise<void> | undefined;
/** The request whose answer counts. The answer of any older one is dropped. */
let latest = 0;
/** A live event came since the last list was asked for, so its answer may be from before the event. */
let overtaken = false;
/** Whose list the snapshot is. */
let owner: string | null = null;
let viewer: string | null = null;
const listeners = new Set<() => void>();

function publish(next: ConversationsSnapshot): void {
  const changed = next.conversations !== snapshot.conversations;
  snapshot = next;
  for (const listener of listeners) listener();
  if (changed) closeReadWhenLooking();
}

/** Only with the window in front: on a computer, a chat behind another window hasn't been looked at. */
function closeReadWhenLooking(): void {
  if (snapshot.conversations === null || typeof document === "undefined" || !document.hasFocus()) return;
  void closeReadNotifications(() => snapshot.conversations ?? []);
}

/** A request under way is shared, unless the answer has to be newer than it: `fresh` starts another. */
function load(fresh = false): Promise<void> {
  if (inFlight && !fresh) return inFlight;
  const turn = ++latest;
  inFlight = (async () => {
    try {
      let conversations: ConversationSummary[];
      do {
        overtaken = false;
        ({ conversations } = await listConversations());
      } while (turn === latest && overtaken);
      if (turn === latest) publish({ conversations: sortConversations(conversations), error: null });
    } catch (error) {
      if (turn === latest && !(error instanceof SignedOut)) {
        publish({ ...snapshot, error: error instanceof Error ? error : new Error(String(error)) });
      }
      throw error;
    }
  })().finally(() => {
    if (turn === latest) inFlight = undefined;
  });
  return inFlight;
}

/** The signed-in account, or null once signed out: another account starts with no list and no request under way. */
export function conversationsBelongTo(account: string | null): void {
  if (account === owner) return;
  owner = account;
  latest += 1;
  inFlight = undefined;
  publish(EMPTY);
}

/** `fresh` when the answer has to be newer than this moment. */
export function refreshConversations(fresh = false): Promise<void> {
  return load(fresh).catch(() => undefined);
}

async function catchUpConversations(): Promise<void> {
  try {
    // A request from before the connection may lack a message that no live event will bring.
    await load(true);
  } catch (error) {
    if (error instanceof SignedOut) return;
    throw error;
  }
}

export function applyToConversations(event: LiveEvent): void {
  overtaken = true;
  const conversations = snapshot.conversations;
  if (conversations === null || viewer === null) return;
  const update = applyLiveEvent(conversations, event, viewer);
  if (update.conversations !== conversations) publish({ ...snapshot, conversations: update.conversations });
  if (update.stale) void refreshConversations();
}

live.onConnect(catchUpConversations);
live.onEvent(applyToConversations);

// The list on the screen may be from before the window went away, when a chat with a new message read as read, and so
// may a request under way. Each answer that counts goes through `publish`, which looks for read chats.
if (typeof window !== "undefined") {
  window.addEventListener?.("focus", () => {
    if (snapshot.conversations !== null) void refreshConversations(true);
  });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): ConversationsSnapshot {
  return snapshot;
}

export function useConversations(): ConversationsSnapshot {
  return useSyncExternalStore(subscribe, getSnapshot);
}

export function useConversationSummary(id: string): ConversationSummary | undefined {
  return useConversations().conversations?.find((conversation) => conversation.id === id);
}

export function useLiveChats(): boolean {
  const { subject } = useMe();
  useEffect(() => {
    viewer = subject;
  }, [subject]);
  useLiveConnection();
  return useLiveConnected();
}
