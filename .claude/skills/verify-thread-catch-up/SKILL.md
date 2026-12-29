---
name: verify-thread-catch-up
description: Model-checks how an open chat catches up, so that every stored message reaches the screen once and "seen" is sent only for messages that are there. Use before and after a change to threadReducer, fetchNew, loadOlder, the markSeen effect, unsent.ts, live.ts, call in api.ts, polling.ts, the account guard, the message routes, publish.ts, hub.ts, socket.ts or appendMessage, and when check-models.mjs says verify-thread-catch-up failed.
---

# Verify catching up on a chat

Two small TLA+ models of the code, checked by TLC in every order the steps can happen, and a replay of each broken path
on the real chat screen.

| Model | Rule | The harm when it breaks |
|---|---|---|
| `CatchUp.tla` | `EveryMessageIsOnTheScreen`: once nothing is loading and no sign is up, every stored message from `oldest` on is there, and `older` is true when there is one before it | You don't know that someone wrote to you |
| `CatchUp.tla` | `EachMessageOnceInOrder`: each message is there once, in the order of `seq` | A message twice, or an answer above its question |
| `CatchUp.tla` | `SeenIsOnTheScreen`: the page sends "seen" only for messages that are there | Your friend reads "Seen", and your list shows no unread message |
| `CatchUp.tla` | `TryingAgainIsTrue`: "Can't reach Satchel. Trying again." is up only while something is tried again | You think you are cut off |
| `CatchUp.tla` | `TheMarkerIsOnTheScreen`: your marker on the server covers only messages that are there | The same as for "seen" |
| `CatchUp.tla` | `OnlyYourAccountIsAsked`: the server takes a request for messages, a "seen" or a text of the page only for the account the page is drawn for | The page and the cookie disagree about who you are |
| `Sending.tla` | `AMessageIsStoredOnce`: a message sent again with its client ID is stored once | Your friend gets it twice, and it can't be taken back |
| `Sending.tla` | `YourMessageIsThereOnce`: your message is there once, unsent or stored | It looks sent twice, or lost |

## What it found

The code of 2026-12-22 kept `EachMessageOnceInOrder` and `AMessageIsStoredOnce`, and broke the other five. With tasks 28
to 33 in, it keeps every rule but `TheMarkerIsOnTheScreen`. Since task 40 a chat opens at its newest page, and the
broken paths of the first two and of "seen" as they were can't happen any more: their configs are gone, and the ones
under "Opening at the newest messages" took their place.

- **A chat stopped at its 2000th message.** `fetchNew` asked for at most ten pages of 200
  and then reported that all went well. While the live connection was up nothing asked for the rest, and no sign said so.
  Fixed: it goes on until a page isn't full. `CatchUp.today-long-chat.cfg` holds, now with the newest page first.
  [Task 28](../../../corpus/briefs/done/28-a-chat-shows-all-its-messages-however-long-it-is.md).
- **A live message hid the pages still to come.** It moved `cursor` to the newest `seq`
  once one page was loaded. When the next page failed, the next try started after the newest message.
- **"Seen" went out between two pages.** `markSeen` takes the newest message on the screen,
  and a live one got there before the pages below it. Nothing had to fail.
  Fixed: both wait until the thread is settled, and `CatchUp.today-missing.cfg` and `CatchUp.today-seen.cfg` hold.
  [Task 29](../../../corpus/briefs/done/29-a-chat-counts-as-loaded-when-its-last-page-is-in.md).
- **A refused page was never asked for again** (`CatchUp.refused-is-over.cfg`). After a 4xx or an answer the page
  couldn't read, the catch-up counted as done. `showLoadFailure` reads `state.loaded` from the render that started it,
  so on a chat that was just opened no sign appeared either.
  Fixed: the catch-up drops the connection for every error but `SignedOut` and a 404, and
  `CatchUp.today-refused.cfg` holds.
  [Task 30](../../../corpus/briefs/done/30-a-refused-page-of-messages-is-asked-for-again.md).
