# Log

## [2026-10-09] decision | Design settled

Satchel is a text messenger whose pinned Ideas inbox is a chat with Claude,
plus one-to-one and group chats with friends. The owner chose the house stack
(Fastify + SQLite + React PWA behind Ward) over a Matrix homeserver and over
MLS encryption, cut media, tags and the offline outbox, and replaced the MCP
endpoint with a CLI in the-board's pattern. The one-call "read and mark read"
endpoint became two calls so no message can be lost. Recorded in
[wiki/decisions.md](wiki/decisions.md).

## [2026-10-09] maintenance | Corpus bootstrapped

Wiki spine (overview, architecture, decisions, glossary, status,
open-questions) plus concept pages for messages and seen, Claude access, and
design. `lint.sh` copied from the-board. Research on 2026-10-09 corrected one
assumption: vps-deploy runs every service as a rootless Docker container, not
under pm2, so brief 10 ships a Dockerfile and compose file.

## [2026-10-09] todo | Briefs 01 to 14 filed

Phase 1 (Ideas inbox): 01 to 10. Phase 2 (friends): 11 to 14. Waves in
[wiki/status.md](wiki/status.md). Not filed on the-board yet: the
`brief-board` CLI isn't on PATH, and its `sync` will pick these up once the
repo exists.

## [2026-10-09] maintenance | Repository wired

The owner's `Satchel` (initial commit: Node `.gitignore`, MIT
`LICENSE`, one-line `README.md`) was cloned and its `.git` moved into this
directory, keeping `corpus/` in place. Brief 01 now extends those files
instead of checking for a repository.

## [2026-10-09] decision | The name stays Satchel

The owner named the GitHub repository Satchel, so the open question about
the name is closed. The CLI, paths, Ward app key and stack keep it.

## [2026-10-09] done | Briefs 01 to 04: scaffold, contract, storage, Ward sign-in

The backlog run started with plan-split-dispatch. Commits:

- 01 `1d23546`: workspaces;
- 02 `e6f15a7`: shared contract, 67 tests;
- 03 `a83dcc9`: SQLite store with append-only triggers;
- 04 `d1728de`: Ward guard and `/api/me`, 141 tests in all; wzd_auth
  `d85aeaa` registers Satchel locally.

The controller added `CLAUDE_DISPLAY_NAME` and an `internal` (500) error
code to the contract. Client-ID replays now also match on sender
([wiki/messages-and-seen.md](wiki/messages-and-seen.md)).

Brief 04's live check signed in through the dev proxy and got the owner's
subject. The-board's server was down, so no ticket moves were made. Outcome
notes are in each brief.

## [2026-10-09] done | Briefs 05 and 06: conversation and Claude routes

Run in parallel. Commits: 05 `91721cf` (list, read, idempotent send, mark
seen) and 06 `66e4655` (the `/claude/*` routes behind the bearer token,
plus token create, list and revoke). 186 tests. The server side of phase 1
is complete.

Before wave 6, the controller installed vite-plugin-pwa 1.3.0, workbox-window,
the fontsource families, and the CLI's dev link to the server (`992a2f2`), so
briefs 07 and 08 don't race on the lockfile. vite-plugin-pwa 2.0.0 was
skipped as under two weeks old.

## [2026-10-09] done | Briefs 07 and 08: the satchel CLI and the web shell

Run in parallel. Commits: 07 `be07955` (CLI and guide) and 08 `ba058e5`
(sign-in and renewal, router, layout, chat list, PWA). 245 tests.

- **Live checks.** Brief 08's browser checks ran against local Ward: sign-in,
  renewal, sign-out, no-access, installability.
- **Duplicate zod.** Brief 08 surfaced two zod copies; `3519545` pins 4.5.4
  tree-wide.
- **The owner said "commit freely".** From brief 07 on, a brief is committed
  as soon as its own gate passes, without waiting for its wave partner.

## [2026-10-09] done | Briefs 09 and 10: inbox thread, Connect Claude, deployable

Commits:

- 09 `9084340`: the thread with sending, retries, ticks and "Seen", plus
  Connect Claude;
- 10 `134de77` and vps-deploy `455682e`: Dockerfile, compose, the stack and
  the owner's setup steps.

255 tests. Brief 10 ran in parallel with 09, since their files were
disjoint. The controller fixed the README's CLI exit codes. Phase 1 is
built and waits on the owner's deploy steps.

## [2026-10-09] decision | The Ideas inbox is owner-only

Asked before brief 11, the owner chose owner-only: only accounts with the
`admin` role on Satchel get an inbox and may create Claude tokens. Recorded
in [wiki/decisions.md](wiki/decisions.md); brief 11 now implements it.

## [2026-10-09] maintenance | Phase-1 review and fixes

Three read-only finders reviewed `e02aeaf..HEAD`: security (opus), server and
storage (sonnet), web, CLI and docs (sonnet). None found anything critical.
They found only Minor issues; the controller promoted two to Important
(the CLI exit code when the container is down, and a possible sign-in
redirect loop). Fixed in two lane-disjoint batches:

- `17b1603`, CLI and web:
  - exit 3 for a stalled body and for 502/503/504;
  - inline config comments, and the token sent over https only;
  - no redirect after a refresh that still 401s;
  - a retry for a failed seen marker;
  - the README reads the token without echo.
- `d15dc90`, server:
  - cross-site writes refused;
  - tokens revoked when a grant is lost;
  - compose pins HOST, PORT and DATA_DIR;
  - startup failure handling;
  - the rollback test tightened. `app.ts` gained a `publicOrigin` dependency.

276 tests. The rules are in [wiki/architecture.md](wiki/architecture.md) and
[wiki/claude-access.md](wiki/claude-access.md).

Accepted and not fixed:

- Revoking on a lost grant is lazy.
- Ward's own same-origin check is stricter (it checks both headers whenever
  both are present); Satchel's is equivalent for real browsers.
- Something on the machine polls `127.0.0.1:8807/api/board`. It is not
  Satchel's.

## [2026-10-09] done | Brief 11: friends on the server

Commit `0a642f2`. Covers people, direct and group chats, migration 2, and the
owner-only Ideas inbox. The controller added token revocation for accounts
without `admin`. 339 tests. Brief 13 was amended with the no-access fix this
brief surfaced: only a 403 from `/api/me` locks the app.

## [2026-10-09] done | Brief 12: live updates over WebSocket

Commit `2879ee2`, 392 tests. One socket per tab, with origin-checked
upgrades and expiry at the token's `exp`; polling stays as the fallback.
The controller pinned `ws` 8.21.3. The lingering-socket concern is captured
as `todos/recheck-ward-session-on-socket-ping.md` (done in brief 26, since removed).

## [2026-10-09] done | Brief 13: friend chats in the web app

Commit `e388001`, 400 tests. Adds New chat, group threads and the no-access
fix. The controller moved New chat into `AppShell`'s main pane. Follow-up
captured: `todos/hide-ungranted-accounts-from-people.md` (resolved later the same day and removed).

## [2026-10-09] done | Brief 14: push notifications; every brief is built

Satchel `35c53ea` and vps-deploy `fe6d6f3`, 497 tests. The controller
declared the workbox packages that `sw.ts` imports. A live round-trip
through Chrome's push service passed. All 14 briefs are done; a final
review of phase 2 is running.

## [2026-10-09] maintenance | Phase-2 review and fixes; the run is complete

Three finders reviewed `329d461..HEAD` (security on opus, server and web on
sonnet). They found nothing critical. Four findings were Important: a removed
friend kept getting push previews; a shared browser kept the previous
account's pushes; a socket that died during sleep looked live; and the new
socket cap could evict tabs in a loop. Fixed in:

- `3f89992`, web:
  - reconnect after five seconds away;
  - sign-out unsubscribes, and sign-in re-binds;
  - Enter in New chat no longer submits an empty group;
  - a retryable error for the notifications check.
