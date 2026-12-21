# Brief 22: The sign-in words, the sign-in form and the origin check come from Ward 1.3.0

**Depends on:** wzd_auth task 15 (ward-auth 1.3.0).

**Builder:** Sonnet: two vendored copies, the messages module rewritten on the library, the sign-in form on its hook and the origin check on Ward's.

**Before you start:** run `brief-board guide`.

Filed 2026-12-21 by my-personal-skills' third look at shared code.

## Context

Ward's library 1.3.0 (wzd_auth task 15; its `CHANGELOG.md` entry is the contract) adds three things that the
apps each copied around it:

- `authMessages(appName)` in `ward-auth-react.js`: the sign-in words every app now shares, with the app's name in
  them. It returns `waitText`, `loginMessage`, `wardSignInMessage`, `sessionReasonMessage` and `accountMessage`. The
  owner chose one set for every app on 2026-12-21.
- `useSignInForm({ pending, login, onSignedIn })` in `ward-auth-react.js`: the sign-in form's state and its submit
  (the name trimmed, the first empty field focused and marked, the password cleared and focused after a refusal).
  It renders nothing.
- `sameOrigin(request, publicOrigin)` in `ward-auth.js`: the origin check behind Ward's own routes.

Moving from 1.1.0 also brings 1.2.0. A sign-in cancelled at Ward now comes back as `cancelled` rather than as
`access_denied`, and the shared words say "Sign-in cancelled." for it.

Satchel's side, as of 2026-12-21:

- `server/vendor/ward/` and `web/vendor/ward/` hold ward-auth 1.1.0.
- `web/src/auth/messages.ts` (98 lines) exports `loginMessage`, `wardSignInMessage`, `sessionReasonMessage` and `settingsMessage`, imported by `web/src/auth/LoginPage.tsx`, `web/src/auth/AuthGate.test.ts`, `web/src/settings/SignInMethods.tsx` and `web/src/settings/SignInMethods.test.ts`. Its sentences have drifted from the shared set, with curly apostrophes.
- `web/src/auth/LoginPage.tsx` has a submit of its own: it ignores a submit with an empty field and keeps the password after a refusal.
- `server/src/plugins/auth/guard.ts`'s `crossOriginWrite(request, publicOrigin)` is Ward's origin check written again, for Satchel's own writes; `guard.test.ts` covers it. `origin.ts` checks WebSocket upgrades by an exact `Origin`, a different rule.

## Decisions

All settled. None is open.

- **The copies:** from the wzd_auth checkout, `npm run vendor -- <this repo>/server/vendor/ward`, then the
  same for `web/vendor/ward`. Never edit them; a newer version is vendored over them.
- **`web/src/auth/messages.ts`** becomes `const messages = authMessages("Satchel")` with
  `export const { loginMessage, wardSignInMessage, sessionReasonMessage } = messages` and
  `export const settingsMessage = messages.accountMessage`, so no importer changes.
- **The words users read** change to the shared set where Satchel's differed (the words are wzd_auth task 15's
  table), straight apostrophes included. `cancelled` gets "Sign-in cancelled.".
- **The sign-in page moves to the shared form** (owner, 2026-12-21). `LoginView`'s `onLogin` prop returns
  `Promise<boolean>`, and `LoginPage` passes `useLogin()`'s `login` to it as it is. `LoginView` takes its state from
  `useSignInForm({ pending, login: onLogin })`, which replaces its `username` and `password` state and its `submit`.
  So an empty field is now marked and focused rather than ignored, and a refused password is cleared and focused.
  The two hints for an empty field are new here: "Enter your username." and "Enter your password." under their
  fields, in the style the page uses for a field's error, with `aria-invalid` on the field and the hint tied to it
  by `aria-describedby`. Typing in the marked field clears its hint (the hook does that).
