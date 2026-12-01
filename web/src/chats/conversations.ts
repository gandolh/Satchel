import type { ConversationSummary, LiveEvent } from "@satchel/shared";
import { useEffect, useSyncExternalStore } from "react";
import { listConversations, SignedOut } from "../api";
import { useMe } from "../auth/session";
import { live, useLiveConnected, useLiveConnection } from "../live";
import { applyLiveEvent, sortConversations } from "./conversation";

export const CHAT_LIST_POLL_MS = 10_000;

export interface ConversationsSnapshot {
  conversations: ConversationSummary[] | null;
  error: Error | null;
}

let snapshot: ConversationsSnapshot = { conversations: null, error: null };
let inFlight: Promise<void> | undefined;
let viewer: string | null = null;
const listeners = new Set<() => void>();

function publish(next: ConversationsSnapshot): void {
  snapshot = next;
  for (const listener of listeners) listener();
}

function load(): Promise<void> {
  inFlight ??= (async () => {
    try {
      const { conversations } = await listConversations();
      publish({ conversations: sortConversations(conversations), error: null });
    } catch (error) {
      if (!(error instanceof SignedOut)) {
        publish({ ...snapshot, error: error instanceof Error ? error : new Error(String(error)) });
      }
      throw error;
    }
  })().finally(() => {
    inFlight = undefined;
  });
  return inFlight;
}

export function refreshConversations(): Promise<void> {
  return load().catch(() => undefined);
}

async function catchUpConversations(): Promise<void> {
  try {
    await load();
  } catch (error) {
    if (error instanceof SignedOut) return;
    throw error;
  }
}

export function applyToConversations(event: LiveEvent): void {
  const conversations = snapshot.conversations;
  if (conversations === null || viewer === null) return;
  const update = applyLiveEvent(conversations, event, viewer);
  if (update.conversations !== conversations) publish({ ...snapshot, conversations: update.conversations });
  if (update.stale) void refreshConversations();
}

live.onConnect(catchUpConversations);
live.onEvent(applyToConversations);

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