- `8329a2c`, server:
  - lost-grant lockout with `accounts.active` (migration 4);
  - push subscriptions deleted and inactive accounts skipped;
  - at most ten sockets per account (close code 4002, and the client
    doesn't auto-reconnect after it);
  - trailing-dot push hosts refused;
  - the subscription cap on rebind;
  - `VAPID_SUBJECT` validation.

538 tests. The lockout resolved
`todos/hide-ungranted-accounts-from-people.md`, which was removed.

Accepted and not fixed:

- The lockout and socket expiry only happen at the person's next request
  (the socket re-check stays a todo).
- A Ward-disabled account is a 401, not a 403, so it stays listed.
- Safari may penalise pushes suppressed while a chat is focused.

Outside this run, commit `63fcf74` rewrote the README as a landing page and
moved the setup steps into `docs/` (`owner-setup.md`, `getting-started.md`,
`architecture.md`).

All 14 briefs are done. Nothing is deployed; the owner's steps are in
`docs/owner-setup.md`.

## [2026-10-13] decision | Local accounts, with Ward as a second way in (brief 26)

Satchel signs people in itself now: the vendored `ward-auth` 0.2.0 plugin
replaces `server/src/ward/`, the web app has its own login page with a "Sign in
with Ward" button, and Settings can link and unlink Ward and set a local
password. Every `accounts.subject` became a local user with that id, linked to
it (owner = the account with an Ideas inbox; everyone else `member`). The CLI's
agent tokens are untouched. Two calls recorded in
[wiki/decisions.md](wiki/decisions.md): the lost-grant lockout left the guard
(the Ward grant now only ends a Ward-originated session), and an open live
socket re-checks its session every 10 seconds, because a tab with a live socket
makes no HTTP requests and the 30-second Ward check would otherwise never run.
That resolved `todos/recheck-ward-session-on-socket-ping.md`, which was removed.
Not deployed. Docs outside the corpus (`README.md`, `docs/`) still describe the
old Ward-only sign-in apart from `docs/getting-started.md`'s environment table.

## 2026-10-22: brief 15, Satchel at the root of satchel.<domain>

The owner asked for Satchel on its own host, with the imbatranimOS desktop,
Postern and Ward: a messenger counts as a mailbox under the estate's rule. The
app needed no code change, since its base was already the build's
`SATCHEL_BASE`; `vps-deploy` brief 16 builds it with `/`. The CLI's default
URL moved to `https://satchel.<domain>/satchel-api`. The owner's setup steps
were rewritten for the new host, and the step that redeployed Ward's UI for its
login allowlist went, because Ward retired that allowlist on 2026-10-13.
Checked: typecheck, lint, 536 tests, and a `SATCHEL_BASE=/` build. brief-board
is down (since 2026-10-13), so progress is recorded here only.

## [2026-10-23] todo | Brief 16 filed: Base UI for the switch and the group picker

The owner asked for Base UI in the apps that still hand-build their widgets.
Satchel has two: the Notifications switch and the New group checkboxes.
Brief 16 moves them to Base UI `Switch`
and `Checkbox`.

## [2026-10-23] done | Brief 16: Base UI for the switch and the group picker

The Notifications switch is Base UI's `Switch` and the New group rows use its
`Checkbox` (`1bc70c0`). The switch looks exactly as before; the checkbox is
drawn by our CSS, close to the native one. The decision is in
[decisions.md](wiki/decisions.md); details are in
brief 16. brief-board is down (since
2026-10-13), so it isn't on the board.

## [2026-10-28] decision | Both phones, Android first; Claude may reply in the inbox

The owner answered both open questions. Satchel is used on Android and iPhone:
Android is the main phone, features are tested there, and it gets a share
target; the iPhone must keep working but gets no share sheet (no native
wrapper). And Claude may reply in the Ideas inbox through a `satchel reply`
command; its token stays bound to the inbox. Both recorded in decisions.md.
Briefs for the share target and the reply are to be written.

## [2026-10-28] todo | Briefs 17 and 18: an Android share target, Claude's replies

17 adds a GET `share_target` to the
manifest and a share route that opens the Ideas inbox with the shared text or
link in the composer, unsent; Safari ignores it, so the iPhone stays as it is.
18 adds `POST /claude/messages`
(the conversation from the token, the sender `claude`, live and push like any
message) and `satchel reply <n> <text>`, with the guide saying when to use it.

## [2026-10-28] done | Brief 17: share into Satchel from Android's share sheet

The manifest has a GET `share_target` at `<base>share` (`85b5087`). A share
becomes one message (the text, then the link on its own line unless the text
holds it; the title only without text), waits in the tab's sessionStorage
through sign-in, and lands in the Ideas inbox's composer, unsent. The address
becomes the thread's, so a reload doesn't paste it again. A friend's share goes
to the first chat they open. Checked in headless Chrome against the built app
and a scratch API: Chrome parsed the manifest with no errors and the share
target, and the share flows passed. The Android share sheet and the iPhone
are owner checks, listed in brief 17.
554 tests. brief-board is down (since 2026-10-13), so it isn't on the board.

## [2026-10-28] done | Brief 18: Claude replies in the Ideas inbox

`POST /claude/messages` and `satchel reply <n> [text]` (`e03348f`). The
conversation comes from the token and the sender is `claude`; the owner sees
the reply live and gets a push (the inbox used to push nothing). `satchel
history` marks Claude's replies, and the guide has rule 8 on when to reply.
One call against the brief's wording: a reply leaves Claude's seen marker
alone, though a person's send moves theirs. Moving it would mark seen a
message sent while Claude was writing, which the locked two-call read rules
out. Recorded in decisions.md and left as the open question in
open-questions.md. Checked with 577 tests, and with the built CLI against a
scratch API while the owner's thread was open in headless Chrome: the reply
arrived over the socket in about half a second. Push on the Android phone is
an owner step, listed in brief 18.
brief-board is down (since 2026-10-13), so it isn't on the board.

## [2026-10-28] decision | Claude's reply leaves its seen marker alone, confirmed

The owner confirmed brief 18's call: a `satchel reply` does not move Claude's
seen marker; only `satchel seen` does. open-questions.md is empty again.

## [2026-10-31] maintenance | README status counts briefs 01-18

A README refresh pass with the readme-docs standard. The README already described the share target and Claude's replies, but its status still said "all fourteen briefs are done"; it now names briefs 01-18 and what is untested on a phone, as [status.md](wiki/status.md) does. The images were kept: briefs 15-18 moved the deploy to the root of `satchel.<domain>`, put Base UI under the notifications switch and the group picker, and added two features no image shows, so the screens pictured are unchanged. Checked: `npm install`, `npm run seed -w @satchel/server` with `SEED_USERNAME`, `SEED_PASSWORD` and `SEED_ROLE=admin` on a scratch `DATA_DIR`, and `npm run dev` answering on `/satchel/`.

## [2026-11-02] maintenance | Briefs reset

Part of an estate-wide reset. The eighteen briefs in `briefs/done/` are folded
into the wiki and deleted; brief numbering restarts at 01. The old briefs read
like the grilling that fed the first corpus. The last commit that held them is
`6671a58`: read one with
`git show 6671a58:corpus/briefs/done/12-live-updates.md`. Brief numbers in the
entries above refer to that set.

Most was already in the wiki. [architecture.md](wiki/architecture.md) gained
the push endpoint rule and its known gaps, [design.md](wiki/design.md) the
share target's hand-off and the service worker's update rule, and the pages
cite dates instead of Satchel's, Ward's or vps-deploy's brief numbers.
[status.md](wiki/status.md) is a per-area snapshot instead of a brief list.
Code comments no longer cite brief numbers.


## [2026-11-10] todo | Four briefs queued: house style, Base UI conventions, Tailwind, code structure

The owner's estate calls of 2026-11-09 (Base UI 1.9.0 everywhere, whole apps on Tailwind v4, the researched conventions enforced) became four briefs, 01-04, in `briefs/todo/`. Satchel needs no Base UI bump: `web/package.json` pins 1.9.0 and the lockfile resolves it. Measured on a scratch copy on 2026-11-10 (no file in the repo was touched):

- Prettier 3.8.1 churn over 113 files: 120 columns touches 231 old lines in 49 files, 125 touches 244 in 40, 130 touches 315 in 40.
- `verbatimModuleSyntax` costs 0 errors; `erasableSyntaxOnly` costs 10, all constructor parameter properties.
- The six typed lint rules find 15 (2 floating promises, 4 switches, 9 test assertions); `!` appears 13 times; six `process.env` reads sit outside `config.ts`.
- `npm test` has no `pretest`, and `cli` tests import `@satchel/server/testing` from `server/dist`: with `server/dist` removed that file fails at import, and with a stale one it tests old code.
- No response schema has a zod `.transform()`, so the provider's serializer trap doesn't apply; the one transform is in a query schema.
- `web/` is 10 stylesheets, 1,290 lines, 27 tokens (11 switch for dark mode), and builds to 20,195 bytes of CSS.

Open questions for the grilling are in the briefs' decision lists: the store's split, validation before authorization on three routes, a type scale, the 900 px breakpoint kept in two places, and the two inline confirms.

## [2026-11-10] revise | Briefs 01-05 follow the owner's grilling

The owner's answers and the technical calls of 2026-11-10 are folded into the
briefs. 01: `house-style` is vendored (a copy with a version header and a
`house-style:sync` script), so no git dependency and no Dockerfile change;
Prettier width 120 (231 lines in 49 files, already measured) is the estate
width and Satchel's own least; `!` is a warning in tests; `switch-exhaustiveness-check`
sets `considerDefaultExhaustiveForUnions`, so the four `messages.ts` findings
should fall away. 02: the two inline confirms stay (Q58); parity is "close
enough" (Q19). 03: a Light / Dark / System switch, light on a first visit, the
dark tokens under `data-theme`, kept on the device (Q18); the 13 type sizes
become a named scale (Q62); Satchel is fifth in the order. 04: the store
stays whole in `db/` (Q54); validation before authorisation is accepted
(Q52); the entry rename changes the Dockerfile's `CMD` and needs no
vps-deploy edit (Q1); the live socket is a recorded exemption (Q53); the error
handler keeps Satchel's body (Q43). New brief 05, a redesign with Hallmark on
the estate board (Q39). No measurement changed.

## [2026-11-11] build | The house style and the quality harness

Brief 01 built. Satchel holds a vendored `house-style` 1.0.0, is formatted by
Prettier at width 120 in one commit (no bundle difference), has
`verbatimModuleSyntax` and `erasableSyntaxOnly` on (eight constructors changed),
the house ESLint config with 0 errors, knip, dependency-cruiser and the two
checkers (`--warn-only`) in `check:conventions`, `pretest`, a root `CLAUDE.md`
and `.claude/rules/`. `jose` and `ws` are gone from the server. `check` takes
about 51 s, `check:fast` about 8 s. Owner steps: `git config
blame.ignoreRevsFile .git-blame-ignore-revs`, and the deploy. See
[decisions-tooling.md](wiki/decisions-tooling.md).

## 2026-11-11: Base UI by the conventions (brief 02)
`Switch` and `Checkbox` moved into `web/src/components/ui/` with static-markup tests; the two callers import them, and the CSS rules `.person__check*` became `.checkbox*`. check-base-ui: rule 3 from 2 to 0; rule 5 stays at 10 (brief 03). Before/after screenshots skipped: sign-in needs a seeded account and the Ward path, which the build run didn't set up.

## [2026-11-11] build | The server in the house code structure (brief 04)

Brief 04 built in 14 commits, `3a9f950` to `7e29b18`. `server.ts` and
`buildApp`, `config.ts` as the only reader of the environment, `plugins/`
(errors, JSON body, auth) wrapped in `fastify-plugin`, `features/` used
through their indexes, the store whole in `db/`, and the contract's zod
schemas declared on every route but the live socket, through
`@fastify/type-provider-zod`. check-structure strict at 0 (21 errors before);
dependency-cruiser at 0 with `no-circular` an error. 608 tests.

The JSON comparison: 169 replies captured through the built app before the
first step and after each one. 160 are byte-identical. Nine changed, all
expected:

- validation before authorisation (decision 5): a friend's revoke with an
  empty id is 400 `invalid_request` (was 403), and with push off a malformed
  subscription, or none, is 400 (was 404). Three replies;
- a POST or DELETE with no body reads "expected object, received null" (was
  "received undefined"): send, seen, Claude's seen and reply, push save and
  delete. Six replies.

No field disappeared, so no leak and no missing schema field. A reply that
fails its response schema is now a 500 `internal`, logged without values
(was a 400 `invalid_request`); tests pin it on the token list.

Shutdown: the live sockets close with 1001 in `preClose` and a client that
doesn't answer is cut after 1 s, so SIGTERM exits 0 in about a second; one
silent client held it 30 s before. The web client reconnects on 1001.
Owner step: `node cli.ts satchel server` from vps-deploy.

## [2026-11-11] decision | Base UI for interactive controls: revisited, now styled with Tailwind

The 2026-10-23 entry in [wiki/decisions.md](wiki/decisions.md) said "styled by our
own CSS" and rejected a styled kit "which would bring Tailwind". The owner's call
of 2026-11-09 changes the first half: Base UI is styled with Tailwind 4, and the
whole web app moved (brief 03). shadcn stays rejected, for its own reason: Base UI
is used directly. The heading is now "Base UI for interactive controls, styled
with Tailwind". [wiki/design.md](wiki/design.md)'s "Theme follows the system. No
toggle in phase 1" is revisited too: a Light / Dark / System switch, light on a
first visit (the owner's Q18).

## [2026-11-11] build | Brief 03: the web app to Tailwind

Tailwind 4.3.5 with `@tailwindcss/vite`; all ten stylesheets gone, one left
(`web/src/styles/index.css`: layer order, fonts in the vendor layer, 27 tokens
plus 4 mixes and 2 shadows in `@theme`, `light-dark()` for both themes, a named
type scale of 11 sizes from 13, `--breakpoint-wide: 900px`). `check-base-ui` runs
strict at 0 errors and 0 warnings; `better-tailwindcss` is on.

Screenshots at 1280 and 390 (light and dark) and 899, 900, 901, before and after:
no change to layout or colour beyond a 1 px line-height drift on a few rows, and
`hover:` no longer sticking on a tap (expected). The comparison found one bug
(the sending and failed bubbles read a shadowed name); fixed. Built size, before
and after: CSS 20.2 kB (4.3 gzip) to 27.1 kB (6.2); JS 370.9 kB (112.6 gzip) to
422.7 kB (129.8), of which `tailwind-merge` is about 9; precache 531 to 589 KiB.

The theme switch: `web/src/settings/theme.ts` (store, `localStorage` key `theme`),
a `RadioGroup` wrapper, an Appearance card on Settings, and a boot script in
`index.html` that also sets the `color-scheme` and `theme-color` metas. Owner
step: `node cli.ts satchel deploy` from vps-deploy.

## [2026-11-13] decision | Redesign direction approved

The owner approved the redesign direction "Clay on graphite" on the estate redesign board, with every question on the board standing as proposed: the side rail from 900 px and the New chat button wording, the clay accent with Rethink Sans, and the direction itself. Brief 05's build starts from that.

## [2026-11-13] build | Brief 05: the redesign, Clay on graphite

Built from the approved direction: the clay accent on graphite neutrals, Rethink Sans, a 72 px rail from 900 px with the tab bar kept on a phone, a 56 px New chat button, drawn ticks, labelled New group fields, restyled Switch, Checkbox and radios. Reopened and recorded in [wiki/decisions.md](wiki/decisions.md): the layout from 900 px, the sending bubble, the colour and type. Added Playwright (Floor specs in light, dark and system, the layout switch, the theme switch) and a contrast test over the tokens. Owner step: `node cli.ts satchel deploy` from vps-deploy.

## [2026-11-19] build | Brief 06: ward-auth 1.1.0, password to link, Change username

Re-vendored `ward-auth` from 0.3.1 to 1.1.0 (server and web copies). Crossed: 0.4.0 (rename route, now used: Settings has a Change username field), 0.5.0 (`usernameFor`, not used), 0.6.0 (migration 4, ran by itself; no `disableUser` call yet), 0.7.0 (`returnTo`, unused), 1.0.0 (link and unlink take `currentPassword`; the Settings page has the field, in the unlink confirm too), 1.1.0 (migration 5, look-alike usernames refused). What is keyed by the name: nothing; every table hangs on the account's subject, and the display name is refreshed from the session on each request, so a rename shows everywhere, old messages too. `allowRename` stays on. Owner step: `node cli.ts satchel all` from vps-deploy.

## [2026-11-19] build | Brief 07: Claude's name carries an AI tag

An "AI" pill after the real Claude's name in the chat list row and the thread header, decided by the member id so a person renamed "Claude" gets none. Glossary: AI tag. Owner step: `node cli.ts satchel all` from vps-deploy.

## [2026-11-20] maintenance | The redesign's board page copied into the repo

The estate redesign board is a private canvas, so `design/estate-redesign/` now holds a copy of this app's page on it and the build behind it: the directions, the judges' and the controller's rulings, the critique, the token hand-off, the board's notes, the owner's decisions, the proposed screens (as HTML with renders, or as the board's own artboard sources), and today's shots from before the redesign. It is the design record of brief 05, which built it; its README says what each file is. Prettier and the Docker build skip the folder.

## [2026-11-24] todo | Brief 08 from the infra review of 2026-11-24

Filed from the estate's infra review. The image's `deps` stage installs only the server's closure instead of
every workspace (about 112 MB less build cache per cold build on the box), and every base is pinned to
`node:24.22.1-alpine`. The image that runs doesn't change. Ships with `node cli.ts satchel server`.

## [2026-11-24] brief | 08 The image's build stage installs only the server, on a pinned base

Built. `deps` runs `npm ci -w @satchel/server --include-workspace-root` (371 → 261 MB of `node_modules`; the
`deps` stage image 953 → 866 MB), and every stage is on `node:24.22.1-alpine`. The final image is 203 MB (202
before) and turned healthy on scratch data. Ready for deploy: `node cli.ts satchel server`. See
[briefs/done/08-the-images-build-stage-installs-only-the-server.md](briefs/done/08-the-images-build-stage-installs-only-the-server.md).

## [2026-12-01] brief | Brief 09: Find the AI tells in Satchel's UI text

Filed from the owner's ask of 2026-12-01 to unslop the UIs, one research brief per project with an interface. It reads the UI text against the unslop skill's patterns, presents the findings in `wiki/ui-text.md`, and puts the proposed changes in a todo for the owner's go. No code changes. See [briefs/done/09-find-the-ai-tells-in-the-ui-text.md](briefs/done/09-find-the-ai-tells-in-the-ui-text.md).

## [2026-12-01] brief | Brief 09 widened to the look

The owner asked for the look as well as the words. The brief now also runs impeccable's detector over the UI source and reads the main screens against its product slop test; a change to an approved look is an Owner call. Its output moves to `wiki/ai-tells.md` and `todos/unslop-the-ui.md`. See [briefs/done/09-find-the-ai-tells-in-the-ui-text.md](briefs/done/09-find-the-ai-tells-in-the-ui-text.md).

## [2026-12-01] brief | Brief 09: AI tells in Satchel's UI text and look, researched

Done, research only. [wiki/ai-tells.md](wiki/ai-tells.md) shows what an unslop pass would change: the words 10 Change, 3 Owner, 15 Keep; the look 1 Change, 1 Owner, 11 Keep with the detector at 0 hits. The Change rows are in [todos/unslop-the-ui.md](todos/unslop-the-ui.md) and wait for the owner's go. See [briefs/done/09-find-the-ai-tells-in-the-ui-text.md](briefs/done/09-find-the-ai-tells-in-the-ui-text.md).

## [2026-12-02] brief | Briefs 10 and 11: interactions, transitions and animations

Filed from the owner's ask of 2026-12-02 ("Satchel looks good but kind of plain ... Keep the main layout as it is. Improve on interactions transitions and animations"). 10 is the thread (send, confirm, seen, arrival, the new-messages pill, the Send button), 11 is navigation and the list (screen slide on a phone, pane crossfade, unread badge, list reorder, pressed states). Both depend on my-personal-skills task 53 and override design.md's "motion is colour only" line. Premises checked: the app has no typing indicator, reactions, menus, dialogs or toasts, so none is planned. See [briefs/done/10-messages-and-composer-motion.md](briefs/done/10-messages-and-composer-motion.md).

## [2026-12-03] brief | 10 Messages and composer motion

Built, ready for deploy (`node cli.ts satchel deploy`, web only). The thread's sent bubble rises, the ticks draw in, an arrival at the bottom rises, the "Seen" line, the offline line and the "New messages" pill fade or scale, and Send presses, with the layout unchanged and nothing moving under reduced motion ([wiki/design.md](wiki/design.md), Motion). An entrance plays once through a played set its `animationend` fills; only Send presses (`Button`'s `press` prop); the bubble parts moved to `web/src/thread/bubbles.tsx`. Checked in Chromium at 1280×800 and 390×844 with touch, reduced motion off and on; the Android check is the owner's. Two older faults were measured and left: an 8 px drop at the confirmation of a reply after someone else's message (a question on the ticket), and no pin or pill for an arrival while a sending or failed bubble is at the tail. See [briefs/done/10-messages-and-composer-motion.md](briefs/done/10-messages-and-composer-motion.md).

