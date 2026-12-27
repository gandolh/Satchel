# Brief 49: The error line of the notifications card goes away when Satchel answers again

**Drawing:** design/49-the-notifications-error-goes-when-satchel-answers-again/, approved 2026-12-27. Where a number
here and the drawing differ, the drawing wins.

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

- **The line goes when it said that Satchel couldn't be reached or wasn't answering, and a later look gets an answer.**
  A look that fails leaves it. A line about the browser, or a reason that Satchel itself gave (a save answered with an
  error), stays until the next press: nothing has shown that it isn't true. The drawing found this: as first written,
  the rule removed those lines too. A test holds the browser's case.
- **The grey note "Satchel needs your permission..." is another state** and stays as it is.
- **The card looks also when the browser says it is online again,** but only while the page is in sight, so a hidden
  page doesn't look twice. Today it looks only when the page comes back into sight.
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

- The built page or picture is captured beside the pictures in
  `design/49-the-notifications-error-goes-when-satchel-answers-again/`, and the outcome names every difference.
- Walked in a real browser with a development server: offline, a press, the line, online again with the card open, and
  the line goes. The captures match the approved drawing.
- One look for each time the page comes back or gets its network, counted in the server's log. No timer was added.
- Every test that is in `web/src/settings/Notifications.page.test.tsx` today passes unchanged.
- `npm run check` exits 0.

## Outcome (2026-12-27)

Built in the commit ending in "(brief 49)". In `web/src/settings/Notifications.tsx` the line now carries whether it was
about Satchel not answering: a request that never got through, or a proxy's page in place of Satchel's answer. The first
look with an answer takes such a line away. A look that fails, or one from before the press, leaves it. The card also
looks on the browser's `online` event, while the page is in sight. There is no timer.

Twelve new cases on the page test. Nine failed before the change: the line going after each of the two sentences, on
`online`, once a hidden page is in sight, and where push is off on the server; and the browser's two lines and Satchel's
own three, which stay through a look when the page comes back and one on `online` (that second look was missing). The late look, the note about the
permission and a card that is gone hold what was true before. Each rule of briefs 48 and 49 was broken once, eighteen
breaks in all, the rule of `sketch.patch` among them, and at least one case failed each time. The tests from before are
unchanged.

Walked once for 48 and 49, at 390 px in light and dark: the built page on a throwaway copy with a local server and an
invented person, the permission and the subscription faked.

- Offline, a press says "Satchel can't be reached. Check your connection." on one line that isn't cut, and the switch
  stays off (brief 48). Turning off without a network works, with no error (brief 48).
- Twelve seconds offline with the card open: no request. Online again: the line goes, with one look in the server's log
  and no reload.
- Online while the page is out of sight: no look, and the line stays. Back in sight: one look, and the line goes.
- The server stopped: a press says "Satchel isn't answering right now." A look that fails leaves it. With the server
  back, one look, and the line goes.
- A browser that can't subscribe: its line stays through two looks and goes at the next press.

Beside the drawing:

- The card, its words and its places are the same in all four approved pictures. The card below moves up by the line.
- Letters are up to 4 px (of 780) narrower or wider in the browser of the walk, so the text of the password card above
  wraps a word earlier.
- The line about the browser stays, which `sketch.patch` doesn't do and the corrected decision asks for. No picture
  shows it.
- The drawing has no dark picture with a line. Those captures are the same card in the other theme.

Two lines a reader could expect to go, and that stay, since Satchel itself sent them: "Satchel can't reach sign-in right
now.", and the one about an answer this app doesn't understand.

The page being out of sight was faked too. Not tried: a real phone, a real push service.

The full `npm run check` passed (1048 tests).

Ready for deploy: `node cli.ts satchel deploy` from vps-deploy (web only).
