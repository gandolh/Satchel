import type { ConversationSummary, Message } from "@satchel/shared";
import { describe, expect, it } from "vitest";
import { ApiError, NetworkError } from "../errors";
import {
  bubbleCount,
  buildTimeline,
  canSend,
  dayLabel,
  entranceOf,
  followAdded,
  followGrowth,
  followShrink,
  initialThreadState,
  isRetryable,
  runPlace,
  seenByLabel,
  sentHere,
  textLength,
  threadReducer,
  type ThreadState,
} from "./model";

const CONVERSATION: ConversationSummary = {
  id: "c1",
  kind: "inbox",
  title: null,
  members: [],
  lastMessage: null,
  unreadCount: 0,
};

function message(seq: number, clientId: string, sentAt = "2026-10-09T08:00:00.000Z", sender = "me"): Message {
  return { seq, conversationId: "c1", sender, clientId, text: `text ${seq}`, sentAt };
}

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";

function run(state: ThreadState, ...actions: Parameters<typeof threadReducer>[1][]): ThreadState {
  return actions.reduce(threadReducer, state);
}

describe("pending bubble reconciliation", () => {
  it("replaces the pending bubble with the stored message on a send answer", () => {
    const state = run(
      initialThreadState,
      { type: "sendStarted", clientId: A, text: "hello" },
      { type: "sendSucceeded", message: message(5, A) },
    );
    expect(state.pending).toEqual([]);
    expect(state.messages.map((m) => m.seq)).toEqual([5]);
  });

  it("drops the pending bubble when a poll returns its message first, then ignores the send answer", () => {
    const state = run(
      initialThreadState,
      { type: "sendStarted", clientId: A, text: "hello" },
      { type: "loaded", conversation: CONVERSATION, messages: [message(5, A)] },
      { type: "sendSucceeded", message: message(5, A) },
    );
    expect(state.pending).toEqual([]);
    expect(state.messages).toHaveLength(1);
  });

  it("keeps other pending bubbles", () => {
    const state = run(
      initialThreadState,
      { type: "sendStarted", clientId: A, text: "one" },
      { type: "sendStarted", clientId: B, text: "two" },
      { type: "sendSucceeded", message: message(5, A) },
    );
    expect(state.pending.map((p) => p.clientId)).toEqual([B]);
  });

  it("does not let a send answer move the polling cursor past an unpolled message", () => {
    const state = run(
      initialThreadState,
      { type: "loaded", conversation: CONVERSATION, messages: [message(3, "c3")] },
      { type: "sendStarted", clientId: A, text: "hello" },
      { type: "sendSucceeded", message: message(5, A) },
    );
    expect(state.cursor).toBe(3);
    const next = run(state, {
      type: "loaded",
      conversation: CONVERSATION,
      messages: [message(4, "c4", "2026-10-09T08:00:00.000Z", "claude"), message(5, A)],
    });
    expect(next.messages.map((m) => m.seq)).toEqual([3, 4, 5]);
    expect(next.cursor).toBe(5);
  });

  it("does not let a live message between two pages move the polling cursor past the next page", () => {
    const state = run(
      initialThreadState,
      { type: "loaded", conversation: CONVERSATION, messages: [message(3, "c3")], more: true },
      { type: "received", message: message(5, "c5") },
    );
    expect(state.cursor).toBe(3);
    const next = run(state, {
      type: "loaded",
      conversation: CONVERSATION,
      messages: [message(4, "c4"), message(5, "c5")],
    });
    expect(next.messages.map((m) => m.seq)).toEqual([3, 4, 5]);
    expect(next.cursor).toBe(5);
  });
});

