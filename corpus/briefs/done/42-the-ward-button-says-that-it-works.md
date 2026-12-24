# Brief 42: The Ward button says that it works, and the switch says what is true

**Depends on:** none.

**Builder:** Sonnet: one button state that other apps have, and one signal between two parts of a page.

**Before you start:** run `brief-board guide`.

Filed 2026-12-23 from a review of the sign-in page and Settings. Line numbers are from that day.

## Context

You tap "Sign in with Ward" on a slow phone. The button says "Opening Ward…" and can't be tapped a second time. Today it
looks the same until the page changes (`web/src/auth/LoginPage.tsx:101-103`). almanac, orangery and shelfmark have this
state.

You press "Sign out" on Settings while the server doesn't answer. The sign-out fails, and the switch "Notifications" on
the same page shows whether this device still gets them. A sign-out turns them off first and on again when it failed
(`web/src/auth/AuthGate.tsx:145-154`). When that doesn't work, a line under the button says so, but the switch goes on
showing "on" until you leave the page and come back: it looks at the state only when it is drawn and when the page
becomes visible (`web/src/settings/Notifications.tsx:149-172`). And when you turn the switch on, the line under "Sign out"
stays.

## Decisions

All settled. None is open.

- **The button's words and shape are the other apps':** "Opening Ward…" while `useWardSignIn` says `pending`, and disabled.
  "Sign in" stays usable, since a password sign-in that wins is fine. The form around both shows as busy for both.
- **The two parts talk through `web/src/push/account.ts`,** which both import for `push`: one function to say that
  something happened and one to listen. Two things are said: "touched", by the sign-out, and "on", by the switch.
  Passing it down as props would need a state on the Settings page for something only these two know.
- **After a failed sign-out on a device that had notifications, the switch looks again.** An answer to an older look
  doesn't count, by the counter that is there for the switch's own use (`Notifications.tsx:147`).
- **The line "Notifications are off on this device now." goes when the switch reads on,** whether you turned it on or a
  look found it on.
- **The words of the line and of the switch stay.**

## Files you OWN

- `web/src/auth/LoginPage.tsx`, `web/src/auth/LoginPage.test.tsx`, `web/src/auth/AuthGate.tsx` (`SignOutButton`),
  `web/src/auth/SignOutButton.test.tsx`, `web/src/push/account.ts`, `web/src/settings/Notifications.tsx`,
  `web/src/settings/Notifications.page.test.tsx`
- `corpus/`

## Files you must NOT touch

- `web/vendor/`, `web/src/auth/messages.ts`, `web/src/settings/Settings.tsx`, `server/`

## What to do

1. `LoginView` gets `wardPending`, as in almanac's `web/src/auth/LoginPage.tsx`, and `LoginPage` passes `ward.pending`.
2. Add the pair of functions to `push/account.ts`. `SignOutButton` says "touched" after the notifications were brought back
   or lost, and clears its line on "on". `Notifications` looks again on "touched" and says "on" each time it shows on.
3. Test both parts drawn on one page, with a server that doesn't answer the sign-out.

## Acceptance

- Test: while the way to Ward is being asked for, the button is disabled and reads "Opening Ward…"; after an error it
  reads "Sign in with Ward" again, with the message below it.
- Tests, with both parts on one page: a sign-out that fails and can't bring the notifications back leaves the switch off
  and the line there, without a reload; turning the switch on takes the line away. One that brings them back leaves the
  switch on and no line.
- The tests that are in `SignOutButton.test.tsx` and `Notifications.page.test.tsx` now pass unchanged.
- In a browser at 390 px with the server held back by the test: a picture of the sign-in page with "Opening Ward…", in
  light and dark.
- `npm run check` exits 0, and `npm run test:e2e -w @satchel/web` passes. Deploy step: `satchel deploy`, the owner's.

## Outcome (2026-12-24)

Built in the commit ending in "(brief 42)". The two parts talk through `sayPush` and `onPush` in
`web/src/push/account.ts`. Tests with both parts on one page are in `Notifications.page.test.tsx`, the button's test in
`LoginPage.test.tsx`; the older tests pass unchanged. Each new rule was broken once and a test failed. Seen at 390 px in
light and dark: "Opening Ward…" on a disabled button.

Two things beyond the decisions:

- A look at the switch asks the server for the key first, so with a server that doesn't answer it failed and the switch
  went on showing "on". A look that fails now asks the browser too, and reads off where the device has no subscription.
- "Sign out" was live again while the notifications were being turned off and back on, because it was disabled only for
  the request itself. A second press then could leave the device without notifications and without the line. The button
  stays disabled until the whole sign-out is over.

Ready for deploy: `node cli.ts satchel deploy` from vps-deploy.
