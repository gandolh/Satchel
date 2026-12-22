# Brief 37: A long group name leaves room for the time

**Depends on:** none.

**Builder:** Sonnet: one class and one check in a browser.

**Before you start:** run `brief-board guide`.

Filed 2026-12-22 by the second, deeper improvements sweep over the estate's repos. The code was read again before
filing. Line numbers are from that day.

## Context

A group called "Weekend trip to the mountains with everybody" shows in the chat list with its name cut by "…" and the
time of the last message at the right.

Today the name runs out of the row, and the time with it. At 390 px wide the time of such a row sits at 694 to 725 px,
outside the screen. On a 1280 px screen it is under the next column. It begins at about 30 characters, and a group
name may have 80. A group can't be renamed.

The name in `web/src/chats/ChatRow.tsx:47` has `text-ellipsis`, but also `flex-none`, which keeps it from getting
narrower.

## Decisions

All settled. None is open.

- **The name may get narrower** (`flex-initial` in place of `flex-none`). The time never does.
- **The "Ideas inbox" row looks as it does today.** Its "Claude", the AI tag and the second text stay whole.

## Files you OWN

- `web/src/chats/ChatRow.tsx`, `web/e2e/floor.spec.ts`, `web/e2e/fixtures.ts`, `web/e2e/screens.ts`

## Files you must NOT touch

- `web/src/layout/ScreenHeader.tsx`, which already cuts a long name

## What to do

1. Add a check to the browser spec with a group name of 80 characters, at 390 px and at 1280 px: the right edge of the
   row's `time` is inside the row. See it fail.
2. Change the class.

## Acceptance

- The check passes at both widths, in light and dark.
- `npm run check` exits 0, and `npm run test:e2e -w @satchel/web` passes. Deploy step: web only, the owner's.

## Outcome (2026-12-22)

Built in the commit ending in "(brief 37)". The name in `web/src/chats/ChatRow.tsx` is `flex-initial`. A browser check in
`web/e2e/floor.spec.ts`, with `groupTitle` in the stubs, holds the time inside its row at 390 and 1280 px in light and
dark; before the change it sat past the row's right edge at both. The inbox row looks as before. Ready for deploy:
`node cli.ts satchel deploy` from vps-deploy.
