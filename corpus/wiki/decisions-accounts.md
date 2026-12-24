---
summary: Decisions about accounts made after the 2026-10-13 sign-in decision in decisions.md; why a username can change (2026-11-19) and what shows after a rename, and how a command on the server switches a friend's account off (2026-12-23).
updated: 2026-12-24
---

# Account decisions

## A username can change
_2026-11-19, ward-auth 1.1.0._ The rename route stays on and Settings has a Change username field. Nothing in Satchel is keyed by the name: messages, conversations, members, seen marks, push subscriptions and Claude tokens all hang on the account's subject, and `accounts.display_name` is rewritten from the session on every `/api/*` request (`server/src/plugins/auth/guard.ts`). A rename therefore shows the new name everywhere at once, past messages included, to everyone who sees it. The library refuses a name another user holds or one that reads the same (`AIice` against `alice`) as `username_taken`. Rejected: `allowRename: false`, which was only needed if the name were a key.

## A command switches a friend's account off
_2026-12-23, the owner's answer; built 2026-12-24._ `remove-account` takes one username ([server/src/plugins/auth/remove.ts](../../server/src/plugins/auth/remove.ts), [docs/owner-setup.md](../../docs/owner-setup.md)). It ends every session and refuses the password and the Ward account (`disableUser`), then takes the person out of the list of people (`store.lockOutAccount`, the `active` column). In that order, because a request of a signed-in person makes the account active again. It refuses an `admin`, so one wrong name can't lock the owner out. Rejected: deleting the account, because messages are append-only, a chat needs the name of who wrote in it, and a free username would let someone else write under it; a button in the app, because the owner asked for a command.
