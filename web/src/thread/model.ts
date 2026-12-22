import { MAX_TEXT_LENGTH, type ConversationSummary, type Message } from "@satchel/shared";
import { ApiError, NetworkError, SignedOut } from "../errors";
import { withMarker, withNewerMarkers } from "../chats/conversation";
import { calendarDaysBetween } from "../chats/time";

export interface PendingMessage {
  clientId: string;
  text: string;
  status: "sending" | "failed" | "rejected";
  error?: string;
}

export function textLength(text: string): number {
  return text.replace(/\r\n/gu, "\n").length;
}

export function isBlank(text: string): boolean {
  return text.trim().length === 0;
}

export function canSend(text: string): boolean {
  return !isBlank(text) && textLength(text) <= MAX_TEXT_LENGTH;
}

export const COUNTER_FROM = 3800;

/** Only a 4xx that arrived whole refuses the message. After anything else the server may have it. */
export function isRetryable(error: unknown): boolean {
  if (error instanceof NetworkError || error instanceof SignedOut) return true;
  if (error instanceof DOMException && error.name === "TimeoutError") return true;
  return error instanceof ApiError && (error.status < 400 || error.status >= 500);
}

export type Entrance = "none" | "sent" | "received";

export interface ThreadState {
  loaded: boolean;
  settled: boolean;
  conversation: ConversationSummary | null;
  messages: Message[];
  cursor: number;
  pending: PendingMessage[];
  entrances: ReadonlyMap<string, Entrance>;
  played: ReadonlySet<string>;
}

export const initialThreadState: ThreadState = {
  loaded: false,
  settled: false,
  conversation: null,
  messages: [],
  cursor: 0,
  pending: [],
  entrances: new Map(),
  played: new Set(),
};

/** What happens to an unsent message. unsent.ts makes these, and the open chat follows them. */
export type SendAction =
  | { type: "unsentKept"; pending: readonly PendingMessage[] }
  | { type: "sendStarted"; clientId: string; text: string }
  | { type: "sendSucceeded"; message: Message }
  | { type: "sendFailed"; clientId: string; retryable: boolean; error: string }
  | { type: "retryStarted"; clientId: string }
  | { type: "discarded"; clientId: string };

export type ThreadAction =
  | SendAction
  | { type: "loaded"; conversation: ConversationSummary; messages: Message[]; more?: boolean; quiet?: boolean }
  | { type: "received"; message: Message; quiet?: boolean }
  | { type: "seenMoved"; member: string; seenUpTo: number; seenAt: string }
  | { type: "entered"; key: string };

export function mergeMessages(existing: readonly Message[], incoming: readonly Message[]): Message[] {
  const bySeq = new Map<number, Message>();
  for (const message of existing) bySeq.set(message.seq, message);
  for (const message of incoming) if (!bySeq.has(message.seq)) bySeq.set(message.seq, message);
  return [...bySeq.values()].sort((a, b) => a.seq - b.seq);
}

export function reconcilePending(pending: readonly PendingMessage[], messages: readonly Message[]): PendingMessage[] {
  if (pending.length === 0) return [];
  const stored = new Set(messages.map((message) => message.clientId));
  return pending.filter((bubble) => !stored.has(bubble.clientId));
}

function setStatus(
  pending: readonly PendingMessage[],
  clientId: string,
  change: Pick<PendingMessage, "status"> & { error?: string },
): PendingMessage[] {
  return pending.map((bubble) => {
    if (bubble.clientId !== clientId) return bubble;
    const { error: _old, ...rest } = bubble;
    return { ...rest, ...change };
  });
}

export function pendingAfter(pending: readonly PendingMessage[], action: SendAction): PendingMessage[] {
  switch (action.type) {
    case "unsentKept":
      return [...action.pending];
    case "sendStarted":
      return [...pending, { clientId: action.clientId, text: action.text, status: "sending" }];
    case "sendSucceeded":
      return reconcilePending(pending, [action.message]);
    case "sendFailed":
      return setStatus(pending, action.clientId, {
        status: action.retryable ? "failed" : "rejected",
        ...(action.retryable ? {} : { error: action.error }),
      });
    case "retryStarted":
      return setStatus(pending, action.clientId, { status: "sending" });
    case "discarded":
      return pending.filter((bubble) => bubble.clientId !== action.clientId);
  }
}

function played(
  entrances: ReadonlyMap<string, Entrance>,
  keys: readonly string[],
  entrance: Entrance,
): ReadonlyMap<string, Entrance> {
  const fresh = keys.filter((key) => !entrances.has(key));
  if (fresh.length === 0) return entrances;
  const next = new Map(entrances);
  for (const key of fresh) next.set(key, entrance);
  return next;
}

function arrival(state: ThreadState, quiet: boolean | undefined): Entrance {
  return state.settled && quiet !== true ? "received" : "none";
}

export function entranceOf(state: ThreadState, key: string): Entrance {
  if (state.played.has(key)) return "none";
  return state.entrances.get(key) ?? "none";
}

export function sentHere(state: ThreadState, key: string): boolean {
  return state.entrances.get(key) === "sent";
}

