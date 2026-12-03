# Brief 13: The thread stays pinned when a bubble grows, and reduced motion moves layout at once

After this, a thread read at the bottom stays at the bottom when a bubble changes size (a send that fails, an image that
loads), and with reduced motion on, layout changes land in the same frame instead of one frame late.

**Depends on:** [brief 12](../done/12-a-confirmed-bubble-keeps-its-place.md) (`followAdded`, `bubbleCount`,
`runPlace`).

**Builder:** Opus. It's the stick-to-bottom scroller again, and the app's one global reduced-motion rule.

**Before you start:** run `brief-board guide`.

## Context

Brief 12's builder measured two faults on 2026-12-03 and left them for this brief:

- **A bubble that fails grows 8 px and nothing pins.** The pin (`followAdded` in
  [model.ts](../../../web/src/thread/model.ts), called from
  [ThreadScreen.tsx](../../../web/src/thread/ThreadScreen.tsx)) runs when the count of bubbles changes. A failed send
  adds nothing, so at the bottom the scroll ends 8 px short until the next arrival. Anything else that grows a bubble
  after it rendered does the same.
- **The global reduced-motion rule delays layout by a frame.** [index.css](../../../web/src/styles/index.css) sets
  `transition-duration: 0.01ms !important` on every element under `prefers-reduced-motion: reduce`. An element's
  `transition-property` defaults to `all`, so any element already on screen moves one frame late. That's why brief 12
  had to put `motion-reduce:transition-none` on `messageRow` (`ThreadScreen.tsx`, `const messageRow`). Nothing in
  `web/src` listens for `transitionend` (checked 2026-12-03). The thread's entrances listen for `animationend`.

## Decisions

All settled. None of them is open.

- **Growth keeps the pin, never raises the pill.** While the reader is at the bottom (the same 48 px test as today), a
  `ResizeObserver` on the message list keeps the scroll pinned when the list's height grows. Growth is not an arrival,
  so it never shows the pill, and scrolled up it does nothing. The count rule from brief 12 stays as it is for
  arrivals.
- **Reduced motion drops transitions, keeps the animation rule.** The global rule becomes `transition: none
  !important` for every element under `prefers-reduced-motion: reduce`. The `animation-duration: 0.01ms !important`
  line stays, so code waiting for `animationend` still hears it. `messageRow`'s `motion-reduce:transition-none` goes,
  since the global rule covers it.
- **Nothing else changes.** No motion is added or retuned with reduced motion off; brief 10's and 11's moments hold.

## Files you OWN

- `web/src/thread/ThreadScreen.tsx`, `web/src/thread/model.ts` and their tests
- `web/src/styles/index.css` (the reduced-motion block only), `web/src/styles/stylesheet.test.ts`
- the corpus: `wiki/design.md` (the reduced-motion line, if it describes the rule), `wiki/status.md`, `log.md`

## Files you must NOT touch

- `web/src/motion.ts`'s exports and the motion tokens, `web/src/chats/`, `web/src/layout/`, the router
- `server/`, `shared/`, `cli/`

## Steps

1. Reproduce both with brief 12's measuring script (`measure.mjs` in the session scratchpad's `satchel-12/` folder if
   it still exists; otherwise rebuild it): a send that fails while at the bottom, with reduced motion off and on; and a
   held bubble's gap change with reduced motion on and `messageRow`'s class removed.
2. A test first where one can hold the rule (for example, the stylesheet test reads the reduced-motion block).
3. The `ResizeObserver` pin, then the stylesheet rule, then remove `messageRow`'s class.
4. Measure again at 1280×800 and 390×844 (touch), reduced motion off and on: a failed send ends at the bottom (0 px),
   scrolled up nothing moves and no pill shows, and brief 12's measurements and brief 10's no-replay checks still hold.
   With reduced motion on, check the tab pill, the badge, the New messages pill and the screen change: each appears
   at once and works.
5. `npm run check` once at the end; status and log lines.

## Acceptance

- [ ] A send that fails at the bottom leaves the scroll at the bottom (0 px), at 1280 and 390, reduced motion off and
      on; scrolled up, growth moves nothing and raises no pill.
- [ ] Under reduced motion no element transitions; `messageRow` no longer carries its own `transition-none`, and the
      held bubble's gap still pins in the same frame.
- [ ] Brief 12's measurements and brief 10's no-replay checks still pass.
- [ ] `npm run check` exits 0 and `bash corpus/lint.sh` passes. End move `ready_for_deploy`.

## Owner steps

- From the vps-deploy checkout: `node cli.ts satchel deploy` (web only; it can ship with briefs 10 to 12).

## Owner decisions

