---
summary: How messages are numbered, stored and marked seen. The server seq and why gaps are normal, client IDs and safe retries, the forward-only seen marker, how unread counts, ticks, "Seen" lines and group "Seen by" are derived from it, the race the two-call read protects against, how a chat opens at its newest messages and when it counts as seen (2026-12-25), and what the checked model of an open chat says: the faults fixed, and one open question about the marker.
updated: 2026-12-25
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

`GET /api/conversations/:id/messages` gives messages oldest first. With `after=N` it counts up from N. With no
`after` it gives the newest ones, and with `before=N` the last ones below N (`before` counts when both are sent); those two answers carry `older`, whether there are more before them. The field is optional, so a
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

A chat opens at its newest 200 messages, with one request ([brief 40](../briefs/done/40-a-long-chat-opens-at-its-newest-messages.md)).
After that it gets pages upwards when it reconnects (`fetchNew` in
[ThreadScreen.tsx](../../web/src/thread/ThreadScreen.tsx)), messages one by one over the live connection, and it polls
every 3 seconds while that is down. The older ones come a page at a time, when less than one screen is left above or
with "Load older messages" (`loadOlder`), and the text you read stays in its place.

In [model.ts](../../web/src/thread/model.ts) nothing is missing from `oldest` to `cursor`. `cursor` is the `seq` the
next request starts after, and `older` says that the server has messages before `oldest`. "Seen" covers everything up to
the newest message, so what you haven't seen has to be on the screen first: the opening goes on asking for older pages
until it reaches what you had seen, and only then is the thread `settled`. A live message moves `cursor`, the page sends
"seen" and an unsent message from an earlier visit is drawn only from then on. 500 unread messages take three requests.
An opening that fails between two pages goes on where it was, upwards from `cursor` and then down from `oldest`.

- What you had seen is the lowest marker any answer had since the chat opened. A message you write while older pages are
  still coming moves the marker on the server, and says nothing about what you have read. If the only marker the page
  knows is that of a message written here, it loads to the start of the chat.
- A newest page that doesn't touch the list starts it again, since something may be missing between them. Once the thread
  is settled it doesn't: the list was told as seen, so the page asks upwards from `cursor` instead.
- A message below `oldest` never comes in by itself. An unsent one that the server had all along loses its bubble, and
  the message comes with its page.
- An answer without `older` is from a server before 2026-12-24. The page then counts up from the first message.

`.claude/skills/verify-thread-catch-up/` runs these steps in every order. Each message is on the screen once, in the
order of `seq`; a message sent again with its client ID is stored once; "seen" is sent only for messages that are there;
and once nothing is loading, every message from `oldest` on is there. The faults it found are fixed:
[brief 28](../briefs/done/28-a-chat-shows-all-its-messages-however-long-it-is.md) (a chat stopped at 2000 messages),
[brief 29](../briefs/done/29-a-chat-counts-as-loaded-when-its-last-page-is-in.md) (a live message between two pages),
[brief 30](../briefs/done/30-a-refused-page-of-messages-is-asked-for-again.md): a page refused with any
error but a signed-out session or a missing chat drops the live connection, so it is asked for again. A 401 on any
request starts the live connection over with backoff (`refused` in [live.ts](../../web/src/live.ts)), and the auth gate
stops it when the session is over. "Can't reach Satchel. Trying again." is drawn only while the live connection isn't up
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
