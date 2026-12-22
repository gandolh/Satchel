# Brief 25: satchel history starts with the newest messages

**Depends on:** none.

**Builder:** Sonnet: a second query behind one route.

**Before you start:** run `brief-board guide`.

Filed 2026-12-22 by an improvements sweep over the estate's repos. The code was read again before filing. Line numbers
are from that day.

## Context

`satchel history` with no flags is how Claude checks whether a reply arrived. It shows the newest messages.

Today it returns the oldest 200: the query orders by `seq` and starts at 0 (`server/src/db/store.ts:249-250`, `:524`,
called by `server/src/features/claude/routes.ts:75-78`). Messages are never deleted, so past 200 the recent ones never
show, and nothing says there are more. The guide tells Claude to look at the history before it sends a reply again
after a timeout. The reply isn't there, so it goes out twice.

## Decisions

All settled. None is open.

- **With neither `after` nor `since`, `GET /claude/messages` returns the newest `limit`, oldest first.**
- **With `after` or `since` nothing changes**, and the page's own message route doesn't change either.
- **The CLI says when older messages exist**, in one line above the list, with the flag that shows them.
- **`cli/src/guide.md` step 8 says what the default shows.**

## Files you OWN

- `server/src/db/store.ts`, `server/src/features/claude/routes.ts`, `cli/src/main.ts`, `cli/src/guide.md` and their
  tests

## Files you must NOT touch

- `web/`, the paging of `listMessages`

## What to do

1. Test with 250 messages: no flags must return 51 to 250 in order.
2. Add the statement to the store and choose it in the route.

## Acceptance

- The test passes, and the existing `after`, `since` and `limit` tests pass unchanged.
- `npm run check` exits 0. Deploy step: `all`, the owner's, because the CLI comes with the server.