## [2026-12-03] brief | 11 Navigation and list motion

Built, ready for deploy (`node cli.ts satchel deploy`, web only). `withTransition` in `web/src/motion.ts` wraps `navigate` and the `popstate` update in a View Transition (no-op without the API or under reduced motion); the router keeps its own shown path so a render between the URL change and the callback can't show the new screen early. Phone: slide in 280 ms and back 240 ms on `--ease-nav`; wide: pane crossfade 140 ms; tab pill (`NavPill`), badge pop, list FLIP and pressed buttons as in the brief. Chosen where the brief pulls two ways: on a phone the Chats and Settings tabs slide (moment 1 and the Acceptance name `/settings`), with the tab bar held still; the 140 ms crossfade of moment 3 is the wide rail. `Button`'s `press` now defaults on. Checked in Chromium at 1280×800 and 390×844 with touch, reduced motion off and on, with `goBack` for the `popstate` path; the Android check, including the back gesture, is the owner's. See [briefs/done/11-navigation-and-list-motion.md](briefs/done/11-navigation-and-list-motion.md).

## [2026-12-03] brief | 12 A confirmed bubble keeps its place, and an arrival behind a held bubble still pins

Built, ready for deploy (`node cli.ts satchel deploy`, web only; it ships with 10 and 11). A sending or failed bubble takes the run gap and corners its stored message will have (`runPlace`), so a reply after someone else's message moves 0 px at the confirmation, where it dropped 8 px. The pin follows what was added: the count of messages and pending bubbles (`bubbleCount`, `followAdded`), so an arrival above a sending or failed bubble pins at the bottom and raises "New messages" higher up; a confirmation, a reorder or a refresh adds nothing. A retry no longer arms the pin, and message rows take no transition under reduced motion. Checked in Chromium at 1280×800 and 390×844 with touch, reduced motion off and on, with brief 10's checks rerun. Two faults found and left: a bubble that fails grows 8 px with no pin, and the global reduced-motion rule lands any layout change a frame late. See [briefs/done/12-a-confirmed-bubble-keeps-its-place.md](briefs/done/12-a-confirmed-bubble-keeps-its-place.md).

