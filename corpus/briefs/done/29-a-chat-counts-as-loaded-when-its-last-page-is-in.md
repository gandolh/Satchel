# Brief 29: A chat counts as loaded when its last page is in

**Depends on:** none. Build it after brief 28, which changes the same file.

**Builder:** Sonnet: two words, and the tests around them.

**Before you start:** run `brief-board guide`. Read `.claude/skills/verify-thread-catch-up/SKILL.md`.

Filed 2026-12-22 by brief 24. TLC found both paths (`CatchUp.today-missing.cfg`, `CatchUp.today-seen.cfg`), and
`web/src/thread/catch-up.replay.test.ts` replays them on the real screen.

## Context

You open a chat with 450 messages. The first page of 200 is there, and the second is on its way.

1. Your friend writes message 451. It comes over the live connection and shows at once.
2. `threadReducer` moves `cursor` to 451, because one page counts as loaded (`web/src/thread/model.ts`, "received").
3. The page sends "seen" for 451 (`web/src/thread/ThreadScreen.tsx`, the effect that calls `markSeen`). Messages 201 to
   450 are not on the screen.
4. The second page fails. The next request starts after 451 and gets nothing.

Messages 201 to 450 stay missing until you open the chat again, with no sign. Your friend reads "Seen", and your list
counts none of them as unread. Step 3 happens without step 4 too: leave the chat at that moment, and what you never saw
is marked as seen. A message you write yourself in that moment moves `cursor` the same way.

It takes a chat of more than 200 messages and a message in the second or two while it loads. For the hole it also takes
a request that fails.

## Decisions

All settled. None is open.

- **A live message moves `cursor` only when `state.settled` is true.** The reducer already sets it with the last page.
- **"Seen" is sent only when `state.settled` is true,** for the first pages too. A long chat is marked as seen once,
  when all of it is there.
- **Both changes go together.** With the second one alone, the path above still ends in "seen" for the missing messages
  (`CatchUp.only-seen.cfg`).

## Files you OWN

- `web/src/thread/model.ts`, `web/src/thread/ThreadScreen.tsx`, `web/src/thread/model.test.ts`,
  `web/src/thread/catch-up.replay.test.ts`
- `.claude/skills/verify-thread-catch-up/`, `corpus/`

## Files you must NOT touch

- `server/`, `web/src/live.ts`

## What to do

1. Change the two places. The effect's dependency list changes with it.
2. Add a reducer test beside "does not let a send answer move the polling cursor past an unpolled message": the same
   for a live message between two pages.
3. Follow "When a finding is fixed" in the skill: `Cursor` and `Seen` are both "after all pages".

## Acceptance

- The two replays under "a message arrives between two pages, and the next page fails" pass without `.fails`.
- `CatchUp.today-missing.cfg` and `CatchUp.today-seen.cfg` hold, and one config with each old value still breaks its
  rule.
- `npm run check` exits 0. Deploy step: `deploy`, the owner's.

## Outcome (2026-12-22)

Built in the commit ending in "(brief 29)". A live message moves `cursor` only when `state.settled` is true
(`web/src/thread/model.ts`), and "seen" is sent only then (`web/src/thread/ThreadScreen.tsx`). The two replays pass
without `.fails`, and `model.test.ts` has the reducer case. `CatchUp.today-missing.cfg` and `CatchUp.today-seen.cfg`
hold; `CatchUp.early-cursor.cfg` and `CatchUp.early-seen.cfg` each set one value back and break their rule.
`npm run check` exits 0. Ready for deploy with brief 28: `node cli.ts satchel deploy` from vps-deploy.
