# Brief 35: A chat you have read takes its notification away

**Depends on:** none.

**Builder:** Sonnet: one helper and one call.

**Before you start:** run `brief-board guide`.

Filed 2026-12-22 by the second, deeper improvements sweep over the estate's repos. The code was read again before
filing. Line numbers are from that day.

## Context

A message comes while the phone is in your pocket. You open Satchel from its icon and read the chat. The notification
goes away.

Today it stays until you swipe it off or tap it, so the phone keeps saying that something is new. Nothing in `web/src`
ever looks at the notifications that are shown. `web/src/sw.ts:73` closes one only when you tap it. Each notification
already has its conversation as `tag` (`web/src/push/notify.ts`), so the page can find it.

## Decisions

All settled. None is open.

- **A chat with no unread messages has no notification.** The page checks this after each answer or live event that
  changes the chat list, and when its window gets the focus.
- **It checks only while the window has the focus.** On a computer, a message for a chat that is on the screen behind
  another window keeps its notification until you go there.
- **It goes by the unread count, not by the open screen.** So a chat that you read on the computer loses its
  notification on the phone the next time you open Satchel there.
- **A chat with unread messages keeps its notification**, also while another chat is open.
- **No service worker, no permission, or a browser that can't list notifications: nothing happens** and no error
  shows.

## Files you OWN

- A new `web/src/push/shown.ts` with its test, `web/src/chats/conversations.ts`
- `web/src/push/notify.ts` and `web/src/push/notify.test.ts`, `web/src/sw.ts` (only step 3),
  `corpus/wiki/architecture.md`

## Files you must NOT touch

- `web/src/thread/`, `web/src/live.ts`, `server/`

## What to do

1. Write `closeReadNotifications(conversations)`. It takes the registration's `getNotifications()`, and closes those
   whose `tag` is a conversation with `unreadCount` 0. Test it with a made-up registration.
2. Call it from `publish` in `conversations.ts` and on the window's `focus` event, when `document.hasFocus()` is true.
3. Move the body of `showPush` out of `sw.ts` into `notify.ts`, with its windows and its registration passed in, and
   test it: a focused open chat shows nothing, every other case shows one notification. No test checks that today.
   With the condition at `sw.ts:48` turned around all 245 web tests still pass.

## Acceptance

- In a browser with notifications allowed: a push for a chat shows one, and opening the chat removes it. One for
  another unread chat stays.
- With notifications blocked, the list and the chat work as today and the console shows no error.
- `npm run check` exits 0. Deploy step: web only, the owner's. Then once on the Android phone: read a chat from the
  app's icon, and the notification is gone.

## Outcome (2026-12-22)

Built, with one change to the focus step.

- **On focus the page asks for the list first**, then checks. The list on the screen can be from before the window went
  away, and a check against it would close the notification of a chat that got a message since. That breaks "a chat
  with unread messages keeps its notification".
- **The check after a list change** runs from `publish`, only when the list itself changed.
- **`showPush`** is in `notify.ts` with its test; `sw.ts` passes it the windows and the registration.
- **Walk** on a throwaway server with made-up accounts, in Chromium with notifications allowed: two pushes delivered to
  the worker showed two notifications; opening one chat removed its own and left the other. With notifications denied
  the list and the chat worked and the console had no error. No real push service or phone was tried.

Ready for deploy: `node cli.ts satchel deploy` from vps-deploy. Then, on the Android phone, read a chat from the app's
icon: the notification is gone.
