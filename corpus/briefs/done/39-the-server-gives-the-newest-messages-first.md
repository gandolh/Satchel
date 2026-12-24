# Brief 39: The server gives the newest messages, and the ones before them

**Depends on:** none. Brief 40 is the page that asks for them.

**Builder:** Sonnet: one route, on a store function that exists.

**Before you start:** run `brief-board guide`.

Filed 2026-12-23 from the questions the improvements sweep left for the owner. The owner's answer, 2026-12-23: yes, a long
chat opens at its newest messages and loads the older ones on scroll. This is the server's half. Line numbers are from
that day.

## Context

A chat with 3,000 messages opens with one request for its last 200. The page asks for the 200 before them when you scroll
up.

The route for a chat's messages (`server/src/features/conversations/routes.ts:79-96`) only counts upwards: it gives the
first messages after a number. The store can already give the last ones, `newestMessages` in
`server/src/db/store.ts:593`, which says too whether there are older ones. Claude's history uses it
(`server/src/features/claude/routes.ts:79`).

## Decisions

All settled. None is open.

- **No `after` asks for the newest messages.** Claude's history has this rule already (`shared/src/api.ts:181`). Every
  page that is open now sends `after`, also when it is 0 (`web/src/thread/ThreadScreen.tsx:75`), so nothing changes for
  it.
- **`before=N` asks for the last messages with a number below N.** With both, `before` counts. The page never sends both.
- **The answer has `older`, true or false, for those two questions**, and has no `older` when `after` was sent. The field
  is optional in the contract, like the one in Claude's history (`shared/src/api.ts:198-201`), so a page can tell an
  older server from a chat with nothing older.
- **Messages come oldest first**, as today, whichever way they were asked for.
- **`before` goes into the query of `newestMessages` as `seq < ?`**, with the largest safe integer when there is none.
  The index on conversation and `seq` then serves both questions.

## Files you OWN

- `shared/src/api.ts` (the messages query and answer), `server/src/db/store.ts` (`newestMessages`),
  `server/src/db/store.test.ts`, `server/src/features/conversations/routes.ts`,
  `server/src/features/conversations/routes.test.ts`
- `.claude/skills/verify-thread-catch-up/model.json` (by `sync` only), `corpus/`

## Files you must NOT touch

- `web/`, `cli/`, `server/src/features/claude/`

## What to do

1. In `shared/src/api.ts`: `after` (line 9) loses its default of 0 and is optional in `messagesQuerySchema` (line 117);
   `before` is new, a whole number of 1 or more; `messagesResponseSchema` (line 120) gets `older`.
2. `newestMessages` takes an optional `before`.
3. The route takes the newest messages when `after` is missing or `before` is there, and counts upwards otherwise.
4. The route and the store are files of the catch-up model. The page doesn't use the new questions yet, so the model
   stays as it is: run `node vendor/house-style/bin/check-models.mjs run verify-thread-catch-up`, then `sync`.

## Acceptance

- Tests for the route, with a chat of five messages and `limit=2`: no `after` gives the fourth and fifth with
  `older: true`; `before` the fourth gives the second and third with `older: true`; `before` the second gives the first
  with `older: false`; `after=0` gives the first and second and no `older`.
- The test "gives the last ones oldest first, and says whether one came before them" in `store.test.ts:341` passes
  unchanged, and so does "reads messages back in seq order with after paging" in `routes.test.ts:118`.
- `web/src/thread/catch-up.replay.test.ts` and the tests of `cli/` pass unchanged.
- `npm run check` exits 0. Deploy step: `satchel server`, the owner's. It goes before the page of brief 40.

## Outcome (2026-12-24)

Built in the commit ending in "(brief 39)", as decided. The route test for the five-message chat was seen failing first.
A route that ignores `before` when `after` is sent fails it, and `seq <= ?` in place of `seq < ?` fails it and the new
store test. `shared/src/api.test.ts` held the old contract (`after` defaulting to 0) and its two assertions changed with
it. The replay test and the tests of `cli/` pass unchanged; the model was run, then synced. Ready for deploy:
`node cli.ts satchel server` from vps-deploy. It goes before the page of brief 40.
