---
summary: Snapshot as of 2026-11-02, per area. Satchel is built (Ideas inbox and friends 2026-10-09, local accounts 2026-10-13, its own host 2026-10-22, Base UI controls 2026-10-23, the Android share target and Claude's replies 2026-10-28) and pushed, not deployed; the Android and reply checks wait on a phone. The server is in the estate's code structure (2026-11-11), waiting for a deploy. The web app is redesigned, "Clay on graphite" (2026-11-13), waiting for a deploy. The thread and the navigation have motion, a sent bubble keeps its place, an arrival behind a held one pins, and the thread stays at the bottom when a bubble grows (2026-12-03), ready for deploy. 685 tests (2026-12-03). A checked model of catching up on a chat found four faults, briefs 28 to 31 (2026-12-22), 28 and 29 fixed. What waits on the owner and what is still open.
updated: 2026-12-25
---

# Status

_2026-11-02_. Everything is on `main` and pushed through `14e9dc5`
(2026-11-01). Nothing is deployed. Four briefs are queued (2026-11-10): the house style and
quality harness, Base UI by the conventions, the web app to Tailwind, and the
server in the house code structure, in `corpus/briefs/todo/`. Brief numbering
restarted at 01 on 2026-11-02 (see [log.md](../log.md)). 608 tests
(2026-11-11); typecheck and lint clean.

## By area

- **Notifications belong to a session** (2026-12-22). A device gets a push as long as its session may read the chats, and one that ran out unused keeps its notifications. When Ward ends a session, 30 days after the sign-in, the next message brings one last notification, "Sign in again to get notifications" ([push.md](push.md)). Database schema version 5. Ready for deploy: `node cli.ts satchel all` from vps-deploy.
- **Sessions in an open tab** (2026-12-23). The sign-in page opens the chats by itself once Ward answers again, a tab that slept goes over to the account that is signed in now, and a sign-out that fails keeps the device's notifications ([design.md](design.md), [architecture.md](architecture.md)). Ready for deploy: `node cli.ts satchel deploy` from vps-deploy.
- **Checked model of catching up** (2026-12-22). `.claude/skills/verify-thread-catch-up/` runs an open chat's loading, live messages, failures and sends in every order, and `check:conventions` fails when the modelled code changes. Four faults, all fixed, each with a replay test and a brief: 28 (a chat stopped at 2000 messages) is fixed and ready for deploy (`node cli.ts satchel deploy` from vps-deploy, web only); 29 (a live message between two pages) is fixed too, and ships with the same deploy; 30 (a refused page was never asked for again) and 31 (the sign stayed after a reconnect) are fixed too and ship with them. One question for the owner ([open-questions.md](open-questions.md)). [docs/user-flows.md](../../docs/user-flows.md) charts the four main flows. house-style 1.11.0. 707 tests ([messages-and-seen.md](messages-and-seen.md)).
- **Removing a friend** (2026-12-24). A command on the server switches a friend's account off; their messages stay. A request of theirs that is waiting for Ward at that moment is refused too ([brief 43](../briefs/done/43-a-removed-friend-stays-removed.md)). Claude's guide has a ninth rule, about pasted text ([decisions-accounts.md](decisions-accounts.md), [docs/owner-setup.md](../../docs/owner-setup.md), [the brief](../briefs/done/41-a-command-removes-a-friends-account.md)). Ready for deploy: `node cli.ts satchel server` from vps-deploy, and `npm run build` here for the guide.
- **Notifications with no server** (2026-12-25). When the server doesn't answer, the Notifications card shows what the device knows: blocked, or off and usable ([design.md](design.md), [the brief](../briefs/done/47-with-no-server-the-notifications-card-shows-what-the-device-knows.md)). Ready for deploy: `node cli.ts satchel deploy` from vps-deploy (web only).
- **Links in messages** (2026-12-24). An `http` or `https` address in a stored message is a link that opens in a new tab ([the brief](../briefs/done/38-a-web-address-in-a-message-is-a-link.md)). Ready for deploy: `node cli.ts satchel deploy` from vps-deploy.
- **Newest messages, server half** (2026-12-24). The messages route gives a chat's newest messages and the ones before a number; no page asks for them yet (brief 40) ([messages-and-seen.md](messages-and-seen.md), [the brief](../briefs/done/39-the-server-gives-the-newest-messages-first.md)). Ready for deploy: `node cli.ts satchel server` from vps-deploy, before the page of brief 40.
- **Ward button and the switch** (2026-12-24). The button says that Ward is being opened, and after a failed sign-out the Notifications switch shows what is true ([design.md](design.md), [the brief](../briefs/done/42-the-ward-button-says-that-it-works.md)). Ready for deploy: `node cli.ts satchel deploy` from vps-deploy.
- **Push 1.1.0** (2026-12-22). The Notifications switch and the sign-out use the vendored library's flow; nothing changes on screen ([architecture.md](architecture.md), Push, [the brief](../briefs/done/26-push-1-1-0-replaces-satchels-own-on-and-off.md)). Ready for deploy: `node cli.ts satchel deploy` from vps-deploy.
- **`satchel history`** (2026-12-22). With no flag it shows the newest 200 messages, so Claude sees whether a reply arrived ([claude-access.md](claude-access.md), [the brief](../briefs/done/25-satchel-history-starts-with-the-newest-messages.md)). Ready for deploy: `node cli.ts satchel server` from vps-deploy, then `npm run build` here for the linked CLI.
- **Back with the network** (2026-12-22). Satchel opened offline draws the chats by itself once the network is back, and a failed sign-out says so ([design.md](design.md), [the brief](../briefs/done/36-satchel-opens-by-itself-when-the-network-is-back.md)).
- **A read chat's notification** (2026-12-22). Reading a chat takes its notification away, also one read on another device, once the app is in front ([architecture.md](architecture.md), [the brief](../briefs/done/35-a-chat-you-have-read-takes-its-notification-away.md)).
- **The list never waits for a lost answer** (2026-12-22). Every request ends after 10 seconds, the session check too, and a new live connection asks for the chat list anew ([the brief](../briefs/done/34-the-chat-list-never-waits-for-one-lost-answer.md)).
- **Long group names** (2026-12-22). A group name in the chat list is cut with an ellipsis, and the time of the last message stays in the row ([the brief](../briefs/done/37-a-long-group-name-leaves-room-for-the-time.md)). Ready for deploy: `node cli.ts satchel deploy` from vps-deploy (web only).
- **A dead live connection** (2026-12-22). When the live connection dies without a close, the page notices after 60 seconds of silence, connects again and shows what it missed ([messages-and-seen.md](messages-and-seen.md), [the brief](../briefs/done/33-a-dead-live-connection-is-noticed.md)). Ready for deploy: `node cli.ts satchel all` from vps-deploy.
- **Unsent messages** (2026-12-22). A message that wasn't sent stays in its chat with "Not sent. Tap to retry" after Back, a turned phone or a reload, until you sign out ([messages-and-seen.md](messages-and-seen.md), [the brief](../briefs/done/32-an-unsent-message-is-still-there-when-you-come-back.md)). Ready for deploy: `node cli.ts satchel deploy` from vps-deploy (web only).
- **Half-typed messages** (2026-12-22). What you typed in a chat and didn't send is there when you come back, until you sign out; it stays in the browser tab ([design.md](design.md), [the brief](../briefs/done/27-a-half-typed-message-is-still-there-when-you-come-back.md)). Ready for deploy: `node cli.ts satchel deploy` from vps-deploy (web only).
- **Ward 1.3.0** (2026-12-21). `ward-auth` re-vendored from 1.1.0 (both copies). The sign-in and settings words come from `authMessages("Satchel")` in `web/src/auth/messages.ts`; the sign-in page takes its form from `useSignInForm` (an empty field is marked and focused, a refused password cleared); `crossOriginWrite` calls Ward's `sameOrigin`. A sign-in cancelled at Ward reads "Sign-in cancelled." ([the brief](../briefs/done/22-the-sign-in-words-the-sign-in-form-and-the-origin-check-come-from-ward-1-3-0.md)). Ready for deploy: `node cli.ts satchel all` from vps-deploy.
- **Push and theme from the vendored libraries** (2026-12-20). The push helpers (both halves) come from `push` 1.0.0 and the theme store and boot script from `theme` 1.1.0, vendored copies; nothing a user sees changed ([architecture.md](architecture.md), Push; [design.md](design.md)). 693 tests, the theme e2e spec unchanged. Ready for deploy: `node cli.ts satchel all` from vps-deploy.
- **Thread motion** (2026-12-03). A sent bubble rises, ticks draw in, an arrival at the bottom rises, the "Seen" line, the offline line and the "New messages" pill fade or scale, and Send presses; the layout is unchanged and nothing moves under reduced motion ([motion.md](motion.md)). Ready for deploy: `node cli.ts satchel deploy` from vps-deploy (web only), then the Android check: send and receive a few messages.
- **Thread pin and run gap** (2026-12-03). A sending or failed bubble takes the run gap and corners its stored message will have, so a reply after someone else's message doesn't move at the confirmation; the pin follows what was added, so a message that arrives above a sending or failed bubble pins at the bottom or raises "New messages" ([the brief](../briefs/done/12-a-confirmed-bubble-keeps-its-place.md)). Ready for deploy with the motion: `node cli.ts satchel deploy` from vps-deploy (web only).
- **Thread growth and reduced motion** (2026-12-03). Read at the bottom, the thread stays at the bottom when the message list grows, as when a send fails and its bubble grows 8 px; higher up nothing moves and "New messages" doesn't show. Under reduced motion no element has a transition, so a layout change lands in the frame it happens ([the brief](../briefs/done/13-the-thread-stays-pinned-when-a-bubble-grows.md)). Ready for deploy with the motion: `node cli.ts satchel deploy` from vps-deploy (web only).
- **Thread shrink and CLI environment** (2026-12-09). Read at the bottom, the thread stays at the bottom when its scroller gets shorter (a composer grown to three lines, which left the last message 34 px under it); scrolled up nothing moves. The CLI reads the environment through `cli/src/config.ts`, so `eslint.config.js` has no lowered rule left ([the brief](../briefs/done/14-the-thread-stays-at-the-bottom-when-its-scroller-shrinks.md)). Ready for deploy: `node cli.ts satchel deploy` from vps-deploy (web only), then the Android check: tap the composer at the bottom of a thread and the last message stays above the keyboard.
- **Navigation and list motion** (2026-12-03). On a phone a screen slides in and back out (a View Transition, 280 and 240 ms on `--ease-nav`); on a wide screen the pane crossfades over 140 ms; the tab pill scales in, the unread badge pops, a chat that jumps to the top slides to its place, and every `Button` and the new-chat button press ([motion.md](motion.md)). Ready for deploy: `node cli.ts satchel deploy` from vps-deploy (web only), then the Android check, including the back gesture.
- **UI text and look review** (2026-12-01). Researched, nothing changed: the words 10 Change, 3 Owner, 15 Keep; the look 1 Change, 1 Owner, 11 Keep, detector 0 hits ([ai-tells.md](ai-tells.md)). The Change rows were built 2026-12-11 ([brief 15](../briefs/done/15-unslop-the-ui-text-and-look.md)), ready for deploy: `node cli.ts satchel all` from vps-deploy.
- **AI tag** (2026-11-19). Claude's name carries an "AI" pill in the chat list and thread header, by member id, so a person renamed Claude is told apart. Ready for deploy with Ward 1.1.0: `node cli.ts satchel all` from vps-deploy.
- **Ward 1.1.0** (2026-11-19). `ward-auth` re-vendored from 0.3.1 (both copies). Linking and unlinking Ward ask for the password; a person can change their username in Settings (nothing is keyed by the name); look-alike names are refused. Ready for deploy: `node cli.ts satchel all` from vps-deploy.
- **Redesign** (2026-11-13). "Clay on graphite", approved on the estate redesign board: a clay accent on graphite, Rethink Sans, a 72 px rail from 900 px, a New chat button on the phone, drawn ticks, labelled fields ([design.md](design.md), `web/DESIGN.md`, [decisions.md](decisions.md)). Playwright specs added. Ready for deploy: `node cli.ts satchel deploy` from vps-deploy (web client only).
- **Tailwind and the theme switch** (2026-11-11). The web app is Tailwind 4 with one stylesheet (`web/src/styles/index.css`, the tokens in `@theme`); Settings has a Light / Dark / System choice kept on the device, light on a first visit ([design.md](design.md)). `check-base-ui` strict at 0, 23 new tests. Ready for deploy: `node cli.ts satchel deploy` from vps-deploy (web client only).
- **Server structure** (2026-11-11). `server.ts`, `buildApp`, `config.ts` as the only reader of the environment, `plugins/`, `features/` and the store in `db/`; every route but the live socket declares its zod schemas; the live sockets close with 1001 at shutdown; `check-structure` strict at 0. Ready for deploy: `node cli.ts satchel server` from vps-deploy, which rebuilds the API container ([decisions-tooling.md](decisions-tooling.md)). 608 tests.
- **House style and gate** (2026-11-11). Prettier at width 120, a vendored `house-style` 1.0.0, typed ESLint, knip, dependency-cruiser and the two convention checkers behind `npm run check`; `pretest` builds the workspaces; root `CLAUDE.md` and `.claude/rules/`. Not deployed ([decisions-tooling.md](decisions-tooling.md)).
- **Ideas inbox** (2026-10-09). The shared contract, append-only storage,
  the conversation routes, Claude's bearer routes and tokens, the `satchel`
  CLI and its guide, the web shell and the inbox thread with ticks and
  "Seen" ([messages-and-seen.md](messages-and-seen.md),
  [claude-access.md](claude-access.md)).
- **Friends** (2026-10-09). People, direct and group chats; the Ideas inbox
  is the owner's only; "Seen by" and unread badges.
- **Live updates and push** (2026-10-09). A WebSocket at `/api/live` with
  polling as the fallback; Web Push with VAPID
  ([architecture.md](architecture.md)).
- **Sign-in** (2026-10-13). Local accounts with "Sign in with Ward" as a
  linked second way in ([decisions.md](decisions.md)).
- **Hosting** (2026-10-22). Production is the root of `satchel.<domain>`
  with the API on the same host; the CLI's default URL follows. The
  container builds and `vps-deploy` has the stack.
- **Controls** (2026-10-23). Base UI `Switch` and `Checkbox`; no hand-built
  widgets left ([design.md](design.md)). Since 2026-11-11 they sit in
  `web/src/components/ui/` wrappers; check-base-ui reads 0 for rules 1-3 and
  9-11, and rule 5 went to 0 with the Tailwind brief (2026-11-11).
- **Android share target** (2026-10-28). Share → Satchel opens the Ideas
  inbox with the text in the composer, unsent ([design.md](design.md)).
- **Claude's replies** (2026-10-28). `satchel reply` posts into the inbox,
  live and as a push; a reply leaves Claude's seen marker alone, which the
  owner confirmed the same day.

Each phase got a three-finder review followed by fix rounds; see `log.md`.

## Next (owner)

1. The steps in [docs/owner-setup.md](../../docs/owner-setup.md): register
   the app in production Ward, store the keys, deploy, link the CLI, add the
   CLAUDE.md line, and invite friends with the `member` role.
2. After the next deploy, `npm run build` here so the linked CLI matches; an
   older CLI stops on `history` with "Is the CLI out of date?".
3. On the Android phone: Share → Satchel from Chrome and from another app,
   signed in and signed out; the text lands in the inbox's composer once.
4. With the inbox open on the phone, `satchel reply <n> "…"` from Claude
   Code shows at once; with the app closed, the push arrives titled "Claude".
5. The image tidy (brief 08): `node cli.ts satchel server`. The build stage
   installs only the server, on `node:26.15.0-alpine`; the image that runs is
   the same within a megabyte.

## Known

- `satchel reply` makes a new client ID each run and doesn't retry, so a
  rerun after a timeout can post twice; check `satchel history` first.
- After a VAPID key change, old subscriptions stay until their devices turn
  notifications back on.
- A server from before schema version 5 doesn't start on a database that has it.
- The iPhone has no share entry (Safari ignores `share_target`).
