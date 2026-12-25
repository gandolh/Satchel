# Brief 40: A long chat opens at its newest messages

**Drawing:** design/40-a-long-chat-opens-at-its-newest-messages/, approved 2026-12-25. Where a number here and the drawing differ, the drawing wins.

**Depends on:** brief 38 (both change `ThreadScreen.tsx`) and brief 39, whose server has to be live first.

**Builder:** Opus: the page's loading order is a checked model, and "seen" depends on it.

**Before you start:** run `brief-board guide`.

Filed 2026-12-23 from the questions the improvements sweep left for the owner. The owner's answer, 2026-12-23: yes, a long
chat opens at its newest messages and loads the older ones on scroll, after briefs 28 to 31, which are built. Line
numbers are from that day.

## Context

You open a chat with 3,000 messages. The last 200 are there after one request, at the bottom, where you read on. You
scroll up, and the 200 before them come in above without the text under your eyes moving.

Today the page fetches the chat from its first message on, 200 at a time (`fetchNew`,
`web/src/thread/ThreadScreen.tsx:69-90`), so that chat takes 15 requests, one after the other, before its newest
message is there. `cursor` in `web/src/thread/model.ts` is the number the next request starts after, and `settled` says
that the last page is in. "Seen" is sent, and an unsent message from an earlier visit is drawn, only then (`:129`,
`:156`).

Four rules of the model in `.claude/skills/verify-thread-catch-up/` have to stay true. The one that needs a new wording
is "every stored message is on the screen".

## Decisions

All settled. None is open.

- **The first request sends no `after`,** and the answer is the newest page. Once a page is in, every later request
  counts upwards from `cursor` as today: a reconnect and a poll miss nothing.
- **The state has two new values:** `oldest`, the number of the first message from which on nothing is missing, and
  `older`, whether the server has some before it.
- **On opening, the page goes on asking for older pages until it reaches your own seen marker** (`seenUpTo` of your
  member row in the answer), and only then is it `settled`. "Seen" covers everything up to the newest message, so what
  you haven't seen has to be on the screen first. A chat with 500 unread messages takes three requests. The others
  take one.
- **An opening that fails between two pages goes on where it was** on the next poll or reconnect: upwards from `cursor`,
  then down from `oldest`.
- **A newest page that doesn't touch what is there starts the list again.** Two openings can be under way at once, and
  live messages can come before the first page. When the first message of a newest page is above `cursor`, what is
  below it in the list is dropped, and `oldest` and `older` come from that page. Nothing is lost: the older pages bring
  it back.
- **A message below `oldest` isn't put in the list by itself.** It happens when an unsent message from long ago is
  sent again and the server had it. The bubble goes away, and the message comes with its page.
- **An answer without `older` is from an older server.** The page then goes on upwards while the pages are full, as
  today.
- **Older messages load when less than one screen is left above** (`scrollTop` under `clientHeight`, in the `onScroll`
  that exists), one page at a time. No new browser feature is needed.
- **What you read stays where it is.** The page keeps the distance from the bottom of the list when older messages come
  in above, and the scroller gets `[overflow-anchor:none]`, so that no browser corrects the place a second time.
- **The row itself changes height, and the text still stays.** The drawing measures it: 24 px at the start of the chat,
  48 px while it loads and with the button, 68 px after a failure on a phone. The distance from the bottom is kept for
  these changes too, not only when messages come in.
- **The keyboard keeps its place.** The button goes away while a page loads. When it had the focus, the focus goes to the
  row, and back to the button when it comes back. When nothing older is left, the focus goes to the list of messages.
- **Older messages raise no "New messages" button, play no entrance and move no reader who is at the bottom.**
  `followAdded` gets the number of bubbles without the ones that came in an older page.
- **The row above the first message** holds what the words below say while there are older messages. When there are none
  it is the pill "Claude has no access to this chat", as today, so that pill stands at the beginning of the chat.
- **No list that draws only what is visible.** It would change the scrolling and the entrances, and nothing measured
  asks for it.

## The words, letter for letter

The row above the first message, in the style of "Loading messages…":

- while an older page is on its way: "Loading older messages…"
- otherwise a quiet button: "Load older messages". It is there for a keyboard and a screen reader, and after an answer
  that didn't come.
- after a failure, before the button: "Couldn’t load older messages."

## Files you OWN

- `web/src/thread/model.ts`, `web/src/thread/model.test.ts`, `web/src/thread/ThreadScreen.tsx`,
  `web/src/thread/catch-up.replay.test.ts`
- `.claude/skills/verify-thread-catch-up/`, `corpus/`

## Files you must NOT touch

- `server/`, `shared/`, `web/src/live.ts`, `web/src/polling.ts`, `web/src/thread/unsent.ts`, `web/src/thread/bubbles.tsx`

## What to do

1. Change the model first. `Loaded` and `ListMessages` in `CatchUp.tla` get the newest page and the older ones, `page`
   gets `oldest` and `older`, and `EveryMessageIsOnTheScreen` becomes: once nothing is loading and no sign is up, every
   stored message from `oldest` on is there, and `older` is true when there is one before it. The other rules keep their
   wording.
2. Two new configs that must break a rule: "seen" sent after the first page with unread messages above it
   (`SeenIsOnTheScreen`), and a newest page that is merged across a gap (`EveryMessageIsOnTheScreen`). A config whose
   broken path can't happen any more goes, with its line in `SKILL.md` and `model.json`. Every rule keeps one that
   breaks it.
