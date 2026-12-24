# Brief 47: With no server, the Notifications card shows what the device knows

**Drawing:** design/47-with-no-server-the-notifications-card-shows-what-the-device-knows/, approved 2026-12-25. Where
a number here and the drawing differ, the drawing wins.

**Depends on:** none.

**Builder:** Sonnet: one failure path in one component, with its tests.

**Before you start:** run `brief-board guide`.

Filed 2026-12-24 from this repo's open todos, which the owner had read and asked to be built: stored data stays as it
is, and nothing a person sees changes without an approved drawing. The code was read again before filing. Line numbers
are from that day.

## Context

Settings shows whether this device gets notifications. The look asks the server for its key before it reads the
device, so with a server that doesn't answer, a first look ends in "Couldn't check notifications. Try again." even
where the browser alone knows the answer: notifications are blocked, or the device has no subscription. This brief
lets the card show that. It changes what a person sees, so it waits for its drawing.

`readPushState` in `web/vendor/push/push.js:113-129` calls `app.key()` at line 117, before it reads
`Notification.permission` and the subscription. `web/src/settings/Notifications.tsx:157-165` is the path of a failed
look. A card that already shows the switch keeps it, and reads off when `hasPush()` says the device has no
subscription: that half was built by brief 42. A card that is still loading goes to `check-failed` (line 159), drawn
at lines 74 to 81. And a device that became blocked reads off without the help text, because `blocked` is not set on
that path. Read in the code, not run.

## To draw first

The Notifications card on Settings at phone width, in light and dark, when the server doesn't answer the look:

1. The browser has notifications blocked: the switch off and disabled, with the help text for a block under it, as
   the card shows a block today. Today this state says "Couldn't check notifications. Try again."
2. Not blocked, and no subscription on the device: the switch, off and usable. Today the same sentence.
3. The device has a subscription: the sentence and "Try again" stay as today, since only the server's key says whether
   the subscription belongs to this server.
4. State 2 with the switch turned on while the server is still away: today's error line under the switch.

No new words: every sentence is in `web/src/settings/Notifications.tsx` today.

## Decisions

All settled. None is open.

- **The change is in the app's failure path,** where brief 42 put the first half. `web/vendor/` is a generated copy
  and stays; the order inside `readPushState` is the push library's own.
- **A failed look reads the device with what `web/src/push/account.ts` has:** the permission and the subscription.
- **A device with a subscription keeps today's sentence on a first look.** Showing "on" there would be a guess.
- **The states before the key don't change:** an iPhone outside the Home Screen, an old iOS and a browser without push
  are answered by `pushSupport` before the server is asked.
- **An answer to an older look still doesn't count,** by the counter at line 147.
- **Stored data stays as it is:** a look that failed saves nothing and deletes nothing, here or on the server.
- **Web only.** The deploy is the owner's step.

## Files you OWN

- `web/src/settings/Notifications.tsx`, `web/src/settings/Notifications.page.test.tsx`, `web/src/push/account.ts`
- `corpus/`

## Files you must NOT touch

- `web/vendor/`, `web/src/auth/`, `server/`

## What to do

1. Build only what the approved drawing shows. Where it differs from the four states above, the drawing wins.
2. The tests first, on the page test with a server that doesn't answer the key: one per drawn state, and one where the
   server is back and "Try again" shows the true state.
3. The failure path.

## Acceptance

- The built page or window is captured beside the pictures in
  `design/47-with-no-server-the-notifications-card-shows-what-the-device-knows/`, and the outcome names every
  difference.
- Tests: the four drawn states, each seen to fail first. A look that succeeds shows what it shows today.
- The tests that are in `web/src/settings/Notifications.page.test.tsx` and `web/src/settings/Notifications.test.ts`
  today pass unchanged.
- In a browser at 390 px with the server stopped: a picture of each drawn state, in light and dark, that matches the
  drawing. The walk may fake the permission and the subscription.
- `npm run check` exits 0.
