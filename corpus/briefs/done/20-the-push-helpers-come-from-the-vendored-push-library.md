# Brief 20: The push helpers come from the vendored push library

**Depends on:** my-personal-skills task 74 (the `push` library, 1.0.0, in the `libraries` repository).

**Builder:** Sonnet: two vendored copies, two modules that re-export them, one function rewritten on them.

**Before you start:** run `brief-board guide`.

Filed 2026-12-18 by my-personal-skills' second look at shared code.

## Context

Satchel, Almanac and Orangery carry the same Web Push code. The `libraries` repository now holds it as one library,
`push` 1.0.0 (its README there is the contract):

- `push.js`, the browser bundle: `PushSupport`, `PushEnvironment`, `isIos`, `pushSupport`, `readEnvironment`,
  `base64UrlToBytes`, `sameKey`, `subscriptionBody`, `subscribeWith`, and `pushRegistration(scope, options?)`, which
  waits for the active worker of `scope` (and registers one first only when `options.registerUrl` is given).
- `push-server.js`, the server bundle: `webPushSender(vapid, { sendNotification, ttlSeconds, urgency })`, which
  calls `web-push`'s `sendNotification` with `{ vapidDetails, TTL, urgency, timeout }`; `deliverPush(send, target,
  payload)`, which never throws and resolves `{ kind: "sent" }`, `{ kind: "gone", statusCode }` (404 or 410) or
  `{ kind: "failed", statusCode, reason }`; `pushServiceOf(endpoint)`; `PUSH_TIMEOUT_MS` (10000); the types
  `PushTarget`, `SendPush` and `SendNotification`. The library imports nothing; the app passes `sendNotification` in.

Satchel's copies, as of 2026-12-18:

- `web/src/push/subscription.ts` (91 lines): the library's browser functions word for word, with
  `pushRegistration()` on `appBase()`. `push/account.ts` and `settings/Notifications.tsx` import from it.
- `server/src/features/push/sender.ts` (29 lines): `PUSH_TTL_SECONDS` (24 hours), `PUSH_TIMEOUT_MS`, `PushTarget`,
  `SendPush`, and `webPushSender(vapid, sendNotification = webpush.sendNotification)` with urgency `normal`.
- `server/src/features/push/notifier.ts`: `deliver` sends, forgets the endpoint on 404 or 410, logs everything else,
  with its own `GONE`, `statusOf` and `pushServiceOf`.

## Decisions

All settled. None of them is open.

- **The copies:** `npm run vendor -- push satchel/web` and `npm run vendor -- push satchel/server`, run from the
  libraries checkout, write `web/vendor/push/` and `server/vendor/push/`. Never edit them. The image already copies
  `server/vendor`.
- **`web/src/push/subscription.ts`** re-exports from `../../vendor/push/push.js` every name it exports today that the
  library holds, so `push/account.ts`, `settings/Notifications.tsx` and the tests keep their imports.
  `export function pushRegistration()` stays without arguments and returns the library's
  `pushRegistration(appBase())`, with no `registerUrl`, as today. `WORKER_WAIT_MS` goes.
- **`server/src/features/push/sender.ts`** keeps `PUSH_TTL_SECONDS = 24 * 60 * 60` and re-exports `PUSH_TIMEOUT_MS`
  and the types other files import (`PushTarget`, `SendPush`) from `../../../vendor/push/push-server.js`. Its
  `webPushSender(vapid, sendNotification = webpush.sendNotification)` keeps that signature and returns the library's
  `webPushSender(vapid, { sendNotification, ttlSeconds: PUSH_TTL_SECONDS, urgency: "normal" })`.
- **`deliver` in `notifier.ts`** calls `deliverPush` and acts on its outcome: `gone` calls `forgetPushEndpoint` and
  logs `info` `{ subject, pushService, statusCode }` "push subscription expired; deleted"; `failed` logs `warn`
  `{ subject, pushService, statusCode, reason }` "push not delivered"; `sent` calls `markPushDelivered`. The log keys
  and words are today's; `pushService` comes from the library's `pushServiceOf`. `GONE`, `statusOf` and the local
  `pushServiceOf` go; `reasonOf` stays for `messageStored`'s catch.
- **The tests stay as they are and must pass without edits**: `web/src/push/subscription.test.ts`,
  `server/src/features/push/push.test.ts` (its `webPushSender` cases included) and `routes.test.ts`. The library
  carries its own tests of the moved code.
- **Nothing else changes**: the API, the payloads, the service worker, the Notifications card and its words.
  `isPushEndpoint` stays in `shared/src/api.ts`. `web-push` stays in `server/package.json` at its pin. Knip stays
  clean: an export nothing imports goes rather than being re-exported.

## Files you OWN

- `web/vendor/push/` and `server/vendor/push/` (generated), `web/src/push/subscription.ts`,
  `server/src/features/push/sender.ts`, `server/src/features/push/notifier.ts`
- `corpus/wiki/architecture.md` (one line in "Push" saying the helpers come from the vendored library),
  `corpus/wiki/status.md`, `corpus/log.md`

## Files you must NOT touch

- Every test file, `web/src/push/account.ts`, `web/src/settings/Notifications.tsx`, `web/src/sw.ts`,
  `shared/src/api.ts`, `server/src/app.ts`, the push store and routes, the vendored copies, other repos.

## Steps

1. Vendor the library into both folders.
2. Rewrite the three modules as decided.
3. `npm run check`; then `npm run build`.

## Acceptance

- [ ] `npm run check` exits 0, with every push test above passing unchanged (`git diff --stat` lists no test file).
- [ ] `web/vendor/push/README.md` and `server/vendor/push/README.md` name `push 1.0.0`, the `libraries` repository
      and folder `packages/push/`.
- [ ] `grep -rn "GONE\|function statusOf\|function base64UrlToBytes" server/src/features/push web/src/push` finds
      nothing outside tests (`plugins/errors.ts` keeps its own `statusOf`).
- [ ] `npm run build` exits 0.
- [ ] `bash corpus/lint.sh` passes.

## Owner steps

- `node cli.ts satchel all` from the vps-deploy checkout: the server image and the web client both change.

## Owner decisions

- Asked 2026-12-18 (owner): more of the estate's shared code as vendored libraries. The library and this switch are
  my-personal-skills task 74's calls; no user sees a change.

## Outcome (2026-12-20)

Built in 4fea40e. `push` 1.0.0 is vendored into `web/vendor/push/` and `server/vendor/push/`; both READMEs name
`push 1.0.0`, the `libraries` repository and `packages/push/`. The copy was built from the libraries branch
`claude/serene-lamport-lltlpq`, which holds the library and is not yet merged there; vendor again from `main` once it
is, and expect no change. `subscription.ts` re-exports the eight names `Notifications.tsx`, `account.ts` and the test
import, and `pushRegistration()` is the library's on `appBase()`. `PushSupport` is no longer exported: nothing
imported it. `sender.ts` keeps `PUSH_TTL_SECONDS` and re-exports `PushTarget` and `SendPush`; `PUSH_TIMEOUT_MS` is not
re-exported, because nothing outside the file imported it and knip would flag it. `deliver` acts on `deliverPush`'s
outcome with today's log keys and words; `reasonOf` stays for `messageStored`.

**Checks run:** the push tests pass with no test file changed; the brief's grep finds nothing; `npm run check` exits
0 (693 tests, as before); `npm run build` exits 0; `bash corpus/lint.sh` is clean. **Checks skipped:**
`brief-board guide`: the command isn't installed in this container, so the board wasn't updated. No `.env` was needed.
No device showed a push. **Owner steps:** from the vps-deploy checkout, `node cli.ts satchel all`, once for this brief
and brief 21.
