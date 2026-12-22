---
summary: How a stored message becomes a notification - the VAPID keys, who gets it, which devices (a subscription belongs to the session it was saved in, and what happens when that session ends, runs out or can't be checked), and where the vendored push library sits.
updated: 2026-12-22
---

# Push

Web Push signed with a VAPID pair (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`,
`VAPID_SUBJECT`, from `.env` locally and `vps-deploy/secrets/satchel.env`
in production). Without all three, the server starts with push off. Each
device's subscription is stored in `push_subs`. Every newly stored message
is pushed to the other members' devices after the reply, never to Claude.
In the inbox that means only Claude's replies push, to the owner (since 2026-10-28). The service worker
([web/src/sw.ts](../../web/src/sw.ts)) shows one notification per chat and
skips it while that chat is focused. A focused page closes it once the chat has no unread message, and signing out in the app closes them all ([web/src/push/shown.ts](../../web/src/push/shown.ts)). Code: [server/src/features/push/](../../server/src/features/push/); since 2026-12-20 the sender, the delivery's outcome and the browser's helpers come from the vendored `push` library (`server/vendor/push/`, `web/vendor/push/`, 1.1.0), so a fix goes into the library. The switch in Settings and the sign-out call its `readPushState`, `enablePush`, `disablePush` and `forgetPush` with the `push` object of [web/src/push/account.ts](../../web/src/push/account.ts), which also binds the device to whoever signs in.
A subscription's endpoint must be a public https push service (`isPushEndpoint`
in `shared/src/api.ts`): IP literals, `localhost` and single-label names are
refused, so a member can't aim the server's pushes into its own network. An
endpoint saved again moves to the account saving it; an account keeps ten; a
404 or 410 from the push service deletes it. Known: after a VAPID key
change old rows stay until their devices turn notifications back on.

A subscription belongs to the session it was saved in: `push_subs` holds that session's `id_hash` and the time it ends,
and the app saves its subscription again at each signed-in start. Before a push the server looks at the session
([sessions.ts](../../server/src/features/push/sessions.ts)):

| The session | What happens |
|---|---|
| live | the push goes out |
| live, and it came through Ward | Ward is asked too, at most every 30 seconds; when it says the session is over, the subscription is deleted |
| refused for a moment (Ward can't be reached, or refuses the app's key) | the push goes out |
| gone before its end | somebody ended it: the subscription is deleted, nothing is sent |
| ran out, unused for 14 days or 30 days old | the push goes out, so a friend who opens Satchel once a month still hears about a message |

A new password deletes every subscription of the account but the one of the session it was changed in, and a disabled
account gets no push at all. A row without a session, which a device has until its next start, gets its pushes.
`withPushSubscriptions` wraps the auth store, so a renewed session moves the end stored here.
