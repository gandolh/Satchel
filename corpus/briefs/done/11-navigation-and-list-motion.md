# Brief 11: Navigation and list motion

After this, moving between the chat list, a thread, the settings and the new-chat screen has a short transition, the list reacts when a message comes in, and the controls feel pressed, with the layout exactly as it is.

**Depends on:** my-personal-skills task 53 (its Satchel and Postern section), and [brief 10](10-messages-and-composer-motion.md) (it adds the tokens and `motion.ts` this brief reuses).

**Builder:** Sonnet. Each moment is small once the helper exists. The first View Transition is the one tricky part.

**Before you start:** run `brief-board guide`.

## Context

On 2026-12-02 the owner wrote: "Satchel looks good but kind of plain. Maybe you can inspire from some work of juxtopposed or existing chat apps. I like the functionality and simple tho. Keep the main layout as it is. Improve on interactions transitions and animations."

The app has its own small router ([router.ts](../../../web/src/router.ts): `navigate()` and a `popstate` listener). [AppShell.tsx](../../../web/src/layout/AppShell.tsx) swaps the pane by route: on a phone the list and the thread replace each other, on a wide screen (900 px and up) the thread pane swaps beside the list. Today every swap is instant. The chat rows ([ChatRow.tsx](../../../web/src/chats/ChatRow.tsx)) show an unread badge that appears and disappears instantly, the list is ordered by last message with no motion when a chat jumps to the top, and the controls change colour only. The tab bar and rail mark the active place with a coloured pill. This is the brief for those; brief 10 is the thread.

Checked against the code: the app has no dialogs, menus, popovers, toasts, typing indicator or reactions, so none is in this brief and none is added.

## Decisions

All settled. None of them is open.