describe("failed then retry", () => {
  it("marks a retryable failure failed and keeps the client ID and text through the retry", () => {
    let state = run(
      initialThreadState,
      { type: "sendStarted", clientId: A, text: "hello" },
      { type: "sendFailed", clientId: A, retryable: true, error: "x" },
    );
    expect(state.pending).toEqual([{ clientId: A, text: "hello", status: "failed" }]);
    state = run(state, { type: "retryStarted", clientId: A });
    expect(state.pending).toEqual([{ clientId: A, text: "hello", status: "sending" }]);
    state = run(state, { type: "sendSucceeded", message: message(7, A) });
    expect(state.pending).toEqual([]);
    expect(state.messages).toHaveLength(1);
  });

  it("marks a 400 or 409 rejected with the server's message", () => {
    const state = run(
      initialThreadState,
      { type: "sendStarted", clientId: A, text: "hello" },
      { type: "sendFailed", clientId: A, retryable: false, error: "Too long" },
    );
    expect(state.pending[0]).toEqual({ clientId: A, text: "hello", status: "rejected", error: "Too long" });
  });

  it("classifies errors", () => {
    expect(isRetryable(new NetworkError(new TypeError("offline")))).toBe(true);
    expect(isRetryable(new DOMException("timed out", "TimeoutError"))).toBe(true);
    expect(isRetryable(new ApiError(502, null, "bad gateway"))).toBe(true);
    expect(isRetryable(new ApiError(409, "client_id_conflict", "no"))).toBe(false);
    expect(isRetryable(new ApiError(400, "invalid_request", "no"))).toBe(false);
  });

  it("offers a retry after an answer that says yes in words the app can't read", () => {
    expect(isRetryable(new ApiError(201, null, "what?"))).toBe(true);
  });
});

describe("day separators", () => {
  const local = (d: number, h: number, m: number) => new Date(2026, 9, d, h, m).toISOString();

  it("starts a new day across midnight, not after 24 hours", () => {
    const now = new Date(2026, 9, 9, 12, 0);
    const items = buildTimeline(
      [
        message(1, A, local(7, 23, 59)),
        message(2, B, local(8, 0, 1)),
        message(3, "00000000-0000-4000-8000-00000000000c", local(8, 23, 0)),
      ],
      [],
      now,
    );
    expect(items.filter((i) => i.kind === "day").map((i) => (i.kind === "day" ? i.label : ""))).toEqual([
      "7 Oct",
      "Yesterday",
    ]);
  });

  it("puts pending bubbles under Today and labels the days", () => {
    const now = new Date(2026, 9, 9, 0, 5);
    const items = buildTimeline(
      [message(1, A, local(8, 23, 58))],
      [{ clientId: B, text: "late", status: "sending" }],
      now,
    );
    expect(items.map((i) => i.kind)).toEqual(["day", "message", "day", "pending"]);
    expect(dayLabel(new Date(2026, 9, 9, 8), now)).toBe("Today");
    expect(dayLabel(new Date(2025, 11, 31, 8), now)).toBe("31 Dec 2025");
  });
});

describe("composer rules", () => {
  it("counts a pasted CRLF as one character and blocks blank or too-long text", () => {
    expect(textLength("a\r\nb")).toBe(3);
    expect(canSend("   \n ")).toBe(false);
    expect(canSend("hi")).toBe(true);
    expect(canSend("x".repeat(4001))).toBe(false);
    expect(canSend("x".repeat(4000))).toBe(true);
  });
});