- Asked 2026-12-02 (owner) for satchel: improve interactions, transitions and animations, keeping the layout.
- Controller's calls (2026-12-03): a `ResizeObserver` pin for growth (no pill), and `transition: none` as the global
  reduced-motion rule with the animation rule kept.

## Outcome

Done 2026-12-03, ready for deploy (`node cli.ts satchel deploy`, web only; it ships with briefs 10 to 12). Commits: `97a2b54` (the growth pin), `6d0f8c7` (the reduced-motion rule, with `messageRow`'s own class removed in the same commit). `npm run check` exits 0 with 685 tests; the four new `followGrowth` tests and the stylesheet's transition test failed first, then passed. `bash corpus/lint.sh` passes.

**The growth pin.** `followGrowth(before, after, { atBottom })` in [model.ts](../../../web/src/thread/model.ts) returns `"pin"` when the list grew while the reader was at the bottom and `"stay"` otherwise, the first measure included. It has no `"pill"`. A `ResizeObserver` on the message list in [ThreadScreen.tsx](../../../web/src/thread/ThreadScreen.tsx) calls it with the list's height and the `atBottom` ref as the last scroll event left it. Growth fires no scroll event, so the ref still holds the answer from before the growth; the 48 px test run inside the callback would count the growth itself and fail for anything taller than 48 px. The callback runs after layout and before paint, so the pin lands in the frame the bubble grows. The count rule still decides arrivals and the pill.

**The stylesheet.** The reduce block in [index.css](../../../web/src/styles/index.css) is `transition: none !important` for every element and pseudo-element, with `animation-duration: 0.01ms !important` kept. The stylesheet test reads that block and holds both lines.

**Measured**, with a Playwright script over Vite and a stubbed API and live socket, in desktop Chromium at 1280×800 and at 390×844 with touch, each with reduced motion off and on. The rows are the same in all four runs unless a size or setting is named. The gap was read twice a frame: in `requestAnimationFrame`, and in a task posted from it, which runs after the frame's ResizeObserver callbacks. The first read shows 8 px in the frame a bubble fails, before the observer pins; the second, the one in the table, shows 0 px.

| Check | Before | After |
|---|---|---|
| A send fails at the bottom (its bubble grows 8 px) | scroll ends 8 px short, and stays there | 0 px in every frame after the failure |
| A send fails while the reader is 200 px up | nothing moves, no pill | the same |
| A failed bubble at the tail, before the next arrival | already 8 px short | 0 px |
| Under reduced motion with `messageRow`'s class removed: an arrival lands above a held bubble, which takes the run gap | its top margin is 0 px in the arrival's frame and the next; the scroll ends 8 px short | its top margin is 8 px in the arrival's frame (class gone); the scroll is at 0 px every frame |
| Transitions started in the thread script, reduced motion on | 183 at 1280, 154 at 390 | 0 |
| Elements whose transition lasts longer than 0 s, reduced motion on (chat list, thread, Settings at 1280) | all of them: 101, 279, 163 | 0 |

Brief 12's measurements, in the same script and runs: a reply after someone else's message moves 0 px at the confirmation (40 and 400 ms), the corners don't change, an arrival above a sending or failed bubble pins at 0 px at the bottom and raises the pill higher up, and after a failed retry an arrival higher up raises the pill with the scroll unmoved.

Brief 10's check and resize scripts, run before and after in the same four runs: every moment's animation log is the same, and the resize log is identical. The other differences are sample times and, under reduced motion, transitions: Send's computed transition went from `all` over 0.01 ms to `none`, and its colour change and the composer's focus outline no longer start one. Brief 11's check, before and after: identical with reduced motion off once the order of the View Transition's animations and the clock times are masked; under reduced motion only the new-chat button's transition changed, from `all` over 0.01 ms to `none`.

Reduced motion, step 4's list, in a new script at 1280 and 390 with touch: the tab pill is on the new tab and gone from the old one in the first frame after the click; the badge reads 1, then 2 unread messages, with nothing animating; "New messages" shows on an arrival while scrolled up, a click lands at 0 px in the first frame and the pill is gone by the second; a click into a thread and `goBack` change the path and the heading in the first frame. The phone header's back calls `history.back()`, whose `popstate` lands a frame later, before and after alike. No transition starts anywhere in that script under reduced motion; before, 60 did at 1280 and 50 at 390.

**Deviations.** None from the steps. **Not checked: Android Chrome**, which no builder can drive; nothing new moves, so the owner's Android check for briefs 10 and 11 covers it. **Left as it was, not measured:** the observer watches the list, as the brief says, so the scroller getting shorter (a taller composer, the phone keyboard) doesn't pin.
