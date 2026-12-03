# Brief 12: A confirmed bubble keeps its place, and an arrival behind a held bubble still pins

After this, a bubble you send doesn't move when the server confirms it, and a message that arrives while one of yours
is still sending (or has failed) pins the thread to the bottom or shows the "New messages" pill, as any other arrival
does.

**Depends on:** [brief 10](../done/10-messages-and-composer-motion.md) (the shared `li`, the played set, the pin).

**Builder:** Opus. It touches the stick-to-bottom scroller, where brief 10 measured both faults.

**Before you start:** run `brief-board guide`.

## Context

Brief 10's builder measured two faults on 2026-12-03, both older than its motion work:

- **The 8 px drop.** A stored message that starts a new run of one sender gets `mt-2`
  ([ThreadScreen.tsx](../../../web/src/thread/ThreadScreen.tsx), `startsRun && before?.kind === "message" && "mt-2"`),
  but the pending `li` never does. So when you reply right after someone else's message, your bubble drops 8 px at the
  confirmation, and because the pin only runs when the tail's key changes, the pinned scroll ends 8 px short. Measured
  at 1280 and 390.
- **No pin or pill behind a held bubble.** The pin effect (`useLayoutEffect` on `tailKey`) runs only when the last
  item's key changes. While a sending or failed bubble is last, an arriving message goes above it, the tail's key
  stays the same, and the thread neither pins nor shows the pill.

Owner question 1 on ticket satchel-10 asked whether the sending bubble should take the same gap. Controller's answer
(2026-12-03): yes. That's not a layout change: the settled layout is the stored message's, and a pending bubble
should already stand where its message will stand.

## Decisions

All settled. None of them is open.

- **A pending bubble takes the run gap its stored message will have.** It starts a run when the item before it is
  someone else's message (the same rule as `startsRun`) and then gets `mt-2`. Pending bubbles after your own messages
  stay joined, as today. Its corners follow the same rule, if they differ today.
- **The pin follows what was added, not only the tail.** It runs when the timeline gains an item anywhere at or after
  what was the tail before, not only when the last key changes. At the bottom, the scroller pins; scrolled up, the
  pill shows. A held or failed bubble stays the last item, as today: arrivals go above it, as in every messenger.
- **Nothing else changes.** No new moment, and the motion, durations and the played set stay as brief 10 left them.
  Moment 8 still holds: a refresh that replaces the list doesn't pin or show the pill on its own.

## Files you OWN

- `web/src/thread/ThreadScreen.tsx`, `web/src/thread/bubbles.tsx`, `web/src/thread/model.ts` and their tests
- the corpus: `wiki/design.md` (only if it describes the run gap), `wiki/status.md`, `log.md`

## Files you must NOT touch

- `web/src/chats/`, `web/src/layout/` and the router (brief 11's), `web/src/styles/index.css`, `web/src/motion.ts`
- `server/`, `shared/`, `cli/`

## Steps

1. Reproduce both faults with brief 10's hand-check approach (a Playwright script over Vite with a stubbed API and live
   socket; its scripts were in a scratchpad that may be gone, so rebuild what you need): the drop, measured in pixels,
   and an arrival behind a held bubble, at the bottom and scrolled up.
2. A test for each first: a pending bubble after someone else's message carries the run gap; an arrival above a held
   bubble pins at the bottom and raises the pill when scrolled up.
3. Fix both.
4. Measure again at 1280×800 and 390×844 (touch), reduced motion off and on: the drop is 0 px, the arrival pins or shows
   the pill, and brief 10's checks still hold (no replay on confirm, retry, reorder or resize; scroll pinned while a
   bubble enters).
5. `npm run check` once at the end; status and log lines.

## Acceptance

- [ ] Replying right after someone else's message, the bubble moves 0 px at the confirmation, at 1280 and 390.
- [ ] An arrival while a sending or failed bubble is last pins the thread at the bottom, and shows the pill when
      scrolled up.
- [ ] Brief 10's moments and its no-replay checks still pass, with reduced motion off and on.
- [ ] `npm run check` exits 0 and `bash corpus/lint.sh` passes. End move `ready_for_deploy`.

## Owner steps

- From the vps-deploy checkout: `node cli.ts satchel deploy` (web only; it can ship with briefs 10 and 11).

## Owner decisions

- Asked 2026-12-03 on ticket satchel-10 (question 1): give the sending bubble the same gap? The controller answered
  yes: the pending bubble stands where its message will stand. The owner may overrule.
- Controller's call (2026-12-03): the pin follows any added item, and a held bubble stays last.