describe("a chat opens at its newest messages", () => {
  const NONE: Message[] = [];
  const seqs = (state: ThreadState) => state.messages.map(({ seq }) => seq);
  const from = (first: number, last: number) =>
    Array.from({ length: last - first + 1 }, (_, i) => message(first + i, `c${first + i}`, undefined, "friend"));
  const newest = (messages: Message[], older: boolean, seenUpTo: number) =>
    ({ type: "loaded", conversation: CONVERSATION, messages, older, seenUpTo }) as const;
  const below = (before: number, messages: Message[], older: boolean, seenUpTo = 0) =>
    ({ type: "loaded", conversation: CONVERSATION, messages, before, older, seenUpTo }) as const;

  it("one page is enough when what you saw last is in it", () => {
    const state = run(initialThreadState, newest(from(5, 7), true, 5));
    expect(state).toMatchObject({ loaded: true, settled: true, oldest: 5, cursor: 7, older: true });
  });

  it("one page is enough for a short chat, and for an empty one", () => {
    expect(run(initialThreadState, newest(from(1, 2), false, 0))).toMatchObject({ settled: true, older: false });
    const empty = run(initialThreadState, newest(NONE, false, 0));
    expect(empty).toMatchObject({ loaded: true, settled: true, cursor: 0, older: false });
    expect(run(empty, { type: "received", message: message(9, "c9") }).cursor).toBe(9);
  });

  it("settles once the older pages reach what you saw last", () => {
    const one = run(initialThreadState, newest(from(7, 8), true, 4));
    expect(one.settled).toBe(false);
    const two = run(one, below(7, from(5, 6), true, 4));
    expect(two).toMatchObject({ settled: false, oldest: 5, cursor: 8, older: true });
    const three = run(two, below(5, from(3, 4), true, 4));
    expect(three).toMatchObject({ settled: true, oldest: 3, cursor: 8, older: true });
    expect(seqs(three)).toEqual([3, 4, 5, 6, 7, 8]);
  });

  it("a page upwards after a failed opening doesn't settle it: what you haven't seen is still below", () => {
    const opened = run(initialThreadState, newest(from(7, 8), true, 4));
    const later = run(opened, { type: "loaded", conversation: CONVERSATION, messages: from(9, 9), seenUpTo: 4 });
    expect(later).toMatchObject({ settled: false, oldest: 7, cursor: 9, older: true });
  });

  it("a message you write before the older pages are in doesn't count as having seen them", () => {
    const writtenBetween = run(
      initialThreadState,
      newest(from(7, 8), true, 4),
      { type: "sendStarted", clientId: A, text: "hello" },
      { type: "sendSucceeded", message: message(9, A) },
      below(7, from(5, 6), true, 9),
    );
    expect(writtenBetween.settled).toBe(false);
    expect(run(writtenBetween, below(5, from(3, 4), true, 9)).settled, "what you had seen is there").toBe(true);

    const writtenFirst = run(
      initialThreadState,
      { type: "sendStarted", clientId: A, text: "hello" },
      { type: "sendSucceeded", message: message(9, A) },
      newest([message(8, "c8", undefined, "friend"), message(9, A)], true, 9),
    );
    expect(writtenFirst.settled).toBe(false);
    expect(run(writtenFirst, below(8, from(6, 7), true, 9)).settled).toBe(false);
    expect(run(writtenFirst, below(8, from(6, 7), false, 9)).settled).toBe(true);
  });

  it("a kept message that the server had stored doesn't count as having seen the ones before it either", () => {
    const kept = run(
      initialThreadState,
      { type: "unsentKept", pending: [{ clientId: A, text: "hello", status: "failed" }] },
      newest([message(8, "c8", undefined, "friend"), message(9, A)], true, 9),
    );
    expect(kept.pending).toEqual([]);
    expect(kept.settled).toBe(false);
  });

  it("starts again at a newest page that doesn't touch what is there", () => {
    const first = run(initialThreadState, newest(from(5, 6), true, 2));
    const again = run(first, newest(from(9, 10), true, 2));
    expect(seqs(again)).toEqual([9, 10]);
    expect(again).toMatchObject({ settled: false, oldest: 9, cursor: 10, older: true });
    const late = run(again, below(5, from(3, 4), true, 2));
    expect(seqs(late), "a page below a gap").toEqual([9, 10]);
    expect(late).toMatchObject({ settled: false, oldest: 9, older: true });
  });

  it("joins a newest page that touches, from either side, and leaves out one from before the list", () => {
    const opened = run(initialThreadState, newest(from(5, 7), true, 2));
    const up = run(opened, newest(from(7, 9), true, 2));
    expect(seqs(up)).toEqual([5, 6, 7, 8, 9]);
    expect(up).toMatchObject({ oldest: 5, cursor: 9 });
    const down = run(opened, newest(from(4, 6), false, 2));
    expect(seqs(down)).toEqual([4, 5, 6, 7]);
    expect(down).toMatchObject({ oldest: 4, cursor: 7, older: false, settled: true });
    const before = run(opened, newest(from(2, 3), true, 2));
    expect(seqs(before)).toEqual([5, 6, 7]);
    expect(before).toMatchObject({ oldest: 5, cursor: 7, older: true, settled: false });
  });

  it("never takes away what you have been told is seen: a settled chat asks upwards instead of starting again", () => {
    const settled = run(initialThreadState, newest(from(1, 2), false, 0));
    const late = run(settled, newest(from(5, 6), true, 2));
    expect(seqs(late)).toEqual([1, 2]);
    expect(late).toMatchObject({ settled: true, oldest: 1, cursor: 2, older: false });
  });

  it("drops the live messages below the first page, and keeps the ones above it", () => {
    const state = run(
      initialThreadState,
      { type: "received", message: message(3, "c3") },
      { type: "received", message: message(9, "c9") },
      newest(from(5, 8), true, 0),
    );
    expect(seqs(state)).toEqual([5, 6, 7, 8, 9]);
  });

  it("leaves a message below the list to its page, and takes its unsent bubble away", () => {
    const opened = run(
      initialThreadState,
      { type: "unsentKept", pending: [{ clientId: A, text: "hello", status: "failed" }] },
      newest(from(5, 6), true, 5),
    );
    const answers: Parameters<typeof threadReducer>[1][] = [
      { type: "sendSucceeded", message: message(2, A) },
      { type: "received", message: message(2, A) },
    ];
    for (const answer of answers) {
      const state = run(opened, answer);
      expect(seqs(state), answer.type).toEqual([5, 6]);
      expect(state.pending, answer.type).toEqual([]);
      expect(state.cursor, answer.type).toBe(6);
    }
    const late = run(opened, { type: "loaded", conversation: CONVERSATION, messages: from(3, 7), seenUpTo: 5 });
    expect(seqs(late), "a page upwards from before the list").toEqual([5, 6, 7]);
  });

  it("an older page plays no entrance and doesn't count as added", () => {
    const opened = run(initialThreadState, newest(from(5, 6), true, 6));
    const older = run(opened, below(5, from(3, 4), true, 6));
    expect(entranceOf(older, "c3")).toBe("none");
    expect(bubbleCount(older)).toBe(bubbleCount(opened));
    const arrived = run(older, { type: "received", message: message(7, "c7", undefined, "friend") });
    expect(followAdded(bubbleCount(older), bubbleCount(arrived), { forced: false, atBottom: false })).toBe("pill");
  });
});

