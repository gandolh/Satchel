# Brief 36: Satchel opens by itself when the network is back

**Depends on:** none. Build it before or after brief 26, never at the same time: both change
`web/src/auth/AuthGate.tsx`.

**Builder:** Sonnet: one shared hook and one line of text.

**Before you start:** run `brief-board guide`.

Filed 2026-12-22 by the second, deeper improvements sweep over the estate's repos. The code was read again before
filing. Line numbers are from that day.

## Context

You open Satchel in a lift. "Can't reach Satchel" shows. When the signal is back, the chats appear without a tap.

Today the screen stays until you press "Try again". `AuthGate.tsx` has two ways to end up there. `SignedInGate` tries
again when the browser is back online or the page is shown again (`:49-66`). But opening Satchel offline fails one
step earlier, in the session check, and that case has only the button (`:21-22`). In a run the screen was still there
15 seconds after the network was back.

The same file has a second silent case. If the server doesn't answer when you press "Sign out", the button turns back
to "Sign out" and nothing says that you are still signed in.

## Decisions

All settled. None is open.

- **Both cases use one hook**, which tries again on `online`, when the page is shown again, and every 10 seconds while
  the page is visible. The chat list polls at that pace too.
- **The screen doesn't flicker.** While it tries by itself, "Can't reach Satchel" and the button stay. Only a press on
  the button shows "Loading…", as today.
- **A failed sign-out shows one line under the button**: "Couldn't sign out. Check your connection and try again." It
  has `role="alert"` and goes away with the next try.
- **The order at sign-out stays as it is**: notifications first, then the session.

## Files you OWN

- `web/src/auth/AuthGate.tsx`, `web/src/auth/AuthGate.test.ts` and a new test file for the behaviour in a page

## Files you must NOT touch

- `web/vendor/`, `web/src/push/`, `web/src/settings/`

## What to do

1. Write the tests with a made-up session client: the check fails, `online` fires, and the children are drawn. The
   same with the page shown again, and with 10 seconds passing. A hidden page asks nothing.
2. Move the effect of `SignedInGate` into the hook and use it in both places.
3. Show the error that `useLogout()` already returns.
4. Test two calls that nothing checks today: a signed-in start calls `rebindPushSubscription`, and "Sign out" calls
   `forgetPushSubscription` before `logout`. Without either call all 245 web tests still pass.

## Acceptance

- Opened offline, then online: the chats appear with no tap.
- Sign out with a server that answers 502: the line shows and you are still signed in. The next press works and the
  line is gone.
- `npm run check` exits 0. Deploy step: web only, the owner's.

## Outcome (2026-12-22)

Built as written.

- **The hook** is `useTryAgain` in `AuthGate.tsx`, used by the gate's failed session check and by `SignedInGate`'s
  failed account check. The first calls the session client's `refresh`, which keeps the screen while it asks.
- **The line under Sign out** goes at the next press, before the push subscription is dropped. A failed sign-out also
  still asks once whether the session ended, and then goes to the sign-in page.
- **Tests** are in `AuthGate.page.test.tsx`, each seen to fail without what it checks. No browser run was made.

Ready for deploy: `node cli.ts satchel deploy` from vps-deploy.
