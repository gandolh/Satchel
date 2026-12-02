# Brief 10: Messages and composer motion

After this, sending, receiving and reading a message each has a short, quiet motion, the layout is exactly as it is, and nothing moves for a person who asked for reduced motion.

**Depends on:** my-personal-skills task 53 (its Satchel and Postern section).

**Builder:** Opus. It touches the stick-to-bottom scroller and the pending-to-stored swap, where a wrong key replays an animation.

**Before you start:** run `brief-board guide`.

## Context

On 2026-12-02 the owner wrote: "Satchel looks good but kind of plain. Maybe you can inspire from some work of juxtopposed or existing chat apps. I like the functionality and simple tho. Keep the main layout as it is. Improve on interactions transitions and animations."

Today's motion, from the code: colour fades of 120 ms on buttons, rows, tabs and switches (`motion-safe:transition-colors motion-safe:duration-120`), one global `prefers-reduced-motion` rule in [index.css](../../../web/src/styles/index.css) that shortens CSS transitions and animations, and a smooth scroll in the "New messages" pill's handler ([ThreadScreen.tsx](../../../web/src/thread/ThreadScreen.tsx), `jumpToBottom`). There is no animation library, and Tailwind's default easings are cleared (`--ease-*: initial`). Everything else appears and disappears instantly: a sent bubble, an incoming bubble, the tick changing from sent to seen, the offline banner, the pill.

This is the brief for the thread. [Brief 11](11-navigation-and-list-motion.md) is the list, the screen changes and the controls.

Premises checked against the code: the app has no typing indicator, no reactions, no dialogs, no menus and no toasts, so none of those moments is in this brief and none is added. This brief adds no feature.

## Decisions

All settled. None of them is open.

- **The layout does not change.** No element moves, grows or is added. Motion uses `transform` and `opacity` only, so the stick-to-bottom scroll position and the composer height are never disturbed.
- **This brief overrides** [design.md](../../wiki/design.md)'s line "Motion is colour only, 120 ms, and none under reduced motion". The first half goes. The last part stays and is widened: nothing moves under reduced motion. Step 1 records it.
- **Source of the patterns.** Step 1 reads the Satchel and Postern section of `corpus/wiki/juxtopposed-2026-12.md` in my-personal-skills (task 53). Where it gives a value for a moment below, that value wins inside the range given here. A moment the page does not cover keeps the app named here. Task 53 adds no new moment to this brief and can swap the borrowed app or tune a value, nothing else. The Figma connector is not used.
- **Tokens.** `web/src/styles/index.css` gains `--duration-fast: 120ms`, `--duration-base: 200ms`, `--ease-out: cubic-bezier(0.16, 1, 0.3, 1)` and `--ease-in: cubic-bezier(0.7, 0, 0.84, 0)` (Tailwind's easing scale is cleared, so these are the app's own), and the keyframes below. `stylesheet.test.ts` gets the new token names in its list.
- **Reduced motion has two paths.** The global CSS rule covers CSS. Anything run from script (the Web Animations API, a View Transition, `scrollTo({ behavior })`) asks `web/src/motion.ts`'s `motionOk()`, which reads `matchMedia("(prefers-reduced-motion: reduce)")` each time, and does the change instantly when it is false. `jumpToBottom` uses `behavior: "auto"` when motion is not OK.
- **No library.** CSS keyframes and the Web Animations API only.
- **The moments**, each with the app it is borrowed from:
  1. **A message you send.** The pending bubble rises from the composer: `translateY(12px)` to 0 and opacity 0 to 1, 200 ms, `--ease-out` (iMessage, WhatsApp). It plays once, when the pending bubble mounts.
  2. **Sent to confirmed.** The "Sending…" meta is replaced by the time and the single tick. The tick draws its stroke in over 160 ms (`stroke-dashoffset`, `--ease-out`; WhatsApp). The bubble itself must not replay its entrance. See the key rule below.
  3. **Seen.** The second tick draws in over 160 ms, `--ease-out` (WhatsApp, Telegram). The "Seen" line under a message fades in over 160 ms.
  4. **A message you receive while at the bottom.** The bubble rises 8 px and fades in over 180 ms, `--ease-out` (Telegram). A message that arrives while you are reading higher up moves nothing, and the "New messages" pill appears instead.
  5. **The "New messages" pill.** Enters with opacity 0 to 1 and scale 0.96 to 1 over 160 ms `--ease-out`, exits over 120 ms `--ease-in` (Slack's "new messages" bar, Telegram's down-arrow). The pill is unmounted when `newBelow` is false today, so the exit needs it kept mounted for the 120 ms, then removed.
  6. **The offline line.** The banner fades in over 160 ms. It does not slide or change the layout's height.
  7. **The Send button.** Pressed state: `scale(0.96)` for 90 ms `--ease-out`, released back over 120 ms (WhatsApp, Telegram). Its enabled and disabled change keeps the 120 ms colour fade.
  8. **Not animated, on purpose:** the first load of a thread, scrolling back through history, a list of messages replaced by a refresh, day pills, and a failed bubble's red state (it changes colour, as today).
