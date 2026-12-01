---
summary: What an unslop pass would change in Satchel's UI text and look, researched 2026-12-01 (brief 09, nothing changed). The words are mostly clean (10 Change, 3 Owner, 15 Keep of 28 findings; no AI vocabulary, no em dash, no exclamation mark, no emoji; the "Something went wrong" fallbacks and drifting wording for Ward, retry and chat are the real tells). The look is clean (detector 0 hits on 79 files, with and without config; 13 judged findings, 1 Change, 1 Owner, 11 Keep). The Change rows wait in the todo for the owner's go.
updated: 2026-12-01
---

# AI tells in Satchel's text and look

Research for [brief 09](../briefs/todo/09-find-the-ai-tells-in-the-ui-text.md). Nothing outside `corpus/` changed. The ten
Change findings for the words and the one for the look are in [the todo](../todos/unslop-the-ui.md), which waits for the
owner's go. Quoted strings are copied from the source as of 2026-12-01, so they keep its apostrophes (curly in some
files, straight in others; see Owner call 1).

## Summary

| Part | Measure | Count |
|---|---|---|
| Words | UI strings read (hand count; each ternary branch and template literal once) | about 210 |
| Words | Files read | 56 non-test files in `web/src/` grepped, the ones with UI text read in full, plus `web/index.html` and `web/vite.config.ts`; 10 server and shared files read at their message sites |
| Words | Findings | 28: 10 Change, 3 Owner, 15 Keep |
| Words | Change and Owner, by pattern | 11 (synonyms, one thing in two names): 5. 14 (colon as connector): 1. 19 (curly quotes): 3 (2 Change, 1 Owner). 25 and 27 (vague, no cause or step): 2. 28 (dense sentence): 1 (Owner). Drift from a drawn string with no pattern: 1 (Owner) |
| Look | Files given to the detector, all of kinds it scans | 79 (32 `.tsx`, 45 `.ts`, 1 `.css`, 1 `.html`; 22 are tests) |
| Look | Detector hits, by rule | 0 (none in any rule), with config and with `--no-config` |
| Look | Judged findings | 13: 1 Change, 1 Owner, 11 Keep |

Satchel has little slop. Its words name a cause and a next step, and the board drew most of the screens' states. What is
left is small: a generic "Something went wrong" in three places, Ward's outage, the retry button and the chat each
worded two ways, and apostrophes that are curly in the files the board drew and straight in Settings and the thread. The look was
approved on the board and the code follows it. The one look finding is a bordered row inside a card on Settings, which
the board did not draw.

## What was searched

- **Words.** `web/src/`, `web/index.html`, `web/vite.config.ts` (the manifest), `server/src/features/` (push text and
  errors), and, because their messages reach the page through `error.message`, `server/src/plugins/errors.ts`,
  `server/src/plugins/auth/guard.ts`, `server/src/plugins/auth/origin.ts` and `shared/src/model.ts`. Left out: `cli/`,
  tests, comments, the corpus, seed data, and anything a person types. Messages, names and attachments are data, so the
  push title (`payload.ts:15`, a sender and a group name) and body (the message text) have no UI words to rule on.
- **Greps.** `—`, `–`, `…`, `“ ” ‘ ’` and the HTML entities for them, `!` inside strings, emoji ranges, the AI
  vocabulary (the brief's list: additionally, crucial, delve, enhance, seamless, robust, leverage, utilize, empower,
  elevate, unlock, journey, vibrant, effortless, powerful; then the rest of the skill's lists for patterns 7, 8, 20, 26
  and 31, read from `SKILL.md` and run as one grep: enduring, fostering, garner, interplay, intricate, landscape,
  pivotal, showcase, tapestry, testament, underscore, serves as, stands as, boasts, facilitate, numerous, in order to,
  substrate, wedge, vector, paradigm, bedrock, scaffolding, flywheel, north star, certainly, of course, I hope, let me
  know, great question, simply, just) and the UI phrases (`Oops`, `Whoops`, `Uh oh`,
  `Successfully`, `Something went wrong`, `Please `, `Welcome to`, `Get started`, `Let's`, `Click here`). Matches:
  `…` on 15 loading and busy-button lines (all Keep), curly apostrophes, and "Something went wrong" three times. The
  vocabulary, `!`, em dashes, en dashes and emoji matched nothing in UI text. Title case, by a regex for two or three
  capitalised words in a string: only `Connect Claude`, `Link Ward` and `Unlink Ward` (proper names). Then each UI file
  was read in full, including `auth/LoginPage.tsx`, `layout/AppShell.tsx` and `thread/model.ts` (the day labels and the
  seen line), and every thing the interface names was listed with its names (chat, people, Ideas inbox, token, Ward,
  retry).
