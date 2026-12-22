# Brief 34: The chat list never waits for one lost answer

**Depends on:** none.

**Builder:** Sonnet: a time limit, and one condition in the list's loader.

**Before you start:** run `brief-board guide`.

Filed 2026-12-22 by the second, deeper improvements sweep over the estate's repos. The code was read again before
filing. Line numbers are from that day.

## Context

The chat list loads again when an answer gets lost, and it has everything that arrived before the live connection was
up.

Two faults today:

- **One lost answer stops the list.** `load()` in `web/src/chats/conversations.ts:25-40` hands out the request that is
  already under way, and `call()` in `web/src/api.ts` sets no time limit. If an answer never comes, every later poll
  waits for the same request. The live connection waits for it too, so it stays in "syncing". In a run the page showed
  only the word "Chats" for 40 seconds, while the chat itself could be opened.
- **The catch-up can use an answer from before the connection.** `catchUpConversations` runs when the live connection
  opens. If the first list request is still under way, it takes that one. A message stored between the two is then in
  neither: not in the answer, and not in a live event. The list doesn't show it until something else happens in a
  chat.

## Decisions

All settled. None is open.

- **Every request of `web/src/api.ts` ends after 10 seconds**, unless the caller passed its own signal. Opening a chat
  and sending have that limit already.
- **A request that ran out of time is a `NetworkError`**, also when it ran out while the answer was being read.
- **The session client gets the same limit** through the `fetch` option of `configureAuth`, so the start screen can't
  say "Loading…" for ever.
- **The catch-up always starts a new list request.** The answer of an older one is dropped when it comes later. Polls
  still share a request that is under way.
- **The words on the screen stay as they are.**

## Files you OWN

- `web/src/api.ts`, `web/src/api.test.ts`, `web/src/chats/conversations.ts` and a new test beside it,
  `web/src/ward.ts`, `web/src/ward.test.ts`

## Files you must NOT touch

- `web/src/live.ts`, `web/src/polling.ts`, `web/src/thread/`, `web/vendor/`

## What to do

1. Write two tests with a made-up `fetch`, `WebSocket` and clock. First: the list request never ends, and after 10
   seconds the list asks again. Second: the socket opens while a list request is under way, the old answer lacks a
   message, and the list has it in the end. See both fail. `AbortSignal.timeout` doesn't follow Vitest's made-up
   clock, so the tests need their own version of it.
2. Add the limit, then the condition in the loader.
3. Test that an older answer that comes last doesn't replace a newer one.

## Acceptance

- The three tests pass, and so do the existing ones.
- With one list request that never gets an answer, the list is there within 25 seconds.
- `npm run check` exits 0. Deploy step: web only, the owner's.
