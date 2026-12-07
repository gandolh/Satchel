# Satchel

Satchel is a small text messenger for its owner and a few friends. Its first chat, the Ideas inbox, is with Claude. The owner writes ideas there from a phone, and Claude Code reads them later at home through the `satchel` command.

<p align="center">
  <img src="docs/images/ideas-inbox.webp" width="300" alt="Phone screen of the Ideas inbox, headed Claude with an AI tag: five ideas in clay-coloured bubbles, the first three with double ticks and a 'Seen 21:10' line under the third, the two from today with single ticks">
</p>

At home, Claude runs the CLI and gets only what it hasn't read yet:

```text
$ satchel unread
Ideas inbox · 2 unread · seen up to #10

#11  2026-12-07 08:31  About the backup script: compare file sizes first and only hash when two sizes match. Much faster.
#12  2026-12-07 12:05  Small one: a "leave by" reminder that checks the tram times, not just the clock.

Oldest first. Later messages can correct earlier ones. Gaps in numbers are normal.
When you have read them all, run:  satchel seen 12
$ satchel seen 12
Seen up to #12.
```

**Status:** Personal project, built but not deployed yet. Built: the Ideas inbox, the `satchel` CLI, local accounts with "Sign in with Ward" as an option, friend chats, live updates, push notifications, the Android share target and Claude's replies. The web app was redesigned on 2026-11-13 ("Clay on graphite"), Claude's name carries an "AI" tag since 2026-11-19, and the thread and screens gained motion on 2026-12-03; none of that is deployed either. The images show `main` on 2026-12-07. Push was tried end to end in headless Chrome only; iPhone push, the share target and replies on a phone are untested.

## What it does

- Keeps ideas written on the go in one chat, in strict order. Nothing is edited or deleted; a correction is a later message.
- Lets Claude Code catch up when the owner says "check my inbox". `satchel unread` prints every unread idea oldest first, and `satchel seen N` marks them read.
- Lets Claude answer a question in the inbox with `satchel reply N "text"`. The reply arrives live and as a push, like any message, and marks nothing read.
- Shows what Claude has read with seen ticks and a "Seen" line, the way WhatsApp does.
- Runs one-to-one and group chats with friends, with ticks, "Seen by" and unread badges. Claude can't read those chats.
- Installs to the home screen as a PWA, updates live over a WebSocket, and can send push notifications. On Android it shows in the share sheet: a shared link or text lands in the Ideas inbox's composer.

A notes app would hold the ideas too. Satchel adds an exact read marker, so Claude picks up only what is new, and an idea written while Claude is reading waits for the next read instead of being skipped. It is text only. There are no photos, files, search, editing or deleting.

## Screenshots

| The chat list | A group with friends | Sending an idea |
|---|---|---|
| <img src="docs/images/chat-list.webp" width="250" alt="Chat list with Claude's Ideas inbox pinned first, marked AI, then Ana with two unread messages, the Weekend hike group and Theo"> | <img src="docs/images/group-chat.webp" width="250" alt="The Weekend hike group: messages from Maya, Theo and Ana over three days, and 'Seen by Maya, Theo' under the last message"> | <img src="docs/images/send-and-seen.gif" width="250" alt="Typing an idea in the Ideas inbox and sending it: it gets one tick, then the Seen line moves under it once Claude marks it seen"> |

In the GIF, the owner sends an idea and it gets one tick. Claude then runs `satchel seen` at home, and the "Seen" line moves under the new idea without a reload.

The owner creates the Claude token in Settings and can revoke it there:

<img src="docs/images/connect-claude.webp" width="390" alt="The Connect Claude card: one token with the times it was created and last used, a Revoke button and a Create token button">

From 900 px wide, a side rail, the chat list and the open chat sit side by side:

<img src="docs/images/desktop.webp" width="100%" alt="Desktop layout: the side rail and the chat list on the left, the Weekend hike group open on the right under a note that Claude has no access to this chat">

## How it works

Four npm workspaces. `shared` holds the zod contract every other part uses. `server` is Fastify with SQLite. It gives each message a server `seq` and keeps one seen marker per member that only moves forward. `web` is the React PWA. It signs in with a local account, or with "Sign in with Ward", and talks to `/api/*`. `cli` is the `satchel` command, which reads and answers in the Ideas inbox only, through `/claude/*` with a Claude token.

```mermaid
flowchart LR
  phone["Phone, the PWA"] -- "Session cookie" --> api["Satchel API<br/>Fastify + SQLite"]
  cli["satchel CLI<br/>run by Claude Code"] -- "Claude token" --> api
  api -- "Sign in with Ward" --> ward["Ward"]
  api -- "live updates" --> phone
```

More in [docs/architecture.md](docs/architecture.md).

## Run it locally

Requires Node 24 or later. Satchel signs people in with its own local accounts, so nothing else has to run.

```bash
npm install
cp .env.example .env
echo 'PUBLIC_ORIGIN=http://localhost:5175' >> .env
SEED_USERNAME=owner SEED_ROLE=admin npm run seed -w @satchel/server
npm run dev
```

The seed asks for a password and makes the owner's account. Then open <http://localhost:5175/satchel/> and sign in as `owner`. The API listens on port 8807. Env vars, "Sign in with Ward", tests, push and the CLI against a local server are in [docs/getting-started.md](docs/getting-started.md).

## Deploy and setup

Deploying is a hand-run owner step through vps-deploy. These live in [docs/owner-setup.md](docs/owner-setup.md):

- **Owner setup.** Registering Satchel as a client in Ward, the first deploy, the Claude token, installing the CLI and the line for `~/.claude/CLAUDE.md`
- **Push notifications.** Making the VAPID key pair and turning notifications on per device
- **Inviting a friend.** A local account with the `member` role

## Project layout

| Path | What lives there |
|---|---|
| `shared/` | zod schemas for every route, limits, seen rules |
| `server/` | Fastify API, SQLite store, auth guard, live updates, push |
| `web/` | React PWA, at the root of `satchel.<domain>` in production and under `/satchel/` in local dev |
| `cli/` | the `satchel` command and its guide |
| `infrastructure/` | Dockerfile and compose file for the API container |
| `vendor/` | a generated copy of the house style (lint, format and convention rules); `npm run house-style:sync` refreshes it |
| `corpus/` | design wiki, decisions and the numbered briefs |

## Docs

- [docs/](docs/README.md): setup, architecture, the owner's steps, and the images used here
- [web/DESIGN.md](web/DESIGN.md): the look, "Clay on graphite": tokens, layout and the checks that hold them
- [corpus/](corpus/index.md): the project wiki, with decisions, status and the briefs

## License

[MIT](LICENSE).