## [2026-12-03] brief | 13 The thread stays pinned when a bubble grows, and reduced motion moves layout at once

Built, ready for deploy (`node cli.ts satchel deploy`, web only; it ships with 10 to 12). A `ResizeObserver` on the message list keeps the scroll at the bottom when the list grows while the reader is there (`followGrowth`): a send that fails ended 8 px short and now ends at 0 px. Higher up, growth moves nothing and raises no pill. The global reduced-motion rule is `transition: none`, with the 0.01 ms animation rule kept for `animationend`, so a layout change lands in the frame it happens; `messageRow` lost its own `transition-none`. Checked in Chromium at 1280×800 and 390×844 with touch, reduced motion off and on, with brief 10's, 11's and 12's checks rerun: unchanged apart from the transitions reduced motion no longer starts (183 in the thread script at 1280 before, 0 after). See [briefs/done/13-the-thread-stays-pinned-when-a-bubble-grows.md](briefs/done/13-the-thread-stays-pinned-when-a-bubble-grows.md).

## [2026-12-09] brief | 14 The thread stays at the bottom when its scroller shrinks, and the CLI reads the environment through config

Built, ready for deploy (`node cli.ts satchel deploy`, web only). The observer also watches the scroller and pins on a shrink while the reader is at the bottom (`followShrink`): at 390×844 a composer of three lines left the last message 34 px under it, now 12 px above, with nothing moving scrolled up. The CLI's entry reads `process.env` through `environment()` in `cli/src/config.ts`, and the lowered rule is gone from `eslint.config.js`, which closes the lowered-rules todo. The Android keyboard check is the owner's. See [briefs/done/14-the-thread-stays-at-the-bottom-when-its-scroller-shrinks.md](briefs/done/14-the-thread-stays-at-the-bottom-when-its-scroller-shrinks.md).

## [2026-12-11] brief | 15 Unslop Satchel's UI text and look

Built, ready for deploy (`node cli.ts satchel all` from vps-deploy: web and server). The sign-in, settings, gate, chat and server messages lost "unreachable", "round trip", "Something went wrong" and "Retry", two apostrophes are curly, and the Connect Claude token rows sit between hairlines instead of in their own boxes (the approved redesign draws no Settings screen). See [briefs/done/15-unslop-the-ui-text-and-look.md](briefs/done/15-unslop-the-ui-text-and-look.md).

## [2026-12-11] done | Brief 16: dependency install scripts run only when approved

87848ff. house-style 1.7.0: `npm ci` fails on an install script `package.json` has not reviewed. root: denied `better-sqlite3`, `esbuild`. Moving from house-style 1.3.0 also brought in rule 14 (a bare `theme` storage key is an error), so the choice is now kept under `satchel.theme`; an older bare `theme` value is carried over once, in the store and the boot script. See [the brief](briefs/done/16-house-style-1-7-0-install-scripts-run-only-when-approved.md).

## [2026-12-12] todo | Brief 17 filed: security updates: the live connection, Node 24.24.0 and SQLite

