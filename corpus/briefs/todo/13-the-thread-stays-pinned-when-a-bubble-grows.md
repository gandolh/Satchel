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
