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

## Outcome

Done 2026-12-03, ready for deploy (`node cli.ts satchel deploy`, web only; it ships with briefs 10 and 11). Commits: `312a80d` (the run gap and corners), `c2580f7` (the pin follows what was added). `npm run check` exits 0 with 679 tests; the six new model tests failed first, then passed. `bash corpus/lint.sh` passes.

**The run gap.** `runPlace` in [model.ts](../../../web/src/thread/model.ts) decides a bubble's place in its run for stored and pending bubbles alike, a pending bubble counting as mine: after someone else's message it starts a run and takes `mt-2`, after my own it stays joined, and its corners follow `joinedCorners` as its stored message's will. The message before a pending bubble of mine no longer ends its run, so its corner doesn't snap at the confirmation either.

**The pin, and why a count.** The layout effect compares `bubbleCount` (messages plus pending bubbles) with the count it last saw (`followAdded`): a gain pins at the bottom (or after your own send) and raises the pill higher up; no gain moves nothing. A count is enough because the thread never loses a key: messages are append-only, and a pending bubble leaves only when its stored message, under the same key, is in the list. A key set would walk every key on each render for the same answer. A `scrollHeight` check alone can't tell an arrival from a bubble that grows (a "Seen" line, a failure), so it couldn't decide the pill. Day pills are left out; they aren't arrivals. The thread loads forward only (the `after` cursor), so every gain lands at the bottom: below the last stored message, above any held bubble. Moment 8 holds: a refresh that returns what is shown gains nothing.

Two differences from the old tail-key pin: a confirmation that reorders around a held bubble (a later send confirms first and moves above it) changed the tail and could raise the pill when scrolled up; it gains nothing now. A message polled in above your own confirmed one now pins or raises the pill; before, the tail didn't change.

**Measured**, with a Playwright script over Vite and a stubbed API and live socket, in desktop Chromium at 1280×800 and at 390×844 with touch, each with reduced motion off and on. The rows are the same in all four runs, except where a size is named.

| Check | Before | After |
|---|---|---|
| Reply after someone else's message, confirmed at 40 ms and at 400 ms: the bubble's on-screen top across the confirmation | moves 8 px; the pinned scroll ends 8 px short | moves 0 px; scroll ends at the bottom |
| Reply right after your own: corners | the sending bubble round all over; at the confirmation its top-right and the previous bubble's bottom-right go to 6 px | both 6 px while sending; nothing changes at the confirmation |
| Arrival above a sending bubble, at the bottom | not pinned: 66 px short at 1280, 90 px at 390 | pinned, 0 px every frame |
| Arrival above a failed bubble, at the bottom | not pinned: 74 px short at 1280, 98 px at 390 | pinned, 0 px every frame |
| Arrival above a sending or failed bubble, scrolled up | no pill | pill; scroll unmoved |
| A failed retry, then scrolled up, then an arrival | no pill | pill; scroll unmoved |

Brief 10's check and resize scripts, rerun after the change in the same four runs: every moment's animation log matches brief 10's results (each bubble enters once; no replay on confirm, fast confirm, live echo first, retry, reorder or resize; nothing on opening, history scroll or a failed bubble; nothing under reduced motion), and the scroll stays pinned, 0 px every frame, while a sent or arriving bubble enters. The remaining differences in those results are frame counts, sample times and the pill's `transition-property`, which gained `scale` from brief 11's `Button` press. No Android check: no motion changed.

**Deviations.**
- `retry` no longer arms `forceBottom` (`web/src/thread/ThreadScreen.tsx:181`). A retry changes neither the tail nor the count, so the flag waited for the next unrelated gain and pinned it even with the reader higher up. With arrivals behind a held bubble now counted, that broke the pill after a retry.
- Message rows carry `motion-reduce:transition-none` (`messageRow`, `web/src/thread/ThreadScreen.tsx:359`). Under reduced motion the global rule in `index.css` gives every element a 0.01 ms transition on `all`, so a held bubble's new gap landed a frame after the pin and left the scroll 8 px short. `index.css` was outside this brief.
- The run rule also reaches the failed and rejected bubbles and the `endsRun` of the message before a pending bubble (`web/src/thread/model.ts:251`), so no corner snaps at the confirmation and a bubble doesn't jump when it fails.

**Found, not fixed.**
- A sending bubble that fails grows 8 px (the dashed border and the "Not sent" line replace the meta), and nothing pins, so at the bottom the scroll ends 8 px short until the next gain. Nothing was added, so it is outside the rule.
- The global reduced-motion rule in `index.css` makes any layout change of an element already on screen land a frame late under reduced motion. Before this brief, a confirmed reply's margin arrived a frame after its text. A fix belongs in the stylesheet, for example by limiting the rule to elements that declare a transition.