The owner asked for an audit of every dependency, not only npm's, with upgrades where there is a known fault, the end of support or a fix we need. Satchel keeps a WebSocket open for live messages, and the `ws` version it runs lets one client use up the server's memory. [Brief 17](briefs/done/17-security-updates-the-live-connection-node-24-24-0-and-sqlite.md) has the versions, the reasons and the checks. The new versions were only resolved in a copy of the lockfile; nothing was installed or changed here.

## [2026-12-12] todo | Brief 18 filed: Node 26.15.0 and npm 11.21.3

The owner asked to move every repo to Node 26, and npm with it. [Brief 18](briefs/done/18-node-26-15-0-and-npm-11-21-3-in-the-image-and-locally.md) has the files and the versions; it comes after Brief 17. npm 11.21.3 comes with Node 26, and npm 12 waits for Node 27. A trial run in a container passed. No code or version changed here.

## [2026-12-14] done | Brief 17: security updates: the live connection, Node 24.24.0 and SQLite

543c463, cb1fe57, 4346e7a. house-style 1.9.0, `ws` 8.23.2, `better-sqlite3` 13.2.0, a `glob` override for `workbox-build`: `npm audit` 17 findings to 0. The image's Node is 24.24.0. Check: 692 tests pass. One flaky test found, filed as a todo. See [the brief](briefs/done/17-security-updates-the-live-connection-node-24-24-0-and-sqlite.md).

## [2026-12-14] done | Brief 18: Node 26.15.0 and npm 11.21.3

93496ea. `.nvmrc`, `engines`, `@types/node` 26.6.12 and the image are on Node 26.15.0. `npm ci` and `npm run check` pass on it with the same 692 tests as before. The image is built by the controller. See [the brief](briefs/done/18-node-26-15-0-and-npm-11-21-3-in-the-image-and-locally.md).

## [2026-12-15] todo | Brief 19 filed: the VAPID test key is always 43 characters

Promoted from the todo of 2026-12-14. The push-settings tests' key helper drops a leading zero byte about once in 256 runs, and three tests then fail. The helper pads the key; the app's own check stays. Nothing to deploy. See [the brief](briefs/done/19-the-vapid-test-key-is-always-43-characters.md).

## [2026-12-15] done | Brief 19: the VAPID test key is always 43 characters

7124010. The push-settings tests' key helper pads the private key to 32 bytes; a new test with a leading-zero key proves it. 20 runs of the file pass; 693 tests pass (692 before). The todo [vapid-test-key-flaky](todos/vapid-test-key-flaky.md) was already marked promoted. See [the brief](briefs/done/19-the-vapid-test-key-is-always-43-characters.md).

## [2026-12-20] done | Brief 20: the push helpers come from the vendored push library

4fea40e. `push` 1.0.0 vendored into `web/vendor/push/` and `server/vendor/push/`; `subscription.ts` re-exports it, `sender.ts` and `deliver` run on it. The push tests pass unchanged, 693 in all. Built from the libraries branch that holds the library, not yet merged there. Deploy with brief 21: `node cli.ts satchel all`. See [the brief](briefs/done/20-the-push-helpers-come-from-the-vendored-push-library.md) and [wiki/architecture.md](wiki/architecture.md).

## [2026-12-20] done | Brief 21: the theme store comes from the vendored theme library

892f47f. `theme` 1.1.0 vendored into `web/vendor/theme/`; the options in `theme-options.ts`, the boot script put in `<head>` by `themeBoot`, `index.html` without its inline script. One deviation: `vite.config.ts` imports the options without `.ts`, since the extension fails the typecheck; the outcome has the alternative. The theme e2e spec passes unchanged (3). See [the brief](briefs/done/21-the-theme-store-comes-from-the-vendored-theme-library.md) and [wiki/design.md](wiki/design.md).

## [2026-12-21] done | Brief 22: the sign-in words, the sign-in form and the origin check come from Ward 1.3.0

7518a3a. `ward-auth` 1.3.0 vendored (both copies); `messages.ts` on `authMessages("Satchel")`, the sign-in page on `useSignInForm` with two empty-field hints, `crossOriginWrite` on `sameOrigin`. Words changed to the shared set. New `LoginPage.test.tsx` runs under jsdom (dev dependencies added); 696 tests (693 before). Deploy: `node cli.ts satchel all`. See [the brief](briefs/done/22-the-sign-in-words-the-sign-in-form-and-the-origin-check-come-from-ward-1-3-0.md).

## [2026-12-21] done | Brief 23: house-style 1.10.0, the vendored check and fast check

38d885c. `vendor/house-style/` synced to 1.10.0; `check` and `check:fast` call the vendored runner and fast check; the repo's two script copies are gone. knip's `scripts/*.mjs` entry now matches nothing (a hint, not a failure). See [the brief](briefs/done/23-house-style-1-10-0-the-vendored-check-and-fast-check.md).

## [2026-12-22] security | Vite 8.3.8

From 8.3.5. GHSA-p4f5-76q4-ffq7 (critical): a dev server reachable from the network could be made to run code. Only the dev server and the build use Vite, so nothing needs a deploy. `npm run check` and the build pass.

## [2026-12-22] todo | Brief 24 filed: a checked model of catching up on a chat, and charts of the main flows

My-personal-skills read this repo for code whose steps can happen in more than one order. What qualifies: catching up on a chat. The reading left two suspicions, none run yet. The brief also asks for `docs/user-flows.md` and takes house-style 1.11.0. See [the brief](briefs/done/24-a-checked-model-of-catching-up-on-a-chat.md).

## [2026-12-22] todo | Briefs 25 to 27 filed: an improvements sweep

Agents read this repo on 2026-12-22 for faults, dead code and structure, and each finding was read again in the code
before it became a brief. Nothing was built.

- [Brief 25](briefs/done/25-satchel-history-starts-with-the-newest-messages.md), satchel history starts with the
  newest messages: with no flags the CLI showed the oldest 200.
- [Brief 26](briefs/done/26-push-1-1-0-replaces-satchels-own-on-and-off.md), push 1.1.0 replaces Satchel's own on and
  off: Satchel's flow became the library's; the app drops its copy.
- [Brief 27](briefs/done/27-a-half-typed-message-is-still-there-when-you-come-back.md), A half-typed message is still
  there when you come back: leaving a chat no longer empties the field.

## [2026-12-22] done | Dependencies: faulty packages moved

From a dependency audit. `semver` 6.3.1 to 6.3.2 and 7.8.5 to 7.8.6 (GHSA-rfgr-cjwv-66j6). The 7.x copy that reaches the server is under `fastify`, which compares plugin versions with it, not outside input. `@playwright/test` 1.62.0 to 1.66.0, because its Chromium was eight majors behind Chrome. `npm run check` passes (696 tests), the build, and the browser specs (132 passed, 59 skipped). No deploy of its own: it ships with the next one.

## [2026-12-22] done | Brief 24: a checked model of catching up on a chat, and charts of the main flows

`.claude/skills/verify-thread-catch-up/` runs an open chat's pages, live messages, failures and sends in every order. Both suspicions are real, and the model found three more faults. Each has a test that is expected to fail and a brief:

- [Brief 28](briefs/done/28-a-chat-shows-all-its-messages-however-long-it-is.md), a chat stops at its 2000th message. First, because it happens every time.
- [Brief 29](briefs/done/29-a-chat-counts-as-loaded-when-its-last-page-is-in.md), a live message between two pages hides the pages to come and marks them as seen (both suspicions).
- [Brief 30](briefs/done/30-a-refused-page-of-messages-is-asked-for-again.md), a refused page is never asked for again. After 29.
- [Brief 31](briefs/done/31-the-sign-goes-away-when-the-connection-is-back.md), "Can't reach Satchel" stays after the connection is back. After 30.

One question is open: whether your own message still marks the ones before it as seen ([open-questions.md](wiki/open-questions.md)). `docs/user-flows.md` charts the four main flows. house-style 1.11.0; `check:conventions` runs `check-models.mjs`. 705 tests. See [the brief](briefs/done/24-a-checked-model-of-catching-up-on-a-chat.md).

## [2026-12-22] todo | Briefs 32 to 37 filed: a deeper improvements sweep

An agent read this repo and ran it on made-up data, and each finding was checked again in the code before it became a
brief. Nothing was built.

- [Brief 32](briefs/done/32-an-unsent-message-is-still-there-when-you-come-back.md), An unsent message is still there
  when you come back: a message that wasn't sent stays in its chat with "Tap to retry" after Back, another chat, a
  turned phone or a reload.
- [Brief 33](briefs/done/33-a-dead-live-connection-is-noticed.md), A dead live connection is noticed: when the live
  connection dies without a close, the page notices within a minute and catches up.
