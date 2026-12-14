# Brief 17: Security updates: the live connection, Node 24.24.0 and SQLite

**Depends on:** Step 1 waits for my-personal-skills 70 (house-style 1.9.0); the other steps don't.

**Builder:** Sonnet: pinned versions and the checks that prove them.

**Before you start:** run `brief-board guide`.

## Context

Satchel keeps a WebSocket open for live messages, and the `ws` version it runs lets one client use up the server's memory. This brief fixes that, moves the image to a Node with the last two security releases in it, and takes `npm audit` from 17 findings to zero.

It comes from an audit of every dependency in the estate on 2026-12-12. A package moves for one of three reasons: a known fault, the end of its support, or a fix this repo needs. A newer version alone is not a reason.

## What reaches the running app

In the running API: `ws` (the live connection) and `fast-uri` (Fastify's address checks). The live socket sits behind the sign-in, so the client would have to be someone with an account. The rest is in the lint tools and the service worker's build.

## What changes

| Folder | `npm audit` today | After |
|---|---|---|
| root | 17 (1 critical, 1 high, 14 moderate, 1 low) | 0 |

The After column was tested on a copy of each lockfile. On 2026-12-12 that lockfile also went through an install, the typecheck, the tests and a build in a container on Node 26.15.0; Brief 18 has the result. No lint, no image build and no run on Node 24 yet; that is this brief's job.

| Package | Now | To | Where | Why |
|---|---|---|---|---|
| `better-sqlite3` | 13.0.3 | 13.2.0 | `server/package.json` | SQLite 3.54.1, prebuilt bindings (no install script needed), a fix for a start that can hang on a DNS lookup |

Add to `overrides` in the root `package.json`, keeping the entries already there:

```json
{
  "workbox-build": {
    "glob": "^14.0.9"
  }
}
```

- `workbox-build`: the same class of fault in `glob`, under the service worker's build

These follow inside the ranges the lockfile already allows: `cross-spawn` 7.1.2, `fast-uri` 3.1.9 and 4.2.4, `glob` 14.0.9, `minimatch` 11.0.12, `serialize-javascript` 7.1.5, `terser` 5.51.4, `ws` 8.23.2.

| Image | Now | To | Why |
|---|---|---|---|
| Node, in `infrastructure/Dockerfile` | 24.22.1 | 24.24.0 | two security releases (2026-11-10 and 2026-12-07): faults in the HTTP parser, HTTP/2 and TLS that a request can reach |

## Decisions

All settled. None is open.

- **`ws` moves by the refresh, not by a pin.** `@fastify/websocket` brings it in, and its range already allows 8.23.2.
- **Node 26 comes next, in Brief 18.** 24.24.0 is the safe stop on the way, and the fallback. Built in one run, the two need one image build, after Brief 18.
- **If one new version breaks something a small change can't fix, leave that one at its old version**, finish the rest, and say so in the outcome and in a todo. Nothing here is worth a rewrite.
- **Never `npm audit fix --force`.** What it offers here are downgrades.

## What to do

1. House-style first, as its own commit: `npm run house-style:sync -- house-style-v1.9.0`, then `eslint` 10.17.0 and `typescript-eslint` 8.75.0 in the `package.json` beside it. Fix what the newer lint finds without lowering a rule.
2. Set the versions and the overrides above. Then `npm install --ignore-scripts`, and `npm update --ignore-scripts serialize-javascript minimatch glob ws`, because a plain install keeps the old copies the lockfile already holds. Then `npm audit fix --ignore-scripts`.
3. Install scripts: `npm install-scripts ls`, then `npm install-scripts deny better-sqlite3`. Version 13 ships its binding, so it needs no approval; delete an old `better-sqlite3@...: true` line from `allowScripts`. Then `npm ci`, which has to pass with `strict-allow-scripts=true`.
4. The image, as its own commit: the new Node in the files named above. Then `grep -rn '24\.22\.1\|bookworm' --include='*.md' docs corpus/wiki README.md`: change the lines that say what runs today, and leave the dated ones.
5. Run `npm run check` at the root.
6. Don't build the image: the controller does that after the hand-back.

## Files you OWN

- Every `package.json` named above, and `package-lock.json`
- `vendor/house-style/`, through the sync only
- `infrastructure/Dockerfile`
- `corpus/wiki/status.md`, the pages that name a version, `corpus/log.md`

## Files you must NOT touch

- The app's source, except where a new version's types or lint force a change. Name each one in the outcome.
- The lint rules and the compiler's flags, and any `.env`

## Acceptance

- `npm audit` reports 0, and `npm ci` passes with install scripts still blocked.
- The checks of the last step all exit 0.
- `npm ls ws` shows 8.23.2 or later and nothing older.
- Two signed-in browsers see each other's message at once, and again after the API restarts.
- The built service worker installs, and the app opens offline.
- The controller's image build passes, its container answers its health check, and `node --version` in it says v24.24.0.
- The outcome names the owner step: deploy `satchel`.
- `bash corpus/lint.sh` is clean.

## Outcome (2026-12-14)

Built in 543c463, the dependency commit after it, and the image commit. `vendor/house-style/` is at 1.9.0 (no focus-ring finding in `check-base-ui`); `eslint` 10.17.0, `typescript-eslint` 8.75.0. `better-sqlite3` 13.2.0, `overrides.workbox-build.glob` `^14.0.9`, and the refresh brought `ws` 8.23.2. The image's Node is 24.24.0 and the two wiki lines that said 24.22.1 now say 24.24.0. No app source changed.

- `npm audit`: root 0 (was 17). `npm ls ws`: 8.23.2 only. `npm ci` passes with `strict-allow-scripts=true`; `better-sqlite3` and `esbuild` stay denied (nothing unreviewed).
- `npm run check` exit 0: 41 test files, 692 tests. `npm run build` exit 0 (service worker `dist/sw.js`, 15 precache entries).
- One earlier run of the gate failed 3 tests in `server/src/config.test.ts` (VAPID keys); the file passed 6 of 6 reruns and the next full gate passed. The test's `vapidPair()` makes a key with `createECDH(...).getPrivateKey()`, which drops a leading zero byte about once in 128 keys, so the private key is then 42 characters. It is a flaky test, not the update (todo filed).
- Not run: the two-browser live check and the offline check (no browser walk; the server's websocket tests ran on `ws` 8.23.2), the image build, its health check and `node --version` in it (the controller's step).

**Owner steps:** `node cli.ts satchel server`, once for this and Brief 18 together.
