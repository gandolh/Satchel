---
summary: How messages are numbered, stored and marked seen. The server seq and why gaps are normal, client IDs and safe retries, the forward-only seen marker, how unread counts, ticks, "Seen" lines and group "Seen by" are derived from it, the race the two-call read protects against, and what the checked model of an open chat says: the faults fixed, and one open question about the marker (2026-12-22).
updated: 2026-12-24
---

# Messages and seen

The rules here are locked in [decisions.md](decisions.md). This page is how
they fit together.

## A message

```
seq        INTEGER PRIMARY KEY AUTOINCREMENT   -- order, across all conversations
conversation_id, sender
client_id  TEXT UNIQUE                         -- from the sender's device
text       TEXT                                -- 1 to 4000 characters
sent_at    TEXT                                -- server receive time, ISO 8601 UTC
```

Nothing ever changes a stored message. Triggers raise on `UPDATE` and
`DELETE`.

## Reading a chat

`GET /api/conversations/:id/messages` gives messages oldest first. With `after=N` it counts up from N, which is what the
page does today. With no `after` it gives the newest ones, and with `before=N` the last ones below N (`before` counts
when both are sent); those two answers carry `older`, whether there are more before them. The field is optional, so a
page can tell an older server from a chat with nothing older.

## Sending, and safe retries

1. The device makes a client ID (a UUID) when the owner presses Send, and keeps
   it with the text until the server answers.
2. `POST /api/conversations/:id/messages { clientId, text }`. The server inserts
   the row and returns it with its `seq` and `sentAt`.
3. If the same client ID arrives again, the server returns the stored row with
   `200` instead of `201` and inserts nothing. So a Retry after a timeout can't
   create a duplicate, even when the first request did land.
4. If the request fails, the bubble stays in the chat marked "Not sent. Tap to
   retry". Retry sends the same client ID. There is no outbox (see decisions).
   One the server refused shows the reason instead, with "Delete". Only a 4xx
   that arrived whole is a refusal: an answer that breaks off reads "Not sent".
5. [unsent.ts](../../web/src/thread/unsent.ts) sends the messages and keeps the
   unsent ones, one list per account and conversation, with a copy in the tab's
   sessionStorage. So they outlive the chat's screen and a reload, and an answer
   that comes after you left still counts. After a reload a message that was
   "Sending…" reads "Not sent", with its client ID. A list loses a message when
   the server's copy reaches the chat, and is deleted at sign-out.

A client ID that already exists in a *different* conversation, from a
different sender, or with different text, is a `409`. That only happens with a bug, and silently
returning the other row would hide it.

A new group has no client ID, so one whose answer is lost may exist, and creating it again makes a
second. The screen says so and asks for the chat list again.

## The seen marker

Every member of a conversation has `members.seen_up_to`, a seq (0 at join).

- **Forward only.** `UPDATE members SET seen_up_to = max(seen_up_to, ?)`. A
  smaller `upTo` is accepted and changes nothing, so repeating a call is
  harmless.
- **Bounded.** `upTo` above the conversation's latest seq is clamped to the
  latest seq, so a member can't pre-mark messages that don't exist yet.
- **Sending marks seen.** When a member sends a message, their own marker moves
  to that message's seq. You have seen everything up to what you just wrote.
- **Except Claude's replies** (2026-10-28). A reply from
  `satchel reply` leaves Claude's marker where it is; only `POST /claude/seen`
  moves it. Claude reads through a CLI, not an open thread, so a message the
  owner sends between Claude's `unread` and its reply hasn't been read, and
  the person's rule would mark it seen. Claude's own messages are never unread
  for Claude, so the reply above the marker changes nothing in `unread`.

## What the marker gives

| Shown where | Derived how |
|---|---|
| Unread count in the chat list | messages in the conversation with seq above my marker |
| One tick on my message | some other member's marker is below its seq |
| Two ticks on my message | every other member's marker is at or above its seq |
| "Seen 21:40" under a message | the newest of my messages at or below the other member's marker, in a one-to-one chat or the inbox. The time is when the marker last moved |
| "Seen by Maria, Andrei" in a group | the members whose marker is at or above my last message |
| Claude's `unread` | inbox messages above Claude's marker |

`members.seen_at` records when the marker last moved, for the time in "Seen
21:40".

## Why reading and marking are two calls

```
Claude: GET  /claude/unread      → #39 #40 #41 #42
Owner:  sends a message          → #43
Claude: POST /claude/seen {42}   → marker = 42
next time: unread                → #43
```

If reading also marked, the marker would have to move to "everything up to
now", and #43 would be marked seen without Claude ever getting it. With `upTo`,
Claude marks exactly what it printed. A dropped response or an ended session
before `seen` just means the same messages come back next time. Nothing is
lost.

## Gaps

`seq` is one counter for the whole database. The inbox shows #41 then #44 when
two friend messages arrived in between. The CLI and the guide say gaps are
normal, so Claude doesn't report missing messages.

## How an open chat catches up, and what the model says

An open chat gets its messages in pages of 200 (`fetchNew` in
[ThreadScreen.tsx](../../web/src/thread/ThreadScreen.tsx)), one by one over the
live connection, and by polling every 3 seconds while that is down. `cursor` in
[model.ts](../../web/src/thread/model.ts) is the `seq` the next request starts
after. Everything up to `cursor` must be on the screen, or it is never fetched.
So a live message moves `cursor`, and the page sends "seen", only once the last
page is in (`settled` in the thread state).

`.claude/skills/verify-thread-catch-up/` runs these steps in every order
(2026-12-22). Two rules hold: each message is on the screen once, in the order
of `seq`, and a message sent again with its client ID is stored once. A chat
loads in pages of 200 until one isn't full; it stopped at 2000 messages until
[brief 28](../briefs/done/28-a-chat-shows-all-its-messages-however-long-it-is.md).
"Seen" is sent only for messages that are there; a live message between two
pages broke that until
[brief 29](../briefs/done/29-a-chat-counts-as-loaded-when-its-last-page-is-in.md).
A page refused with any
error but a signed-out session or a missing chat drops the live connection, so it is asked for again
([brief 30](../briefs/done/30-a-refused-page-of-messages-is-asked-for-again.md)). A 401 on any request starts the live
connection over with backoff (`refused` in [live.ts](../../web/src/live.ts)), and the auth gate stops it when the
session is over. "Can't reach Satchel. Trying
again." is drawn only while the live connection isn't up
([brief 31](../briefs/done/31-the-sign-goes-away-when-the-connection-is-back.md)). A live connection that died without
a close is replaced after 60 seconds of silence
([brief 33](../briefs/done/33-a-dead-live-connection-is-noticed.md)). Each of these paths is replayed in
`web/src/thread/catch-up.replay.test.ts`.

The server pings every 25 seconds and drops a socket that doesn't answer. The
browser hides those pings from the page, so a beat (`LIVE_BEAT` in the contract,
not a live event) goes out with each, and one as the socket opens. After a beat, 60
seconds without any message make the page close the socket and connect again at
once; a hidden page waits until it is shown. A page that never got a beat, from an
older server, doesn't count.

"Sending marks seen" is not always true either. A message that is stored just
before yours, and hasn't reached your screen, is marked as seen with it. The
owner decides whether that stays: see
[open-questions.md](open-questions.md).
