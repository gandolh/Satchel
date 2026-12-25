# Satchel

A small text messenger for its owner and a few friends, whose first chat is with Claude. You write ideas there from your
phone, and Claude Code reads them later on your computer.

<p align="center">
  <img src="docs/images/ideas-inbox.webp" width="300" alt="The Ideas inbox on a phone, headed Claude with an AI tag: five ideas in brown bubbles, the first three with double ticks and Seen 21:10 under the third, the two from today with single ticks">
</p>

At home you tell Claude Code to check your inbox, and it runs one command that prints only what it hasn't read:

```text
$ satchel unread
Ideas inbox · 2 unread · seen up to #10

#11  2026-12-25 08:31  About the backup script: compare file sizes first and only hash when two sizes match. Much faster.
#12  2026-12-25 12:05  Small one: a "leave by" reminder that checks the tram times, not just the clock.

Oldest first. Later messages can correct earlier ones. Gaps in numbers are normal.
When you have read them all, run:  satchel seen 12
$ satchel seen 12
Seen up to #12.
```

**Status:** Personal tool, live. The [status page](corpus/wiki/status.md) says what was built when, and what still waits
for a deploy or a try on a real phone.

A satchel is the bag you carry ideas home in.

## What it does

- Your ideas stay in one chat, in the order you wrote them. Nothing is edited or deleted. To change your mind you write
  another message.
- `satchel unread` prints what is new, oldest first, and `satchel seen N` marks it read. An idea you write while Claude
  is reading waits for the next time, so none is skipped.
- `satchel reply N "text"` lets Claude answer a question, and the answer reaches your phone like any other message.
- Ticks and a "Seen" line tell you what has been read, the way WhatsApp does.
- One-to-one and group chats with friends work the same way. Claude can't read those.
- It installs to the home screen, updates live and can send notifications. On Android it's in the share sheet, so a link
  you share lands in the inbox.
- A message that couldn't be sent stays in its chat with "Not sent. Tap to retry".

It's text only. There are no photos, files or search, and no public sign-up.

## Screenshots

| The chat list | A group | An idea is sent, then seen |
|---|---|---|
| <img src="docs/images/chat-list.webp" width="250" alt="The chat list: Claude's Ideas inbox first, then Ana with two unread messages, the Weekend hike group and Theo"> | <img src="docs/images/group-chat.webp" width="250" alt="The Weekend hike group: messages from Maya, Theo and Ana over three days, with Seen by Maya, Theo under the last one"> | <img src="docs/images/send-and-seen.gif" width="250" alt="An idea is typed and sent and gets one tick; once Claude has run satchel seen, the Seen line moves under it"> |

On a wide screen the list and the open chat sit side by side:

<img src="docs/images/desktop.webp" width="100%" alt="Satchel on a desktop: a narrow rail, the chat list, and the Weekend hike group under the line Claude has no access to this chat">

Maya, Theo and Ana are made up. [docs/images/shots.md](docs/images/shots.md) says how the pictures were taken.

## How it works

```mermaid
flowchart LR
  phone["Phone, the PWA"] -- "Session cookie" --> api["Satchel API<br/>Fastify + SQLite"]
  cli["satchel CLI<br/>run by Claude Code"] -- "Claude token" --> api
  api -. "Sign in with Ward (optional)" .-> ward["Ward"]
  api -- "live updates" --> phone
```

The server numbers every message and keeps one "seen up to" mark per person, which only moves forward. The command signs
in with a token you make in Settings and can revoke there, and that token opens the Ideas inbox and nothing else. More in
[docs/architecture.md](docs/architecture.md), and the main flows as charts in [docs/user-flows.md](docs/user-flows.md).

## Run it locally

You need Node 26 or later.

```bash
npm install
cp .env.example .env
echo 'PUBLIC_ORIGIN=http://localhost:5175' >> .env
SEED_USERNAME=owner SEED_ROLE=admin npm run seed -w @satchel/server   # asks for a password
npm run dev
```

Open <http://localhost:5175/satchel/> and sign in as `owner`. The API is on port 8807.
[docs/getting-started.md](docs/getting-started.md) covers the settings, the command against a local server,
the tests and sign-in with Ward.

### Push notifications

They stay off until all three `VAPID_*` settings are filled. [docs/owner-setup.md](docs/owner-setup.md) shows how to make
the key pair and turn notifications on for each device.

## Project layout

| Path | What lives there |
|---|---|
| `shared/` | The API contract, the limits, the rules for "seen" |
| `server/` | The API, the live connection, notifications, sign-in |
| `web/` | The app |
| `cli/` | The `satchel` command |
| `infrastructure/` | The API's Dockerfile and compose file |
| `docs/` | Setup, architecture, user flows, and the images used here |
| `corpus/` | The project's wiki and the briefs that built it |

## Docs

- [docs/](docs/README.md): setup, architecture and the main flows
- [docs/owner-setup.md](docs/owner-setup.md): the deploy, the Claude token, installing the command, inviting a friend,
  removing a friend
- [web/DESIGN.md](web/DESIGN.md): the look, "Clay on graphite"
- [corpus/](corpus/index.md): decisions, and where things stand

## License

[MIT](LICENSE)
