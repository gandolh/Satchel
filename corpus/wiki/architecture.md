---
summary: How Satchel is put together, as built on 2026-10-09 and re-based on local accounts on 2026-10-13 (Ward's move to local accounts). Workspaces, request paths, the session guard (the vendored ward-auth plugin plus Satchel's own half), "Sign in with Ward", the live socket's session re-check, the Claude bearer door, the server's layout (the estate's code structure since 2026-11-11), ports, data, local dev, the cross-repo changes and the deploy. Four npm workspaces; the PWA at the root of its own host, satchel.<domain>, and the API in a Docker container behind Caddy's handle_path at /satchel-api on that host (since 2026-10-22; /satchel in local dev); local accounts and sessions with Ward as a linked second way in; the Claude routes behind a bearer token.
updated: 2026-12-22
---

# Architecture

Built on 2026-10-09, with two review rounds; the sign-in half
was replaced on 2026-10-13, when the estate moved apps to local accounts with
a "Sign in with Ward" button (`wzd_auth`'s `decisions-oidc.md`). Verify against the code before relying
on a detail.

## Pieces

npm workspaces, as in the-board:

- `shared`: zod schemas for every route, the limits, and the seen rules
  (`nextSeenUpTo`, `tickState`, `seenLine`). Used by the other three.
- `server`: Fastify with better-sqlite3. Owns the store (the only module that
  runs SQL, apart from the vendored auth library's own tables), the session
  guard, and the `/api/*`, `/auth/*` and `/claude/*` routes.
- `web`: Vite + React PWA. Talks only to `/satchel-api/*`; Ward is reached by
  the browser only through the "Sign in with Ward" redirect.
- `cli`: the `satchel` command. Talks only to `/satchel-api/claude/*`.

## Server layout

The estate's code structure since 2026-11-11
([decisions-tooling.md](decisions-tooling.md)).
[server/src/server.ts](../../server/src/server.ts) is the process (settings,
database, account migration, Ward client, `buildApp`, `close-with-grace`,
`listen`); [config.ts](../../server/src/config.ts) alone reads the
environment. [app.ts](../../server/src/app.ts)'s `buildApp` registers, by
name: [plugins/errors.ts](../../server/src/plugins/errors.ts),
[plugins/json-body.ts](../../server/src/plugins/json-body.ts),
[plugins/auth/](../../server/src/plugins/auth/) (the upgrade `Origin` check,
`wardAuth`, the account guard), `@fastify/websocket`, then
[features/](../../server/src/features/) (health, me, conversations, tokens,
push, claude, live), each used through its `index.ts`. `lib/` holds `ApiError` and the clock, `db/` the whole
store. Every route but the live socket declares the contract's zod schemas
through `@fastify/type-provider-zod`. At shutdown the live sockets close with
1001 in `preClose`; the database closes last, in `onClose`.

## Request paths

```
phone ──https──► Caddy, satchel.<domain>
                 ├─ /satchel-api/*    handle_path → container on 127.0.0.1:8795
                 └─ /*                static PWA (try_files spa)
       ──https──► Caddy, ward.<domain> (only the "Sign in with Ward" round trip)
satchel CLI ──https + bearer──► satchel.<domain>/satchel-api/claude/*
```

`handle_path` strips `/satchel-api`, so the server's own routes are
`/api/...` and `/claude/...`. The Vite dev server strips it the same way. The
host is Satchel's alone since 2026-10-22 ([decisions.md](decisions.md)); the
app is the same build, made with `SATCHEL_BASE=/`.

## Auth

Two doors, never mixed:

- **`/api/*` (except `/api/health`) and `/auth/*`**: the vendored `ward-auth`
  plugin ([server/vendor/ward/](../../server/vendor/ward/), version 1.3.0,
  never edited), registered by
  [server/src/plugins/auth/index.ts](../../server/src/plugins/auth/index.ts)
  as the root guard. It owns
  local sign-in (`POST /auth/login`, `/auth/logout`, `GET /auth/session`,
  password change, `POST /auth/username` to rename oneself), the Ward routes (`POST /auth/ward/start`, `GET
  /auth/ward/callback`, link and unlink (each takes the typed local password), set a password, "sign out of Ward too")
  and the opaque session in the `satchel_session` cookie
  (`Path=/satchel-api`, so it rides the WebSocket upgrade too). A request
  without a live session is `401 { error: "unauthorized" }`, the plugin's
  shape, not the `{ error: { code, message } }` of the rest. The routes are
  public by an allowlist: `GET /api/health`, and `/claude/*` (judged by route
  pattern). [server/src/plugins/auth/guard.ts](../../server/src/plugins/auth/guard.ts) is
  Satchel's half, a hook that runs after the plugin on `/api/*`: it refuses a
  cross-origin write, upserts the `accounts` row (display name = username),
  reads the role from the user row, makes the owner's inbox and revokes the
  Claude tokens of a non-admin, and sets `request.account`. Errors leave
  through [server/src/plugins/errors.ts](../../server/src/plugins/errors.ts).
- **`/claude/*`**: the Claude token as a bearer header, resolved by hash. No
  cookie is read and no Ward call is made.

A Claude token on `/api/*` is a 401, and a session cookie on `/claude/*` is a
401. Tests assert both.

**Sign in with Ward** is an OpenID Connect code flow with PKCE that the server
finishes (`WARD_OIDC_ISSUER`, `WARD_OIDC_CLIENT_ID`, `WARD_OIDC_CLIENT_KEY`,
`WARD_OIDC_REDIRECT_URI`, `WARD_OIDC_POST_LOGOUT_REDIRECT_URI`; unset issuer
means local accounts only, and the button is hidden). The callback is
`<API prefix>/auth/ward/callback`, so the dev server and Caddy need no new
rule. A first Ward sign-in makes a local user (role from Ward's grant); a user
with an account links Ward in Settings; nothing is matched by username. Linking
and unlinking ask for the local password again (ward-auth 1.0.0). A
session that began with Ward is checked against Ward at most every 30 seconds;
Ward not answering refuses it (`ward_unavailable`) and a local session is
never checked.

Two more guard rules:

- **Cross-site writes are refused.** A POST to `/api/*` is a 403 `forbidden`
  when the browser marks it cross-origin: an `Origin` that isn't
  `PUBLIC_ORIGIN`, or, with no `Origin`, a `Sec-Fetch-Site` other than
  `same-origin`. Requests with neither header pass, which covers tests and
  non-browser clients. The plugin applies its own `cross_site` rule to `/auth/*`.
- **An account without `admin`** loses its Claude tokens on every request,
  so a demoted owner keeps the inbox rows but not the tokens.

The 2026-10-09 lost-grant lockout is gone from the guard; see
[decisions.md](decisions.md).

The browser has nothing to renew: the session slides on use (14 days idle, 30
absolute). A request that comes back 401 tells the auth gate
([web/src/auth/AuthGate.tsx](../../web/src/auth/AuthGate.tsx)), which shows the
login page.

## Accounts

`accounts.subject` is the local user's id (`auth_users.id`); for an account
that predates local sign-in it is the old Ward subject, kept so no row moves
(boot-time [server/src/plugins/auth/migrate.ts](../../server/src/plugins/auth/migrate.ts)).
`display_name` is the username, refreshed on every authenticated request. The
guard also makes sure the owner has an Ideas inbox.

## Data

One SQLite file, `$DATA_DIR/satchel.db`. In the container `DATA_DIR=/data`,
bind-mounted from `/srv/satchel-api/data` on the VPS. Schema and the
append-only triggers: [messages-and-seen.md](messages-and-seen.md) and brief
03. Updates reach the web app over a WebSocket at `/api/live`
([server/src/features/live/](../../server/src/features/live/)). Polling remains the fallback
while the socket is down. The upgrade must carry Satchel's own `Origin` and passes
the session guard, and the open socket asks the guard again every 10 seconds
and closes with code 4001 when the session is over (why: [decisions.md](decisions.md)). Events
go only to a conversation's members, never to `claude`. An account may hold
ten sockets; an eleventh closes the oldest with 4002, and that tab then waits
to be shown again instead of reconnecting. A server shutting down closes
every socket with 1001, and the tab reconnects with backoff. A dead socket: [messages-and-seen.md](messages-and-seen.md).

## Push

Web Push signed with a VAPID pair (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`,
`VAPID_SUBJECT`, from `.env` locally and `vps-deploy/secrets/satchel.env`
in production). Without all three, the server starts with push off. Each
device's subscription is stored in `push_subs`. Every newly stored message
is pushed to the other members' devices after the reply, never to Claude.
In the inbox that means only Claude's replies push, to the owner (since 2026-10-28). The service worker
([web/src/sw.ts](../../web/src/sw.ts)) shows one notification per chat and
skips it while that chat is focused. A focused page closes it once the chat has no unread message, and signing out in the app closes them all ([web/src/push/shown.ts](../../web/src/push/shown.ts)). Code: [server/src/features/push/](../../server/src/features/push/); since 2026-12-20 the sender, the delivery's outcome and the browser's helpers come from the vendored `push` library (`server/vendor/push/`, `web/vendor/push/`, 1.1.0), so a fix goes into the library. The switch in Settings and the sign-out call its `readPushState`, `enablePush`, `disablePush` and `forgetPush` with the `push` object of [web/src/push/account.ts](../../web/src/push/account.ts), which also binds the device to whoever signs in.
A subscription's endpoint must be a public https push service (`isPushEndpoint`
in `shared/src/api.ts`): IP literals, `localhost` and single-label names are
refused, so a member can't aim the server's pushes into its own network. An
endpoint saved again moves to the account saving it; an account keeps ten; a
404 or 410 from the push service deletes it. Known: a shared browser keeps the
previous account's pushes until someone opens Settings, and after a VAPID key
change old rows stay until their devices turn notifications back on.

## Ports

| Where | What | Port |
|---|---|---|
| local | API (`npm run dev`) | 8807 |
| local | Vite dev server, serving `/satchel/` | 5175 |
| local | `vite preview` of the built app, same proxy | 4175 |
| local | Ward container | 8792 |
| VPS | container, published on loopback only | 8795 |

8806 is the-board; 8787 to 8794 and 8080 are other stacks.

## Local development

The Vite dev server serves the app at `http://localhost:5175/satchel/` and
proxies `/satchel-api` to the API (prefix stripped), WebSocket included; it
passes `Origin` through untouched and has no Ward rule. The API reads the five
`WARD_OIDC_*` values from the gitignored `.env` that Ward's `seed.mjs` writes,
and takes `PUBLIC_ORIGIN` from the redirect URI's origin
(`http://localhost:5175`). Users come from `npm run seed -w @satchel/server`
(`SEED_USERNAME`, `SEED_PASSWORD`, `SEED_ROLE`). A relative `DATA_DIR` resolves
against the repo root, so local data is `data/satchel.db`.

## Changes in other repos

- `wzd_auth`: Satchel added to `APPS` in
  `wzd_auth/infrastructure/local/seed.mjs` and to `ESTATE_APPS` in
  `wzd_auth/ui/src/lib/estate.ts` (2026-10-09). Production
  registration, the service key and the owner's grant are done by hand in
  Ward's console.
- `vps-deploy`: a `SourceRepo` in `vps-deploy/lib/estate.ts`,
  `vps-deploy/stacks/satchel.ts` modelled on
  `vps-deploy/stacks/sports-app.ts`, the stack and `useWard` in its
  `app.ts`, and the regenerated Caddyfile (2026-10-09). The OIDC client
  key goes in `vps-deploy/secrets/satchel.env`, which only the owner writes.

## Deploy

The repo carries `infrastructure/Dockerfile` (multi-stage, node:26.15.0-alpine,
modelled on Ward's because both build better-sqlite3) and
`infrastructure/docker-compose.yml` (modelled on sports-app's: loopback port,
`env_file: .env`, `/data` bind mount, healthcheck on `/api/health`). vps-deploy
builds the image on the box and builds the client with `SATCHEL_BASE=/` for
`satchel.<domain>` (since 2026-10-22). Deploying is an owner step:
`node cli.ts satchel all` the first time, then `deploy` for the client and
`server` for the container.
