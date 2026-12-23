# Architecture

Satchel is four npm workspaces. `shared` holds the zod schemas for every
route, the limits and the seen rules, and the other three import it.
`server` is the Fastify API with one SQLite file; its store is the only code
that runs SQL. `web` is the React PWA, at the root of `satchel.<domain>` in
production (under `/satchel/` in local dev). `cli` is the `satchel` command
Claude Code runs. In production Caddy serves the PWA on Satchel's own host and
forwards `/satchel-api/*` on that host to the API container with the prefix
stripped, so the server's own routes are `/api/*` and `/claude/*`.

```mermaid
flowchart LR
  subgraph phone["Phone or laptop"]
    pwa["Satchel PWA<br/>its own host, at /"]
  end
  subgraph home["At home"]
    cli["satchel CLI<br/>run by Claude Code"]
  end
  subgraph vps["VPS"]
    caddy["Caddy"]
    api["Satchel API<br/>Fastify + SQLite"]
    ward["Ward"]
  end
  push["Browser push service"]
  pwa -- "/api/* with the session cookie" --> caddy
  cli -- "/claude/* with a Claude token" --> caddy
  caddy --> api
  api -- "Sign in with Ward (OpenID Connect)" --> ward
  api -- "WebSocket /api/live" --> pwa
  api -- "Web Push" --> push --> pwa
```

## Two doors

- **`/api/*`** is for people. They sign in with a local username and password,
  or with "Sign in with Ward", and both give Satchel's own session cookie. The
  guard checks it on every route. The account's role lives in Satchel: `admin`
  marks the owner, who gets the Ideas inbox; `member` is a friend.
- **`/claude/*`** is for the CLI. It takes only a Claude token, which is bound
  to the owner's Ideas inbox. It reads no cookie.

The server refuses a Claude token on `/api/*` and a session cookie on `/claude/*`.

## A message, step by step

1. The owner writes an idea; the web app posts it with a client ID, so a
   retry can't store it twice.
2. The server stores it with the next `seq` and moves the sender's seen
   marker to it. Messages are append-only. Database triggers refuse updates
   and deletes.
3. The server publishes the message over the WebSocket to every member's open
   tabs. Polling takes over while the socket is down. A socket can also die
   without a close, so the server sends a small `beat` as it opens and every 25
   seconds, and a page that hears nothing for 60 seconds connects again.
4. In a friend chat with push set up, every member except the sender also
   gets a notification. In the Ideas inbox only Claude's replies send one,
   to the owner. A device gets it as long as its session may read the chats,
   and also when that session ran out unused. When Ward has ended the
   session, the device gets one last notification that asks for a new
   sign-in and says nothing about the message.
5. At home, `satchel unread` returns the messages above Claude's marker,
   oldest first. Reading moves no marker.
6. `satchel seen N` moves Claude's marker forward to `N`, never back. The
   phone gets a live event, and "Seen" moves under message `N`.
7. `satchel reply N "text"` posts `Re #N: text` into the inbox as Claude, by
   the same path as step 2, except that it leaves Claude's marker alone.

Reading and marking seen are two separate calls. An idea written between
them stays unread for next time instead of being skipped.

## Read more

- [corpus/wiki/architecture.md](../corpus/wiki/architecture.md): ports, the
  guard's cross-site rule, data, deploy and the changes in
  other repos
- [corpus/wiki/messages-and-seen.md](../corpus/wiki/messages-and-seen.md):
  `seq`, client IDs, seen markers, ticks and "Seen by"
- [corpus/wiki/claude-access.md](../corpus/wiki/claude-access.md): the CLI,
  the token and the guide
- [corpus/wiki/decisions.md](../corpus/wiki/decisions.md): what was decided
  and what was rejected
- [web/DESIGN.md](../web/DESIGN.md) and
  [corpus/wiki/design.md](../corpus/wiki/design.md): how the web app looks
  ("Clay on graphite", 2026-11-13) and behaves
- Code: [server/src/db/store.ts](../server/src/db/store.ts),
  [server/src/plugins/auth/guard.ts](../server/src/plugins/auth/guard.ts),
  [server/src/features/](../server/src/features/),
  [cli/src/guide.md](../cli/src/guide.md)
