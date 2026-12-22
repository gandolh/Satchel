# Brief 27: A half-typed message is still there when you come back

**Depends on:** brief 31. Briefs 28 to 31 change the same screen and the same checked model. Never at the same time as
brief 26, which changes the sign-out too.

**Builder:** Sonnet: a small store and one component.

**Before you start:** run `brief-board guide`. Read `.claude/skills/verify-thread-catch-up/SKILL.md`, "When you change
the code".

Filed 2026-12-22 by an improvements sweep over the estate's repos. The code was read again before filing. Line numbers
are from that day.

## Context

You type a message, look something up in another chat and come back. The text you typed is still in the field.

`web/src/thread/Composer.tsx` keeps the text in its own state, and `web/src/layout/AppShell.tsx:24` gives the thread a
`key` per conversation, so leaving a chat throws the text away. Android's Back button does it too.
`corpus/wiki/design.md` rules only on text shared into the app from another one.

## Decisions

All settled. None is open.

- **One draft per conversation, in the tab's `sessionStorage`.** It survives Back, another chat and a tab that Android
  closed in the background. It never goes to the server.
- **Sending or emptying the field deletes the draft.** Signing out deletes them all.
- **Text shared into the app wins** over a draft in the chat it opens, and the draft comes back after it is sent.
- **The chat list doesn't mark chats that have a draft.** That is a design question, and nobody asked for it.

## Files you OWN

- `web/src/thread/Composer.tsx`, a new `web/src/thread/drafts.ts`, `web/src/thread/ThreadScreen.tsx`,
  `web/src/auth/AuthGate.tsx` (only the sign-out call) and their tests
- `.claude/skills/verify-thread-catch-up/model.json`, only through the `sync` command

## Files you must NOT touch

- `web/src/share/`

## What to do

1. Write the store with its tests, storage that is blocked or full included.
2. Load the draft when the composer mounts and save it as the text changes.
3. `ThreadScreen.tsx` is covered by the checked model. You change none of its steps, so run the skill's two commands and
   then its `sync`. It needs Java 11 or later.

## Acceptance

- Type, open another chat, come back: the text is there. Send it, leave, come back: the field is empty.
- With `sessionStorage` blocked the composer works as today.
- The model's runs give their recorded results.
- `npm run check` exits 0. Deploy step: web only, the owner's.

## Outcome (2026-12-22)

Built in the commit ending in "(brief 27)". `web/src/thread/drafts.ts` keeps the drafts in the tab's sessionStorage under
`satchel:draft:<account>:<conversation>`, as `{ text, after? }`, where `after` is the draft set aside under a shared
text. Two things go further than the brief, both so that typed text doesn't outlive a sign-out. The account is in the
key, so another account on the device never sees a draft left by a session that ran out. And a sign-out writes a mark to
localStorage, so another tab drops its own drafts. "Sign out of Ward too" clears them as well as the Sign out button. A
session ended by unlinking Ward does not. The model's files are synced and every run gave its recorded result. Ready for
deploy: `node cli.ts satchel deploy` from vps-deploy.
