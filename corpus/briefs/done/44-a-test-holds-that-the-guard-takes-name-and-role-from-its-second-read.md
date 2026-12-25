# Brief 44: A test holds that the guard takes the name and the role from its second read

**Depends on:** none.

**Builder:** Sonnet: two test cases in one file, no code change.

**Before you start:** run `brief-board guide`.

Filed 2026-12-24 from this repo's open todos, which the owner had read and asked to be built: stored data stays as it
is, and nothing a person sees changes without an approved drawing. The code was read again before filing. Line numbers
are from that day.

## Context

The account guard reads the user a second time on every request and goes on with the name and the role of that read.
No test fails when it takes them from the session's older copy instead. This brief adds the test and changes no code.

`server/src/plugins/auth/guard.ts:67-75` reads the user by id, then uses `username` and `role` of that row for
`upsertAccount`, the Claude tokens, the inbox and `request.account`. `request.auth.user` is the copy the session check
read, and it can be older: a request of a Ward session waits for Ward's answer in between. The test "the role is the
app's row" (`server/src/plugins/auth/guard.test.ts:217`) changes the role between two requests, so both copies agree
and it passes either way. Read in the code, not run. The builder of brief 43 broke the guard in four ways to see a
test fail, and this was not one of them.

## Decisions

All settled. None is open.

- **Test only.** The guard stays as it is. If the scratch edit of step 2 does not make the new cases fail, stop and
  say so.
- **The change lands while the request waits for Ward,** through `t.fakeWard.beforeStatusAnswer`
  (`server/src/testing/fakeWard.ts:18`), as the test at `server/src/plugins/auth/remove.test.ts:168` does for a
  removal.
- **Two cases.** A rename (`renameUser`): the request's account and `accounts.display_name` carry the new name. A role
  change from `admin` to `member` (`setRole`): the request carries `member`, has no inbox, and a Claude token made
  before it no longer resolves.
- **Stored data stays as it is:** no production code changes.

## Files you OWN

- `server/src/plugins/auth/guard.test.ts`

## Files you must NOT touch

- `server/src/plugins/auth/guard.ts`, `server/vendor/`, `server/src/testing/`

## What to do

1. Write the two cases in the group "roles and the owner-only inbox", with a session that began with Ward
   (`t.signInWithWard`).
2. In a scratch edit, make the guard take `username` and `role` from `request.auth.user`. Both cases must fail. Take
   the edit out by hand; it is not committed.

## Acceptance

- With the scratch edit both new cases fail, and without it they pass. The hand-back quotes the failing output.
- The tests that are in `server/src/plugins/auth/guard.test.ts` and `server/src/plugins/auth/remove.test.ts` today
  pass unchanged.
- `git diff --stat` names one file.
- `npm run check` exits 0.

## Outcome (2026-12-25)

Built in the commit ending in "(brief 44)": two test cases in `server/src/plugins/auth/guard.test.ts`, no production
code. Both use a session that began with Ward and make the change through `t.fakeWard.beforeStatusAnswer`.

With `username` and `role` taken from `request.auth.user` in a scratch edit, both failed:

- the rename: `expected 'ana' to be 'anamaria'`
- the role: `roles` was `["admin"]` with an `inboxId`, where `["member"]` and `null` were expected

A second scratch edit gave only `store.upsertAccountIfEnabled` the older name. The rename case failed on
`accounts.display_name`, so that line holds by itself. Both edits were taken out by hand, and the guard is byte for
byte what it was. The tests that were in `guard.test.ts` and `remove.test.ts` pass unchanged. `npm run check` exits 0
with 953 tests.

Nothing to deploy.