- **The origin check:** `crossOriginWrite` keeps its name, signature and export and becomes
  `!SAFE_METHODS.has(request.method) && !sameOrigin(request, publicOrigin)`, with `sameOrigin` imported from
  `../../../vendor/ward/ward-auth.js`. Tried on a scratch copy on 2026-12-21 with Ward's check in place:
  `guard.test.ts` (27 tests) and the whole server suite (303) pass unchanged. `origin.ts` stays.
- **Tests:** a test that asserts a sentence that changed gets the new sentence, and nothing else in it changes. Every
  other test, e2e included, passes unchanged. `npm run check` runs no e2e, so grep `e2e/` for each sentence that
  changed as well.
- **Nothing else changes:** routes, payloads, the rest of the markup, styles and every word outside the sign-in and
  settings messages and the two hints.

## Files you OWN

- `server/vendor/ward/` and `web/vendor/ward/` (generated)
- `web/src/auth/messages.ts`, `web/src/auth/LoginPage.tsx`, `server/src/plugins/auth/guard.ts`
- `web/src/auth/LoginPage.test.tsx` (new): an empty name is marked and focused, a refusal clears the password
- test files, only for a sentence that changed
- `corpus/wiki/` lines that name the Ward version or where the sign-in words live, `corpus/log.md`

## Files you must NOT touch

- `server/src/plugins/auth/origin.ts`, the vendored copies by hand, other repos

## Steps

1. Vendor ward-auth 1.3.0 into both folders.
2. Rewrite the messages module, the sign-in page and the origin check as decided.
3. Update only the test sentences that changed; `npm run check`; then `npm run build`.

## Acceptance

- [ ] `npm run check` exits 0, and `git diff --stat` lists no test file other than the new `LoginPage.test.tsx`, tests
      rendering `LoginView` with an `onLogin` that now returns a promise, and those asserting a changed sentence.
- [ ] `server/vendor/ward/README.md` and `web/vendor/ward/README.md` name ward-auth 1.3.0.
- [ ] `web/src/auth/messages.ts` holds no `switch`: its words come from `authMessages`.
- [ ] `grep -n "sec-fetch-site" server/src/plugins/auth/guard.ts` finds nothing.
- [ ] `npm run build` exits 0.
- [ ] `bash corpus/lint.sh` passes.

## Owner steps

- `node cli.ts satchel all` from the vps-deploy checkout: the server's copy and the web client both change.

## Owner decisions

- 2026-12-21, owner: one set of sign-in words for every app, with the app's name in them; a sign-in cancelled
  at Ward reads "Sign-in cancelled.". The form hook and the origin check are task 15's technical calls.

## Outcome (2026-12-21)

Built in 7518a3a. ward-auth 1.3.0 vendored into `server/vendor/ward/` and `web/vendor/ward/`. `messages.ts` is
`authMessages("Satchel")` with the destructured exports and `settingsMessage = accountMessage`; `LoginView` takes its
state from `useSignInForm` (the two hints, `aria-invalid` and `aria-describedby` on the marked field); `crossOriginWrite`
is `!SAFE_METHODS.has(method) && !sameOrigin(...)`. Changed sentences updated in `AuthGate.test.ts` (apostrophes in
rendered HTML read `&#x27;`) and `SignInMethods.test.ts`; no e2e spec names a changed sentence.

Deviation: Satchel's web tests had no DOM environment, so the new `LoginPage.test.tsx` (3 tests: empty name marked and
focused, empty password marked, a refusal clears and focuses the password, the name sent trimmed) runs under jsdom 31.0.0
with Testing Library (react 16.3.2, dom 10.4.2, user-event 14.6.1), added as root dev dependencies at the versions the
other apps pin; the file opts in with `// @vitest-environment jsdom`.

Checks: `npm run check` exits 0 (696 tests, 693 before), `npm run build` exits 0, `bash corpus/lint.sh` clean.
Owner step: `node cli.ts satchel all` from the vps-deploy checkout.
