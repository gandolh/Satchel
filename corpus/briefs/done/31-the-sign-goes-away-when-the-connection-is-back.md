# Brief 31: "Can't reach Satchel" goes away when the connection is back

**Depends on:** brief 30.

**Builder:** Sonnet: one condition in the markup.

**Before you start:** run `brief-board guide`. Read `.claude/skills/verify-thread-catch-up/SKILL.md`.

Filed 2026-12-22 by brief 24. TLC found the path (`CatchUp.today-sign.cfg`), and
`web/src/thread/catch-up.replay.test.ts` replays it on the real screen.

## Context

A chat is open and the network goes away for a moment, in a lift for example.

1. The live connection drops, and the page polls. That request hangs.
2. The network is back. The live connection opens, catches up, and polling stops. Every message is there.
3. The request from step 1 reaches its limit of 10 seconds. `showLoadFailure` puts "Can't reach Satchel. Trying again."
   up.
4. Only a request for messages that works takes the sign down, and with the connection up there is none.

The sign stays until the connection drops again or you leave the chat. Messages still arrive and go out, so nothing is
lost. You think you are cut off when you aren't.

## Decisions

All settled. None is open.

- **The sign is drawn only while the live connection isn't up:** `offline && !connected`. A live connection has caught
  up, so an older request that fails says nothing about it.
- **After brief 30, not before.** Until a refused catch-up drops the connection, the sign is the only hint that messages
  are missing (`CatchUp.only-sign.cfg`).

## Files you OWN

- `web/src/thread/ThreadScreen.tsx`, `web/src/thread/catch-up.replay.test.ts`
- `.claude/skills/verify-thread-catch-up/`, `corpus/`

## Files you must NOT touch

- `server/`, `web/src/live.ts`, `web/src/polling.ts`

## What to do

1. Change the condition.
2. Follow "When a finding is fixed" in the skill: `Sign` is "is hidden".

## Acceptance

- The replay "the chat no longer says that it can't reach Satchel" passes without `.fails`.
- `CatchUp.today-sign.cfg` holds, and one config with the old value still breaks the rule.
- `npm run check` exits 0. Deploy step: `deploy`, the owner's.

## Outcome (2026-12-22)

Built in the commit ending in "(brief 31)". `web/src/thread/ThreadScreen.tsx` draws the sign only when `offline` and the
live connection isn't up. The replay of a request from before the reconnect passes without `.fails`.
`CatchUp.today-sign.cfg` holds, and `CatchUp.sign-stays.cfg` keeps the old value and breaks the rule. Ready for deploy
with briefs 28 to 30: `node cli.ts satchel deploy` from vps-deploy.
