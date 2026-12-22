# Brief 24: a checked model of catching up on a chat, and charts of the main flows

**Depends on:** my-personal-skills task 79 (house-style 1.11.0 and plugin 0.98.0).

**Builder:** Opus: it reads code where the order of steps matters, writes a model of it and judges what a broken rule
costs.

**Before you start:** run `brief-board guide`.

Filed 2026-12-22 by my-personal-skills after reading this repo's code (its wiki page `state-machines-2026-12-22.md`).
Nothing was run here.

## Context

An open chat gets its messages in two ways at once: in pages of 200 when it opens or reconnects, and one by one over
the live connection. The page keeps one number, `cursor`, for how far it has read. A message that is stored but never
shown is one its reader doesn't know about.

The tests run this code in one order. A model runs it in every order: `create-formal-verification-skill` describes the
steps in TLA+, a small language for this, and its checker, TLC, tries each order and prints the shortest path that
breaks a rule. `statechart` draws a user flow as a checked Mermaid chart. Both come with the personal-skills plugin.
The rules for using them are one page, the house-style skill's `references/state-machines.md`. Read it first.

## Decisions

All settled. None is open.

- **One skill per subsystem:** `verify-thread-catch-up`, in `.claude/skills/`.
- **"Suspected" means read, not run.** It is a bug once TLC finds the path and a test replays it on the real code. One
  that doesn't happen is written down too, with the reason.
- **A rule that holds is a result.** The model stays, with a second config that breaks the rule, so that a later
  change to the code is checked against it.
- **No product code changes.** Each bug gets its own brief with the path, the harm and a fix the model has already
  passed. Its replay is a test that is expected to fail, so `npm run check` stays green until the fix is in.
- **TLC stays out of `npm run check`,** because it needs Java. `check-models.mjs` goes in: it fails when code changes
  under a model.

## `verify-thread-catch-up`: catching up on a chat

**What can happen at the same time.** A live message between two pages. A page that fails. The connection that drops
and comes back, with polling in between. A message sent twice because the first answer was lost.

**The rules it must keep**

1. Once the chat shows no "offline" sign and nothing is loading, every stored message is on the screen.
2. Each message is there once, in the order of `seq`.
3. "Seen" is never sent for a message that is not on the screen.
4. A message sent twice with one `clientId` is stored once.

**Read first**

- `web/src/thread/model.ts`: `threadReducer` (`loaded`, `received`), `mergeMessages`
- `web/src/thread/ThreadScreen.tsx`: `fetchNew`, the live events, the effect that calls `markSeen`
- `web/src/live.ts`: `useLiveCatchUp`, `useLiveEvents`, when it reconnects
- `server/src/features/live/publish.ts` and `hub.ts`: whether a message is stored before it is published

**Suspected**

1. After the first page `loaded` is true, so a live message moves `cursor` to the newest `seq` even when more pages
   are to come. If the next page then fails, the next try asks for what comes after the newest message. The ones
   between are missing until the chat is opened again.
2. `markSeen` sends the newest `seq` on the screen, so the missing messages are marked as seen too.

Sending reads well: the page makes the `clientId` before it sends, and the server knows a repeat by it. A test already
says that the answer to a send must not move `cursor` past a message nobody fetched; a live message has no such test.

**Where a replay gets in.** `web/src/thread/model.test.ts` drives the real reducer: `loaded` with `more`, then
`received`, then a page that never comes. That needs no browser.

## The user flows

`docs/user-flows.md`, one chart for each, 20 arrows or fewer, in the words on the screen. Under each chart: what it
leaves out, and the commit it was read from.

| Flow | Chart these too |
|---|---|
| Write down an idea | Offline, a message that failed and is tried again |
| Claude reads the inbox and marks it as seen | What the person sees change |
| A chat between two people | The ticks, "Seen by" |
| The connection drops and comes back | What is shown meanwhile, and what is fetched after |

## Files you OWN

- `.claude/skills/verify-thread-catch-up/`
- The replay: `web/src/thread/catch-up.replay.test.ts`
- `docs/user-flows.md`, and its row in `docs/README.md`
- `vendor/house-style/` (the sync writes it) and `check:conventions` in `package.json`
- `corpus/`

## Files you must NOT touch