- **The sign stayed after the connection was back** (`CatchUp.sign-stays.cfg`). A poll from before the reconnect
  failed after it, and with the connection up no later request took the sign down.
  Fixed: the sign is drawn only while the live connection isn't up, and `CatchUp.today-sign.cfg` holds. It needed
  task 30: hiding the sign alone also hides a refused page (`CatchUp.only-sign.cfg`).
  [Task 31](../../../corpus/briefs/done/31-the-sign-goes-away-when-the-connection-is-back.md).
- **An unsent message was gone once you left the chat** (`Sending.screen-only.cfg`). The screen held it, and so did the
  code that waited for the answer. Fixed: `web/src/thread/unsent.ts` holds and sends it for the whole tab, and
  `Sending.today.cfg` holds with leaving the chat and reloading the page in it.
  [Task 32](../../../corpus/briefs/done/32-an-unsent-message-is-still-there-when-you-come-back.md).
- **A dead connection passed for a live one** (`CatchUp.no-beat.cfg`). It died without a close event, so the page
  neither polled nor reconnected, and no sign said so. Fixed: the server sends a beat with each ping, and `live.ts`
  replaces a connection that was silent for 60 seconds after a beat. `CatchUp.today-dead.cfg` holds. The first beat goes
  out as the socket opens: with the pings alone, a connection that dies in its first 25 seconds is never noticed
  (`CatchUp.late-beat.cfg`).
  [Task 33](../../../corpus/briefs/done/33-a-dead-live-connection-is-noticed.md).
- **Writing marks what you haven't got yet** (`CatchUp.today-your-message.cfg`). Your friend writes, you press Send
  before that message reaches you, and the server moves your marker to yours. "Sending marks seen" is a decision
  ([messages-and-seen.md](../../../corpus/wiki/messages-and-seen.md)), so this one waits for the owner and has no task.
  `CatchUp.fixed-your-message.cfg` holds with a server that leaves the marker alone, as it does for Claude's replies.

## Opening at the newest messages

[Task 40](../../../corpus/briefs/done/40-a-long-chat-opens-at-its-newest-messages.md) (2026-12-25): the first request
brings the newest page, older pages follow down to what you had seen, and only then is the thread settled. Four variants
break a rule, and the code avoids each:

- **"Seen" after the first page** (`CatchUp.first-page-seen.cfg`, `SeenIsOnTheScreen`). Unread messages above that page
  aren't on the screen yet.
- **A newest page merged across a gap** (`CatchUp.merged-gap.cfg`, `EveryMessageIsOnTheScreen`). Two openings are under
  way at once, more than a page of messages comes between their answers, and nothing asks for the ones in between. So the
  list starts again at the newer page.
- **A list that starts again after "seen" was sent** (`CatchUp.always-starts-again.cfg`, `SeenIsOnTheScreen`). It takes
  away messages your friend was told you have seen. So a settled thread leaves such a page out and asks upwards from
  `cursor`.
- **A marker that you moved by writing** (`CatchUp.marker-you-moved.cfg`, `SeenIsOnTheScreen`). You press Send before the
  older pages are in, the server moves your marker to your message, and the next answer says that you have seen it all.
  So the page goes by the lowest marker it was told since it opened (`seenBefore`). When that one is a message written
  here (`written`), it loads to the start of the chat. `CatchUp.today-seen-your-message.cfg` holds.

`CatchUp.fixed.cfg` holds the four rules of the screen at once. Four rules have configs of variants that break them:
messages added without a look at `seq` (`CatchUp.at-the-end.cfg`), a retry with a new client ID
(`Sending.new-client-id.cfg`), an unsent bubble that only the answer takes away (`Sending.answer-only.cfg`), and for
`OnlyYourAccountIsAsked` requests that name no account (`CatchUp.no-name.cfg`). `CatchUp.today-account.cfg` holds, with a
cookie that changes at any moment.

The question after a break has three configs of its own, without the name and with a cookie that changes only while the
page is away. It is enough there (`CatchUp.asked-after-a-break.cfg` holds), but not when only the connection waits for it
(`CatchUp.only-the-connection-asks.cfg`) or when its answer still counts after another break (`CatchUp.any-answer.cfg`).

## Run it

```sh
node vendor/house-style/bin/check-models.mjs run verify-thread-catch-up
npx vitest run catch-up.replay
```

