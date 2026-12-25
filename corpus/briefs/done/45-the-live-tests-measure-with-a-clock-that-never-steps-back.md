# Brief 45: The live tests measure time with a clock that never steps back

**Depends on:** none.

**Builder:** Sonnet: one test file, three places.

**Before you start:** run `brief-board guide`.

Filed 2026-12-24 from this repo's open todos, which the owner had read and asked to be built: stored data stays as it
is, and nothing a person sees changes without an approved drawing. The code was read again before filing. Line numbers
are from that day.

## Context

Two tests of the live connection measure how long the app takes to close with `Date.now()`, and the file's wait helper
uses it for its time limit. When the wall clock is set back during a test, the measured time comes out negative and
the test fails though nothing is wrong. `performance.now()` only goes forward.

`server/src/features/live/live.test.ts:506-509` takes `Date.now()` before and after `t.app.close()` and expects the
difference to be at least `LIVE_CLOSE_TIMEOUT_MS - 100`. Lines `479-481` measure the same way for an upper limit, and
`waitFor` at `69-74` compares `Date.now()` with its limit, so a clock that steps forward makes it give up early. Seen
failing by the builder of briefs 41 and 43, at the line then numbered 505.

## Decisions

All settled. None is open.

- **`performance.now()` in all three places.** It is a global in Node; nothing is imported.
- **The limits stay as they are:** under 1000 ms in the first test, and between `LIVE_CLOSE_TIMEOUT_MS - 100` and
  `LIVE_CLOSE_TIMEOUT_MS + 2000` in the second. They tell the app's close timeout of one second from the 30 seconds
  the socket library waits by default. No assertion gets weaker.
- **Stored data stays as it is:** test code only.

## Files you OWN

- `server/src/features/live/live.test.ts`

## Files you must NOT touch

- `server/src/features/live/socket.ts`, `server/src/app.ts`

## What to do

1. Show it first. In a scratch edit of the test "a client that never answers the close", make `Date.now` answer 25
   seconds less from its second call on (`vi.spyOn`). The test fails.
2. Change the three places. With the scratch edit still in, the test passes. Take the scratch edit out.

## Acceptance

- With the scratch spy the test fails before the change and passes after it. The spy is not committed.
- `grep -c "Date.now()"` on the file prints 0.
- The file's other tests pass unchanged, three runs in a row.
- `npm run check` exits 0.

## Outcome (2026-12-25)

Built in the commit ending in "(brief 45)": seven lines of `server/src/features/live/live.test.ts` say
`performance.now()` where they said `Date.now()`, in the three places the brief names. The limits are what they were.

Shown with scratch spies on `Date.now`, none of them committed:

| The spy | Before | After |
|---|---|---|
| 25 s less from the second call on, in the test of the client that never answers | fails: `expected -23999 to be greater than or equal to 900` | passes |
| 25 s more, in the test of the 1001 close and in `waitFor` | 9 of the file's 21 tests fail | all 21 pass |

`grep -c "Date.now()"` on the file prints 0. Without a spy all 21 tests passed three times in a row. `npm run check`
exits 0 with 953 tests.

Nothing to deploy.