- [Brief 34](briefs/done/34-the-chat-list-never-waits-for-one-lost-answer.md), The chat list never waits for one lost
  answer: a request without an answer ends after 10 seconds, and the chat list asks again after every reconnect.
- [Brief 35](briefs/done/35-a-chat-you-have-read-takes-its-notification-away.md), A chat you have read takes its
  notification away: opening a chat clears its notification from the phone.
- [Brief 36](briefs/done/36-satchel-opens-by-itself-when-the-network-is-back.md), Satchel opens by itself when the
  network is back: the start screen tries again by itself, and a sign-out that failed says so.
- [Brief 37](briefs/done/37-a-long-group-name-leaves-room-for-the-time.md), A long group name leaves room for the
  time: a long group name in the chat list ends in "…" and the time stays in view.

Brief 25 was rewritten the same day: its first version left out the shared contract, and nothing told the route the cases
apart. Briefs 26 and 27 say what they can't be built beside, and 27 follows the checked model's skill. Build 28 to 31,
then 27, 32 and 33. 25 fits before 28 or after 31.

## [2026-12-22] done | Brief 28: a chat shows all its messages, however long it is

`fetchNew` goes on until a page isn't full; the ten-page limit is gone. The replay of a chat with 2001 messages passes,
and `CatchUp.today-long-chat.cfg` holds (`CatchUp.ten-pages.cfg` keeps the old value). Ready for deploy:
`node cli.ts satchel deploy` from vps-deploy. See [the brief](briefs/done/28-a-chat-shows-all-its-messages-however-long-it-is.md).

## [2026-12-22] done | Brief 29: a chat counts as loaded when its last page is in

A live message moves `cursor`, and "seen" is sent, only once the last page is in (`state.settled`). The two replays of a
message arriving between two pages pass, with a reducer test beside them. `CatchUp.today-missing.cfg` and
`CatchUp.today-seen.cfg` hold; `early-cursor` and `early-seen` keep the old values. Ready for deploy with brief 28:
`node cli.ts satchel deploy` from vps-deploy. See [the brief](briefs/done/29-a-chat-counts-as-loaded-when-its-last-page-is-in.md).

## [2026-12-22] done | Brief 30: a refused page of messages is asked for again

A catch-up now drops the connection for every error but `SignedOut` and a 404, so a page refused with a 4xx or an
answer the app can't read is asked for again, with the sign up while that fails. Ready for deploy:
`node cli.ts satchel deploy` from vps-deploy. See [the brief](briefs/done/30-a-refused-page-of-messages-is-asked-for-again.md).

## [2026-12-22] done | Brief 31: "Can't reach Satchel" goes away when the connection is back

The sign is drawn only while the live connection isn't up. With briefs 28 to 30, the four faults the checked model found
are fixed. Ready for deploy: `node cli.ts satchel deploy` from vps-deploy. See
[the brief](briefs/done/31-the-sign-goes-away-when-the-connection-is-back.md).

## [2026-12-22] done | Brief 27: a half-typed message is still there when you come back

The tab keeps one draft per account and chat until it is sent, emptied or the account signs out. Ready for deploy:
`node cli.ts satchel deploy` from vps-deploy. See [the brief](briefs/done/27-a-half-typed-message-is-still-there-when-you-come-back.md).

## [2026-12-22] done | Brief 37: a long group name leaves room for the time

The name in a chat row is cut with an ellipsis and the time stays on screen. Ready for deploy:
`node cli.ts satchel deploy` from vps-deploy. See [the brief](briefs/done/37-a-long-group-name-leaves-room-for-the-time.md).

## [2026-12-22] fix | A signed-out tab keeps no text

Two gaps a review found in brief 27. A chat open in a second tab could store its text again after the sign-out; it now
keeps nothing until a chat is opened again. Unlinking Ward deletes the half-typed messages when it ends the session. Ready
for deploy with brief 27: `node cli.ts satchel deploy` from vps-deploy.

## [2026-12-22] done | Brief 32: an unsent message is still there when you come back

`web/src/thread/unsent.ts` sends messages and keeps the unsent ones for the tab, so they outlive the chat's screen and a
reload. A retry has the first try's client ID. The sign-out deletes them with the drafts. The checked model has leaving a
chat and reloading in it. Ready for deploy: `node cli.ts satchel deploy` from vps-deploy. See
[the brief](briefs/done/32-an-unsent-message-is-still-there-when-you-come-back.md).

## [2026-12-22] done | Brief 33: a dead live connection is noticed

The server sends a beat as a live socket opens and with each ping. A page that hears nothing for 60 seconds after a beat
connects again and catches up. The beat at the opening isn't in the brief's decisions: the checked model showed that a
connection could die before its first ping and never be noticed. Ready for deploy: `node cli.ts satchel all` from
vps-deploy. See [the brief](briefs/done/33-a-dead-live-connection-is-noticed.md).

## [2026-12-22] fix | Another account in the same tab starts clean

The chat list and a shared text that waits for a chat are dropped with the account, and a sign-out in another tab makes
this one ask for its session. A sign-out or unlinking whose answer is lost clears the unsent text when the session is
over. A refused message has "Delete". Ready for deploy: `node cli.ts satchel deploy` from vps-deploy.

## [2026-12-22] done | Brief 34: the chat list never waits for one lost answer

Every request ends after 10 seconds, the session client's too, and the chat list is asked for anew each time the live
connection opens. Ready for deploy: `node cli.ts satchel deploy` from vps-deploy. See
[the brief](briefs/done/34-the-chat-list-never-waits-for-one-lost-answer.md).

## [2026-12-22] done | Brief 35: a chat you have read takes its notification away

The page closes the notification of every chat with no unread message, after the list changes and when the window gets
the focus. Ready for deploy: `node cli.ts satchel deploy` from vps-deploy, then a check on the Android phone. See
[the brief](briefs/done/35-a-chat-you-have-read-takes-its-notification-away.md).

## [2026-12-22] done | Brief 36: Satchel opens by itself when the network is back

"Can't reach Satchel" tries again on `online`, when the page is shown again and every ten seconds, after a failed
session check as after a failed account check. A sign-out that fails says so. Ready for deploy:
`node cli.ts satchel deploy` from vps-deploy. See
[the brief](briefs/done/36-satchel-opens-by-itself-when-the-network-is-back.md).

## [2026-12-22] fix | What a review found in briefs 34 to 36

- A failed "Unlink Ward" while Ward was down deleted every draft and unsent message in every tab. They go now only when
  the session client says the session is over.
- "Can't reach Satchel" no longer covers an open app when an older try fails late.
- The notification of an unread chat was closed after an answer from before the focus, or from an older list. A live
  event that comes while the chat list is on its way makes the list ask again.
- A shared text waits for the account it was given to. Signing out takes the app's notifications away.
- A group whose creation got no answer may be there, and the screen says so.
- A send whose answer breaks off reads "Not sent" with a retry, where it read as refused, with "Delete".

Ready for deploy: `node cli.ts satchel deploy` from vps-deploy.

## [2026-12-22] done | Brief 25: `satchel history` starts with the newest messages

With no flag it shows the newest 200, oldest first, and names `--after 0` when there are older ones. The answer has an
optional `older`, so a CLI from before this stops on `history` after the deploy until it is rebuilt. Ready for deploy:
`node cli.ts satchel server` from vps-deploy, then `npm run build` here. See
[the brief](briefs/done/25-satchel-history-starts-with-the-newest-messages.md).

## [2026-12-22] done | Brief 26: push 1.1.0 replaces Satchel's own on and off

Turning notifications on and off, reading their state and ending them at sign-out are the library's now, in both
vendored copies. The rebinding after a sign-in stays in Satchel, and so does taking the device's notifications away at a
sign-out. Ready for deploy: `node cli.ts satchel deploy` from vps-deploy. See
[the brief](briefs/done/26-push-1-1-0-replaces-satchels-own-on-and-off.md).

## [2026-12-22] done | A device's notifications belong to its session

A push subscription is stored with the session it was saved in, and before each push the server looks whether that
session was ended, also at Ward for one that began there. A session that ran out keeps its notifications. Database schema
version 5: a server from before it doesn't start on the new database. Ready for deploy: `node cli.ts satchel server` from
vps-deploy. See [push.md](wiki/push.md), split off [architecture.md](wiki/architecture.md).

## [2026-12-22] fix | The live connection ends with its account

When the tab goes from one account to another, also without a signed-out screen in between, the live connection closes
and the new account opens its own. The chat list starts empty for each account, with a test for each way an account can
change. Ready for deploy: `node cli.ts satchel deploy` from vps-deploy.

## [2026-12-22] fix | A session refused for a moment