- **The key rule.** Pending and stored bubbles share `item.key` (`clientId`) in [model.ts](../../../web/src/thread/model.ts) but render as different components (`PendingBubble`, then the stored message `li`), so React remounts at confirmation. Play the entrance only for a bubble that is new since the thread loaded: keep a set of the keys the first load rendered plus the keys that have already played, and play the entrance for the others once. When a pending bubble is replaced by its stored message, the stored one is marked already played, so it does not enter again. A thread opened from the list shows all its messages with no entrance. A test covers the set.
- **Where the entrance lives.** A CSS class with a keyframe (`animate-bubble-in`), applied once through the played-key set, not a script on each render. The WebAnimation API is used only for the tick draw if CSS cannot do it from a state change.
- **Folded unslop rows:** none. The unslop todo's rows are wording and none of these components is a row's subject.

## Files you OWN

- `web/src/styles/index.css`, `web/src/styles/stylesheet.test.ts`
- `web/src/motion.ts` and `web/src/motion.test.ts` (new)
- `web/src/thread/ThreadScreen.tsx`, `Composer.tsx`, `model.ts` and its test
- `web/src/layout/Tick.tsx`
- `web/src/components/ui/Button.tsx` (the pressed state only)
- the corpus: `wiki/design.md`, `wiki/status.md`, `log.md`

## Files you must NOT touch

- `web/src/chats/`, `web/src/layout/AppShell.tsx`, `TabBar.tsx`, `Rail.tsx` and the router (brief 11's)
- `server/`, `shared/`, `cli/`

## Steps

1. Read the Satchel and Postern section of `corpus/wiki/juxtopposed-2026-12.md` (my-personal-skills, task 53), then `design.md`, `ThreadScreen.tsx`, `model.ts`, `Tick.tsx` and `Composer.tsx`. Record the override of the "colour only" motion line in `design.md` with today's date and the old line kept.
2. Add the tokens, the keyframes and `motion.ts`.
3. Build the moments in the order above. After each, check by hand that the scroller does not jump: send while at the bottom, receive while at the bottom, receive while scrolled up.
4. Add the played-key set and its test: a thread's first load plays nothing, a new live message plays once, a confirmed pending bubble does not replay.
5. Tests: `motionOk()` follows the media query; `jumpToBottom` picks `auto` when reduced; the pill is unmounted after its exit. Light tests only.
6. Hand check, on a desktop browser and on Android Chrome (the owner's phone), each of the eight moments above and the reduced-motion setting on and off, and list each as checked in the outcome. Optional: a short screen recording or a frame strip of the send and the arrival.
7. `npm run check:fast` while working and `npm run check` once at the end. Update `wiki/status.md` and add a `log.md` entry.

## Acceptance

- [ ] The moments in Decisions 1 to 7 each play as written, with the durations and easings named, and 8 do not.
- [ ] The layout is unchanged: no element moved, added or resized. The pinned-to-bottom scroll does not jump when a bubble enters.
- [ ] Opening a thread plays no entrance. A confirmed pending bubble does not replay.
- [ ] With reduced motion on, nothing moves and the pill and banner appear at once. Script-driven motion respects it too.
- [ ] No animation library was added. `design.md` records the override.
- [ ] A list of the moments checked by hand on Android Chrome and on a desktop browser is in the outcome.
- [ ] `npm run check` exits 0 and `bash corpus/lint.sh` passes.

## Owner steps

After the build, from the vps-deploy checkout: `node cli.ts satchel deploy` (web only). Then send and receive a few messages on an Android phone and say whether it feels right, too much or too little.

## Owner decisions

Asked 2026-12-02 (owner): "Satchel looks good but kind of plain. Maybe you can inspire from some work of juxtopposed or existing chat apps. I like the functionality and simple tho. Keep the main layout as it is. Improve on interactions transitions and animations." The owner delegated the sources and the moments. The controller's calls: which moments (and that typing, reactions, menus and dialogs are skipped because the app has none), each duration and easing, the borrowed apps, and the played-key rule.