- **Look.** On 2026-12-01, from the repo root:
  `node <run folder>/impeccable/scripts/detect.mjs --json web/src web/index.html`. Stderr was empty, so it did not run
  degraded. Result `[]`. Again with `--no-config --no-design-system --no-inline-ignores`: `[]`. The repo has no
  `.impeccable/config.json`; `web/DESIGN.md` exists (under `web/`, not at the repo root). Both runs gave the same result. It reads `.tsx`, `.ts`, `.css`
  and `.html`, so all 79 files were in scope; Satchel has no PHP or other template. By hand: `border-l-`, inset
  stripes, gradients, glows, uppercase, `animate-`, `ease-`, `shadow-`, `italic`, and the stylesheet, `looks.ts`, the
  `layout/` components and the Settings cards against the product slop test. The JSON stayed in the session scratchpad.
  The board's `design/estate-redesign/` (README, critique, board notes, the direction sheet's states) gave the rulings.
- **Left out.** Rendered checks (contrast, overflow, motion) need a running app. Settings, sign-in and Share are not
  drawn on the board (board notes), so a string there is never Keep for that reason.

## The words, before and after

Change findings (all ten are in the todo):

| File and line | Today | Proposed | Pattern |
|---|---|---|---|
| `web/src/auth/messages.ts:40` | `Ward is unreachable right now. Sign in with your password.` | `Ward isn’t answering right now. Sign in with your password.` | 11 |
| `web/src/settings/SignInMethods.tsx:128` | `so you can still get in when Ward isn&rsquo;t reachable.` | `so you can still get in when Ward isn&rsquo;t answering.` | 11 |
| `web/src/auth/messages.ts:61` | `That round trip expired. Try again.` | `That sign-in expired. Try again.` | 11 |
| `server/src/features/conversations/routes.ts:19` | `No such conversation` | `No such chat.` | 11 |
| `web/src/auth/AuthGate.tsx:101`, `web/src/settings/Notifications.tsx:79` | `Retry` | `Try again` | 11 |
| `web/src/auth/messages.ts:91`, `web/src/people/NewChat.tsx:18` | `Something went wrong. Try again.` | `Couldn’t finish that. Try again.` | 25, 27 |
| `server/src/plugins/errors.ts:13` | `Something went wrong on the server.` | `The server hit an error. Try again later.` | 25, 27 |
| `web/src/settings/ConnectClaude.tsx:153` | `Couldn't copy. The line is selected: copy it yourself.` | `Couldn't copy. The line is selected. Copy it yourself.` | 14 |
| `web/src/thread/ThreadScreen.tsx:287` | `Can't reach Satchel. Trying again.` | `Can’t reach Satchel. Trying again.` | 19 (the board draws it curly) |
| `web/src/people/NewChat.tsx:213` | `` `. That's the most a group can have (${GROUP_MEMBERS_MAX}).` `` | `` `. That’s the most a group can have (${GROUP_MEMBERS_MAX}).` `` | 19 (the board draws it curly) |

Why each one:

- **Ward unreachable, three ways.** The login page says "Ward isn’t answering" (`messages.ts:25`, `:63`), the session
  notice says "Ward is unreachable" (`:40`), and the Settings hint says "isn’t reachable" (`SignInMethods.tsx:128`).
  Same fact, so one wording. The `:40` text follows the words suggested in the vendored library's type notes
  (`web/vendor/ward/ward-auth-react.d.ts:46`), which is why it differs; the app is free to choose. "Round trip"
  (`messages.ts:61`) is the redirect's jargon; the login page calls the same failure "That sign-in expired" (`:29`).
- **Chat or conversation.** A 404 on a chat reaches the screen: `ThreadScreen.tsx:77` shows `error.message` when the
  load fails. The UI says "chat" everywhere else, and the glossary allows "chat" in UI copy. It is also the one server
  message with no full stop. Nothing asserts it: `app.test.ts:35` and `:159` throw and read their own
  `No such conversation.`, and `shared/src/api.test.ts:380` builds its own body.