The first needs Java 11 or later and takes about four minutes. The second runs
`web/src/thread/catch-up.replay.test.ts`: the real `ThreadScreen` and `live.ts` on a made-up server, with made-up
messages. In it a plain test does the steps and another names the rule. That second one is an `it.fails` while the bug
is there, and turns red when it is gone. The marker has no replay there. Its server half is the test "moves the sender's own marker on send" in
`server/src/features/conversations/routes.test.ts`.

## When you change the code

1. Change the model in the same way. The comment over each action names its function. One action is the code between
   two `await`s, one SQL transaction, or one message on its way.
2. Run both commands. Read a broken rule's path with `/statechart`, then find each of its steps in the code. If a step
   can't happen there, the model is wrong. If every step can, it is a bug, and a replay shows it.
3. `node vendor/house-style/bin/check-models.mjs sync verify-thread-catch-up` records the files' contents, once every
   run gives its recorded result. Run it only after steps 1 and 2.

A change to `server/src/db/store.ts` outside `appendMessage`, `listMessages` and the marker needs only step 3.

## When a finding is fixed

1. Remove `.fails` from its replay.
2. Set the fixed value in every `today` config, because each of them describes the code as it is. In `model.json` the
   config of the fixed rule becomes `holds`.
3. Move "(the code today)" in the model's comment to the new value.
4. Keep one config with the old value that still breaks the rule: copy the `today` config first, under a name such as
   `CatchUp.no-beat.cfg`.
5. Move the finding's line above to the past tense, repoint its link to `done/`, and `sync`.

## What it covers, and what it doesn't

- `CatchUp`: one open chat with up to four messages in pages of one, two requests under way at once, and any number of
  failures and dropped connections. You ask for an older page at any moment. Pages of two with five messages were tried
  once with the newest page first and changed nothing. So was a rule that isn't in the configs: once nothing is loading
  and no sign is up, the thread is settled, so "seen" never waits for good.
- `Sending`: one message, sent and tried again twice, while you leave the chat, come back and reload the page any number
  of times. A request the page gave up on can still arrive, before or after the next one. The chat loads in one page.
  Between two pages, and before the first, `ThreadScreen.tsx` hides a message kept from an earlier visit, because the
  server may have it.
- After a break the page asks whether it still has the same account (`stillThisAccount`), and so does a connection that
  opens again. Every request waits for that answer (`accountKnown` in `live.ts` and `account-known.ts`, `call` in
  `api.ts`), and the catch-up starts after it. In the model somebody else signs in at any moment, also while the page is in
  sight and sure of its account. Every request names the account of its page (`call` in `api.ts`), the server refuses one
  that comes with another's cookie (`guard.ts`), and the page then drops its connection and asks. A change to the
  account and a sign-out name it too (`ward.ts`, and `registerSessionRoutesGuard` in `guard.ts`). They aren't in the
  model, because they carry no message, no "seen" and no text: `guard.test.ts` and `AuthGate.live.test.tsx` hold them,
  under "a request that changes the account" and "between the press and its request". The answer to a text
  comes at once in the model, and that the text stays with you is in the test "stores no text of this page under their
  name" of `AuthGate.live.test.tsx`. Tests hold the rest: a page whose live client hasn't started, the
  five seconds that don't count as away, a clock that is set back, and an answer that lay there while the browser had
  stopped the page (`live.test.ts`, "a request", and `AuthGate.live.test.tsx`).
- "On the screen" means in the list. A message you have to scroll to counts as there, and so does one under the
  "New messages" button.
- A connection can die at any moment after its first beat, which the server sends right behind the opening. One that dies
  between the two isn't in the model, and neither is a server from before the beat: there the page waits for a close, as
  it did.
- A server from before 2026-12-24 has no newest page and counts up from the first message. The replay holds that, not
  the model.
- Left out: a hidden tab (it doesn't poll, send "seen" or reconnect), a failed `markSeen` (it is sent again and adds no
  higher number), the chat list, a chat that doesn't exist, storage that is blocked or full, signing out, and the
  live connection of another account: it carries no name, so the page asks as it opens.