export function threadReducer(state: ThreadState, action: ThreadAction): ThreadState {
  switch (action.type) {
    case "loaded": {
      const messages = mergeMessages(state.messages, action.messages);
      const last = action.messages.at(-1);
      return {
        ...state,
        loaded: true,
        settled: state.settled || action.more !== true,
        entrances: played(
          state.entrances,
          action.messages.map((message) => message.clientId),
          arrival(state, action.quiet),
        ),
        conversation: state.conversation
          ? withNewerMarkers(action.conversation, state.conversation)
          : action.conversation,
        messages,
        cursor: last ? Math.max(state.cursor, last.seq) : state.cursor,
        pending: reconcilePending(state.pending, messages),
      };
    }
    case "received": {
      const { message } = action;
      if (state.messages.some((shown) => shown.seq === message.seq)) return state;
      const messages = mergeMessages(state.messages, [message]);
      const { conversation } = state;
      return {
        ...state,
        messages,
        cursor: state.settled ? Math.max(state.cursor, message.seq) : state.cursor,
        pending: reconcilePending(state.pending, messages),
        entrances: played(state.entrances, [message.clientId], arrival(state, action.quiet)),
        conversation: conversation && {
          ...conversation,
          members: withMarker(conversation.members, message.sender, message.seq, message.sentAt),
          lastMessage:
            conversation.lastMessage && conversation.lastMessage.seq > message.seq ? conversation.lastMessage : message,
        },
      };
    }
    case "seenMoved": {
      const { conversation } = state;
      if (!conversation) return state;
      const members = withMarker(conversation.members, action.member, action.seenUpTo, action.seenAt);
      return members === conversation.members ? state : { ...state, conversation: { ...conversation, members } };
    }
    case "unsentKept":
      return { ...state, pending: reconcilePending(action.pending, state.messages) };
    case "sendStarted":
      if (state.pending.some((bubble) => bubble.clientId === action.clientId)) return state;
      return {
        ...state,
        pending: pendingAfter(state.pending, action),
        entrances: played(state.entrances, [action.clientId], "sent"),
      };
    case "sendSucceeded": {
      const messages = mergeMessages(state.messages, [action.message]);
      return {
        ...state,
        messages,
        pending: pendingAfter(state.pending, action),
        entrances: played(state.entrances, [action.message.clientId], "none"),
      };
    }
    case "sendFailed":
    case "retryStarted":
    case "discarded":
      return { ...state, pending: pendingAfter(state.pending, action) };
    case "entered":
      if (state.played.has(action.key)) return state;
      return { ...state, played: new Set(state.played).add(action.key) };
  }
}

const dayMonth = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const dayMonthYear = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

export function dayLabel(date: Date, now: Date): string {
  const days = calendarDaysBetween(date, now);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return (date.getFullYear() === now.getFullYear() ? dayMonth : dayMonthYear).format(date);
}

export type TimelineItem =
  | { kind: "day"; key: string; label: string }
  | { kind: "message"; key: string; message: Message }
  | { kind: "pending"; key: string; pending: PendingMessage };

export function buildTimeline(
  messages: readonly Message[],
  pending: readonly PendingMessage[],
  now: Date,
): TimelineItem[] {
  const items: TimelineItem[] = [];
  let previous: Date | null = null;
  const separate = (date: Date) => {
    if (previous === null || calendarDaysBetween(previous, date) !== 0) {
      items.push({
        kind: "day",
        key: `day-${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`,
        label: dayLabel(date, now),
      });
    }
    previous = date;
  };
  for (const message of messages) {
    separate(new Date(message.sentAt));
    items.push({ kind: "message", key: message.clientId, message });
  }
  for (const bubble of pending) {
    separate(now);
    items.push({ kind: "pending", key: bubble.clientId, pending: bubble });
  }
  return items;
}

interface RunPlace {
  startsRun: boolean;
  endsRun: boolean;
  gap: boolean;
}

function senderAt(timeline: readonly TimelineItem[], index: number, me: string): string | null {
  const item = timeline[index];
  if (item === undefined || item.kind === "day") return null;
  return item.kind === "pending" ? me : item.message.sender;
}

export function runPlace(timeline: readonly TimelineItem[], index: number, me: string): RunPlace {
  const sender = senderAt(timeline, index, me);
  const before = senderAt(timeline, index - 1, me);
  const after = senderAt(timeline, index + 1, me);
  return { startsRun: before !== sender, endsRun: after !== sender, gap: before !== null && before !== sender };
}

export function bubbleCount(state: Pick<ThreadState, "messages" | "pending">): number {
  return state.messages.length + state.pending.length;
}

type Follow = "stay" | "pin" | "pill";

export function followAdded(
  before: number | null,
  after: number,
  reader: { forced: boolean; atBottom: boolean },
): Follow {
  if (before !== null && after <= before) return "stay";
  return before === null || reader.forced || reader.atBottom ? "pin" : "pill";
}

export function followGrowth(before: number | null, after: number, reader: { atBottom: boolean }): "stay" | "pin" {
  return before !== null && after > before && reader.atBottom ? "pin" : "stay";
}

export function followShrink(before: number | null, after: number, reader: { atBottom: boolean }): "stay" | "pin" {
  return before !== null && after < before && reader.atBottom ? "pin" : "stay";
}

export const SEEN_BY_NAMES = 3;

export function seenByLabel(names: readonly string[]): string {
  const shown = names.slice(0, SEEN_BY_NAMES).join(", ");
  const more = names.length - SEEN_BY_NAMES;
  return `Seen by ${shown}${more > 0 ? ` +${more}` : ""}`;
}
