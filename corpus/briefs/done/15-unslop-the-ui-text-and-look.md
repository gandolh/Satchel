# Brief 15: Unslop Satchel's UI text and look

After this, Satchel's sign-in, settings, gate, chat and server messages use plain words instead of the AI-flavoured ones the
[findings page](../../wiki/ai-tells.md) lists ("unreachable", "round trip", "Something went wrong", "Retry"), the two
straight apostrophes the board draws curly are curly, and the Connect Claude token rows sit between hairlines instead of
each in its own box.

**Depends on:** none (brief 14 is done and touches other files).

**Builder:** Sonnet. Word swaps with their tests, plus one class change.

**Before you start:** run `brief-board guide`.

## Context

The todo ([unslop-the-ui](../../todos/unslop-the-ui.md)) holds the rows; the reasons are in
[ai-tells.md](../../wiki/ai-tells.md). Paths are under `web/src/` unless they start with `server/`. Line numbers drift:
grep the quoted string, and note a row already changed instead of redoing it.

## Decisions

All settled. None of them is open.

- **The owner, 2026-12-09:** "Go with recommended for all of them", so every row takes the page's proposal and its four
  owner calls.
- **The controller, 2026-12-11:** the whole todo is one brief. A change to an approved look stays an owner call. The
  approved redesign (`design/estate-redesign/`, its critique, its board notes) draws the chat list, thread and new group;
  its notes say "Settings, Sign-in and Share are not drawn", and no ruling covers the token rows. So the look row is made.
- **The words** (each with its test where one asserts it):
  - `auth/messages.ts`: `Ward is unreachable right now. Sign in with your password.` becomes
    `Ward isn’t answering right now. Sign in with your password.`; `That round trip expired. Try again.` becomes
    `That sign-in expired. Try again.`; `Something went wrong. Try again.` becomes `Couldn’t finish that. Try again.`
  - `auth/AuthGate.test.ts`: the same three strings move with them; the test title `offers Retry …` becomes
    `offers Try again …` and the assertion `>Try again</button>`.
  - `auth/AuthGate.tsx`: the gate button `Retry` becomes `Try again`.
  - `settings/SignInMethods.tsx`: `when Ward isn&rsquo;t reachable` becomes `when Ward isn&rsquo;t answering`.
  - `settings/ConnectClaude.tsx`: `The line is selected: copy it yourself.` becomes `The line is selected. Copy it yourself.`
  - `settings/Notifications.tsx` and its test: `Retry` becomes `Try again`.
  - `people/NewChat.tsx`: `Something went wrong. Try again.` becomes `Couldn’t finish that. Try again.`; `That's` becomes
    `That’s` in the group-limit line.
  - `thread/ThreadScreen.tsx`: `Can't reach Satchel. Trying again.` becomes `Can’t reach Satchel. Trying again.`
  - `server/src/plugins/errors.ts` and `server/src/app.test.ts`: `Something went wrong on the server.` becomes
    `The server hit an error. Try again later.`
  - `server/src/features/conversations/routes.ts`: `No such conversation` becomes `No such chat.` Nothing asserts it
    (`app.test.ts` uses its own route with its own text).
- **The look:** in `settings/ConnectClaude.tsx` the token list `<ul className="grid gap-2">` becomes
  `divide-y divide-line` rows with no `rounded-md border border-line p-3` per row; each row keeps vertical padding
  (`py-3`, none above the first) so the spacing stays close to today's. Revoked rows keep `opacity-55`.
- **No other change.** No new test for the look (a class change; the evidence is the shots).

## Files you OWN

- the files named above and their tests; `corpus/todos/unslop-the-ui.md`, `wiki/status.md`, `log.md`

## Files you must NOT touch

- everything else

## Steps

1. Change the words and move their tests; see the changed tests fail on today's code first (stash the source files, run
   the tests, pop).
2. Make the look change; take one headless before and after shot of Settings with two tokens, at 1280×800 light and
   390×844 dark, in the scratch folder, servers stopped on exit.
3. `prettier --write` on the touched files, then `npm run check` once through `heavy.sh`.
4. The todo becomes `promoted` and then `done` with the brief; status and log lines.

## Acceptance

- [ ] Every row above is changed or noted as already changed; the changed tests failed first and pass.
- [ ] The token rows have no per-row box; the shots show it at both sizes.
- [ ] `npm run check` exits 0.

## Owner steps

Deploy: `node cli.ts satchel all` from the vps-deploy checkout (web and server both changed).

## Outcome (2026-12-11)

Built, ready for deploy. All 18 word rows were changed with their tests, none already changed. The four tests that
assert the old strings failed on today's source first, then passed (the Notifications test passed on the old source too,
because it renders a state where its assertion matched other text; it is unchanged in meaning). The look row was made: the
approved redesign draws no Settings screen, so no ruling covered it. The token rows now sit between hairlines; shots at
1280×800 light and 390×844 dark (two tokens, before and after) were taken and looked at. `npm run check` exits 0 (one
`live.test.ts` timing assertion failed once under load, 3727 ms against 3000, and passed alone and in the second full
run). No owner call is left from this todo.
