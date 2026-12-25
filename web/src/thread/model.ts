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
  /** Every message is there from the last one you had seen to the newest one. "Seen" covers them all, so it waits. */
  settled: boolean;
  conversation: ConversationSummary | null;
  messages: Message[];
  /** Nothing is missing from `oldest` to `cursor`, and `older` says that the server has some before. */
  oldest: number;
  cursor: number;
  older: boolean;
  /** Where the list began. The messages below came in above what was there. */
  startedAt: number;
  /** Your marker when the chat opened. */
  seenBefore: number;
  pending: PendingMessage[];
  /** The client IDs of all that was ever in `pending`. Such a message moves your marker, whatever you have seen. */
  written: ReadonlySet<string>;
  entrances: ReadonlyMap<string, Entrance>;
  played: ReadonlySet<string>;
}

export const initialThreadState: ThreadState = {
  loaded: false,
  settled: false,
  conversation: null,
  messages: [],
  oldest: 0,
  cursor: 0,
  older: false,
  startedAt: 0,
  seenBefore: Number.POSITIVE_INFINITY,
  pending: [],
  written: new Set(),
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

/**
 * An answer to one of three questions: the newest messages, the last ones below `before`, or the ones after the cursor.
 * Only the first two come with `older`. A server from before that has no newest page, and counts up from the first
 * message instead.
 */
interface PageAction {
  type: "loaded";
  conversation: ConversationSummary;
  messages: Message[];
  before?: number;
  older?: boolean;
  /** Your marker in this answer. */
  seenUpTo?: number;
  /** There may be messages after these. */
  more?: boolean;
  quiet?: boolean;
}

export type ThreadAction =
  | SendAction
  | PageAction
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

type Held = Pick<ThreadState, "messages" | "oldest" | "cursor" | "older" | "startedAt">;

const fromSeq = (first: number, messages: readonly Message[]) => messages.filter(({ seq }) => seq >= first);

/**
 * Where the messages of an answer go. A newest page above everything that is there starts the list again, since some may
 * be missing between them. Once the thread is settled the list stays, "seen" was sent for it, and the page asks upwards.
 */
function withPage(state: ThreadState, page: PageAction): Held {
  const { messages, oldest, cursor, older, startedAt } = state;
  const first = page.messages[0]?.seq ?? 0;
  const last = page.messages.at(-1)?.seq ?? 0;
  if (page.older === undefined) {
    const later = fromSeq(oldest, page.messages);
    return { messages: mergeMessages(messages, later), oldest, cursor: Math.max(cursor, last), older, startedAt };
  }
  const isNewest = page.before === undefined;
  if (!state.loaded || (isNewest && first > cursor && !state.settled)) {
    const rest = fromSeq(first, messages);
    return {
      messages: mergeMessages(rest, page.messages),
      oldest: first,
      cursor: last,
      older: page.older,
      startedAt: first,
    };
  }
  const touches = isNewest ? first <= cursor && last >= oldest : (page.before ?? 0) >= oldest;
  if (!touches) return state;
  return {
    messages: mergeMessages(messages, page.messages),
    oldest: Math.min(oldest, first),
    cursor: Math.max(cursor, last),
    older: first <= oldest ? page.older : older,
    startedAt,
  };
}

function reachesSeen({ messages, oldest, older }: Held, seenBefore: number, written: ReadonlySet<string>): boolean {
  if (!older) return true;
  const last = messages.find(({ seq }) => seq === seenBefore);
  return oldest <= seenBefore && !(last && written.has(last.clientId));
}

/** A message below the list comes in with its page, never by itself. */
function withMessage(state: ThreadState, message: Message): Message[] {
  return message.seq < state.oldest ? state.messages : mergeMessages(state.messages, [message]);
}

export function threadReducer(state: ThreadState, action: ThreadAction): ThreadState {
  switch (action.type) {
    case "loaded": {
      const held = withPage(state, action);
      const seenBefore = Math.min(state.seenBefore, action.seenUpTo ?? 0);
      return {
        ...state,
        ...held,
        loaded: true,
        settled: state.settled || (action.more !== true && reachesSeen(held, seenBefore, state.written)),
        seenBefore,
        entrances: played(
          state.entrances,
          action.messages.map((message) => message.clientId),
          arrival(state, action.quiet === true || action.before !== undefined),
        ),
        conversation: state.conversation
          ? withNewerMarkers(action.conversation, state.conversation)
          : action.conversation,
        pending: reconcilePending(state.pending, action.messages),
      };
    }
    case "received": {
      const { message } = action;
      if (state.messages.some((shown) => shown.seq === message.seq)) return state;
      const { conversation } = state;
      return {
        ...state,
        messages: withMessage(state, message),
        cursor: state.settled ? Math.max(state.cursor, message.seq) : state.cursor,
        pending: reconcilePending(state.pending, [message]),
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
      return {
        ...state,
        pending: reconcilePending(action.pending, state.messages),
        written: new Set([...state.written, ...action.pending.map(({ clientId }) => clientId)]),
      };
    case "sendStarted":
      if (state.pending.some((bubble) => bubble.clientId === action.clientId)) return state;
      return {
        ...state,
        pending: pendingAfter(state.pending, action),
        written: new Set(state.written).add(action.clientId),
        entrances: played(state.entrances, [action.clientId], "sent"),
      };
    case "sendSucceeded":
      return {
        ...state,
        messages: withMessage(state, action.message),
        pending: pendingAfter(state.pending, action),
        entrances: played(state.entrances, [action.message.clientId], "none"),
      };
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

/** Without the messages of older pages: nobody has to be told of them. */
export function bubbleCount(state: Pick<ThreadState, "messages" | "pending" | "startedAt">): number {
  return fromSeq(state.startedAt, state.messages).length + state.pending.length;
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
