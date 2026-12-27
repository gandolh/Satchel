# Brief 48: A phone with no network says so at the notifications switch

**Depends on:** none.

**Builder:** Sonnet: one case in one function and its tests.

**Before you start:** run `brief-board guide`.

Filed 2026-12-27 from this repo's open todos, which the owner had read and asked to be built: stored data stays as it
is, and nothing a person sees changes without an approved drawing. The code was read again before filing. Line numbers
are from that day.

## Context

A phone that has no network and presses the notifications switch reads "Couldn't turn notifications on. Try again."
Trying again doesn't help there. Satchel already has a sentence for this case, and the card should use it.

Read in the code by the builder of brief 47, not run. `errorMessage` (`web/src/settings/Notifications.tsx:36-40`)
knows an answer from the server and an answer from a proxy ("Satchel isn't answering right now."), and gives
everything else the general sentence. A request that never got out throws a `NetworkError` (`web/src/errors.ts`),
whose own text is "Satchel can't be reached. Check your connection." (line 31).

## Decisions

All settled. None is open.

- **The card shows the error's own sentence for a `NetworkError`,** as the new chat page does
  (`web/src/people/NewChat.tsx:17`). It is an existing sentence for this very case, so no drawing is needed.
- **Not the chat list's wording** ("You're offline, or Satchel can't be reached."). That one describes a page, and
  this one says what to do.
- **It is about turning on.** Turning off works without a network: this device is off at once, and the card shows no
  error, as the test "turns off here and on the server, and off here when the server fails" holds.
- **A failure inside the browser itself keeps the general sentence,** because the network has nothing to do with it.
- **How long the line stays is another draft,** 49.
- **Stored data isn't touched.** What the device and the server hold after a failed press is as today.

## Files you OWN

- `web/src/settings/Notifications.tsx` (`errorMessage`), `web/src/settings/Notifications.page.test.tsx`
- `corpus/log.md`

## Files you must NOT touch

- `web/src/errors.ts`, `web/src/api.ts`, `web/vendor/`

## What to do

1. A test that fails today: turning on with a request that fails as it does without a network.
2. The case in `errorMessage`.

## Acceptance

- In a real browser set to offline, with a development server and an invented account, at 390 px in light and dark:
  the card shows the sentence, it isn't cut, and the switch stays off. A capture of each was looked at. Turning off
  there still works with no error.
- Every test that is in `web/src/settings/Notifications.page.test.tsx` today passes unchanged.
- `npm run check` exits 0.

## Outcome (2026-12-27)

Built in the commit ending in "(brief 48)". `errorMessage` in `web/src/settings/Notifications.tsx` gives a
`NetworkError` its own sentence, "Satchel can't be reached. Check your connection."

Two new cases on the page test. The one that turns the switch on with no network failed before the change, with
"Couldn't turn notifications on. Try again." The other holds that a failure inside the browser keeps its two sentences;
it passed before too, since nothing changes there.

The browser walk and the full `npm run check` ran once for this brief and [brief
49](../todo/49-the-notifications-error-goes-when-satchel-answers-again.md) together, after both were built. The outcome
of 49 has what they showed.

Ready for deploy: `node cli.ts satchel deploy` from vps-deploy (web only).
