# Brief 43: A removed friend stays removed

**Depends on:** 41, which built the command.

**Builder:** Opus: it decides who gets in, and the fault is in the order of two steps.

**Before you start:** run `brief-board guide`.

Filed 2026-12-24 from the hand-back of brief 41. Line numbers are from that day.

## Context

`remove-account` takes a friend out of the list of people, and one request of theirs can put them back.

A session that began with Ward is checked at Ward at most every 30 seconds, and the request waits for the answer. When
the command runs during that wait, the request goes on: the session was read before the removal, and nobody reads it
again after Ward has answered. The account guard then calls `store.upsertAccount`
(`server/src/plugins/auth/guard.ts:66`), whose statement sets `active = 1`, and carries the request out. The friend is
signed out and can't sign in again, but stands in the list of people, and that one request was served. Brief 41's
builder showed it with Ward's answer held back: the waiting request got 200, the next one 401.
`docs/owner-setup.md` tells the owner to run the command a second time.

The todo [a-removed-friend-can-come-back-to-the-list](../../todos/a-removed-friend-can-come-back-to-the-list.md) has
the finding.

## Decisions

All settled. None is open.

- **The guard reads the user again before it touches the account.** A user that is disabled, or that no longer
  exists, gets 401 with the body an ended session gets today, and the guard writes nothing: no `upsertAccount`, no
  inbox, no token change.
- **The read is the app's own**, through the accounts the app already builds (`findUserById`), one row by its key on
  each API request. Nothing in `server/vendor/` changes: reading the session again after Ward's answer would be a
  change in the library, for every app.
- **`upsertAccount` keeps `active = 1`.** A friend whose account was only locked out, and who signs in again, comes
  back to the list as today. Only a disabled user is refused.
- **The sentence in `docs/owner-setup.md` about running the command again goes.**
- **The todo ends as promoted,** with a link to this brief.

## Files you OWN

- `server/src/plugins/auth/guard.ts` and its test, `server/src/plugins/auth/remove.test.ts` (one more case)
- where the guard gets its accounts from, if it has none today (the app's wiring, not `server/vendor/`)
- `docs/owner-setup.md` (the one sentence), `corpus/wiki/decisions-accounts.md`,
  `corpus/todos/a-removed-friend-can-come-back-to-the-list.md`

## Files you must NOT touch

- `server/vendor/`, `server/src/db/store.ts`, the command itself (`remove.ts`, `remove-account.ts`)

## What to do

1. The test first, seen to fail: a friend's request waits for Ward's answer, the removal runs, the answer comes. The
   request must get 401, the friend must not be in `GET /api/people`, and no row of theirs may have changed since the
   removal.
2. A second test, seen to fail when the read is left out for a password session: a disabled user's request that was
   already past the session check.
3. The guard, then the two documents.
4. With a running copy and invented people: the command beside a page that polls, as brief 41's walk did.

## Acceptance

- Both tests fail before and pass after. The tests of brief 41 pass unchanged.
- A friend who was locked out but not disabled still comes back to the list with their next request.
- The owner's requests cost one more read and nothing else: say how long 1,000 guarded requests take before and after.
- `npm run check` exits 0. Deploy step: `node cli.ts satchel server`, the owner's.

## Outcome (2026-12-24)

Built in the commit ending in "(brief 43)". The account guard gets the app's accounts from
`server/src/plugins/auth/index.ts` and reads the user again right before `store.upsertAccount`. One who is switched off
or gone gets `401 { error: "unauthorized" }`, what an ended session gets, and nothing is written. The name and the role
the guard goes on with come from that second read.

Three new test cases, each seen to fail first: a friend's message that waits for Ward while the removal runs was stored
with 201, and a password session whose user was switched off or deleted after the session was read was let in. Each of
these breaks made at least one of them fail: no second read, the read after `upsertAccount`, a refusal for Ward sessions
only, a deleted user let through. The friend who was only locked out had a test already ("is active and listed again at
its next request", `server/src/features/push/routes.test.ts`); it fails when `upsertAccount` stops setting `active`. The
tests of brief 41 pass unchanged.

Run on a throwaway copy with invented people and a stand-in for Ward that holds its answer back, on a page that polls,
the command beside it as a process of its own:

| | the waiting request | the account's row | people the owner sees | sign-in screen after Ward's answer |
|---|---|---|---|---|
| old guard | 200 | active again | the friend is back | 2.8 s, with the next poll |
| new guard | 401 | as the removal left it | nobody | 0.03 s |

1,000 guarded requests of the owner on the test app took 157 to 227 ms before (five runs, the median of each) and 112 to
185 ms after, so the difference is lost in the noise of the machine. 1,000 of the new reads alone take 2 to 7 ms.

- A request that is past the guard when the command runs is still carried out: a message whose body is still arriving is
  stored. It doesn't bring the friend back to the list.
- The fake Ward of the tests got one hook, `beforeStatusAnswer`, so a test can do something while a request waits.

Not tried: the built image, a real Ward, a phone.

Ready for deploy: `node cli.ts satchel server` from vps-deploy.
