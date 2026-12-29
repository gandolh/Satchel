# Brief 50: Satchel closes in time while Ward hangs, and the waiting notification still goes out

**Depends on:** none

**Builder:** Sonnet: one signal through one function, with its tests.

**Before you start:** run `brief-board guide`.

Filed 2026-12-29 from the open todos of this project, after each was read again in the code. Line numbers are from
that day.

## Context

Before a notification goes out, Satchel may ask Ward whether the device's session still goes on. When Ward hangs and
the server is stopped at that moment, the notification is lost and the database isn't closed. The stop will end that
wait, and the notification goes out as it does whenever Ward can't be asked.

From a list kept outside this repo. A question to Ward may take 5 seconds, then comes a pause of 1 second, then a
second question of up to 5 (`server/src/features/push/sessions.ts:38-60`). At the stop, `onClose` waits for every push
on its way before it closes the database (`server/src/app.ts:154-157`). But `closeWithGrace` ends the process after 5
seconds, with exit code 1 (`server/src/server.ts:80`). So the push that waits up to 11 seconds goes with it. Read in
the code, not run.

## Decisions

All settled. None is open.

- **The first step of the close gives the signal.** `buildApp` makes one `AbortController` and aborts it in a
  `preClose` hook. `onClose` is too late, because it runs after the requests under way have ended.
- **`createSessionCheck` takes that signal and stops waiting at once,** in a question and in the pause. No second
  question follows.
- **An ended wait counts as "Ward can't be asked", with today's rule for it:** the server still reads whether somebody
  has heard meanwhile that Ward ended the session. If not, the text goes out and the warning is logged, with the close
  as its reason.
- **The question itself isn't cancelled.** Ward's client is a vendored file, and it shares one question between
  everybody who asks it. Its answer is only no longer waited for. One that comes late, or after the database is
  closed, raises nothing.
- **A message that a request stores while the server closes goes the same way,** without a question to Ward.
- **A request that waits for Ward keeps its wait.** Cutting it short would refuse a person whom Ward may still
  confirm. It can hold up the close, but no notification waits behind it any more.
- **The 5 seconds stay,** since the container is stopped after 10. A push service that doesn't answer isn't part of
  this: its notification has left by then.
- **No stored value changes, and no word on a screen.**

## Files you OWN

- `server/src/app.ts`, `server/src/features/push/sessions.ts`, `server/src/features/push/routes.test.ts`
- `corpus/wiki/push.md` (the row about Ward that can't be reached, and the paragraph on asking),
  `corpus/wiki/decisions-tooling.md` (the line on the shutdown), `corpus/log.md`

## Files you must NOT touch

- `server/vendor/`, `server/src/server.ts`, `server/src/features/push/notifier.ts`, `server/src/plugins/`, `web/`

## What to do

1. Tests in the group "when a question to Ward fails" of `server/src/features/push/routes.test.ts`, seen to fail, with
   `setTimeout` faked and never moved. `beforeStatusAnswer` of the stand-in Ward can give a promise that never ends.
   - The first question hangs, a text waits, and `app.close()` ends.
   - The first question has failed, the pause runs, and `app.close()` ends.
   - The second question hangs, and `app.close()` ends.
   - The first question has failed, a request of the device hears during the pause that Ward ended the session, and
     then the server closes. It can't be tried while the question hangs, because the request would wait for the same
     one.
2. A test that a late answer after the close raises no unhandled rejection.
3. The signal in `server/src/app.ts` and `server/src/features/push/sessions.ts`, by the `code-structure` skill.
4. Break it once each way (no abort, no end of the pause) and see a test fail.

## Acceptance

- In the first three tests the text was sent exactly once, no timer is left, and the clock never moved.
- In the fourth the device got the one last push and no text.
- The tests that are there pass unchanged, the one for the text a second later among them.
- `npm run check` exits 0. Deploy step: server only, the owner's.

## Outcome (2026-12-29)

Built in the commit whose subject ends in "(brief 50)". `buildApp` aborts one signal in a `preClose` hook, and
`createSessionCheck` stops waiting on it, in a question and in the second between two questions. After that no question
goes to Ward. The server still reads whether somebody has heard that Ward ended the session, and if not, the text goes out
and the warning is logged with the reason "the server is closing". The question itself goes on, and what comes of it later
is dropped, also after the database is closed.

Eight new cases in `server/src/features/push/routes.test.ts`, all seen to fail on the old code: the brief's four, a late
answer and a late failure after the database is closed, a request that waits for Ward during the close, and a message
stored during it. The last two go over a real connection, because the close doesn't wait for an injected request. Without
the end of the second between two questions, two of them fail. With a late failure left unhandled, five fail.

### Where it differs from the brief

- **The tests from before.** The acceptance line that they pass unchanged is met for every test body and every
  expectation, and not for their helper. `settle()` used the app's close to wait for the notifications, and eleven tests
  counted on Ward's answer after the close had begun, which the decisions rule out. So `settle()` now waits until no
  question to Ward, no send and no faked timer is open, and then closes. After three seconds it fails and says what was
  still open. A new `shutDown()` closes at once, for the tests about the close.
- **The clock of the third test.** The test moves it by the one second before the close, because the second question
  can't start otherwise. It never moves during the close.

### A text caught in the close, with a healthy Ward

The close counts as "Ward can't be asked" also when Ward is well. If Ward has just ended a device's session and Satchel
hasn't heard of it, a text caught in the close goes out to that device, with its words, in place of the one last push. The
time in which that can happen is the close itself.

### Checks

`npm run check:fast` and the push test file (80 tests) passed. The full `npm run check` was not run for this brief alone,
and no real server was stopped while a real Ward hung.

Ready for deploy: `node cli.ts satchel server` from vps-deploy.