- Product code, and the tests that are there already
- The stored messages: they are only ever added to
- Any real chat: every message in a test or a chart is made up

## What to do

1. `npm run house-style:sync -- house-style-v1.11.0`, then `npm run check:conventions`. A new finding sits on a line
   with an apostrophe in its text and was always there: fix it in a commit of its own, the one change to product code
   this brief allows. If the tag doesn't exist, stop and tell the owner.
2. Read the files above, then write the skill by `create-formal-verification-skill`. Each step of the model has the
   name of its function. `<Model>.today.cfg` is the code as it is.
3. Write `model.json`: the files the model covers, and for each config `holds` or the rule it breaks. For a rule that
   holds today, add a config that breaks it. `node vendor/house-style/bin/check-models.mjs run` tells whether TLC
   agrees.
4. Replay each path on the real code, in the file named above.
5. For each bug: put the fix in the model, run it again, and file a brief in `corpus/briefs/todo/`.
6. `node vendor/house-style/bin/check-models.mjs sync <skill>`, then add
   `&& node vendor/house-style/bin/check-models.mjs` to the end of `check:conventions`.
7. Draw the flows by the `statechart` skill's `SKILL.md`.
8. In the wiki: a line in `status.md`, and in the page that describes this code what the model says about it.

## Acceptance

- `npm run check` passes.
- `node vendor/house-style/bin/check-models.mjs run` gives the recorded result for every config, and at least one
  config breaks a rule.
- Every suspicion above has an answer: a replay and a brief, or the reason it can't happen.
- With one line changed in a covered file, `check-models.mjs` fails. Undo the line.
- `git diff` shows no change to product code outside step 1.
- Every chart in `docs/user-flows.md` shows on GitHub.

## Owner steps

- Before: merge my-personal-skills' branch, push the tag `house-style-v1.11.0`, update the plugin to 0.98.0.
- Before: Java 11 or later on the machine that builds this (`java -version`). TLC downloads itself.
- After: read what broke, if anything did, and say which fix goes first.

## Outcome (2026-12-22)

Built in the commit ending in "(brief 24)", after the house-style 1.11.0 sync, which needed no fix.
`.claude/skills/verify-thread-catch-up/` has two models, `CatchUp` and `Sending`, with 16 configs.
`check:conventions` runs `check-models.mjs`.

**The two suspicions**

1. **It happens.** A live message moves `cursor` past the pages to come, and when the next page fails they are never
   fetched. [Brief 29](../done/29-a-chat-counts-as-loaded-when-its-last-page-is-in.md).
2. **It happens, and nothing has to fail.** "Seen" goes out for the live message while the pages below it are still
   loading. Brief 29 too, because the fix for this one alone doesn't hold.

**What the model found besides**

- A chat of more than 2000 messages, opened while live, stops at the 2000th
  ([brief 28](../done/28-a-chat-shows-all-its-messages-however-long-it-is.md)). It costs the most, because it happens
  every time. It goes first.
- A page refused with an error nobody retries is never asked for again
  ([brief 30](../todo/30-a-refused-page-of-messages-is-asked-for-again.md)).
- "Can't reach Satchel. Trying again." can stay after the connection is back
  ([brief 31](../todo/31-the-sign-goes-away-when-the-connection-is-back.md)).
- Your own message marks a friend's message as seen that isn't on your screen yet. That follows a decision, so it is a
  [question for the owner](../../wiki/open-questions.md) and not a brief.

Rule 2 (each message once, in order) and rule 4 (stored once) hold.

**Differences from the brief.** The replay drives the real `ThreadScreen` and `live.ts` in jsdom, not only the reducer,
because three of the faults are in the component. `messages-and-seen.md` still said grey and blue ticks, which the
redesign had replaced with one and two, so that table is corrected.

**Checks.** `npm run check` exits 0 with 705 tests, up from 696, 5 of them expected to fail. A first run failed on a
test in `live.test.ts` that measures with `Date.now()` while the machine's clock jumped 25 seconds. `check-models.mjs run`
gives the recorded result for all 16 configs. In a scratch copy, one changed line in `mergeMessages` made
`check-models.mjs` fail and the model break its rule, and the four fixes made all five replays pass. The charts were
drawn with Mermaid 11.17.2. They were not looked at on GitHub, because nothing is pushed.
