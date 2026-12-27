# Brief 49: The error line of the notifications card goes away when Satchel answers again

**Blocked by:** the owner's yes to its drawing on the design board

**Depends on:** 48, which changes the same file.

**Builder:** Sonnet: one state in one card, with the timing of two looks.

**Before you start:** run `brief-board guide`.

Filed 2026-12-27 from this repo's open todos, which the owner had read and asked to be built: stored data stays as it
is, and nothing a person sees changes without an approved drawing. The code was read again before filing. Line numbers
are from that day.

## Context

When the notifications switch fails, a red line under it says why. The line stays after Satchel is back, until the
switch is used again, so the card says something that is no longer true. After this brief it goes by itself.

Read in the code by the builder of brief 47, not run. In `web/src/settings/Notifications.tsx` only `begin`
(`:205-210`), which runs at a press, clears the error. The card looks again when the page comes back into sight
(`:155-186`), and that look leaves the line.

## To draw first

The Notifications card at 390 px, in light and in dark, three times: with today's error line, after a look that
Satchel answered (the line is gone, the switch and the text under it as the look found them), and the same moment
after the phone got its network back with the card open the whole time.

What a person notices: the line goes without a press, and the card below it moves up by that line.

## Decisions

All settled. None is open.

- **The line goes when a later look gets the server's answer.** A look that fails leaves it.
- **The card looks also when the browser says it is online again.** Today it looks only when the page comes back into
  sight.
- **A look that began before the press doesn't count,** as with the switch itself today.
- **The line about a sign-out that failed follows the rule it has:** it goes when a look finds the notifications on.
- **No clock clears the line.** It is true until something shows that it isn't.
- **Stored data isn't touched.** A look reads, and saves the device again as it does today.

## Files you OWN

- `web/src/settings/Notifications.tsx`, `web/src/settings/Notifications.page.test.tsx`
- `corpus/log.md`

## Files you must NOT touch

- `web/src/settings/SignInMethods.tsx`, `web/src/errors.ts`, `web/vendor/`

## What to do

1. The tests: a failed press, then a look with an answer, and the line is gone. A failed press, then a look that
   fails, and the line stays. A look from before the press that answers late, and the line stays.
2. The change, then the look on `online`.

## Acceptance

- Walked in a real browser with a development server: offline, a press, the line, online again with the card open, and
  the line goes. The captures match the approved drawing.
- One look for each time the page comes back or gets its network, counted in the server's log. No timer was added.
- Every test that is in `web/src/settings/Notifications.page.test.tsx` today passes unchanged.
- `npm run check` exits 0.
