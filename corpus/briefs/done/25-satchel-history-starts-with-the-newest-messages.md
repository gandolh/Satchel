# Brief 25: satchel history starts with the newest messages

**Depends on:** none. Never build it at the same time as briefs 27 to 31: they change the same checked model. Before 28
or after 31 is both fine.

**Builder:** Sonnet: a second query behind one route, and one line in the CLI.

**Before you start:** run `brief-board guide`. Read `.claude/skills/verify-thread-catch-up/SKILL.md`, "When you change
the code".

Filed 2026-12-22 by an improvements sweep over the estate's repos. Rewritten the same day after a second reading: the
first version left out the shared contract, and nothing told the route the cases apart. Line numbers are from that day.

## Context

`satchel history` with no flags is how Claude checks whether a reply arrived. After this brief it shows the newest
messages.

Today it returns the oldest 200. Messages are never deleted, so past 200 the recent ones never show, and nothing says
that there are more. The guide tells Claude to look at the history before it sends a reply again after a timeout. The
reply isn't there, so it goes out twice, and a message can't be taken back.

Three facts decide the shape:

- **Only the CLI calls `GET /claude/messages`** (`cli/src/client.ts`, `history()`). The web app and an older installed
  page call `/api/conversations/:id/messages`, which has its own query schema and doesn't change.
- **The route can't see that a flag was left out.** Both query schemas share the constant `after` at
  `shared/src/api.ts:9`, which ends in `.default(0)`. `satchel history` and `satchel history --after 0` reach
  `server/src/features/claude/routes.ts:75-78` as the same thing.
- **The answer is a strict object** (`claudeMessagesResponseSchema`). A CLI from before this brief stops at a field it
  doesn't know with exit 2 and "Is the CLI out of date?". A new CLI must still read an answer from a server that
  hasn't been deployed yet, because `npm run check` rebuilds the linked CLI at once.

## Decisions

All settled. None is open.

- **`claudeMessagesQuerySchema` gets its own optional `after`, with no default.** The shared constant and
  `messagesQuerySchema` stay as they are.
- **The route tells the cases apart by what was sent:**

  | Sent | Answer |
  |---|---|
  | neither `after` nor `since` | the newest `limit` messages, oldest first |
  | `after`, 0 included | as today: the first `limit` after it |
  | `since` without `after` | as today: the first `limit` from that time on |
  | both | as today |

- **The answer gains `older`, an optional boolean.** The server always sends it. It is true only when nothing was sent
  and the inbox has a message before the first one in the answer. With `after` or `since` it is false.
- **`older` is optional in the schema**, so the new CLI reads an older server's answer. Without the field it prints no
  extra line.
- **A CLI from before this brief stops on `history` after the deploy**, with the message above. That happened on
  2026-10-28 too, and `docs/owner-setup.md` says what to run.
- **When `older` is true the CLI prints one line** between the heading and the list:
  `Older messages exist. To read from the start:  satchel history --after 0`
- **The new line names no `seen` command, and step 4 of the guide stays as it is.** The last number in the list can
  cover older unread messages that weren't printed.
- **The guide says what the default shows**, in step 5, in step 8 and in the list of commands.
- **A full page with `--after` or `--since` says nothing about what follows**, as today. The caller goes on with
  `--after` and the last number.

## Files you OWN

- `shared/src/api.ts` (only `claudeMessagesQuerySchema` and `claudeMessagesResponseSchema`), `shared/src/api.test.ts`
- `server/src/db/store.ts` (one new statement and one new function), `server/src/db/store.test.ts`
- `server/src/features/claude/routes.ts` (only `GET /claude/messages`), `server/src/features/claude/routes.test.ts`
- `cli/src/main.ts`, `cli/src/format.ts`, `cli/src/guide.md`, `cli/src/cli.test.ts`
- `corpus/wiki/claude-access.md`, `corpus/wiki/status.md`, `corpus/log.md`, `docs/owner-setup.md` (the date in the
  sentence about an older CLI)
- `.claude/skills/verify-thread-catch-up/model.json`, only through the `sync` command below

## Files you must NOT touch

- `web/`
- `listMessages` and its statement in `server/src/db/store.ts`, `server/src/features/conversations/`
- The constant `after`, `messagesQuerySchema` and `messagesResponseSchema` in `shared/src/api.ts`
- The two `.tla` files of the model and their configs

## What to do

1. Write the server tests first, with 250 messages in an inbox. No query returns numbers 51 to 250 of them, oldest
   first, with `older` true. `after=0` returns 1 to 200 with `older` false. With exactly 200 messages, no query returns
   them all with `older` false. `limit=2` alone returns the last two. See the first one fail.
2. Change the two schemas. Test that an empty query leaves `after` undefined, and that an answer without `older` is
   still read.
3. Add a function `newestMessages(conversationId, limit)` to the store, which asks for one message more than `limit` to
   learn `older`. The route calls it when both `after` and `since` are undefined, and `listMessages` otherwise.
4. Pass `older` to `renderHistory` and print the line. Test it with `older` true, with false and without the field.
5. Change the guide, and the row and the paragraph about `history` in `corpus/wiki/claude-access.md`.
6. `server/src/db/store.ts` is covered by the model of the `verify-thread-catch-up` skill. You change none of its
   steps, so only step 3 of the skill applies: run
   `node vendor/house-style/bin/check-models.mjs sync verify-thread-catch-up`. It needs Java 11 or later.

## Acceptance

- The tests above pass. The existing `after`, `since` and `limit` tests pass unchanged, and so do all the web tests.
- In an inbox with more than 200 messages, `satchel reply` followed by `satchel history` shows the reply.
- `git diff` shows no change under `web/` and none in the `.tla` files.
- `npm run check` exits 0. Deploy step: `server`, the owner's, then `npm run build` in this repo so that the linked CLI
  matches.

## Outcome (2026-12-22)

Built as written.

- **The store** has `newestMessages(conversationId, limit)`, which asks for one message more than `limit` and returns
  `{ messages, older }`. The route calls it when neither `after` nor `since` was sent.
- **The CLI** prints the line about older messages under the heading. The guide says what the default shows in step 5,
  in step 8 and in the list of commands; its copy in `corpus/wiki/claude-access.md` says the same.
- **Tests**: six were seen to fail before the change. One sends a reply through the CLI in an inbox of more than 200
  messages and finds it in `satchel history`.

Ready for deploy: `node cli.ts satchel server` from vps-deploy, then `npm run build` in this repo.
