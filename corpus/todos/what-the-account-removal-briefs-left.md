---
title: What the account-removal briefs left
created: 2026-12-24
status: promoted
---

Promoted on 2026-12-24 to [brief
44](../briefs/todo/44-a-test-holds-that-the-guard-takes-name-and-role-from-its-second-read.md), [brief
45](../briefs/todo/45-the-live-tests-measure-with-a-clock-that-never-steps-back.md) and [brief
46](../briefs/todo/46-the-readmes-name-removing-a-friend-and-the-design-page-has-room.md).

Items 1 and 2 are tracked outside this repo.

Left by briefs 41 (a command on the server removes a friend's account) and 43 (a removed friend stays removed). None
of it blocks them.

1. **A request that is already past the guard when the removal runs is still carried out.** Tried in a copy: a message,
   or a push subscription, whose body was still arriving was stored with 201. The friend stayed out of the list of
   people. For the subscription, read whether a notification can still go to an account that is not active, and delete
   on the next send if it can.
2. **The guard's read and `upsertAccount` are two steps** (`server/src/plugins/auth/guard.ts`), and the command is
   another process: a removal that fits between them would put the friend back. Read from the code, not shown by a
   test. One statement or one transaction in `server/src/db/store.ts` would close it.
3. **No test holds that the guard takes the name and the role from its second read** and not from the session's older
   copy.
4. **`server/src/features/live/live.test.ts` near line 505 measures with `Date.now()`** and fails when the clock steps
   back; `performance.now()` would not.
5. **`README.md` and `docs/README.md` describe `docs/owner-setup.md` as "inviting a friend" only.** It now also says
   how to remove one.
6. **Not run by either brief:** the command inside the built image
   (`docker compose -f infrastructure/docker-compose.yml exec satchel-api node server/dist/remove-account.js <username>`),
   a real Ward, a real push service, a phone. The callback of "Sign in with Ward" was tested on `userForSignIn`; the
   fake Ward has no token endpoint.
7. **For a builder:** `auth_sessions` and the Ward links reference `auth_users` without a cascade, so a test that
   deletes a user deletes those rows first, or it fails with a 500 that looks like the fault. Before a new test about
   locked-out accounts, read `server/src/features/push/routes.test.ts` ("an inactive account").
   `t.fakeWard.beforeStatusAnswer` lets a test act while a request waits for Ward. `corpus/wiki/decisions.md` has no
   room left: an account decision goes into `decisions-accounts.md`.