- **The layout does not change.** Motion uses `transform` and `opacity`. The brief overrides design.md's "Motion is colour only, 120 ms" line the same way brief 10 does; step 1 records it there if brief 10 has not.
- **Sources.** Read the Satchel and Postern section of `corpus/wiki/juxtopposed-2026-12.md` in my-personal-skills (task 53). A value there wins inside the range given below. A moment it does not cover keeps the app named. The Figma connector is not used.
- **Tokens and the helper.** Brief 10's `--duration-*`, `--ease-*` and `motionOk()` are reused. This brief adds `--ease-nav: cubic-bezier(0.32, 0.72, 0, 1)` for the screen slide.
- **No library.** CSS, the Web Animations API and the View Transitions API (`document.startViewTransition`), with a no-op fallback: when the API is missing or `motionOk()` is false, the route changes with no transition and nothing else differs.
- **The moments**, each with the app it is borrowed from:
  1. **Phone: list to thread.** The thread slides in from the right over 280 ms `--ease-nav` while the list moves left about 30% and dims slightly, and back reverses over 240 ms (iMessage, Telegram). Done with a View Transition around the route change, with `::view-transition-old(root)` and `::view-transition-new(root)` rules in the stylesheet. Opening `/new`, `/settings` and `/share` from the list on a phone uses the same slide.
  2. **Wide: switching conversation.** The thread pane crossfades over 140 ms `--ease-out`, no slide (Slack, Telegram desktop). The selected row's accent bar and background keep the 120 ms colour fade.
  3. **Tab and rail change** (chats and settings). The new active pill scales from 0.6 to 1 and fades in over 160 ms `--ease-out`, as the previous one's colour fades out (iOS tab bar, Telegram). The screen itself crossfades over 140 ms.
  4. **The unread badge.** When the count goes up it pops: `scale(0.8)` to 1 over 160 ms `--ease-out` (Slack, Telegram). When it goes to zero it is removed at once.
  5. **A chat jumps to the top.** When a new message reorders the list, each moved row slides to its new place over 200 ms `--ease-out` (a FLIP with the Web Animations API on the rows' `transform`; Telegram). Rows that did not move do not animate, and the first load and a pull refresh do not animate.
  6. **Pressed states.** The new-chat button and the Send-like buttons scale to 0.96 over 90 ms and back over 120 ms (iOS, WhatsApp). The Switch thumb moves over 160 ms `--ease-out` instead of 120 ms.
  7. **Not animated, on purpose:** the theme switch (a whole-screen colour change would flash), the first paint, sign-in screens, the empty pane's mark, and the list's scrolling.
- **Back on Android.** The `popstate` handler is wrapped in the same View Transition so the back gesture reverses the slide. If wrapping it misbehaves with Android Chrome's back gesture (a double slide or a blank frame), back stays instant, forward stays animated, and the outcome says so. That is a recorded fallback, not an open question.
- **Folded unslop rows:** none. The unslop todo's rows are wording, and none of these components is a row's subject.

## Files you OWN

- `web/src/router.ts` (the transition wrapper around `navigate` and the `popstate` update) and its tests
- `web/src/layout/AppShell.tsx`, `TabBar.tsx`, `Rail.tsx`
- `web/src/chats/ChatList.tsx`, `ChatRow.tsx`
- `web/src/components/ui/Button.tsx`, `Switch.tsx` (the pressed and thumb timing only)
- `web/src/styles/index.css`, `stylesheet.test.ts` (the nav token and the view-transition rules)
- `web/src/motion.ts` (extend; brief 10 owns its first version)
- the corpus: `wiki/design.md` (only if brief 10 has not recorded the override), `wiki/status.md`, `log.md`

## Files you must NOT touch

- `web/src/thread/`, `web/src/layout/Tick.tsx` (brief 10's)
- `server/`, `shared/`, `cli/`

## Steps

1. Read the Satchel and Postern section of `corpus/wiki/juxtopposed-2026-12.md`, then `router.ts`, `AppShell.tsx`, `ChatList.tsx`, `ChatRow.tsx` and brief 10's `motion.ts`.
2. Wrap `navigate` and the `popstate` update in a transition helper in `motion.ts` (`withTransition(update)`): it calls `document.startViewTransition` when available and `motionOk()` is true, and `update()` directly otherwise. The route state must change synchronously inside the callback (use `flushSync` if the store's notification is not).
3. Build the moments in order, checking each by hand. For the list reorder, read the rows' keys from the conversations store and animate only keys whose index changed between two renders after the first load.
4. Tests: `withTransition` calls the update directly when the API is missing and when `motionOk()` is false; the badge pop class is added when the count rises and not when it falls; the reorder animates only moved rows. Light tests only.
5. Hand check on a desktop browser and on Android Chrome: every moment above, forward and back, with reduced motion on and off. List each as checked in the outcome. Optional: a short recording of the slide.
6. `npm run check:fast` while working and `npm run check` once at the end. Update `wiki/status.md` and add a `log.md` entry.

## Acceptance

- [ ] On a phone, opening a thread, `/new`, `/settings` and `/share` slides in and back slides out, in Chrome on Android, or the outcome records the back fallback.
- [ ] On a wide screen the thread pane crossfades on a conversation change and nothing slides.
- [ ] The unread badge pops when it rises and a moved chat row slides to its place, and neither plays on the first load.
- [ ] Where `startViewTransition` is missing, or reduced motion is on, every change is instant and works.
- [ ] No element moved, added or resized in either layout, and no animation library was added.
- [ ] A list of the moments checked by hand on Android Chrome and on a desktop browser is in the outcome.
- [ ] `npm run check` exits 0 and `bash corpus/lint.sh` passes.

## Owner steps

After the build, from the vps-deploy checkout: `node cli.ts satchel deploy` (web only). Then open a few chats and the settings on an Android phone and say whether it feels right, too much or too little.

## Owner decisions

Asked 2026-12-02 (owner): "Satchel looks good but kind of plain. Maybe you can inspire from some work of juxtopposed or existing chat apps. I like the functionality and simple tho. Keep the main layout as it is. Improve on interactions transitions and animations." The owner delegated the sources and the moments. The controller's calls: which moments (menus, dialogs, typing and reactions skipped because the app has none), the durations and easings, the borrowed apps, and the back-gesture fallback.

## Outcome

Done 2026-12-03, ready for deploy (`node cli.ts satchel deploy`, web only). Commits: `fd0a605` (the view transition, tokens and rules), `b3c420b` (tab pill, badge, list slide, pressed buttons). `npm run check` exits 0; `bash corpus/lint.sh` passes.

**What shipped.** `withTransition(update, kind, tabs)` in `web/src/motion.ts` runs the update inside `document.startViewTransition` with `flushSync`, sets `data-nav` on `<html>` while it runs, and calls the update directly when the API is missing, `motionOk()` is false or the kind is `none`. `router.ts` sends `navigate` and the `popstate` handler through it, with one shared popstate listener and its own shown path, so a render between the URL change and the callback cannot show the new screen early. The kind is decided by route rank: into a screen is forward, back to the list is back, and a wide screen is a `pane` crossfade. Moments 1 to 6 as written; `Button`'s `press` now defaults on, so every Button presses, not only Send.

**Two calls the brief left open.** (1) Moment 1 and the Acceptance say `/settings` slides on a phone; moment 3 says a tab change crossfades. Settings is only reachable from the tab bar, so both cannot hold. Built: the slide on a phone, with the tab bar held still (`view-transition-name: tabbar`) and the pill animating; the 140 ms crossfade is the wide rail. To change it, `navKind` in `motion.ts` is one function. (2) The pane crossfade on a wide screen uses a named `main` (`data-nav-pane`) and hides the root's old image, so the list and rail do not fade.

**Checked by hand**, with a Playwright script over Vite and a stubbed API and live socket, in desktop Chromium at 1280×800 and at 390×844 with touch emulation, with reduced motion off and on. Durations and easings were read from the running View Transition's pseudo-elements (`getComputedStyle(root, "::view-transition-new(root)")` and `getAnimations()`), the badge and tab pill from `animationstart`, the reorder from the `animate` calls.

| Moment | 1280 | 1280 reduced | 390 touch | 390 touch reduced |
|---|---|---|---|---|
| 1 Phone slide: thread, `/new`, `/settings` (tab), `/share`, forward 280 ms and back 240 ms `--ease-nav`, `popstate` by `page.goBack()` and by the header back | n/a (wide) | n/a | checked | checked, instant |
| 2 Wide pane crossfade 140 ms `--ease-out`, nothing slides, root not animated | checked | checked, instant | n/a | n/a |
| 3 Tab and rail pill: scales in from 0.6 over 160 ms, old one out over 120 ms on `--ease-in`; tab bar held still | checked (rail) | checked, instant | checked (tab bar) | checked, instant |
| 4 Badge pops over 160 ms when the count rises (0 to 1, 1 to 2), no pop on the first load | checked | checked, nothing plays | checked | checked, nothing plays |
| 5 Reorder: only the moved rows animate (200 ms `--ease-out`), none on the first load, none for rows that did not move | checked | checked, nothing plays | checked | checked, nothing plays |
| 6 Press: 0.96 over 90 ms, back over 120 ms, on the new-chat button (header and phone button); Switch thumb 160 ms `--ease-out` read from the compiled classes | checked (mouse hold) | checked, no scale | checked (computed styles; `:active` does not match under touch emulation) | checked, no scale |
| 7 Not animated: theme switch, first paint, sign-in, empty pane's mark, list scroll | nothing added | | | |

The list has no virtualisation, and the slide measures each row's top relative to the list, so scroll position does not enter it. A layout comparison before and after at both sizes found every rect equal except one added absolutely positioned pill inside each rail item. Where `startViewTransition` is missing the update runs directly (a unit test).

**Not checked: Android Chrome**, including the back gesture, which no builder can drive. If the gesture double-slides or shows a blank frame, the recorded fallback is to make `onPopState` call `show` directly. Safari's own swipe-back may also play beside the slide on an iPhone; unchecked.

**Deviations.** The two calls above. `NavPill.tsx` is new (the tab and rail pill, with the exit through `usePresence`). `Button`'s default changed.
