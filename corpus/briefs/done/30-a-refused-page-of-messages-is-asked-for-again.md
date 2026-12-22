# Brief 30: A refused page of messages is asked for again

**Depends on:** brief 29.

**Builder:** Sonnet: one condition.

**Before you start:** run `brief-board guide`. Read `.claude/skills/verify-thread-catch-up/SKILL.md`.

Filed 2026-12-22 by brief 24. TLC found the path (`CatchUp.today-refused.cfg`), and
`web/src/thread/catch-up.replay.test.ts` replays it on the real screen.

## Context

You open a chat with 450 messages while the live connection is up. The first page arrives. The second one is refused:
a 4xx from something between you and the server, or an answer this version of the page can't read, which is what an old
tab gets after a deploy that changed the answer.

1. `useLiveCatchUp` passes on only the errors that `isRetryable` knows (`web/src/thread/ThreadScreen.tsx`). This one
   isn't, so the catch-up counts as done and the connection stays up.
2. With the connection up nothing polls, so nobody asks for that page again.
3. `showLoadFailure` reads `state.loaded` from the render in which the request started. No page was there then, so it
   sets `loadError`, which is drawn only on an empty chat.

You see the oldest 200 messages, no sign, and new messages below the hole. It stays that way until the connection drops
or you open the chat again. On a reconnect the sign does show, says "Trying again" and nothing is tried.

It is rare: Satchel's own server has no 4xx for a chat you are in.

## Decisions

All settled. None is open.

- **A catch-up passes on every error but two,** as the chat list's own catch-up does for all but the first:
  `SignedOut`, and a 404, which means that there is no such chat. The connection then drops, the page polls every 3
  seconds, and the sign comes up with the next poll that fails.
- **`isRetryable` doesn't change.** It also decides whether an unsent message gets a Retry.

## Files you OWN

- `web/src/thread/ThreadScreen.tsx`, `web/src/thread/catch-up.replay.test.ts`
- `.claude/skills/verify-thread-catch-up/`, `corpus/`

## Files you must NOT touch

- `server/`, `web/src/live.ts`, `web/src/thread/model.ts`

## What to do

1. Change the condition in `useLiveCatchUp`.
2. Add a test for a chat that doesn't exist: it shows "No such chat.", and the live connection stays up.
3. Follow "When a finding is fixed" in the skill: `Refused` is "drops the connection".

## Acceptance

- The replay under "the second page is refused with an error the page doesn't retry" passes without `.fails`.
- `CatchUp.today-refused.cfg` holds, and one config with the old value still breaks the rule.
- `npm run check` exits 0. Deploy step: `deploy`, the owner's.

## Outcome (2026-12-22)

Built in the commit ending in "(brief 30)". A catch-up in `web/src/thread/ThreadScreen.tsx` passes on every error but
`SignedOut` and a 404, so the connection drops and the page polls. The replay of a refused second page passes without
`.fails`, and a new test opens a chat that doesn't exist. `CatchUp.today-refused.cfg` holds, and
`CatchUp.refused-is-over.cfg` keeps the old value and breaks the rule. Ready for deploy with briefs 28 and 29:
`node cli.ts satchel deploy` from vps-deploy.
