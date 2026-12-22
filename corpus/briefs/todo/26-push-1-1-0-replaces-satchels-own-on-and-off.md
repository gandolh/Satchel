# Brief 26: push 1.1.0 replaces Satchel's own on and off

**Depends on:** my-personal-skills' task 82 (push 1.1.0). Briefs 27 and 36 change `AuthGate.tsx` too: build one after
the other.

**Builder:** Sonnet: a swap onto library functions.

**Before you start:** run `brief-board guide`.

Filed 2026-12-22 by an improvements sweep over the estate's repos. The code was read again before filing. Line numbers
are from that day.

## Context

Satchel's notification code was the model for push 1.1.0. Satchel now uses the library's version and drops its own.

`web/src/settings/Notifications.tsx:117-255` holds the flow that Almanac and Orangery copied, and
`web/src/push/account.ts` holds the sign-out and the rebinding after a sign-in.

## Decisions

All settled. None is open.

- **Vendor push 1.1.0** with the libraries repo's script, web and server copies both.
- **`forgetPushSubscription` and `withDeadline` go.** `AuthGate.tsx` calls the library's `forgetPush`.
- **`rebindPushSubscription` stays here.** No other app needs it.
- **Nothing changes on screen.**

## Files you OWN

- `server/vendor/push/`, `web/vendor/push/`, `web/src/push/`, `web/src/settings/Notifications.tsx`,
  `web/src/auth/AuthGate.tsx` and their tests

## Files you must NOT touch

- The server's push routes and store

## What to do

1. Vendor the library and read its changelog entry.
2. Swap the calls, delete what the library now holds.

## Acceptance

- The tests in `web/src/push/` that describe behaviour still pass, moved onto the library's names.
- `npm run check` exits 0. Deploy step: web only, the owner's.