describe("live events", () => {
  const T1 = "2026-10-09T08:01:00.000Z";
  const T2 = "2026-10-09T08:02:00.000Z";
  const DIRECT: ConversationSummary = {
    id: "c1",
    kind: "direct",
    title: null,
    members: [
      { id: "me", displayName: "Me", seenUpTo: 0, seenAt: null },
      { id: "friend", displayName: "Friend", seenUpTo: 0, seenAt: null },
    ],
    lastMessage: null,
    unreadCount: 0,
  };
  const marker = (state: ThreadState, id: string) => state.conversation?.members.find((m) => m.id === id);

  it("a received message is shown once, moves the cursor once loaded, and the sender's marker with it", () => {
    const loaded = run(initialThreadState, { type: "loaded", conversation: DIRECT, messages: [message(3, "c3")] });
    const state = run(
      loaded,
      { type: "received", message: message(7, "c7", T1, "friend") },
      { type: "received", message: message(7, "c7", T1, "friend") },
    );
    expect(state.messages.map((m) => m.seq)).toEqual([3, 7]);
    expect(state.cursor).toBe(7);
    expect(marker(state, "friend")).toMatchObject({ seenUpTo: 7, seenAt: T1 });
    expect(state.conversation?.lastMessage?.seq).toBe(7);
  });

  it("an event before the first load answers is shown but leaves the cursor to the load", () => {
    const early = run(initialThreadState, { type: "received", message: message(9, "c9", T1, "friend") });
    expect(early.cursor).toBe(0);
    expect(early.messages.map((m) => m.seq)).toEqual([9]);
    const state = run(early, { type: "loaded", conversation: DIRECT, messages: [message(4, "c4")] });
    expect(state.messages.map((m) => m.seq)).toEqual([4, 9]);
    expect(state.cursor).toBe(4);
  });

  it("my own message's event replaces its pending bubble, before or after the send answer", () => {
    const state = run(
      initialThreadState,
      { type: "loaded", conversation: DIRECT, messages: [] },
      { type: "sendStarted", clientId: A, text: "hello" },
      { type: "received", message: message(5, A, T1, "me") },
      { type: "sendSucceeded", message: message(5, A, T1, "me") },
    );
    expect(state.pending).toEqual([]);
    expect(state.messages.map((m) => m.seq)).toEqual([5]);
  });

  it("a seen event moves that member's marker forward only", () => {
    const loaded = run(initialThreadState, { type: "loaded", conversation: DIRECT, messages: [] });
    const state = run(
      loaded,
      { type: "seenMoved", member: "friend", seenUpTo: 6, seenAt: T2 },
      { type: "seenMoved", member: "friend", seenUpTo: 4, seenAt: T1 },
    );
    expect(marker(state, "friend")).toMatchObject({ seenUpTo: 6, seenAt: T2 });
    expect(run(initialThreadState, { type: "seenMoved", member: "friend", seenUpTo: 6, seenAt: T2 })).toBe(
      initialThreadState,
    );
  });

  it("an older fetch answer doesn't move a marker back that an event moved", () => {
    const state = run(
      initialThreadState,
      { type: "loaded", conversation: DIRECT, messages: [] },
      { type: "seenMoved", member: "friend", seenUpTo: 6, seenAt: T2 },
      { type: "loaded", conversation: DIRECT, messages: [] },
    );
    expect(marker(state, "friend")).toMatchObject({ seenUpTo: 6, seenAt: T2 });
  });
});

