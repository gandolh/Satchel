---
title: A removed friend can come back to the list of people
created: 2026-12-24
status: promoted
---

# A removed friend can come back to the list of people

> Promoted to [brief 43](../briefs/done/43-a-removed-friend-stays-removed.md) on 2026-12-24.

Seen while building the command that removes a friend's account. Nothing was changed for it.

A session that began with Ward is checked at Ward at most every 30 seconds, and the request waits for the answer. When
`remove-account` runs during that wait, the request still passes: the session was read before the removal, and nobody
reads it again after Ward has answered. The guard then calls `store.upsertAccount`, which makes the account active again
([guard.ts](../../server/src/plugins/auth/guard.ts)). The friend is signed out and can't sign in, but they are in the
list of people again, and that one request is carried out. A test with Ward's answer held back showed it. A second run
of the command takes them out; [docs/owner-setup.md](../../docs/owner-setup.md) says so.

What could end it: the guard leaves a disabled user's account as it is, or the vendored `ward-auth` reads the session
again after Ward's answer. The second is a change in `wzd_auth`.
