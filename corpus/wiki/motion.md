---
summary: What moves in the web app and for how long. Transform and opacity only, the duration and easing tokens, bubbles, ticks, pills and buttons, the View Transitions between screens and the list that reorders, which entrances play once, the two paths of reduced motion, and no animation library. Read before a brief that adds or changes an animation.
updated: 2026-12-25
---

# Motion

This was the "Motion" section of [design.md](design.md) until 2026-12-25, and "this page" below means that one.

Until 2026-12-02 this page said: "Motion is colour only, 120 ms, and none under
reduced motion." Brief 10 overrode the first half on 2026-12-02, after the owner
asked for more life in the interactions with the layout kept as it is. The
last part stays, and is wider now: nothing moves under reduced motion.

- Motion uses `transform` and `opacity` only. No element moves, grows or is
  added for it, so the pinned scroll and the composer's height never shift.
- The tokens are in `@theme`: `--duration-fast` 120 ms, `--duration-base`
  200 ms, `--ease-out` `cubic-bezier(0.16, 1, 0.3, 1)` and `--ease-in`
  `cubic-bezier(0.7, 0, 0.84, 0)`. Tailwind's own easings are cleared, so
  these are the app's. Keyframes are `--animate-*` tokens beside them.
- A sent bubble rises 12 px over 200 ms. A bubble that arrives while you are
  at the bottom rises 8 px over 180 ms; higher up, nothing moves and the "New
  messages" pill shows instead. A tick draws its stroke over 160 ms, the
  second one when the message is seen. The "Seen" line and the offline line
  fade in over 160 ms. The pill scales in from 0.96 over 160 ms and out over
  120 ms on `--ease-in`. The Send button, pressed, scales to 0.96 in 90 ms
  and back in 120 ms: `Button`'s `press` prop, which swaps the colour fade
  for the `press` utility (the same 120 ms colour fade plus the scale). Every
  `Button` presses since brief 11 (`press` defaults to on); the new-chat button
  does too. Colour changes keep their 120 ms fade.
- Screens move with a View Transition (`withTransition` in `web/src/motion.ts`,
  called by `navigate` and the `popstate` handler in `router.ts`; it sets
  `data-nav` on `<html>` while it runs). On a phone a screen slides in from the
  right over 280 ms on `--ease-nav` (`cubic-bezier(0.32, 0.72, 0, 1)`) while
  the list moves left 30% and dims, and back reverses over 240 ms; the tab bar
  stays still between Chats and Settings. On a wide screen only the pane
  crossfades over 140 ms. The tab pill scales in from 0.6 over 160 ms and the
  old one fades out over 120 ms. An unread badge pops from 0.8 over 160 ms when
  its count rises. When a message reorders the list, each moved row slides to
  its place over 200 ms (a FLIP on `transform`; none on the first load). The
  Switch thumb moves over 160 ms. Where `startViewTransition` is missing, every
  change is instant. Not animated: the theme switch, sign-in, the first paint,
  the empty pane.
- Nothing plays when a thread opens, for day pills, or for a failed bubble,
  which only changes colour. The thread model keeps each key's entrance (none
  for what the first load rendered) and the keys whose entrance has ended:
  the li's `animationend` marks it played and the class goes, so a bubble
  enters once even when the list moves it (a held or failed bubble moves below
  each newly confirmed one). A pending bubble and its stored message share one
  `li`, so a confirmation inside the rise doesn't restart it. The tick still
  draws in for a bubble sent from this device, which the model tells apart
  from the played set.
- Reduced motion has two paths. CSS motion sits under `motion-safe:`, and the
  stylesheet's `prefers-reduced-motion` rule sets `transition: none` on every
  element, so a layout change lands in the frame it happens, and cuts any
  animation left to 0.01 ms, so code waiting for `animationend` still hears
  it (since 2026-12-03; it used to give every element a 0.01 ms transition,
  which moved layout a frame late). Script
  asks `motionOk()` in `web/src/motion.ts`, which reads the media query on each
  call: the pill is removed at once, and "New messages" jumps with
  `behavior: "auto"`.
- No animation library. CSS keyframes and transitions only.
