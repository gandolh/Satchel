# Brief 28: A chat shows all its messages, however long it is

**Depends on:** none. Do this one first.

**Builder:** Sonnet: one loop.

**Before you start:** run `brief-board guide`. Read `.claude/skills/verify-thread-catch-up/SKILL.md`.

Filed 2026-12-22 by brief 24. TLC found the path (`CatchUp.today-long-chat.cfg`), and
`web/src/thread/catch-up.replay.test.ts` replays it on the real screen.

## Context

You open a chat with 2001 messages from the list, with the live connection up.

1. `fetchNew` asks for ten pages of 200 (`web/src/thread/ThreadScreen.tsx:53`, `:83`, `:89`).
2. After the tenth it stops, as if that page had been the last one.
3. The connection is up, so nothing polls. No sign appears.

The screen ends at message 2000. The newest messages, the ones you opened the chat for, are not there, and nothing says
so. This happens every time, from the day the chat passes 2000 messages. A message that arrives while the chat is open
does show, below a hole, and then the page marks the hole as seen. Without a live connection the poll 3 seconds later
fetches the rest.

## Decisions

All settled. None is open.

- **`fetchNew` goes on until a page isn't full.** `MAX_PAGES` goes. A chat only grows as fast as people type, so the
  loop ends.
- **The page still loads the whole chat.** Opening with the newest messages and loading older ones as you scroll would
  be faster for a long chat. It is a change of design that nobody asked for.

## Files you OWN

- `web/src/thread/ThreadScreen.tsx`, `web/src/thread/catch-up.replay.test.ts`
- `.claude/skills/verify-thread-catch-up/`, `corpus/`

## Files you must NOT touch

- `server/`, `web/src/thread/model.ts`

## What to do

1. Change the loop.
2. Follow "When a finding is fixed" in the skill: `MaxPages = 0` is the fixed value.

## Acceptance

- The replay "its newest message is on the screen" passes without `.fails`.
- `CatchUp.today-long-chat.cfg` holds, and one config with ten pages' limit still breaks the rule.
- `npm run check` exits 0. Deploy step: `deploy`, the owner's.

## Outcome (2026-12-22)

Built in the commit ending in "(brief 28)". `fetchNew` in `web/src/thread/ThreadScreen.tsx` asks for pages of 200 until
one isn't full; `MAX_PAGES` is gone. The replay "its newest message is on the screen" passes without `.fails`.
`CatchUp.today-long-chat.cfg` holds with `MaxPages = 0`, and `CatchUp.ten-pages.cfg` still breaks
`EveryMessageIsOnTheScreen`. Ready for deploy: `node cli.ts satchel deploy` from vps-deploy.