describe("the played-key set", () => {
  const T1 = "2026-10-09T08:01:00.000Z";
  const friend = (seq: number, clientId: string) => message(seq, clientId, T1, "friend");
  const opened = run(
    initialThreadState,
    { type: "loaded", conversation: CONVERSATION, messages: [message(1, "c1"), friend(2, "c2")], more: true },
    { type: "loaded", conversation: CONVERSATION, messages: [friend(3, "c3")] },
  );

  it("plays nothing for a thread's first load, every page of it", () => {
    const firstPage = run(initialThreadState, {
      type: "loaded",
      conversation: CONVERSATION,
      messages: [message(1, "c1"), friend(2, "c2")],
      more: true,
    });
    expect(firstPage.settled).toBe(false);
    expect(opened.settled).toBe(true);
    for (const key of ["c1", "c2", "c3"]) expect(entranceOf(opened, key), key).toBe("none");
  });

  it("plays a new live message once, and a later fetch of it doesn't play it again", () => {
    const arrived = run(opened, { type: "received", message: friend(4, "c4") });
    expect(entranceOf(arrived, "c4")).toBe("received");
    const polled = run(arrived, { type: "loaded", conversation: CONVERSATION, messages: [friend(4, "c4")] });
    expect(entranceOf(polled, "c4")).toBe("received");
    expect(polled.entrances).toBe(arrived.entrances);
  });

  it("plays a message fetched by a poll after the first load", () => {
    const polled = run(opened, { type: "loaded", conversation: CONVERSATION, messages: [friend(4, "c4")] });
    expect(entranceOf(polled, "c4")).toBe("received");
  });

  it("plays nothing for a message that comes in while the reader is higher up", () => {
    const live = run(opened, { type: "received", message: friend(4, "c4"), quiet: true });
    expect(entranceOf(live, "c4")).toBe("none");
    const polled = run(opened, {
      type: "loaded",
      conversation: CONVERSATION,
      messages: [friend(4, "c4")],
      quiet: true,
    });
    expect(entranceOf(polled, "c4")).toBe("none");
  });

  it("doesn't replay a confirmed pending bubble, whichever answer confirms it", () => {
    const sending = run(opened, { type: "sendStarted", clientId: A, text: "hello" });
    expect(entranceOf(sending, A)).toBe("sent");
    const confirmations: Parameters<typeof threadReducer>[1][] = [
      { type: "sendSucceeded", message: message(5, A) },
      { type: "received", message: message(5, A) },
      { type: "loaded", conversation: CONVERSATION, messages: [message(5, A)] },
    ];
    for (const confirmation of confirmations) {
      const confirmed = run(sending, confirmation);
      expect(confirmed.pending, confirmation.type).toEqual([]);
      expect(entranceOf(confirmed, A), confirmation.type).toBe("sent");
    }
  });

  it("plays an entrance once: after it ends, the bubble has none, wherever it moves", () => {
    const sending = run(opened, { type: "sendStarted", clientId: A, text: "hello" });
    const entered = run(sending, { type: "entered", key: A });
    expect(entranceOf(entered, A)).toBe("none");
    expect(run(entered, { type: "entered", key: A })).toBe(entered);
    const later = run(
      entered,
      { type: "sendStarted", clientId: "c9", text: "and another" },
      { type: "sendSucceeded", message: message(5, "c9") },
      { type: "sendFailed", clientId: A, retryable: true, error: "offline" },
    );
    expect(entranceOf(later, A)).toBe("none");
    expect(entranceOf(later, "c9")).toBe("sent");
    const confirmed = run(entered, { type: "sendSucceeded", message: message(5, A) });
    expect(entranceOf(confirmed, A)).toBe("none");
    expect(sentHere(confirmed, A)).toBe(true);
  });

  it("knows which bubbles were sent here, for the tick that draws in", () => {
    const arrived = run(opened, { type: "received", message: friend(4, "c4") });
    expect(sentHere(arrived, "c4")).toBe(false);
    expect(sentHere(opened, "c1")).toBe(false);
  });

  it("keeps a failed bubble's entrance through the retry", () => {
    const retried = run(
      opened,
      { type: "sendStarted", clientId: A, text: "hello" },
      { type: "sendFailed", clientId: A, retryable: true, error: "offline" },
      { type: "retryStarted", clientId: A },
    );
    expect(entranceOf(retried, A)).toBe("sent");
  });
});

