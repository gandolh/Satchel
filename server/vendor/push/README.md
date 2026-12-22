# push 1.1.0 (vendored)

This directory is a built copy of push, from the libraries repository. It is generated: do not edit these
files. To upgrade, vendor a newer build over this one, then follow the upgrade notes.

- **Version:** 1.1.0
- **Source:** the `libraries` repository, folder `packages/push/`
- **Upgrade notes:** `packages/push/CHANGELOG.md` in the same repository
- **Vendored with:** `npm run vendor -- push satchel/server` in the libraries repository

| File | What it is |
|---|---|
| `push.js` | Browser bundle: Web Push support, turning push on and off, the subscription helpers and the worker wait |
| `push.d.ts` | Its types |
| `push-server.js` | Server bundle: the Web Push sender and one delivery's outcome |
| `push-server.d.ts` | Its types |
| `LICENSE` | MIT |

**The app provides:** A browser with service workers and the Push API, for push.js; web-push's sendNotification, passed in, for push-server.js.

Import the bundles by relative path. Nothing here needs installing.
