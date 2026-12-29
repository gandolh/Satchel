---
summary: How a stored message becomes a notification - the VAPID keys, who gets it, which devices (a subscription belongs to the session it was saved in, and what happens when that session ends, runs out or can't be checked), what a Ward user sees after 30 days, and where the vendored push library sits.
updated: 2026-12-29
---

# Push

Web Push signed with a VAPID pair (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`,
`VAPID_SUBJECT`, from `.env` locally and `vps-deploy/secrets/satchel.env`
in production). Without all three, the server starts with push off. Each
device's subscription is stored in `push_subs`. Every newly stored message
is pushed to the other members' devices after the reply, never to Claude.
In the inbox that means only Claude's replies push, to the owner (since 2026-10-28). The service worker
([web/src/sw.ts](../../web/src/sw.ts)) shows one notification per chat and
skips it while that chat is focused. The last push to a device has a tag of its own. A focused page closes it once the chat has no unread message, and signing out in the app closes them all ([web/src/push/shown.ts](../../web/src/push/shown.ts)). Code: [server/src/features/push/](../../server/src/features/push/); since 2026-12-20 the sender, the delivery's outcome and the browser's helpers come from the vendored `push` library (`server/vendor/push/`, `web/vendor/push/`, 1.1.0), so a fix goes into the library. The switch in Settings and the sign-out call its `readPushState`, `enablePush`, `disablePush` and `forgetPush` with the `push` object of [web/src/push/account.ts](../../web/src/push/account.ts), which also binds the device to whoever signs in. Turning the switch off and signing out ask first whose session it is, since the browser has one subscription for everybody who signs in there ([account decisions](decisions-accounts.md)).
A subscription's endpoint must be a public https push service (`isPushEndpoint`
in `shared/src/api.ts`): IP literals, `localhost` and single-label names are
refused, so a member can't aim the server's pushes into its own network. An
endpoint saved again moves to the account saving it; an account keeps ten; a
404 or 410 from the push service deletes it. Known: after a VAPID key
change old rows stay until their devices turn notifications back on.

A subscription belongs to the session it was saved in: `push_subs` holds that session's `id_hash`, the time it ends and,
for one that began at Ward, Ward's own session ID. The app saves its subscription again at each signed-in start. What
ends a session deals with its subscription at once, and before a push the server looks at the session again
([sessions.ts](../../server/src/features/push/sessions.ts)):

| The session | What happens |
|---|---|
| live | the push goes out |
| ended by a sign-out, "Sign out of Ward too", unlinking Ward or a new password | the subscription is deleted with it, nothing is sent |
| of a disabled account | nothing is sent |
| ended by Ward | the next message brings one last push without the message, then the subscription is gone |
| ran out here (unused for 14 days, or 30 days old), signed in with a password | the push goes out, so a friend who opens Satchel once a month still hears about a message |
| ran out here, signed in with Ward | the push goes out until Ward ends its own session, then the one last push |
| Ward can't be reached, or refuses the app's key, twice with a second between | the push goes out |
| Satchel closes before Ward has answered | the push goes out at once |

**What you see when you signed in with Ward.** Ward ends a session 30 days after the sign-in, however much you use it.
An open Satchel then shows its sign-in page. When a message comes before you sign in again, the device shows one
notification, "Sign in again to get notifications", which opens Satchel. It names no person, chat or message, because
the server can't tell those 30 days from access that was taken away. The push service keeps it for 14 days for a device
that is off, and a text for 24 hours. After it the device stays quiet. Signing in turns its notifications on again,
with nothing to press.

The server asks Ward before a push, at most every 30 seconds for each session. A question that fails is asked once more
after a second, and when that one fails too, the server reads whether anybody else has heard meanwhile that Ward ended
the session. When Satchel closes, nothing waits for Ward any more: a question on its way is left to itself, no new one
goes out, and that same look decides, with a warning in the log that names the close. So a text caught in the close
also goes to a device whose session Ward has just ended, if Satchel hasn't heard of it yet. Right before a text goes out it reads the
subscription again: a device that the account no longer has in that session gets nothing.

Ward's "it is over" is written into the row whoever hears it, also the check of a request or of the live connection, so
it still counts when Ward can't be reached later. A new password deletes every subscription of the account but the one of the session it was changed in.
A row without a session, which a device has until its next start, gets its pushes. `createAccountsWithPush` wraps the
auth store, so a renewed session moves the end stored here.