describe("a pending bubble's place in its run", () => {
  const local = (minute: number) => new Date(2026, 9, 9, 10, minute).toISOString();
  const now = new Date(2026, 9, 9, 12, 0);
  const mine = (seq: number, clientId: string) => message(seq, clientId, local(seq));
  const theirs = (seq: number, clientId: string) => message(seq, clientId, local(seq), "friend");
  const open = (...messages: Message[]) =>
    run(initialThreadState, { type: "loaded", conversation: CONVERSATION, messages });
  const place = (state: ThreadState, key: string) => {
    const timeline = buildTimeline(state.messages, state.pending, now);
    return runPlace(
      timeline,
      timeline.findIndex((item) => item.key === key),
      "me",
    );
  };

  it("takes the run gap after someone else's message, and keeps it when its message is stored", () => {
    const sending = run(open(mine(1, "c1"), theirs(2, "c2")), { type: "sendStarted", clientId: A, text: "reply" });
    expect(place(sending, A)).toEqual({ startsRun: true, endsRun: true, gap: true });
    const stored = run(sending, { type: "sendSucceeded", message: mine(3, A) });
    expect(place(stored, A)).toEqual(place(sending, A));
  });

  it("stays joined after your own message, with the corners its stored message will have", () => {
    const sending = run(open(theirs(1, "c1"), mine(2, "c2")), { type: "sendStarted", clientId: A, text: "and" });
    expect(place(sending, A)).toEqual({ startsRun: false, endsRun: true, gap: false });
    expect(place(sending, "c2")).toEqual({ startsRun: true, endsRun: false, gap: true });
    const stored = run(sending, { type: "sendSucceeded", message: mine(3, A) });
    for (const key of [A, "c2"]) expect(place(stored, key), key).toEqual(place(sending, key));
  });

  it("keeps its place when it fails, and pending bubbles join each other", () => {
    const failed = run(
      open(mine(1, "c1"), theirs(2, "c2")),
      { type: "sendStarted", clientId: A, text: "one" },
      { type: "sendFailed", clientId: A, retryable: true, error: "offline" },
      { type: "sendStarted", clientId: B, text: "two" },
    );
    expect(place(failed, A)).toEqual({ startsRun: true, endsRun: false, gap: true });
    expect(place(failed, B)).toEqual({ startsRun: false, endsRun: true, gap: false });
  });
});