- **"Something went wrong".** The brief's own list names it. Two client fallbacks and the server's 500 text give no
  cause and no step. The client fallback is only reached for an unknown code (`messages.ts`) or a non-API error
  (`NewChat.tsx`), so it cannot name a cause; the rewrite matches the app's other messages ("Couldn’t sign in. Try
  again."). The server text says where it broke and what to do, and is a few characters longer because today's has no
  step. Nothing in `cli/`, `docs/` or the README quotes either text.
- **Retry or Try again.** Chat list and New chat say "Try again" (`ChatList.tsx:110`, `NewChat.tsx:97`); the gate and
  the notifications card say "Retry". Not drawn, so Change.
- **Colon.** The colon joins two sentences. The proposal keeps the straight apostrophe, so Owner call 1 stays open.
- **Drift from the board.** The direction sheet draws `Can’t reach Satchel. Trying again.` and `20 picked. That’s the most
  a group can have (20).` with curly apostrophes; the code has straight ones. Mechanical, so a Change.

Keep rows (each with its reason):

| File and line | Text | Reason |
|---|---|---|
| `web/src/chats/ChatList.tsx:16-18,53,57` | `Satchel can’t reach sign-in right now.`, `You’re offline, or Satchel can’t be reached.`, `Satchel couldn’t load your chats.`, `No chats yet. Start one with the New chat button.` | Drawn word for word; the last is the board's reopened wording |
| `web/src/thread/ThreadScreen.tsx:213,222,227,340` | `Loading messages…`, `Claude has no access to this chat`, `Write down an idea. Claude reads it next time you ask.`, `Not sent. Tap to retry` | Drawn word for word; the notice keeps today's copy (board notes) |
| `web/src/thread/ThreadScreen.tsx:77` | `Couldn't load this chat. Retrying.` | Drawn with a straight apostrophe, so the code matches the board |
| `web/src/layout/AppShell.tsx:60`, `web/src/thread/model.ts:151,152,194` | `Pick a chat to read it here.`, `Today`, `Yesterday`, `Seen by ` | The first is drawn and keeps its copy (board notes); the others are labels, short and plain |
| `web/src/people/NewChat.tsx:102,109,212` | `Loading people…`, `No one else is on Satchel yet. Friends appear here after they sign in for the first time.`, `` `Pick at least ${GROUP_MEMBERS_MIN} people.` `` (reads "Pick at least 2 people.") | The first two are drawn; the third is a plain instruction with its number from `GROUP_MEMBERS_MIN` |
| `web/src/people/NewChat.tsx:200` | `No one matches “{query.trim()}”.` (reads "No one matches “zed”.") | Drawn; the curly double quotes are the board's |
| `web/src/auth/messages.ts:6-89` | the other 32 sign-in, Ward and account messages | Each names the cause and the next step. `Use at least 8 characters.` (`:79`) is Ward's own `MIN_PASSWORD_LENGTH` (`web/vendor/ward/ward-auth.js:171`) |
| `web/src/errors.ts:16,31`, `web/src/api.ts:177,184` | `Satchel can't reach sign-in right now.`, `Satchel can't be reached. Check your connection.`, `Satchel isn't answering right now.`, and one more API fallback | Plain, cause and step; the apostrophe is Owner call 1 |
| `web/src/settings/Notifications.tsx:74,77,84,92,201` | `This browser can't show notifications from Satchel.`, `Couldn't check notifications. Try again.`, `Notify this device when someone writes to you.` and two more | Each says what is wrong or what the switch does |
| `web/src/settings/Notifications.tsx:27,31` | `Add Satchel to your Home Screen first (Share → Add to Home Screen)`, `Notifications are blocked for Satchel.` | "Home Screen" is iOS's own term; the arrows are menu paths, not decoration |
| `web/src/settings/ConnectClaude.tsx:123,132` | `It can't see any other chat.`, `This is the only time Satchel shows this token.` | Facts the owner needs |
| `web/src/settings/SignInMethods.tsx:101,167,229` | `Password changed. Your other sessions were signed out.`, `Everyone you chat with sees the new name, on old messages too.`, `Set a password above before you unlink Ward.` | Consequences and an order, stated plainly. The first is passive, but naming the actor (the server or Ward's library) would add a claim the code does not confirm here |
| `server/src/features/conversations/routes.ts:26,29,62,70`, `shared/src/model.ts:48` | `That person hasn't signed in to Satchel yet.`, `A chat needs someone other than you.`, `A message can't be empty` and two more | Reach the screen through `NewChat` and the thread's `error.message`; each names the cause |
| `server/src/features/tokens/routes.ts:7,39`, `server/src/features/push/routes.ts:14`, `server/src/plugins/auth/guard.ts:65` | `Only Satchel's owner can connect Claude.`, `No such Claude token.`, `Push notifications are off on this server.`, `Satchel only accepts changes from its own pages.` | The first never reaches the screen (Connect Claude is hidden from friends, `ConnectClaude.tsx:30`); the third is turned into the "server off" view (`Notifications.tsx:126`); the other two name the cause |
| `web/index.html:26`, `web/vite.config.ts:41` | `A small messenger, with an Ideas inbox Claude can read.` | Meta description and manifest, a fact about the app; no `!`, no marketing |
| aria labels and tab names | `Main`, `Messages`, `People`, `New chat`, `Back to chats`, `Loading chats`, `New token`, `Seen`, `Sent`, `Chats`, `Settings` | Short; one name for each place |

## The look, before and after

The detector had nothing to rule on, so these are the hand-read findings.

| File and line | What is there | Verdict | Rule or test point |
|---|---|---|---|
| `web/src/settings/ConnectClaude.tsx:170` | Each token row is its own bordered box (`rounded-md border border-line p-3`) inside the Connect Claude card | Change: hairlines between rows, no box per row | Cards in cards |
| `web/src/layout/Gate.tsx:22-23` | The clay `S` tile above the heading on the sign-in and "Can’t reach Satchel" screens | Owner (below) | Icon tile over heading |
| `web/src/chats/ChatRow.tsx:35-36` | A 4 px clay bar on the open row (`inset_4px_0_0`) | Keep: drawn, and the critique's rank-1 fix | Side stripe |
| `web/src/chats/ChatList.tsx:72`, `web/src/thread/ThreadScreen.tsx:291` | A 56 px clay button and a "New messages" pill with `shadow-float` | Keep: both drawn; the shadow is the sheet's `float` token | Border and soft shadow |
| `web/src/layout/Card.tsx:14` | Settings cards: 1 px border, no shadow, `rounded-bubble` | Keep: the board's card form (people card); a hairline, no soft shadow | Thin border with wide shadow |
| `web/src/settings/ConnectClaude.tsx:128`, `web/src/settings/Notifications.tsx:67,70,103` | Accent-wash panels inside cards for the one-time token and the blocked-notifications help | Keep: callouts that carry a message, in the board's `accent-wash` | Cards in cards |
| `web/src/layout/Rail.tsx:20`, `web/src/layout/Mark.tsx:7` | The clay `S` mark at the top of the rail | Keep: drawn on the rail (critique, rank 4) | Icon tile over heading |
| `web/src/layout/AiTag.tsx:4-5` | An `AI` pill beside Claude's name | Keep: added 2026-11-19 so a person named Claude is told apart; it labels, it does not decorate | Eyebrow chip |
| `web/src/chats/ChatRow.tsx:79` | An italic preview when a chat has no message | Keep: marks a placeholder, not decoration; not a detector family | Slop test |
| `web/src/thread/ThreadScreen.tsx:303` | A dashed red edge on an unsent bubble | Keep: drawn on the states sheet ("Not sent. Tap to retry") | Invented affordance |
| `web/src/components/ui/Button.tsx:6-8`, `web/src/settings/ConnectClaude.tsx:214` | Variants `primary`, `quiet`, `danger`; "Create token" is the only filled button at rest on Settings | Keep: one filled primary per screen (`web/DESIGN.md`) | One control styled three ways |
| `web/src/styles/index.css:79-81` | Rethink Sans for titles and body, IBM Plex Mono for the token line | Keep: one family, no display face in labels | Display font in labels |
| `web/src/chats/ChatRow.tsx:32`, `web/src/layout/Rail.tsx:9` | Colour-only 120 ms transitions under `motion-safe:`; no bounce, pulse or ping | Keep: matches `web/DESIGN.md` | Bounce easing |

Searched and not found: gradient text or fills, glows or halos, purple-to-blue palette (the accent is clay, the other
colour is Claude's green), numbered section labels, all-caps body text, emoji used as icons (`web/src/layout/icons.tsx`
is custom SVG), `border-l-` or `border-r-` on any row. Title case: only proper names and iOS's "Home Screen".

## Owner calls

1. **Curly apostrophes.** 20 lines in 3 files use `’` (`auth/messages.ts`, `chats/ChatList.tsx`, `auth/AuthGate.tsx`),
   plus 2 lines in 2 files that write `&rsquo;` (`AuthGate.tsx:99`, `SignInMethods.tsx:128`). 22 lines in 9 files
   use a straight `'` (`errors.ts`, `api.ts`, `Notifications.tsx`, `ConnectClaude.tsx`, `ThreadScreen.tsx`,
   `NewChat.tsx`, and three server and shared files whose text reaches the screen). Estate-wide call, recommend keep
   (the approved board chose curly). Here the app is mixed, so the choice is which way to settle it.
   - Curly in every line: 22 lines move, plus the test asserting `Couldn't turn notifications on. Try again.`
     (`web/src/settings/Notifications.test.ts:66`).
   - Straight in every line (the skill's pattern 19): 22 lines move, the board's drawn strings change, and
     `AuthGate.test.ts:72` moves.
   - Recommendation: curly everywhere; the two drift rows above are the part of it that needs no call.
2. **The blocked-notifications help** (`Notifications.tsx:32`, pattern 28). One long sentence with nested brackets
   for the computer and Android paths.
   - Keep: it names the real steps for both platforms.
   - Split into four short sentences: easier to follow, but longer than today's.
   - Recommendation: keep. The steps are the content.
3. **What the New chat screen says when the people list fails to load** (`NewChat.tsx:43`, drift from the board). The
   direction sheet draws `Satchel couldn’t load people.` with a Try again button. The code shows `describe(e)`: the
   server's message, the network line, or the `Something went wrong` fallback. The drawn string is in no source file.
   - Show the drawn line for every load failure: simplest, but it hides "offline".
   - Mirror the chat list: the network error reads `You’re offline, or Satchel can’t be reached.`, anything else the
     drawn line.
   - Recommendation: mirror the chat list, since the board's chat-list error does exactly that. Both choices drop the
     fallback from the load path, so `NewChat.tsx:18` then only words a failed create.
4. **The mark above the sign-in heading** (look, `Gate.tsx:22-23`). The tell is a centred tile over a heading. It is
   the app's logo, drawn in the rail, and the one place a stranger sees the name.
   - Keep the mark on the sign-in screen and the "Can’t reach Satchel" gate.
   - Drop it from the error gate only, where a logo over an error says nothing.
   - Recommendation: keep both. Sign-in screens of messengers lead with the logo, and the gate is the same shell.

## Found while reading

Outside the counts; no pattern applies.

- The direction sheet draws a form error `Give the group a name.`; no source file has it. Create group stays disabled
  until the name is filled (`NewChat.tsx:65`), so the line never appears. Not a tell; the board and the app differ.
- Revoked token rows are drawn at 55% opacity (`ConnectClaude.tsx:171`, `opacity-55`), which lowers the text contrast
  on a row the owner may still need to read. Needs a rendered check.
- `Use at least 8 characters.` (`messages.ts:79`) hard-codes the number the Ward library enforces
  (`MIN_PASSWORD_LENGTH`, `web/vendor/ward/ward-auth.js:171`). Correct today; it moves if the library's limit does.

## What the pass would do

- **Files.** Web: `auth/messages.ts`, `auth/AuthGate.tsx`, `people/NewChat.tsx`, `settings/SignInMethods.tsx`,
  `settings/ConnectClaude.tsx`, `settings/Notifications.tsx`, `thread/ThreadScreen.tsx`. Server: `plugins/errors.ts` and
  `features/conversations/routes.ts`. Owner call 1, if taken, adds `api.ts`, `errors.ts` and the other files in that
  row; Owner call 3 touches `people/NewChat.tsx` again.
- **Tests and selectors that move.** `web/src/auth/AuthGate.test.ts:73` (`>Retry</button>`, and the title at `:70`),
  `:96` (`Ward is unreachable right now.`), `:150` and `:152` (`Something went wrong. Try again.`);
  `web/src/settings/Notifications.test.ts:31` (`Retry`); `server/src/app.test.ts:145` (`Something went wrong on the
  server.`). Nothing else moves: an unfiltered grep of the repo (leaving out `node_modules`, `dist`, `design/` and
  `vendor/`) for each changed string found only those lines and the vendored library's own notes. No e2e spec, `cli/`
  file, `docs/` page or README quotes them.
- **Deploy.** The server text means `node cli.ts satchel all` from vps-deploy (the web client alone would be `deploy`).
  [status.md](status.md) already lists the redesign, the AI tag and Ward 1.1.0 as waiting for a deploy.
- **Size.** Sonnet, two commits: the words (ten rows, nine files, with the six test lines) and the
  one look row. `npm run check` once at the end.