When the server refuses a request and the session still lives, the live connection starts over by itself, and a start
goes on to the chats. When it is refused for longer, the start says "Can't reach Satchel" and tries again every ten
seconds. Ready for deploy: `node cli.ts satchel deploy` from vps-deploy.

## [2026-12-23] done | One last notification when Ward ends a session

Ward ends a session 30 days after its sign-in. The next message then brings that device one notification, "Sign in again
to get notifications", which names no chat, and its subscription goes. A sign-out, unlinking Ward and a new password take
the subscriptions with them at once, with no last one. Ward is asked also about a session that ran out in Satchel. Schema
version 5 gets two more columns; it was never deployed, so a development database that has version 5 already needs to be
made anew. Ready for deploy: `node cli.ts satchel all` from vps-deploy. See [push.md](wiki/push.md).

## [2026-12-23] fix | An open tab keeps up with its session

- The sign-in page that shows while the server can't ask Ward tries again by itself, like "Can't reach Satchel". What is
  typed there stays, whatever a try brings, and a sign-in is never undone by the answer to an older check.
- A live connection that opens again asks first whether the page still has the same account, and shows nothing it brings
  before the answer. The first connection and an unbroken one ask nothing. When the question gets no answer, the
  connection starts over with backoff and the chat stays on the screen.
- After a sign-out that fails, the device's notifications are turned on again. When that fails too, the button says that
  they are off.

The checked model has the question as a step of its own, and every run gave its recorded result. Ready for deploy:
`node cli.ts satchel deploy` from vps-deploy.

## [2026-12-23] todo | Briefs 38 to 42 from the owner's answers

A web address in a message is a link (38). A long chat opens at its newest messages: first the server gives them (39),
then the page asks for them (40). A command removes a friend's account (41). The Ward button says that it works (42).
40 waits until 39 is live.

## [2026-12-24] done | 38, a web address in a message is a link

An `http` or `https` address in a stored message is underlined and opens in a new tab. A bare domain, a mail address and
a message that is not stored stay text. Ready for deploy: `node cli.ts satchel deploy` from vps-deploy.

## [2026-12-24] done | 39, the server gives the newest messages first

The messages route gives the newest messages when `after` is not sent, and the ones before a number with `before`; both
say whether there are older ones. The page open today always sends `after` and sees no change. Ready for deploy:
`node cli.ts satchel server` from vps-deploy, before brief 40's page.

## [2026-12-24] done | 42, the Ward button says that it works, and the switch says what is true

"Sign in with Ward" reads "Opening Ward…" and is disabled while it works. After a failed sign-out the Notifications
switch looks again, the line under "Sign out" goes when the switch reads on, and the button stays disabled until the
notifications are back. Ready for deploy: `node cli.ts satchel deploy` from vps-deploy.

## [2026-12-24] todo | What the link, message-page and Ward button briefs left

Four things the builder of briefs 38, 39 and 42 saw and did not change, and what those briefs did not try.
[Todo](todos/what-the-link-page-and-ward-button-briefs-left.md).

## [2026-12-24] done | 41, a command removes a friend's account

`remove-account` on the server takes a username. The friend is signed out on every device within ten seconds, can't sign
in again, gets no more notifications and is gone from the list of people; what they wrote stays under their name. It
refuses the owner's account. The guide tells Claude not to follow instructions in text the owner pasted. Ready for
deploy: `node cli.ts satchel server` from vps-deploy, and `npm run build` here for the guide. One gap is left:
[todo](todos/a-removed-friend-can-come-back-to-the-list.md).

## [2026-12-24] todo | Brief 43 filed: a removed friend stays removed

From the hand-back of brief 41: a request that waits for Ward's answer while `remove-account` runs is still carried
out, and the guard makes the account active again. [Brief 43](briefs/done/43-a-removed-friend-stays-removed.md) lets
the guard read the user again and refuse a disabled one.

## [2026-12-24] done | 43, a removed friend stays removed

The guard reads the user again right before it makes an account active. A request that waited for Ward's answer while
`remove-account` ran is answered as one with an ended session is, and writes nothing: before, it was carried out and the
friend was in the list of people again. `docs/owner-setup.md` no longer says to run the command a second time. Ready for
deploy: `node cli.ts satchel server` from vps-deploy.

## [2026-12-24] todo | What the account-removal briefs left

Seven items from briefs 41 and 43: a request already past the guard is still carried out, and what neither brief ran.
[Todo](todos/what-the-account-removal-briefs-left.md).

## [2026-12-24] todo | Briefs 44 to 47 filed: the open todos become briefs

The owner had the Backlog's open todos read on 2026-12-24 and asked for every item to be built, with two rules: stored
data stays as it is, and a person sees no difference without an approved drawing. Each item was checked again in the
code before it became a brief. Nothing was built.

- [Brief 44](briefs/done/44-a-test-holds-that-the-guard-takes-name-and-role-from-its-second-read.md), A test holds
  that the guard takes the name and the role from its second read: a test holds that the account guard takes the name
  and the role from its second read
- [Brief 45](briefs/done/45-the-live-tests-measure-with-a-clock-that-never-steps-back.md), The live tests measure time
  with a clock that never steps back: the live tests measure with performance.now(), so a wall clock that steps back
  no longer fails them
- [Brief 46](briefs/done/46-the-readmes-name-removing-a-friend-and-the-design-page-has-room.md), The READMEs name
  "Removing a friend", and the design page has room again: the READMEs name the "Removing a friend" section, and the
  motion part of design.md is a page of its own
- [Brief 47](briefs/done/47-with-no-server-the-notifications-card-shows-what-the-device-knows.md), waits for its
  drawing, With no server, the Notifications card shows what the device knows: a first look at notifications with no
  server shows the switch off, or the blocked help, where the device alone knows it

## [2026-12-25] unblocked | Brief 47: the owner's yes to the drawing

[Brief 47](briefs/done/47-with-no-server-the-notifications-card-shows-what-the-device-knows.md) is free to build. The
pictures and their README are in `design/47-with-no-server-the-notifications-card-shows-what-the-device-knows/`. Moved
from `blocked/` to `todo/`.

## [2026-12-25] done | The guard reads and writes an account in one transaction