describe("following what was added", () => {
  const T = "2026-10-09T08:01:00.000Z";
  const friend = (seq: number, clientId: string) => message(seq, clientId, T, "friend");
  const opened = run(initialThreadState, {
    type: "loaded",
    conversation: CONVERSATION,
    messages: [message(1, "c1"), friend(2, "c2")],
  });
  const atBottom = { forced: false, atBottom: true };
  const scrolledUp = { forced: false, atBottom: false };
  const follows = (from: ThreadState, to: ThreadState, reader = atBottom) =>
    followAdded(bubbleCount(from), bubbleCount(to), reader);
  const tail = (state: ThreadState) => buildTimeline(state.messages, state.pending, new Date(T)).at(-1)?.key;

  it("pins the first load, and your own send even when scrolled up", () => {
    expect(followAdded(null, bubbleCount(opened), scrolledUp)).toBe("pin");
    const sending = run(opened, { type: "sendStarted", clientId: A, text: "hi" });
    expect(follows(opened, sending, { forced: true, atBottom: false })).toBe("pin");
  });

  it("pins an arrival above a held bubble at the bottom, and raises the pill when scrolled up", () => {
    const sending = run(opened, { type: "sendStarted", clientId: A, text: "hi" });
    const failed = run(sending, { type: "sendFailed", clientId: A, retryable: true, error: "offline" });
    for (const held of [sending, failed]) {
      const arrived = run(held, { type: "received", message: friend(3, "c3") });
      expect(tail(arrived)).toBe(A);
      expect(follows(held, arrived)).toBe("pin");
      expect(follows(held, arrived, scrolledUp)).toBe("pill");
    }
  });

  it("does neither for a confirmation, a reorder or a refresh that returns what is shown", () => {
    const two = run(
      opened,
      { type: "sendStarted", clientId: A, text: "held" },
      { type: "sendStarted", clientId: B, text: "quick" },
    );
    const reordered = run(two, { type: "sendSucceeded", message: message(3, B) });
    expect([tail(two), tail(reordered)]).toEqual([B, A]);
    const confirmed = run(reordered, { type: "sendSucceeded", message: message(4, A) });
    const refreshed = run(confirmed, { type: "loaded", conversation: CONVERSATION, messages: confirmed.messages });
    for (const [from, to] of [
      [two, reordered],
      [reordered, confirmed],
      [confirmed, refreshed],
    ] as const) {
      expect(follows(from, to)).toBe("stay");
      expect(follows(from, to, scrolledUp)).toBe("stay");
    }
  });
});

describe("following growth", () => {
  const atBottom = { atBottom: true };
  const scrolledUp = { atBottom: false };

  it("pins when the list grows at the bottom", () => {
    expect(followGrowth(2400, 2408, atBottom)).toBe("pin");
  });

  it("moves nothing scrolled up, and never raises the pill", () => {
    expect(followGrowth(2400, 2408, scrolledUp)).toBe("stay");
  });

  it("leaves the first measure, a shrink and no change alone", () => {
    expect(followGrowth(null, 2400, atBottom)).toBe("stay");
    expect(followGrowth(2408, 2400, atBottom)).toBe("stay");
    expect(followGrowth(2400, 2400, atBottom)).toBe("stay");
  });

  it("covers a send that fails, which the count rule leaves alone", () => {
    const opened = run(initialThreadState, {
      type: "loaded",
      conversation: CONVERSATION,
      messages: [message(1, "c1")],
    });
    const sending = run(opened, { type: "sendStarted", clientId: A, text: "hi" });
    const failed = run(sending, { type: "sendFailed", clientId: A, retryable: true, error: "offline" });
    expect(followAdded(bubbleCount(sending), bubbleCount(failed), { forced: false, atBottom: true })).toBe("stay");
    expect(followGrowth(2400, 2408, atBottom)).toBe("pin");
  });
});

describe("followShrink", () => {
  it("pins when the scroller gets shorter at the bottom", () => {
    expect(followShrink(715, 669, { atBottom: true })).toBe("pin");
  });

  it("moves nothing when the reader had scrolled up", () => {
    expect(followShrink(715, 669, { atBottom: false })).toBe("stay");
  });

  it("leaves the first measure, a growth and no change alone", () => {
    expect(followShrink(null, 669, { atBottom: true })).toBe("stay");
    expect(followShrink(669, 715, { atBottom: true })).toBe("stay");
    expect(followShrink(669, 669, { atBottom: true })).toBe("stay");
  });
});

describe("seenByLabel", () => {
  it("lists up to three names", () => {
    expect(seenByLabel(["Maria"])).toBe("Seen by Maria");
    expect(seenByLabel(["Maria", "Andrei"])).toBe("Seen by Maria, Andrei");
    expect(seenByLabel(["Maria", "Andrei", "Ioana"])).toBe("Seen by Maria, Andrei, Ioana");
  });

  it("counts the rest past three", () => {
    expect(seenByLabel(["A", "B", "C", "D"])).toBe("Seen by A, B, C +1");
    expect(seenByLabel(["A", "B", "C", "D", "E"])).toBe("Seen by A, B, C +2");
  });
});