3. Change `model.ts`, then `fetchNew` and the scroller.
4. The made-up server in `catch-up.replay.test.ts` learns the two questions. Its cases about pages are written for the new
   order. The ones about the connection, the sign and unsent messages keep what they expect.
5. Run the model, then `sync`. Rewrite "How an open chat catches up, and what the model says" in
   `corpus/wiki/messages-and-seen.md`.

## Acceptance

- The row is captured in its three states and at the start of the chat, at 390 px light and dark and at 1280 px, beside
  the pictures in `design/40-a-long-chat-opens-at-its-newest-messages/`, and the outcome names every difference.
- In the browser: a failure on a phone and the arrival at the start of the chat leave the message at the top of the
  screen where it was, to the pixel. A press on the button with the keyboard keeps the focus in the chat, in all three
  outcomes: a page came, it failed, nothing older is left.
- `node vendor/house-style/bin/check-models.mjs run verify-thread-catch-up` gives every config its recorded result. The
  outcome names the two new ones and the rule each breaks.
- In the replay: a chat of 2,001 messages, all seen, has its newest 200 after one request and no other. One with 450
  unread messages asks three times and sends "seen" once, after the third. When the second of these requests fails, the
  chat has every message from the first unread one on after the next poll.
- In the replay: a request for older messages that fails leaves the chat as it is, with the words above, and the button
  asks again.
- Against the local server, in a browser at 390 px, with a chat of 1,000 messages: opening makes one request for messages.
  On the way up, the message at the top of the screen is at the same place before and after each older page, to the
  pixel. The outcome gives the number of requests and the two positions. Do it once in Chromium and once in Firefox.
- The same chat, scrolled up: a message from a friend raises "New messages", an older page doesn't.
- The tests in `web/src/live.test.ts` and `web/src/thread/unsent.test.ts` pass unchanged.
- `npm run check` exits 0, and `npm run test:e2e -w @satchel/web` passes. Deploy step, the owner's: `satchel server`
  with brief 39 in it, then `satchel deploy`.

## Outcome (2026-12-26)

Built in the commit ending in "(brief 40)". A chat opens with one request for its newest 200 messages. Older pages follow
down to what you had seen, then "seen" goes out once; the rest comes when less than one screen is left above, or with the
button.

**The model.** It has the new order, and every config gives its recorded result. The two new ones: `CatchUp.first-page-seen.cfg`
breaks `SeenIsOnTheScreen`, and `CatchUp.merged-gap.cfg` breaks `EveryMessageIsOnTheScreen`. Two more hold what this brief
didn't foresee, see below: `CatchUp.always-starts-again.cfg` and `CatchUp.marker-you-moved.cfg`, both breaking
`SeenIsOnTheScreen`. Five configs went, since their path can't happen any more: `ten-pages`, `early-cursor`, `early-seen`,
`only-seen` and `only-refused`, and with them the constants `MaxPages` and `Cursor`. `refused-is-over` and `only-sign` now
begin with one message and get one more, because a refused page upwards is what still breaks them.

**In the browser**, against a throwaway server with invented people and a chat of 1,000 messages at 390 px, in Chromium
and in Firefox. Opening made one request, and the way up to the first message four more. The message at the top of the
screen was at the same place in every frame: before and after the first older page at 127 and 127 px in Chromium, 176 and
176 px in Firefox; at a failure and at the start of the chat 176 and 176 px in both. With 450 unread messages the opening
made three requests and sent "seen" once. A message from a friend raised "New messages", an older page didn't. The focus
went from the button to the row, back to the button after a page and after a failure, and to the list at the start.

**Beside the drawing** no difference in the nine pictures: the row is 24, 48, 48 and 68 px high, on a computer 24 and
48 px. Not drawn, and there now: the app's focus ring around the row, for a keyboard, while a page loads.

What differs from the text above, each because a rule or a person would have lost by it:

- **A thread that is settled doesn't start again** at a newest page that doesn't touch it. "Seen" was sent for the list by
  then, and dropping it breaks `SeenIsOnTheScreen`. The page leaves the answer out and asks upwards from `cursor`.
- **"Your own seen marker" is the lowest one any answer had since the opening.** A message you write before the older pages
  are in moves the marker past what you haven't seen. When the only marker known is that of a message written here, the
  page loads to the start of the chat. So the state has three more values: `seenBefore`, `written`, and `startedAt` for
  the count that `followAdded` gets.
- **After a failure only the button asks again.** Every move of the finger would send the next request otherwise.
- **An answer to a request for older messages that comes without `older`** is a failure: that server doesn't know the
  question, and its answer is the start of the chat.
- **The text is held by the first message's lower edge**, not by the distance from the bottom, so a message that comes in
  below at the same moment moves nothing.

One case where the text moves: on a phone, after a failure, with the list scrolled to its very top. A press on the button
makes the row 20 px shorter there, and the list has no 20 px left to scroll. After the failure itself the list is 20 px down,
so it takes a scroll to the top first.

Not tried: WebKit, a real phone.

Ready for deploy: `node cli.ts satchel deploy` from vps-deploy (web only). The server of brief 39 is live since
2026-12-25.