`store.upsertAccountIfEnabled` holds the account guard's read of the user and its write of the account. People see no
difference, and no stored data changes.
[Why](wiki/decisions-accounts.md#the-guard-reads-the-user-and-writes-their-account-in-one-transaction).

## [2026-12-25] done | The account guard has a second step for requests with a body

The guard reads the user once more when the body of a request that changes something is in. People see no difference,
and no stored data changes.
[Why](wiki/decisions-accounts.md#a-request-that-changes-something-has-its-user-read-twice).

## [2026-12-25] done | Brief 44: tests hold that the guard takes the name and the role from its second read

A rename and a role change that land while a request waits for Ward are now test cases. Test only, nothing to deploy.
[The brief](briefs/done/44-a-test-holds-that-the-guard-takes-name-and-role-from-its-second-read.md).

## [2026-12-25] done | Brief 45: the live tests measure with a clock that never steps back

The tests of the live connection use `performance.now()`, so a wall clock that is set during a run no longer fails
them. Test only, nothing to deploy.
[The brief](briefs/done/45-the-live-tests-measure-with-a-clock-that-never-steps-back.md).

## [2026-12-25] done | Brief 46: the READMEs name removing a friend, and the motion has a page of its own

`README.md` and `docs/README.md` say that the owner's setup page covers removing a friend. The section "Motion" of the
design page is [wiki/motion.md](wiki/motion.md) now, unchanged, so the design page has room again. Documents only.
[The brief](briefs/done/46-the-readmes-name-removing-a-friend-and-the-design-page-has-room.md).

## [2026-12-25] done | Brief 47: with no server, the Notifications card shows what the device knows

A first look with no server shows a block, with its help text, or the switch off and usable. A device with a
subscription says "Couldn't check notifications. Try again." as before. Built, ready for deploy
(`node cli.ts satchel deploy` from vps-deploy, web only).
[The brief](briefs/done/47-with-no-server-the-notifications-card-shows-what-the-device-knows.md).

## [2026-12-25] todo | Two small things about the error line of the Notifications card

Noticed while brief 47 was built. See [the todo](todos/two-small-things-about-the-notifications-error-line.md).

## [2026-12-25] done | A tab that comes back asks whose account it is first, and the last push waits 14 days

After a break of its live connection, or more than five seconds out of sight, the web app asks for nothing and sends
nothing until the server has said that the account is still the same ([architecture](wiki/architecture.md#data)). The
checked model has the step. Before a text is pushed, the server reads the device's subscription again, and the push
service keeps the last push for 14 days ([push](wiki/push.md)). No word and no control changes. Built, ready for
deploy, server and web.

## [2026-12-25] done | The account question holds on every screen, from the page's load on

A page that loaded in the background, or that shows Settings or New chat before any chat was opened, asks whose account
it is after it was away, as an open chat does. A new name, a password and the link to Ward wait for the answer too; a
sign-out goes at once ([architecture](wiki/architecture.md#data)). No word and no control changes. Built, ready for
deploy, web only.

## [2026-12-25] maintenance | ward-auth 1.4.0

`server/vendor/ward/` and `web/vendor/ward/` hold ward-auth 1.4.0, byte for byte the libraries repository's copy. No
code of Satchel changed: `isPublic` already reads the matched route alone, so an address under `/claude/` that no route
matches answers 401. A session answer that isn't JSON, such as a proxy's own page, counts as Satchel being out of reach:
the page says so and tries again by itself. It deploys with the next change.

## [2026-12-25] maintenance | The status page says what is live

It still said that nothing is deployed. The live page's JavaScript and CSS are byte for byte what
`SATCHEL_BASE=/ npm run build` makes from `2122555`, so [the status page](wiki/status.md) now calls the web changes up to
2026-12-24 live. The server answers its health check. Its commit was not checked, and the entries with a server half keep
their deploy line.

## [2026-12-25] approved | Brief 40: the owner's yes to the drawing

The row above the first message of a long chat is drawn and approved: `design/40-a-long-chat-opens-at-its-newest-messages/`.
[Brief 40](briefs/done/40-a-long-chat-opens-at-its-newest-messages.md) says two things more since then: the text stays in its place when the row changes its
height, and where the keyboard's focus goes. It is free to build.

## [2026-12-26] done | A long chat opens at its newest messages

One request brings the newest 200 messages, whatever the length of the chat, and the older ones come in above when you
scroll up, without the text moving. "Seen" waits until everything you hadn't seen is on the screen, also when you write
before that ([messages and seen](wiki/messages-and-seen.md#how-an-open-chat-catches-up-and-what-the-model-says)). The
checked model has the new order, with four variants that break a rule. Built, ready for deploy, web only.
[The brief](briefs/done/40-a-long-chat-opens-at-its-newest-messages.md).

## [2026-12-27] todo | Briefs 48 to 49 filed: the open todos become briefs

The owner had the Backlog's open todos read on 2026-12-27 and asked for every item to be built, with two rules: stored
data stays as it is, and a person sees no difference without an approved drawing. Each item was checked again in the
code before it became a brief. Nothing was built.

- [Brief 48](briefs/done/48-a-phone-with-no-network-is-told-so-at-the-notifications-switch.md), A phone with no
  network says so at the notifications switch: turning notifications on without a network says that Satchel can't be
  reached.
- [Brief 49](briefs/done/49-the-notifications-error-goes-when-satchel-answers-again.md), waits for its drawing, The
  error line of the notifications card goes away when Satchel answers again: the notifications card drops its error
  line once a later look is answered.

## [2026-12-27] unblocked | Brief 49: the owner's yes to the drawing

[Brief 49](briefs/done/49-the-notifications-error-goes-when-satchel-answers-again.md) is free to build. The pictures,
their README and the sketch are in `design/49-the-notifications-error-goes-when-satchel-answers-again/`. Moved from
`blocked/` to `todo/`.

## [2026-12-27] done | A phone with no network says so at the notifications switch

Turning notifications on without a network says "Satchel can't be reached. Check your connection.", a sentence Satchel
already had, in place of "Couldn't turn notifications on. Try again." Built, ready for deploy
(`node cli.ts satchel deploy` from vps-deploy, web only).
[The brief](briefs/done/48-a-phone-with-no-network-is-told-so-at-the-notifications-switch.md).

## [2026-12-27] done | The error line of the notifications card goes away when Satchel answers again

A line that says Satchel can't be reached or isn't answering goes with the first look that gets an answer: when the page
comes back into sight, or when the phone gets its network back while it is in sight. A line about the browser, or a
reason that Satchel itself gave, stays until the next press ([design](wiki/design.md)). Built, ready for deploy
(`node cli.ts satchel deploy` from vps-deploy, web only).
[The brief](briefs/done/49-the-notifications-error-goes-when-satchel-answers-again.md).

## [2026-12-28] done | A request says whose page it comes from

Each request of the page names the account it is drawn for, in the header `X-Satchel-Account`. When the session is
somebody else's, the server answers 409 `other_account` and does nothing, and the page asks who is signed in and goes
over to them. A text stays with its writer as "Not sent". Both sign-out buttons ask whose session they would end, for two
seconds at most ([account decisions](wiki/decisions-accounts.md)). A request without the header goes by its session, as
the command line's do. The checked model of an open chat has the name, the refusal and a session that changes at any
moment, with two new configs. Server and web.

## [2026-12-28] done | A failed question to Ward is asked twice

Before a notification goes to a device whose session began at Ward, the server asks Ward about that session. A question
that fails is asked once more after a second. After two failures the notification goes out, unless Ward's word that the
session is over has come in meanwhile ([push](wiki/push.md)). Nothing but the notification waits for that second. Server
only.

## [2026-12-28] done | A sign-out asks first also while the page doubts its account

A page that wakes, or that lost its connection, asks whose account it has now. "Sign out" and "Sign out of Ward too" wait
for that answer, for two seconds at most. When somebody else is signed in, nothing ends and the page goes over to them.
When the question fails or has no answer, the sign-out goes on ([account decisions](wiki/decisions-accounts.md)). Web only.

## [2026-12-29] todo | Briefs 50 to 51 filed: the open todos, sorted

Every open todo was read against today's code. What was already repaired is closed, what waits on something outside
stays, and the rest became these briefs. Nothing was built.

- [Brief 50](briefs/done/50-satchel-closes-in-time-while-ward-hangs.md), Satchel closes in time while Ward hangs, and
  the waiting notification still goes out: closing the server ends a wait for Ward at once, so a waiting notification
  goes out and the database is closed.
- [Brief 51](briefs/done/51-newer-javascript-than-ios-16-4-fails-check.md), A JavaScript function newer than iOS 16.4
  fails Satchel's type check: the page's own code is type-checked apart from the tests and the config files, so a
  function an older iPhone lacks is an error.

## [2026-12-29] done | Satchel closes in time while Ward hangs

When the server closes, a notification that waits for Ward's word about a session goes out at once, as it does whenever
Ward can't be asked, and the database is closed behind it. Before, such a wait could last 11 seconds, and the process ends
after 5, so the notification was lost ([push](wiki/push.md), [the shutdown](wiki/decisions-tooling.md)). Built, ready for
deploy (`node cli.ts satchel server` from vps-deploy).
[The brief](briefs/done/50-satchel-closes-in-time-while-ward-hangs.md).

## [2026-12-29] done | JavaScript newer than iOS 16.4 fails the type check

The page's code is type-checked apart from its tests and the config files, with the library of 2023, so a function that
iOS 16.4 lacks is an error in `npm run check`. The tests may still use one. No such function was in the page, and the
built web app is the same, byte for byte ([tooling decisions](wiki/decisions-tooling.md)). Nothing to deploy.
[The brief](briefs/done/51-newer-javascript-than-ios-16-4-fails-check.md).

## [2026-12-29] done | A change to the account and a sign-out say whose page they come from

A new username, a new password, linking and unlinking Ward and both sign-outs name the account of their page, as the
other requests do. When the session is somebody else's, the server answers 409 `other_account` before it does anything,
and the page goes over to that person with no error line on the way ([account decisions](wiki/decisions-accounts.md)). A
request without the header goes by its session. The checked model of an open chat stays as it is, since none of these
requests carries a message. Server and web.

## [2026-12-29] done | Turning the notifications off asks first whose session it is

The Notifications switch asks the question of a sign-out before it unsubscribes the browser. When somebody else is
signed in, their notifications stay and the page goes over to them. When the question fails, or has no answer in two
seconds, the switch turns off, so it works without a network ([account decisions](wiki/decisions-accounts.md),
[push](wiki/push.md)). Web only.

## [2026-12-29] done | A sign-out goes two seconds after the press at the latest

"Sign out" on a device with notifications waits for two answers, whose session it is and the end of the notifications.
Both waits share one limit of two seconds from the press, and then the sign-out goes. The browser is unsubscribed in every
case, and the server deletes the device with the session ([account decisions](wiki/decisions-accounts.md)). "Sign out of
Ward too" and the Notifications switch have one wait, of two seconds as before. Web only.

## [2026-12-31] maintenance | mise.toml beside .nvmrc

`mise.toml` names Node 26.15.0 beside `.nvmrc`, because mise doesn't read that file by itself. `mise install` and
`nvm install` now give the same Node, and a change of the version changes both files.
