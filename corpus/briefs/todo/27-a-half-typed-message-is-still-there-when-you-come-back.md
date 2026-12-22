# Brief 27: A half-typed message is still there when you come back

**Depends on:** none.

**Builder:** Sonnet: a small store and one component.

**Before you start:** run `brief-board guide`.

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

- `web/src/thread/Composer.tsx`, a new `web/src/thread/drafts.ts`, `web/src/thread/ThreadScreen.tsx`, the sign-out
  call and their tests

## Files you must NOT touch

- `web/src/share/`

## What to do

1. Write the store with its tests, storage that is blocked or full included.
2. Load the draft when the composer mounts and save it as the text changes.

## Acceptance

- Type, open another chat, come back: the text is there. Send it, leave, come back: the field is empty.
- With `sessionStorage` blocked the composer works as today.
- `npm run check` exits 0. Deploy step: web only, the owner's.
